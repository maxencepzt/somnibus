package expo.modules.somnibusnative.trip

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import expo.modules.somnibusnative.NativeGeofence
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.permissions.PermissionChecks

/**
 * Geofencing API (Play Services) sur l'arrêt de réveil, uniquement si ACCESS_BACKGROUND_LOCATION
 * est accordée (sinon Play Services refuse le géorepérage sur Android 10+). Le géorepérage survit
 * à la mort du processus (pas au redémarrage du téléphone : BootReceiver le réarme).
 */
object GeofenceManager {
  private const val TAG = "SomnibusGeofence"
  private const val GEOFENCE_ID = "somnibus.wake"
  private const val REQUEST_CODE = 4401

  /** Durée de vie maximale d'une zone : un trajet ne dure pas 6 h. */
  private const val EXPIRATION_MS = 6L * 60 * 60 * 1000

  /** Rayon minimal conseillé par Google pour un déclenchement fiable. */
  private const val MIN_RADIUS_METERS = 100f

  private fun pendingIntent(context: Context): PendingIntent {
    val intent = Intent(context, GeofenceBroadcastReceiver::class.java).setAction(GeofenceBroadcastReceiver.ACTION_GEOFENCE)
    // FLAG_MUTABLE obligatoire : Play Services ajoute l'événement de géorepérage dans les extras.
    val mutability = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, PendingIntent.FLAG_UPDATE_CURRENT or mutability)
  }

  /** Retourne vrai si l'enregistrement a été tenté (résultat asynchrone). */
  @SuppressLint("MissingPermission")
  fun register(context: Context, zone: NativeGeofence): Boolean {
    val ctx = context.applicationContext
    if (!PermissionChecks.hasBackgroundLocation(ctx) || !PermissionChecks.hasFineLocation(ctx)) return false
    if (zone.radiusMeters <= 0.0) return false
    val geofence = Geofence.Builder()
      .setRequestId(GEOFENCE_ID)
      .setCircularRegion(zone.latitude, zone.longitude, zone.radiusMeters.toFloat().coerceAtLeast(MIN_RADIUS_METERS))
      .setExpirationDuration(EXPIRATION_MS)
      .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER)
      .setNotificationResponsiveness(5_000)
      .build()
    val request = GeofencingRequest.Builder()
      .setInitialTrigger(GeofencingRequest.INITIAL_TRIGGER_ENTER)
      .addGeofence(geofence)
      .build()
    return try {
      LocationServices.getGeofencingClient(ctx)
        .addGeofences(request, pendingIntent(ctx))
        .addOnFailureListener { e ->
          Log.w(TAG, "addGeofences failed", e)
          SomnibusEvents.emitTrackingError("geofenceUnavailable", e.message ?: "Géorepérage indisponible.")
        }
      true
    } catch (e: SecurityException) {
      SomnibusEvents.emitTrackingError("geofenceUnavailable", e.message ?: "Géorepérage refusé.")
      false
    }
  }

  /** Idempotent. */
  fun remove(context: Context) {
    val ctx = context.applicationContext
    try {
      LocationServices.getGeofencingClient(ctx).removeGeofences(pendingIntent(ctx))
    } catch (e: RuntimeException) {
      Log.w(TAG, "removeGeofences failed", e)
    }
  }
}
