# Protocole de test en conditions réelles

Ce protocole se déroule à travers l'app elle-même. Les tests bas niveau du module natif (appels directs, logs) sont dans [`docs/ios-native.md`](docs/ios-native.md#tests-à-faire-sur-liphone-14), [`docs/ios-vibration.md`](docs/ios-vibration.md) et [`docs/android-native.md`](docs/android-native.md#tests-à-faire-sur-appareil).

L'ordre compte : chaque phase élimine une cause d'échec avant la suivante. Ne descends pas dans le métro avant d'avoir validé le banc d'essai écran verrouillé.

## Préparation (une fois par appareil)

- Build **Release** installé (voir README) : un build Debug dépend du Mac et ne marchera pas sous terre.
- Données complètes générées (`npm run gtfs`), sinon seuls le métro 1 et le RER B existent. L'accueil affiche un bandeau « Réseau de démonstration » tant que c'est le cas.
- Onboarding fait en acceptant tout, y compris la localisation « Toujours » ; sur Samsung, Somnibus dans « Applications jamais en veille » ; sur OnePlus, « Ne pas optimiser ».
- Volumes : média à mi-course. iOS 27 : Réglages > Sons et vibrations > « Alarmes et minuteurs » réglé à un niveau audible (c'est ce volume que suit l'alarme de secours AlarmKit, l'app ne peut pas le lire).
- Écouteurs à disposition : Bluetooth (AirPods ou autres) et, si possible, filaires.
- Réglages > Développeur > Journal des trajets : vider le journal avant une session de tests.

Après chaque trajet de test, exporte le journal (Réglages > Développeur > Journal des trajets > Partager) et garde-le : c'est lui qui servira à régler le rayon de zone et les seuils de précision.

## Phase 1 : banc d'essai (au bureau)

Réglages > Développeur > Banc d'essai, délai 10 s.

| #   | Test                                         | Comment                                                     | Attendu                                                                                   |
| --- | -------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1.1 | Chaque pilote de vibration, écran allumé     | Lancer, ne pas toucher                                      | Vibre après 10 s                                                                          |
| 1.2 | Chaque pilote, écran verrouillé sur la table | Lancer, verrouiller tout de suite                           | **iOS : c'est le test clé.** Noter quel pilote vibre (tableau de `docs/ios-vibration.md`) |
| 1.3 | Chaque pilote, verrouillé, en poche          | Lancer, verrouiller, poche de pantalon                      | Vibration perceptible                                                                     |
| 1.4 | Son écouteurs                                | AirPods en place, lancer, verrouiller                       | Son dans les AirPods uniquement                                                           |
| 1.5 | Son écouteurs, débranchement                 | Pendant le son, ranger les AirPods dans le boîtier          | **Aucun son dans le haut-parleur**, vibration immédiate                                   |
| 1.6 | Son écouteurs sans écouteurs                 | Lancer sans écouteurs                                       | Vibration seule, aucun son                                                                |
| 1.7 | Programme complet + escalade                 | Lancer, verrouiller, ne pas réagir 70 s                     | Intensification vers 30 s puis 60 s                                                       |
| 1.8 | Alarme de secours                            | Réglages > Alarme > Tester l'alarme de secours, verrouiller | iOS : alerte AlarmKit au volume « Alarmes et minuteurs ». Android : alarme plein écran    |
| 1.9 | Alarme de secours, mode silencieux           | Même test, interrupteur silencieux activé (iOS)             | Sonne quand même                                                                          |

Sur iOS, si aucun pilote ne vibre en 1.2, la vibration en arrière-plan ne repose plus que sur l'alarme système : note-le, c'est l'information la plus importante de toute la campagne.

## Phase 2 : trajet simulé (au bureau)

Réglages > Développeur > Trajet simulé activé, puis lancer un trajet sur le métro 1 (Nation → La Défense, réveil 1 arrêt avant). La position est rejouée en accéléré (une minute de trajet par seconde environ, une position sur quatre perdue).

| #   | Test                     | Attendu                                                                                                   |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| 2.1 | Écran du trajet en cours | Compteur d'arrêts qui descend, frise qui avance, mention « trajet simulé »                                |
| 2.2 | Verrouiller l'écran      | iOS : (Live Activity pas encore livrée). Android : notification persistante mise à jour à chaque gare     |
| 2.3 | Alarme                   | Se déclenche à l'approche d'Esplanade de la Défense ; écran d'alarme lisible d'un coup d'œil              |
| 2.4 | « Je suis réveillé »     | Coupe son et vibration immédiatement, retour à l'accueil                                                  |
| 2.5 | Arrêter le trajet        | Appui maintenu 1 s nécessaire ; tout s'arrête (plus de notification, plus d'alarme de secours programmée) |
| 2.6 | Annuler au démarrage     | Le bandeau « Annuler » des 5 premières secondes arrête le trajet                                          |

Désactiver le trajet simulé avant la suite.

## Phase 3 : en surface (bus, tram, ou à pied le long d'une ligne)

Choisir un trajet court en surface (tram, bus avec `--modes bus`, ou marcher le long d'une ligne de métro aérienne : ligne 2 ou 6).

| #   | Test                                        | Attendu                                                |
| --- | ------------------------------------------- | ------------------------------------------------------ |
| 3.1 | Trajet écran verrouillé, téléphone en poche | Alarme avant l'arrêt choisi, vibration perçue en poche |
| 3.2 | Même trajet, mode son + écouteurs           | Son dans les écouteurs                                 |
| 3.3 | Pendant l'alarme, retirer les écouteurs     | Aucun son au haut-parleur, bascule en vibration        |
| 3.4 | Journal                                     | Positions régulières, source « gps », précision < 50 m |

## Phase 4 : métro souterrain

Ligne entièrement souterraine (métro 1 entre Châtelet et Charles de Gaulle – Étoile, par exemple). Garder un œil sur les stations : le but est de mesurer, pas de dormir.

| #   | Test                                                                                                         | Attendu / à noter                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| 4.1 | Trajet de 6 à 8 stations, écran verrouillé, en poche, vibration                                              | Station où l'alarme part (cible : 1 arrêt avant). **Noter si elle part trop tôt, à l'heure ou trop tard** |
| 4.2 | Même trajet, son dans les écouteurs                                                                          | Son dans les écouteurs, pas au haut-parleur                                                               |
| 4.3 | Débrancher les écouteurs pendant l'alarme, dans la rame                                                      | Aucun son dans la rame, vibration                                                                         |
| 4.4 | Réveil 2 puis 3 arrêts avant                                                                                 | Décalage cohérent                                                                                         |
| 4.5 | Journal                                                                                                      | Fréquence et précision des positions sous terre, source « network », trous éventuels entre stations       |
| 4.6 | Trajet où tu ignores l'alarme 70 s                                                                           | Escalade                                                                                                  |
| 4.7 | Filet temporel : trajet avec réveil sur une station en fin de ligne, téléphone en mode avion après le départ | Sans position, l'alarme part quand même vers l'heure estimée (filet JS) puis, au pire, l'alarme système   |

Rapporter pour 4.1 : ligne, station de départ, arrêt de réveil attendu, station où l'alarme est réellement partie, déclencheur (dans le journal : `zone`, `progress`, `safetyNet`, `nativeGeofence`, `nativeSafetyNet`).

## Phase 5 : app tuée

| #   | Test                                                                                                                 | Attendu                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 5.1 | iOS : trajet lancé depuis Xcode (Debug), puis Stop dans Xcode (processus tué sans balayage), marcher jusqu'à la zone | iOS relance l'app (Console : « Relance par iOS »), alarme native ; noter le délai             |
| 5.2 | iOS : trajet lancé, app balayée dans le sélecteur                                                                    | Pas de relance attendue. **Seule l'alarme de secours sonne**, à l'heure estimée + marge       |
| 5.3 | Android : trajet lancé, `adb shell am kill com.maxencepzt.somnibus`, entrer dans la zone                             | Alarme native plein écran ; à la réouverture, l'app affiche l'alarme en cours                 |
| 5.4 | Android : trajet lancé, app balayée dans les récents                                                                 | Samsung/OnePlus avec optimisation désactivée : le service survit. Sinon noter ce qui se passe |
| 5.5 | Redémarrer le téléphone pendant un trajet                                                                            | Android : alarme de secours réarmée. iOS : alarme AlarmKit conservée                          |
| 5.6 | Révoquer la localisation pendant un trajet (Réglages)                                                                | L'app le signale ; l'alarme de secours reste programmée                                       |

## Spécificités par appareil

### iPhone 14 (iOS 27)

- Phase 1.2 avec les quatre pilotes et le mode `auto`, en remplissant le tableau de `docs/ios-vibration.md`. C'est la priorité.
- Vérifier, avec des écouteurs, si l'alarme AlarmKit (pilote `alarmKit` ou alarme de secours) coupe le son qui joue dans les écouteurs.
- Vérifier par où sort l'alarme de secours quand des écouteurs sont branchés.
- Concentration « Sommeil » active : refaire 1.2 et 1.8.
- VoiceOver : parcours complet (lancer un favori, alarme, « Je suis réveillé » au double-tap, « Arrêter le trajet » via l'action d'accessibilité).
- Taille de texte maximale (AX5) : accueil, récapitulatif, trajet en cours, alarme.

### Samsung récent (Android 16, One UI 8)

- Accès « plein écran » et « Alarmes et rappels » : refusés par défaut, vérifier le parcours de l'onboarding.
- Sans « jamais en veille », écran éteint 45 min : le service survit-il ? Puis avec.
- Notification persistante balayée : elle revient.
- TalkBack sur l'écran d'alarme natif (`AlarmActivity`) écran verrouillé.

### OnePlus 7 (Android 12, OxygenOS 12)

- Motifs de vibration : le crescendo est-il perceptible (contrôle d'amplitude) ?
- Notifications et plein écran sans demande explicite (Android 12).
- Optimisation de batterie activée puis désactivée : survie du service écran éteint 45 min.

## Fiche de résultats

À copier pour chaque session.

```
Date :            Appareil / OS :            Build (commit) :
Réglages : haptique iOS =      mode silencieux =      Concentration =      volume média =      volume alarmes =
Trajet : ligne      de        vers        réveil n =     mode d'alarme =
Alarme partie à :              déclencheur (journal) :
Vibration perçue en poche : oui / non      Son écouteurs : oui / non      Fuite haut-parleur : oui / non
Escalade : oui / non      Alarme de secours : sonnée / annulée / non vérifiée
Remarques :
Journal exporté : nom du fichier
```
