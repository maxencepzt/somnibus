import AudioToolbox
import Foundation

/// `kSystemSoundID_Vibrate` enchaînés avec `AudioServicesPlaySystemSoundWithCompletion`.
///
/// Chaque appel produit une vibration fixe d'environ 0,4 s, sans contrôle d'intensité. Le motif
/// est approximé : pendant un segment d'amplitude non nulle, on relance une vibration dès que la
/// précédente se termine ; pendant une pause, on attend. Les amplitudes faibles (< 0,15) sont
/// traitées comme des pauses.
///
/// Inconnue principale : iOS laisse-t-il vibrer ces sons système app en arrière-plan / écran
/// verrouillé (l'app étant maintenue active par la localisation ou une session audio) ?
/// À mesurer avec le banc d'essai (docs/ios-vibration.md).
@MainActor
final class SystemSoundDriver: VibrationDriver {
  let kind = VibrationDriverKind.systemSound

  /// Durée approximative d'une vibration système.
  static let pulseSeconds = 0.4
  /// Seuil d'amplitude effective en dessous duquel un segment est une pause.
  static let amplitudeThreshold = 0.15

  private var spec: VibrationSpec?
  private var generation: UInt64 = 0
  private var pulseToken: UInt64 = 0
  private let timers = TimerBag()

  func start(_ spec: VibrationSpec, context: VibrationContext) {
    stop()
    guard !spec.isSilent else {
      return
    }
    self.spec = spec
    runSegment(0, generation: generation)
  }

  func stop() {
    generation &+= 1
    spec = nil
    timers.cancelAll()
  }

  // MARK: - Machine à états

  private func runSegment(_ index: Int, generation: UInt64) {
    guard generation == self.generation, let spec else {
      return
    }
    guard index < spec.segments.count else {
      if spec.repeats {
        // Garde-fou contre une boucle serrée si le motif est très court.
        let delay = spec.cycleSeconds < Self.pulseSeconds ? Self.pulseSeconds : 0
        timers.schedule(after: delay) { [weak self] in
          self?.runSegment(0, generation: generation)
        }
      }
      return
    }
    let segment = spec.segments[index]
    let duration = max(0, segment.durationMs) / 1000
    let end = monotonicSeconds() + duration
    if spec.effectiveAmplitude(segment) < Self.amplitudeThreshold || duration <= 0 {
      timers.schedule(after: duration) { [weak self] in
        self?.runSegment(index + 1, generation: generation)
      }
    } else {
      pulse(until: end, next: index + 1, generation: generation)
    }
  }

  private func pulse(until end: TimeInterval, next: Int, generation: UInt64) {
    guard generation == self.generation else {
      return
    }
    pulseToken &+= 1
    let token = pulseToken
    // Complétion appelée sur un thread interne d'AudioToolbox.
    AudioServicesPlaySystemSoundWithCompletion(kSystemSoundID_Vibrate) { @Sendable [weak self] in
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          self?.pulseFinished(token: token, end: end, next: next, generation: generation)
        }
      }
    }
    // Chien de garde : si iOS n'appelle pas la complétion (son système supprimé en
    // arrière-plan par exemple), on continue quand même le motif.
    timers.schedule(after: Self.pulseSeconds + 0.15) { [weak self] in
      self?.pulseFinished(token: token, end: end, next: next, generation: generation)
    }
  }

  private func pulseFinished(token: UInt64, end: TimeInterval, next: Int, generation: UInt64) {
    // Le premier des deux (complétion ou chien de garde) consomme le jeton.
    guard token == pulseToken, generation == self.generation else {
      return
    }
    pulseToken &+= 1
    let remaining = end - monotonicSeconds()
    if remaining > Self.pulseSeconds * 0.5 {
      pulse(until: end, next: next, generation: generation)
    } else {
      timers.schedule(after: max(0, remaining)) { [weak self] in
        self?.runSegment(next, generation: generation)
      }
    }
  }
}
