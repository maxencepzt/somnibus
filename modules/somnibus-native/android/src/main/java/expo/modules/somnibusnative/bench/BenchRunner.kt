package expo.modules.somnibusnative.bench

import android.content.Context
import android.os.Handler
import android.os.Looper
import expo.modules.somnibusnative.NativeBenchTest
import expo.modules.somnibusnative.NativeVibrationDriver
import expo.modules.somnibusnative.alarm.AlarmEngine
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.core.TimedWakeLock
import expo.modules.somnibusnative.trip.TripService

/**
 * Banc d'essai : garde le processus vivant (service au premier plan) pendant `delayMs`, le temps
 * de verrouiller l'écran et de ranger le téléphone, puis joue le programme comme une vraie alarme
 * (notification plein écran comprise) pendant au plus `durationMs`.
 *
 * Android n'a qu'un pilote de vibration réel (Vibrator) : 'auto' et 'androidVibrator' sont
 * équivalents, les pilotes iOS sont ignorés.
 */
object BenchRunner {
  private val handler = Handler(Looper.getMainLooper())
  private var pendingStart: Runnable? = null
  private var running = false
  private var listenerInstalled = false
  private val delayWakeLock = TimedWakeLock("benchDelay")

  val availableDrivers: List<String> =
    listOf(NativeVibrationDriver.AUTO.value, NativeVibrationDriver.ANDROID_VIBRATOR.value)

  fun run(context: Context, test: NativeBenchTest) {
    val ctx = context.applicationContext
    SomnibusEvents.runOnMain {
      stopOnMain()
      installListener()
      running = true
      TripService.acquireKeepAlive(ctx, TripService.REASON_BENCH)
      val delay = test.delayMs.toLong().coerceAtLeast(0L)
      delayWakeLock.acquire(ctx, delay + 5_000L)
      val start = Runnable {
        pendingStart = null
        delayWakeLock.release()
        if (!running) return@Runnable
        val duration = test.durationMs.toLong().takeIf { it > 0 }
        AlarmEngine.main.play(ctx, test.program, fullScreen = !AppState.isInForeground, autoStopMs = duration)
      }
      pendingStart = start
      handler.postDelayed(start, delay)
    }
  }

  /** Idempotent : annule un test en attente et arrête l'alarme qu'il a lancée. */
  fun stop() {
    SomnibusEvents.runOnMain { stopOnMain() }
  }

  private fun stopOnMain() {
    pendingStart?.let { handler.removeCallbacks(it) }
    pendingStart = null
    delayWakeLock.release()
    if (running) {
      running = false
      AlarmEngine.main.stop(emitStopped = true)
      TripService.releaseKeepAlive(TripService.REASON_BENCH)
    }
  }

  private fun installListener() {
    if (listenerInstalled) return
    listenerInstalled = true
    AlarmEngine.main.addStateListener { playing ->
      // Fin de l'alarme du test (arrêt auto, « Je suis réveillé ») : on libère le service.
      if (!playing && running && pendingStart == null) {
        running = false
        TripService.releaseKeepAlive(TripService.REASON_BENCH)
      }
    }
  }
}
