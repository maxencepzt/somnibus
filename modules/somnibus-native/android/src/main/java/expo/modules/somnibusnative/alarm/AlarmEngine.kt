package expo.modules.somnibusnative.alarm

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import expo.modules.somnibusnative.NativeAlarmEvent
import expo.modules.somnibusnative.NativeAlarmProgram
import expo.modules.somnibusnative.NativeAudioRoute
import expo.modules.somnibusnative.NativeSoundRoute
import expo.modules.somnibusnative.NativeVibrationSpec
import expo.modules.somnibusnative.audio.AudioRouteMonitor
import expo.modules.somnibusnative.audio.SoundPlayer
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.trip.TripStore
import expo.modules.somnibusnative.vibration.VibrationPlayer

/**
 * Joue un NativeAlarmProgram étape par étape sur le thread principal (Handler), sans JS.
 *
 * - Chaque étape remplace la précédente (son et vibration) ; `stepReached` est émis pour chaque
 *   étape, y compris l'étape 0 juste après `started` (même comportement qu'iOS).
 * - Perte des écouteurs (AudioDeviceCallback, ACTION_AUDIO_BECOMING_NOISY, routage MediaPlayer
 *   vers le haut-parleur, ou absence d'écouteurs au moment d'une étape 'headphones') : coupure
 *   immédiate du son, lecture de `onHeadphonesLost`, émission `headphonesLost`, et plus aucun son
 *   'headphones' jusqu'à l'arrêt. Les étapes suivantes gardent leur vibration (à défaut, la
 *   vibration de repli continue).
 *
 * - Jamais d'étape muette : son impossible ou inaudible -> vibration `onHeadphonesLost` ;
 *   route 'any' sans son embarqué -> sonnerie d'alarme par défaut (dans SoundPlayer).
 *
 * Deux instances : [main] (alarme réelle : notification, événements, état persisté) et
 * [preview] (aperçus : ni notification ni événement).
 */
class AlarmEngine private constructor(private val isMain: Boolean) {
  fun interface StateListener {
    fun onAlarmStateChanged(playing: Boolean)
  }

  private val handler = Handler(Looper.getMainLooper())
  private val ownerKey = if (isMain) "alarm" else "preview"
  private var appContext: Context? = null
  private var vibration: VibrationPlayer? = null
  private var sound: SoundPlayer? = null
  private var program: NativeAlarmProgram? = null
  private var headphonesLost = false
  private var currentStep = -1
  private var wakeLock: PowerManager.WakeLock? = null
  private val stateListeners = mutableSetOf<StateListener>()

  @Volatile
  var isPlaying: Boolean = false
    private set

  val currentProgram: NativeAlarmProgram?
    get() = program

  private val routeListener = AudioRouteMonitor.Listener { route, _ -> onRouteChanged(route) }

  fun addStateListener(listener: StateListener) = SomnibusEvents.runOnMain { stateListeners.add(listener) }

  fun removeStateListener(listener: StateListener) = SomnibusEvents.runOnMain { stateListeners.remove(listener) }

  /**
   * Joue le programme (remplace une alarme en cours, sans émettre `stopped`).
   * @param fullScreen intent plein écran vers AlarmActivity (ignoré pour [preview]).
   * @param autoStopMs arrêt automatique (aperçu, banc d'essai), null = jusqu'à stop().
   */
  fun play(context: Context, program: NativeAlarmProgram, fullScreen: Boolean, autoStopMs: Long? = null) {
    val ctx = context.applicationContext
    SomnibusEvents.runOnMain { playOnMain(ctx, program, fullScreen, autoStopMs) }
  }

  /** Idempotent. `emitStopped` : émettre `stopped` vers JS (alarme principale seulement). */
  fun stop(emitStopped: Boolean = true) {
    SomnibusEvents.runOnMain { stopOnMain(emitStopped, replacing = false) }
  }

  private fun playOnMain(ctx: Context, newProgram: NativeAlarmProgram, fullScreen: Boolean, autoStopMs: Long?) {
    if (isPlaying) stopOnMain(emitStopped = false, replacing = true)
    if (newProgram.steps.isEmpty()) {
      Log.w(TAG, "empty program, ignored")
      return
    }
    appContext = ctx
    if (vibration == null) vibration = VibrationPlayer(ctx)
    val snd = sound ?: SoundPlayer(ctx).also { sound = it }
    snd.speakerLeakListener = SoundPlayer.SpeakerLeakListener { onHeadphonesLost() }
    program = newProgram
    headphonesLost = false
    currentStep = -1
    isPlaying = true

    acquireWakeLock(ctx)
    AudioRouteMonitor.start(ctx, ownerKey)
    AudioRouteMonitor.addListener(routeListener)

    val startedAt = AppState.now()
    if (isMain) {
      TripStore.markAlarming(ctx)
      AlarmNotifier.show(ctx, newProgram, fullScreen)
      SomnibusEvents.emitAlarmEvent(NativeAlarmEvent.started(startedAt))
    }
    stateListeners.toList().forEach { it.onAlarmStateChanged(true) }

    val sorted = newProgram.steps.withIndex().sortedBy { it.value.afterMs }
    for ((order, indexed) in sorted.withIndex()) {
      val delay = indexed.value.afterMs.coerceAtLeast(0.0).toLong()
      if (order == 0 && delay == 0L) {
        applyStep(indexed.index)
      } else {
        handler.postDelayed({ if (isPlaying && program === newProgram) applyStep(indexed.index) }, delay)
      }
    }
    if (autoStopMs != null && autoStopMs > 0) {
      handler.postDelayed({ if (program === newProgram) stopOnMain(emitStopped = true, replacing = false) }, autoStopMs)
    }
  }

  private fun applyStep(index: Int) {
    val p = program ?: return
    val step = p.steps.getOrNull(index) ?: return
    val vib = vibration ?: return
    val snd = sound ?: return
    currentStep = index

    // Vibration d'abord : la perte d'écouteurs détectée ci-dessous peut la remplacer.
    val stepVibration: NativeVibrationSpec? = step.vibration
    var vibrating = when {
      stepVibration != null -> vib.play(stepVibration)
      headphonesLost -> vib.play(p.onHeadphonesLost)
      else -> {
        vib.cancel()
        false
      }
    }

    var audible = false
    val soundSpec = step.sound
    if (soundSpec == null || (soundSpec.route == NativeSoundRoute.HEADPHONES && headphonesLost)) {
      snd.stop()
    } else {
      when (snd.play(soundSpec)) {
        SoundPlayer.Result.PLAYING -> audible = true
        SoundPlayer.Result.NO_HEADPHONES, SoundPlayer.Result.LEAKED -> {
          onHeadphonesLost()
          vibrating = vibrating || headphonesLost
        }
        // Son impossible ou inaudible (volume média nul, ressource absente, sonnerie par défaut
        // indisponible) : la vibration de repli prend le relais.
        SoundPlayer.Result.SILENT, SoundPlayer.Result.FAILED -> vibrating = vib.play(p.onHeadphonesLost) || vibrating
      }
    }

    // Jamais d'étape muette : ni son audible ni vibration -> vibration de repli.
    if (!audible && !vibrating) vib.play(p.onHeadphonesLost)

    if (isMain && isPlaying) {
      SomnibusEvents.emitAlarmEvent(NativeAlarmEvent.stepReached(index, AppState.now()))
    }
  }

  private fun onRouteChanged(route: NativeAudioRoute) {
    if (!isPlaying || route.headphones) return
    onHeadphonesLost()
  }

  private fun usesHeadphones(p: NativeAlarmProgram): Boolean =
    p.steps.any { it.sound?.route == NativeSoundRoute.HEADPHONES }

  private fun onHeadphonesLost() {
    val p = program ?: return
    if (!isPlaying || headphonesLost || !usesHeadphones(p)) return
    headphonesLost = true
    // Coupure immédiate si le son en cours passe par la route 'headphones'.
    val snd = sound
    if (snd != null && snd.playingRoute == NativeSoundRoute.HEADPHONES) snd.stop()
    vibration?.play(p.onHeadphonesLost)
    if (isMain) SomnibusEvents.emitAlarmEvent(NativeAlarmEvent.headphonesLost(AppState.now()))
  }

  private fun stopOnMain(emitStopped: Boolean, replacing: Boolean) {
    if (!isPlaying) return
    isPlaying = false
    handler.removeCallbacksAndMessages(null)
    sound?.stop()
    sound?.speakerLeakListener = null
    vibration?.cancel()
    AudioRouteMonitor.removeListener(routeListener)
    AudioRouteMonitor.stop(ownerKey)
    releaseWakeLock()
    program = null
    currentStep = -1
    headphonesLost = false
    val ctx = appContext
    if (isMain && ctx != null && !replacing) {
      AlarmNotifier.cancel(ctx)
      TripStore.clearAlarming(ctx)
      if (emitStopped) SomnibusEvents.emitAlarmEvent(NativeAlarmEvent.stopped(AppState.now()))
    }
    if (!replacing) stateListeners.toList().forEach { it.onAlarmStateChanged(false) }
  }

  /**
   * Un service au premier plan n'empêche pas le processeur de dormir écran éteint : sans verrou,
   * les étapes d'escalade (Handler) pourraient être retardées, surtout en vibration seule.
   */
  private fun acquireWakeLock(ctx: Context) {
    if (wakeLock?.isHeld == true) return
    val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Somnibus:$ownerKey").apply {
      setReferenceCounted(false)
      acquire(WAKE_LOCK_TIMEOUT_MS)
    }
  }

  private fun releaseWakeLock() {
    val lock = wakeLock ?: return
    wakeLock = null
    if (lock.isHeld) lock.release()
  }

  companion object {
    private const val TAG = "SomnibusAlarmEngine"

    /** Une alarme ne sonne pas plus de 15 min sans action (garde-fou batterie). */
    private const val WAKE_LOCK_TIMEOUT_MS = 15L * 60 * 1000

    /** Alarme réelle (playAlarm, géorepérage, filet, banc d'essai). */
    val main = AlarmEngine(isMain = true)

    /** Aperçus (écran de réglages). */
    val preview = AlarmEngine(isMain = false)
  }
}
