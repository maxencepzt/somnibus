import AlarmKit
import Foundation
import UIKit
import UserNotifications

/// Situation de l'alarme au moment de choisir les pilotes.
struct VibrationSituation: Sendable {
  /// Dernière étape d'escalade du programme.
  var isFinalStep: Bool
  /// Un son 'headphones' est en cours : une alarme AlarmKit pourrait l'interrompre.
  var headphonesSoundPlaying: Bool

  static let neutral = VibrationSituation(isFinalStep: false, headphonesSoundPlaying: false)
}

/// Choisit les pilotes de vibration selon l'état de l'app, les autorisations et la préférence
/// persistée.
///
/// Règles :
/// - `auto` (défaut) : premier plan → Core Haptics ; arrière-plan → sons système enchaînés.
///   Tant que le banc d'essai n'a pas validé AlarmKit, l'alarme AlarmKit silencieuse n'est
///   ajoutée qu'à la dernière étape d'escalade et seulement si aucun son 'headphones' ne joue
///   (elle pourrait interrompre ce son). Si AlarmKit est refusé, les notifications rapprochées
///   prennent sa place.
/// - liste explicite (réglée après le banc d'essai) : le premier pilote utilisable dans l'état
///   courant (Core Haptics seulement au premier plan, notification et AlarmKit seulement s'ils
///   sont autorisés) ; `alarmKit` figurant dans la liste est ajouté en secours en arrière-plan,
///   ou remplacé par `notification` s'il est refusé.
/// - pilote forcé (banc d'essai) : exactement celui-là, quel que soit l'état de l'app.
@MainActor
final class VibrationStrategy {
  private static let defaultsKey = "somnibus.vibration.preferredDrivers"

  let coreHaptics: CoreHapticsDriver
  let systemSound: SystemSoundDriver
  let notification: NotificationDriver
  let alarmKit: AlarmKitDriver

  private let alarmKitCenter: AlarmKitCenter
  private let defaults = UserDefaults.standard
  /// Mis à jour au démarrage, au retour au premier plan et après une demande d'autorisation
  /// (la lecture des réglages de notifications est asynchrone).
  private(set) var notificationsAuthorized = false

  init(alarmKitCenter: AlarmKitCenter) {
    self.alarmKitCenter = alarmKitCenter
    coreHaptics = CoreHapticsDriver()
    systemSound = SystemSoundDriver()
    notification = NotificationDriver()
    alarmKit = AlarmKitDriver(center: alarmKitCenter)
  }

  func refreshAuthorizations() async {
    let settings = await UNUserNotificationCenter.current().notificationSettings()
    let status = settings.authorizationStatus
    notificationsAuthorized = status == .authorized || status == .provisional || status == .ephemeral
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
  func resolve(forced: VibrationDriverKind?, situation: VibrationSituation) -> [VibrationDriver] {
    let foreground = UIApplication.shared.applicationState == .active
    if let forced, forced != .auto {
      return driver(for: forced).map { [$0] } ?? []
    }
    if forced == .auto {
      return autoDrivers(foreground: foreground, situation: situation)
    }
    let preferred = preferredDrivers
    if preferred.contains(.auto) {
      return autoDrivers(foreground: foreground, situation: situation)
    }
    var result: [VibrationDriver] = []
    if let primary = preferred.first(where: { $0 != .alarmKit && isUsable($0, foreground: foreground) }),
      let primaryDriver = driver(for: primary)
    {
      result.append(primaryDriver)
    }
    if preferred.contains(.alarmKit) && (!foreground || result.isEmpty) {
      if isUsable(.alarmKit, foreground: foreground) {
        result.append(alarmKit)
      } else if isUsable(.notification, foreground: foreground) && !result.contains(where: { $0 === notification }) {
        result.append(notification)
      }
    }
    if result.isEmpty {
      // Liste inutilisable dans cet état (ex. ['coreHaptics'] écran verrouillé) : repli auto.
      return autoDrivers(foreground: foreground, situation: situation)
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

  private func autoDrivers(foreground: Bool, situation: VibrationSituation) -> [VibrationDriver] {
    if foreground {
      return CoreHapticsDriver.isSupported ? [coreHaptics] : [systemSound]
    }
    var drivers: [VibrationDriver] = [systemSound]
    if situation.isFinalStep && !situation.headphonesSoundPlaying {
      if isUsable(.alarmKit, foreground: false) {
        drivers.append(alarmKit)
      } else if isUsable(.notification, foreground: false) {
        drivers.append(notification)
      }
    }
    return drivers
  }

  private func isUsable(_ kind: VibrationDriverKind, foreground: Bool) -> Bool {
    switch kind {
    case .coreHaptics: return foreground && CoreHapticsDriver.isSupported
    case .systemSound: return true
    case .notification: return notificationsAuthorized
    case .alarmKit: return alarmKitCenter.authorizationState == .authorized
    case .auto, .androidVibrator: return false
    }
  }
}
