import CoreLocation
import Foundation
import UIKit
import UserNotifications

/// Reçoit les événements à transmettre à JS (implémenté par le module Expo).
/// Appelé depuis la file principale.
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
/// sa création. Il reprend alors un trajet persisté : localisation, session audio de maintien,
/// géorepérage, et alarme native si la zone est franchie sans que JS réponde.
@MainActor
final class SomnibusCore {
  static let shared = SomnibusCore()

  /// Propriétaire de la session audio mixable gardée active pendant tout le trajet.
  private static let tripAudioOwner = "trip"
  /// Zone franchie alors que le module JS est attaché : délai laissé au domaine pour décider
  /// lui-même de l'alarme avant que le natif ne la joue (même valeur côté Android).
  static let geofenceJsGraceSeconds: TimeInterval = 8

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
  let notifier = AlarmNotifier()

  private let audioSession = AudioSessionController.shared
  private let notificationPresenter = NotificationPresenter()
  private var sink: SomnibusEventSink?
  private var bootstrapped = false
  private var tripResumed = false
  /// Incrémenté à chaque startTrip / stopTrip : vérifié après chaque `await`.
  private var tripGeneration: UInt64 = 0
  private var observers: [NSObjectProtocol] = []
  private let geofenceTimers = TimerBag()
  private var geofenceAlarmPending = false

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

    let center = UNUserNotificationCenter.current()
    if center.delegate == nil {
      center.delegate = notificationPresenter
    }
    notifier.registerCategory()
    routeObserver.start()
    alarmKitCenter.start()
    safetyNet.reconcile()
    refreshAuthorizations()

    let notifications = NotificationCenter.default
    observers.append(notifications.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.refreshAuthorizations()
        self?.engine.handleAppStateChange()
      }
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
    guard !tripResumed else {
      return
    }
    guard let trip = tripStore.load() else {
      if !tripStore.lastLoadUnreadable {
        // Aucun trajet : une zone restée enregistrée (app tuée avant stopTrip) est retirée.
        tripResumed = true
        Task { await geofence.unregister() }
      }
      return
    }
    tripResumed = true
    Log.core.info("Reprise du trajet \(trip.session.sessionId, privacy: .public)")
    startTripRuntime()
    Task { await geofence.ensureRegistered(trip.session.geofence) }
  }

  // MARK: - Trajet

  /// Démarre un trajet. Idempotent pour un même `sessionId` (restauration par JS après une
  /// relance) : l'état natif (`alarming`, `geofenceTriggered`, `startedAt`), la localisation et
  /// la zone en cours sont conservés.
  func startTrip(_ session: TripSession) async throws {
    try Self.validate(session.geofence)
    tripGeneration &+= 1
    let generation = tripGeneration

    if var existing = tripStore.load(), existing.session.sessionId == session.sessionId {
      let fenceChanged = existing.session.geofence != session.geofence
      existing.session = session
      tripStore.save(existing)
      tripResumed = true
      startTripRuntime()
      if fenceChanged {
        await geofence.register(session.geofence)
      } else {
        await geofence.ensureRegistered(session.geofence)
      }
      return
    }

    // Nouveau trajet : une alarme native en attente pour l'ancien n'a plus lieu d'être.
    geofenceTimers.cancelAll()
    geofenceAlarmPending = false
    tripStore.save(PersistedTrip(session: session, alarming: false, geofenceTriggered: false, startedAt: nowMs()))
    tripResumed = true
    startTripRuntime()
    // Enregistrée même sans « Toujours » : utile tant que l'app tourne. Remplace une zone
    // éventuelle d'un trajet précédent.
    await geofence.register(session.geofence)
    guard generation == tripGeneration else {
      return
    }
    if location.authorizationStatus != .authorizedAlways {
      emitTrackingError(TrackingError(
        code: .geofenceUnavailable,
        message: "Localisation « Toujours » non accordée : l'app ne pourra pas être relancée par le géorepérage si iOS la ferme."
      ))
    }
  }

  /// Arrête localisation, session audio de maintien, géorepérage et filet AlarmKit (un trajet
  /// arrêté ne laisse aucune alarme armée, comme sur Android), efface la persistance.
  /// Idempotent. Ne touche pas à une alarme en cours (stopAlarm s'en charge).
  func stopTrip() async {
    tripGeneration &+= 1
    geofenceTimers.cancelAll()
    geofenceAlarmPending = false
    safetyNet.cancel()
    location.stop()
    soundPlayer.stopSilentLoop(owner: Self.tripAudioOwner)
    audioSession.release(Self.tripAudioOwner)
    tripStore.clear()
    tripResumed = false
    // Les opérations de zone sont sérialisées : un startTrip appelé pendant cet await
    // réenregistrera sa zone après ce retrait.
    await geofence.unregister()
  }

  func activeTrip() -> ActiveTrip? {
    tripStore.load().map {
      ActiveTrip(sessionId: $0.session.sessionId, payload: $0.session.payload, alarming: $0.alarming)
    }
  }

  /// Localisation + session audio mixable gardée active (boucle de silence) : activée au
  /// premier plan, elle permet de jouer l'alarme plus tard en arrière-plan même si une autre
  /// app joue de la musique. Idempotent.
  private func startTripRuntime() {
    location.start()
    do {
      try audioSession.acquire(Self.tripAudioOwner, usage: .keepAlive)
      soundPlayer.startSilentLoop(owner: Self.tripAudioOwner)
    } catch {
      Log.audio.error("Session audio du trajet : \(error.localizedDescription, privacy: .public)")
    }
  }

  private static func validate(_ fence: Geofence) throws {
    let valid = fence.radiusMeters.isFinite && fence.radiusMeters > 0
      && fence.latitude.isFinite && (-90...90).contains(fence.latitude)
      && fence.longitude.isFinite && (-180...180).contains(fence.longitude)
    if !valid {
      throw SomnibusError(
        code: "ERR_INVALID_GEOFENCE",
        message: "Zone invalide : rayon \(fence.radiusMeters) m, centre (\(fence.latitude), \(fence.longitude))."
      )
    }
  }

  // MARK: - Alarme

  func playAlarm(_ program: AlarmProgram) {
    engine.play(program)
  }

  /// Arrête tout ce qui sonne : programme, alarme AlarmKit de vibration, filet s'il sonne,
  /// notification d'alarme. Émet `stopped` une seule fois si quelque chose sonnait.
  func stopAlarm() {
    let engineWasPlaying = engine.stop(emitStopped: false)
    strategy.alarmKit.stop()
    let safetyNetWasAlerting = safetyNet.stopIfAlerting()
    notifier.remove()
    tripStore.update { $0.alarming = false }
    if engineWasPlaying || safetyNetWasAlerting {
      emit(EventName.alarmEvent, ["type": "stopped", "at": nowMs()])
    }
  }

  // MARK: - Permissions, vibration, banc d'essai

  func requestPermission(_ kind: PermissionKind) async -> PermissionStatus {
    let status = await permissions.request(kind)
    await strategy.refreshAuthorizations()
    return status
  }

  /// Persisté ; pris en compte à la prochaine étape d'alarme (ou au prochain changement
  /// premier plan / arrière-plan).
  func setPreferredVibrationDrivers(_ kinds: [VibrationDriverKind]) {
    strategy.preferredDrivers = kinds.isEmpty ? [.auto] : kinds
  }

  /// Refusé pendant un trajet ou une alarme : l'essai couperait l'alarme réelle.
  func runBenchTest(_ test: BenchTest) throws {
    if tripStore.load() != nil || engine.isPlaying {
      throw SomnibusError(
        code: "ERR_BENCH_BUSY",
        message: "Banc d'essai indisponible pendant un trajet ou une alarme."
      )
    }
    try bench.run(test)
  }

  private func refreshAuthorizations() {
    Task { await strategy.refreshAuthorizations() }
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
      self?.engine.handleInterruptionEnded()
    }
    routeObserver.onMediaServicesReset = { [weak self] in
      self?.engine.handleMediaServicesReset()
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
  ///
  /// JS non attaché (relance en arrière-plan, JS pas encore chargé) : alarme native immédiate.
  /// JS attaché : on laisse `geofenceJsGraceSeconds` au domaine pour lancer l'alarme lui-même ;
  /// s'il ne l'a pas fait à l'échéance, le natif la joue.
  private func handleGeofenceEnter(_ date: Date) {
    guard let trip = tripStore.load(), !trip.geofenceTriggered, !geofenceAlarmPending else {
      return
    }
    if sink == nil {
      triggerGeofenceAlarm()
      return
    }
    geofenceAlarmPending = true
    Log.core.info("Zone franchie, JS attaché : alarme native dans \(Self.geofenceJsGraceSeconds) s si JS ne l'a pas lancée")
    let sessionId = trip.session.sessionId
    geofenceTimers.schedule(after: Self.geofenceJsGraceSeconds) { [weak self] in
      guard let self else { return }
      self.geofenceAlarmPending = false
      // Trajet arrêté ou remplacé pendant le délai : rien à faire.
      guard self.tripStore.load()?.session.sessionId == sessionId else { return }
      self.triggerGeofenceAlarm()
    }
  }

  private func triggerGeofenceAlarm() {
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
    let program = trip.session.program
    engine.play(program)
    notifier.post(title: program.title, body: program.body)
    emit(EventName.nativeAlarm, EventBodies.nativeAlarm(.geofence, at: nowMs()))
  }

  private func handleSafetyNetFired() {
    tripStore.update { $0.alarming = true }
    Log.core.info("Filet de sécurité déclenché")
    if let program = tripStore.load()?.session.program {
      notifier.post(title: program.title, body: program.body)
    } else {
      notifier.post(title: safetyNet.title, body: safetyNet.body)
    }
    emit(EventName.nativeAlarm, EventBodies.nativeAlarm(.safetyNet, at: nowMs()))
  }

  /// L'utilisateur a arrêté une alarme AlarmKit depuis l'interface système : il est réveillé.
  private func handleStoppedFromSystemUI() {
    Log.core.info("Alarme arrêtée depuis l'interface système")
    if !engine.stop(emitStopped: true) {
      emit(EventName.alarmEvent, ["type": "stopped", "at": nowMs()])
    }
    notifier.remove()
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
