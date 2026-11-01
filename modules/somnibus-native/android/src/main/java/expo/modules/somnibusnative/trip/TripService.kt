package expo.modules.somnibusnative.trip

import android.annotation.SuppressLint
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationManager
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import expo.modules.somnibusnative.NativeGeofence
import expo.modules.somnibusnative.NativeLocationFix
import expo.modules.somnibusnative.NativeTripStatus
import expo.modules.somnibusnative.alarm.AlarmEngine
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.Notifications
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.permissions.PermissionChecks

/**
 * Service au premier plan du trajet.
 *
 * Mode suivi (type `location`) : démarré par startTrip depuis l'app au premier plan ; Fused Location
 * haute précision toutes les ~3 s ; émet onLocation quand JS est là ; contrôle de distance natif
 * vers la zone de réveil (indépendant de JS) ; notification persistante.
 *
 * Mode maintien (type `mediaPlayback`) : garde le processus vivant pendant une alarme déclenchée
 * sans suivi (géorepérage ou filet après mort du processus) ou pendant le banc d'essai.
 *
 * START_STICKY : si le système tue le processus pendant un trajet, il relance le service (intent
 * null) ; on relit TripStore et on reprend le suivi si c'est encore autorisé.
 */
class TripService : Service() {
  private var fused: FusedLocationProviderClient? = null
  private var tracking = false
  private var inForeground = false
  private var geofence: NativeGeofence? = null
  private var status: NativeTripStatus? = null
  private var locationAvailable = true

  private val locationCallback = object : LocationCallback() {
    override fun onLocationResult(result: LocationResult) {
      result.locations.forEach { onLocation(it) }
    }

    override fun onLocationAvailability(availability: LocationAvailability) {
      val available = availability.isLocationAvailable
      if (!available && locationAvailable) {
        SomnibusEvents.emitTrackingError("locationUnavailable", "Aucune position disponible pour le moment.")
      }
      locationAvailable = available
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    ensureAlarmListener()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START_TRACKING -> {
        if (goForeground(tracking = true)) startTracking() else stopIfIdle()
      }
      ACTION_KEEP_ALIVE -> {
        goForeground(tracking = this.tracking)
        stopIfIdle()
      }
      ACTION_REPOST -> {
        // Démarré par startService (notification balayée) : pas de startForeground ici.
        if (inForeground) refreshNotification() else stopIfIdle()
      }
      null -> restartAfterProcessDeath()
      else -> stopIfIdle()
    }
    return START_STICKY
  }

  override fun onDestroy() {
    stopLocationUpdates()
    tracking = false
    inForeground = false
    if (instance === this) instance = null
    super.onDestroy()
  }

  // ---------------------------------------------------------------------------
  // Premier plan
  // ---------------------------------------------------------------------------

  /**
   * Passe au premier plan. En mode suivi : type location ; sinon type mediaPlayback.
   * Si le type location est refusé (Android 14+ sans permission « pendant l'utilisation » valide,
   * service relancé en arrière-plan), on se rabat sur mediaPlayback pour honorer le contrat
   * startForegroundService (sinon plantage), et on signale l'erreur. Retourne vrai si le mode
   * demandé a été obtenu.
   */
  private fun goForeground(tracking: Boolean): Boolean {
    val notification = TripNotification.build(this, status ?: TripStore.load(this)?.status, tracking)
    if (tracking) {
      try {
        ServiceCompat.startForeground(
          this,
          Notifications.TRIP_NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        )
        inForeground = true
        return true
      } catch (e: RuntimeException) {
        // SecurityException (type location refusé) ou IllegalStateException (démarrage en arrière-plan refusé).
        Log.w(TAG, "startForeground(location) refused", e)
        SomnibusEvents.emitTrackingError("serviceStopped", "Le suivi en arrière-plan a été refusé par le système.")
      }
    }
    return try {
      ServiceCompat.startForeground(
        this,
        Notifications.TRIP_NOTIFICATION_ID,
        TripNotification.build(this, null, tracking = false),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      )
      inForeground = true
      !tracking
    } catch (e: RuntimeException) {
      Log.w(TAG, "startForeground(mediaPlayback) refused", e)
      false
    }
  }

  private fun refreshNotification() {
    if (!inForeground) return
    try {
      Notifications.manager(this).notify(
        Notifications.TRIP_NOTIFICATION_ID,
        TripNotification.build(this, status, tracking)
      )
    } catch (e: SecurityException) {
      Log.w(TAG, "notify failed", e)
    }
  }

  private fun stopIfIdle() {
    if (tracking || keepAliveReasons.isNotEmpty()) return
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    inForeground = false
    stopSelf()
  }

  // ---------------------------------------------------------------------------
  // Suivi
  // ---------------------------------------------------------------------------

  private fun restartAfterProcessDeath() {
    val trip = TripStore.load(this)
    if (trip == null) {
      // Relance « collante » sans trajet : rien à faire. On passe brièvement au premier plan si
      // le système l'exige, puis on s'arrête.
      goForeground(tracking = false)
      stopIfIdle()
      return
    }
    status = trip.status
    if (trip.alarming && !AlarmEngine.main.isPlaying) {
      // Processus tué pendant une alarme non acquittée : on la reprend (sans réémettre onNativeAlarm,
      // JS lira `alarming` dans getActiveTrip).
      acquireKeepAlive(this, REASON_ALARM)
      AlarmEngine.main.play(this, trip.program, fullScreen = !AppState.isInForeground)
    }
    if (goForeground(tracking = true)) startTracking() else stopIfIdle()
  }

  private fun startTracking() {
    val trip = TripStore.load(this)
    if (trip == null) {
      tracking = false
      stopIfIdle()
      return
    }
    geofence = trip.geofence
    status = trip.status
    tracking = true
    locationAvailable = true
    refreshNotification()
    startLocationUpdates()
  }

  private fun stopTrackingInternal() {
    tracking = false
    geofence = null
    status = null
    stopLocationUpdates()
    if (keepAliveReasons.isNotEmpty()) {
      // Une alarme ou un test continue : la notification passe en « Alarme en cours ».
      refreshNotification()
    }
    stopIfIdle()
  }

  @SuppressLint("MissingPermission")
  private fun startLocationUpdates() {
    if (!PermissionChecks.hasForegroundLocation(this)) {
      SomnibusEvents.emitTrackingError("permissionRevoked", "La permission de localisation a été retirée.")
      return
    }
    val client = fused ?: LocationServices.getFusedLocationProviderClient(this).also { fused = it }
    val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LOCATION_INTERVAL_MS)
      .setMinUpdateIntervalMillis(LOCATION_MIN_INTERVAL_MS)
      .setWaitForAccurateLocation(false)
      .build()
    try {
      client.removeLocationUpdates(locationCallback)
      client.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
        .addOnFailureListener { e ->
          Log.w(TAG, "requestLocationUpdates failed", e)
          SomnibusEvents.emitTrackingError("locationUnavailable", e.message ?: "Fused Location indisponible.")
        }
    } catch (e: SecurityException) {
      SomnibusEvents.emitTrackingError("permissionRevoked", e.message ?: "Permission de localisation refusée.")
    }
  }

  private fun stopLocationUpdates() {
    fused?.removeLocationUpdates(locationCallback)
  }

  private fun onLocation(location: Location) {
    val fix = NativeLocationFix().apply {
      latitude = location.latitude
      longitude = location.longitude
      accuracyMeters = if (location.hasAccuracy()) location.accuracy.toDouble() else -1.0
      timestamp = location.time.toDouble()
      source = sourceOf(location)
    }
    SomnibusEvents.emitLocation(fix)
    checkZone(location)
  }

  /** Contrôle de distance natif : indépendant de JS, sert de géorepérage sans ACCESS_BACKGROUND_LOCATION. */
  private fun checkZone(location: Location) {
    val zone = geofence ?: return
    if (zone.radiusMeters <= 0.0) return
    if (!location.hasAccuracy() || location.accuracy > zone.radiusMeters) return
    val result = FloatArray(1)
    Location.distanceBetween(location.latitude, location.longitude, zone.latitude, zone.longitude, result)
    if (result[0] <= zone.radiusMeters) {
      TripController.onZoneEntered(this, "geofence")
    }
  }

  companion object {
    private const val TAG = "SomnibusTripService"
    const val ACTION_START_TRACKING = "expo.modules.somnibusnative.action.START_TRACKING"
    const val ACTION_KEEP_ALIVE = "expo.modules.somnibusnative.action.KEEP_ALIVE"
    const val ACTION_REPOST = "expo.modules.somnibusnative.action.REPOST_NOTIFICATION"

    private const val LOCATION_INTERVAL_MS = 3_000L
    private const val LOCATION_MIN_INTERVAL_MS = 2_000L
    private const val FUSED_ACCURATE_METERS = 25f

    @Volatile
    private var instance: TripService? = null

    /** Raisons de rester vivant hors suivi ("alarm", "bench"). Thread principal uniquement. */
    private val keepAliveReasons = mutableSetOf<String>()
    private var alarmListenerInstalled = false

    val isTracking: Boolean
      get() = instance?.tracking == true

    /**
     * Démarre le suivi. Doit être appelé avec l'app au premier plan.
     * @throws IllegalStateException si le système refuse (ForegroundServiceStartNotAllowedException, API 31+).
     */
    fun startTracking(context: Context) {
      val intent = Intent(context, TripService::class.java).setAction(ACTION_START_TRACKING)
      ContextCompat.startForegroundService(context, intent)
    }

    fun stopTracking() {
      SomnibusEvents.runOnMain { instance?.stopTrackingInternal() }
    }

    fun updateStatus(newStatus: NativeTripStatus?) {
      SomnibusEvents.runOnMain {
        val service = instance ?: return@runOnMain
        service.status = newStatus
        service.refreshNotification()
      }
    }

    /** Garde le processus vivant (alarme, banc d'essai). Démarre le service si besoin. */
    fun acquireKeepAlive(context: Context, reason: String) {
      val ctx = context.applicationContext
      SomnibusEvents.runOnMain {
        ensureAlarmListener()
        keepAliveReasons.add(reason)
        if (instance != null) return@runOnMain
        try {
          ContextCompat.startForegroundService(ctx, Intent(ctx, TripService::class.java).setAction(ACTION_KEEP_ALIVE))
        } catch (e: RuntimeException) {
          // Démarrage en arrière-plan refusé : l'alarme joue tant que le processus vit.
          Log.w(TAG, "keep-alive service refused", e)
        }
      }
    }

    fun releaseKeepAlive(reason: String) {
      SomnibusEvents.runOnMain {
        keepAliveReasons.remove(reason)
        val service = instance ?: return@runOnMain
        if (!service.tracking && keepAliveReasons.isEmpty()) service.stopIfIdle()
      }
    }

    private fun ensureAlarmListener() {
      if (alarmListenerInstalled) return
      alarmListenerInstalled = true
      AlarmEngine.main.addStateListener { playing -> if (!playing) releaseKeepAlive(REASON_ALARM) }
    }

    const val REASON_ALARM = "alarm"
    const val REASON_BENCH = "bench"

    /**
     * Source de la position. Fused renvoie le fournisseur « fused » : on se rabat sur la précision
     * (<= 25 m : très probablement GNSS ; sinon réseau cellulaire / Wi-Fi).
     */
    fun sourceOf(location: Location): String =
      when {
        location.provider == LocationManager.GPS_PROVIDER -> "gps"
        location.provider == LocationManager.NETWORK_PROVIDER -> "network"
        !location.hasAccuracy() -> "unknown"
        location.accuracy <= FUSED_ACCURATE_METERS -> "gps"
        else -> "network"
      }
  }
}
