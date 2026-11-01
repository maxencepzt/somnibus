# Partie iOS du module `somnibus-native`

Ce document décrit le code Swift de `modules/somnibus-native/ios/`, son comportement dans chaque état de l'app, ce qui est établi et ce qui reste à vérifier, et la liste des essais à faire sur l'iPhone 14 (iOS 27). La vibration a son propre document : [ios-vibration.md](./ios-vibration.md).

Rien de ce code n'a été compilé : le conteneur de développement n'a ni Xcode ni compilateur Swift. La section « Risques de compilation » liste ce qui pourrait casser au premier build.

## Cible et contraintes

- iOS 26.0 minimum (AlarmKit est apparu avec iOS 26). Déploiement fixé par `expo-build-properties` dans `app.json` et par le podspec.
- Compte Apple gratuit : aucun entitlement payant. Le module n'utilise ni push, ni App Groups, ni Critical Alerts. Seul l'entitlement « Time Sensitive Notifications » est optionnel et désactivé par défaut (voir plus bas).
- Swift en mode de langage 5.9, comme les modules Expo officiels. La concurrence est gérée explicitement : tout l'état vit sur le `MainActor`, sauf le lecteur de sons et la session audio, protégés par un verrou parce que la coupure du son « écouteurs » se fait sur le thread de la notification système.
- Aucune API privée. Pas d'identifiants de sons système non documentés (1519, 1520…).

## Architecture

```
ios/
├── SomnibusNativeModule.swift      Module Expo : 21 fonctions, 5 événements, façade fine
├── Records.swift                   Records Expo = contrat TS, conversion vers les modèles
├── Core/
│   ├── Models.swift                Modèles Sendable/Codable (unités du contrat)
│   ├── Support.swift               Journaux, minuteurs, SomnibusError, sons du bundle
│   ├── SomnibusCore.swift          Orchestrateur (singleton MainActor) + présentation des notifications
│   └── SomnibusAppDelegateSubscriber.swift   Démarrage au lancement, avant JS
├── Trip/
│   ├── TripStore.swift             Trajet actif en JSON dans Application Support
│   ├── LocationService.swift       Localisation continue en arrière-plan
│   └── GeofenceMonitor.swift       CLMonitor sur l'arrêt de réveil
├── Alarm/
│   ├── AlarmEngine.swift           Lecture du programme, étapes, repli écouteurs, aperçus
│   └── SoundPlayer.swift           AVAudioPlayer en boucle, boucles de silence
├── Audio/
│   ├── AudioSessionController.swift  AVAudioSession partagée (comptage des utilisateurs)
│   └── AudioRouteObserver.swift    Route de sortie, coupure immédiate, interruptions
├── Vibration/
│   ├── VibrationDriver.swift       Protocole
│   ├── CoreHapticsDriver.swift
│   ├── SystemSoundDriver.swift
│   ├── NotificationDriver.swift
│   ├── AlarmKitDriver.swift
│   └── VibrationStrategy.swift     Choix des pilotes
├── SafetyNet/
│   ├── AlarmKitCenter.swift        Autorisation, programmation, observation d'AlarmKit
│   └── AlarmKitSafetyNet.swift     Filet n° 3
├── Permissions/Permissions.swift   Autorisations + lecture du modèle d'appareil
└── Bench/BenchRunner.swift         Banc d'essai
```

### Pourquoi un cœur indépendant du module

`SomnibusCore` est un singleton du processus. Il ne dépend pas de JS : le module Expo s'y branche à sa création (`OnCreate`) pour recevoir les événements, et s'en débranche à sa destruction (rechargement JS). Le cœur est démarré deux fois, de façon idempotente :

1. par `SomnibusAppDelegateSubscriber.application(_:didFinishLaunchingWithOptions:)`, déclaré dans `expo-module.config.json` (`apple.appDelegateSubscribers`). C'est le point le plus précoce possible, y compris quand iOS relance l'app en arrière-plan ;
2. par `OnCreate` du module, au cas où le premier n'aurait pas été appelé.

Au démarrage, il lance l'observation de la route audio et d'AlarmKit, oublie un filet de sécurité qui n'existe plus, puis, si `TripStore` contient un trajet, relance la localisation et recrée le `CLMonitor` du même nom.

### Flux d'un trajet

1. `startTrip(session)` : le trajet est écrit sur disque (`alarming: false`), la localisation démarre, la zone est enregistrée dans `CLMonitor`. Sans autorisation « Toujours », la zone est quand même enregistrée (utile tant que l'app tourne) et `onTrackingError({ code: 'geofenceUnavailable' })` prévient JS.
2. Chaque position valide part en `onLocation`. La source est estimée : précision ≤ 30 m → `gps`, au-delà → `network`, précision négative → point ignoré.
3. Le domaine JS décide de l'alarme et appelle `playAlarm(program)`.
4. Si la zone est franchie et qu'aucune alarme ne joue, le natif joue lui-même `session.program`, passe le trajet en `alarming: true` et émet `onNativeAlarm({ source: 'geofence' })`. Un trajet ne déclenche cette alarme native qu'une fois (`geofenceTriggered`).
5. `stopAlarm()` arrête le programme, l'alarme AlarmKit de vibration, le filet s'il sonne, et remet `alarming` à faux. `stopTrip()` arrête localisation et zone et efface le fichier ; il ne coupe pas une alarme en cours.

`getActiveTrip()` renvoie `{ sessionId, payload, alarming }` lu sur disque, ou `null`.

### Moteur d'alarme

`AlarmEngine` programme une étape par minuteur (`DispatchQueue.main.asyncAfter(wallDeadline:)`), sans JS. À chaque étape :

- son : route `any` → lecture en boucle ; route `headphones` → lecture seulement si une sortie écouteurs est active (filaire, USB, Bluetooth A2DP/LE/HFP, AirPods), sinon aucun son. Même fichier qu'à l'étape précédente → seul le volume change ;
- vibration : celle de l'étape, via les pilotes choisis par `VibrationStrategy`. Une étape sans vibration dont le son a été écarté (pas d'écouteurs, ou écouteurs perdus) reçoit `onHeadphonesLost`, pour que l'alarme ne devienne jamais muette ;
- événement `stepReached` (aussi pour l'étape 0, juste après `started`).

Pendant toute l'alarme, la session audio est en `.playback` non mixable (la musique de l'utilisateur s'interrompt, ce qui est un signal de réveil de plus) et une boucle de `silence.wav` tourne : avec `UIBackgroundModes: audio`, l'app reste active même si le programme ne contient que de la vibration.

Écouteurs perdus : `AVAudioPlayer`, contrairement à `AVPlayer`, continue dans le haut-parleur quand on débranche. Le gestionnaire de `AVAudioSession.routeChangeNotification` s'exécute donc sur le thread qui poste la notification et coupe le lecteur sous verrou avant tout autre traitement. Le critère est « la route précédente avait des écouteurs, la nouvelle n'en a plus », quelle que soit la raison (`oldDeviceUnavailable` en général, mais aussi un changement de sortie depuis le Centre de contrôle). Ensuite, sur la file principale : `onHeadphonesLost` remplace la vibration, l'événement `headphonesLost` part, et plus aucun son `headphones` ne sera joué jusqu'à l'arrêt.

`onAudioRouteChange` est émis à chaque changement effectif de `{ headphones, kind }` (les doublons dus aux changements de catégorie de notre propre session sont filtrés). `getMediaVolume()` lit `AVAudioSession.outputVolume` ; si aucune session n'est active, une session `.ambient` (mixable, n'interrompt rien) est activée le temps de la lecture, car la valeur n'est fiable que session active.

Aperçus (`preview`) : Core Haptics au premier plan, son selon la même règle de route, arrêt automatique après `durationMs`. Ils n'émettent aucun `onAlarmEvent` et sont ignorés pendant une alarme.

### Filet de sécurité AlarmKit

`scheduleSafetyNet(atMs, title, body)` :

1. demande l'autorisation AlarmKit si elle n'a jamais été demandée (fonctionne seulement app au premier plan) ; refus → rejet `ERR_ALARMKIT_DENIED` ;
2. annule le filet précédent ;
3. rejette `ERR_SAFETY_NET_IN_PAST` si l'heure est passée ;
4. programme une alarme `Alarm.Schedule.fixed(date)`, alerte seule (pas de compte à rebours, donc pas d'extension de widget nécessaire), titre = `title`, son `classicAlarm.wav` du bundle ou le son par défaut ; échec → `ERR_SAFETY_NET_SCHEDULE`.

AlarmKit n'affiche qu'un titre : `body` n'est pas présenté. L'identifiant est gardé dans `UserDefaults` pour que `cancelSafetyNet()` (idempotent) fonctionne après un redémarrage de l'app.

`AlarmKitCenter` écoute `AlarmManager.shared.alarmUpdates` tant que le processus vit. Quand le filet passe en `alerting`, le trajet passe en `alarming` et `onNativeAlarm({ source: 'safetyNet' })` part. Quand une de nos alarmes AlarmKit disparaît alors qu'elle sonnait, l'utilisateur l'a arrêtée depuis l'interface système : le programme s'arrête, `onAlarmEvent({ type: 'stopped' })` part et `alarming` repasse à faux.

Le volume d'une alarme AlarmKit est le volume « Alarmes et minuteurs » d'iOS 27. L'app ne peut ni le lire ni le régler : l'interface doit inviter l'utilisateur à le vérifier et à tester le filet.

### Permissions

| Contrat              | iOS                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `locationForeground` | `authorizedWhenInUse` ou `authorizedAlways` → granted                                                                                                                  |
| `locationAlways`     | `authorizedAlways` → granted ; `authorizedWhenInUse` → notDetermined tant que la demande « Toujours » n'a pas été faite, denied ensuite (iOS ne la montre qu'une fois) |
| `notifications`      | `UNAuthorizationStatus` (authorized, provisional, ephemeral → granted)                                                                                                 |
| `alarms`             | `AlarmManager.authorizationState`                                                                                                                                      |
| autres               | `notApplicable` ; `requestPermission` et `openPermissionSettings` ne font rien                                                                                         |

iOS ne rappelle pas le délégué quand une demande de localisation n'est pas affichée. `requestPermission` attend donc soit un changement de statut, soit l'apparition puis la disparition de l'alerte système (l'app devient inactive puis active), et rend la main au bout de 1,5 s si rien ne s'affiche. `openPermissionSettings('notifications')` ouvre directement les réglages de notifications de l'app ; les autres ouvrent la page Réglages de l'app.

`getDeviceInfo()` : `{ platform: 'ios', osVersion: UIDevice.systemVersion, manufacturer: 'apple', model: 'iPhone14,7' }` (identifiant matériel, pas le nom commercial).

### Banc d'essai

`runBenchTest({ delayMs, durationMs, driver, program })` garde l'app vivante pendant `delayMs`, joue le programme avec le pilote imposé, puis arrête l'alarme `durationMs` après le début de la lecture. `stopBenchTest()` est idempotent et n'arrête l'alarme que si c'est encore celle de l'essai.

Maintien en vie : localisation continue + `CLBackgroundActivitySession` si la localisation est autorisée, parce que c'est exactement ce qui garde l'app vivante pendant un vrai trajet ; l'essai mesure donc les conditions réelles. Sans autorisation, repli sur une session audio mixable qui joue du silence. Le mode choisi est écrit dans les journaux. Attention : une session audio active pourrait changer le comportement de certains pilotes ; comparer les deux modes fait partie du protocole de test.

### Statut de trajet (Live Activity)

`updateTripStatus` et `endTripStatus` ne font rien pour l'instant. La Live Activity viendra avec `expo-widgets` (étape 4). `NSSupportsLiveActivities` n'est pas ajouté à l'Info.plist : AlarmKit présente ses alarmes comme des Live Activities système et il n'est pas établi qu'une valeur `false` soit sans effet sur lui.

## Cycle de vie

| État de l'app                    | Ce qui tourne                                                                                                                                                                                                                      | Ce qui est garanti                                                                                                                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Premier plan                     | Tout. Vibration Core Haptics.                                                                                                                                                                                                      | Oui.                                                                                                                                                                                                                   |
| Arrière-plan, écran verrouillé   | Localisation continue (`allowsBackgroundLocationUpdates`, `CLBackgroundActivitySession`), JS, minuteurs natifs. Alarme : son + boucle de silence.                                                                                  | La localisation garde l'app active tant qu'elle n'est pas arrêtée ; c'est le comportement documenté d'iOS.                                                                                                             |
| Suspendue puis tuée par iOS      | Rien dans l'app. iOS surveille la zone `CLMonitor` et, avec « Toujours », les changements significatifs de position. Le filet AlarmKit est géré par le système.                                                                    | Le filet AlarmKit sonne. La relance par la zone est documentée mais pas instantanée (voir plus bas).                                                                                                                   |
| Relancée en arrière-plan par iOS | `didFinishLaunching` → `SomnibusCore.bootstrap()` : relit le trajet, relance la localisation et `CLBackgroundActivitySession`, recrée le `CLMonitor` et lit ses événements. Si la zone est franchie, l'alarme native joue sans JS. | Supposé : l'événement en attente est livré quand le moniteur est recréé (documentation d'Apple), et la session d'activité peut être recréée en arrière-plan.                                                           |
| Balayée par l'utilisateur        | Rien, sauf le filet AlarmKit.                                                                                                                                                                                                      | iOS ne relance pas une app que l'utilisateur a fermée depuis le sélecteur, ni pour la localisation ni pour une zone (comportement historique, non garanti dans un sens ou dans l'autre). Seul le filet AlarmKit sonne. |
| Avant le premier déverrouillage  | Le fichier du trajet est protégé (`completeUntilFirstUserAuthentication`) et CLMonitor ne surveille rien.                                                                                                                          | Le cœur réessaie à `protectedDataDidBecomeAvailable`.                                                                                                                                                                  |

### Comment l'app est relancée

Quand l'app tourne en arrière-plan grâce à la localisation, iOS peut quand même la terminer (pression mémoire, longue immobilité, bug). Deux mécanismes la font revenir :

- `CLMonitor` : la zone de l'arrêt de réveil est enregistrée auprès du système. À l'entrée dans la zone, iOS lance l'app en arrière-plan avec `launchOptions[.location]`. Apple demande alors de recréer immédiatement un moniteur du même nom pour recevoir l'événement : c'est le rôle de l'AppDelegate subscriber. La précision de CLMonitor est celle des antennes et du Wi-Fi ; la détection peut arriver avec des centaines de mètres de retard, et sous terre elle dépend de la couverture réseau.
- Changements significatifs de position (autorisation « Toujours ») : à chaque changement notable (~500 m, changement d'antenne), iOS relance l'app, qui reprend la localisation continue.

Ce qui n'est pas garanti :

- la relance après un balayage de l'app dans le sélecteur ;
- le délai de détection de la zone (souvent plusieurs dizaines de secondes, parfois plus) ;
- la reprise de `CLBackgroundActivitySession` depuis l'arrière-plan : Apple indique qu'elle doit être créée au premier plan puis recréée après une relance, sans détailler les limites ;
- la livraison d'un événement quand l'autorisation est seulement « Pendant l'utilisation » (iOS ne relance pas l'app dans ce cas).

## Ce qui est établi, ce qui est supposé

Établi (documentation Apple, comportement ancien et stable) :

- localisation continue en arrière-plan avec `UIBackgroundModes: location` et `allowsBackgroundLocationUpdates` ;
- lecture audio en arrière-plan avec `UIBackgroundModes: audio` et une session `.playback` qui joue ;
- `AVAudioPlayer` ne s'arrête pas seul au débranchement des écouteurs ;
- AlarmKit sonne app fermée, passe outre le mode silencieux et les Concentrations, exige `NSAlarmKitUsageDescription`, et n'exige une extension de widget que pour un compte à rebours ;
- Core Haptics ne fonctionne qu'au premier plan.

Supposé, à vérifier sur l'iPhone :

- la vibration en arrière-plan par `kSystemSoundID_Vibrate` (inconnue principale, voir ios-vibration.md) ;
- qu'une alarme AlarmKit avec un son silencieux vibre, et ce qu'elle fait d'une session audio en cours (elle pourrait interrompre le son dans les écouteurs) ;
- le délai de coupure du son au débranchement (quelques dizaines de millisecondes attendues : le son est coupé sur le thread de la notification, mais iOS a déjà basculé la sortie quand la notification arrive) ;
- qu'une enceinte Bluetooth soit prise pour des écouteurs (iOS ne fait pas la différence : c'est attendu, pas un bug) ;
- la relance par CLMonitor en arrière-plan sur iOS 27 (des développeurs signalent des événements manqués sur iOS 18) ;
- l'estimation de la source `gps` / `network` (seuil de 30 m) ;
- le comportement d'`outputVolume` lu juste après l'activation d'une session.

## Risques de compilation

Classés du plus probable au moins probable.

1. **Surcharges AlarmKit d'iOS 27.** `AlarmConfiguration.alarm(schedule:attributes:stopIntent:secondaryIntent:sound:)` (iOS 26) coexiste avec une variante iOS 27 qui ajoute `appEntityIdentifier`, tous deux avec des valeurs par défaut. Le compilateur devrait choisir la variante sans paramètre supplémentaire ; s'il signale une ambiguïté, passer `appEntityIdentifier: nil` dans un `if #available(iOS 27, *)`.
2. **`AlarmPresentation.Alert(title:)`** n'existe qu'à partir d'iOS 26.1 ; l'ancienne forme avec `stopButton` est appelée sous `#available`. Si le SDK a retiré l'ancienne, supprimer la branche `else` et monter la cible à 26.1.
3. **Avertissements de concurrence.** Le mode Swift 5 les laisse en avertissements : délégués `nonisolated` + `MainActor.assumeIsolated`, closures `@Sendable` pour les rappels système (Core Haptics, AudioToolbox, UserNotifications). Si Xcode impose un mode plus strict pour les pods, ce sont ces endroits qui remonteront.
4. **Records Expo.** `@Field("repeat") var repeats` utilise une clé explicite (`repeat` est réservé en Swift) ; `case anyOutput = "any"` pour la même raison. Les fonctions asynchrones utilisent la variante `async` d'`AsyncFunction` (ConcurrentFunctionDefinition) avec types explicites.
5. **Propriétés CLMonitor.Event** (`insufficientlyInUse`, `persistenceUnavailable`…) : présentes dans la documentation actuelle ; si l'une manque, retirer la ligne correspondante dans `GeofenceMonitor.handle`.
6. **`CLServiceSession`** (iOS 18) et **`CLBackgroundActivitySession`** (iOS 17) : disponibles sur la cible, aucun `#available` nécessaire.

## Compte Apple gratuit

- Rien dans le module n'exige un abonnement payant : modes d'arrière-plan `location` et `audio`, AlarmKit, notifications locales et Core Haptics sont disponibles pour une équipe personnelle.
- « Time Sensitive Notifications » est un entitlement. Sa disponibilité pour une équipe personnelle n'a pas pu être vérifiée. Il n'est donc pas ajouté par défaut. `withSomnibusIos(config, { timeSensitiveNotifications: true })` l'ajoute, mais `plugin/index.js` (hors du périmètre iOS) n'appelle pas encore les sous-plugins avec des options : pour l'essayer, il faut lui faire transmettre ses props, ou ajouter la capacité à la main dans Xcode le temps d'un test. Si la signature échoue, le retirer. Sans lui, iOS traite nos notifications comme `.active` (elles ne traversent pas les Concentrations).
- La signature gratuite expire au bout de 7 jours : réinstaller depuis Xcode.

## Config plugin iOS

`plugin/withSomnibusIos.js`, idempotent (vérifié par deux `expo prebuild` successifs) :

- Info.plist : `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSAlarmKitUsageDescription` (textes en français), `UIBackgroundModes` complété par `location` et `audio` sans doublon ;
- sons : `assets/sounds/{gentleChime,classicAlarm,risingTone,silence}.wav` référencés comme ressources de la cible (groupe `Resources`, même technique qu'`expo-asset`), donc copiés à la racine du bundle principal où `AVAudioPlayer`, `UNNotificationSound` et AlarmKit les cherchent ;
- entitlement Time Sensitive seulement sur option.

`expo-module.config.json` déclare aussi `SomnibusAppDelegateSubscriber` (vérifié avec `expo-modules-autolinking resolve`).

## Tests à faire sur l'iPhone 14

Préparation : build Debug depuis Xcode, Console.app ouverte sur le Mac avec le filtre `com.somnibus.native`, volume média à mi-course, volume « Alarmes et minuteurs » vérifié dans Réglages > Sons et vibrations.

### Démarrage et autorisations

1. Premier lancement : vérifier les textes des trois demandes (localisation, « Toujours », alarmes) ; `getPermissionStatus` renvoie les bonnes valeurs après chaque réponse.
2. Répondre « Garder Pendant l'utilisation » à la demande « Toujours » : `requestPermission('locationAlways')` rend la main (pas de blocage) et un second appel ne réaffiche rien, statut `denied`.
3. Refuser AlarmKit, puis `scheduleSafetyNet` : rejet `ERR_ALARMKIT_DENIED`.
4. `openPermissionSettings('notifications')` ouvre la page de notifications de l'app.

### Localisation

5. Trajet en surface, écran verrouillé 10 min : positions régulières dans le journal, `source: 'gps'`, flèche de localisation affichée.
6. Même chose dans le métro : précision, fréquence et source (`network` attendu), trous éventuels.
7. Désactiver « Position exacte » puis démarrer un trajet : `onTrackingError('locationUnavailable')`.
8. Retirer l'autorisation pendant un trajet (Réglages) : `onTrackingError('permissionRevoked')` ; passer de « Toujours » à « Pendant l'utilisation » : `geofenceUnavailable`.

### Géorepérage et relance

9. App au premier plan, entrer dans une zone de 300 m autour d'un point proche : alarme native, `onNativeAlarm({ source: 'geofence' })`, `getActiveTrip().alarming === true`.
10. Démarrer un trajet, verrouiller, puis forcer la fin du processus depuis Xcode (Stop) sans balayer : marcher jusqu'à la zone. Vérifier dans la Console la ligne « Relance par iOS » puis « Zone franchie : alarme native », et noter le délai.
11. Même essai en balayant l'app dans le sélecteur : noter si iOS la relance (on s'attend à non ; seul le filet doit sonner).
12. Redémarrer l'iPhone avec un trajet actif, ne pas déverrouiller, puis déverrouiller : la reprise doit avoir lieu après le déverrouillage.

### Son et écouteurs

13. Programme avec son `headphones`, AirPods connectés, écran verrouillé : le son sort dans les AirPods.
14. Pendant ce son, retirer les AirPods du boîtier / les ranger : aucun son dans le haut-parleur (écouter attentivement le début), vibration `onHeadphonesLost`, événement `headphonesLost`.
15. Même essai avec des écouteurs filaires Lightning : débrancher en plein son.
16. Pendant ce son, choisir « iPhone » comme sortie dans le Centre de contrôle : le son doit aussi se couper.
17. Sans écouteurs, programme `headphones` : aucun son, vibration de repli.
18. Route `any` sans écouteurs, mode silencieux activé : le son sort quand même (catégorie `.playback`).
19. Appel entrant pendant l'alarme puis raccrocher : le son reprend.
20. `getMediaVolume` à 0, à 50 %, au maximum, avec et sans écouteurs ; musique d'une autre app non interrompue par la lecture.
21. Enceinte Bluetooth : constater qu'elle est vue comme des écouteurs.

### Filet AlarmKit

22. Filet dans 2 min, app au premier plan : l'alarme système s'affiche, `onNativeAlarm({ source: 'safetyNet' })` ; l'arrêter depuis l'interface système → `onAlarmEvent({ type: 'stopped' })`.
23. Filet dans 2 min, app tuée : l'alarme sonne quand même, au volume « Alarmes et minuteurs ».
24. `cancelSafetyNet` deux fois de suite : pas d'erreur ; le filet annulé ne sonne pas.
25. Écouteurs branchés pendant le filet : noter par où sort le son.

### Banc d'essai

26. Dérouler le protocole de [ios-vibration.md](./ios-vibration.md) pour chaque pilote, et remplir le tableau.
