import AlarmKit
import Foundation

/// Filet n° 3 : une alarme AlarmKit à l'heure estimée d'arrivée + marge. Elle sonne même si
/// l'app est tuée, sans réseau ni position. Annulée par JS dès qu'une alarme principale a sonné.
///
/// L'identifiant est persisté (UserDefaults) pour pouvoir l'annuler après un redémarrage de
/// l'app. Le volume est le volume « Alarmes et minuteurs » d'iOS 27, que l'app ne peut ni lire
/// ni régler.
@MainActor
final class AlarmKitSafetyNet {
  static let role = "safetyNet"
  private static let defaultsKey = "somnibus.safetyNet.alarmId"
  private static let soundId = "classicAlarm"

  private let center: AlarmKitCenter
  private let defaults = UserDefaults.standard

  init(center: AlarmKitCenter) {
    self.center = center
  }

  private(set) var alarmId: UUID? {
    get { defaults.string(forKey: Self.defaultsKey).flatMap(UUID.init(uuidString:)) }
    set { defaults.set(newValue?.uuidString, forKey: Self.defaultsKey) }
  }

  func owns(_ id: UUID) -> Bool {
    alarmId == id
  }

  var isAlerting: Bool {
    guard let id = alarmId else { return false }
    return center.state(of: id) == .alerting
  }

  /// Remplace le filet existant. Rejette avec ERR_ALARMKIT_DENIED si l'autorisation est refusée.
  func schedule(atMs: Double, title: String, body: String) async throws {
    try await ensureAuthorized()
    cancel()
    let date = Date(timeIntervalSince1970: atMs / 1000)
    guard date.timeIntervalSinceNow > 1 else {
      throw SomnibusError(code: "ERR_SAFETY_NET_IN_PAST", message: "L'heure du filet de sécurité est déjà passée.")
    }
    let id = UUID()
    let sound = BundledSounds.exists(Self.soundId) ? BundledSounds.fileName(for: Self.soundId) : nil
    do {
      // AlarmKit n'affiche qu'un titre : `body` n'est pas présenté.
      try await center.schedule(id: id, at: date, title: title, soundFileName: sound, role: Self.role)
      alarmId = id
    } catch {
      throw SomnibusError(
        code: "ERR_SAFETY_NET_SCHEDULE",
        message: "AlarmKit a refusé l'alarme : \(error.localizedDescription)"
      )
    }
  }

  /// Annule (et arrête si elle sonne) l'alarme de secours. Idempotent.
  func cancel() {
    guard let id = alarmId else {
      return
    }
    alarmId = nil
    center.stopAndCancel(id)
  }

  /// Arrête l'alarme de secours si elle sonne en ce moment (sans toucher à une alarme future).
  func stopIfAlerting() {
    if isAlerting {
      cancel()
    }
  }

  /// Au lancement : oublie un identifiant dont l'alarme n'existe plus (déjà sonnée, ou
  /// supprimée par le système).
  func reconcile() {
    guard let id = alarmId else {
      return
    }
    if !center.currentAlarmIds().contains(id) {
      Log.alarmKit.info("Filet de sécurité déjà déclenché ou disparu : oublié")
      alarmId = nil
    }
  }

  func forget(_ id: UUID) {
    if alarmId == id {
      alarmId = nil
    }
  }

  private func ensureAuthorized() async throws {
    switch center.authorizationState {
    case .authorized:
      return
    case .notDetermined:
      if await center.requestAuthorization() != .authorized {
        throw SomnibusError.alarmKitDenied()
      }
    case .denied:
      throw SomnibusError.alarmKitDenied()
    @unknown default:
      throw SomnibusError.alarmKitDenied()
    }
  }
}
