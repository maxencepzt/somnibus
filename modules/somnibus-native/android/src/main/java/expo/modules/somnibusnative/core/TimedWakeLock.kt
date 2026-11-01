package expo.modules.somnibusnative.core

import android.content.Context
import android.os.PowerManager

/**
 * Verrou partiel nommé, à durée bornée, pour qu'un délai Handler (attente du banc d'essai,
 * délai de grâce laissé à JS) s'écoule même écran éteint : un service au premier plan ne
 * maintient pas le processeur éveillé.
 */
class TimedWakeLock(private val tag: String) {
  private var lock: PowerManager.WakeLock? = null

  fun acquire(context: Context, timeoutMs: Long) {
    release()
    val pm = context.applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
    lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Somnibus:$tag").apply {
      setReferenceCounted(false)
      acquire(timeoutMs)
    }
  }

  fun release() {
    val current = lock ?: return
    lock = null
    if (current.isHeld) current.release()
  }
}
