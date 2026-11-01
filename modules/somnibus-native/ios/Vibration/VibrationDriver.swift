import Foundation

/// Texte associé à l'alarme, pour les pilotes qui affichent quelque chose (notification,
/// AlarmKit).
struct VibrationContext: Sendable, Equatable {
  var title: String
  var body: String

  static let preview = VibrationContext(title: "Somnibus", body: "Aperçu")
}

/// Une manière de faire vibrer l'iPhone. Aucune ne marche dans tous les états de l'app :
/// voir docs/ios-vibration.md.
///
/// `start` remplace le motif en cours ; `stop` est idempotent. Les erreurs sont journalisées
/// et non remontées : la vibration est best-effort, l'alarme continue avec les autres pilotes.
@MainActor
protocol VibrationDriver: AnyObject {
  var kind: VibrationDriverKind { get }
  func start(_ spec: VibrationSpec, context: VibrationContext)
  func stop()
}
