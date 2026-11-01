import Foundation
import UserNotifications

/// Notifications locales rapprochées : chacune fait vibrer l'iPhone une fois (selon les
/// réglages Sons et vibrations de l'utilisateur), y compris écran verrouillé, sans que l'app
/// ait besoin de tourner au moment de la livraison.
///
/// - Son : `silence.wav`, pour ne jamais rien faire sortir du haut-parleur. Reste à vérifier
///   qu'iOS vibre bien pour une notification dont le son est silencieux.
/// - `interruptionLevel = .timeSensitive` : traverse les modes Concentration seulement si
///   l'app a l'entitlement « Time Sensitive Notifications » ; sans lui, iOS rétrograde
///   silencieusement en `.active`. L'entitlement n'est pas ajouté par défaut (compatibilité
///   avec un compte Apple gratuit non vérifiée) : voir docs/ios-vibration.md.
/// - iOS limite à 64 notifications en attente par app : on en programme par lots de 24 et on
///   complète tant que l'app tourne.
@MainActor
final class NotificationDriver: VibrationDriver {
  let kind = VibrationDriverKind.notification

  nonisolated static let identifierPrefix = "somnibus.vibration."
  static let batchSize = 24
  static let minimumInterval: TimeInterval = 2
  static let maximumInterval: TimeInterval = 5

  private var generation: UInt64 = 0
  private var scheduledUntil: Date?
  private var sequence = 0
  private var interval: TimeInterval = 3
  private var context = VibrationContext.preview
  private let timers = TimerBag()
  private var identifiers: [String] = []

  /// Intervalle entre deux notifications : la durée du motif, bornée à 2..5 s.
  static func interval(for spec: VibrationSpec) -> TimeInterval {
    min(maximumInterval, max(minimumInterval, spec.cycleSeconds))
  }

  func start(_ spec: VibrationSpec, context: VibrationContext) {
    stop()
    guard !spec.isSilent else {
      return
    }
    self.context = context
    interval = Self.interval(for: spec)
    let generation = self.generation
    Task { [weak self] in
      let settings = await UNUserNotificationCenter.current().notificationSettings()
      guard let self, generation == self.generation else { return }
      guard settings.authorizationStatus == .authorized
        || settings.authorizationStatus == .provisional
        || settings.authorizationStatus == .ephemeral
      else {
        Log.vibration.error("Notifications non autorisées : pilote notification inactif")
        return
      }
      self.scheduledUntil = Date()
      self.topUp(generation: generation)
    }
  }

  func stop() {
    generation &+= 1
    timers.cancelAll()
    scheduledUntil = nil
    if !identifiers.isEmpty {
      let center = UNUserNotificationCenter.current()
      center.removePendingNotificationRequests(withIdentifiers: identifiers)
      center.removeDeliveredNotifications(withIdentifiers: identifiers)
      identifiers.removeAll()
    }
  }

  // MARK: - Privé

  /// Programme assez de notifications pour couvrir les `batchSize` prochains intervalles,
  /// puis se reprogramme à mi-parcours.
  private func topUp(generation: UInt64) {
    guard generation == self.generation, var cursor = scheduledUntil else {
      return
    }
    let center = UNUserNotificationCenter.current()
    let now = Date()
    if cursor < now {
      cursor = now
    }
    let horizon = now.addingTimeInterval(interval * Double(Self.batchSize))
    while cursor < horizon {
      cursor = cursor.addingTimeInterval(interval)
      sequence += 1
      let identifier = "\(Self.identifierPrefix)\(sequence)"
      let request = UNNotificationRequest(
        identifier: identifier,
        content: makeContent(),
        trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(0.5, cursor.timeIntervalSinceNow), repeats: false)
      )
      identifiers.append(identifier)
      center.add(request) { @Sendable error in
        if let error {
          Log.vibration.error("Notification non programmée : \(error.localizedDescription, privacy: .public)")
        }
      }
    }
    scheduledUntil = cursor
    // Ménage des identifiants déjà livrés (on garde une marge pour le retrait à l'arrêt).
    if identifiers.count > Self.batchSize * 3 {
      identifiers.removeFirst(identifiers.count - Self.batchSize * 3)
    }
    timers.schedule(after: interval * Double(Self.batchSize) / 2) { [weak self] in
      self?.topUp(generation: generation)
    }
  }

  private func makeContent() -> UNNotificationContent {
    let content = UNMutableNotificationContent()
    content.title = context.title
    content.body = context.body
    content.threadIdentifier = "somnibus.alarm"
    content.interruptionLevel = .timeSensitive
    content.relevanceScore = 1
    if BundledSounds.exists("silence") {
      content.sound = UNNotificationSound(named: UNNotificationSoundName(BundledSounds.fileName(for: "silence")))
    } else {
      content.sound = .default
    }
    return content
  }
}
