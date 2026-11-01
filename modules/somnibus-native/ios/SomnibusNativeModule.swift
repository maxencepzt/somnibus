import ExpoModulesCore

/// Module Expo `SomnibusNative` : façade fine vers SomnibusCore.
///
/// Correspond exactement à modules/somnibus-native/src/SomnibusNativeModule.ts (noms, types,
/// unités). Les Records sont convertis en modèles Sendable dès l'entrée, puis le travail est
/// fait sur le MainActor par SomnibusCore. Les erreurs métier (SomnibusError) deviennent des
/// rejets de promesse avec un code stable (ERR_…).
public class SomnibusNativeModule: Module {
  private lazy var eventSink = ModuleEventSink(module: self)

  public func definition() -> ModuleDefinition {
    Name("SomnibusNative")

    Events(EventName.all)

    OnCreate {
      let sink = self.eventSink
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          SomnibusCore.shared.attach(sink)
        }
      }
    }

    OnDestroy {
      let sink = self.eventSink
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          SomnibusCore.shared.detach(sink)
        }
      }
    }

    // MARK: Trajet

    AsyncFunction("startTrip") { (session: TripSessionRecord) async throws -> Void in
      let model = session.model
      try await bridgeErrors {
        try await SomnibusCore.shared.startTrip(model)
      }
    }

    AsyncFunction("stopTrip") { () async -> Void in
      await SomnibusCore.shared.stopTrip()
    }

    AsyncFunction("getActiveTrip") { () async -> ActiveTripRecord? in
      let trip = await SomnibusCore.shared.activeTrip()
      return trip.map(ActiveTripRecord.init)
    }

    // Live Activity : pas encore implémentée (viendra avec expo-widgets). No-op volontaire.
    AsyncFunction("updateTripStatus") { (_: TripStatusRecord) async -> Void in
    }

    AsyncFunction("endTripStatus") { () async -> Void in
    }

    // MARK: Alarme

    AsyncFunction("playAlarm") { (program: AlarmProgramRecord) async -> Void in
      let model = program.model
      await SomnibusCore.shared.playAlarm(model)
    }

    AsyncFunction("stopAlarm") { () async -> Void in
      await SomnibusCore.shared.stopAlarm()
    }

    AsyncFunction("preview") {
      (vibration: VibrationSpecRecord?, sound: SoundSpecRecord?, durationMs: Double) async -> Void in
      let vibrationModel = vibration?.model
      let soundModel = sound?.model
      await SomnibusCore.shared.engine.preview(vibration: vibrationModel, sound: soundModel, durationMs: durationMs)
    }

    AsyncFunction("stopPreview") { () async -> Void in
      await SomnibusCore.shared.engine.stopPreview()
    }

    // MARK: Filet de sécurité

    AsyncFunction("scheduleSafetyNet") { (atMs: Double, title: String, body: String) async throws -> Void in
      try await bridgeErrors {
        try await SomnibusCore.shared.safetyNet.schedule(atMs: atMs, title: title, body: body)
      }
    }

    AsyncFunction("cancelSafetyNet") { () async -> Void in
      await SomnibusCore.shared.safetyNet.cancel()
    }

    // MARK: Audio

    AsyncFunction("getAudioRoute") { () async -> AudioRouteRecord in
      AudioRouteRecord(AudioRouteObserver.current())
    }

    AsyncFunction("getMediaVolume") { () async -> Double in
      AudioSessionController.shared.outputVolume()
    }

    // MARK: Permissions et appareil

    AsyncFunction("getPermissionStatus") { (kind: PermissionKindArg) async -> String in
      let model = kind.model
      return await SomnibusCore.shared.permissions.status(model).rawValue
    }

    AsyncFunction("requestPermission") { (kind: PermissionKindArg) async -> String in
      let model = kind.model
      return await SomnibusCore.shared.requestPermission(model).rawValue
    }

    AsyncFunction("openPermissionSettings") { (kind: PermissionKindArg) async -> Void in
      let model = kind.model
      await SomnibusCore.shared.permissions.openSettings(model)
    }

    AsyncFunction("getDeviceInfo") { () async -> DeviceInfoRecord in
      let info = await DeviceInfoReader.read()
      return DeviceInfoRecord(info)
    }

    // MARK: Banc d'essai

    AsyncFunction("getAvailableVibrationDrivers") { () async -> [String] in
      let kinds = await SomnibusCore.shared.strategy.availableKinds()
      return kinds.map(\.rawValue)
    }

    AsyncFunction("setPreferredVibrationDrivers") { (drivers: [VibrationDriverArg]) async -> Void in
      let kinds = drivers.map(\.model)
      await SomnibusCore.shared.setPreferredVibrationDrivers(kinds)
    }

    AsyncFunction("runBenchTest") { (test: BenchTestRecord) async throws -> Void in
      let model = BenchTest(
        delayMs: test.delayMs,
        durationMs: test.durationMs,
        driver: test.driver.model,
        program: test.program.model
      )
      try await bridgeErrors {
        try await SomnibusCore.shared.runBenchTest(model)
      }
    }

    AsyncFunction("stopBenchTest") { () async -> Void in
      await SomnibusCore.shared.bench.stop()
    }
  }
}

/// Relais des événements du cœur vers JS. Référence faible : le module peut être détruit
/// (rechargement JS) alors que le cœur natif continue.
final class ModuleEventSink: SomnibusEventSink {
  private weak var module: SomnibusNativeModule?

  init(module: SomnibusNativeModule) {
    self.module = module
  }

  func emit(_ name: String, _ body: [String: Any]) {
    module?.sendEvent(name, body.mapValues { $0 as Any? })
  }
}

/// Convertit les erreurs métier en exceptions Expo (code transmis tel quel à JS).
private func bridgeErrors<T>(_ body: () async throws -> T) async throws -> T {
  do {
    return try await body()
  } catch let error as SomnibusError {
    throw Exception(name: error.code, description: error.message, code: error.code)
  }
}
