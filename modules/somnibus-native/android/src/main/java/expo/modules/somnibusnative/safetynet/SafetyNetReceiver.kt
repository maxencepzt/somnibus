package expo.modules.somnibusnative.safetynet

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import expo.modules.somnibusnative.alarm.AlarmEngine
import expo.modules.somnibusnative.core.ProgramJson
import expo.modules.somnibusnative.trip.TripController
import expo.modules.somnibusnative.trip.TripStore

/**
 * Le filet (setAlarmClock) sonne : on joue le programme du trajet persisté (ou, sans trajet,
 * une vibration de repli avec le titre programmé) et on émet onNativeAlarm({ source: 'safetyNet' }).
 * Fonctionne processus mort : Android relance l'app pour ce receiver.
 */
class SafetyNetReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_FIRE) return
    val scheduled = SafetyNetScheduler.load(context)
    SafetyNetScheduler.clearStored(context)
    if (AlarmEngine.main.isPlaying) return

    val trip = TripStore.load(context)
    // Une alarme a déjà sonné pour ce trajet (éventuellement acquittée dans AlarmActivity sans que
    // JS ait pu annuler le filet) : on ne réveille pas une seconde fois.
    if (trip != null && trip.alarmHandled) return
    val program = trip?.program
      ?: ProgramJson.fallbackProgram(scheduled?.title ?: "Réveille-toi", scheduled?.body ?: "")
    if (trip != null) {
      // Le filet porte le titre le plus récent choisi par JS.
      scheduled?.title?.takeIf { it.isNotEmpty() }?.let { program.title = it }
      scheduled?.body?.takeIf { it.isNotEmpty() }?.let { program.body = it }
    }
    TripController.triggerNativeAlarm(context, "safetyNet", program)
  }

  companion object {
    const val ACTION_FIRE = "expo.modules.somnibusnative.action.SAFETY_NET"
  }
}
