package expo.modules.somnibusnative.trip

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import expo.modules.somnibusnative.core.SomnibusError
import expo.modules.somnibusnative.safetynet.SafetyNetScheduler

/**
 * Après un redémarrage du téléphone, AlarmManager et la Geofencing API ont tout oublié.
 * Si un trajet encore valide est persisté : on réarme le géorepérage et le filet. On ne démarre pas de
 * service ici (Android 15 interdit plusieurs types de service au premier plan depuis BOOT_COMPLETED,
 * et la localisation exigerait l'accès en arrière-plan) ; un filet déjà échu est reprogrammé dans
 * quelques secondes, car c'est son déclenchement qui autorise ensuite le service.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    val now = System.currentTimeMillis()
    // Trajet périmé : TripController.loadActive l'arrête et l'efface (filet compris).
    val trip = TripController.loadActive(context, now)
    if (trip != null && !trip.alarmHandled) {
      GeofenceManager.register(context, trip.geofence)
    }
    val scheduled = SafetyNetScheduler.load(context) ?: return
    if (now - scheduled.atMs > TripStore.MAX_TRIP_AGE_MS) {
      SafetyNetScheduler.cancel(context)
      return
    }
    try {
      SafetyNetScheduler.arm(context, maxOf(scheduled.atMs, now + REARM_DELAY_MS))
    } catch (e: SomnibusError) {
      Log.w(TAG, "cannot re-arm safety net: ${e.code}")
    }
  }

  companion object {
    private const val TAG = "SomnibusBoot"
    private const val REARM_DELAY_MS = 5_000L
  }
}
