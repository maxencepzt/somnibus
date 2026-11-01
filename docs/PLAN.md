# Somnibus : plan d'architecture et de réalisation

Statut : proposition, en attente de validation. Rien n'est codé.

## 1. Ce que j'ai constaté en explorant

- Le dépôt `maxencepzt/somnibus` est vide (aucun commit, privé).
- Expo SDK 58 est la dernière stable (`expo@58.0.22`, React Native 0.88, Reanimated 4.7). Le registre npm est accessible depuis le conteneur.
- Le conteneur n'a ni Android SDK ni accès à `dl.google.com` : pas de build Android ici. Java 21 et Gradle sont présents mais ne suffisent pas.
- Le portail open data d'IDFM est bloqué depuis le conteneur, ce qui confirme qu'il faut un script lancé sur ton Mac. L'API data.gouv.fr passe, en revanche : on peut s'en servir pour récupérer de vraies coordonnées de gares pour les fixtures.
- Pas de compilateur Swift. Le code iOS ne sera vérifié qu'à ta compilation, sauf si on active le job CI macOS (voir §7).

Points vérifiés en ligne qui changent la conception :

- **Vibration iOS en arrière-plan** : aucune source fiable n'établit que `AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)` vibre écran verrouillé, même avec une session audio active. Les retours sont contradictoires. Il faut donc plusieurs stratégies interchangeables et un écran pour les tester sur ton iPhone (§5).
- **Volume des alarmes iOS 27** : iOS 27 sépare le volume « Alarmes et minuteurs » du volume de sonnerie (Réglages > Sons et vibrations). Une app ne peut ni lire ni régler ce volume, et AlarmKit l'utilise. Conséquence : on ne peut que prévenir l'utilisateur et lui proposer de tester l'alarme de secours.
- **Live Activity** : Expo fournit `expo-widgets` (officiel, SDK 58) qui gère les Live Activities en composants Expo UI, sans cible SwiftUI à maintenir à la main. L'alternative est `@bacons/apple-targets` (communautaire, « highly experimental » selon son auteur) avec du SwiftUI.
- **Licence des données** : le GTFS d'IDFM est diffusé sous ODbL ou sous la Licence Mobilités selon les sources (les deux sont des licences de partage à l'identique avec attribution). Je vérifierai le texte exact sur la fiche du jeu de données au moment de l'étape données, et l'écran « À propos » affichera l'attribution « Données : Île-de-France Mobilités » avec la licence et le lien.

## 2. Principe d'architecture

Hexagonal, en trois couches :

1. **Domaine (TypeScript pur)** dans `src/domain/`. Aucun import de `react`, `react-native` ni `expo-*` (règle ESLint bloquante). Pas de `Date.now()` ni de `Math.random()` : l'heure arrive en paramètre. Tout est testé en TDD avec Jest en environnement Node.
2. **Application** dans `src/application/` (`src/app/` est réservé aux routes expo-router) : un `TripController` qui fait tourner la machine à états du domaine, exécute les commandes qu'elle produit à travers des ports (interfaces) et expose un état observable à React.
3. **Adaptateurs** : modules natifs (Swift, Kotlin) qui implémentent les ports, plus des faux adaptateurs en TS pour les tests et pour un mode « trajet simulé ».

### Qui décide quoi

Le domaine décide, le natif exécute. Concrètement, la machine à états reçoit des événements (position, tic d'horloge, changement de sortie audio, « je suis réveillé ») et renvoie des commandes déclaratives (« joue ce programme d'alarme », « programme l'alarme de secours à 8 h 42 »).

Le **programme d'alarme** est un objet calculé par le domaine : une liste d'étapes horodatées (étape 0 : vibration motif « crescendo » + son à 60 % dans les écouteurs ; étape 1 à +30 s : son à 100 % + vibration) et une règle de repli (« écouteurs perdus → vibration seule, jamais le haut-parleur »). Le natif le joue sans repasser par JS. Deux raisons :

- si le thread JS est ralenti ou suspendu, l'escalade et la vibration continuent ;
- quand les écouteurs se débranchent, le natif coupe le son dans la milliseconde. Un aller-retour vers JS laisserait fuiter un bout de sonnerie dans le haut-parleur, au milieu de la rame.

La règle reste écrite et testée côté TS. Le natif n'applique qu'un repli déjà décidé.

### Trois filets pour le déclenchement

| Niveau | Mécanisme                                                                                                                                                 | Couvre                                                                                               |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1      | Positions continues → machine à états TS → programme d'alarme                                                                                             | Cas normal, app vivante en arrière-plan                                                              |
| 2      | Géorepérage natif persistant (CLMonitor sur iOS, Geofencing API sur Android) sur l'arrêt de réveil, avec le programme d'alarme sauvegardé côté natif      | App tuée par le système : l'OS la relance à l'entrée dans la zone et le natif sonne sans attendre JS |
| 3      | Alarme système programmée (AlarmKit sur iOS, `AlarmManager.setAlarmClock` sur Android) à l'heure estimée + marge, annulée dès qu'un niveau 1 ou 2 a sonné | Tout le reste, y compris positions absentes sous terre                                               |

Le niveau 2 exige la localisation « Toujours » (iOS) ou « Toujours autoriser » (Android 10+). Avec seulement « Pendant l'utilisation », les niveaux 1 et 3 marchent, l'app le dit clairement à l'utilisateur.

## 3. Arborescence

```
somnibus/
├── (racine)                    # config Expo, outillage
├── src/
│   ├── domain/                 # TS pur, zéro dépendance RN/Expo
│   │   ├── geo/                # distance, projection sur le tracé
│   │   ├── network/            # types du réseau, requêtes (lignes, motifs, stations)
│   │   ├── planning/           # sens, arrêt de réveil, horaires estimés, échéance du filet
│   │   ├── trigger/            # politique de zone (rayon, précision, progression)
│   │   ├── alarm/              # motifs de vibration, programme d'alarme, escalade, repli
│   │   ├── trip/               # machine à états (reducer pur → état + commandes)
│   │   ├── favorites/          # modèle et règles des favoris
│   │   └── ports/              # interfaces implémentées par les adaptateurs
│   ├── app/                    # routes expo-router (écrans fins, délèguent à src/ui/screens)
│   ├── application/            # TripController, stores, bootstrap, journal de trajet
│   ├── adapters/
│   │   ├── native/             # liaisons vers modules/somnibus-native
│   │   ├── fake/               # faux ports (tests, trajet simulé)
│   │   └── storage/            # favoris et réglages (expo-sqlite/kv-store)
│   └── ui/
│       ├── theme/              # tokens : couleurs, espacements, typo, rayons, durées
│       ├── components/         # Button, BigButton, LineBadge, StationRow, Card…
│       └── screens/
├── modules/somnibus-native/    # module Expo local
│   ├── src/                    # types et liaisons TS
│   ├── ios/                    # Swift
│   └── android/                # Kotlin
├── assets/data/network.json    # généré par le script (non versionné au-delà d'un exemple)
├── scripts/gtfs/               # script Node de génération
├── fixtures/
│   ├── gtfs-mini/              # mini GTFS (txt) pour tester le script
│   └── network.fixture.json    # réseau compact (métro 1 et RER B) pour tester le domaine
├── docs/                       # PLAN, UX, ARCHITECTURE, UNCERTAINTIES
└── .claude/agents/             # sous-agents
```

Un seul paquet npm (pas de monorepo) : Expo s'en accommode mieux, et la frontière du domaine est tenue par ESLint (`no-restricted-imports`) plus un `tsconfig` dédié sans types React Native.

## 4. Interfaces partagées (à figer en étape 1)

Version de travail, les noms bougeront peut-être un peu au moment de figer.

### Réseau

```ts
type StationId = string; // StopArea IDFM, ex. "IDFM:71517"
type LineId = string; // ex. "IDFM:C01371"
type TransitMode = 'metro' | 'rer' | 'train' | 'tram' | 'bus';

interface Station {
  id: StationId;
  name: string;
  lat: number;
  lon: number;
}

interface Pattern {
  // une desserte : suite ordonnée d'arrêts
  id: string;
  directionId: 0 | 1;
  headsign: string; // « La Défense »
  stationIds: StationId[];
  segmentSeconds: number[]; // longueur = stationIds.length - 1 (médiane observée)
  tripCount: number; // poids, pour choisir la desserte la plus courante
}

interface Line {
  id: LineId;
  shortName: string;
  longName: string;
  mode: TransitMode;
  color: string;
  textColor: string;
  patterns: Pattern[];
}

interface TransitNetwork {
  schemaVersion: 1;
  generatedAt: string; // ISO
  source: { name: string; license: string; url: string; feedVersion?: string };
  stations: Record<StationId, Station>;
  lines: Line[];
}
```

Les lignes à branches (RER B, métro 13) et les missions omnibus/directes (RER, Transilien) sont la raison des `Pattern` : une ligne n'a pas « un ordre de stations par sens ».

### Planification

```ts
type Origin = { kind: 'station'; stationId: StationId } | { kind: 'position'; position: GeoPoint };

interface TripRequest {
  lineId: LineId;
  destinationId: StationId;
  origin: Origin;
  wakeStopsBefore: 1 | 2 | 3;
}

interface TripPlan {
  lineId: LineId;
  stations: StationId[];             // de l'origine à la destination, desserte la plus complète
  wakeStationId: StationId;
  destinationId: StationId;
  zone: { center: GeoPoint; radiusMeters: number };
  estimatedWakeAt: number;           // epoch ms
  safetyNetAt: number;               // epoch ms
}

type PlanError =
  | { code: 'UNKNOWN_LINE' | 'UNKNOWN_STATION' | 'SAME_STATION' }
  | { code: 'ORIGIN_TOO_FAR'; distanceMeters: number }   // → on demande la station de départ
  | { code: 'TOO_FEW_STOPS'; available: number };        // ex. 2 arrêts avant demandés, 1 seul possible

planTrip(network: TransitNetwork, req: TripRequest, now: number): Result<TripPlan, PlanError>;
```

Règles prévues :

- le sens vient de la desserte où l'origine précède la destination ;
- origine « position » : station la plus proche de la ligne, à moins de 1,5 km, sinon `ORIGIN_TOO_FAR` ;
- si plusieurs dessertes diffèrent (missions qui sautent des gares), on prend la plus complète, donc l'arrêt de réveil le plus tôt. Se réveiller une gare trop tôt vaut mieux qu'une trop tard ;
- l'échéance du filet = arrivée estimée à l'arrêt de réveil + marge, bornée pour tomber avant l'arrivée estimée à destination. Recalculée à chaque gare franchie détectée.

### Déclenchement

```ts
interface LocationFix {
  lat: number;
  lon: number;
  accuracyMeters: number;
  timestamp: number;
  source?: 'gps' | 'network' | 'unknown';
}
```

Le domaine déclenche si l'une de ces conditions est vraie :

- distance à l'arrêt de réveil ≤ rayon de zone (le rayon dépend du mode et de l'interstation, ordre de grandeur 400 m en métro, 800 m en RER) ;
- la progression projetée sur le tracé a dépassé l'arrêt de réveil (cas d'un trou de positions entre deux gares).

Les positions trop imprécises (au-delà d'un seuil) ne déclenchent pas seules mais servent à la progression. Les valeurs seront calibrées sur tes vrais trajets grâce au journal de trajet (§5).

### Alarme

```ts
type AlarmOutput = 'vibration' | 'sound' | 'soundAndVibration';

interface AlarmSettings {
  output: AlarmOutput;
  headphonesOnly: boolean;
  vibrationPatternId: VibrationPatternId;   // 'shortPulses' | 'longPulses' | 'crescendo' | 'heartbeat'
  soundId: SoundId;
  escalationDelaySeconds: number;           // 30 par défaut
}

interface VibrationPattern { id: VibrationPatternId; timingsMs: number[]; amplitudes: number[]; repeat: boolean }

interface AlarmStep {
  afterMs: number;
  sound?: { soundId: SoundId; volume: number; route: 'headphones' | 'any' };
  vibration?: { pattern: VibrationPattern; intensity: number };
}

interface AlarmProgram {
  steps: AlarmStep[];
  onHeadphonesLost: 'vibrationOnly';
  stationName: string;               // affiché sur l'écran d'alarme et la notification
}

buildAlarmProgram(settings: AlarmSettings, route: AudioRoute, stationName: string): AlarmProgram;
```

Exemple de règle testée : `headphonesOnly` avec aucun écouteur au démarrage → programme 100 % vibration, et l'écran de départ prévient avant le lancement.

### Machine à états du trajet

```ts
type TripState =
  | { kind: 'idle' }
  | { kind: 'riding'; plan: TripPlan; progressIndex: number; lastFix?: LocationFix }
  | { kind: 'alarming'; plan: TripPlan; since: number; trigger: 'zone' | 'progress' | 'safetyNet' | 'nativeGeofence' }
  | { kind: 'awake'; plan: TripPlan; at: number }
  | { kind: 'cancelled' };

type TripEvent =
  | { type: 'START'; plan: TripPlan; program: AlarmProgram; now: number }
  | { type: 'LOCATION'; fix: LocationFix }
  | { type: 'TICK'; now: number }
  | { type: 'ALARM_STARTED_NATIVELY'; source: 'geofence' | 'safetyNet'; now: number }
  | { type: 'ACKNOWLEDGE'; now: number }
  | { type: 'CANCEL'; now: number };

type TripCommand =
  | { type: 'START_TRACKING'; plan: TripPlan; program: AlarmProgram }   // positions + géorepérage + persistance native
  | { type: 'STOP_TRACKING' }
  | { type: 'PLAY_ALARM'; program: AlarmProgram }
  | { type: 'STOP_ALARM' }
  | { type: 'SCHEDULE_SAFETY_NET'; at: number; stationName: string }
  | { type: 'CANCEL_SAFETY_NET' }
  | { type: 'UPDATE_STATUS'; status: TripStatus }                       // Live Activity / notification
  | { type: 'END_STATUS' };

interface TripStatus { lineShortName: string; lineColor: string; wakeStationName: string; destinationName: string; stopsRemaining: number; phase: 'riding' | 'alarming' }

reduceTrip(state: TripState, event: TripEvent): { state: TripState; commands: TripCommand[] };
```

### Ports vers le natif

```ts
interface TripTracker {
  // localisation + géorepérage + persistance de l'alarme
  start(plan: TripPlan, program: AlarmProgram): Promise<void>;
  stop(): Promise<void>;
  onFix(cb: (fix: LocationFix) => void): Unsubscribe;
  onNativeAlarm(cb: (e: { source: 'geofence' | 'safetyNet' }) => void): Unsubscribe;
  restoreActiveTrip(): Promise<{ plan: TripPlan; program: AlarmProgram; alarming: boolean } | null>;
}

interface AlarmPlayer {
  play(program: AlarmProgram): Promise<void>;
  stop(): Promise<void>;
  preview(item: {
    vibration?: VibrationPattern;
    sound?: SoundId;
    durationMs: number;
  }): Promise<void>;
  onEvent(
    cb: (e: { type: 'headphonesLost' | 'escalated' | 'stopped'; at: number }) => void,
  ): Unsubscribe;
}

interface AudioRouteMonitor {
  current(): Promise<AudioRoute>; // { headphones: boolean; kind: 'wired' | 'bluetooth' | 'none' }
  mediaVolume(): Promise<number>; // 0..1, pour avertir avant le départ
  onChange(cb: (route: AudioRoute) => void): Unsubscribe;
}

interface SafetyNetScheduler {
  schedule(at: number, stationName: string): Promise<void>;
  cancel(): Promise<void>;
}

interface TripStatusPresenter {
  show(s: TripStatus): Promise<void>;
  update(s: TripStatus): Promise<void>;
  end(): Promise<void>;
}

type PermissionKind =
  | 'locationForeground'
  | 'locationAlways'
  | 'notifications'
  | 'alarms'
  | 'fullScreenIntent'
  | 'exactAlarm'
  | 'batteryOptimization';
interface PermissionsGateway {
  status(kind: PermissionKind): Promise<'granted' | 'denied' | 'notDetermined' | 'notApplicable'>;
  request(kind: PermissionKind): Promise<'granted' | 'denied'>;
  openSettings(kind: PermissionKind): Promise<void>;
}

interface KeyValueStore {
  get<T>(key: string): T | null;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
}
```

Le module Expo local `somnibus-native` expose ces fonctions à plat ; `src/adapters/native/` les enveloppe pour coller aux ports.

## 5. Spécificités natives

### iOS (Swift)

- **Localisation** : `CLLocationManager` avec `allowsBackgroundLocationUpdates`, `pausesLocationUpdatesAutomatically = false`, `activityType = .otherNavigation`, `CLBackgroundActivitySession` pour garder l'app active. `UIBackgroundModes` : `location`, `audio`. Sous terre, la précision viendra du réseau cellulaire et du Wi-Fi.
- **Géorepérage** : `CLMonitor` sur l'arrêt de réveil, état du trajet persisté (fichier JSON dans Application Support). Relance par l'OS → le natif lit l'état et joue le programme.
- **Son** : `AVAudioSession` catégorie `.playback`, `AVAudioPlayer` en boucle. Mode écouteurs uniquement : vérification de la route avant de jouer, écoute de `routeChangeNotification` (raison `oldDeviceUnavailable`) → pause immédiate du son, bascule vibration. Volume du lecteur pour l'escalade, sans toucher au volume système (impossible proprement sur iOS) ; avertissement au départ si le volume média est bas.
- **Vibration**, derrière un protocole Swift `VibrationDriver` :
  1. `CoreHapticsDriver` : premier plan, motifs fidèles, sert aussi aux aperçus ;
  2. `SystemSoundDriver` : `kSystemSoundID_Vibrate` enchaînés (motif approximé par les pauses), session audio active ;
  3. `NotificationDriver` : notifications locales « time sensitive » rapprochées, chacune vibre une fois ;
  4. `AlarmKitDriver` : alarme AlarmKit immédiate avec un son quasi muet, pour profiter de la vibration système d'une vraie alarme.
     Une stratégie de sélection essaie 1 au premier plan et une combinaison de 2 et 4 en arrière-plan, réglable depuis l'écran de test.
- **Filet** : AlarmKit (`AlarmManager`, `NSAlarmKitUsageDescription`), alarme à date fixe, annulée dès qu'une alarme principale a sonné.
- **Live Activity** : `expo-widgets` (étape 4), contenu = `TripStatus`.

### Android (Kotlin)

- **Service au premier plan** `TripService` de type `location` (`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`), démarré depuis l'app au premier plan (obligatoire depuis Android 12). Fused Location Provider (`play-services-location`), priorité haute précision.
- **Notification persistante** du service, mise à jour à chaque gare : ligne, arrêt de réveil, arrêts restants, bouton « Arrêter ». Plus tard : style Live Updates (Android 16, Now Bar Samsung).
- **Vibration** : `VibrationEffect.createWaveform(timings, amplitudes, repeat)`, `hasAmplitudeControl()` sinon motif en tout-ou-rien, attributs `USAGE_ALARM`.
- **Son** : `MediaPlayer`/`ExoPlayer` avec `USAGE_MEDIA` en mode écouteurs uniquement, `USAGE_ALARM` sinon. Détection filaire et Bluetooth via `AudioManager.getDevices` + `AudioDeviceCallback`, `ACTION_AUDIO_BECOMING_NOISY` pour la coupure instantanée.
- **Plein écran** : notification d'alarme avec `fullScreenIntent` vers `AlarmActivity` (`showWhenLocked`, `turnScreenOn`). Android 14+ : `canUseFullScreenIntent()` et renvoi vers `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT` si refusé. `POST_NOTIFICATIONS` sur Android 13+.
- **Filet** : `AlarmManager.setAlarmClock` (`SCHEDULE_EXACT_ALARM`, vérification `canScheduleExactAlarms()`).
- **Géorepérage** : Geofencing API, `ACCESS_BACKGROUND_LOCATION` facultatif.
- **Batterie** : `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, puis guidage spécifique Samsung (applis « jamais en veille ») et OnePlus, avec détection du fabricant.

### Outils de terrain pour le prototype

- **Écran « Banc d'essai »** (réglages développeur) : lance chaque stratégie de vibration et de son après un compte à rebours de 10 s, le temps de verrouiller l'écran et de mettre le téléphone en poche. Tu notes ce que tu ressens, on documente.
- **Journal de trajet** : positions, précision, source, événements, horodatés, stockés localement et exportables en JSON via la feuille de partage. Sert à calibrer le rayon de zone avec de vrais trajets en métro.
- **Trajet simulé** : un faux `TripTracker` rejoue un trajet de la fixture en accéléré, pour tester l'interface et l'alarme sans descendre dans le métro.

## 6. Données transport

- Script `scripts/gtfs/build-network.ts` (Node 22, `tsx`), entrée : zip GTFS local ou URL, sortie : `network.json`.
- Lecture en flux de `stop_times.txt` (plusieurs centaines de Mo), regroupement par voyage, déduplication des dessertes, médiane des temps entre gares, regroupement des quais sous leur `parent_station`.
- Modes inclus par défaut : métro, RER, Transilien, tram. Le bus passe derrière une option (`--modes bus`) : il multiplie la taille par dix environ et le GPS fonctionne en surface, c'est un cas plus simple qu'on traitera après.
- Le fichier est livré comme asset et chargé au démarrage, validé par un schéma (fonction de validation TS partagée entre le script et l'app).
- Fixtures : un mini GTFS fabriqué à la main pour tester le script, et `network.fixture.json` (métro 1 et RER B avec ses branches et ses missions) construit avec de vraies coordonnées récupérées via data.gouv.fr si l'API répond, sinon des coordonnées approximatives clairement signalées.

## 7. Qualité et outillage

- TypeScript `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`.
- ESLint (flat config, `eslint-config-expo`, `typescript-eslint` strict, règle de frontière du domaine), Prettier.
- Jest en deux projets : `domain` (Node, rapide) et `ui` (`jest-expo` + Testing Library pour les composants et l'accessibilité).
- Husky + lint-staged : lint, Prettier et tests liés aux fichiers modifiés en pre-commit ; commitlint pour Conventional Commits.
- GitHub Actions (gratuit, dépôt privé : 2 000 min/mois en Linux) :
  - à chaque push : typecheck, lint, tests ;
  - à chaque PR : `expo prebuild` + `./gradlew assembleDebug`. Les runners Ubuntu ont l'Android SDK, ce qui me donne la compilation Kotlin que je n'ai pas ici ;
  - en manuel uniquement : build iOS simulateur non signé sur runner macOS, pour attraper les erreurs de compilation Swift. Les minutes macOS comptent 10 fois sur un dépôt privé, d'où le déclenchement manuel.

## 8. Sous-agents

Définis dans `.claude/agents/` :

| Agent            | Périmètre                                                                                                                                    | Ne touche pas à            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `domain-logic`   | `src/domain/**`, TDD strict (test rouge → commit `test:`, implémentation → commit `feat:`)                                                   | natif, UI                  |
| `transit-data`   | `scripts/gtfs/**`, `fixtures/**`, validation du schéma réseau                                                                                | domaine hors `network/`    |
| `ui-ux`          | `src/ui/**`, `app/**`, design system, accessibilité, tests de composants                                                                     | domaine, natif             |
| `ios-native`     | `modules/somnibus-native/ios/**`, config plugin iOS, Info.plist                                                                              | Android, domaine           |
| `android-native` | `modules/somnibus-native/android/**`, config plugin Android, manifeste                                                                       | iOS, domaine               |
| `reviewer`       | lecture seule : qualité, cohérence des ports, permissions et manifestes, cas limites (écouteurs, app tuée, permission refusée), règles UI/UX | écrit seulement un rapport |

Les interfaces de `src/domain/ports/` et `modules/somnibus-native/src/types.ts` sont figées en étape 1 ; un agent qui a besoin d'y toucher me le remonte au lieu de le faire.

## 9. Découpage en étapes

Chaque étape se termine par un passage du `reviewer`, les corrections, puis le push. Les commits se font au fil de l'eau.

**Étape 0, socle** (moi) : projet Expo 58, TS strict, ESLint, Prettier, Husky, commitlint, Jest, CI, agents, docs d'architecture. Branche `feat/mvp-prototype`.

**Étape 1, contrats** (moi) : types du réseau, ports, événements et commandes de la machine à états, types du module natif. Fichiers de types seulement, plus les faux ports.

**Étape 2, en parallèle** :

- `domain-logic` : géo, planification, déclenchement, programme d'alarme, machine à états, favoris ;
- `transit-data` : script GTFS, fixtures, validation ;
- `ui-ux` : design system et écrans du prototype branchés sur les faux ports ;
- `ios-native` : localisation, géorepérage, audio et route, pilotes de vibration, AlarmKit, banc d'essai côté natif ;
- `android-native` : service, localisation, vibration, audio et route, plein écran, filet, notification persistante.

**Étape 3, intégration** (moi) : `TripController`, adaptateurs natifs, permissions et onboarding, journal de trajet, trajet simulé. Fin du prototype de la première itération → README, TESTING, liste des incertitudes, PR.

**Étape 4, après tes essais dans le métro** : Live Activity, favoris complets (édition, réordonnancement), onboarding batterie Samsung et OnePlus détaillé, Live Updates Android, bus, ajustement des seuils d'après les journaux.

## 10. Ce qui restera non vérifié par moi

- Toute exécution sur appareil, iOS comme Android.
- La compilation Swift (sauf job CI macOS lancé) et Kotlin (sauf job CI Android).
- La vibration iOS en arrière-plan : c'est l'inconnue principale, d'où le banc d'essai.
- Le comportement d'AlarmKit avec un son quasi muet, et sa sortie audio quand des écouteurs sont branchés.
- La relance par géorepérage après un arrêt forcé par l'utilisateur (balayage dans le sélecteur d'apps), qui n'est pas garantie par iOS.
- Ce qu'un compte Apple gratuit autorise réellement (extension de widget pour la Live Activity, notifications « time sensitive »). Le compte gratuit impose aussi de réinstaller l'app tous les 7 jours.
