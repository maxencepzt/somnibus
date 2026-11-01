package expo.modules.somnibusnative

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable

/*
 * Miroir Kotlin de modules/somnibus-native/src/SomnibusNative.types.ts (contrat figé).
 * Mêmes noms, mêmes champs. Nombres JS -> Double (epoch ms et durées compris).
 * Les unions de chaînes littérales sont des enums Enumerable dont la valeur est la chaîne JS.
 * Les types sortants (retours, événements) ont des champs String pour éviter toute ambiguïté
 * de conversion d'enum vers JS, et exposent toMap() pour sendEvent.
 */

// ---------------------------------------------------------------------------
// Alarme
// ---------------------------------------------------------------------------

class NativeVibrationSegment : Record {
  @Field var durationMs: Double = 0.0

  /** 0 = pause, 1 = intensité maximale. */
  @Field var amplitude: Double = 0.0
}

class NativeVibrationSpec : Record {
  @Field var segments: List<NativeVibrationSegment> = emptyList()
  @Field var repeat: Boolean = false

  /** Multiplicateur appliqué aux amplitudes, 0..1. */
  @Field var intensity: Double = 1.0
}

enum class NativeSoundRoute(val value: String) : Enumerable {
  HEADPHONES("headphones"),
  ANY("any");

  companion object {
    fun fromValue(value: String?): NativeSoundRoute = entries.firstOrNull { it.value == value } ?: HEADPHONES
  }
}

class NativeSoundSpec : Record {
  /** 'gentleChime' | 'classicAlarm' | 'risingTone' | 'silence'. */
  @Field var soundId: String = "silence"
  @Field var volume: Double = 1.0
  @Field var route: NativeSoundRoute = NativeSoundRoute.HEADPHONES
}

class NativeAlarmStep : Record {
  @Field var afterMs: Double = 0.0
  @Field var sound: NativeSoundSpec? = null
  @Field var vibration: NativeVibrationSpec? = null
}

class NativeAlarmProgram : Record {
  @Field var steps: List<NativeAlarmStep> = emptyList()
  @Field var onHeadphonesLost: NativeVibrationSpec = NativeVibrationSpec()
  @Field var title: String = ""
  @Field var body: String = ""
}

// ---------------------------------------------------------------------------
// Trajet
// ---------------------------------------------------------------------------

enum class NativeTripPhase(val value: String) : Enumerable {
  RIDING("riding"),
  ALARMING("alarming");

  companion object {
    fun fromValue(value: String?): NativeTripPhase = entries.firstOrNull { it.value == value } ?: RIDING
  }
}

class NativeTripStatus : Record {
  @Field var lineShortName: String = ""
  @Field var lineColor: String = ""
  @Field var lineTextColor: String = ""
  @Field var wakeStationName: String = ""
  @Field var destinationName: String = ""
  @Field var stopsBeforeWake: Double = 0.0
  @Field var phase: NativeTripPhase = NativeTripPhase.RIDING
}

class NativeGeofence : Record {
  @Field var latitude: Double = 0.0
  @Field var longitude: Double = 0.0
  @Field var radiusMeters: Double = 0.0
}

class NativeTripSession : Record {
  @Field var sessionId: String = ""
  @Field var geofence: NativeGeofence = NativeGeofence()
  @Field var program: NativeAlarmProgram = NativeAlarmProgram()
  @Field var status: NativeTripStatus = NativeTripStatus()

  /** JSON opaque rendu tel quel par getActiveTrip. */
  @Field var payload: String = ""
}

class NativeActiveTrip : Record {
  @Field var sessionId: String = ""
  @Field var payload: String = ""
  @Field var alarming: Boolean = false
}

class NativeLocationFix : Record {
  @Field var latitude: Double = 0.0
  @Field var longitude: Double = 0.0
  @Field var accuracyMeters: Double = 0.0
  @Field var timestamp: Double = 0.0

  /** 'gps' | 'network' | 'unknown'. */
  @Field var source: String = "unknown"

  fun toMap(): Map<String, Any?> = mapOf(
    "latitude" to latitude,
    "longitude" to longitude,
    "accuracyMeters" to accuracyMeters,
    "timestamp" to timestamp,
    "source" to source
  )
}

class NativeAlarmTriggerEvent : Record {
  /** 'geofence' | 'safetyNet'. */
  @Field var source: String = "geofence"
  @Field var at: Double = 0.0

  fun toMap(): Map<String, Any?> = mapOf("source" to source, "at" to at)
}

class NativeTrackingError : Record {
  /** 'permissionRevoked' | 'locationUnavailable' | 'serviceStopped' | 'geofenceUnavailable'. */
  @Field var code: String = "serviceStopped"
  @Field var message: String = ""

  fun toMap(): Map<String, Any?> = mapOf("code" to code, "message" to message)
}

/**
 * Union NativeAlarmEvent : { type: 'started' | 'headphonesLost' | 'stopped'; at }
 * ou { type: 'stepReached'; stepIndex; at }.
 */
object NativeAlarmEvent {
  fun started(at: Double): Map<String, Any?> = mapOf("type" to "started", "at" to at)
  fun stepReached(stepIndex: Int, at: Double): Map<String, Any?> =
    mapOf("type" to "stepReached", "stepIndex" to stepIndex.toDouble(), "at" to at)
  fun headphonesLost(at: Double): Map<String, Any?> = mapOf("type" to "headphonesLost", "at" to at)
  fun stopped(at: Double): Map<String, Any?> = mapOf("type" to "stopped", "at" to at)
}

// ---------------------------------------------------------------------------
// Audio, permissions, appareil
// ---------------------------------------------------------------------------

class NativeAudioRoute : Record {
  @Field var headphones: Boolean = false

  /** 'wired' | 'bluetooth' | 'none'. */
  @Field var kind: String = "none"

  fun toMap(): Map<String, Any?> = mapOf("headphones" to headphones, "kind" to kind)

  fun sameAs(other: NativeAudioRoute?): Boolean =
    other != null && other.headphones == headphones && other.kind == kind
}

enum class NativePermissionKind(val value: String) : Enumerable {
  LOCATION_FOREGROUND("locationForeground"),
  LOCATION_ALWAYS("locationAlways"),
  NOTIFICATIONS("notifications"),
  ALARMS("alarms"),
  FULL_SCREEN_INTENT("fullScreenIntent"),
  EXACT_ALARM("exactAlarm"),
  BATTERY_OPTIMIZATION("batteryOptimization")
}

/** Valeurs de NativePermissionStatus. */
object NativePermissionStatus {
  const val GRANTED = "granted"
  const val DENIED = "denied"
  const val NOT_DETERMINED = "notDetermined"
  const val NOT_APPLICABLE = "notApplicable"
}

class NativeDeviceInfo : Record {
  /** 'ios' | 'android'. */
  @Field var platform: String = "android"
  @Field var osVersion: String = ""

  /** En minuscules : 'samsung', 'oneplus'… */
  @Field var manufacturer: String = ""
  @Field var model: String = ""
}

// ---------------------------------------------------------------------------
// Banc d'essai
// ---------------------------------------------------------------------------

enum class NativeVibrationDriver(val value: String) : Enumerable {
  AUTO("auto"),
  CORE_HAPTICS("coreHaptics"),
  SYSTEM_SOUND("systemSound"),
  NOTIFICATION("notification"),
  ALARM_KIT("alarmKit"),
  ANDROID_VIBRATOR("androidVibrator");

  companion object {
    fun fromValue(value: String?): NativeVibrationDriver? = entries.firstOrNull { it.value == value }
  }
}

class NativeBenchTest : Record {
  @Field var delayMs: Double = 0.0
  @Field var durationMs: Double = 0.0
  @Field var driver: NativeVibrationDriver = NativeVibrationDriver.AUTO
  @Field var program: NativeAlarmProgram = NativeAlarmProgram()
}

/** Noms d'événements de SomnibusNativeModuleEvents. */
object NativeEvents {
  const val ON_LOCATION = "onLocation"
  const val ON_NATIVE_ALARM = "onNativeAlarm"
  const val ON_ALARM_EVENT = "onAlarmEvent"
  const val ON_AUDIO_ROUTE_CHANGE = "onAudioRouteChange"
  const val ON_TRACKING_ERROR = "onTrackingError"

  val ALL = arrayOf(ON_LOCATION, ON_NATIVE_ALARM, ON_ALARM_EVENT, ON_AUDIO_ROUTE_CHANGE, ON_TRACKING_ERROR)
}
