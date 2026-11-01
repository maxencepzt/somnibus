import AlarmKit
import CoreLocation
import Foundation
import UIKit
import UserNotifications

/// Autorisations iOS exposées à JS : localisation (pendant l'utilisation / toujours),
/// notifications, alarmes (AlarmKit). Les autorisations propres à Android renvoient
/// 'notApplicable'.
@MainActor
final class Permissions: NSObject, CLLocationManagerDelegate {
  private static let alwaysRequestedKey = "somnibus.permissions.alwaysRequested"

  private let manager = CLLocationManager()
  private let alarmKit: AlarmKitCenter
  private let defaults = UserDefaults.standard

  init(alarmKit: AlarmKitCenter) {
    self.alarmKit = alarmKit
    super.init()
    manager.delegate = self
  }

  // MARK: - API

  func status(_ kind: PermissionKind) async -> PermissionStatus {
    switch kind {
    case .locationForeground:
      return Self.foregroundStatus(manager.authorizationStatus)
    case .locationAlways:
      return alwaysStatus(manager.authorizationStatus)
    case .notifications:
      let settings = await UNUserNotificationCenter.current().notificationSettings()
      return Self.notificationStatus(settings.authorizationStatus)
    case .alarms:
      return Self.alarmStatus(alarmKit.authorizationState)
    case .fullScreenIntent, .exactAlarm, .batteryOptimization:
      return .notApplicable
    }
  }

  func request(_ kind: PermissionKind) async -> PermissionStatus {
    switch kind {
    case .locationForeground:
      if manager.authorizationStatus == .notDetermined {
        manager.requestWhenInUseAuthorization()
        await waitForLocationAnswer(initial: .notDetermined)
      }
      return Self.foregroundStatus(manager.authorizationStatus)
    case .locationAlways:
      let initial = manager.authorizationStatus
      if initial == .notDetermined || initial == .authorizedWhenInUse {
        // iOS ne montre la demande « Toujours » qu'une seule fois ; ensuite, seul le passage
        // par les Réglages permet de l'accorder.
        defaults.set(true, forKey: Self.alwaysRequestedKey)
        manager.requestAlwaysAuthorization()
        await waitForLocationAnswer(initial: initial)
      }
      return alwaysStatus(manager.authorizationStatus)
    case .notifications:
      do {
        _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
      } catch {
        Log.core.error("Demande de notifications : \(error.localizedDescription, privacy: .public)")
      }
      return await status(.notifications)
    case .alarms:
      if alarmKit.authorizationState == .notDetermined {
        _ = await alarmKit.requestAuthorization()
      }
      return Self.alarmStatus(alarmKit.authorizationState)
    case .fullScreenIntent, .exactAlarm, .batteryOptimization:
      return .notApplicable
    }
  }

  func openSettings(_ kind: PermissionKind) async {
    switch kind {
    case .fullScreenIntent, .exactAlarm, .batteryOptimization:
      return
    case .notifications:
      await open(UIApplication.openNotificationSettingsURLString)
    case .locationForeground, .locationAlways, .alarms:
      await open(UIApplication.openSettingsURLString)
    }
  }

  // MARK: - Correspondances

  static func foregroundStatus(_ status: CLAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .authorizedAlways, .authorizedWhenInUse: return .granted
    case .denied, .restricted: return .denied
    case .notDetermined: return .notDetermined
    @unknown default: return .denied
    }
  }

  private func alwaysStatus(_ status: CLAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .authorizedAlways:
      return .granted
    case .authorizedWhenInUse:
      // Encore demandable une fois ; ensuite, seulement depuis les Réglages.
      return defaults.bool(forKey: Self.alwaysRequestedKey) ? .denied : .notDetermined
    case .denied, .restricted:
      return .denied
    case .notDetermined:
      return .notDetermined
    @unknown default:
      return .denied
    }
  }

  static func notificationStatus(_ status: UNAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .authorized, .provisional, .ephemeral: return .granted
    case .denied: return .denied
    case .notDetermined: return .notDetermined
    @unknown default: return .denied
    }
  }

  static func alarmStatus(_ state: AlarmManager.AuthorizationState) -> PermissionStatus {
    switch state {
    case .authorized: return .granted
    case .denied: return .denied
    case .notDetermined: return .notDetermined
    @unknown default: return .denied
    }
  }

  // MARK: - Privé

  /// iOS ne rappelle pas le délégué si la demande n'est pas affichée (déjà demandée). On attend
  /// donc : soit un changement de statut, soit que l'alerte système apparaisse (l'app devient
  /// inactive) puis disparaisse (l'app redevient active) ; sinon on rend la main après 1,5 s.
  private func waitForLocationAnswer(initial: CLAuthorizationStatus) async {
    var promptShown = false
    for _ in 0..<15 {
      try? await Task.sleep(for: .milliseconds(100))
      if manager.authorizationStatus != initial {
        return
      }
      if UIApplication.shared.applicationState != .active {
        promptShown = true
        break
      }
    }
    guard promptShown else {
      return
    }
    // L'utilisateur a jusqu'à 2 minutes pour répondre.
    for _ in 0..<600 {
      try? await Task.sleep(for: .milliseconds(200))
      if manager.authorizationStatus != initial {
        return
      }
      if UIApplication.shared.applicationState == .active {
        // Laisse le temps au statut de se propager après la fermeture de l'alerte.
        try? await Task.sleep(for: .milliseconds(300))
        return
      }
    }
  }

  private func open(_ urlString: String) async {
    guard let url = URL(string: urlString) else {
      return
    }
    _ = await UIApplication.shared.open(url)
  }

  // Le délégué est requis pour que les demandes d'autorisation soient traitées ; le statut est
  // relu directement sur le gestionnaire.
  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {}
}

enum DeviceInfoReader {
  /// Identifiant matériel, par exemple « iPhone14,7 » pour un iPhone 14.
  static func machineIdentifier() -> String {
    var systemInfo = utsname()
    uname(&systemInfo)
    let mirror = Mirror(reflecting: systemInfo.machine)
    return mirror.children.reduce(into: "") { result, element in
      guard let value = element.value as? Int8, value != 0 else { return }
      result.append(Character(UnicodeScalar(UInt8(bitPattern: value))))
    }
  }

  @MainActor
  static func read() -> DeviceInfo {
    DeviceInfo(osVersion: UIDevice.current.systemVersion, model: machineIdentifier())
  }
}
