package expo.modules.somnibusnative.permissions

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.interfaces.permissions.Permissions
import expo.modules.interfaces.permissions.PermissionsResponse
import expo.modules.interfaces.permissions.PermissionsResponseListener
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.somnibusnative.NativePermissionKind
import expo.modules.somnibusnative.NativePermissionStatus
import expo.modules.somnibusnative.alarm.AlarmNotifier
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.Notifications

/**
 * Permissions Somnibus.
 *
 * Permissions d'exécution (localisation, notifications 13+) : API de permissions d'Expo
 * (`appContext.permissions`), qui distingue « jamais demandée » (notDetermined) de « refusée ».
 * Accès spéciaux (plein écran 14+, alarmes exactes 12+, batterie) : on ouvre l'écran de réglage et
 * la promesse est résolue au retour de l'app au premier plan avec l'état relu.
 */
class PermissionsGateway(
  private val contextProvider: () -> Context?,
  private val activityProvider: () -> Activity?,
  private val expoPermissions: () -> Permissions?
) {
  private class PendingSettings(val kind: NativePermissionKind, val callback: (String) -> Unit, val launchedAt: Long)

  private var pending: PendingSettings? = null

  // ---------------------------------------------------------------------------
  // Statut
  // ---------------------------------------------------------------------------

  fun status(kind: NativePermissionKind, callback: (String) -> Unit) {
    val ctx = contextProvider() ?: return callback(NativePermissionStatus.DENIED)
    when (kind) {
      NativePermissionKind.LOCATION_FOREGROUND -> runtimeStatus(ctx, LOCATION_PERMISSIONS, ::locationResult, callback)
      NativePermissionKind.LOCATION_ALWAYS ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          runtimeStatus(ctx, arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), ::singleResult, callback)
        } else {
          runtimeStatus(ctx, LOCATION_PERMISSIONS, ::locationResult, callback)
        }
      NativePermissionKind.NOTIFICATIONS ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          runtimeStatus(ctx, arrayOf(Manifest.permission.POST_NOTIFICATIONS), ::singleResult) { result ->
            callback(withAlarmChannel(ctx, result))
          }
        } else {
          callback(withAlarmChannel(ctx, if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) GRANTED else DENIED))
        }
      else -> callback(specialStatus(ctx, kind))
    }
  }

  /**
   * Permission accordée mais notifications de l'app ou canal d'alarme désactivés dans les réglages :
   * l'alarme plein écran ne peut pas s'afficher, on rend `denied`.
   */
  private fun withAlarmChannel(ctx: Context, status: String): String =
    if (status == GRANTED && !Notifications.canPost(ctx)) DENIED else status

  /** Accès spéciaux et cas sans dialogue : réponse synchrone. */
  private fun specialStatus(ctx: Context, kind: NativePermissionKind): String =
    when (kind) {
      NativePermissionKind.ALARMS -> NOT_APPLICABLE
      NativePermissionKind.FULL_SCREEN_INTENT ->
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          NOT_APPLICABLE
        } else if (AlarmNotifier.canUseFullScreenIntent(ctx)) {
          GRANTED
        } else {
          DENIED
        }
      NativePermissionKind.EXACT_ALARM ->
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
          NOT_APPLICABLE
        } else if (PermissionChecks.canScheduleExactAlarms(ctx)) {
          GRANTED
        } else {
          DENIED
        }
      NativePermissionKind.BATTERY_OPTIMIZATION ->
        if (PermissionChecks.isIgnoringBatteryOptimizations(ctx)) GRANTED else DENIED
      NativePermissionKind.NOTIFICATIONS ->
        if (Notifications.canPost(ctx)) GRANTED else DENIED
      NativePermissionKind.LOCATION_FOREGROUND, NativePermissionKind.LOCATION_ALWAYS -> DENIED
    }

  // ---------------------------------------------------------------------------
  // Demande
  // ---------------------------------------------------------------------------

  fun request(kind: NativePermissionKind, callback: (String) -> Unit) {
    val ctx = contextProvider() ?: return callback(DENIED)
    when (kind) {
      NativePermissionKind.LOCATION_FOREGROUND -> askRuntime(ctx, LOCATION_PERMISSIONS, ::locationResult, callback)
      NativePermissionKind.LOCATION_ALWAYS -> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
          askRuntime(ctx, LOCATION_PERMISSIONS, ::locationResult, callback)
        } else if (!PermissionChecks.hasForegroundLocation(ctx)) {
          // Android 11+ ignore une demande d'arrière-plan sans accès « pendant l'utilisation » :
          // JS doit d'abord demander locationForeground.
          status(kind, callback)
        } else {
          // Android 11+ : ouvre l'écran système où choisir « Toujours autoriser ».
          askRuntime(ctx, arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), ::singleResult, callback)
        }
      }
      NativePermissionKind.NOTIFICATIONS ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          askRuntime(ctx, arrayOf(Manifest.permission.POST_NOTIFICATIONS), ::singleResult) { result ->
            callback(withAlarmChannel(ctx, result))
          }
        } else if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
          callback(GRANTED)
        } else {
          openSettingsAndWait(ctx, kind, listOf(SettingsIntents.notificationSettings(ctx)), callback)
        }
      NativePermissionKind.ALARMS -> callback(NOT_APPLICABLE)
      NativePermissionKind.FULL_SCREEN_INTENT -> {
        val current = specialStatus(ctx, kind)
        if (current != DENIED || Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          callback(current)
        } else {
          openSettingsAndWait(ctx, kind, listOf(SettingsIntents.fullScreenIntentSettings(ctx), SettingsIntents.notificationSettings(ctx)), callback)
        }
      }
      NativePermissionKind.EXACT_ALARM -> {
        val current = specialStatus(ctx, kind)
        if (current != DENIED || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
          callback(current)
        } else {
          openSettingsAndWait(ctx, kind, listOf(SettingsIntents.exactAlarmSettings(ctx), SettingsIntents.appDetails(ctx)), callback)
        }
      }
      NativePermissionKind.BATTERY_OPTIMIZATION -> {
        if (PermissionChecks.isIgnoringBatteryOptimizations(ctx)) {
          callback(GRANTED)
        } else {
          val candidates = listOf(SettingsIntents.requestIgnoreBatteryOptimizations(ctx)) + SettingsIntents.batteryCandidates(ctx)
          openSettingsAndWait(ctx, kind, candidates, callback)
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Réglages
  // ---------------------------------------------------------------------------

  enum class OpenResult { OPENED, NO_FOREGROUND_ACTIVITY, UNAVAILABLE }

  /** Activité React seulement si l'app est au premier plan : jamais de réglages ouverts depuis l'arrière-plan. */
  private fun foregroundActivity(): Activity? = if (AppState.isInForeground) activityProvider() else null

  fun openSettings(kind: NativePermissionKind): OpenResult {
    val ctx = contextProvider() ?: return OpenResult.UNAVAILABLE
    val activity = foregroundActivity() ?: return OpenResult.NO_FOREGROUND_ACTIVITY
    val candidates = when (kind) {
      NativePermissionKind.NOTIFICATIONS -> listOf(SettingsIntents.notificationSettings(ctx), SettingsIntents.appDetails(ctx))
      NativePermissionKind.FULL_SCREEN_INTENT ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          listOf(SettingsIntents.fullScreenIntentSettings(ctx), SettingsIntents.notificationSettings(ctx))
        } else {
          listOf(SettingsIntents.notificationSettings(ctx))
        }
      NativePermissionKind.EXACT_ALARM ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          listOf(SettingsIntents.exactAlarmSettings(ctx), SettingsIntents.appDetails(ctx))
        } else {
          listOf(SettingsIntents.appDetails(ctx))
        }
      NativePermissionKind.BATTERY_OPTIMIZATION -> SettingsIntents.batteryCandidates(ctx)
      NativePermissionKind.LOCATION_FOREGROUND,
      NativePermissionKind.LOCATION_ALWAYS,
      NativePermissionKind.ALARMS -> listOf(SettingsIntents.appDetails(ctx))
    }
    return if (SettingsIntents.launchFirst(activity, candidates)) OpenResult.OPENED else OpenResult.UNAVAILABLE
  }

  /** À appeler quand l'activité React revient au premier plan. */
  fun onHostResume() {
    val p = pending ?: return
    // Ignore une reprise immédiate (l'écran de réglage n'a pas encore pris la main).
    if (SystemClock.elapsedRealtime() - p.launchedAt < MIN_SETTINGS_DURATION_MS) return
    pending = null
    status(p.kind, p.callback)
  }

  private fun openSettingsAndWait(ctx: Context, kind: NativePermissionKind, candidates: List<Intent>, callback: (String) -> Unit) {
    // Une demande précédente restée en suspens est résolue avec l'état courant.
    pending?.let { previous ->
      pending = null
      status(previous.kind, previous.callback)
    }
    val activity = foregroundActivity()
    if (activity == null) {
      // Impossible de demander sans écran au premier plan : la demande n'a pas eu lieu.
      callback(NOT_DETERMINED)
      return
    }
    val entry = PendingSettings(kind, callback, SystemClock.elapsedRealtime())
    pending = entry
    if (!SettingsIntents.launchFirst(activity, candidates)) {
      pending = null
      status(kind, callback)
    }
  }

  // ---------------------------------------------------------------------------
  // Permissions d'exécution via Expo
  // ---------------------------------------------------------------------------

  private fun runtimeStatus(
    ctx: Context,
    permissions: Array<String>,
    reducer: (Map<String, PermissionsResponse>) -> String,
    callback: (String) -> Unit
  ) {
    val expo = expoPermissions()
    if (expo == null) {
      callback(fallbackStatus(ctx, permissions))
      return
    }
    expo.getPermissions(PermissionsResponseListener { result -> callback(reducer(result)) }, *permissions)
  }

  private fun askRuntime(
    ctx: Context,
    permissions: Array<String>,
    reducer: (Map<String, PermissionsResponse>) -> String,
    callback: (String) -> Unit
  ) {
    val expo = expoPermissions()
    if (expo == null) {
      callback(fallbackStatus(ctx, permissions))
      return
    }
    expo.askForPermissions(PermissionsResponseListener { result -> callback(reducer(result)) }, *permissions)
  }

  private fun fallbackStatus(ctx: Context, permissions: Array<String>): String =
    if (permissions.all { ContextCompat.checkSelfPermission(ctx, it) == PackageManager.PERMISSION_GRANTED }) GRANTED else DENIED

  companion object {
    private const val GRANTED = NativePermissionStatus.GRANTED
    private const val DENIED = NativePermissionStatus.DENIED
    private const val NOT_DETERMINED = NativePermissionStatus.NOT_DETERMINED
    private const val NOT_APPLICABLE = NativePermissionStatus.NOT_APPLICABLE
    private const val MIN_SETTINGS_DURATION_MS = 300L

    private val LOCATION_PERMISSIONS = arrayOf(
      Manifest.permission.ACCESS_FINE_LOCATION,
      Manifest.permission.ACCESS_COARSE_LOCATION
    )
  }
}

private fun toStatus(status: PermissionsStatus?): String =
  when (status) {
    PermissionsStatus.GRANTED -> NativePermissionStatus.GRANTED
    PermissionsStatus.DENIED -> NativePermissionStatus.DENIED
    else -> NativePermissionStatus.NOT_DETERMINED
  }

/** Une seule permission demandée. */
private fun singleResult(result: Map<String, PermissionsResponse>): String =
  toStatus(result.values.firstOrNull()?.status)

/**
 * Localisation : « granted » seulement avec la position précise (FINE). Position approximative
 * seule => « denied » (insuffisant pour se réveiller à la bonne gare).
 */
private fun locationResult(result: Map<String, PermissionsResponse>): String {
  val fine = result[Manifest.permission.ACCESS_FINE_LOCATION]?.status
  val coarse = result[Manifest.permission.ACCESS_COARSE_LOCATION]?.status
  return when {
    fine == PermissionsStatus.GRANTED -> NativePermissionStatus.GRANTED
    fine == PermissionsStatus.DENIED || coarse == PermissionsStatus.DENIED || coarse == PermissionsStatus.GRANTED -> NativePermissionStatus.DENIED
    else -> NativePermissionStatus.NOT_DETERMINED
  }
}
