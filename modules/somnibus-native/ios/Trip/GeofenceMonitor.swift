import CoreLocation
import Foundation

/// Géorepérage de l'arrêt de réveil avec `CLMonitor` (iOS 17+).
///
/// La condition est enregistrée auprès du système, qui la surveille même app tuée : à l'entrée
/// dans la zone, iOS relance l'app en arrière-plan. Il faut alors recréer un `CLMonitor` du
/// même nom au lancement (SomnibusCore.bootstrap) et itérer `events` pour recevoir l'événement.
///
/// Une seule instance de `CLMonitor` par nom et par processus : on la garde pour toute la vie
/// du processus et on se contente d'ajouter / retirer la condition.
@MainActor
final class GeofenceMonitor {
  static let monitorName = "somnibus.wakeStation"
  static let conditionId = "wakeStation"

  private var monitor: CLMonitor?
  private var monitorTask: Task<CLMonitor, Never>?
  private var eventsTask: Task<Void, Never>?
  private var reportedUnavailable = false

  /// Entrée dans la zone (date de l'événement système).
  var onEnter: ((Date) -> Void)?
  var onError: ((TrackingError) -> Void)?

  /// Enregistre (ou remplace) la zone surveillée.
  func start(_ fence: Geofence) async {
    reportedUnavailable = false
    let monitor = await obtainMonitor()
    await monitor.remove(Self.conditionId)
    let condition = CLMonitor.CircularGeographicCondition(
      center: CLLocationCoordinate2D(latitude: fence.latitude, longitude: fence.longitude),
      radius: fence.radiusMeters
    )
    // « assuming: .unsatisfied » : si l'on est déjà dans la zone, un événement « satisfied »
    // arrivera aussitôt.
    await monitor.add(condition, identifier: Self.conditionId, assuming: .unsatisfied)
    listen(to: monitor)
    Log.trip.info("Géorepérage enregistré (rayon \(fence.radiusMeters) m)")
  }

  /// Au lancement (y compris relance en arrière-plan) : recrée le moniteur, réenregistre la
  /// zone si le système l'a perdue, et reprend l'écoute des événements en attente.
  func resume(_ fence: Geofence) async {
    let monitor = await obtainMonitor()
    let identifiers = await monitor.identifiers
    if !identifiers.contains(Self.conditionId) {
      await start(fence)
      return
    }
    listen(to: monitor)
    // Filet supplémentaire : si le dernier état connu est déjà « dans la zone », on le traite
    // (l'événement a pu être livré pendant que l'app n'écoutait pas).
    if let record = await monitor.record(for: Self.conditionId), record.lastEvent.state == .satisfied {
      onEnter?(record.lastEvent.date)
    }
    Log.trip.info("Géorepérage repris au lancement")
  }

  func stop() async {
    eventsTask?.cancel()
    eventsTask = nil
    if let monitor = await existingMonitor() {
      await monitor.remove(Self.conditionId)
    }
    Log.trip.info("Géorepérage retiré")
  }

  // MARK: - Privé

  private func existingMonitor() async -> CLMonitor? {
    if let monitor {
      return monitor
    }
    if let monitorTask {
      return await monitorTask.value
    }
    return nil
  }

  private func obtainMonitor() async -> CLMonitor {
    if let existing = await existingMonitor() {
      return existing
    }
    let task = Task { await CLMonitor(Self.monitorName) }
    monitorTask = task
    let created = await task.value
    monitor = created
    monitorTask = nil
    return created
  }

  private func listen(to monitor: CLMonitor) {
    guard eventsTask == nil else {
      return
    }
    eventsTask = Task { [weak self] in
      do {
        for try await event in await monitor.events {
          if Task.isCancelled {
            break
          }
          self?.handle(event)
        }
      } catch {
        self?.reportUnavailable("Flux d'événements CLMonitor interrompu : \(error.localizedDescription)")
      }
    }
  }

  private func handle(_ event: CLMonitor.Event) {
    guard event.identifier == Self.conditionId else {
      return
    }
    if event.authorizationDenied || event.authorizationDeniedGlobally || event.authorizationRestricted {
      reportUnavailable("Géorepérage impossible : localisation non autorisée.")
    } else if event.conditionLimitExceeded {
      reportUnavailable("Géorepérage impossible : trop de zones surveillées sur l'appareil.")
    } else if event.conditionUnsupported {
      reportUnavailable("Géorepérage non pris en charge sur cet appareil.")
    } else if event.persistenceUnavailable {
      reportUnavailable("Géorepérage non persistant : l'app ne sera pas relancée à l'arrivée.")
    } else if event.insufficientlyInUse {
      reportUnavailable("Géorepérage en attente : iOS considère l'app comme insuffisamment utilisée.")
    }

    Log.trip.info("Événement géorepérage : état \(String(describing: event.state), privacy: .public)")
    if event.state == .satisfied {
      onEnter?(event.date)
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
