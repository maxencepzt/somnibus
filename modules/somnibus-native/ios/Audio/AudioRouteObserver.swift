import AVFoundation
import Foundation

/// Observe la sortie audio (écouteurs filaires, Bluetooth, haut-parleur).
///
/// Point critique : quand les écouteurs disparaissent pendant un son réservé aux écouteurs,
/// `AVAudioPlayer` continue dans le haut-parleur (contrairement à `AVPlayer`). Le son est donc
/// coupé directement dans le gestionnaire de notification, sur le thread qui la poste, avant
/// tout saut vers la file principale ou vers JS.
@MainActor
final class AudioRouteObserver {
  private let soundPlayer: SoundPlayer
  private var observers: [NSObjectProtocol] = []
  private var lastEmitted: AudioRouteState?

  /// Chaque changement effectif de la route (valeur différente de la précédente).
  var onChange: ((AudioRouteState) -> Void)?
  /// Les écouteurs viennent de disparaître (le son « écouteurs » est déjà coupé).
  var onHeadphonesLost: (() -> Void)?
  /// Fin d'une interruption (appel, Siri) : la lecture peut reprendre.
  var onInterruptionEnded: (() -> Void)?
  /// Services média réinitialisés par iOS : session et lecteurs sont à recréer.
  var onMediaServicesReset: (() -> Void)?

  init(soundPlayer: SoundPlayer) {
    self.soundPlayer = soundPlayer
  }

  // MARK: - Lecture de la route

  /// Route actuelle. Thread-safe.
  nonisolated static func current() -> AudioRouteState {
    classify(AVAudioSession.sharedInstance().currentRoute.outputs)
  }

  nonisolated static func classify(_ outputs: [AVAudioSessionPortDescription]) -> AudioRouteState {
    var wired = false
    var bluetooth = false
    for output in outputs {
      switch output.portType {
      case .headphones, .usbAudio:
        // Prise jack / Lightning / USB-C. Un DAC USB branché à des enceintes serait pris pour
        // des écouteurs : iOS ne fait pas la différence.
        wired = true
      case .bluetoothA2DP, .bluetoothLE, .bluetoothHFP:
        // AirPods et casques Bluetooth. Une enceinte Bluetooth est indiscernable d'un casque.
        bluetooth = true
      default:
        // builtInSpeaker, builtInReceiver, airPlay, HDMI, lineOut, carAudio… : pas des écouteurs.
        break
      }
    }
    if wired {
      return AudioRouteState(headphones: true, kind: .wired)
    }
    if bluetooth {
      return AudioRouteState(headphones: true, kind: .bluetooth)
    }
    return .none
  }

  // MARK: - Observation

  func start() {
    guard observers.isEmpty else {
      return
    }
    let center = NotificationCenter.default
    let soundPlayer = self.soundPlayer

    // queue: nil → exécuté immédiatement sur le thread qui poste la notification.
    observers.append(center.addObserver(
      forName: AVAudioSession.routeChangeNotification,
      object: nil,
      queue: nil
    ) { [weak self] note in
      let previousOutputs = (note.userInfo?[AVAudioSessionRouteChangePreviousRouteKey]
        as? AVAudioSessionRouteDescription)?.outputs ?? []
      let hadHeadphones = AudioRouteObserver.classify(previousOutputs).headphones
      let now = AudioRouteObserver.current()
      // Quelle que soit la raison (oldDeviceUnavailable le plus souvent, mais aussi un choix de
      // sortie dans le Centre de contrôle), plus d'écouteurs = plus de son « écouteurs ».
      let lost = hadHeadphones && !now.headphones
      if lost {
        soundPlayer.stopHeadphonesSoundImmediately()
      }
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          self?.handleRouteChange(now, headphonesLost: lost)
        }
      }
    })

    observers.append(center.addObserver(
      forName: AVAudioSession.interruptionNotification,
      object: nil,
      queue: .main
    ) { [weak self] note in
      guard
        let rawType = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
        AVAudioSession.InterruptionType(rawValue: rawType) == .ended
      else {
        return
      }
      MainActor.assumeIsolated {
        self?.onInterruptionEnded?()
      }
    })

    observers.append(center.addObserver(
      forName: AVAudioSession.mediaServicesWereResetNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Log.audio.error("Services média réinitialisés par iOS")
      MainActor.assumeIsolated {
        self?.onMediaServicesReset?()
      }
    })

    lastEmitted = Self.current()
  }

  func stop() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
  }

  private func handleRouteChange(_ route: AudioRouteState, headphonesLost: Bool) {
    if headphonesLost {
      Log.audio.info("Écouteurs perdus")
      onHeadphonesLost?()
    }
    if route != lastEmitted {
      lastEmitted = route
      onChange?(route)
    }
  }
}
