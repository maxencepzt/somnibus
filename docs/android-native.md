# Somnibus côté Android (Kotlin)

Ce document décrit la partie Android du module Expo local `somnibus-native` : ce qu'elle fait, comment elle se comporte quand l'écran s'éteint ou que le système tue l'app, les permissions demandées et pourquoi, et ce qu'il faut tester sur le Samsung (Android 16, One UI 8) et le OnePlus 7 (Android 12). Le contrat avec JS est `modules/somnibus-native/src/SomnibusNative.types.ts`, les signatures `src/SomnibusNativeModule.ts`.

Rien de ce code n'a été compilé avec le SDK Android dans le conteneur (pas de SDK). Il a été vérifié avec le compilateur Kotlin 2.2 contre le framework Android 16 réel (jar Robolectric `android-all`) et des bouchons pour androidx, Play Services et Expo. La CI (`expo prebuild` puis `./gradlew assembleDebug`) reste la seule vérification complète.

## Architecture

Le code vit dans `modules/somnibus-native/android/src/main/java/expo/modules/somnibusnative/`, un paquet par responsabilité.

| Paquet / fichier          | Rôle                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Records.kt`              | Miroir du contrat TS : Records Expo (`@Field`), enums `Enumerable` pour les chaînes littérales, constructeurs d'événements.     |
| `SomnibusNativeModule.kt` | Façade Expo : 21 fonctions et 5 événements, mêmes noms que `SomnibusNativeModule.ts`. Aucune logique.                           |
| `core/`                   | Bus d'événements `SomnibusEvents`, état premier plan, sérialisation JSON, canaux de notification, `SomnibusError`.              |
| `trip/`                   | `TripController` (orchestration), `TripService` (service au premier plan), `TripStore` (persistance), géorepérage, redémarrage. |
| `alarm/`                  | `AlarmEngine` (lecture du programme), `AlarmNotifier` (notification plein écran), `AlarmActivity`, actions de notification.     |
| `audio/`                  | `AudioRouteMonitor` (écouteurs), `SoundPlayer` (MediaPlayer en boucle).                                                         |
| `vibration/`              | `VibrationPlayer` (`VibrationEffect.createWaveform`).                                                                           |
| `safetynet/`              | `SafetyNetScheduler` (`AlarmManager.setAlarmClock`) et son receiver.                                                            |
| `permissions/`            | Statut, demande et réglages pour chaque `NativePermissionKind`, intents fabricants.                                             |
| `bench/`                  | Banc d'essai et pilotes de vibration préférés.                                                                                  |

### Natif sans JS

Toute la logique est dans des singletons natifs qui fonctionnent sans runtime JS. Le module Expo n'est qu'une façade : dans `OnCreate` il s'attache au bus `SomnibusEvents`, dans `OnDestroy` il s'en détache. Le service, les receivers et le moteur d'alarme émettent toujours vers le bus ; si aucun module n'est attaché (processus relancé par le géorepérage ou le filet, JS pas démarré), l'événement est ignoré et l'état utile est persisté. Au démarrage, JS appelle `getActiveTrip()` et lit `alarming`.

### Programme d'alarme

`AlarmEngine` joue un `NativeAlarmProgram` sur le thread principal avec un `Handler`, sans repasser par JS :

- l'étape 0 est appliquée immédiatement, les suivantes à `afterMs` ; chaque étape remplace la précédente (son et vibration ; `null` coupe) ;
- événements `onAlarmEvent` : `started` au départ, `stepReached` pour chaque étape, y compris l'étape 0 juste après `started` (comme sur iOS), `headphonesLost`, `stopped` ;
- deux instances : `main` (alarme réelle : notification, événements, état persisté) et `preview` (aperçus des réglages : ni notification ni événement).

Vibration : chaque segment donne une durée et une amplitude `amplitude × intensity`, convertie en 1..255 (0 = pause). Sans `hasAmplitudeControl()`, toute amplitude non nulle vaut 255. `repeat` boucle le motif (index 0). Attributs d'alarme : `VibrationAttributes.USAGE_ALARM` sur Android 13+, `AudioAttributes.USAGE_ALARM` avant ; `VibratorManager.defaultVibrator` sur Android 12+.

Son : `MediaPlayer` en boucle sur la ressource `res/raw/<soundId en minuscules>` de l'app (`gentleChime` → `gentlechime`), copiée par le config plugin et retrouvée par `getIdentifier`. Route `headphones` : `USAGE_MEDIA` + `CONTENT_TYPE_MUSIC`, et lecture refusée si aucun écouteur n'est présent. Route `any` : `USAGE_ALARM` (volume « Alarme », joue malgré le mode silencieux). Le volume de l'étape est celui du lecteur (`setVolume`), le volume système n'est pas modifié. Focus audio `AUDIOFOCUS_GAIN_TRANSIENT`, rendu à l'arrêt ; une perte de focus n'arrête pas l'alarme.

### Écouteurs perdus

Trois détecteurs, du plus rapide au plus tardif :

1. `ACTION_AUDIO_BECOMING_NOISY`, envoyé par le système juste avant que la sortie bascule sur le haut-parleur ;
2. sur Android 9+, un écouteur de routage du `MediaPlayer` : si le média est routé vers un appareil qui n'est pas un écouteur, volume à 0 puis arrêt ;
3. `AudioDeviceCallback` (retrait d'un appareil).

Dès le premier signal, si le programme contient du son `headphones` : son coupé immédiatement, vibration `onHeadphonesLost`, événement `headphonesLost`, et plus aucun son `headphones` jusqu'à l'arrêt. Les étapes suivantes gardent leur vibration ; une étape sans vibration conserve celle de repli. Un son `any` reste autorisé (c'est le choix « sortie alarme du système »).

Sont comptés comme écouteurs : filaire, USB (casque et DAC), Bluetooth A2DP, LE Audio (`TYPE_BLE_HEADSET`, Android 12+), aides auditives. Le Bluetooth SCO est exclu : le média n'y passe pas, donc un casque connecté seulement en SCO ferait sonner le haut-parleur.

### Notification d'alarme et doublons avec l'écran JS

`playAlarm`, le géorepérage et le filet publient une notification d'alarme (canal `somnibus_alarm_v1`, importance haute, catégorie `ALARM`, muette : le son et la vibration viennent du moteur) avec l'action « Je suis réveillé ».

- App au premier plan (activité React visible) : pas d'intent plein écran. JS affiche son propre écran d'alarme ; la notification heads-up sert seulement d'action d'arrêt de secours.
- Sinon (écran verrouillé, autre app, processus sans JS) : intent plein écran vers `AlarmActivity`, au-dessus de l'écran de verrouillage (`setShowWhenLocked`, `setTurnScreenOn`, `FLAG_KEEP_SCREEN_ON`). Grand titre « Descends à … », texte, énorme bouton jaune « Je suis réveillé ». Tailles en sp (suivent la taille de police), contraste élevé, titre marqué comme en-tête pour TalkBack, retour arrière sans effet. L'activité vit dans sa propre tâche (`singleInstance`, `taskAffinity=""`, hors des récents) : si JS ouvre ensuite son écran d'alarme dans l'activité principale, l'utilisateur ne voit que `AlarmActivity` par-dessus. Un arrêt d'un côté ferme l'autre (`stopped` vers JS, écouteur d'état vers l'activité).

« Je suis réveillé » natif (activité ou notification) arrête l'alarme et émet `stopped`. Si JS n'est pas attaché pour transmettre l'acquittement au domaine, le natif arrête aussi le trajet (`stopTrip`), comme le ferait le domaine.

Android 14+ : sans l'accès « intents plein écran », le système affiche un heads-up à la place de l'activité. Android 13+ : sans `POST_NOTIFICATIONS`, aucune notification ni écran d'alarme ; le son et la vibration jouent quand même.

## Cycle de vie

### Démarrage d'un trajet

`startTrip(session)` exige l'app au premier plan (obligatoire depuis Android 12 pour démarrer un service au premier plan) et une permission de localisation. Il persiste la session (`TripStore`, SharedPreferences `somnibus.trip`), démarre `TripService` par `ContextCompat.startForegroundService`, puis enregistre la zone dans la Geofencing API si l'accès « Toujours autoriser » est accordé. Rejets : `ERR_LOCATION_PERMISSION`, `ERR_INVALID_PROGRAM`, `ERR_NOT_IN_FOREGROUND` (`ForegroundServiceStartNotAllowedException`), `ERR_FOREGROUND_SERVICE`.

`TripService` passe au premier plan avec `ServiceCompat.startForeground(..., FOREGROUND_SERVICE_TYPE_LOCATION)` et demande des positions Fused Location `PRIORITY_HIGH_ACCURACY` toutes les 3 s (au plus vite 2 s). Chaque position part en `onLocation` si JS est là. `source` : `gps` / `network` si le fournisseur le dit, sinon (fournisseur `fused`) déduite de la précision (≤ 25 m → `gps`, au-delà → `network`, sans précision → `unknown`). Une perte de disponibilité émet `onTrackingError({ code: 'locationUnavailable' })`, une permission retirée `permissionRevoked`.

Notification persistante (canal `somnibus_trip`, importance basse, silencieuse) : « Ligne 1 → La Défense », « Réveil à Charles de Gaulle – Étoile · 3 arrêts avant », couleur de la ligne, action « Arrêter ». `updateTripStatus` la met à jour ; `endTripStatus` la rend générique (elle ne peut pas disparaître tant que le service tourne). Sur Android 14+, l'utilisateur peut balayer une notification de service : elle est republiée par son `deleteIntent`. « Arrêter » arrête tout et émet `onTrackingError({ code: 'serviceStopped' })` pour que JS annule le trajet.

`stopTrip()` est idempotent : arrêt du suivi, retrait du géorepérage, annulation du filet, effacement de la persistance. Il n'arrête pas une alarme en cours (JS appelle `stopAlarm`) ; le service reste alors en mode maintien jusqu'à la fin de l'alarme.

### Déclenchement natif (filet n° 2)

Deux sources d'entrée dans la zone :

- la Geofencing API (`GEOFENCE_TRANSITION_ENTER`, déclenchement initial si l'on est déjà dedans, rayon d'au moins 100 m, expiration 6 h), si `ACCESS_BACKGROUND_LOCATION` est accordée ;
- sinon, et en plus, un contrôle de distance dans le service à chaque position (position plus précise que le rayon et distance au centre ≤ rayon).

À l'entrée : si une alarme a déjà sonné pour ce trajet, rien. Si JS n'est pas attaché, le natif joue tout de suite le programme persisté, marque le trajet `alarming`, annule le filet n° 3 et émet `onNativeAlarm({ source: 'geofence' })` (perdu si JS est absent, d'où `getActiveTrip().alarming`). Si JS est attaché, c'est le domaine qui décide : le natif attend 20 s et ne déclenche que si aucune alarme n'a sonné entre-temps (JS gelé, bug).

### Écran éteint, Doze

Le service au premier plan de type `location` garde le processus et les positions actifs écran éteint ; Doze ne s'applique pas à un service au premier plan visible. Un service au premier plan ne garde pas le processeur éveillé : le moteur d'alarme (étapes cadencées par un `Handler`) tient un verrou partiel `WAKE_LOCK` pendant toute l'alarme (15 min au plus), et de même l'attente du banc d'essai et le délai de grâce laissé à JS. Les positions Fused réveillent le processeur d'elles-mêmes. `setAlarmClock` traverse Doze. Le géorepérage Play Services fonctionne en Doze avec un délai possible (« responsiveness » demandée : 5 s, non garantie).

### Processus tué

- Par le système (mémoire, batterie) : `START_STICKY` relance le service avec un intent nul ; il relit `TripStore` et reprend le suivi. Une alarme non acquittée (`alarming`) est rejouée. Si Android refuse le type `location` en arrière-plan (Android 14+ sans « Toujours autoriser »), le service passe brièvement au premier plan en `mediaPlayback` pour respecter le contrat de `startForegroundService`, émet `serviceStopped` et s'arrête ; restent le géorepérage (s'il est actif) et le filet.
- Par l'utilisateur (balayage dans les récents) : le service au premier plan continue sur Android standard. Samsung et OnePlus peuvent quand même tuer l'app (voir plus bas).
- « Arrêter » dans le gestionnaire de tâches (Android 13+) ou « Forcer l'arrêt » : tout est arrêté, y compris les alarmes et le géorepérage programmés. Rien à faire côté app.

Quand le géorepérage ou le filet réveille un processus mort, le receiver joue l'alarme et démarre `TripService` en mode maintien (`mediaPlayback`) pour garder le processus vivant. Ces deux événements font partie des exemptions d'Android 12+ qui autorisent ce démarrage depuis l'arrière-plan.

### Redémarrage du téléphone

AlarmManager et la Geofencing API oublient tout au redémarrage. `BootReceiver` (`BOOT_COMPLETED`) relit le trajet : s'il a plus de 6 h, il est effacé ; sinon le géorepérage est réenregistré et le filet reprogrammé (dans 5 s s'il est déjà échu). Le suivi continu n'est pas relancé au démarrage : Android 15 restreint les services au premier plan lancés depuis `BOOT_COMPLETED` et la localisation exigerait l'accès en arrière-plan.

### Filet n° 3

`scheduleSafetyNet(atMs, title, body)` utilise `AlarmManager.setAlarmClock` (exact, icône réveil dans la barre d'état). Rejets : `ERR_SAFETY_NET_IN_PAST` si l'heure est passée (comme iOS), `ERR_EXACT_ALARM_DENIED` sur Android 12+ si `canScheduleExactAlarms()` est faux. Au déclenchement, `SafetyNetReceiver` joue le programme du trajet persisté (titre et texte du filet), ou une vibration seule s'il n'y a plus de trajet, et émet `onNativeAlarm({ source: 'safetyNet' })`. Il ne sonne pas si une alarme a déjà sonné pour ce trajet. `cancelSafetyNet` est idempotent ; `stopTrip` annule aussi le filet.

### Banc d'essai

`runBenchTest` démarre `TripService` en mode maintien (`mediaPlayback`, pas besoin de permission de localisation), attend `delayMs`, puis joue le programme comme une vraie alarme (notification plein écran comprise si l'app n'est plus au premier plan) et l'arrête après `durationMs`. `getAvailableVibrationDrivers` rend `['auto', 'androidVibrator']` ; `setPreferredVibrationDrivers` persiste la liste mais n'a aucun effet sur Android, où il n'existe qu'un pilote (le `Vibrator` système).

## Manifeste

Choix : toutes les déclarations sont dans `modules/somnibus-native/android/src/main/AndroidManifest.xml`, fusionné automatiquement dans le manifeste de l'app par Gradle. Elles ne dépendent pas de l'app, elles nomment des classes de la bibliothèque et restent à côté d'elles. Le dossier `android/` de l'app n'est jamais modifié à la main (il est régénéré par `expo prebuild`). Le config plugin `withSomnibusAndroid.js` ne fait que ce qui dépend du projet : copier `assets/sounds/*.wav` dans `android/app/src/main/res/raw/` en minuscules (`withDangerousMod`, idempotent).

Composants déclarés : `TripService` (`foregroundServiceType="location|mediaPlayback"`, non exporté), `AlarmActivity` (non exportée, `showWhenLocked`, `turnScreenOn`, tâche séparée), receivers non exportés `AlarmActionReceiver`, `GeofenceBroadcastReceiver`, `SafetyNetReceiver`, et `BootReceiver` (exporté, action système protégée `BOOT_COMPLETED`).

## Permissions

| Permission                                          | Pourquoi                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`    | Suivi du trajet. Seule la position précise compte comme `granted` : l'approximative ne distingue pas deux stations.   |
| `ACCESS_BACKGROUND_LOCATION`                        | Facultative. Geofencing API (filet n° 2 processus mort) et reprise du suivi après relance du service sur Android 14+. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | Service au premier plan de type `location` (Android 14+ exige la permission par type).                                |
| `FOREGROUND_SERVICE_MEDIA_PLAYBACK`                 | Mode maintien pendant une alarme sans suivi (géorepérage, filet) et pendant le banc d'essai.                          |
| `POST_NOTIFICATIONS`                                | Android 13+ : notification de trajet, notification et écran d'alarme.                                                 |
| `USE_FULL_SCREEN_INTENT`                            | Écran d'alarme au-dessus du verrouillage. Accès spécial sur Android 14+.                                              |
| `SCHEDULE_EXACT_ALARM`                              | Filet `setAlarmClock`. Accès spécial « Alarmes et rappels » sur Android 12+, refusé par défaut sur Android 14+.       |
| `RECEIVE_BOOT_COMPLETED`                            | Réarmer filet et géorepérage après un redémarrage pendant un trajet.                                                  |
| `VIBRATE`                                           | Vibration de l'alarme.                                                                                                |
| `WAKE_LOCK`                                         | Verrou partiel pendant l'alarme : les étapes d'escalade ne doivent pas attendre le réveil du processeur.              |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`              | Boîte de dialogue système « toujours exécuter en arrière-plan ». Usage à justifier auprès de Google Play.             |

Option non activée : `USE_EXACT_ALARM` (Android 13+, accordée d'office, ne demande rien à l'utilisateur) est réservée par Google Play aux apps dont l'alarme est la fonction principale. Somnibus pourrait y prétendre ; à décider avant publication.

### `NativePermissionKind` sur Android

| Kind                  | `getPermissionStatus`                                                              | `requestPermission`                                                                                                                | `openPermissionSettings`                       |
| --------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `locationForeground`  | Via `appContext.permissions` (FINE + COARSE) ; `notDetermined` si jamais demandée. | Dialogue système.                                                                                                                  | Détails de l'app.                              |
| `locationAlways`      | `ACCESS_BACKGROUND_LOCATION` (Android 10+), sinon comme `locationForeground`.      | Seulement si la localisation « pendant l'utilisation » est accordée (sinon renvoie le statut) ; Android 11+ ouvre l'écran système. | Détails de l'app.                              |
| `notifications`       | `POST_NOTIFICATIONS` sur 13+, sinon `areNotificationsEnabled()`.                   | Dialogue sur 13+, sinon réglages de notification de l'app.                                                                         | `ACTION_APP_NOTIFICATION_SETTINGS`.            |
| `alarms`              | `notApplicable` (AlarmKit, iOS).                                                   | `notApplicable`.                                                                                                                   | Détails de l'app.                              |
| `fullScreenIntent`    | `notApplicable` avant 14, sinon `canUseFullScreenIntent()`.                        | Ouvre `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT`, résout au retour.                                                                | Idem.                                          |
| `exactAlarm`          | `notApplicable` avant 12, sinon `canScheduleExactAlarms()`.                        | Ouvre `ACTION_REQUEST_SCHEDULE_EXACT_ALARM`, résout au retour.                                                                     | Idem.                                          |
| `batteryOptimization` | `isIgnoringBatteryOptimizations()`.                                                | Dialogue `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, résout au retour.                                                          | Écran fabricant (ci-dessous), repli générique. |

Pour les accès spéciaux, la promesse de `requestPermission` est résolue quand l'activité React revient au premier plan, avec le statut relu. `openPermissionSettings` rejette `ERR_SETTINGS_UNAVAILABLE` si aucun écran ne s'ouvre.

`getDeviceInfo` rend `{ platform: 'android', osVersion: Build.VERSION.RELEASE, manufacturer: Build.MANUFACTURER en minuscules, model: Build.MODEL }`.

## Samsung et OnePlus

Les deux surcouches tuent les apps en arrière-plan plus agressivement qu'Android standard, même avec un service au premier plan.

Samsung (One UI) : l'app doit être en « Non restreinte » (Paramètres > Applications > Somnibus > Batterie) et idéalement dans « Applications jamais en veille » (Maintenance de l'appareil > Batterie > Limites d'utilisation en arrière-plan). Samsung retire parfois l'app de cette liste quand on change son optimisation de batterie, et l'option « Mettre en veille les applications non utilisées » peut la remettre en veille après quelques jours. `openPermissionSettings('batteryOptimization')` essaie dans l'ordre :

1. `Intent("com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY")`, paquet `com.samsung.android.lool`, extra `activity_type = 2` (liste « jamais en veille », action publiée par Samsung) ;
2. `com.samsung.android.lool/com.samsung.android.sm.battery.ui.BatteryActivity` ;
3. `com.samsung.android.sm/com.samsung.android.sm.ui.battery.BatteryActivity` (anciennes versions) ;
4. `Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`, puis les détails de l'app.

Sur One UI 8 / Android 16, les intents Samsung n'ont pas été vérifiés : c'est un point de test.

OnePlus 7 (OxygenOS 12, base ColorOS) : optimisation de batterie à désactiver, et « Autoriser l'activité en arrière-plan » dans Applications > Somnibus > Utilisation de la batterie. Candidats : `Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`, puis `com.oneplus.security/com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity` (lancement en chaîne, peut ne plus exister sous OxygenOS 12), puis les détails de l'app. Verrouiller l'app dans les récents (icône cadenas) aide aussi.

Samsung Android 14+ : les notifications de service peuvent être balayées ; la nôtre se republie. Android 16 apporte les « Live Updates » (Now Bar chez Samsung) : pas encore utilisées.

## Tests à faire sur appareil

Préparation commune : build debug de la CI, `adb logcat -s SomnibusTripService SomnibusAlarmEngine SomnibusAudioRoute SomnibusSound SomnibusVibration SomnibusGeofenceRx SomnibusTripController`.

### Sur les deux appareils

1. Permissions : parcours complet `locationForeground`, `locationAlways`, `notifications`, `fullScreenIntent` (Samsung), `exactAlarm`, `batteryOptimization` ; vérifier les statuts avant et après, et le retour de promesse après passage par les réglages.
2. Refus de la position précise (approximative seule) : `locationForeground` doit valoir `denied`.
3. Démarrage d'un trajet : notification persistante présente avec ligne, arrêt de réveil, arrêts restants ; `updateTripStatus` la met à jour ; « Arrêter » arrête tout et JS reçoit `serviceStopped`.
4. Positions écran éteint pendant 20 min dans le métro : cadence, précision, `source`, événements `locationUnavailable` sous terre (journal de trajet).
5. Alarme app au premier plan : écran JS seul, heads-up avec « Je suis réveillé », pas d'`AlarmActivity`.
6. Alarme écran verrouillé et éteint : l'écran s'allume, `AlarmActivity` apparaît au-dessus du verrouillage, bouton accessible avec TalkBack et en taille de police maximale ; le bouton arrête son et vibration ; JS reçoit `stopped`.
7. Escalade : `stepReached` aux bons instants, changement de volume et de motif, sans coupure audible entre deux étapes de même son.
8. Mode écouteurs : jack ou USB-C débranché pendant l'alarme, puis Bluetooth éteint pendant l'alarme : zéro son dans le haut-parleur (écouter attentivement), vibration de repli immédiate, `headphonesLost` émis ; rebrancher ne refait pas sonner.
9. Mode écouteurs sans écouteurs au départ : vibration seule, aucun son.
10. Route `any` en mode silencieux et Ne pas déranger : le son d'alarme passe ; volume « Alarme » à zéro : vérifier ce qu'on entend.
11. Vibration : motifs `shortPulses`, `longPulses`, `crescendo`, `heartbeat` ; sur le OnePlus 7, vérifier si `hasAmplitudeControl()` est vrai (le crescendo devient tout-ou-rien sinon).
12. Géorepérage sans JS : démarrer un trajet avec « Toujours autoriser », forcer la mort du processus (`adb shell am kill com.maxencepzt.somnibus` — pas « Forcer l'arrêt »), entrer dans la zone : alarme native, `AlarmActivity`, puis à l'ouverture de l'app `getActiveTrip().alarming === true`.
13. Contrôle de distance sans « Toujours autoriser » : même scénario app en arrière-plan (processus vivant, JS gelé impossible à simuler : vérifier au moins le délai de 20 s en coupant la logique JS en debug).
14. Relance `START_STICKY` : `adb shell am kill` pendant un trajet, vérifier que le service et la notification reviennent (et sur Android 16 ce qui se passe sans « Toujours autoriser »).
15. Filet : `scheduleSafetyNet` à +2 min, écran éteint, téléphone en Doze (`adb shell dumpsys deviceidle force-idle`) : l'alarme sonne à l'heure ; `cancelSafetyNet` l'annule ; refus de l'accès « Alarmes et rappels » : rejet `ERR_EXACT_ALARM_DENIED`.
16. Redémarrage pendant un trajet : filet et géorepérage réarmés.
17. Banc d'essai : délai de 10 s, écran verrouillé, téléphone en poche ; l'alarme démarre et s'arrête seule après `durationMs`.
18. `getMediaVolume` et `getAudioRoute` (filaire, Bluetooth, aucun) ; `onAudioRouteChange` à chaque branchement.
19. Notification de service balayée (Samsung) : elle revient.

### Samsung (Android 16, One UI 8)

- Accès plein écran : vérifier l'état par défaut après installation, refuser puis demander ; sans l'accès, l'alarme doit arriver en heads-up.
- `SCHEDULE_EXACT_ALARM` est refusée par défaut sur Android 14+ : vérifier le parcours de demande.
- Intents batterie Samsung : lequel s'ouvre réellement sur One UI 8.
- App absente de « jamais en veille », écran éteint 45 min : le service survit-il ?
- Mise en veille profonde (« Deep sleeping apps ») : vérifier qu'une app en veille profonde ne reçoit pas le géorepérage, et documenter.
- Mode « Économie d'énergie » activé : cadence des positions.

### OnePlus 7 (Android 12, OxygenOS 12)

- Pas de `POST_NOTIFICATIONS` (Android 12) : statut `notifications` selon `areNotificationsEnabled()`.
- Pas d'accès plein écran à demander (`notApplicable`) : l'intent plein écran doit marcher d'office.
- `SCHEDULE_EXACT_ALARM` accordée par défaut sur Android 12 : vérifier `exactAlarm` = `granted`.
- Optimisation de batterie active vs désactivée : survie du service écran éteint 45 min, et après balayage dans les récents.
- Intents OnePlus : écran ouvert par `openPermissionSettings('batteryOptimization')`.
- `hasAmplitudeControl()` et rendu des motifs.

## Points incertains

- Android 14+ et la relance `START_STICKY` d'un service de type `location` sans « Toujours autoriser » : refus probable, géré par le repli `mediaPlayback` puis arrêt. À observer sur le Samsung.
- `foregroundServiceType="mediaPlayback"` pour une alarme sans musique : techniquement accepté, mais Google Play pourrait contester ce type. Alternative : `shortService` (3 min max, Android 14+) ou `systemExempted` (réservé, notamment aux apps d'alarme avec l'accès alarmes exactes).
- Détection des écouteurs : un DAC USB est compté comme écouteur ; des écouteurs Bluetooth connectés en SCO seul ne le sont pas. L'écouteur de routage MediaPlayer pourrait signaler un faux haut-parleur au démarrage sur certains appareils (repli en vibration, sans danger).
- Source `gps` / `network` déduite de la précision avec Fused : heuristique.
- `ACTION_AUDIO_BECOMING_NOISY` déclare la perte avant que `getDevices` ne la voie ; un changement d'appareil Bluetooth (passage d'un casque à un autre) peut couper le son définitivement pour l'alarme en cours. C'est voulu (côté sûr).
- Après un acquittement natif sans JS, le trajet est terminé par le natif ; si JS revient avant la fin de l'alarme, c'est le domaine qui décide comme d'habitude.
