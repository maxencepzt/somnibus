package expo.modules.somnibusnative.permissions

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import java.util.Locale

/**
 * Intents vers les écrans de réglages, avec repli. Chaque candidat est essayé dans l'ordre ;
 * startActivity échoue proprement (ActivityNotFoundException / SecurityException) si l'écran
 * n'existe pas sur l'appareil.
 */
object SettingsIntents {
  private const val TAG = "SomnibusSettings"

  fun appDetails(context: Context): Intent =
    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))

  fun notificationSettings(context: Context): Intent =
    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)

  /** Android 14+ : « Intents plein écran » pour l'app. */
  fun fullScreenIntentSettings(context: Context): Intent =
    Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))

  /** Android 12+ : « Alarmes et rappels » pour l'app. */
  fun exactAlarmSettings(context: Context): Intent =
    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}"))

  /** Boîte de dialogue système « Autoriser l'app à toujours s'exécuter en arrière-plan ? ». */
  fun requestIgnoreBatteryOptimizations(context: Context): Intent =
    Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))

  private fun component(pkg: String, cls: String): Intent = Intent().setComponent(ComponentName(pkg, cls))

  /**
   * Écrans de batterie par fabricant, du plus utile au plus générique (aucun n'est garanti :
   * chaque candidat absent est simplement sauté).
   * - Samsung (One UI) : liste « Applications jamais en veille » (action publiée par Samsung,
   *   extra activity_type = 2), puis l'écran Batterie de « Maintenance de l'appareil ».
   * - OnePlus / OPPO / realme (OxygenOS 12+ et ColorOS partagent la base « oplus ») : gestion de la
   *   batterie par app (com.oplus.battery), lancement automatique (com.coloros.safecenter),
   *   lancement en chaîne (com.oneplus.security, OxygenOS 11 et avant).
   * - Tous : liste générique d'optimisation de la batterie, puis détails de l'app.
   */
  fun batteryCandidates(context: Context): List<Intent> {
    val manufacturer = Build.MANUFACTURER.lowercase(Locale.ROOT)
    val candidates = mutableListOf<Intent>()
    when {
      manufacturer.contains("samsung") -> {
        candidates += Intent("com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY")
          .setPackage("com.samsung.android.lool")
          .putExtra("activity_type", 2)
        candidates += component("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity")
        candidates += component("com.samsung.android.sm", "com.samsung.android.sm.ui.battery.BatteryActivity")
      }
      manufacturer.contains("oneplus") || manufacturer.contains("oppo") || manufacturer.contains("realme") -> {
        candidates += component("com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity")
        candidates += component("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity")
        candidates += autoStartCandidates()
      }
    }
    candidates += Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
    candidates += appDetails(context)
    return candidates
  }

  /** Écrans « Lancement automatique » OxygenOS 12 / ColorOS, puis « Lancement en chaîne » OxygenOS ancien. */
  private fun autoStartCandidates(): List<Intent> = listOf(
    component("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
    component("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
    component("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"),
    component("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity")
  )

  /**
   * Lance le premier intent qui aboutit, depuis l'activité au premier plan uniquement (jamais
   * d'écran de réglages ouvert depuis l'arrière-plan). Retourne vrai si un écran a été ouvert.
   */
  fun launchFirst(activity: Activity?, candidates: List<Intent>): Boolean {
    if (activity == null) return false
    for (intent in candidates) {
      if (launch(activity, intent)) return true
    }
    return false
  }

  fun launch(activity: Activity, intent: Intent): Boolean =
    try {
      activity.startActivity(intent)
      true
    } catch (e: ActivityNotFoundException) {
      Log.i(TAG, "not available: $intent")
      false
    } catch (e: SecurityException) {
      Log.i(TAG, "not allowed: $intent")
      false
    }
}
