import Foundation
import UIKit

/// Joue un `AlarmProgram` étape par étape avec des minuteurs natifs, sans repasser par JS.
///
/// - Chaque étape remplace la précédente (son et vibration).
/// - Son 'headphones' : joué seulement si des écouteurs sont présents ; sinon rien (jamais le
///   haut-parleur). Si les écouteurs disparaissent, iOS met le lecteur en pause et
///   AudioRouteObserver le coupe, puis `onHeadphonesLost` est joué et plus aucun son
///   'headphones' ne sort jusqu'à l'arrêt.
/// - Jamais d'alarme silencieuse : une étape dont le son est écarté, refusé par iOS ou absent,
///   et qui n'a pas de vibration, reçoit la vibration de repli (`onHeadphonesLost`, ou un motif
///   de secours s'il est vide). Un programme vide joue la vibration de repli.
/// - Session audio : exclusive si iOS l'accepte, sinon mixable avec atténuation des autres apps
///   (AudioSessionController). Une boucle de silence tourne pendant toute l'alarme : l'app reste
///   active en arrière-plan (mode `audio`) même si le programme est 100 % vibration.
/// - Événements `onAlarmEvent` : started, stepReached (y compris l'étape 0, juste après
///   started), headphonesLost, stopped.
@MainActor
final class AlarmEngine {
  private static let sessionOwner = "alarm"
  private static let previewOwner = "preview"
  /// Délai avant de vérifier qu'un son démarré sort vraiment.
  private static let playbackCheckDelay: TimeInterval = 1

  private let soundPlayer: SoundPlayer
  private let strategy: VibrationStrategy
  private let audioSession = AudioSessionController.shared

  private var program: AlarmProgram?
  private var steps: [AlarmStep] = []
  private var stepIndex = -1
  private var headphonesLost = false
  private var forcedDriver: VibrationDriverKind?
  private var context = VibrationContext.preview
  private var currentVibration: VibrationSpec?
  private var activeDrivers: [VibrationDriver] = []
  private let timers = TimerBag()

  private var previewActive = false
  private var previewDriver: VibrationDriver?
  private let previewTimers = TimerBag()

  /// Corps d'événement `onAlarmEvent`.
  var onEvent: (([String: Any]) -> Void)?

  init(soundPlayer: SoundPlayer, strategy: VibrationStrategy) {
    self.soundPlayer = soundPlayer
    self.strategy = strategy
  }

  var isPlaying: Bool {
    program != nil
  }

  /// Programme en cours (titre et texte pour la notification d'alarme native).
  var currentProgram: AlarmProgram? {
    program
  }

  /// Incrémenté à chaque `play` : permet au banc d'essai de savoir si l'alarme en cours est
  /// toujours la sienne.
  private(set) var playGeneration: UInt64 = 0

  // MARK: - Alarme

  /// Joue le programme ; remplace une alarme en cours (sans émettre `stopped`).
  /// - Parameter forcedDriver: pilote imposé (banc d'essai) ; nil = stratégie normale.
  func play(_ program: AlarmProgram, forcedDriver: VibrationDriverKind? = nil) {
    stopPreview()
    teardown()
    var steps = program.sortedSteps
    if steps.isEmpty {
      Log.alarm.error("Programme d'alarme vide : vibration de repli")
      steps = [AlarmStep(afterMs: 0, sound: nil, vibration: program.fallbackVibration)]
    }
    playGeneration &+= 1
    self.program = program
    self.steps = steps
    self.forcedDriver = forcedDriver
    context = VibrationContext(title: program.title, body: program.body)

    do {
      let mode = try audioSession.acquire(Self.sessionOwner, usage: .alarm)
      Log.alarm.info("Session audio de l'alarme : \(mode.rawValue, privacy: .public)")
    } catch {
      // Les sons échoueront et seront remplacés par la vibration de repli.
      Log.alarm.error("Aucune session audio : \(error.localizedDescription, privacy: .public)")
    }
    soundPlayer.startSilentLoop(owner: Self.sessionOwner)

    emit(["type": "started", "at": nowMs()])
    for (index, step) in steps.enumerated() {
      let delay = max(0, step.afterMs) / 1000
      if index == 0 && delay == 0 {
        applyStep(0)
      } else {
        timers.schedule(after: delay) { [weak self] in
          self?.applyStep(index)
        }
      }
    }
    Log.alarm.info("Alarme démarrée (\(steps.count) étapes)")
  }

  /// Arrête l'alarme. Idempotent : `stopped` n'est émis que si une alarme jouait.
  /// Renvoie vrai si une alarme jouait.
  @discardableResult
  func stop(emitStopped: Bool = true) -> Bool {
    guard program != nil else {
      return false
    }
    teardown()
    if emitStopped {
      emit(["type": "stopped", "at": nowMs()])
    }
    Log.alarm.info("Alarme arrêtée")
    return true
  }

  /// Les écouteurs viennent de disparaître (le son « écouteurs » est déjà coupé).
  func handleHeadphonesLost() {
    guard let program, !headphonesLost, program.usesHeadphonesSound else {
      return
    }
    headphonesLost = true
    soundPlayer.stopHeadphonesSoundImmediately()
    setVibration(program.fallbackVibration)
    emit(["type": "headphonesLost", "at": nowMs()])
  }

  /// Premier plan ↔ arrière-plan : les pilotes utilisables changent (Core Haptics).
  func handleAppStateChange() {
    guard program != nil, forcedDriver == nil, let vibration = currentVibration else {
      return
    }
    setVibration(vibration)
  }

  /// Fin d'interruption audio (appel, Siri…).
  func handleInterruptionEnded() {
    guard program != nil || previewActive else {
      return
    }
    audioSession.reactivate()
    soundPlayer.resumeIfNeeded()
    scheduleSilenceCheck()
  }

  /// Services média réinitialisés : session et lecteurs sont recréés.
  func handleMediaServicesReset() {
    audioSession.reactivate()
    soundPlayer.rebuildAfterMediaServicesReset()
    scheduleSilenceCheck()
  }

  // MARK: - Aperçu

  /// Aperçu au premier plan (réglages) : ne produit aucun événement `onAlarmEvent`.
  /// Ignoré si une alarme joue.
  func preview(vibration: VibrationSpec?, sound: SoundSpec?, durationMs: Double) {
    guard program == nil else {
      Log.alarm.info("Aperçu ignoré : une alarme est en cours")
      return
    }
    stopPreview()
    previewActive = true
    if let sound {
      do {
        try audioSession.acquire(Self.previewOwner, usage: .alarm)
        try soundPlayer.play(sound)
      } catch {
        Log.alarm.info("Aperçu sans son : \(String(describing: error), privacy: .public)")
      }
    }
    if let vibration {
      let foreground = UIApplication.shared.applicationState == .active
      let driver: VibrationDriver
      if foreground && CoreHapticsDriver.isSupported {
        driver = strategy.coreHaptics
      } else {
        driver = strategy.systemSound
      }
      driver.start(vibration, context: .preview)
      previewDriver = driver
    }
    previewTimers.schedule(after: max(0, durationMs) / 1000) { [weak self] in
      self?.stopPreview()
    }
  }

  func stopPreview() {
    guard previewActive else {
      return
    }
    previewActive = false
    previewTimers.cancelAll()
    previewDriver?.stop()
    previewDriver = nil
    soundPlayer.stop()
    audioSession.release(Self.previewOwner)
  }

  // MARK: - Étapes

  private func applyStep(_ index: Int) {
    guard let program, index < steps.count else {
      return
    }
    stepIndex = index
    let step = steps[index]

    var soundPlaying = false
    if let sound = step.sound {
      soundPlaying = applySound(sound)
    } else {
      soundPlayer.stop()
    }

    var vibration = step.vibration
    if vibration == nil && (headphonesLost || !soundPlaying) {
      vibration = program.fallbackVibration
    }
    setVibration(vibration)
    if soundPlaying {
      scheduleSilenceCheck()
    }

    emit(["type": "stepReached", "stepIndex": index, "at": nowMs()])
  }

  /// Joue le son d'une étape. Renvoie faux si le son a été écarté (pas d'écouteurs, écouteurs
  /// perdus) ou n'a pas pu démarrer (fichier absent, session refusée).
  private func applySound(_ sound: SoundSpec) -> Bool {
    if sound.route == .headphones && (headphonesLost || !AudioRouteObserver.current().headphones) {
      soundPlayer.stop()
      return false
    }
    if let current = soundPlayer.currentSpec, current.soundId == sound.soundId, current.route == sound.route,
      soundPlayer.isActuallyPlaying
    {
      // Même fichier : simple escalade de volume, sans redémarrer le son.
      soundPlayer.setVolume(sound.volume)
      return true
    }
    do {
      try soundPlayer.play(sound)
      return true
    } catch {
      Log.alarm.error("Son non joué : \(String(describing: error), privacy: .public)")
      return false
    }
  }

  /// Vérifie un peu plus tard que le son sort vraiment (iOS peut l'avoir mis en pause ou ne
  /// jamais l'avoir démarré). Sinon : vibration de repli si l'étape n'en a pas.
  private func scheduleSilenceCheck() {
    let generation = playGeneration
    timers.schedule(after: Self.playbackCheckDelay) { [weak self] in
      guard let self, let program = self.program, generation == self.playGeneration else { return }
      guard self.stepIndex >= 0, self.stepIndex < self.steps.count else { return }
      let step = self.steps[self.stepIndex]
      guard step.sound != nil, !self.soundPlayer.isActuallyPlaying, self.currentVibration == nil else { return }
      Log.alarm.error("Le son de l'étape ne sort pas : vibration de repli")
      self.setVibration(program.fallbackVibration)
    }
  }

  private func setVibration(_ spec: VibrationSpec?) {
    currentVibration = spec
    let situation = VibrationSituation(
      isFinalStep: stepIndex >= 0 && stepIndex == steps.count - 1,
      headphonesSoundPlaying: soundPlayer.currentSpec?.route == .headphones && soundPlayer.isActuallyPlaying
    )
    let drivers: [VibrationDriver] = (spec == nil || spec?.isSilent == true)
      ? [] : strategy.resolve(forced: forcedDriver, situation: situation)
    for driver in activeDrivers where !drivers.contains(where: { $0 === driver }) {
      driver.stop()
    }
    activeDrivers = drivers
    if let spec {
      for driver in drivers {
        driver.start(spec, context: context)
      }
    }
    let names = drivers.map { $0.kind.rawValue }.joined(separator: ",")
    Log.vibration.info("Pilotes actifs : \(names, privacy: .public)")
  }

  private func teardown() {
    timers.cancelAll()
    soundPlayer.stop()
    soundPlayer.stopSilentLoop(owner: Self.sessionOwner)
    activeDrivers.forEach { $0.stop() }
    activeDrivers = []
    // L'alarme AlarmKit du pilote peut avoir été programmée par une étape précédente.
    strategy.alarmKit.stop()
    audioSession.release(Self.sessionOwner)
    program = nil
    steps = []
    stepIndex = -1
    headphonesLost = false
    forcedDriver = nil
    currentVibration = nil
  }

  private func emit(_ body: [String: Any]) {
    onEvent?(body)
  }
}
