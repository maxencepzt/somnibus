import Foundation

// Modèles Swift internes, indépendants d'Expo : Sendable (passent d'un acteur à l'autre)
// et Codable (persistés par TripStore). Les Records de Records.swift sont convertis vers
// ces types à la frontière JS, dans SomnibusNativeModule.swift.
//
// Unités identiques au contrat TS : durées en ms (Double), distances en mètres,
// amplitudes et volumes en 0..1, instants en epoch ms.

struct VibrationSegment: Codable, Sendable, Equatable {
  var durationMs: Double
  /// 0 = pause, 1 = intensité maximale.
  var amplitude: Double
}

struct VibrationSpec: Codable, Sendable, Equatable {
  var segments: [VibrationSegment]
  var repeats: Bool
  /// Multiplicateur appliqué aux amplitudes, 0..1.
  var intensity: Double

  /// Durée d'un cycle du motif, en secondes.
  var cycleSeconds: Double {
    segments.reduce(0) { $0 + max(0, $1.durationMs) } / 1000
  }

  /// Amplitude effective d'un segment (amplitude × intensité), bornée à 0..1.
  func effectiveAmplitude(_ segment: VibrationSegment) -> Double {
    min(1, max(0, segment.amplitude * intensity))
  }

  /// Motif de secours (0,5 s / 0,5 s en boucle) quand le programme n'en fournit aucun.
  static let fallback = VibrationSpec(
    segments: [VibrationSegment(durationMs: 500, amplitude: 1), VibrationSegment(durationMs: 500, amplitude: 0)],
    repeats: true,
    intensity: 1
  )

  /// Vrai si le motif ne produirait aucune vibration perceptible.
  var isSilent: Bool {
    cycleSeconds <= 0 || segments.allSatisfy { effectiveAmplitude($0) < 0.01 || $0.durationMs <= 0 }
  }
}

enum SoundRoute: String, Codable, Sendable {
  case headphones
  /// 'any' côté JS (`any` est un mot réservé en Swift).
  case anyOutput = "any"
}

struct SoundSpec: Codable, Sendable, Equatable {
  /// Nom du fichier embarqué sans extension : gentleChime, classicAlarm, risingTone, silence.
  var soundId: String
  var volume: Double
  var route: SoundRoute
}

struct AlarmStep: Codable, Sendable, Equatable {
  var afterMs: Double
  var sound: SoundSpec?
  var vibration: VibrationSpec?
}

struct AlarmProgram: Codable, Sendable, Equatable {
  var steps: [AlarmStep]
  var onHeadphonesLost: VibrationSpec
  var title: String
  var body: String

  /// Le programme contient-il au moins un son réservé aux écouteurs ?
  var usesHeadphonesSound: Bool {
    steps.contains { $0.sound?.route == .headphones }
  }

  /// Étapes triées par afterMs croissant (le contrat l'exige déjà ; on se protège).
  var sortedSteps: [AlarmStep] {
    steps.sorted { $0.afterMs < $1.afterMs }
  }

  /// Vibration de repli : `onHeadphonesLost`, ou le motif de secours s'il est vide.
  var fallbackVibration: VibrationSpec {
    onHeadphonesLost.isSilent ? .fallback : onHeadphonesLost
  }
}

struct Geofence: Codable, Sendable, Equatable {
  var latitude: Double
  var longitude: Double
  var radiusMeters: Double
}

enum TripPhase: String, Codable, Sendable {
  case riding
  case alarming
}

struct TripStatus: Codable, Sendable, Equatable {
  var lineShortName: String
  var lineColor: String
  var lineTextColor: String
  var wakeStationName: String
  var destinationName: String
  var stopsBeforeWake: Double
  var phase: TripPhase
}

struct TripSession: Codable, Sendable, Equatable {
  var sessionId: String
  var geofence: Geofence
  var program: AlarmProgram
  var status: TripStatus
  var payload: String
}

/// État du trajet persisté sur disque (TripStore).
struct PersistedTrip: Codable, Sendable, Equatable {
  var session: TripSession
  /// Le natif a déclenché l'alarme (géorepérage ou filet) et elle n'a pas été acquittée.
  var alarming: Bool
  /// Le géorepérage a déjà déclenché l'alarme pour ce trajet : on ne la rejoue pas.
  var geofenceTriggered: Bool
  /// epoch ms du démarrage.
  var startedAt: Double
}

struct ActiveTrip: Sendable, Equatable {
  var sessionId: String
  var payload: String
  var alarming: Bool
}

enum LocationSource: String, Sendable {
  case gps
  case network
  case unknown
}

struct LocationFix: Sendable, Equatable {
  var latitude: Double
  var longitude: Double
  var accuracyMeters: Double
  var timestamp: Double
  var source: LocationSource
}

enum TrackingErrorCode: String, Sendable {
  case permissionRevoked
  case locationUnavailable
  case serviceStopped
  case geofenceUnavailable
}

struct TrackingError: Sendable, Equatable {
  var code: TrackingErrorCode
  var message: String
}

enum AudioRouteKind: String, Sendable {
  case wired
  case bluetooth
  case none
}

struct AudioRouteState: Sendable, Equatable {
  var headphones: Bool
  var kind: AudioRouteKind

  static let none = AudioRouteState(headphones: false, kind: .none)
}

enum NativeAlarmSource: String, Sendable {
  case geofence
  case safetyNet
}

enum PermissionKind: String, Sendable, CaseIterable {
  case locationForeground
  case locationAlways
  case notifications
  case alarms
  case fullScreenIntent
  case exactAlarm
  case batteryOptimization
}

enum PermissionStatus: String, Sendable {
  case granted
  case denied
  case notDetermined
  case notApplicable
}

enum VibrationDriverKind: String, Codable, Sendable, CaseIterable {
  case auto
  case coreHaptics
  case systemSound
  case notification
  case alarmKit
  case androidVibrator
}

struct DeviceInfo: Sendable {
  var osVersion: String
  var model: String
}

/// Instant courant en epoch ms (convention du contrat).
func nowMs() -> Double {
  Date().timeIntervalSince1970 * 1000
}
