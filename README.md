# Somnibus

Somnibus te réveille dans les transports d'Île-de-France avant ton arrêt. Tu choisis la ligne et la station où tu descends, tu lances le trajet, tu peux dormir : l'app sonne ou vibre à l'approche de l'arrêt qui précède ta destination (1, 2 ou 3 arrêts avant, au choix).

- Déclenchement par zone autour de l'arrêt de réveil, avec la position fournie par le GPS ou, sous terre, par le réseau mobile.
- Géorepérage natif qui relance l'app si le système l'a tuée.
- Alarme système de secours (AlarmKit sur iOS, `AlarmManager` sur Android) à l'heure estimée plus une marge.
- Vibration, son dans les écouteurs uniquement (bascule automatique en vibration s'ils se déconnectent), escalade au bout de 30 s.
- Favoris locaux. Aucun compte, aucun serveur.

Documentation :

| Fichier                                                                                      | Contenu                                 |
| -------------------------------------------------------------------------------------------- | --------------------------------------- |
| [`docs/PLAN.md`](docs/PLAN.md)                                                               | Architecture, contrats, découpage       |
| [`docs/UX.md`](docs/UX.md)                                                                   | Parcours, wireframes, design system     |
| [`docs/DATA.md`](docs/DATA.md)                                                               | Données GTFS, licence, script           |
| [`docs/ios-native.md`](docs/ios-native.md), [`docs/ios-vibration.md`](docs/ios-vibration.md) | Module iOS, stratégies de vibration     |
| [`docs/android-native.md`](docs/android-native.md)                                           | Module Android                          |
| [`TESTING.md`](TESTING.md)                                                                   | Protocole de test en conditions réelles |
| [`docs/UNCERTAINTIES.md`](docs/UNCERTAINTIES.md)                                             | Ce qui reste incertain ou non testé     |

## Prérequis sur le Mac

- Node.js 22 ou plus récent (`node -v`).
- iOS : Xcode à jour (iOS 26 SDK minimum, AlarmKit en dépend), un compte Apple (le compte gratuit suffit), l'iPhone branché en USB.
- Android : Android Studio (il installe le SDK, l'émulateur et `adb`), JDK 17 (fourni avec Android Studio), le téléphone en mode développeur avec le débogage USB activé.
- CocoaPods est installé automatiquement par `expo prebuild` si besoin ; sinon `brew install cocoapods`.

## Installation

```bash
git clone https://github.com/maxencepzt/somnibus.git
cd somnibus
npm install          # installe aussi les hooks Git (Husky)
npm run validate     # typecheck, lint, format, tests
```

`npm install` copie la fixture réseau (métro 1 et RER B) vers `assets/data/network.json` si ce fichier n'existe pas encore : l'app démarre donc avec ces deux lignes tant que tu n'as pas généré les données complètes.

## Générer les données transport

Le script lit le GTFS d'Île-de-France Mobilités et produit un JSON compact (lignes, stations ordonnées par desserte, coordonnées, temps de parcours médians). Détails, licence et options dans [`docs/DATA.md`](docs/DATA.md).

```bash
# 1. Télécharger le GTFS IDFM (≈ 100 Mo zippé) depuis la page indiquée dans docs/DATA.md
# 2. Générer le réseau (métro, RER, Transilien, tram par défaut)
npm run gtfs -- --input ~/Downloads/IDFM-gtfs.zip --out assets/data/network.json
# Bus en plus (fichier nettement plus gros) :
npm run gtfs -- --input ~/Downloads/IDFM-gtfs.zip --out assets/data/network.json --modes metro,rer,train,tram,bus
```

Relance un build après avoir changé les données (le fichier est embarqué dans l'app).

## Installer sur l'iPhone (compte Apple gratuit)

Somnibus utilise des modules natifs : Expo Go ne suffit pas, il faut un development build.

1. Une seule fois, sur l'iPhone : Réglages > Confidentialité et sécurité > **Mode développeur** activé (redémarrage demandé).
2. Générer le projet natif :
   ```bash
   npx expo prebuild --platform ios
   open ios/Somnibus.xcworkspace
   ```
3. Dans Xcode, cible **Somnibus** > Signing & Capabilities : coche « Automatically manage signing », choisis ton **Personal Team**. Si l'identifiant `com.maxencepzt.somnibus` est refusé (déjà pris), change-le dans `app.json` (`ios.bundleIdentifier`) puis relance `npx expo prebuild --platform ios --clean`.
4. Build de test au bureau, avec rechargement à chaud (le Mac et l'iPhone sur le même Wi-Fi) :
   ```bash
   npx expo run:ios --device
   ```
5. Build pour le métro, **sans dépendre du Mac** (le JavaScript est embarqué dans l'app) :
   ```bash
   npx expo run:ios --device --configuration Release
   ```
   Un build Debug a besoin du serveur Metro du Mac : sous terre, il ne marchera pas. Utilise toujours la configuration Release pour les essais en conditions réelles.
6. Au premier lancement, iOS refuse d'ouvrir une app d'un développeur non approuvé : Réglages > Général > VPN et gestion de l'appareil > ton compte > **Faire confiance**.

Limites du compte gratuit : l'app expire au bout de **7 jours** (refais l'étape 5), trois apps maximum installées ainsi, pas de notifications push (Somnibus n'en utilise pas).

## Installer sur Android (Samsung, OnePlus)

1. Sur le téléphone : Paramètres > À propos > Informations sur le logiciel > appuyer 7 fois sur « Numéro de version », puis Options de développement > **Débogage USB**. Brancher le téléphone, accepter l'empreinte du Mac.
2. Vérifier : `adb devices` doit lister le téléphone.
3. Build de développement :
   ```bash
   npx expo run:android --device
   ```
4. Build autonome pour les essais en conditions réelles (JavaScript embarqué, sans Metro) :
   ```bash
   npx expo run:android --device --variant release
   ```
   Le build release est signé avec la clé de debug générée par Expo : suffisant pour l'installer sur tes propres téléphones.
5. Après installation, suivre l'onboarding de l'app : notifications, localisation, alarmes exactes, plein écran, et surtout l'exclusion de l'optimisation de batterie (Samsung : Paramètres > Batterie > Limites d'utilisation en arrière-plan > **Applications jamais en veille** ; OnePlus : Paramètres > Batterie > Optimisation de la batterie > Somnibus > **Ne pas optimiser**).

La CI GitHub Actions produit aussi un APK de debug à chaque PR (artefact `somnibus-debug-apk`).

## Développement

```bash
npm start              # serveur Metro pour un development build déjà installé
npm test               # tous les tests (projets Jest « domain » et « ui »)
npm run test:coverage  # couverture du domaine (seuils à 95 %)
npm run typecheck
npm run lint
```

- `src/domain/` : logique métier en TypeScript pur, testée en TDD. Aucune dépendance à React Native (règle ESLint).
- `src/application/` : `TripController`, qui fait tourner la machine à états et pilote les ports.
- `src/adapters/` : implémentations des ports (module natif, stockage, faux pour les tests).
- `src/ui/` : design system et écrans ; `src/app/` : routes expo-router.
- `modules/somnibus-native/` : module Expo local, Swift (`ios/`) et Kotlin (`android/`), et son config plugin.

Le hook pre-commit lance ESLint, Prettier, le typecheck et les tests liés aux fichiers modifiés ; le hook commit-msg impose les Conventional Commits.

### CI

- Chaque push : typecheck, lint, format, tests.
- Chaque PR, ou un commit dont le message contient `[android]` : `expo prebuild` + `./gradlew assembleDebug`.
- Build iOS simulateur non signé : manuellement depuis l'onglet Actions (« Run workflow », case iOS), ou avec `[ios]` dans un message de commit. Les minutes macOS comptent dix fois sur un dépôt privé.

## Données et licence

Données de transport : Île-de-France Mobilités. Licence et attribution détaillées dans [`docs/DATA.md`](docs/DATA.md) ; l'attribution est affichée dans l'app (Réglages > À propos).

Les sons d'alarme sont synthétisés par `scripts/sounds/generate-sounds.ts`, sans fichier tiers.
