package expo.modules.somnibusnative.vibration

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.annotation.RequiresApi
import expo.modules.somnibusnative.NativeVibrationSpec
import kotlin.math.roundToInt

/**
 * Joue un NativeVibrationSpec avec VibrationEffect.createWaveform, attributs « alarme ».
 * Sans contrôle d'amplitude, le motif devient tout-ou-rien (amplitude > 0 -> 255).
 */
class VibrationPlayer(context: Context) {
  private val appContext = context.applicationContext

  private val vibrator: Vibrator? by lazy {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }
  }

  /** Retourne vrai si une vibration a été lancée. */
  fun play(spec: NativeVibrationSpec): Boolean {
    val v = vibrator ?: return false
    if (!v.hasVibrator()) return false
    // Motif vide ou d'intensité nulle : on ne touche pas à la vibration en cours.
    val effect = buildEffect(spec, v.hasAmplitudeControl()) ?: return false
    v.cancel()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        vibrateWithAttributes33(v, effect)
      } else {
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        @Suppress("DEPRECATION")
        v.vibrate(effect, attrs)
      }
      return true
    } catch (e: RuntimeException) {
      Log.w(TAG, "vibrate failed", e)
      return false
    }
  }

  fun cancel() {
    try {
      vibrator?.cancel()
    } catch (e: RuntimeException) {
      Log.w(TAG, "cancel failed", e)
    }
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun vibrateWithAttributes33(v: Vibrator, effect: VibrationEffect) {
    v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
  }

  companion object {
    private const val TAG = "SomnibusVibration"

    /** Retourne null si le motif est vide, nul ou d'intensité nulle (=> pas de vibration). */
    fun buildEffect(spec: NativeVibrationSpec, hasAmplitudeControl: Boolean): VibrationEffect? {
      if (spec.segments.isEmpty() || spec.intensity <= 0.0) return null
      val intensity = spec.intensity.coerceIn(0.0, 1.0)
      val timings = LongArray(spec.segments.size)
      val amplitudes = IntArray(spec.segments.size)
      spec.segments.forEachIndexed { i, segment ->
        timings[i] = segment.durationMs.coerceAtLeast(0.0).toLong()
        amplitudes[i] = toAmplitude(segment.amplitude * intensity, hasAmplitudeControl)
      }
      val hasVibration = spec.segments.indices.any { timings[it] > 0 && amplitudes[it] > 0 }
      if (!hasVibration) return null
      return VibrationEffect.createWaveform(timings, amplitudes, if (spec.repeat) 0 else -1)
    }

    /** 0..1 -> 0 (pause) ou 1..255 ; tout-ou-rien sans contrôle d'amplitude. */
    fun toAmplitude(value: Double, hasAmplitudeControl: Boolean): Int {
      if (value <= 0.0 || value.isNaN()) return 0
      if (!hasAmplitudeControl) return 255
      return (value.coerceAtMost(1.0) * 255.0).roundToInt().coerceIn(1, 255)
    }
  }
}
