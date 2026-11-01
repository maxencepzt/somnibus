import AVFoundation
import Foundation

/// Lecture en boucle des sons embarqués, plus des boucles de silence qui maintiennent l'app
/// active en arrière-plan (mode `audio`).
///
/// Deux moteurs selon la route :
/// - 'headphones' : `AVQueuePlayer` + `AVPlayerLooper`. iOS met lui-même en pause un `AVPlayer`
///   quand la sortie en cours disparaît (débranchement, AirPods rangés) ; cette pause est faite
///   par le système au moment du changement de route, avant que notre code ne soit prévenu.
///   C'est le premier rempart contre une fuite dans le haut-parleur.
/// - 'any' : `AVAudioPlayer`, qui continue sur la nouvelle sortie (voulu : sortie système).
///
/// Second rempart : `stopHeadphonesSoundImmediately()`, appelée par AudioRouteObserver sur le
/// thread de la notification de changement de route, coupe le volume et arrête le lecteur.
///
/// Thread-safe (verrou). La session audio est gérée à part (AudioSessionController).
final class SoundPlayer: @unchecked Sendable {
  enum PlayError: Error, CustomStringConvertible {
    case missingFile(String)
    case noHeadphones
    case playbackRefused(String)

    var description: String {
      switch self {
      case .missingFile(let soundId):
        return "Son « \(soundId) » absent du bundle de l'app (config plugin non appliqué ?)"
      case .noHeadphones:
        return "Aucun écouteur : son « écouteurs » non joué"
      case .playbackRefused(let soundId):
        return "iOS a refusé de jouer « \(soundId) » (session audio indisponible ?)"
      }
    }
  }

  /// Un son en boucle, quel que soit le moteur.
  private final class LoopingSound {
    private let audioPlayer: AVAudioPlayer?
    private let queuePlayer: AVQueuePlayer?
    private let looper: AVPlayerLooper?

    init(url: URL, route: SoundRoute, volume: Float) throws {
      switch route {
      case .headphones:
        let player = AVQueuePlayer()
        player.volume = volume
        player.automaticallyWaitsToMinimizeStalling = false
        looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
        queuePlayer = player
        audioPlayer = nil
      case .anyOutput:
        let player = try AVAudioPlayer(contentsOf: url)
        player.numberOfLoops = -1
        player.volume = volume
        player.prepareToPlay()
        audioPlayer = player
        queuePlayer = nil
        looper = nil
      }
    }

    /// Démarre la lecture ; faux si iOS la refuse.
    func play() -> Bool {
      if let audioPlayer {
        return audioPlayer.play()
      }
      queuePlayer?.play()
      return queuePlayer?.error == nil
    }

    var isPlaying: Bool {
      if let audioPlayer {
        return audioPlayer.isPlaying
      }
      guard let queuePlayer else { return false }
      return queuePlayer.timeControlStatus == .playing || queuePlayer.rate > 0
    }

    func setVolume(_ volume: Float) {
      audioPlayer?.volume = volume
      queuePlayer?.volume = volume
    }

    func stop() {
      audioPlayer?.volume = 0
      audioPlayer?.stop()
      queuePlayer?.volume = 0
      queuePlayer?.pause()
      looper?.disableLooping()
      queuePlayer?.removeAllItems()
    }
  }

  private let lock = NSLock()
  private var sound: LoopingSound?
  private var playingSpec: SoundSpec?
  private var silentLoops: [String: AVAudioPlayer] = [:]

  /// Son demandé en ce moment (même si iOS l'a mis en pause).
  var currentSpec: SoundSpec? {
    lock.lock()
    defer { lock.unlock() }
    return playingSpec
  }

  /// Le son sort-il réellement ? (faux si iOS l'a mis en pause ou refusé).
  var isActuallyPlaying: Bool {
    lock.lock()
    defer { lock.unlock() }
    return sound?.isPlaying ?? false
  }

  /// Joue `spec` en boucle, en remplaçant le son en cours. Lève une erreur si le son n'a pas
  /// pu démarrer : l'appelant applique alors la vibration de repli.
  /// Route 'headphones' : la présence d'écouteurs est vérifiée sous le même verrou que la
  /// coupure d'urgence.
  func play(_ spec: SoundSpec) throws {
    guard let url = BundledSounds.url(for: spec.soundId) else {
      stop()
      throw PlayError.missingFile(spec.soundId)
    }
    let volume = Float(min(1, max(0, spec.volume)))
    let newSound = try LoopingSound(url: url, route: spec.route, volume: volume)

    lock.lock()
    defer { lock.unlock() }
    sound?.stop()
    sound = nil
    playingSpec = nil
    if spec.route == .headphones && !AudioRouteObserver.current().headphones {
      throw PlayError.noHeadphones
    }
    guard newSound.play() else {
      newSound.stop()
      throw PlayError.playbackRefused(spec.soundId)
    }
    sound = newSound
    playingSpec = spec
  }

  /// Ajuste le volume du lecteur (escalade sans changer de fichier).
  func setVolume(_ volume: Double) {
    lock.lock()
    defer { lock.unlock() }
    sound?.setVolume(Float(min(1, max(0, volume))))
    playingSpec?.volume = volume
  }

  func stop() {
    lock.lock()
    defer { lock.unlock() }
    sound?.stop()
    sound = nil
    playingSpec = nil
  }

  /// Coupe sur-le-champ un son réservé aux écouteurs. Renvoie vrai si un son a été coupé.
  @discardableResult
  func stopHeadphonesSoundImmediately() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard let sound, playingSpec?.route == .headphones else {
      return false
    }
    sound.stop()
    self.sound = nil
    playingSpec = nil
    return true
  }

  /// Relance la lecture après une interruption (iOS a mis les lecteurs en pause).
  func resumeIfNeeded() {
    lock.lock()
    defer { lock.unlock() }
    if let sound, !sound.isPlaying {
      if playingSpec?.route == .headphones && !AudioRouteObserver.current().headphones {
        sound.stop()
        self.sound = nil
        playingSpec = nil
      } else {
        _ = sound.play()
      }
    }
    for loop in silentLoops.values where !loop.isPlaying {
      loop.play()
    }
  }

  /// Après `mediaServicesWereResetNotification`, tous les lecteurs sont inutilisables : on
  /// recrée les boucles de silence et le son en cours (la session doit déjà être réactivée).
  func rebuildAfterMediaServicesReset() {
    lock.lock()
    let owners = Array(silentLoops.keys)
    silentLoops.removeAll()
    let spec = playingSpec
    sound = nil
    playingSpec = nil
    lock.unlock()

    owners.forEach { startSilentLoop(owner: $0) }
    if let spec {
      do {
        try play(spec)
      } catch {
        Log.audio.error("Son non recréé après réinitialisation : \(String(describing: error), privacy: .public)")
      }
    }
  }

  // MARK: - Boucles de silence (maintien en vie)

  /// Joue `silence.wav` en boucle pour `owner`. La session audio doit être active.
  func startSilentLoop(owner: String) {
    lock.lock()
    defer { lock.unlock() }
    if let existing = silentLoops[owner] {
      if !existing.isPlaying {
        existing.play()
      }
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
      if !loop.play() {
        Log.audio.error("Boucle de silence refusée par iOS (\(owner, privacy: .public))")
      }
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
