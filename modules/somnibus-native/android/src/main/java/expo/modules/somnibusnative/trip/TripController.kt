package expo.modules.somnibusnative.trip

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import expo.modules.somnibusnative.NativeAlarmProgram
import expo.modules.somnibusnative.NativeTripSession
import expo.modules.somnibusnative.NativeTripStatus
import expo.modules.somnibusnative.alarm.AlarmEngine
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.SomnibusError
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.core.TimedWakeLock
import expo.modules.somnibusnative.permissions.PermissionChecks
import expo.modules.somnibusnative.safetynet.SafetyNetScheduler

/**
 * Orchestration native du trajet : démarrage / arrêt, et déclenchement natif de l'alarme
 * (géorepérage, contrôle de distance du service, filet).
 *
 * Règle de déclenchement par zone :
 * - JS absent (processus relancé, runtime détruit) : le natif joue immédiatement le programme
 *   persisté, marque le trajet « alarming » et émettra onNativeAlarm si JS revient à temps
 *   (sinon JS lit `alarming` dans getActiveTrip).
 * - JS présent : c'est le domaine qui décide. Le natif laisse [JS_GRACE_MS] au domaine ; si aucune
 *   alarme n'a sonné entre-temps (JS gelé, bug), il la déclenche lui-même.
 * - Une alarme déjà jouée pour ce trajet (alarmHandled) n'est jamais relancée par la zone.
 */
object TripController {
  private const val TAG = "SomnibusTripController"

  /**
   * Délai laissé au domaine JS (s'il est attaché) pour déclencher lui-même l'alarme après l'entrée
   * dans la zone. Assez long pour absorber une position en retard côté JS, assez court pour qu'un
   * JS gelé ne fasse pas rater la station (même valeur côté iOS).
   */
  const val JS_GRACE_MS = 8_000L

  private val handler = Handler(Looper.getMainLooper())
  private var graceRunnable: Runnable? = null
  private val graceWakeLock = TimedWakeLock("jsGrace")

  /** @throws SomnibusError */
  fun startTrip(context: Context, session: NativeTripSession) {
    val ctx = context.applicationContext
    if (!PermissionChecks.hasFineLocation(ctx)) {
      throw SomnibusError(
        "ERR_LOCATION_PERMISSION",
        "La position précise est requise pour démarrer un trajet (la position approximative ne distingue pas deux stations)."
      )
    }
    if (session.program.steps.isEmpty()) {
      throw SomnibusError("ERR_INVALID_PROGRAM", "Le programme d'alarme ne contient aucune étape.")
    }
    cancelGrace()
    TripStore.save(ctx, session)
    try {
      TripService.startTracking(ctx)
    } catch (e: IllegalStateException) {
      // ForegroundServiceStartNotAllowedException (Android 12+) : l'app n'est pas au premier plan.
      TripStore.clear(ctx)
      throw SomnibusError("ERR_NOT_IN_FOREGROUND", "startTrip doit être appelé avec l'app au premier plan.", e)
    } catch (e: SecurityException) {
      TripStore.clear(ctx)
      throw SomnibusError("ERR_FOREGROUND_SERVICE", e.message ?: "Service au premier plan refusé.", e)
    }
    if (!GeofenceManager.register(ctx, session.geofence)) {
      // Sans ACCESS_BACKGROUND_LOCATION : seul le contrôle de distance du service couvre la zone.
      Log.i(TAG, "geofencing API not used (no background location); distance check only")
    }
  }

  /** Idempotent. Arrête suivi, géorepérage, filet et efface la persistance. N'arrête pas une alarme en cours. */
  fun stopTrip(context: Context) {
    val ctx = context.applicationContext
    cancelGrace()
    TripService.stopTracking()
    GeofenceManager.remove(ctx)
    SafetyNetScheduler.cancel(ctx)
    TripStore.clear(ctx)
  }

  /**
   * Trajet persisté encore valide, ou null. Un trajet périmé (voir TripStore.expiresAt) est
   * entièrement arrêté et effacé (suivi, géorepérage, filet).
   */
  fun loadActive(context: Context, nowMs: Long = System.currentTimeMillis()): TripStore.ActiveTrip? {
    val ctx = context.applicationContext
    val trip = TripStore.load(ctx) ?: return null
    if (!trip.isStale(nowMs)) return trip
    Log.i(TAG, "stale trip ${trip.sessionId}, clearing")
    stopTrip(ctx)
    return null
  }

  /**
   * « Je suis réveillé » depuis une UI native (AlarmActivity, action de la notification d'alarme).
   * Arrête l'alarme (émet `stopped`). Si JS n'est pas là pour faire suivre l'acquittement au domaine
   * (qui arrêterait alors le trajet), le natif termine lui-même le trajet : sinon, au retour de JS,
   * getActiveTrip rendrait un trajet « en cours » déjà terminé pour l'utilisateur.
   */
  fun onUserAcknowledged(context: Context) {
    val ctx = context.applicationContext
    AlarmEngine.main.stop(emitStopped = true)
    if (!SomnibusEvents.isJsAttached) stopTrip(ctx)
  }

  fun updateStatus(context: Context, status: NativeTripStatus) {
    TripStore.updateStatus(context.applicationContext, status)
    TripService.updateStatus(status)
  }

  /** Android : la notification de service ne peut pas disparaître tant que le suivi tourne ; on la rend générique. */
  fun endStatus() {
    TripService.updateStatus(null)
  }

  /** Entrée dans la zone de réveil (Geofencing API ou contrôle de distance du service). */
  fun onZoneEntered(context: Context, source: String) {
    val ctx = context.applicationContext
    SomnibusEvents.runOnMain {
      val trip = loadActive(ctx) ?: return@runOnMain
      if (trip.alarmHandled || AlarmEngine.main.isPlaying) return@runOnMain
      if (!SomnibusEvents.isJsAttached) {
        triggerNativeAlarm(ctx, source, trip.program)
        return@runOnMain
      }
      if (graceRunnable != null) return@runOnMain
      val runnable = Runnable {
        graceRunnable = null
        graceWakeLock.release()
        val current = loadActive(ctx)
        if (current != null && current.sessionId == trip.sessionId && !current.alarmHandled && !AlarmEngine.main.isPlaying) {
          triggerNativeAlarm(ctx, source, current.program)
        }
      }
      graceRunnable = runnable
      graceWakeLock.acquire(ctx, JS_GRACE_MS + 5_000L)
      handler.postDelayed(runnable, JS_GRACE_MS)
    }
  }

  /**
   * Joue l'alarme sans JS : maintien du processus (service), programme persisté, état « alarming »,
   * puis onNativeAlarm si JS est attaché. `source` : 'geofence' | 'safetyNet'.
   */
  fun triggerNativeAlarm(context: Context, source: String, program: NativeAlarmProgram) {
    val ctx = context.applicationContext
    SomnibusEvents.runOnMain {
      cancelGrace()
      // Niveau 2 a sonné : le filet (niveau 3) n'a plus lieu d'être.
      if (source != "safetyNet") SafetyNetScheduler.cancel(ctx)
      TripService.acquireKeepAlive(ctx, TripService.REASON_ALARM)
      SomnibusEvents.emitNativeAlarm(source, AppState.now())
      AlarmEngine.main.play(ctx, program, fullScreen = !AppState.isInForeground)
    }
  }

  private fun cancelGrace() {
    SomnibusEvents.runOnMain {
      graceRunnable?.let { handler.removeCallbacks(it) }
      graceRunnable = null
      graceWakeLock.release()
    }
  }
}
