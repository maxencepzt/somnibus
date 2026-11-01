import Foundation
import UserNotifications

/// Notification locale publiée à chaque alarme déclenchée par le natif (géorepérage, filet) :
/// « Descends à … » / « Dans N arrêt(s) », visible écran verrouillé, avec une action
/// « Je suis réveillé » qui arrête l'alarme sans ouvrir l'app. Retirée dès que l'alarme s'arrête.
///
/// Sans son (l'alarme a déjà le sien, et rien ne doit sortir du haut-parleur en mode
/// écouteurs). `.timeSensitive` n'a d'effet qu'avec l'entitlement correspondant.
@MainActor
final class AlarmNotifier {
  nonisolated static let categoryId = "somnibus.alarm.native"
  nonisolated static let awakeActionId = "somnibus.alarm.awake"
  nonisolated static let notificationId = "somnibus.alarm.native"

  /// Déclare la catégorie et son action, en conservant celles d'éventuelles autres
  /// bibliothèques.
  func registerCategory() {
    Task {
      let center = UNUserNotificationCenter.current()
      let action = UNNotificationAction(identifier: Self.awakeActionId, title: "Je suis réveillé", options: [])
      let category = UNNotificationCategory(
        identifier: Self.categoryId,
        actions: [action],
        intentIdentifiers: [],
        options: []
      )
      var categories = await center.notificationCategories()
      categories = categories.filter { $0.identifier != Self.categoryId }
      categories.insert(category)
      center.setNotificationCategories(categories)
    }
  }

  func post(title: String, body: String) {
    let content = UNMutableNotificationContent()
    content.title = title.isEmpty ? "Somnibus" : title
    content.body = body
    content.categoryIdentifier = Self.categoryId
    content.threadIdentifier = "somnibus.alarm"
    content.interruptionLevel = .timeSensitive
    content.relevanceScore = 1
    content.sound = nil
    let request = UNNotificationRequest(identifier: Self.notificationId, content: content, trigger: nil)
    UNUserNotificationCenter.current().add(request) { @Sendable error in
      if let error {
        Log.alarm.error("Notification d'alarme non publiée : \(error.localizedDescription, privacy: .public)")
      }
    }
  }

  func remove() {
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [Self.notificationId])
    center.removeDeliveredNotifications(withIdentifiers: [Self.notificationId])
  }
}

/// Délégué des notifications de l'app (installé seulement si aucun autre n'existe) :
/// - affiche nos notifications même app au premier plan ;
/// - action « Je suis réveillé » → arrêt de l'alarme.
///
/// Formes à gestionnaire de complétion (les plus anciennes, sans ambiguïté d'isolation).
final class NotificationPresenter: NSObject, UNUserNotificationCenterDelegate {
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    let identifier = notification.request.identifier
    if identifier.hasPrefix(NotificationDriver.identifierPrefix) || identifier == AlarmNotifier.notificationId {
      completionHandler([.banner, .list, .sound])
    } else {
      completionHandler([])
    }
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    guard response.actionIdentifier == AlarmNotifier.awakeActionId else {
      completionHandler()
      return
    }
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        SomnibusCore.shared.stopAlarm()
      }
      completionHandler()
    }
  }
}
