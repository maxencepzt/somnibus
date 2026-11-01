package expo.modules.somnibusnative.trip

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import expo.modules.somnibusnative.NativeAlarmProgram
import expo.modules.somnibusnative.NativeGeofence
import expo.modules.somnibusnative.NativeTripSession
import expo.modules.somnibusnative.NativeTripStatus
import expo.modules.somnibusnative.core.ProgramJson
import org.json.JSONException
import org.json.JSONObject

/**
 * Persistance du trajet actif (SharedPreferences, JSON). Survit à la mort du processus :
 * c'est ce que relisent le service relancé, les receivers (géorepérage, filet, démarrage)
 * et getActiveTrip côté JS.
 *
 * Écritures en commit() (synchrone) : un receiver peut être suivi de près par la mort du processus.
 */
object TripStore {
  private const val TAG = "SomnibusTripStore"
  private const val PREFS = "somnibus.trip"
  private const val KEY_SESSION = "session"
  private const val KEY_ALARMING = "alarming"
  private const val KEY_ALARM_HANDLED = "alarmHandled"
  const val STALE_AFTER_MS = 6L * 60 * 60 * 1000

  class ActiveTrip(
    val sessionId: String,
    val payload: String,
    val geofence: NativeGeofence,
    val program: NativeAlarmProgram,
    val status: NativeTripStatus,
    val alarming: Boolean,
    /** Une alarme (JS, géorepérage ou filet) a déjà sonné pour ce trajet : le natif ne relance plus. */
    val alarmHandled: Boolean,
    /** Epoch ms de startTrip. */
    val savedAt: Long
  ) {
    /** Un trajet ne dure pas plus de quelques heures : au-delà, la persistance est périmée. */
    fun isStale(nowMs: Long): Boolean = nowMs - savedAt > STALE_AFTER_MS
  }

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(context: Context, session: NativeTripSession) {
    val json = JSONObject()
      .put("sessionId", session.sessionId)
      .put("payload", session.payload)
      .put("geofence", ProgramJson.geofenceToJson(session.geofence))
      .put("program", ProgramJson.programToJson(session.program))
      .put("status", ProgramJson.statusToJson(session.status))
      .put("savedAt", System.currentTimeMillis())
    prefs(context).edit()
      .putString(KEY_SESSION, json.toString())
      .putBoolean(KEY_ALARMING, false)
      .putBoolean(KEY_ALARM_HANDLED, false)
      .commit()
  }

  fun load(context: Context): ActiveTrip? {
    val p = prefs(context)
    val raw = p.getString(KEY_SESSION, null) ?: return null
    return try {
      val json = JSONObject(raw)
      ActiveTrip(
        sessionId = json.getString("sessionId"),
        payload = json.optString("payload", ""),
        geofence = ProgramJson.geofenceFromJson(json.getJSONObject("geofence")),
        program = ProgramJson.programFromJson(json.getJSONObject("program")),
        status = ProgramJson.statusFromJson(json.getJSONObject("status")),
        alarming = p.getBoolean(KEY_ALARMING, false),
        alarmHandled = p.getBoolean(KEY_ALARM_HANDLED, false),
        savedAt = json.optLong("savedAt", System.currentTimeMillis())
      )
    } catch (e: JSONException) {
      Log.w(TAG, "corrupted trip, clearing", e)
      clear(context)
      null
    }
  }

  fun hasActiveTrip(context: Context): Boolean = prefs(context).contains(KEY_SESSION)

  fun updateStatus(context: Context, status: NativeTripStatus) {
    val p = prefs(context)
    val raw = p.getString(KEY_SESSION, null) ?: return
    try {
      val json = JSONObject(raw).put("status", ProgramJson.statusToJson(status))
      p.edit().putString(KEY_SESSION, json.toString()).commit()
    } catch (e: JSONException) {
      Log.w(TAG, "updateStatus failed", e)
    }
  }

  /** Marque l'alarme en cours (et donc traitée) pour le trajet actif. Sans trajet, ne fait rien. */
  fun markAlarming(context: Context) {
    val p = prefs(context)
    if (!p.contains(KEY_SESSION)) return
    p.edit().putBoolean(KEY_ALARMING, true).putBoolean(KEY_ALARM_HANDLED, true).commit()
  }

  /** L'alarme a été arrêtée (acquittée) : plus « alarming », mais toujours « traitée ». */
  fun clearAlarming(context: Context) {
    val p = prefs(context)
    if (!p.contains(KEY_SESSION)) return
    p.edit().putBoolean(KEY_ALARMING, false).commit()
  }

  fun clear(context: Context) {
    prefs(context).edit().clear().commit()
  }
}
