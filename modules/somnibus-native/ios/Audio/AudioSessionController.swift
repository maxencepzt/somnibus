import AVFoundation
import Foundation

/// Gestion partagée de l'`AVAudioSession` de l'app, avec comptage des utilisateurs.
///
/// Deux usages :
/// - `.keepAlive` (trajet, banc d'essai) : `.playback` + `.mixWithOthers`. Activée au premier
///   plan au démarrage du trajet et gardée active par une boucle de silence : une app en
///   arrière-plan ne peut pas activer une session qui interrompt les autres
///   (`cannotInterruptOthers`), mais elle peut reconfigurer une session déjà active.
/// - `.alarm` (alarme, aperçu) : d'abord `.playback` non mixable (la musique de l'utilisateur
///   s'arrête, rien ne masque l'alarme). Si iOS refuse (une autre app joue, app en
///   arrière-plan), repli sur `.mixWithOthers + .duckOthers` : la musique baisse et l'alarme
///   joue par-dessus. Le mode obtenu est renvoyé et journalisé, jamais ignoré.
///
/// Thread-safe (verrou) : appelée depuis la file principale et depuis les gestionnaires de
/// notifications audio (thread quelconque).
final class AudioSessionController: @unchecked Sendable {
  enum Usage {
    case keepAlive
    case alarm
  }

  enum Mode: String {
    case inactive
    case mixable
    case exclusive
    case ducking
  }

  static let shared = AudioSessionController()

  private let lock = NSLock()
  private var owners: [String: Usage] = [:]
  private var mode = Mode.inactive

  var currentMode: Mode {
    lock.lock()
    defer { lock.unlock() }
    return mode
  }

  /// Ajoute (ou met à jour) un utilisateur et réapplique la configuration.
  /// Renvoie le mode obtenu ; lève une erreur si aucune configuration n'a pu être activée.
  @discardableResult
  func acquire(_ owner: String, usage: Usage) throws -> Mode {
    lock.lock()
    defer { lock.unlock() }
    let previous = owners[owner]
    owners[owner] = usage
    if previous == usage && mode != .inactive {
      return mode
    }
    do {
      try applyLocked()
    } catch {
      owners[owner] = previous
      if owners.isEmpty {
        mode = .inactive
      }
      throw error
    }
    Log.audio.info("Session audio : \(self.mode.rawValue, privacy: .public)")
    return mode
  }

  func release(_ owner: String) {
    lock.lock()
    defer { lock.unlock() }
    guard owners.removeValue(forKey: owner) != nil else {
      return
    }
    if owners.isEmpty {
      do {
        try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      } catch {
        Log.audio.error("Désactivation de la session audio : \(error.localizedDescription, privacy: .public)")
      }
      mode = .inactive
    } else {
      // Jamais de désactivation ici : en arrière-plan, on ne pourrait plus la réactiver.
      // Limite : après un repli en atténuation, la musique peut rester baissée jusqu'à la fin
      // du trajet (iOS ne rétablit le volume des autres apps qu'à la désactivation).
      try? applyLocked()
    }
  }

  /// Réactive la session après une interruption ou une réinitialisation des services média
  /// (la catégorie est alors perdue et doit être réappliquée).
  func reactivate() {
    lock.lock()
    defer { lock.unlock() }
    guard !owners.isEmpty else {
      return
    }
    do {
      try applyLocked()
    } catch {
      Log.audio.error("Réactivation de la session audio : \(error.localizedDescription, privacy: .public)")
    }
  }

  /// Volume média système, 0..1. Il n'est fiable que session active : si personne ne l'utilise,
  /// on l'active brièvement en catégorie `.ambient` (mixable, n'interrompt rien).
  func outputVolume() -> Double {
    lock.lock()
    defer { lock.unlock() }
    let session = AVAudioSession.sharedInstance()
    if mode != .inactive {
      return Double(session.outputVolume)
    }
    do {
      try session.setCategory(.ambient, mode: .default, options: [])
      try session.setActive(true)
      let volume = Double(session.outputVolume)
      try session.setActive(false, options: .notifyOthersOnDeactivation)
      return volume
    } catch {
      Log.audio.error("Lecture du volume : \(error.localizedDescription, privacy: .public)")
      return Double(session.outputVolume)
    }
  }

  private func applyLocked() throws {
    let session = AVAudioSession.sharedInstance()
    guard owners.values.contains(.alarm) else {
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      try session.setActive(true)
      mode = .mixable
      return
    }
    do {
      try session.setCategory(.playback, mode: .default, options: [])
      try session.setActive(true)
      mode = .exclusive
    } catch {
      Log.audio.error(
        "Session exclusive refusée (\(error.localizedDescription, privacy: .public)) : repli en atténuation"
      )
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers, .duckOthers])
      try session.setActive(true)
      mode = .ducking
    }
  }
}
