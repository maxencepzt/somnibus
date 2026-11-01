import AlarmKit
import Foundation

/// Filet n° 3 : une alarme AlarmKit à l'heure estimée d'arrivée + marge. Elle sonne même si
/// l'app est tuée, sans réseau ni position. Annulée par JS dès qu'une alarme principale a sonné.
///
/// Robustesse :
/// - tous les identifiants programmés (ou en cours de programmation) sont persistés
///   (UserDefaults) ; `cancel()` les annule tous, y compris après un redémarrage de l'app ;
/// - un compteur de génération sérialise les appels : si une programmation plus récente (ou une
///   annulation) a eu lieu pendant l'`await`, l'alarme qui vient d'être créée est aussitôt
///   annulée, au lieu de devenir orpheline ;
/// - le nouveau filet est programmé AVANT d'annuler l'ancien, et l'ancien n'est annulé qu'en
///   cas de succès : un échec ne laisse jamais le trajet sans filet.
///
/// Le volume est le volume « Alarmes et minuteurs » d'iOS 27, que l'app ne peut ni lire ni
/// régler.
@MainActor
final class AlarmKitSafetyNet {
  static let role = "safetyNet"
  private static let idsKey = "somnibus.safetyNet.alarmIds"
  private static let currentKey = "somnibus.safetyNet.alarmId"
  private static let titleKey = "somnibus.safetyNet.title"
  private static let bodyKey = "somnibus.safetyNet.body"
  private static let soundId = "classicAlarm"

  private let center: AlarmKitCenter
  private let defaults = UserDefaults.standard
  private var generation: UInt64 = 0

  init(center: AlarmKitCenter) {
    self.center = center
  }

  // MARK: - État persisté

  /// Toutes les alarmes de filet connues (y compris en cours de programmation, et le filet en
  /// vigueur enregistré par une version précédente qui ne tenait pas la liste).
  private var knownIds: Set<UUID> {
    get {
      var ids = Set((defaults.stringArray(forKey: Self.idsKey) ?? []).compactMap(UUID.init(uuidString:)))
      if let current = defaults.string(forKey: Self.currentKey).flatMap(UUID.init(uuidString:)) {
        ids.insert(current)
      }
      return ids
    }
    set { defaults.set(newValue.map(\.uuidString), forKey: Self.idsKey) }
  }

  /// Le filet en vigueur.
  private(set) var alarmId: UUID? {
    get { defaults.string(forKey: Self.currentKey).flatMap(UUID.init(uuidString:)) }
    set { defaults.set(newValue?.uuidString, forKey: Self.currentKey) }
  }

  /// Texte du filet en vigueur (pour la notification d'alarme si aucun trajet n'est persisté).
  var title: String { defaults.string(forKey: Self.titleKey) ?? "Somnibus" }
  var body: String { defaults.string(forKey: Self.bodyKey) ?? "" }

  func owns(_ id: UUID) -> Bool {
    knownIds.contains(id)
  }

  var isAlerting: Bool {
    knownIds.contains { center.state(of: $0) == .alerting }
  }

  // MARK: - API

  /// Remplace le filet existant. Rejette avec ERR_ALARMKIT_DENIED si l'autorisation est refusée.
  func schedule(atMs: Double, title: String, body: String) async throws {
    generation &+= 1
    let myGeneration = generation
    try await ensureAuthorized()
    let date = Date(timeIntervalSince1970: atMs / 1000)
    guard date.timeIntervalSinceNow > 1 else {
      throw SomnibusError(code: "ERR_SAFETY_NET_IN_PAST", message: "L'heure du filet de sécurité est déjà passée.")
    }
    guard myGeneration == generation else {
      // Un appel plus récent a pris la main pendant la demande d'autorisation.
      return
    }

    let newId = UUID()
    knownIds.insert(newId)
    let sound = BundledSounds.exists(Self.soundId) ? BundledSounds.fileName(for: Self.soundId) : nil
    // AlarmKit n'affiche qu'un titre : on y met aussi le texte (« Descends à … · Dans 1 arrêt »).
    let displayTitle = body.isEmpty ? title : "\(title) · \(body)"
    do {
      try await center.schedule(id: newId, at: date, title: displayTitle, soundFileName: sound, role: Self.role)
    } catch {
      knownIds.remove(newId)
      // L'ancien filet reste en place.
      throw SomnibusError(
        code: "ERR_SAFETY_NET_SCHEDULE",
        message: "AlarmKit a refusé l'alarme : \(error.localizedDescription)"
      )
    }

    guard myGeneration == generation, knownIds.contains(newId) else {
      // Programmation ou annulation plus récente pendant l'await : on ne garde pas celle-ci.
      center.stopAndCancel(newId)
      knownIds.remove(newId)
      return
    }
    // Succès : le nouveau filet remplace tous les anciens.
    for oldId in knownIds where oldId != newId {
      center.stopAndCancel(oldId)
    }
    knownIds = [newId]
    alarmId = newId
    defaults.set(title, forKey: Self.titleKey)
    defaults.set(body, forKey: Self.bodyKey)
  }

  /// Annule (et arrête si elles sonnent) toutes les alarmes de filet, y compris une
  /// programmation encore en cours. Idempotent.
  func cancel() {
    generation &+= 1
    for id in knownIds {
      center.stopAndCancel(id)
    }
    knownIds = []
    alarmId = nil
  }

  /// Arrête le filet s'il sonne en ce moment (sans toucher à un filet futur).
  /// Renvoie vrai si un filet sonnait.
  @discardableResult
  func stopIfAlerting() -> Bool {
    let alerting = knownIds.filter { center.state(of: $0) == .alerting }
    for id in alerting {
      center.stopAndCancel(id)
      forget(id)
    }
    return !alerting.isEmpty
  }

  /// Au lancement : oublie les identifiants dont l'alarme n'existe plus (déjà sonnée, ou
  /// supprimée par le système).
  func reconcile() {
    let existing = center.currentAlarmIds()
    let stale = knownIds.subtracting(existing)
    guard !stale.isEmpty else {
      return
    }
    Log.alarmKit.info("Filet de sécurité déjà déclenché ou disparu : oublié")
    for id in stale {
      forget(id)
    }
  }

  func forget(_ id: UUID) {
    knownIds.remove(id)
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
