import ExpoModulesCore

// Records Expo : miroir exact de modules/somnibus-native/src/SomnibusNative.types.ts.
// `@Field(.required)` sur les champs essentiels : un champ absent fait rejeter l'appel
// (FieldRequiredException) au lieu de prendre silencieusement la valeur par défaut. Jamais sur
// un champ nullable du contrat (`sound`, `vibration`), car `null` serait alors refusé.
// Les noms de champs sont ceux du contrat (clé = nom de la propriété, sauf `repeat`, mot
// réservé Swift, déclaré avec une clé explicite). Chaque Record se convertit en modèle
// interne Sendable (Core/Models.swift) dès la frontière JS.

// MARK: - Enumerables

enum SoundRouteArg: String, Enumerable {
  case headphones
  case anyOutput = "any"

  var model: SoundRoute {
    switch self {
    case .headphones: return .headphones
    case .anyOutput: return .anyOutput
    }
  }
}

enum TripPhaseArg: String, Enumerable {
  case riding
  case alarming

  var model: TripPhase {
    switch self {
    case .riding: return .riding
    case .alarming: return .alarming
    }
  }
}

enum PermissionKindArg: String, Enumerable {
  case locationForeground
  case locationAlways
  case notifications
  case alarms
  case fullScreenIntent
  case exactAlarm
  case batteryOptimization

  var model: PermissionKind {
    // Les raw values sont identiques ; l'init ne peut pas échouer.
    PermissionKind(rawValue: rawValue) ?? .fullScreenIntent
  }
}

enum VibrationDriverArg: String, Enumerable {
  case auto
  case coreHaptics
  case systemSound
  case notification
  case alarmKit
  case androidVibrator

  var model: VibrationDriverKind {
    VibrationDriverKind(rawValue: rawValue) ?? .auto
  }
}

// MARK: - Alarme

struct VibrationSegmentRecord: Record {
  @Field(.required) var durationMs: Double = 0
  @Field(.required) var amplitude: Double = 0

  var model: VibrationSegment {
    VibrationSegment(durationMs: durationMs, amplitude: amplitude)
  }
}

struct VibrationSpecRecord: Record {
  @Field(.required) var segments: [VibrationSegmentRecord] = []
  @Field("repeat") var repeats: Bool = false
  @Field var intensity: Double = 1

  var model: VibrationSpec {
    VibrationSpec(segments: segments.map(\.model), repeats: repeats, intensity: intensity)
  }
}

struct SoundSpecRecord: Record {
  @Field(.required) var soundId: String = "classicAlarm"
  @Field var volume: Double = 1
  @Field(.required) var route: SoundRouteArg = .headphones

  var model: SoundSpec {
    SoundSpec(soundId: soundId, volume: volume, route: route.model)
  }
}

struct AlarmStepRecord: Record {
  @Field(.required) var afterMs: Double = 0
  @Field var sound: SoundSpecRecord? = nil
  @Field var vibration: VibrationSpecRecord? = nil

  var model: AlarmStep {
    AlarmStep(afterMs: afterMs, sound: sound?.model, vibration: vibration?.model)
  }
}

struct AlarmProgramRecord: Record {
  @Field(.required) var steps: [AlarmStepRecord] = []
  @Field(.required) var onHeadphonesLost: VibrationSpecRecord = VibrationSpecRecord()
  @Field var title: String = ""
  @Field var body: String = ""

  var model: AlarmProgram {
    AlarmProgram(
      steps: steps.map(\.model),
      onHeadphonesLost: onHeadphonesLost.model,
      title: title,
      body: body
    )
  }
}

// MARK: - Trajet

struct TripStatusRecord: Record {
  @Field var lineShortName: String = ""
  @Field var lineColor: String = ""
  @Field var lineTextColor: String = ""
  @Field var wakeStationName: String = ""
  @Field var destinationName: String = ""
  @Field var stopsBeforeWake: Double = 0
  @Field var phase: TripPhaseArg = .riding

  var model: TripStatus {
    TripStatus(
      lineShortName: lineShortName,
      lineColor: lineColor,
      lineTextColor: lineTextColor,
      wakeStationName: wakeStationName,
      destinationName: destinationName,
      stopsBeforeWake: stopsBeforeWake,
      phase: phase.model
    )
  }
}

struct GeofenceRecord: Record {
  @Field(.required) var latitude: Double = 0
  @Field(.required) var longitude: Double = 0
  @Field(.required) var radiusMeters: Double = 0

  var model: Geofence {
    Geofence(latitude: latitude, longitude: longitude, radiusMeters: radiusMeters)
  }
}

struct TripSessionRecord: Record {
  @Field(.required) var sessionId: String = ""
  @Field(.required) var geofence: GeofenceRecord = GeofenceRecord()
  @Field(.required) var program: AlarmProgramRecord = AlarmProgramRecord()
  @Field var status: TripStatusRecord = TripStatusRecord()
  @Field var payload: String = ""

  var model: TripSession {
    TripSession(
      sessionId: sessionId,
      geofence: geofence.model,
      program: program.model,
      status: status.model,
      payload: payload
    )
  }
}

/// Valeur de retour de getActiveTrip.
struct ActiveTripRecord: Record {
  @Field var sessionId: String = ""
  @Field var payload: String = ""
  @Field var alarming: Bool = false

  init() {}

  init(_ trip: ActiveTrip) {
    sessionId = trip.sessionId
    payload = trip.payload
    alarming = trip.alarming
  }
}

// MARK: - Audio, appareil

/// Valeur de retour de getAudioRoute.
struct AudioRouteRecord: Record {
  @Field var headphones: Bool = false
  @Field var kind: String = AudioRouteKind.none.rawValue

  init() {}

  init(_ route: AudioRouteState) {
    headphones = route.headphones
    kind = route.kind.rawValue
  }
}

/// Valeur de retour de getDeviceInfo.
struct DeviceInfoRecord: Record {
  @Field var platform: String = "ios"
  @Field var osVersion: String = ""
  @Field var manufacturer: String = "apple"
  @Field var model: String = ""

  init() {}

  init(_ info: DeviceInfo) {
    osVersion = info.osVersion
    model = info.model
  }
}

// MARK: - Banc d'essai

struct BenchTestRecord: Record {
  @Field var delayMs: Double = 10_000
  @Field var durationMs: Double = 30_000
  @Field(.required) var driver: VibrationDriverArg = .auto
  @Field(.required) var program: AlarmProgramRecord = AlarmProgramRecord()
}

// MARK: - Corps des événements (dictionnaires plats envoyés par sendEvent)

enum EventBodies {
  static func location(_ fix: LocationFix) -> [String: Any] {
    [
      "latitude": fix.latitude,
      "longitude": fix.longitude,
      "accuracyMeters": fix.accuracyMeters,
      "timestamp": fix.timestamp,
      "source": fix.source.rawValue,
    ]
  }

  static func nativeAlarm(_ source: NativeAlarmSource, at: Double) -> [String: Any] {
    ["source": source.rawValue, "at": at]
  }

  static func trackingError(_ error: TrackingError) -> [String: Any] {
    ["code": error.code.rawValue, "message": error.message]
  }

  static func audioRoute(_ route: AudioRouteState) -> [String: Any] {
    ["headphones": route.headphones, "kind": route.kind.rawValue]
  }
}
