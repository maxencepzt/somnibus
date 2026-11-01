package expo.modules.somnibusnative.bench

import android.content.Context
import org.json.JSONArray

/**
 * Pilotes de vibration préférés (persistés). Sur Android, sans effet réel : seul le Vibrator
 * système existe. Conservé pour que le banc d'essai JS ait le même comportement sur les deux OS.
 */
object DriverPreferences {
  private const val PREFS = "somnibus.bench"
  private const val KEY_DRIVERS = "preferredVibrationDrivers"

  fun save(context: Context, drivers: List<String>) {
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_DRIVERS, JSONArray(drivers).toString())
      .apply()
  }

  fun load(context: Context): List<String> {
    val raw = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      .getString(KEY_DRIVERS, null) ?: return listOf("auto")
    val array = JSONArray(raw)
    return (0 until array.length()).map { array.getString(it) }
  }
}
