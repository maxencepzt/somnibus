package expo.modules.somnibusnative.core

import expo.modules.somnibusnative.NativeAlarmProgram
import expo.modules.somnibusnative.NativeAlarmStep
import expo.modules.somnibusnative.NativeGeofence
import expo.modules.somnibusnative.NativeSoundRoute
import expo.modules.somnibusnative.NativeSoundSpec
import expo.modules.somnibusnative.NativeTripPhase
import expo.modules.somnibusnative.NativeTripStatus
import expo.modules.somnibusnative.NativeVibrationSegment
import expo.modules.somnibusnative.NativeVibrationSpec
import org.json.JSONArray
import org.json.JSONObject

/** Sérialisation JSON (org.json) des Records persistés par TripStore. */
object ProgramJson {
  fun vibrationToJson(spec: NativeVibrationSpec): JSONObject {
    val segments = JSONArray()
    spec.segments.forEach { segment ->
      segments.put(JSONObject().put("durationMs", segment.durationMs).put("amplitude", segment.amplitude))
    }
    return JSONObject()
      .put("segments", segments)
      .put("repeat", spec.repeat)
      .put("intensity", spec.intensity)
  }

  fun vibrationFromJson(json: JSONObject): NativeVibrationSpec {
    val segmentsJson = json.optJSONArray("segments") ?: JSONArray()
    val segments = ArrayList<NativeVibrationSegment>(segmentsJson.length())
    for (i in 0 until segmentsJson.length()) {
      val s = segmentsJson.optJSONObject(i) ?: continue
      segments.add(
        NativeVibrationSegment().apply {
          durationMs = s.optDouble("durationMs", 0.0)
          amplitude = s.optDouble("amplitude", 0.0)
        }
      )
    }
    return NativeVibrationSpec().apply {
      this.segments = segments
      repeat = json.optBoolean("repeat", false)
      intensity = json.optDouble("intensity", 1.0)
    }
  }

  fun soundToJson(spec: NativeSoundSpec): JSONObject =
    JSONObject()
      .put("soundId", spec.soundId)
      .put("volume", spec.volume)
      .put("route", spec.route.value)

  fun soundFromJson(json: JSONObject): NativeSoundSpec =
    NativeSoundSpec().apply {
      soundId = json.optString("soundId", "silence")
      volume = json.optDouble("volume", 1.0)
      route = NativeSoundRoute.fromValue(json.optString("route", "headphones"))
    }

  fun programToJson(program: NativeAlarmProgram): JSONObject {
    val steps = JSONArray()
    program.steps.forEach { step ->
      val stepJson = JSONObject().put("afterMs", step.afterMs)
      step.sound?.let { stepJson.put("sound", soundToJson(it)) }
      step.vibration?.let { stepJson.put("vibration", vibrationToJson(it)) }
      steps.put(stepJson)
    }
    return JSONObject()
      .put("steps", steps)
      .put("onHeadphonesLost", vibrationToJson(program.onHeadphonesLost))
      .put("title", program.title)
      .put("body", program.body)
  }

  fun programFromJson(json: JSONObject): NativeAlarmProgram {
    val stepsJson = json.optJSONArray("steps") ?: JSONArray()
    val steps = ArrayList<NativeAlarmStep>(stepsJson.length())
    for (i in 0 until stepsJson.length()) {
      val s = stepsJson.optJSONObject(i) ?: continue
      steps.add(
        NativeAlarmStep().apply {
          afterMs = s.optDouble("afterMs", 0.0)
          sound = s.optJSONObject("sound")?.let { soundFromJson(it) }
          vibration = s.optJSONObject("vibration")?.let { vibrationFromJson(it) }
        }
      )
    }
    return NativeAlarmProgram().apply {
      this.steps = steps
      onHeadphonesLost = json.optJSONObject("onHeadphonesLost")?.let { vibrationFromJson(it) } ?: NativeVibrationSpec()
      title = json.optString("title", "")
      body = json.optString("body", "")
    }
  }

  fun statusToJson(status: NativeTripStatus): JSONObject =
    JSONObject()
      .put("lineShortName", status.lineShortName)
      .put("lineColor", status.lineColor)
      .put("lineTextColor", status.lineTextColor)
      .put("wakeStationName", status.wakeStationName)
      .put("destinationName", status.destinationName)
      .put("stopsBeforeWake", status.stopsBeforeWake)
      .put("phase", status.phase.value)

  fun statusFromJson(json: JSONObject): NativeTripStatus =
    NativeTripStatus().apply {
      lineShortName = json.optString("lineShortName", "")
      lineColor = json.optString("lineColor", "")
      lineTextColor = json.optString("lineTextColor", "")
      wakeStationName = json.optString("wakeStationName", "")
      destinationName = json.optString("destinationName", "")
      stopsBeforeWake = json.optDouble("stopsBeforeWake", 0.0)
      phase = NativeTripPhase.fromValue(json.optString("phase", "riding"))
    }

  fun geofenceToJson(geofence: NativeGeofence): JSONObject =
    JSONObject()
      .put("latitude", geofence.latitude)
      .put("longitude", geofence.longitude)
      .put("radiusMeters", geofence.radiusMeters)

  fun geofenceFromJson(json: JSONObject): NativeGeofence =
    NativeGeofence().apply {
      latitude = json.optDouble("latitude", 0.0)
      longitude = json.optDouble("longitude", 0.0)
      radiusMeters = json.optDouble("radiusMeters", 0.0)
    }

  /**
   * Programme de repli (filet déclenché sans trajet persisté, cas anormal) : vibration seule,
   * pour ne jamais faire sonner le haut-parleur sans savoir ce que l'utilisateur a choisi.
   */
  fun fallbackProgram(title: String, body: String): NativeAlarmProgram {
    val pulses = NativeVibrationSpec().apply {
      segments = listOf(
        NativeVibrationSegment().apply { durationMs = 800.0; amplitude = 1.0 },
        NativeVibrationSegment().apply { durationMs = 400.0; amplitude = 0.0 }
      )
      repeat = true
      intensity = 1.0
    }
    return NativeAlarmProgram().apply {
      steps = listOf(
        NativeAlarmStep().apply {
          afterMs = 0.0
          vibration = pulses
          sound = null
        }
      )
      onHeadphonesLost = pulses
      this.title = title
      this.body = body
    }
  }
}
