import Foundation
import UIKit

/// Joue un `AlarmProgram` étape par étape avec des minuteurs natifs, sans repasser par JS.
///
/// - Chaque étape remplace la précédente (son et vibration).
/// - Son 'headphones' : joué seulement si des écouteurs sont présents ; sinon rien (jamais le
///   haut-parleur). Si les écouteurs disparaissent, le son est coupé dans le gestionnaire de
///   route (AudioRouteObserver), puis `onHeadphonesLost` est joué et plus aucun son 'headphones'
///   ne sort jusqu'à l'arrêt.
/// - Une étape sans vibration dont le son a été écarté (pas d'écouteurs) reçoit la vibration
///   `onHeadphonesLost`, pour ne jamais rester muette.
/// - Session audio `.playback` non mixable + boucle de silence pendant toute l'alarme : l'app
///   reste active en arrière-plan (mode `audio`) même si le programme est 100 % vibration.
/// - Événements `onAlarmEvent` : started, stepReached (y compris l'étape 0, juste après
///   started), headphonesLost, stopped.
@MainActor
final class AlarmEngine {
  private static let sessionOwner = "alarm"
  private static let previewOwner = "preview"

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

  /// Incrémenté à chaque `play` : permet au banc d'essai de savoir si l'alarme en cours est
  /// toujours la sienne.
  private(set) var playGeneration: UInt64 = 0

  // MARK: - Alarme

  /// Joue le programme ; remplace une alarme en cours (sans émettre `stopped`).
  /// - Parameter forcedDriver: pilote imposé (banc d'essai) ; nil = stratégie normale.
  func play(_ program: AlarmProgram, forcedDriver: VibrationDriverKind? = nil) {
    stopPreview()
    teardown()
    let steps = program.sortedSteps
    guard !steps.isEmpty else {
      Log.alarm.error("Programme d'alarme vide : ignoré")
      return
    }
    playGeneration &+= 1
    self.program = program
    self.steps = steps
    self.forcedDriver = forcedDriver
    context = VibrationContext(title: program.title, body: program.body)

    do {
      try audioSession.acquire(Self.sessionOwner, mixable: false)
    } catch {
      Log.alarm.error("Session audio : \(error.localizedDescription, privacy: .public)")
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
  func stop(emitStopped: Bool = true) {
    guard program != nil else {
      return
    }
    teardown()
    if emitStopped {
      emit(["type": "stopped", "at": nowMs()])
    }
    Log.alarm.info("Alarme arrêtée")
  }

  /// Les écouteurs viennent de disparaître (le son « écouteurs » est déjà coupé).
  func handleHeadphonesLost() {
    guard let program, !headphonesLost, program.usesHeadphonesSound else {
      return
    }
    headphonesLost = true
    soundPlayer.stopHeadphonesSoundImmediately()
    setVibration(program.onHeadphonesLost)
    emit(["type": "headphonesLost", "at": nowMs()])
  }

  /// Premier plan ↔ arrière-plan : les pilotes utilisables changent (Core Haptics).
  func handleAppStateChange() {
    guard program != nil, forcedDriver == nil, let vibration = currentVibration else {
      return
    }
    setVibration(vibration)
  }

  /// Fin d'interruption audio ou réinitialisation des services média.
  func handleAudioResumed() {
    guard program != nil || previewActive else {
      return
    }
    audioSession.reactivate()
    if program != nil, soundPlayer.currentSpec == nil, stepIndex >= 0, stepIndex < steps.count,
      let sound = steps[stepIndex].sound
    {
      // Lecteur perdu (services média réinitialisés) : on rejoue le son de l'étape.
      _ = applySound(sound)
    } else {
      soundPlayer.resumeIfNeeded()
    }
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
        try audioSession.acquire(Self.previewOwner, mixable: false)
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

    var soundWithheld = false
    if let sound = step.sound {
      soundWithheld = !applySound(sound)
    } else {
      soundPlayer.stop()
    }

    var vibration = step.vibration
    if vibration == nil && (headphonesLost || soundWithheld) {
      vibration = program.onHeadphonesLost
    }
    setVibration(vibration)

    emit(["type": "stepReached", "stepIndex": index, "at": nowMs()])
  }

  /// Joue le son d'une étape. Renvoie faux si un son 'headphones' a été écarté faute
  /// d'écouteurs (ou parce qu'ils ont été perdus plus tôt).
  private func applySound(_ sound: SoundSpec) -> Bool {
    if sound.route == .headphones && (headphonesLost || !AudioRouteObserver.current().headphones) {
      soundPlayer.stop()
      return false
    }
    if let current = soundPlayer.currentSpec, current.soundId == sound.soundId, current.route == sound.route {
      // Même fichier : simple escalade de volume, sans redémarrer le son.
      soundPlayer.setVolume(sound.volume)
      return true
    }
    do {
      try soundPlayer.play(sound)
      return true
    } catch SoundPlayer.PlayError.noHeadphones {
      return false
    } catch {
      // Fichier absent ou illisible : traité comme un son écarté (vibration de repli).
      Log.alarm.error("Son non joué : \(String(describing: error), privacy: .public)")
      return false
    }
  }

  private func setVibration(_ spec: VibrationSpec?) {
    currentVibration = spec
    let drivers: [VibrationDriver] = (spec == nil || spec?.isSilent == true)
      ? [] : strategy.resolve(forced: forcedDriver)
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
