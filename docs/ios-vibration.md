# Vibration sur iOS : approches et protocole de test

Faire vibrer un iPhone écran verrouillé, téléphone en poche, sans son dans le haut-parleur : c'est l'inconnue principale de Somnibus sur iOS. Aucune API publique ne le garantit. Le module propose donc quatre pilotes interchangeables derrière le protocole `VibrationDriver` (`start(spec, context)`, `stop()`), une stratégie de choix, et un banc d'essai pour mesurer ce qui marche vraiment sur l'iPhone 14 sous iOS 27.

## Les quatre pilotes

### `coreHaptics` (CoreHapticsDriver)

- Ce qu'il fait : transforme le motif en événements `hapticContinuous` (un par segment non nul, découpé par tranches de 30 s), intensité = amplitude × intensité, netteté 0,5. Boucle avec `CHHapticAdvancedPatternPlayer`, `loopEnd` fixé à la durée totale pour garder la pause finale.
- Ce qu'on en attend : le motif exact, avec les nuances d'intensité. C'est le pilote des aperçus.
- Limites connues : iOS arrête le moteur haptique quand l'app quitte le premier plan. Il ne sert donc à rien écran verrouillé. Le moteur est relancé s'il est réinitialisé par le système.

### `systemSound` (SystemSoundDriver)

- Ce qu'il fait : `AudioServicesPlaySystemSoundWithCompletion(kSystemSoundID_Vibrate)`. Pendant un segment d'amplitude effective ≥ 0,15, il relance une vibration dès que la précédente se termine ; pendant une pause, il attend. Un chien de garde à 0,55 s continue le motif si iOS n'appelle pas la complétion.
- Ce qu'on en attend : une vibration en tout-ou-rien (~0,4 s par impulsion, pas d'intensité) qui suit grossièrement le rythme du motif, y compris en arrière-plan si iOS l'autorise pour une app active (localisation ou audio).
- Limites connues : aucune source fiable ne confirme que ces vibrations passent app en arrière-plan ou écran verrouillé ; les retours de développeurs se contredisent. Les réglages de l'utilisateur comptent probablement (Sons et vibrations > « Haptique » en mode silencieux / sonnerie). Pas de contrôle d'intensité : `heartbeat` et `crescendo` deviennent des rafales identiques.

### `notification` (NotificationDriver)

- Ce qu'il fait : programme des notifications locales à intervalle régulier (durée du motif bornée à 2..5 s), par lots de 24, complétés tant que l'app tourne. Son `silence.wav` pour ne rien faire sortir du haut-parleur, `interruptionLevel = .timeSensitive`, même fil de discussion. Toutes sont retirées à l'arrêt.
- Ce qu'on en attend : une vibration système par notification, écran verrouillé, même si l'app est suspendue entre deux livraisons.
- Limites connues :
  - il faut l'autorisation des notifications ;
  - on ne sait pas si iOS vibre pour une notification dont le son est silencieux (il vibre normalement « avec » le son d'alerte) ;
  - `.timeSensitive` exige l'entitlement « Time Sensitive Notifications ». Sans lui, iOS rétrograde en `.active` sans erreur : les notifications ne traversent pas un mode Concentration (Sommeil notamment). L'entitlement n'est pas activé par défaut parce que sa disponibilité avec un compte gratuit n'est pas vérifiée (voir ios-native.md) ;
  - iOS regroupe et peut limiter les notifications rapprochées d'une même app ; 64 notifications en attente au maximum ;
  - la bannière s'affiche à chaque fois (nuisance visuelle acceptable pour une alarme).

### `alarmKit` (AlarmKitDriver)

- Ce qu'il fait : programme une alarme AlarmKit à date fixe dans 3 s (une date plus proche risquerait d'être déjà passée à l'arrivée chez le démon AlarmKit), avec `silence.wav` comme son et le titre du programme. Elle reste une seule alarme tant qu'elle sonne ; les changements de motif sont ignorés. Si l'utilisateur l'arrête depuis l'interface système, toute l'alarme Somnibus s'arrête (`onAlarmEvent({ type: 'stopped' })`).
- Ce qu'on en attend : la vibration d'une vraie alarme, garantie par le système écran verrouillé, en mode silencieux et en Concentration, avec l'alerte plein écran et un bouton d'arrêt.
- Limites connues :
  - motif non maîtrisé (vibration d'alarme système) ;
  - il faut l'autorisation AlarmKit ;
  - on ne sait pas si AlarmKit vibre avec un son silencieux, ni si une alarme AlarmKit interrompt la session audio de l'app (donc le son dans les écouteurs) ;
  - le volume est celui « Alarmes et minuteurs » d'iOS 27, hors de portée de l'app (sans effet ici puisque le son est du silence).

## Stratégie de choix

`VibrationStrategy` choisit à chaque étape d'alarme et à chaque passage premier plan ↔ arrière-plan :

| Préférence (`setPreferredVibrationDrivers`) | Premier plan                                                               | Arrière-plan / écran verrouillé                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `['auto']` (défaut)                         | coreHaptics (systemSound si pas de haptique)                               | systemSound ; à la **dernière étape** seulement et si aucun son `headphones` ne joue : + alarmKit, ou + notification si AlarmKit n'est pas autorisé |
| liste explicite                             | premier pilote utilisable de la liste ; alarmKit seulement si rien d'autre | premier pilote utilisable (coreHaptics ignoré) + alarmKit s'il est dans la liste (remplacé par notification s'il est refusé)                        |
| pilote forcé (banc d'essai)                 | ce pilote                                                                  | ce pilote                                                                                                                                           |

« Utilisable » tient compte des autorisations : `notification` exige l'autorisation des notifications (relue au démarrage, au retour au premier plan et après chaque demande), `alarmKit` l'autorisation AlarmKit. Tant que le banc d'essai n'a pas montré qu'une alarme AlarmKit silencieuse vibre sans couper le son dans les écouteurs, `auto` ne l'utilise qu'en dernier recours.

La préférence est persistée (`UserDefaults`). Une liste inutilisable dans l'état courant (par exemple `['coreHaptics']` écran verrouillé) retombe sur `auto`. `getAvailableVibrationDrivers()` renvoie `['auto', 'coreHaptics', 'systemSound', 'notification', 'alarmKit']` (coreHaptics absent si le matériel ne le gère pas), indépendamment des autorisations.

## Protocole de test sur l'iPhone 14

Avant de commencer :

- noter les réglages : Sons et vibrations > Haptique (« Toujours », « En mode silencieux seulement », etc.), position du mode silencieux, Concentration active ou non ;
- autoriser localisation (« Pendant l'utilisation » suffit pour le banc), notifications et alarmes ;
- ouvrir Console.app sur le Mac, filtre `com.somnibus.native`, catégories `bench` et `vibration` : elles indiquent le maintien en vie utilisé et les pilotes actifs ;
- programme d'essai : motif `shortPulses`, intensité 1, sans son, `durationMs` 30 s.

Pour chaque pilote, faire les quatre situations ci-dessous avec `runBenchTest({ delayMs: 10000, durationMs: 30000, driver, program })` :

1. **Écran allumé, app au premier plan** : ne pas toucher au téléphone.
2. **Écran verrouillé, sur la table** : verrouiller pendant le délai de 10 s.
3. **Écran verrouillé, en poche** : verrouiller, mettre le téléphone dans une poche de pantalon, assis.
4. **Écran verrouillé, mode silencieux + Concentration Sommeil** : même chose avec ces deux réglages.

Puis, pour les pilotes qui vibrent en situation 2 :

5. **Maintien en vie audio au lieu de la localisation** : retirer l'autorisation de localisation et refaire la situation 2 (le banc bascule sur la session audio silencieuse ; vérifier dans la Console).
6. **Avec un son dans les écouteurs** : programme avec son `headphones` + vibration, AirPods en place ; noter si le son continue quand la vibration démarre (en particulier avec `alarmKit`).
7. **Durée** : `durationMs` 5 min, écran verrouillé ; noter si la vibration s'arrête avant la fin.

Pour chaque essai, noter : vibre / ne vibre pas, délai avant la première vibration, régularité (motif reconnaissable ?), arrêt à la fin, son parasite, affichage à l'écran.

## Résultats

À remplir après les essais (iPhone 14, iOS 27.x, date, réglage Haptique).

| Pilote       | 1. premier plan | 2. verrouillé, table | 3. verrouillé, poche | 4. silencieux + Sommeil | 5. maintien audio | 6. son écouteurs | 7. 5 min | Remarques |
| ------------ | --------------- | -------------------- | -------------------- | ----------------------- | ----------------- | ---------------- | -------- | --------- |
| coreHaptics  |                 |                      |                      |                         |                   |                  |          |           |
| systemSound  |                 |                      |                      |                         |                   |                  |          |           |
| notification |                 |                      |                      |                         |                   |                  |          |           |
| alarmKit     |                 |                      |                      |                         |                   |                  |          |           |
| auto         |                 |                      |                      |                         |                   |                  |          |           |

Selon les résultats, régler la préférence par défaut (`setPreferredVibrationDrivers`) et, si besoin, la règle `auto` de `VibrationStrategy`.
