# Partie iOS du module `somnibus-native`

Ce document décrit le code Swift de `modules/somnibus-native/ios/`, son comportement dans chaque état de l'app, ce qui est établi et ce qui reste à vérifier, et la liste des essais à faire sur l'iPhone 14 (iOS 27). La vibration a son propre document : [ios-vibration.md](./ios-vibration.md).

Rien de ce code n'a été compilé : le conteneur de développement n'a ni Xcode ni compilateur Swift. La section « Risques de compilation » liste ce qui pourrait casser au premier build.

## Cible et contraintes

- iOS 26.0 minimum (AlarmKit est apparu avec iOS 26). Déploiement fixé par `expo-build-properties` dans `app.json` et par le podspec.
- Compte Apple gratuit : aucun entitlement payant. Le module n'utilise ni push, ni App Groups, ni Critical Alerts. Seul l'entitlement « Time Sensitive Notifications » est optionnel et désactivé par défaut (voir plus bas).
- Swift en mode de langage 5.9, comme les modules Expo officiels. La concurrence est gérée explicitement : tout l'état vit sur le `MainActor`, sauf le lecteur de sons et la session audio, protégés par un verrou parce que la coupure du son « écouteurs » se fait sur le thread de la notification système.
- Aucune API privée. Pas d'identifiants de sons système non documentés (1519, 1520…).
- Formes d'API les plus anciennes disponibles sur la cible (AlarmKit 26.0, CLMonitor 17, délégués de notifications à gestionnaire de complétion), pour compiler avec n'importe quel SDK ≥ 26.0.
- Minuteurs sur l'horloge monotone (`DispatchQueue.asyncAfter(deadline:)`, `ProcessInfo.systemUptime`) : un changement d'heure système ne décale pas l'alarme.
- Manifeste de confidentialité `ios/PrivacyInfo.xcprivacy`, embarqué par la pod (`resource_bundles`) : UserDefaults (CA92.1) et temps depuis le démarrage (35F9.1). Aucune collecte ni pistage.

## Architecture

```
ios/
├── SomnibusNativeModule.swift      Module Expo : 21 fonctions, 5 événements, façade fine
├── Records.swift                   Records Expo = contrat TS, conversion vers les modèles
├── Core/
│   ├── Models.swift                Modèles Sendable/Codable (unités du contrat)
│   ├── Support.swift               Journaux, minuteurs, SomnibusError, sons du bundle
│   ├── SomnibusCore.swift          Orchestrateur (singleton MainActor)
│   └── SomnibusAppDelegateSubscriber.swift   Démarrage au lancement, avant JS
├── Trip/
│   ├── TripStore.swift             Trajet actif en JSON dans Application Support
│   ├── LocationService.swift       Localisation continue en arrière-plan
│   └── GeofenceMonitor.swift       CLMonitor sur l'arrêt de réveil
├── Alarm/
│   ├── AlarmEngine.swift           Lecture du programme, étapes, repli écouteurs, aperçus
│   ├── AlarmNotifier.swift         Notification « Descends à … » + action « Je suis réveillé », délégué
│   └── SoundPlayer.swift           AVQueuePlayer (écouteurs) / AVAudioPlayer (any), boucles de silence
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
├── Bench/BenchRunner.swift         Banc d'essai
└── PrivacyInfo.xcprivacy           Manifeste de confidentialité de la pod
```

### Pourquoi un cœur indépendant du module

`SomnibusCore` est un singleton du processus. Il ne dépend pas de JS : le module Expo s'y branche à sa création (`OnCreate`) pour recevoir les événements, et s'en débranche à sa destruction (rechargement JS). Le cœur est démarré deux fois, de façon idempotente :

1. par `SomnibusAppDelegateSubscriber.application(_:didFinishLaunchingWithOptions:)`, déclaré dans `expo-module.config.json` (`apple.appDelegateSubscribers`). C'est le point le plus précoce possible, y compris quand iOS relance l'app en arrière-plan ;
2. par `OnCreate` du module, au cas où le premier n'aurait pas été appelé.

Au démarrage, il installe le délégué de notifications (si aucun autre n'existe) et la catégorie « Je suis réveillé », lance l'observation de la route audio et d'AlarmKit (une alarme déjà en train de sonner est signalée tout de suite), oublie les filets qui n'existent plus, puis :

- si `TripStore` contient un trajet : relance la localisation, la session audio de maintien et recrée le `CLMonitor` du même nom (la zone est gardée telle quelle si iOS l'a encore) ;
- sinon, et si le fichier n'est pas simplement illisible (avant le premier déverrouillage) : retire une zone orpheline restée enregistrée par un trajet jamais arrêté.

### Flux d'un trajet

1. `startTrip(session)` : zone validée (rayon > 0, coordonnées valides, sinon rejet `ERR_INVALID_GEOFENCE`), trajet écrit sur disque (`alarming: false`), localisation démarrée, **session audio mixable activée au premier plan et gardée active par une boucle de silence** (voir « Session audio »), zone enregistrée dans `CLMonitor`. Sans autorisation « Toujours », la zone est quand même enregistrée (utile tant que l'app tourne) et `onTrackingError({ code: 'geofenceUnavailable' })` prévient JS.
   - **Idempotent pour un même `sessionId`** (restauration par JS après une relance par CLMonitor) : `alarming`, `geofenceTriggered` et `startedAt` sont conservés, la localisation, sa `CLBackgroundActivitySession` et la zone en cours ne sont pas redémarrées (la zone n'est réenregistrée que si elle a changé).
   - Un compteur de génération est vérifié après chaque `await`, et les opérations CLMonitor sont exécutées dans l'ordre des appels : un `stopTrip` et un `startTrip` rapprochés ne s'entrelacent pas.
2. Chaque position valide part en `onLocation`. La source est estimée : précision ≤ 30 m → `gps`, au-delà → `network`, précision négative → point ignoré.
3. Le domaine JS décide de l'alarme et appelle `playAlarm(program)`.
4. Zone franchie (CLMonitor), alarme pas encore lancée :
   - **module JS non attaché** (relance en arrière-plan, JS pas chargé) : le natif joue `session.program` immédiatement ;
   - **module JS attaché** : le natif attend `SomnibusCore.geofenceJsGraceSeconds` (8 s, même valeur côté Android) pour laisser le domaine décider ; si aucune alarme ne joue à l'échéance et que le trajet est toujours le même, il la joue lui-même.

   Dans les deux cas : `alarming: true`, notification « Descends à … » (voir plus bas), `onNativeAlarm({ source: 'geofence' })`. Un trajet ne déclenche cette alarme native qu'une fois (`geofenceTriggered`).

5. `stopAlarm()` arrête le programme, l'alarme AlarmKit de vibration, le filet s'il sonne, retire la notification d'alarme, remet `alarming` à faux et émet **un seul** `stopped` si quelque chose sonnait (y compris si seul le filet sonnait).
6. `stopTrip()` arrête localisation, session audio de maintien et zone, **annule le filet AlarmKit** (comme Android : un trajet arrêté ne laisse aucune alarme armée) et efface le fichier. Il ne coupe pas une alarme en cours.

`getActiveTrip()` renvoie `{ sessionId, payload, alarming }` lu sur disque, ou `null`.

### Moteur d'alarme

`AlarmEngine` programme une étape par minuteur monotone, sans JS. À chaque étape :

- son : route `any` → lecture en boucle ; route `headphones` → lecture seulement si une sortie écouteurs est active (filaire, USB, Bluetooth A2DP/LE/HFP, AirPods), sinon aucun son. Même fichier qu'à l'étape précédente et toujours en lecture → seul le volume change ;
- vibration : celle de l'étape, via les pilotes choisis par `VibrationStrategy` (qui sait si c'est la dernière étape et si un son `headphones` joue) ;
- événement `stepReached` (aussi pour l'étape 0, juste après `started`).

**Jamais d'alarme silencieuse.** Une étape sans vibration reçoit la vibration de repli (`onHeadphonesLost`, ou un motif de secours 0,5 s / 0,5 s s'il est vide) dès que son son est écarté (pas d'écouteurs, écouteurs perdus), absent du bundle, ou refusé par iOS (`AVAudioPlayer.play()` à faux). Une seconde après chaque démarrage de son, le moteur vérifie qu'il sort vraiment ; sinon, même repli. Un programme vide joue la vibration de repli au lieu d'être ignoré.

#### Session audio

Une app en arrière-plan ne peut pas activer une session qui interrompt les autres : si Spotify joue, `setActive(true)` en `.playback` non mixable échoue avec `cannotInterruptOthers`. D'où :

1. au `startTrip` (app au premier plan), une session `.playback` + `.mixWithOthers` est activée et gardée active pendant tout le trajet par une boucle de `silence.wav` ; elle n'interrompt pas la musique et sert aussi de second maintien en vie ;
2. à l'alarme, `AudioSessionController` reconfigure cette session déjà active : d'abord non mixable (la musique s'arrête), et si iOS refuse, `.mixWithOthers + .duckOthers` (la musique baisse, l'alarme joue par-dessus). Le mode obtenu est journalisé ;
3. la session n'est jamais désactivée en cours de trajet (elle ne pourrait plus être réactivée en arrière-plan). Limite : après un repli en atténuation, la musique de l'utilisateur peut rester baissée jusqu'à la fin du trajet.

Interruptions (appel, Siri) : à la fin, la session est réappliquée et les lecteurs relancés (sauf un son `headphones` sans écouteurs). `mediaServicesWereReset` : la session est reconfigurée et tous les lecteurs (son en cours, boucles de silence) sont recréés.

#### Écouteurs perdus

Deux remparts contre une fuite de son dans le haut-parleur :

1. les sons `headphones` sont joués par `AVQueuePlayer` + `AVPlayerLooper` : iOS met lui-même en pause un `AVPlayer` quand la sortie en cours disparaît, au moment du changement de route ; `AVAudioPlayer`, lui, continuerait dans le haut-parleur (il reste utilisé pour la route `any`, où c'est voulu) ;
2. le gestionnaire de `AVAudioSession.routeChangeNotification` s'exécute sur le thread qui poste la notification et coupe le lecteur sous verrou (volume 0, pause) avant tout autre traitement. Critère : « la route précédente avait des écouteurs, la nouvelle n'en a plus », quelle que soit la raison (`oldDeviceUnavailable`, mais aussi un choix de sortie dans le Centre de contrôle).

Ensuite, sur la file principale : la vibration de repli remplace la vibration en cours, `headphonesLost` part, et plus aucun son `headphones` ne sera joué jusqu'à l'arrêt.

Risque résiduel, non mesurable sans appareil : la pause automatique d'`AVPlayer` est faite par le système, mais rien ne garantit qu'aucun échantillon ne sorte du haut-parleur entre la bascule de route et la pause (on s'attend à 0 à quelques dizaines de millisecondes). Essais 14 à 16 ci-dessous : écouter, oreille collée au haut-parleur, avec un son fort (`classicAlarm` à 100 %), et filmer l'écran avec le son pour mesurer.

`onAudioRouteChange` est émis à chaque changement effectif de `{ headphones, kind }` (les doublons dus aux changements de catégorie de notre propre session sont filtrés). `getMediaVolume()` lit `AVAudioSession.outputVolume` ; si aucune session n'est active, une session `.ambient` (mixable, n'interrompt rien) est activée le temps de la lecture, car la valeur n'est fiable que session active.

Aperçus (`preview`) : Core Haptics au premier plan, son selon la même règle de route, arrêt automatique après `durationMs`. Ils n'émettent aucun `onAlarmEvent` et sont ignorés pendant une alarme.

### Filet de sécurité AlarmKit

`scheduleSafetyNet(atMs, title, body)` :

1. demande l'autorisation AlarmKit si elle n'a jamais été demandée (fonctionne seulement app au premier plan) ; refus → rejet `ERR_ALARMKIT_DENIED` ;
2. rejette `ERR_SAFETY_NET_IN_PAST` si l'heure est passée ;
3. programme le **nouveau** filet : `Alarm.Schedule.fixed(date)`, alerte seule (pas de compte à rebours, donc pas d'extension de widget nécessaire), titre « `title` · `body` » (AlarmKit n'affiche qu'un titre), son `classicAlarm.wav` du bundle ou le son par défaut ; échec → `ERR_SAFETY_NET_SCHEDULE`, **l'ancien filet reste en place** ;
4. seulement en cas de succès, annule les anciens.

Course entre deux appels rapprochés : tous les identifiants (y compris celui en cours de programmation) sont persistés dans `UserDefaults`, et un compteur de génération est vérifié après l'`await` ; si une programmation plus récente ou un `cancelSafetyNet()` a eu lieu entre-temps, l'alarme qui vient d'être créée est aussitôt annulée. `cancelSafetyNet()` (idempotent) annule tous les identifiants connus, même après un redémarrage de l'app.

`AlarmKitCenter` écoute `AlarmManager.shared.alarmUpdates` tant que le processus vit, et signale au démarrage une alarme déjà en train de sonner. Quand le filet passe en `alerting`, le trajet passe en `alarming`, la notification d'alarme est publiée et `onNativeAlarm({ source: 'safetyNet' })` part. Quand une de nos alarmes AlarmKit disparaît alors qu'elle sonnait, l'utilisateur l'a arrêtée depuis l'interface système : le programme s'arrête, `onAlarmEvent({ type: 'stopped' })` part et `alarming` repasse à faux.

Le volume d'une alarme AlarmKit est le volume « Alarmes et minuteurs » d'iOS 27. L'app ne peut ni le lire ni le régler : l'interface doit inviter l'utilisateur à le vérifier et à tester le filet.

### Notification d'alarme native

Toute alarme déclenchée par le natif (zone franchie, filet) publie une notification locale « Descends à … » / « Dans N arrêt(s) » (titre et texte du programme du trajet, ou du filet s'il n'y a plus de trajet), visible écran verrouillé, sans son, niveau `.timeSensitive`, avec l'action « Je suis réveillé ». L'action fonctionne sans déverrouiller ni ouvrir l'app : elle appelle `stopAlarm()` (donc `stopped`). La notification est retirée à chaque arrêt de l'alarme (`stopAlarm`, action, arrêt depuis l'interface AlarmKit). Le délégué de notifications n'est installé que si aucun autre ne l'est ; une future bibliothèque de notifications devra relayer cette action.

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

`runBenchTest({ delayMs, durationMs, driver, program })` est refusé (`ERR_BENCH_BUSY`) pendant un trajet ou une alarme. Il garde l'app vivante pendant `delayMs`, joue le programme avec le pilote imposé, puis arrête l'alarme `durationMs` après le début de la lecture. `stopBenchTest()` est idempotent et n'arrête l'alarme que si c'est encore celle de l'essai.

Maintien en vie : localisation continue + `CLBackgroundActivitySession` si la localisation est autorisée, parce que c'est exactement ce qui garde l'app vivante pendant un vrai trajet ; l'essai mesure donc les conditions réelles. Sans autorisation, repli sur une session audio mixable qui joue du silence. Le mode choisi est écrit dans les journaux. Attention : une session audio active pourrait changer le comportement de certains pilotes ; comparer les deux modes fait partie du protocole de test.

### Statut de trajet (Live Activity)

`updateTripStatus` et `endTripStatus` ne font rien pour l'instant. La Live Activity viendra avec `expo-widgets` (étape 4). `NSSupportsLiveActivities` n'est pas ajouté à l'Info.plist : AlarmKit présente ses alarmes comme des Live Activities système et il n'est pas établi qu'une valeur `false` soit sans effet sur lui.

## Cycle de vie

| État de l'app                    | Ce qui tourne                                                                                                                                                                                                                      | Ce qui est garanti                                                                                                                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Premier plan                     | Tout. Vibration Core Haptics.                                                                                                                                                                                                      | Oui.                                                                                                                                                                                                                   |
| Arrière-plan, écran verrouillé   | Localisation continue (`allowsBackgroundLocationUpdates`, `CLBackgroundActivitySession`), session audio mixable + boucle de silence, JS, minuteurs natifs.                                                                         | La localisation garde l'app active tant qu'elle n'est pas arrêtée ; c'est le comportement documenté d'iOS.                                                                                                             |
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
- l'absence de fuite de son au débranchement (pause système d'`AVPlayer` + coupure dans le gestionnaire de route ; voir « Écouteurs perdus ») ;
- que la session mixable gardée active pendant le trajet permette bien de passer en exclusif (ou au moins en atténuation) à l'alarme quand une autre app joue, écran verrouillé ;
- que l'action « Je suis réveillé » soit traitée en arrière-plan sans déverrouillage ;
- qu'une enceinte Bluetooth soit prise pour des écouteurs (iOS ne fait pas la différence : c'est attendu, pas un bug) ;
- la relance par CLMonitor en arrière-plan sur iOS 27 (des développeurs signalent des événements manqués sur iOS 18) ;
- l'estimation de la source `gps` / `network` (seuil de 30 m) ;
- le comportement d'`outputVolume` lu juste après l'activation d'une session.

## Risques de compilation

Mesures prises pour compiler avec n'importe quel SDK ≥ 26.0 :

1. **AlarmKit.** Seule la forme d'origine de l'alerte est utilisée : `AlarmPresentation.Alert(title:stopButton:secondaryButton:secondaryButtonBehavior:)` (dépréciée en 26.1 mais présente ; aucun avertissement tant que la cible reste 26.0). `Alert(title:)` n'existe pas dans le SDK 26.0. La configuration est obtenue par référence au nom complet `AlarmConfiguration.alarm(schedule:attributes:stopIntent:secondaryIntent:sound:)` puis appelée avec tous ses arguments : la surcharge iOS 27 (`appEntityIdentifier`) a d'autres étiquettes, il n'y a donc pas d'ambiguïté.
2. **CLMonitor.** Seules les API d'iOS 17 sont utilisées (`add`, `remove`, `identifiers`, `record(for:)`, `events`, `state`). Les propriétés de diagnostic d'`Event` (iOS 18) ne sont plus lues : l'état `.unmonitored` signale une zone que le système ne surveille plus.
3. **`CLError`.** Le code est lu via `NSError` (`kCLErrorDomain` + `CLError.Code(rawValue:)`), sans dépendre de la forme du type `CLError`.
4. **Notifications.** Délégué aux formes à gestionnaire de complétion (`willPresent…withCompletionHandler`, `didReceive…withCompletionHandler`), pas les variantes `async`.
5. **Concurrence.** Le mode Swift 5 laisse les écarts en avertissements : délégués `nonisolated` + `MainActor.assumeIsolated`, closures `@Sendable` pour les rappels système. Si Xcode impose un mode plus strict pour les pods, ce sont ces endroits qui remonteront.
6. **Records Expo.** `@Field(.required)` sur les champs essentiels (un champ absent fait rejeter l'appel), jamais sur les champs nullables (`sound`, `vibration`). `@Field("repeat") var repeats` et `case anyOutput = "any"` contournent des mots réservés Swift.

## Compte Apple gratuit

- Rien dans le module n'exige un abonnement payant : modes d'arrière-plan `location` et `audio`, AlarmKit, notifications locales et Core Haptics sont disponibles pour une équipe personnelle.
- « Time Sensitive Notifications » est un entitlement. Sa disponibilité pour une équipe personnelle n'a pas pu être vérifiée. Il n'est donc pas ajouté par défaut. Pour l'essayer, dans `app.json` : `["./modules/somnibus-native/app.plugin.js", { "ios": { "timeSensitiveNotifications": true } }]`, puis `expo prebuild`. Si la signature échoue, retirer l'option. Sans lui, iOS traite nos notifications comme `.active` (elles ne traversent pas les Concentrations).
- La signature gratuite expire au bout de 7 jours : réinstaller depuis Xcode.

## Config plugin iOS

`plugin/withSomnibusIos.js`, idempotent (vérifié par deux `expo prebuild` successifs) :

- Info.plist : `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSAlarmKitUsageDescription` (textes en français), `UIBackgroundModes` complété par `location` et `audio` sans doublon ;
- sons : `assets/sounds/{gentleChime,classicAlarm,risingTone,silence}.wav` référencés comme ressources de la cible (groupe `Resources`, même technique qu'`expo-asset`), donc copiés à la racine du bundle principal où `AVAudioPlayer`, `UNNotificationSound` et AlarmKit les cherchent ;
- entitlement Time Sensitive seulement sur option (`{ "ios": { "timeSensitiveNotifications": true } }`, transmis par `plugin/index.js`).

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

9. App au premier plan, entrer dans une zone de 300 m autour d'un point proche sans que JS lance l'alarme : alarme native **8 s** après l'événement (Console : « JS attaché »), notification « Descends à … », `onNativeAlarm({ source: 'geofence' })`, `getActiveTrip().alarming === true`. Toucher « Je suis réveillé » écran verrouillé : l'alarme s'arrête, la notification disparaît.
   - Ensuite, relancer `startTrip` avec le même `sessionId` pendant l'alarme : `alarming` reste vrai, la flèche de localisation ne clignote pas, pas de nouvelle alarme.
10. Démarrer un trajet, verrouiller, puis forcer la fin du processus depuis Xcode (Stop) sans balayer : marcher jusqu'à la zone. Vérifier dans la Console la ligne « Relance par iOS » puis « Zone franchie : alarme native », et noter le délai.
11. Même essai en balayant l'app dans le sélecteur : noter si iOS la relance (on s'attend à non ; seul le filet doit sonner).
12. Redémarrer l'iPhone avec un trajet actif, ne pas déverrouiller, puis déverrouiller : la reprise doit avoir lieu après le déverrouillage.

### Son et écouteurs

13. Programme avec son `headphones`, AirPods connectés, écran verrouillé : le son sort dans les AirPods.
14. Pendant ce son (`classicAlarm` à 100 %), ranger les AirPods dans leur boîtier : aucun son dans le haut-parleur (oreille près du haut-parleur, filmer avec le son pour mesurer une éventuelle fuite), vibration `onHeadphonesLost`, événement `headphonesLost`.
15. Même essai avec des écouteurs filaires Lightning : débrancher en plein son.
16. Pendant ce son, choisir « iPhone » comme sortie dans le Centre de contrôle : le son doit aussi se couper.
17. Sans écouteurs, programme `headphones` : aucun son, vibration de repli.
18. Route `any` sans écouteurs, mode silencieux activé : le son sort quand même (catégorie `.playback`).
19. Appel entrant pendant l'alarme puis raccrocher : le son reprend.
    - Autre essai : Spotify en lecture, trajet démarré au premier plan, écran verrouillé, alarme déclenchée : l'alarme sonne (Console : session `exclusive` ou `ducking`), jamais d'alarme muette ; sans écouteurs ni son possible, la vibration de repli joue.
20. `getMediaVolume` à 0, à 50 %, au maximum, avec et sans écouteurs ; musique d'une autre app non interrompue par la lecture.
21. Enceinte Bluetooth : constater qu'elle est vue comme des écouteurs.

### Filet AlarmKit

22. Filet dans 2 min, app au premier plan : l'alarme système s'affiche, `onNativeAlarm({ source: 'safetyNet' })` ; l'arrêter depuis l'interface système → `onAlarmEvent({ type: 'stopped' })`.
23. Filet dans 2 min, app tuée : l'alarme sonne quand même, au volume « Alarmes et minuteurs ».
24. `cancelSafetyNet` deux fois de suite : pas d'erreur ; le filet annulé ne sonne pas. Deux `scheduleSafetyNet` rapprochés puis `cancelSafetyNet` : aucune alarme ne sonne (Horloge > Alarmes ne montre rien de Somnibus). `stopTrip` seul : le filet est annulé aussi.
25. Écouteurs branchés pendant le filet : noter par où sort le son.

### Banc d'essai

26. Dérouler le protocole de [ios-vibration.md](./ios-vibration.md) pour chaque pilote, et remplir le tableau.
