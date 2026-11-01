import ExpoModulesCore
import UIKit

/// Démarre le cœur natif dès `didFinishLaunching`, sans attendre JS.
///
/// Quand iOS relance l'app en arrière-plan (entrée dans la zone surveillée par CLMonitor,
/// changement significatif de position), le moniteur doit être recréé immédiatement pour que
/// l'événement soit livré. Enregistré via `apple.appDelegateSubscribers` dans
/// expo-module.config.json.
public class SomnibusAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let relaunchedForLocation = launchOptions?[.location] != nil
    MainActor.assumeIsolated {
      if relaunchedForLocation {
        Log.core.info("Relance par iOS pour un événement de localisation")
      }
      SomnibusCore.shared.bootstrap()
    }
    return true
  }
}
