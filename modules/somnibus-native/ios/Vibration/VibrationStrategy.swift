import Foundation
import UIKit

/// Choisit les pilotes de vibration selon l'état de l'app et la préférence persistée.
///
/// Règles :
/// - `auto` (défaut) : premier plan → Core Haptics (motif fidèle) ; arrière-plan → sons
///   système enchaînés + alarme AlarmKit silencieuse en secours (seule vibration garantie
///   par le système écran verrouillé, mais motif non maîtrisé).
/// - liste explicite (réglée après le banc d'essai) : le premier pilote utilisable dans l'état
///   courant est le pilote principal (Core Haptics est ignoré en arrière-plan, car iOS coupe le
///   moteur haptique) ; si `alarmKit` figure dans la liste, il est ajouté en secours.
/// - pilote forcé (banc d'essai) : exactement celui-là, quel que soit l'état de l'app.
@MainActor
final class VibrationStrategy {
  private static let defaultsKey = "somnibus.vibration.preferredDrivers"

  let coreHaptics: CoreHapticsDriver
  let systemSound: SystemSoundDriver
  let notification: NotificationDriver
  let alarmKit: AlarmKitDriver

  private let defaults = UserDefaults.standard

  init(alarmKitCenter: AlarmKitCenter) {
    coreHaptics = CoreHapticsDriver()
    systemSound = SystemSoundDriver()
    notification = NotificationDriver()
    alarmKit = AlarmKitDriver(center: alarmKitCenter)
  }

  var allDrivers: [VibrationDriver] {
    [coreHaptics, systemSound, notification, alarmKit]
  }

  // MARK: - Préférence

  var preferredDrivers: [VibrationDriverKind] {
    get {
      let raw = defaults.stringArray(forKey: Self.defaultsKey) ?? []
      let kinds = raw.compactMap(VibrationDriverKind.init(rawValue:))
      return kinds.isEmpty ? [.auto] : kinds
    }
    set {
      defaults.set(newValue.map(\.rawValue), forKey: Self.defaultsKey)
    }
  }

  /// Pilotes implémentés sur cet appareil (indépendamment des autorisations).
  func availableKinds() -> [VibrationDriverKind] {
    var kinds: [VibrationDriverKind] = [.auto]
    if CoreHapticsDriver.isSupported {
      kinds.append(.coreHaptics)
    }
    kinds.append(contentsOf: [.systemSound, .notification, .alarmKit])
    return kinds
  }

  // MARK: - Résolution

  /// Pilotes à utiliser maintenant. `forced` : pilote imposé par le banc d'essai.
  func resolve(forced: VibrationDriverKind?) -> [VibrationDriver] {
    let foreground = UIApplication.shared.applicationState == .active
    if let forced, forced != .auto {
      return driver(for: forced).map { [$0] } ?? []
    }
    if forced == .auto {
      return autoDrivers(foreground: foreground)
    }
    let preferred = preferredDrivers
    if preferred.contains(.auto) {
      return autoDrivers(foreground: foreground)
    }
    var result: [VibrationDriver] = []
    if let primary = preferred.first(where: { isUsable($0, foreground: foreground) && $0 != .alarmKit }),
      let primaryDriver = driver(for: primary)
    {
      result.append(primaryDriver)
    }
    if preferred.contains(.alarmKit) && (!foreground || result.isEmpty) {
      result.append(alarmKit)
    }
    if result.isEmpty {
      // Liste inutilisable dans cet état (ex. ['coreHaptics'] écran verrouillé) : repli auto.
      return autoDrivers(foreground: foreground)
    }
    return result
  }

  func driver(for kind: VibrationDriverKind) -> VibrationDriver? {
    switch kind {
    case .coreHaptics: return coreHaptics
    case .systemSound: return systemSound
    case .notification: return notification
    case .alarmKit: return alarmKit
    case .auto, .androidVibrator: return nil
    }
  }

  private func autoDrivers(foreground: Bool) -> [VibrationDriver] {
    if foreground {
      return CoreHapticsDriver.isSupported ? [coreHaptics] : [systemSound]
    }
    return [systemSound, alarmKit]
  }

  private func isUsable(_ kind: VibrationDriverKind, foreground: Bool) -> Bool {
    switch kind {
    case .coreHaptics: return foreground && CoreHapticsDriver.isSupported
    case .systemSound, .notification, .alarmKit: return true
    case .auto, .androidVibrator: return false
    }
  }
}
