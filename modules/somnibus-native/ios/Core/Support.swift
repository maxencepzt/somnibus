import Foundation
import os

/// Journaux système (Console.app, filtre « com.somnibus.native »).
enum Log {
  static let subsystem = "com.somnibus.native"
  static let core = Logger(subsystem: subsystem, category: "core")
  static let trip = Logger(subsystem: subsystem, category: "trip")
  static let alarm = Logger(subsystem: subsystem, category: "alarm")
  static let audio = Logger(subsystem: subsystem, category: "audio")
  static let vibration = Logger(subsystem: subsystem, category: "vibration")
  static let alarmKit = Logger(subsystem: subsystem, category: "alarmkit")
  static let bench = Logger(subsystem: subsystem, category: "bench")
}

/// Minuteurs natifs sur la file principale, annulables en bloc.
///
/// Horloge monotone (`deadline`) : un changement d'heure système (réseau, fuseau) ne décale ni
/// n'avance les étapes de l'alarme.
@MainActor
final class TimerBag {
  private var items: [UInt64: DispatchWorkItem] = [:]
  private var nextId: UInt64 = 0

  var isEmpty: Bool { items.isEmpty }

  func schedule(after seconds: Double, _ block: @escaping @MainActor () -> Void) {
    nextId &+= 1
    let id = nextId
    let item = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated {
        self?.items[id] = nil
        block()
      }
    }
    items[id] = item
    DispatchQueue.main.asyncAfter(deadline: .now() + max(0, seconds), execute: item)
  }

  func cancelAll() {
    items.values.forEach { $0.cancel() }
    items.removeAll()
  }
}

/// Temps monotone en secondes (ne recule jamais, insensible aux changements d'heure).
/// API « boot time » déclarée dans PrivacyInfo.xcprivacy (raison 35F9.1).
func monotonicSeconds() -> TimeInterval {
  ProcessInfo.processInfo.systemUptime
}

/// Erreur métier remontée à JS comme rejet de promesse avec un code stable.
struct SomnibusError: Error, CustomStringConvertible {
  let code: String
  let message: String

  var description: String { "\(code): \(message)" }

  static func alarmKitDenied() -> SomnibusError {
    SomnibusError(
      code: "ERR_ALARMKIT_DENIED",
      message: "Autorisation « Alarmes » refusée : Réglages > Somnibus > Alarmes et minuteurs."
    )
  }
}

/// Lecture d'une valeur de l'Info.plist de l'app hôte.
enum InfoPlist {
  static func backgroundModes() -> [String] {
    Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
  }

  static func hasBackgroundMode(_ mode: String) -> Bool {
    backgroundModes().contains(mode)
  }
}

/// Fichiers son embarqués dans le bundle principal (copiés par le config plugin).
enum BundledSounds {
  static let fileExtension = "wav"

  static func url(for soundId: String) -> URL? {
    Bundle.main.url(forResource: soundId, withExtension: fileExtension)
  }

  /// Nom de fichier complet, tel qu'attendu par UNNotificationSound et AlarmKit.
  static func fileName(for soundId: String) -> String {
    "\(soundId).\(fileExtension)"
  }

  static func exists(_ soundId: String) -> Bool {
    url(for: soundId) != nil
  }
}
