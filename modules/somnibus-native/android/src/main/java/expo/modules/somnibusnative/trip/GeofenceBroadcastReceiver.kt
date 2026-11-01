package expo.modules.somnibusnative.trip

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofenceStatusCodes
import com.google.android.gms.location.GeofencingEvent
import expo.modules.somnibusnative.core.SomnibusEvents

/**
 * Reçoit les transitions de la Geofencing API. Peut être appelé processus mort : Android relance
 * l'app pour ce receiver, sans JS. Une transition de géorepérage autorise le démarrage d'un service
 * au premier plan depuis l'arrière-plan (exemption Android 12+).
 */
class GeofenceBroadcastReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val event = GeofencingEvent.fromIntent(intent) ?: return
    if (event.hasError()) {
      val code = event.errorCode
      Log.w(TAG, "geofence error ${GeofenceStatusCodes.getStatusCodeString(code)}")
      SomnibusEvents.emitTrackingError(
        "geofenceUnavailable",
        "Géorepérage indisponible (${GeofenceStatusCodes.getStatusCodeString(code)})."
      )
      return
    }
    if (event.geofenceTransition == Geofence.GEOFENCE_TRANSITION_ENTER) {
      TripController.onZoneEntered(context, "geofence")
    }
  }

  companion object {
    private const val TAG = "SomnibusGeofenceRx"
    const val ACTION_GEOFENCE = "expo.modules.somnibusnative.action.GEOFENCE"
  }
}
