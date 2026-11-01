import Foundation

/// Persistance du trajet actif : un fichier JSON dans Application Support.
///
/// Le fichier est écrit avec la protection « jusqu'au premier déverrouillage » : quand l'OS
/// relance l'app en arrière-plan (géorepérage) alors que l'écran est verrouillé, il reste
/// lisible, pourvu que le téléphone ait été déverrouillé une fois depuis le démarrage.
@MainActor
final class TripStore {
  private let fileURL: URL
  private var cache: PersistedTrip?
  private var cacheLoaded = false

  /// Vrai si le dernier `load()` a trouvé un fichier présent mais encore illisible (avant le
  /// premier déverrouillage) : il ne faut alors rien en conclure.
  private(set) var lastLoadUnreadable = false

  init() {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSTemporaryDirectory())
    fileURL = base
      .appendingPathComponent("SomnibusNative", isDirectory: true)
      .appendingPathComponent("active-trip.json", isDirectory: false)
  }

  func load() -> PersistedTrip? {
    if cacheLoaded {
      return cache
    }
    lastLoadUnreadable = false
    guard FileManager.default.fileExists(atPath: fileURL.path) else {
      cacheLoaded = true
      cache = nil
      return nil
    }
    guard let data = try? Data(contentsOf: fileURL) else {
      // Fichier présent mais illisible : protection des données avant le premier
      // déverrouillage. On ne met rien en cache pour réessayer plus tard.
      Log.trip.error("Trajet persisté présent mais illisible pour l'instant")
      lastLoadUnreadable = true
      return nil
    }
    cacheLoaded = true
    do {
      cache = try JSONDecoder().decode(PersistedTrip.self, from: data)
    } catch {
      Log.trip.error("Trajet persisté illisible, ignoré : \(error.localizedDescription, privacy: .public)")
      cache = nil
    }
    return cache
  }

  func save(_ trip: PersistedTrip) {
    cache = trip
    cacheLoaded = true
    do {
      try FileManager.default.createDirectory(
        at: fileURL.deletingLastPathComponent(),
        withIntermediateDirectories: true,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
      )
      let data = try JSONEncoder().encode(trip)
      try data.write(to: fileURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    } catch {
      Log.trip.error("Échec d'écriture du trajet : \(error.localizedDescription, privacy: .public)")
    }
  }

  /// Applique une modification au trajet persisté, s'il existe.
  @discardableResult
  func update(_ change: (inout PersistedTrip) -> Void) -> PersistedTrip? {
    guard var trip = load() else {
      return nil
    }
    change(&trip)
    save(trip)
    return trip
  }

  func clear() {
    cache = nil
    cacheLoaded = true
    try? FileManager.default.removeItem(at: fileURL)
  }
}
