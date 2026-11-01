import CoreLocation
import Foundation

/// Localisation continue pendant un trajet, y compris en arrière-plan et écran verrouillé.
///
/// - `allowsBackgroundLocationUpdates` + `UIBackgroundModes: location` : les positions
///   continuent d'arriver app en arrière-plan.
/// - `CLBackgroundActivitySession` (iOS 17+) : déclare une activité en cours ; c'est elle qui
///   autorise la poursuite en arrière-plan avec la seule autorisation « Pendant l'utilisation »
///   et qui affiche l'indicateur de localisation. Elle doit être créée au premier plan, puis
///   recréée immédiatement si l'app est relancée en arrière-plan pendant un trajet.
/// - `CLServiceSession` (iOS 18+) : session explicite au niveau d'autorisation déjà accordé
///   (jamais plus, pour ne pas déclencher de demande inattendue).
/// - Changements significatifs de position (autorisation « Toujours ») : si l'OS tue l'app,
///   il la relance au prochain changement notable (~500 m, antennes), ce qui reprend le suivi.
@MainActor
final class LocationService: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var backgroundSession: CLBackgroundActivitySession?
  private var serviceSession: CLServiceSession?
  private var lastUnavailableReport: Date?
  private var statusAtStart: CLAuthorizationStatus?

  private(set) var isRunning = false

  var onFix: ((LocationFix) -> Void)?
  var onError: ((TrackingError) -> Void)?

  override init() {
    super.init()
    manager.delegate = self
  }

  var authorizationStatus: CLAuthorizationStatus {
    manager.authorizationStatus
  }

  /// Démarre le suivi. Idempotent : un suivi déjà actif (et sa `CLBackgroundActivitySession`)
  /// est conservé tel quel. Sans autorisation, émet `permissionRevoked` et ne démarre rien.
  func start() {
    guard !isRunning else {
      return
    }
    let status = manager.authorizationStatus
    guard status == .authorizedAlways || status == .authorizedWhenInUse else {
      onError?(TrackingError(
        code: .permissionRevoked,
        message: "Localisation non autorisée : le suivi du trajet ne peut pas démarrer."
      ))
      return
    }
    guard InfoPlist.hasBackgroundMode("location") else {
      // Sans ce mode, allowsBackgroundLocationUpdates = true provoque une exception.
      onError?(TrackingError(
        code: .serviceStopped,
        message: "UIBackgroundModes ne contient pas « location » : vérifier le config plugin."
      ))
      return
    }

    manager.allowsBackgroundLocationUpdates = true
    manager.pausesLocationUpdatesAutomatically = false
    manager.activityType = .otherNavigation
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.distanceFilter = kCLDistanceFilterNone
    manager.showsBackgroundLocationIndicator = true

    if backgroundSession == nil {
      backgroundSession = CLBackgroundActivitySession()
    }
    if serviceSession == nil {
      serviceSession = CLServiceSession(authorization: status == .authorizedAlways ? .always : .whenInUse)
    }

    manager.startUpdatingLocation()
    if status == .authorizedAlways && CLLocationManager.significantLocationChangeMonitoringAvailable() {
      manager.startMonitoringSignificantLocationChanges()
    }
    isRunning = true
    statusAtStart = status

    if manager.accuracyAuthorization == .reducedAccuracy {
      onError?(TrackingError(
        code: .locationUnavailable,
        message: "Position approximative uniquement : activer « Position exacte » dans les réglages."
      ))
    }
    Log.trip.info("Localisation démarrée (autorisation \(status.rawValue))")
  }

  func stop() {
    manager.stopUpdatingLocation()
    manager.stopMonitoringSignificantLocationChanges()
    manager.allowsBackgroundLocationUpdates = false
    backgroundSession?.invalidate()
    backgroundSession = nil
    serviceSession?.invalidate()
    serviceSession = nil
    isRunning = false
    statusAtStart = nil
    Log.trip.info("Localisation arrêtée")
  }

  // MARK: - Conversion

  /// Source estimée à partir de la précision : iOS ne dit pas si un point vient du GNSS,
  /// du Wi-Fi ou des antennes. En dessous de 30 m on suppose le GPS (en surface) ; au-delà,
  /// le réseau (typiquement sous terre, précision de 65 m à plusieurs centaines de mètres).
  static func estimateSource(_ location: CLLocation) -> LocationSource {
    let accuracy = location.horizontalAccuracy
    if accuracy < 0 {
      return .unknown
    }
    return accuracy <= 30 ? .gps : .network
  }

  static func fix(from location: CLLocation) -> LocationFix {
    LocationFix(
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      accuracyMeters: location.horizontalAccuracy,
      timestamp: location.timestamp.timeIntervalSince1970 * 1000,
      source: estimateSource(location)
    )
  }

  // MARK: - CLLocationManagerDelegate (appelé sur la file principale : le gestionnaire y est créé)

  nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    MainActor.assumeIsolated {
      guard isRunning else { return }
      for location in locations where location.horizontalAccuracy >= 0 {
        onFix?(Self.fix(from: location))
      }
    }
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    MainActor.assumeIsolated {
      guard isRunning else { return }
      // Lecture du code via NSError : ne dépend pas de la forme du type CLError dans le SDK.
      let nsError = error as NSError
      let code: CLError.Code? = nsError.domain == kCLErrorDomain ? CLError.Code(rawValue: nsError.code) : nil
      switch code {
      case .some(.denied):
        onError?(TrackingError(code: .permissionRevoked, message: "Localisation refusée par le système."))
      case .some(.locationUnknown):
        // Transitoire (sous terre notamment) : CoreLocation continue d'essayer. On le signale
        // au plus une fois par minute.
        let now = Date()
        if let last = lastUnavailableReport, now.timeIntervalSince(last) < 60 {
          return
        }
        lastUnavailableReport = now
        onError?(TrackingError(code: .locationUnavailable, message: "Position momentanément indisponible."))
      default:
        onError?(TrackingError(code: .locationUnavailable, message: error.localizedDescription))
      }
    }
  }

  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    MainActor.assumeIsolated {
      let status = manager.authorizationStatus
      // Ce rappel arrive aussi à la création du gestionnaire : on ne réagit qu'aux vrais changements.
      guard isRunning, status != statusAtStart else { return }
      statusAtStart = status
      switch status {
      case .denied, .restricted, .notDetermined:
        onError?(TrackingError(
          code: .permissionRevoked,
          message: "L'autorisation de localisation a été retirée pendant le trajet."
        ))
      case .authorizedWhenInUse:
        // Le suivi continue grâce à CLBackgroundActivitySession, mais le géorepérage ne
        // pourra plus relancer l'app.
        onError?(TrackingError(
          code: .geofenceUnavailable,
          message: "Localisation « Toujours » retirée : l'app ne sera plus relancée à l'approche de l'arrêt."
        ))
      default:
        break
      }
    }
  }

  nonisolated func locationManagerDidPauseLocationUpdates(_ manager: CLLocationManager) {
    MainActor.assumeIsolated {
      guard isRunning else { return }
      // Ne devrait pas arriver (pausesLocationUpdatesAutomatically = false) : on relance.
      manager.startUpdatingLocation()
      onError?(TrackingError(code: .serviceStopped, message: "iOS a suspendu la localisation ; relance tentée."))
    }
  }
}
