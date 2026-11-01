import Foundation
import UIKit
import UserNotifications

/// Reçoit les événements à transmettre à JS (implémenté par le module Expo).
/// Thread-safe : appelé depuis la file principale.
protocol SomnibusEventSink: AnyObject {
  func emit(_ name: String, _ body: [String: Any])
}

enum EventName {
  static let location = "onLocation"
  static let nativeAlarm = "onNativeAlarm"
  static let alarmEvent = "onAlarmEvent"
  static let audioRouteChange = "onAudioRouteChange"
  static let trackingError = "onTrackingError"

  static let all = [location, nativeAlarm, alarmEvent, audioRouteChange, trackingError]
}

/// Orchestrateur natif, indépendant du cycle de vie de JS.
///
/// Singleton du processus, isolé au MainActor. Il est démarré (`bootstrap`) le plus tôt
/// possible : par l'AppDelegate subscriber au lancement de l'app (y compris une relance en
/// arrière-plan par le géorepérage, avant même que JS ne soit chargé), et par le module Expo à
/// sa création. Il reprend alors un trajet persisté : localisation, géorepérage, et alarme
/// native si la zone est franchie sans que JS réponde.
@MainActor
final class SomnibusCore {
  static let shared = SomnibusCore()

  let tripStore = TripStore()
  let soundPlayer = SoundPlayer()
  let location = LocationService()
  let geofence = GeofenceMonitor()
  let alarmKitCenter = AlarmKitCenter()
  let routeObserver: AudioRouteObserver
  let strategy: VibrationStrategy
  let engine: AlarmEngine
  let safetyNet: AlarmKitSafetyNet
  let permissions: Permissions
  let bench: BenchRunner

  private let notificationPresenter = NotificationPresenter()
  private var sink: SomnibusEventSink?
  private var bootstrapped = false
  private var tripResumed = false
  private var observers: [NSObjectProtocol] = []

  private init() {
    routeObserver = AudioRouteObserver(soundPlayer: soundPlayer)
    strategy = VibrationStrategy(alarmKitCenter: alarmKitCenter)
    engine = AlarmEngine(soundPlayer: soundPlayer, strategy: strategy)
    safetyNet = AlarmKitSafetyNet(center: alarmKitCenter)
    permissions = Permissions(alarmKit: alarmKitCenter)
    bench = BenchRunner(engine: engine, soundPlayer: soundPlayer)
    wire()
  }

  // MARK: - Cycle de vie

  func attach(_ sink: SomnibusEventSink) {
    self.sink = sink
    bootstrap()
  }

  func detach(_ sink: SomnibusEventSink) {
    if self.sink === sink {
      self.sink = nil
    }
  }

  /// Idempotent. Démarre les observateurs et reprend un trajet persisté.
  func bootstrap() {
    guard !bootstrapped else {
      return
    }
    bootstrapped = true
    Log.core.info("Démarrage du cœur natif (état app : \(UIApplication.shared.applicationState.rawValue))")

    routeObserver.start()
    alarmKitCenter.start()
    safetyNet.reconcile()
    let center = UNUserNotificationCenter.current()
    if center.delegate == nil {
      center.delegate = notificationPresenter
    }

    let notifications = NotificationCenter.default
    observers.append(notifications.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.engine.handleAppStateChange() }
    })
    observers.append(notifications.addObserver(
      forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.engine.handleAppStateChange() }
    })
    // Relance avant le premier déverrouillage : le fichier du trajet n'est lisible qu'après.
    observers.append(notifications.addObserver(
      forName: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.resumeTripIfNeeded() }
    })

    resumeTripIfNeeded()
  }

  private func resumeTripIfNeeded() {
    guard !tripResumed, let trip = tripStore.load() else {
      return
    }
    tripResumed = true
    Log.core.info("Reprise du trajet \(trip.session.sessionId, privacy: .public)")
    location.start()
    Task {
      await geofence.resume(trip.session.geofence)
    }
  }

  // MARK: - Trajet

  func startTrip(_ session: TripSession) async {
    if tripStore.load() != nil {
      await stopTrip()
    }
    tripStore.save(PersistedTrip(session: session, alarming: false, geofenceTriggered: false, startedAt: nowMs()))
    tripResumed = true
    location.start()
    if location.authorizationStatus != .authorizedAlways {
      emitTrackingError(TrackingError(
        code: .geofenceUnavailable,
        message: "Localisation « Toujours » non accordée : l'app ne pourra pas être relancée par le géorepérage si iOS la ferme."
      ))
    }
    // Enregistré même sans « Toujours » : utile tant que l'app tourne.
    await geofence.start(session.geofence)
  }

  /// Arrête localisation et géorepérage, efface la persistance. Idempotent. Ne touche pas à
  /// une alarme en cours (stopAlarm s'en charge).
  func stopTrip() async {
    location.stop()
    await geofence.stop()
    tripStore.clear()
    tripResumed = false
  }

  func activeTrip() -> ActiveTrip? {
    tripStore.load().map {
      ActiveTrip(sessionId: $0.session.sessionId, payload: $0.session.payload, alarming: $0.alarming)
    }
  }

  // MARK: - Alarme

  func playAlarm(_ program: AlarmProgram) {
    engine.play(program)
  }

  /// Arrête tout ce qui sonne : programme, alarme AlarmKit de vibration, filet s'il sonne.
  func stopAlarm() {
    engine.stop(emitStopped: true)
    strategy.alarmKit.stop()
    safetyNet.stopIfAlerting()
    tripStore.update { $0.alarming = false }
  }

  // MARK: - Vibration

  /// Persisté ; pris en compte à la prochaine étape d'alarme (ou au prochain changement
  /// premier plan / arrière-plan).
  func setPreferredVibrationDrivers(_ kinds: [VibrationDriverKind]) {
    strategy.preferredDrivers = kinds.isEmpty ? [.auto] : kinds
  }

  // MARK: - Événements

  private func wire() {
    location.onFix = { [weak self] fix in
      self?.emit(EventName.location, EventBodies.location(fix))
    }
    location.onError = { [weak self] error in
      self?.emitTrackingError(error)
    }
    geofence.onEnter = { [weak self] date in
      self?.handleGeofenceEnter(date)
    }
    geofence.onError = { [weak self] error in
      self?.emitTrackingError(error)
    }
    engine.onEvent = { [weak self] body in
      self?.emit(EventName.alarmEvent, body)
    }
    routeObserver.onChange = { [weak self] route in
      self?.emit(EventName.audioRouteChange, EventBodies.audioRoute(route))
    }
    routeObserver.onHeadphonesLost = { [weak self] in
      self?.engine.handleHeadphonesLost()
    }
    routeObserver.onInterruptionEnded = { [weak self] in
      self?.engine.handleAudioResumed()
    }
    alarmKitCenter.onAlerting = { [weak self] id in
      guard let self, self.safetyNet.owns(id) else { return }
      self.handleSafetyNetFired()
    }
    alarmKitCenter.onRemoved = { [weak self] id, wasAlerting in
      guard let self else { return }
      if self.strategy.alarmKit.owns(id) {
        self.strategy.alarmKit.forget(id)
        if wasAlerting {
          self.handleStoppedFromSystemUI()
        }
      } else if self.safetyNet.owns(id) {
        self.safetyNet.forget(id)
        if wasAlerting {
          self.handleStoppedFromSystemUI()
        }
      }
    }
  }

  /// Entrée dans la zone de l'arrêt de réveil, signalée par CLMonitor.
  private func handleGeofenceEnter(_ date: Date) {
    guard let trip = tripStore.load(), !trip.geofenceTriggered else {
      return
    }
    if engine.isPlaying {
      // JS a déjà lancé l'alarme : on note seulement que la zone a été franchie.
      tripStore.update { $0.geofenceTriggered = true }
      return
    }
    tripStore.update {
      $0.geofenceTriggered = true
      $0.alarming = true
    }
    Log.core.info("Zone franchie : alarme native")
    engine.play(trip.session.program)
    emit(EventName.nativeAlarm, EventBodies.nativeAlarm(.geofence, at: nowMs()))
  }

  private func handleSafetyNetFired() {
    tripStore.update { $0.alarming = true }
    Log.core.info("Filet de sécurité déclenché")
    emit(EventName.nativeAlarm, EventBodies.nativeAlarm(.safetyNet, at: nowMs()))
  }

  /// L'utilisateur a arrêté une alarme AlarmKit depuis l'interface système : il est réveillé.
  private func handleStoppedFromSystemUI() {
    Log.core.info("Alarme arrêtée depuis l'interface système")
    if engine.isPlaying {
      engine.stop(emitStopped: true)
    } else {
      emit(EventName.alarmEvent, ["type": "stopped", "at": nowMs()])
    }
    tripStore.update { $0.alarming = false }
  }

  private func emitTrackingError(_ error: TrackingError) {
    Log.trip.error("\(error.code.rawValue, privacy: .public) : \(error.message, privacy: .public)")
    emit(EventName.trackingError, EventBodies.trackingError(error))
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    sink?.emit(name, body)
  }
}

/// Affiche nos notifications (pilote « notification ») même app au premier plan.
final class NotificationPresenter: NSObject, UNUserNotificationCenterDelegate {
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions {
    if notification.request.identifier.hasPrefix(NotificationDriver.identifierPrefix) {
      return [.banner, .list, .sound]
    }
    return []
  }
}
