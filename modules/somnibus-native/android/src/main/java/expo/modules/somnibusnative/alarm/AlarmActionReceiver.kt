package expo.modules.somnibusnative.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import expo.modules.somnibusnative.trip.TripController

/** Actions des notifications : « Je suis réveillé » (alarme) et « Arrêter » (trajet). Non exporté. */
class AlarmActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_STOP_ALARM -> {
        TripController.onUserAcknowledged(context)
        // Filet de sécurité : si l'alarme n'était plus active (processus relancé), on retire quand même la notification.
        AlarmNotifier.cancel(context)
      }
      ACTION_STOP_TRIP -> TripController.stopTripFromNotification(context)
    }
  }

  companion object {
    const val ACTION_STOP_ALARM = "expo.modules.somnibusnative.action.STOP_ALARM"
    const val ACTION_STOP_TRIP = "expo.modules.somnibusnative.action.STOP_TRIP"
  }
}
