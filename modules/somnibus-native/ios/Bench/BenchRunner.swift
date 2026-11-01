import CoreLocation
import Foundation

struct BenchTest: Sendable {
  var delayMs: Double
  var durationMs: Double
  var driver: VibrationDriverKind
  var program: AlarmProgram
}

/// Banc d'essai : laisse le temps de verrouiller l'écran et de mettre le téléphone en poche,
/// puis joue le programme avec un pilote de vibration imposé, et l'arrête après `durationMs`.
///
/// Maintien en vie pendant le délai (et jusqu'à la fin de l'essai) :
/// 1. si la localisation est autorisée : mises à jour continues + `CLBackgroundActivitySession`,
///    c'est-à-dire exactement ce qui garde l'app vivante pendant un vrai trajet. C'est le choix
///    par défaut pour que l'essai soit représentatif ;
/// 2. sinon : session audio mixable jouant du silence en boucle (mode `audio`).
/// Le mode utilisé est écrit dans les journaux (Console.app, catégorie « bench »).
@MainActor
final class BenchRunner: NSObject, CLLocationManagerDelegate {
  private static let keepAliveOwner = "bench"

  private let engine: AlarmEngine
  private let soundPlayer: SoundPlayer
  private let audioSession = AudioSessionController.shared
  private let timers = TimerBag()

  private var locationManager: CLLocationManager?
  private var backgroundSession: CLBackgroundActivitySession?
  private var audioKeepAlive = false
  private var benchGeneration: UInt64?
  private(set) var isRunning = false

  init(engine: AlarmEngine, soundPlayer: SoundPlayer) {
    self.engine = engine
    self.soundPlayer = soundPlayer
    super.init()
  }

  func run(_ test: BenchTest) throws {
    if test.driver == .androidVibrator {
      throw SomnibusError(code: "ERR_DRIVER_UNAVAILABLE", message: "Pilote androidVibrator indisponible sur iOS.")
    }
    stop()
    isRunning = true
    startKeepAlive()
    Log.bench.info("Essai programmé : pilote \(test.driver.rawValue, privacy: .public), délai \(test.delayMs) ms")
    timers.schedule(after: max(0, test.delayMs) / 1000) { [weak self] in
      guard let self, self.isRunning else { return }
      self.engine.play(test.program, forcedDriver: test.driver)
      self.benchGeneration = self.engine.playGeneration
      self.timers.schedule(after: max(0, test.durationMs) / 1000) { [weak self] in
        self?.stop()
      }
    }
  }

  /// Arrête l'essai (et l'alarme si c'est encore celle de l'essai). Idempotent.
  func stop() {
    guard isRunning else {
      return
    }
    isRunning = false
    timers.cancelAll()
    if let benchGeneration, engine.isPlaying, engine.playGeneration == benchGeneration {
      engine.stop(emitStopped: true)
    }
    benchGeneration = nil
    stopKeepAlive()
    Log.bench.info("Essai terminé")
  }

  // MARK: - Maintien en vie

  private func startKeepAlive() {
    let manager = CLLocationManager()
    let status = manager.authorizationStatus
    let authorized = status == .authorizedAlways || status == .authorizedWhenInUse
    if authorized && InfoPlist.hasBackgroundMode("location") {
      manager.delegate = self
      manager.allowsBackgroundLocationUpdates = true
      manager.pausesLocationUpdatesAutomatically = false
      manager.activityType = .otherNavigation
      manager.desiredAccuracy = kCLLocationAccuracyBest
      manager.distanceFilter = kCLDistanceFilterNone
      manager.showsBackgroundLocationIndicator = true
      backgroundSession = CLBackgroundActivitySession()
      manager.startUpdatingLocation()
      locationManager = manager
      Log.bench.info("Maintien en vie : localisation + CLBackgroundActivitySession")
    } else {
      do {
        try audioSession.acquire(Self.keepAliveOwner, usage: .keepAlive)
        soundPlayer.startSilentLoop(owner: Self.keepAliveOwner)
        audioKeepAlive = true
        Log.bench.info("Maintien en vie : session audio silencieuse (localisation non autorisée)")
      } catch {
        Log.bench.error("Aucun maintien en vie possible : \(error.localizedDescription, privacy: .public)")
      }
    }
  }

  private func stopKeepAlive() {
    if let locationManager {
      locationManager.stopUpdatingLocation()
      locationManager.allowsBackgroundLocationUpdates = false
      self.locationManager = nil
    }
    backgroundSession?.invalidate()
    backgroundSession = nil
    if audioKeepAlive {
      soundPlayer.stopSilentLoop(owner: Self.keepAliveOwner)
      audioSession.release(Self.keepAliveOwner)
      audioKeepAlive = false
    }
  }

  // Positions ignorées : seule compte la poursuite de l'exécution en arrière-plan.
  nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {}
}
