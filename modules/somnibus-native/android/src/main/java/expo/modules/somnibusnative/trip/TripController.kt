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
  private const val JS_GRACE_MS = 20_000L

  private val handler = Handler(Looper.getMainLooper())
  private var graceRunnable: Runnable? = null
  private val graceWakeLock = TimedWakeLock("jsGrace")

  /** @throws SomnibusError */
  fun startTrip(context: Context, session: NativeTripSession) {
    val ctx = context.applicationContext
    if (!PermissionChecks.hasForegroundLocation(ctx)) {
      throw SomnibusError("ERR_LOCATION_PERMISSION", "La permission de localisation est requise pour démarrer un trajet.")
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

  /** Action « Arrêter » de la notification persistante. */
  fun stopTripFromNotification(context: Context) {
    stopTrip(context)
    AlarmEngine.main.stop(emitStopped = true)
    SomnibusEvents.emitTrackingError("serviceStopped", "Trajet arrêté depuis la notification.")
  }

  /**
   * « Je suis réveillé » depuis une UI native (AlarmActivity, action de notification).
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
      val trip = TripStore.load(ctx) ?: return@runOnMain
      if (trip.alarmHandled || AlarmEngine.main.isPlaying) return@runOnMain
      if (!SomnibusEvents.isJsAttached) {
        triggerNativeAlarm(ctx, source, trip.program)
        return@runOnMain
      }
      if (graceRunnable != null) return@runOnMain
      val runnable = Runnable {
        graceRunnable = null
        graceWakeLock.release()
        val current = TripStore.load(ctx)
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
