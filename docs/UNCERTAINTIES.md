# Ce qui reste incertain ou non testé

Rien de ce projet n'a tourné sur un téléphone. Ce qui suit est vérifié uniquement par les tests automatisés, la compilation en CI et la relecture. Les points sont classés par impact sur la promesse de l'app : te réveiller avant ton arrêt.

Légende : **testé** (tests automatisés ou CI), **compilé** (build CI vert, jamais exécuté), **supposé** (documentation ou pratique courante, non vérifié), **inconnu** (personne ne sait sans essai sur appareil).

## Ce qui est vérifié

- Logique métier (planification, déclenchement, programme d'alarme, machine à états, favoris) et couche application : **testé** (744 tests au total dans le projet, couverture domaine + application ≈ 99,6 % des instructions, 100 % des lignes).
- Script GTFS : **testé** sur un mini GTFS fabriqué à la main. Jamais lancé sur le vrai flux IDFM.
- Module Swift : **compilé** (build simulateur iOS non signé en CI, Xcode du runner `macos-26`), version finale incluse.
- Module Kotlin : **compilé** (`assembleDebug` arm64 en CI), version finale incluse ; l'APK de debug est un artefact du run.
- Config plugins : **testé** par `expo prebuild` dans des copies temporaires (Info.plist, manifeste, sons, idempotence).
- Écrans : **testé** au rendu, à l'accessibilité de base et sur les parcours principaux (vraies routes expo-router, services réels avec faux adaptateurs). Jamais affichés sur un vrai écran.
- Chaque étape (données, métier, iOS, Android, intégration) a été relue par un agent `reviewer` dédié, et ses constats corrigés. Les dernières corrections d'interface n'ont pas eu de seconde relecture.

## 1. Vibration iOS écran verrouillé : inconnu, priorité absolue

Core Haptics s'arrête en arrière-plan, c'est documenté. Les remplaçants sont tous à essayer sur l'iPhone 14 :

| Pilote                                             | Statut  | Risque                                                                                                                                                                                         |
| -------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `systemSound` (`kSystemSoundID_Vibrate` enchaînés) | inconnu | Aucune source fiable ne dit que ça vibre écran verrouillé, même avec une session audio active. Les retours en ligne se contredisent.                                                           |
| `alarmKit` (alarme système quasi muette)           | inconnu | Vibre-t-elle avec un son silencieux ? Coupe-t-elle le son des écouteurs ? Retiré du mode `auto` sauf dernière étape.                                                                           |
| `notification` (notifications locales rapprochées) | inconnu | Une notification au son silencieux vibre-t-elle ? Sans l'entitlement Time Sensitive (disponibilité avec un compte gratuit inconnue), elles ne passent pas les Concentrations, Sommeil compris. |
| `coreHaptics`                                      | supposé | Premier plan uniquement.                                                                                                                                                                       |

Si aucun pilote ne vibre écran verrouillé, la vibration iOS en arrière-plan ne reposera que sur l'alarme de secours AlarmKit, et le mode « vibration seule » ne sera pas fiable sur iOS. Le banc d'essai (`TESTING.md`, phase 1) sert exactement à trancher ça. Tableau de résultats : [`ios-vibration.md`](ios-vibration.md#résultats).

## 2. Déclenchement sous terre : inconnu, à calibrer

- Précision et fréquence des positions réseau dans le métro parisien : aucune mesure. Les seuils actuels sont des estimations :
  - rayon de zone : 400 m en métro, 800 m en RER ;
  - précision au-delà de laquelle une position ne déclenche pas seule : 1 500 m ;
  - écart maximal au tracé : 1 000 m ;
  - vitesses maximales plausibles : 25 m/s en métro, 45 m/s en RER.
- Le journal de trajet exportable est là pour les régler avec de vrais trajets.
- Risque de réveil trop tard : si les positions sont trop rares ou trop imprécises, le déclenchement repose sur le filet temporel.

## 3. Filet temporel : supposé

- Temps de parcours médians issus du GTFS théorique : un train arrêté en tunnel décale tout. Le filet sonne alors trop tôt, ce qui est le bon côté de l'erreur.
- Attente sur le quai : l'heure estimée part du lancement du trajet, le filet peut sonner tôt tant qu'aucune station n'est détectée.
- Missions directes du RER : les temps de la desserte omnibus sont ramenés à ceux de la mission rapide fréquente. Le filet sonne 15 à 25 % plus tôt pour un omnibus. C'est voulu, à confirmer à l'usage.
- iOS 27 : l'alarme AlarmKit suit le volume « Alarmes et minuteurs », que l'app ne peut ni lire ni régler. Si ce volume est bas, le filet est discret.
- Par où sort l'alarme AlarmKit quand des écouteurs sont branchés : inconnu.

## 4. App tuée : partiellement supposé

- iOS, app tuée par le système : relance par `CLMonitor` à l'entrée dans la zone documentée par Apple. Délai inconnu (souvent des dizaines de secondes). Des développeurs signalent des événements manqués depuis iOS 18. Exige la localisation « Toujours ».
- iOS, app balayée par l'utilisateur : pas de relance attendue. Seule l'alarme AlarmKit sonne.
- Reprise de `CLBackgroundActivitySession` après une relance en arrière-plan : supposée.
- Android 14+ : relance `START_STICKY` d'un service de type `location` sans « Toujours autoriser » probablement refusée, avec repli documenté. À observer sur le Samsung.
- Samsung « applications en veille profonde » et OnePlus « lancement automatique » : peuvent bloquer géorepérage et filet processus mort. Les écrans de réglage ouverts par l'app (intents Samsung, OxygenOS, ColorOS) viennent de la pratique communautaire, non vérifiés sur One UI 8 ni OxygenOS 12.

## 5. Son dans les écouteurs : supposé

- Fuite au débranchement : iOS joue les sons « écouteurs » avec `AVPlayer`, que le système met en pause au débranchement. Android vérifie la sortie réellement utilisée juste après le démarrage. Aucune des deux ne garantit zéro milliseconde de son dans le haut-parleur : à mesurer (essais dans `ios-native.md` et `android-native.md`).
- iOS, autre app audio active (Spotify) : on tente une session exclusive, puis mixée avec atténuation, puis vibration. Le comportement réel écran verrouillé est inconnu. La musique peut rester atténuée jusqu'à la fin du trajet.
- Enceinte Bluetooth : vue comme des écouteurs sur les deux plateformes. iOS ne fait pas la différence.
- Android : casque Bluetooth en SCO seul non compté comme écouteur ; DAC USB compté.

## 6. Android : compilé, jamais exécuté

- Types de service au premier plan pendant une alarme sans suivi : `systemExempted` (Android 14+, avec l'accès aux alarmes exactes), sinon `mediaPlayback`. Acceptables techniquement ; Google Play pourrait les contester si l'app y était publiée.
- `hasAmplitudeControl()` sur le OnePlus 7 : inconnu, le crescendo peut devenir tout-ou-rien.
- Doublon entre l'écran d'alarme JS et `AlarmActivity` : géré (notification silencieuse au premier plan), à vérifier.

## 7. Interface : jamais vue sur appareil

- VoiceOver et TalkBack : rôles et libellés testés, parcours réels non faits (double-tap sur « Arrêter le trajet », annonce de l'alarme coupée ou non par le changement d'écran, double annonce possible du compteur sur TalkBack).
- Très grandes polices (AX5, 200 %) : mises en page prévues, non vérifiées.
- Live Activity iOS : pas encore livrée. L'écran verrouillé iOS n'affiche rien pendant le trajet, sauf la notification d'alarme native.

## 8. Données : à vérifier au premier passage du script

- Tri de `stop_times.txt` par voyage : supposé, avec repli automatique s'il ne l'est pas.
- Format des identifiants de gares (`parent_station`) du vrai GTFS : inconnu. S'il diffère de la fixture, les favoris créés sur le réseau de démonstration ne seront plus reconnus.
- Licence : data.gouv.fr indique « non spécifiée », d'autres sources la Licence Mobilités ou l'ODbL. Choix provisoire : Licence Mobilités. À vérifier avant toute diffusion publique.
- Lignes en boucle : les dessertes qui repassent par une même gare sont écartées (surtout des bus).

## 9. Compte Apple gratuit

- Rien d'utilisé n'exige un compte payant : modes d'arrière-plan, AlarmKit, notifications locales, Core Haptics.
- Entitlement Time Sensitive : disponibilité inconnue avec un compte gratuit, donc désactivé par défaut (option du plugin).
- L'app expire au bout de 7 jours : réinstaller depuis Xcode.
