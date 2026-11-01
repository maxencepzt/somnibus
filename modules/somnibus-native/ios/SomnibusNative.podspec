Pod::Spec.new do |s|
  s.name           = 'SomnibusNative'
  s.version        = '1.0.0'
  s.summary        = 'Somnibus native layer: trip tracking, geofencing, alarm playback, vibration, AlarmKit safety net.'
  s.description    = 'Local Expo module for Somnibus (iOS part). Architecture: docs/ios-native.md.'
  s.author         = 'Somnibus'
  s.homepage       = 'https://github.com/maxencepzt/somnibus'
  # AlarmKit n'existe qu'à partir d'iOS 26 : pas de cible plus ancienne, pas de tvOS.
  s.platforms      = {
    :ios => '26.0'
  }
  s.source         = { git: '' }
  s.static_framework = true
  # Mode de langage Swift 5, comme les modules Expo officiels (expo-haptics, expo-file-system) :
  # la concurrence est gérée explicitement (@MainActor, verrous) sans les erreurs strictes de Swift 6.
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'UIKit', 'CoreLocation', 'AVFoundation', 'CoreHaptics', 'AudioToolbox',
                 'UserNotifications', 'AlarmKit', 'ActivityKit', 'SwiftUI'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"

  # Manifeste de confidentialité de la pod : UserDefaults (CA92.1, préférences et identifiants
  # du filet propres à l'app) et temps depuis le démarrage (35F9.1, minuteurs de vibration).
  s.resource_bundles = {
    'SomnibusNativePrivacy' => ['PrivacyInfo.xcprivacy']
  }
end
