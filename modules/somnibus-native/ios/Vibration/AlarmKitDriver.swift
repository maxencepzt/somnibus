import AlarmKit
import Foundation

/// Alarme AlarmKit quasi immédiate (dans 3 s) avec le son `silence.wav` : on profite de la
/// présentation d'une vraie alarme système (plein écran écran verrouillé, Dynamic Island,
/// passe outre le mode silencieux et les Concentrations) et de sa vibration, sans son.
///
/// Le motif n'est pas contrôlable : c'est la vibration d'alarme du système. Un seul
/// déclenchement par alarme ; les changements de motif ultérieurs sont ignorés tant qu'elle
/// sonne. Si l'utilisateur l'arrête depuis l'interface système, SomnibusCore arrête toute
/// l'alarme (événement `stopped`).
///
/// À vérifier : qu'AlarmKit vibre bien avec un son silencieux, et ce qu'il fait des écouteurs.
@MainActor
final class AlarmKitDriver: VibrationDriver {
  let kind = VibrationDriverKind.alarmKit
  static let role = "vibration"
  /// Délai avant l'alerte : une date trop proche pourrait être déjà passée quand le démon
  /// AlarmKit la reçoit.
  static let leadSeconds: TimeInterval = 3

  private let center: AlarmKitCenter
  private(set) var alarmId: UUID?

  init(center: AlarmKitCenter) {
    self.center = center
  }

  func owns(_ id: UUID) -> Bool {
    alarmId == id
  }

  func start(_ spec: VibrationSpec, context: VibrationContext) {
    guard alarmId == nil else {
      // Déjà programmée ou en train de sonner : on la laisse.
      return
    }
    guard center.authorizationState == .authorized else {
      Log.vibration.error("AlarmKit non autorisé : pilote alarmKit inactif")
      return
    }
    let id = UUID()
    alarmId = id
    let silence = BundledSounds.exists("silence") ? BundledSounds.fileName(for: "silence") : nil
    Task { [weak self] in
      guard let self else { return }
      do {
        try await self.center.schedule(
          id: id,
          at: Date().addingTimeInterval(Self.leadSeconds),
          title: context.title,
          soundFileName: silence,
          role: Self.role
        )
        // stop() a pu être appelé pendant la programmation.
        if self.alarmId != id {
          self.center.stopAndCancel(id)
        }
      } catch {
        Log.vibration.error("AlarmKit : \(error.localizedDescription, privacy: .public)")
        if self.alarmId == id {
          self.alarmId = nil
        }
      }
    }
  }

  func stop() {
    guard let id = alarmId else {
      return
    }
    alarmId = nil
    center.stopAndCancel(id)
  }

  /// L'alarme a disparu côté système (arrêtée par l'utilisateur) : on oublie l'identifiant.
  func forget(_ id: UUID) {
    if alarmId == id {
      alarmId = nil
    }
  }
}
