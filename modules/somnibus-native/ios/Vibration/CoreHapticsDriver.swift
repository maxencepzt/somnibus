import CoreHaptics
import Foundation

/// Core Haptics : motif fidèle (durées et intensités), mais uniquement app au premier plan.
/// iOS arrête le moteur haptique quand l'app passe en arrière-plan ; c'est le pilote des
/// aperçus et de l'alarme quand l'écran est allumé sur l'app.
@MainActor
final class CoreHapticsDriver: VibrationDriver {
  let kind = VibrationDriverKind.coreHaptics

  private var engine: CHHapticEngine?
  private var player: CHHapticAdvancedPatternPlayer?
  private var currentSpec: VibrationSpec?

  nonisolated static var isSupported: Bool {
    CHHapticEngine.capabilitiesForHardware().supportsHaptics
  }

  func start(_ spec: VibrationSpec, context: VibrationContext) {
    stopPlayer()
    currentSpec = spec
    guard Self.isSupported, !spec.isSilent else {
      return
    }
    do {
      let engine = try ensureEngine()
      try engine.start()
      let pattern = try CHHapticPattern(events: Self.events(for: spec), parameters: [])
      let player = try engine.makeAdvancedPlayer(with: pattern)
      player.loopEnabled = spec.repeats
      // Sans loopEnd explicite, la boucle repartirait à la fin du dernier événement et
      // supprimerait une pause finale du motif.
      player.loopEnd = spec.cycleSeconds
      try player.start(atTime: CHHapticTimeImmediate)
      self.player = player
    } catch {
      Log.vibration.error("Core Haptics : \(error.localizedDescription, privacy: .public)")
    }
  }

  func stop() {
    currentSpec = nil
    stopPlayer()
    engine?.stop(completionHandler: nil)
  }

  // MARK: - Privé

  private func stopPlayer() {
    try? player?.stop(atTime: CHHapticTimeImmediate)
    player = nil
  }

  private func ensureEngine() throws -> CHHapticEngine {
    if let engine {
      return engine
    }
    let engine = try CHHapticEngine()
    engine.playsHapticsOnly = true
    engine.isAutoShutdownEnabled = false
    // Gestionnaires appelés sur un thread interne : @Sendable pour qu'ils ne soient pas
    // considérés comme isolés au MainActor.
    // Le moteur peut être réinitialisé par le système (serveur audio redémarré) : on relance
    // le motif en cours.
    engine.resetHandler = { @Sendable [weak self] in
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          guard let self, let spec = self.currentSpec else { return }
          self.start(spec, context: .preview)
        }
      }
    }
    engine.stoppedHandler = { @Sendable reason in
      Log.vibration.info("Moteur haptique arrêté (raison \(reason.rawValue))")
    }
    self.engine = engine
    return engine
  }

  /// Un événement continu par segment non nul. Les événements continus sont limités à 30 s :
  /// les segments plus longs sont découpés.
  static func events(for spec: VibrationSpec) -> [CHHapticEvent] {
    var events: [CHHapticEvent] = []
    var time: TimeInterval = 0
    for segment in spec.segments {
      let duration = max(0, segment.durationMs) / 1000
      let amplitude = spec.effectiveAmplitude(segment)
      if amplitude >= 0.01 && duration > 0 {
        var offset: TimeInterval = 0
        while offset < duration {
          let chunk = min(30, duration - offset)
          events.append(CHHapticEvent(
            eventType: .hapticContinuous,
            parameters: [
              CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(amplitude)),
              CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.5),
            ],
            relativeTime: time + offset,
            duration: chunk
          ))
          offset += chunk
        }
      }
      time += duration
    }
    return events
  }
}
