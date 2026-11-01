import AVFoundation
import Foundation

/// Gestion partagée de l'`AVAudioSession` de l'app, avec comptage des utilisateurs.
///
/// - Catégorie `.playback` : le son sort même commutateur silencieux activé et continue
///   écran verrouillé (avec `UIBackgroundModes: audio`).
/// - Non mixable pendant une alarme (la musique de l'utilisateur est interrompue : c'est un
///   signal de réveil de plus et rien ne masque l'alarme), mixable pour le simple maintien en
///   vie du banc d'essai.
/// - Libérée avec `.notifyOthersOnDeactivation` pour que la musique reprenne.
///
/// Thread-safe (verrou) : appelée depuis la file principale et depuis le gestionnaire de
/// changement de route (thread quelconque).
final class AudioSessionController: @unchecked Sendable {
  static let shared = AudioSessionController()

  private let lock = NSLock()
  /// Propriétaire → accepte le mixage avec les autres apps.
  private var owners: [String: Bool] = [:]

  var isActive: Bool {
    lock.lock()
    defer { lock.unlock() }
    return !owners.isEmpty
  }

  func acquire(_ owner: String, mixable: Bool) throws {
    lock.lock()
    defer { lock.unlock() }
    owners[owner] = mixable
    try applyLocked()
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
    } else {
      try? applyLocked()
    }
  }

  /// Réactive la session après une interruption (appel téléphonique, Siri…).
  func reactivate() {
    lock.lock()
    defer { lock.unlock() }
    guard !owners.isEmpty else {
      return
    }
    try? applyLocked()
  }

  /// Volume média système, 0..1. Il n'est fiable que session active : si personne ne l'utilise,
  /// on l'active brièvement en catégorie `.ambient` (mixable, n'interrompt rien).
  func outputVolume() -> Double {
    lock.lock()
    defer { lock.unlock() }
    let session = AVAudioSession.sharedInstance()
    if !owners.isEmpty {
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
    let mixable = owners.values.allSatisfy { $0 }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .default, options: mixable ? [.mixWithOthers] : [])
    try session.setActive(true)
  }
}
