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

  /**
   * Écrans de batterie par fabricant, du plus utile au plus générique.
   * - Samsung (One UI) : liste « Applications jamais en veille » (action documentée par Samsung,
   *   extra activity_type = 2), puis l'écran Batterie de « Maintenance de l'appareil ».
   * - OnePlus (OxygenOS 11/12) : liste « Optimisation de la batterie », puis « Lancement en chaîne ».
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
        candidates += Intent().setComponent(
          ComponentName("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity")
        )
        candidates += Intent().setComponent(
          ComponentName("com.samsung.android.sm", "com.samsung.android.sm.ui.battery.BatteryActivity")
        )
      }
      manufacturer.contains("oneplus") -> {
        candidates += Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        candidates += Intent().setComponent(
          ComponentName("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity")
        )
      }
    }
    candidates += Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
    candidates += appDetails(context)
    return candidates
  }

  /** Lance le premier intent qui aboutit. Retourne vrai si un écran a été ouvert. */
  fun launchFirst(context: Context, activity: Activity?, candidates: List<Intent>): Boolean {
    for (intent in candidates) {
      if (launch(context, activity, intent)) return true
    }
    return false
  }

  fun launch(context: Context, activity: Activity?, intent: Intent): Boolean =
    try {
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        context.startActivity(Intent(intent).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    } catch (e: ActivityNotFoundException) {
      Log.i(TAG, "not available: $intent")
      false
    } catch (e: SecurityException) {
      Log.i(TAG, "not allowed: $intent")
      false
    }
}
