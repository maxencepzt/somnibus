package expo.modules.somnibusnative.permissions

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat

/** Vérifications synchrones, utilisables sans module Expo (service, receivers). */
object PermissionChecks {
  private fun granted(context: Context, permission: String): Boolean =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

  /** Position précise accordée (la précision approximative ne suffit pas pour se réveiller à la bonne gare). */
  fun hasFineLocation(context: Context): Boolean = granted(context, Manifest.permission.ACCESS_FINE_LOCATION)

  /** Au moins une permission de localisation : suffit pour démarrer le service de type location. */
  fun hasForegroundLocation(context: Context): Boolean =
    hasFineLocation(context) || granted(context, Manifest.permission.ACCESS_COARSE_LOCATION)

  /** « Toujours autoriser » (Android 10+) ; avant Android 10, implicite avec la localisation. */
  fun hasBackgroundLocation(context: Context): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      granted(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
    } else {
      hasForegroundLocation(context)
    }

  fun canScheduleExactAlarms(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return am.canScheduleExactAlarms()
  }

  fun isIgnoringBatteryOptimizations(context: Context): Boolean {
    val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    return pm.isIgnoringBatteryOptimizations(context.packageName)
  }
}
