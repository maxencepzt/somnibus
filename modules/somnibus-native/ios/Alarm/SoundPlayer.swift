import AVFoundation
import Foundation

/// Lecture en boucle des sons embarqués (`AVAudioPlayer`), plus des boucles de silence qui
/// maintiennent l'app active en arrière-plan (mode `audio`).
///
/// Thread-safe : `stopHeadphonesSoundImmediately()` est appelée depuis le thread de la
/// notification de changement de route, tout le reste depuis la file principale.
/// La session audio est gérée à part (AudioSessionController) par les appelants.
final class SoundPlayer: @unchecked Sendable {
  enum PlayError: Error, CustomStringConvertible {
    case missingFile(String)
    case noHeadphones

    var description: String {
      switch self {
      case .missingFile(let soundId):
        return "Son « \(soundId) » absent du bundle de l'app (config plugin non appliqué ?)"
      case .noHeadphones:
        return "Aucun écouteur : son « écouteurs » non joué"
      }
    }
  }

  private let lock = NSLock()
  private var player: AVAudioPlayer?
  private var playingSpec: SoundSpec?
  private var silentLoops: [String: AVAudioPlayer] = [:]

  /// Son actuellement joué, s'il y en a un.
  var currentSpec: SoundSpec? {
    lock.lock()
    defer { lock.unlock() }
    return playingSpec
  }

  /// Joue `spec` en boucle, en remplaçant le son en cours.
  /// Route 'headphones' : vérifie la présence d'écouteurs sous le même verrou que la coupure
  /// d'urgence, pour qu'aucune course ne laisse passer un son dans le haut-parleur.
  func play(_ spec: SoundSpec) throws {
    guard let url = BundledSounds.url(for: spec.soundId) else {
      stop()
      throw PlayError.missingFile(spec.soundId)
    }
    let newPlayer = try AVAudioPlayer(contentsOf: url)
    newPlayer.numberOfLoops = -1
    newPlayer.volume = Float(min(1, max(0, spec.volume)))
    newPlayer.prepareToPlay()

    lock.lock()
    defer { lock.unlock() }
    player?.stop()
    player = nil
    playingSpec = nil
    if spec.route == .headphones && !AudioRouteObserver.current().headphones {
      throw PlayError.noHeadphones
    }
    newPlayer.play()
    player = newPlayer
    playingSpec = spec
  }

  /// Ajuste le volume du lecteur (escalade sans changer de fichier).
  func setVolume(_ volume: Double) {
    lock.lock()
    defer { lock.unlock() }
    player?.volume = Float(min(1, max(0, volume)))
    playingSpec?.volume = volume
  }

  func stop() {
    lock.lock()
    defer { lock.unlock() }
    player?.stop()
    player = nil
    playingSpec = nil
  }

  /// Coupe sur-le-champ un son réservé aux écouteurs. Renvoie vrai si un son a été coupé.
  @discardableResult
  func stopHeadphonesSoundImmediately() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard let player, playingSpec?.route == .headphones else {
      return false
    }
    player.volume = 0
    player.stop()
    self.player = nil
    playingSpec = nil
    return true
  }

  /// Relance la lecture après une interruption (le lecteur a été mis en pause par iOS).
  func resumeIfNeeded() {
    lock.lock()
    defer { lock.unlock() }
    if let player, !player.isPlaying {
      if playingSpec?.route == .headphones && !AudioRouteObserver.current().headphones {
        player.stop()
        self.player = nil
        playingSpec = nil
      } else {
        player.play()
      }
    }
    for loop in silentLoops.values where !loop.isPlaying {
      loop.play()
    }
  }

  // MARK: - Boucles de silence (maintien en vie)

  /// Joue `silence.wav` en boucle pour `owner`. La session audio doit être active.
  func startSilentLoop(owner: String) {
    lock.lock()
    defer { lock.unlock() }
    guard silentLoops[owner] == nil else {
      return
    }
    guard let url = BundledSounds.url(for: "silence") else {
      Log.audio.error("silence.wav absent du bundle : pas de maintien en vie audio")
      return
    }
    do {
      let loop = try AVAudioPlayer(contentsOf: url)
      loop.numberOfLoops = -1
      // Le fichier est du silence numérique ; un volume non nul évite toute optimisation
      // éventuelle d'un lecteur muet.
      loop.volume = 0.1
      loop.prepareToPlay()
      loop.play()
      silentLoops[owner] = loop
    } catch {
      Log.audio.error("Boucle de silence : \(error.localizedDescription, privacy: .public)")
    }
  }

  func stopSilentLoop(owner: String) {
    lock.lock()
    defer { lock.unlock() }
    silentLoops.removeValue(forKey: owner)?.stop()
  }
}
