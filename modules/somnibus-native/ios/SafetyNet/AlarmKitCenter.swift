import ActivityKit
import AlarmKit
import AppIntents
import Foundation
import SwiftUI

/// Métadonnées attachées aux alarmes AlarmKit de Somnibus.
struct SomnibusAlarmMetadata: AlarmMetadata {
  /// "safetyNet" (filet n° 3) ou "vibration" (pilote AlarmKitDriver).
  var role: String
}

/// Point d'accès unique à AlarmKit : autorisation, programmation, annulation, et observation
/// de `alarmUpdates` (déclenchement, arrêt par l'utilisateur depuis l'interface système).
///
/// AlarmKit n'exige pas d'extension de widget pour une alarme sans compte à rebours
/// (« AlarmKit expects a widget extension if an app supports a countdown presentation ») :
/// on ne programme que des alarmes à date fixe, alerte seule.
@MainActor
final class AlarmKitCenter {
  private var known: [UUID: Alarm.State] = [:]
  private var updatesTask: Task<Void, Never>?

  /// Une alarme de l'app vient de passer en état « alerting ».
  var onAlerting: ((UUID) -> Void)?
  /// Une alarme a disparu de la liste (arrêtée par l'utilisateur, annulée, ou terminée).
  /// `wasAlerting` : elle sonnait juste avant, donc l'utilisateur l'a très probablement arrêtée.
  var onRemoved: ((UUID, Bool) -> Void)?

  var authorizationState: AlarmManager.AuthorizationState {
    AlarmManager.shared.authorizationState
  }

  func start() {
    guard updatesTask == nil else {
      return
    }
    if let alarms = try? AlarmManager.shared.alarms {
      known = Dictionary(alarms.map { ($0.id, $0.state) }, uniquingKeysWith: { _, last in last })
      // Lancement (ou relance) pendant qu'une de nos alarmes sonne déjà : on le signale.
      for alarm in alarms where alarm.state == .alerting {
        onAlerting?(alarm.id)
      }
    }
    updatesTask = Task { [weak self] in
      for await alarms in AlarmManager.shared.alarmUpdates {
        self?.apply(alarms)
      }
    }
  }

  /// Identifiants des alarmes encore connues d'AlarmKit.
  func currentAlarmIds() -> Set<UUID> {
    guard let alarms = try? AlarmManager.shared.alarms else {
      return Set(known.keys)
    }
    return Set(alarms.map(\.id))
  }

  func state(of id: UUID) -> Alarm.State? {
    known[id]
  }

  /// Demande l'autorisation si elle n'a jamais été demandée (app au premier plan uniquement).
  func requestAuthorization() async -> AlarmManager.AuthorizationState {
    do {
      return try await AlarmManager.shared.requestAuthorization()
    } catch {
      Log.alarmKit.error("Demande d'autorisation AlarmKit : \(error.localizedDescription, privacy: .public)")
      return AlarmManager.shared.authorizationState
    }
  }

  /// Programme une alarme à date fixe.
  /// - Parameter soundFileName: fichier du bundle principal (avec extension), ou nil pour le
  ///   son par défaut. Le volume est celui « Alarmes et minuteurs » d'iOS 27, hors de portée
  ///   de l'app.
  func schedule(id: UUID, at date: Date, title: String, soundFileName: String?, role: String) async throws {
    // Forme d'origine (iOS 26.0) de l'alerte : présente dans tous les SDK depuis iOS 26.
    // `Alert(title:)` (bouton d'arrêt système) n'existe qu'à partir du SDK 26.1 ; l'ancienne
    // forme est seulement dépréciée, sans avertissement tant que la cible reste 26.0.
    let alert = AlarmPresentation.Alert(
      title: LocalizedStringResource(stringLiteral: title),
      stopButton: AlarmButton(text: "Arrêter", textColor: .white, systemImageName: "stop.circle"),
      secondaryButton: nil,
      secondaryButtonBehavior: nil
    )
    let attributes = AlarmAttributes<SomnibusAlarmMetadata>(
      presentation: AlarmPresentation(alert: alert, countdown: nil, paused: nil),
      metadata: SomnibusAlarmMetadata(role: role),
      tintColor: Color.indigo
    )
    let sound: AlertConfiguration.AlertSound = soundFileName.map { AlertConfiguration.AlertSound.named($0) } ?? .default
    // Référence par nom complet : le SDK iOS 27 ajoute une surcharge avec `appEntityIdentifier`
    // (valeur par défaut) ; nommer les étiquettes lève toute ambiguïté, quel que soit le SDK.
    let makeConfiguration = AlarmManager.AlarmConfiguration<SomnibusAlarmMetadata>
      .alarm(schedule:attributes:stopIntent:secondaryIntent:sound:)
    let configuration = makeConfiguration(Alarm.Schedule.fixed(date), attributes, nil, nil, sound)
    _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
    Log.alarmKit.info("Alarme \(role, privacy: .public) programmée pour \(date.description, privacy: .public)")
  }

  /// Arrête (si elle sonne) puis annule une alarme. Idempotent.
  func stopAndCancel(_ id: UUID) {
    try? AlarmManager.shared.stop(id: id)
    try? AlarmManager.shared.cancel(id: id)
  }

  // MARK: - Privé

  private func apply(_ alarms: [Alarm]) {
    var next: [UUID: Alarm.State] = [:]
    for alarm in alarms {
      next[alarm.id] = alarm.state
      if alarm.state == .alerting && known[alarm.id] != .alerting {
        Log.alarmKit.info("Alarme en cours : \(alarm.id.uuidString, privacy: .public)")
        onAlerting?(alarm.id)
      }
    }
    let removed = known.filter { next[$0.key] == nil }
    known = next
    for (id, previousState) in removed {
      onRemoved?(id, previousState == .alerting)
    }
  }
}
