import CoreLocation
import Foundation

/// Géorepérage de l'arrêt de réveil avec `CLMonitor` (iOS 17+).
///
/// La condition est enregistrée auprès du système, qui la surveille même app tuée : à l'entrée
/// dans la zone, iOS relance l'app en arrière-plan. Il faut alors recréer un `CLMonitor` du
/// même nom au lancement (SomnibusCore.bootstrap) et itérer `events` pour recevoir l'événement.
///
/// - Une seule instance de `CLMonitor` par processus, et une seule tâche d'écoute de `events`,
///   créée avec elle et jamais annulée : les trajets successifs ajoutent / retirent seulement
///   la condition.
/// - Les opérations (enregistrer, retirer, reprendre) sont exécutées strictement dans l'ordre
///   des appels, chacune attendant la précédente : un `stopTrip` suivi d'un `startTrip`
///   rapprochés ne peuvent pas s'entrelacer.
/// - Seules les API d'origine de CLMonitor (iOS 17) sont utilisées : état de l'événement,
///   identifiants, enregistrement. Pas de propriétés de diagnostic.
@MainActor
final class GeofenceMonitor {
  // CLMonitor lève une exception si le nom contient autre chose que des lettres et des chiffres.
  static let monitorName = "somnibusWakeStation"
  static let conditionId = "wakeStation"

  private var monitor: CLMonitor?
  private var lastOperation: Task<Void, Never>?
  private var eventsTask: Task<Void, Never>?
  private var reportedUnavailable = false

  /// Zone actuellement enregistrée par nous (nil : aucune).
  private(set) var currentFence: Geofence?

  /// Entrée dans la zone (date de l'événement système).
  var onEnter: ((Date) -> Void)?
  var onError: ((TrackingError) -> Void)?

  /// Enregistre (ou remplace) la zone surveillée.
  func register(_ fence: Geofence) async {
    await enqueue { [weak self] monitor in
      guard let self else { return }
      await monitor.remove(Self.conditionId)
      await monitor.add(Self.condition(for: fence), identifier: Self.conditionId, assuming: .unsatisfied)
      self.currentFence = fence
      self.reportedUnavailable = false
      Log.trip.info("Géorepérage enregistré (rayon \(fence.radiusMeters) m)")
    }
  }

  /// Au lancement (y compris relance en arrière-plan) ou à la restauration d'un trajet par JS :
  /// garde la condition si le système l'a encore (sans la réinitialiser), sinon la réenregistre.
  /// Si le dernier état connu est « dans la zone », il est signalé.
  func ensureRegistered(_ fence: Geofence) async {
    await enqueue { [weak self] monitor in
      guard let self else { return }
      let identifiers = await monitor.identifiers
      if !identifiers.contains(Self.conditionId) {
        await monitor.add(Self.condition(for: fence), identifier: Self.conditionId, assuming: .unsatisfied)
        self.currentFence = fence
        self.reportedUnavailable = false
        Log.trip.info("Géorepérage réenregistré")
        return
      }
      self.currentFence = fence
      if let record = await monitor.record(for: Self.conditionId), record.lastEvent.state == .satisfied {
        // L'événement a pu être livré pendant que l'app n'écoutait pas.
        self.onEnter?(record.lastEvent.date)
      }
      Log.trip.info("Géorepérage repris")
    }
  }

  /// Retire la zone (fin de trajet, ou zone orpheline trouvée au lancement). Idempotent.
  func unregister() async {
    await enqueue { [weak self] monitor in
      self?.currentFence = nil
      await monitor.remove(Self.conditionId)
      Log.trip.info("Géorepérage retiré")
    }
  }

  // MARK: - Privé

  private static func condition(for fence: Geofence) -> CLMonitor.CircularGeographicCondition {
    CLMonitor.CircularGeographicCondition(
      center: CLLocationCoordinate2D(latitude: fence.latitude, longitude: fence.longitude),
      radius: fence.radiusMeters
    )
  }

  /// Exécute `operation` après toutes les opérations demandées avant elle.
  private func enqueue(_ operation: @escaping @MainActor (CLMonitor) async -> Void) async {
    let previous = lastOperation
    let task = Task { @MainActor [weak self] in
      await previous?.value
      guard let self else { return }
      let monitor = await self.obtainMonitor()
      await operation(monitor)
    }
    lastOperation = task
    await task.value
  }

  /// Appelée uniquement depuis la file d'opérations : pas de création concurrente.
  private func obtainMonitor() async -> CLMonitor {
    if let monitor {
      return monitor
    }
    let created = await CLMonitor(Self.monitorName)
    monitor = created
    startListening(to: created)
    return created
  }

  /// Une seule écoute pour toute la vie du processus.
  private func startListening(to monitor: CLMonitor) {
    guard eventsTask == nil else {
      return
    }
    eventsTask = Task { @MainActor [weak self] in
      do {
        for try await event in await monitor.events {
          self?.handle(event)
        }
        Log.trip.error("Flux d'événements CLMonitor terminé")
      } catch {
        self?.reportUnavailable("Flux d'événements CLMonitor interrompu : \(error.localizedDescription)")
      }
    }
  }

  private func handle(_ event: CLMonitor.Event) {
    guard event.identifier == Self.conditionId else {
      return
    }
    Log.trip.info("Événement géorepérage : état \(String(describing: event.state), privacy: .public)")
    switch event.state {
    case .satisfied:
      if currentFence != nil {
        onEnter?(event.date)
      }
    case .unmonitored:
      // iOS ne surveille plus la zone (autorisation, limite de zones, condition non prise en
      // charge…). Ignoré si c'est nous qui venons de la retirer.
      if currentFence != nil {
        reportUnavailable("iOS ne surveille plus la zone de l'arrêt : l'app ne sera pas relancée à l'arrivée.")
      }
    default:
      break
    }
  }

  private func reportUnavailable(_ message: String) {
    guard !reportedUnavailable else {
      return
    }
    reportedUnavailable = true
    onError?(TrackingError(code: .geofenceUnavailable, message: message))
  }
}
