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

  /** Durée de vie maximale d'un trajet persisté. */
  const val MAX_TRIP_AGE_MS = 3L * 60 * 60 * 1000

  /** Marge après l'arrivée estimée avant de considérer le trajet comme périmé (retards). */
  const val ARRIVAL_MARGIN_MS = 30L * 60 * 1000

  class ActiveTrip(
    val sessionId: String,
    val payload: String,
    val geofence: NativeGeofence,
    val program: NativeAlarmProgram,
    val status: NativeTripStatus,
    val alarming: Boolean,
    /** Une alarme (JS, géorepérage ou filet) a déjà sonné pour ce trajet : le natif ne relance plus. */
    val alarmHandled: Boolean,
    /** Epoch ms du premier startTrip de cette session. */
    val savedAt: Long,
    /** Epoch ms après lequel le trajet persisté est périmé. */
    val expiresAt: Long
  ) {
    fun isStale(nowMs: Long): Boolean = nowMs > expiresAt
  }

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /**
   * Enregistre la session. Même `sessionId` que le trajet déjà persisté (JS qui rappelle startTrip
   * après une relance) : `alarming`, `alarmHandled` et `savedAt` sont conservés, rien n'est remis
   * à zéro. Nouvelle session : état d'alarme réinitialisé.
   */
  fun save(context: Context, session: NativeTripSession) {
    val p = prefs(context)
    val previous = load(context)
    val sameSession = previous != null && previous.sessionId == session.sessionId
    val json = JSONObject()
      .put("sessionId", session.sessionId)
      .put("payload", session.payload)
      .put("geofence", ProgramJson.geofenceToJson(session.geofence))
      .put("program", ProgramJson.programToJson(session.program))
      .put("status", ProgramJson.statusToJson(session.status))
      .put("savedAt", if (sameSession) previous!!.savedAt else System.currentTimeMillis())
    p.edit()
      .putString(KEY_SESSION, json.toString())
      .putBoolean(KEY_ALARMING, sameSession && previous!!.alarming)
      .putBoolean(KEY_ALARM_HANDLED, sameSession && previous!!.alarmHandled)
      .commit()
  }

  fun load(context: Context): ActiveTrip? {
    val p = prefs(context)
    val raw = p.getString(KEY_SESSION, null) ?: return null
    return try {
      val json = JSONObject(raw)
      val payload = json.optString("payload", "")
      val savedAt = json.optLong("savedAt", System.currentTimeMillis())
      ActiveTrip(
        sessionId = json.getString("sessionId"),
        payload = payload,
        geofence = ProgramJson.geofenceFromJson(json.getJSONObject("geofence")),
        program = ProgramJson.programFromJson(json.getJSONObject("program")),
        status = ProgramJson.statusFromJson(json.getJSONObject("status")),
        alarming = p.getBoolean(KEY_ALARMING, false),
        alarmHandled = p.getBoolean(KEY_ALARM_HANDLED, false),
        savedAt = savedAt,
        expiresAt = expiresAt(savedAt, payload)
      )
    } catch (e: JSONException) {
      Log.w(TAG, "corrupted trip, clearing", e)
      clear(context)
      null
    }
  }

  fun hasActiveTrip(context: Context): Boolean = prefs(context).contains(KEY_SESSION)

  /**
   * Fin de validité : arrivée estimée + [ARRIVAL_MARGIN_MS] si le payload JS la fournit
   * (`plan.estimatedArrivalAt`, format v1 de l'adaptateur, lu au mieux), plafonnée à
   * [MAX_TRIP_AGE_MS] après le démarrage ; sinon démarrage + [MAX_TRIP_AGE_MS].
   */
  fun expiresAt(savedAt: Long, payload: String): Long {
    val cap = savedAt + MAX_TRIP_AGE_MS
    val arrival = try {
      JSONObject(payload).optJSONObject("plan")?.optLong("estimatedArrivalAt", 0L) ?: 0L
    } catch (e: JSONException) {
      0L
    }
    return if (arrival > savedAt) minOf(arrival + ARRIVAL_MARGIN_MS, cap) else cap
  }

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
