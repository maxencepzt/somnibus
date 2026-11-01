# Somnibus : consignes pour les agents

@AGENTS.md

Plan d'architecture : `docs/PLAN.md`. Parcours et wireframes : `docs/UX.md`. Les lire avant toute contribution.

## Couches et frontières

- `src/domain/` : TypeScript pur, déterministe. Aucun import de `react`, `react-native`, `expo-*` ni des autres couches (ESLint bloque). L'heure arrive en paramètre (`now: number`, epoch ms) ; pas de `Date`, pas de `Math.random`.
- `src/domain/ports/` : interfaces vers le monde extérieur. **Figées** : ne pas les modifier sans accord explicite de l'agent principal.
- `src/application/` : orchestration (TripController), TypeScript pur également, ne connaît que les ports.
- `src/adapters/` : implémentations des ports (natif, faux, stockage).
- `src/ui/` : design system et écrans. `src/app/` : routes expo-router uniquement, fines.
- `modules/somnibus-native/` : module Expo local (Swift dans `ios/`, Kotlin dans `android/`). Les types partagés avec JS sont dans `modules/somnibus-native/src/SomnibusNative.types.ts` et sont **figés**.

## Méthode

- TDD pour le domaine et la couche application : écrire le test, le voir échouer, implémenter, refactorer.
- Un commit par unité cohérente (un test et son implémentation, une interface, un écran, un fichier de config). Conventional Commits (`feat`, `fix`, `test`, `refactor`, `chore`, `docs`, `ci`, `build`), sujet en anglais à l'impératif, en minuscules, sans point final. Le hook pre-commit lance ESLint, Prettier, le typecheck et les tests liés : un commit qui échoue se corrige, on ne contourne jamais avec `--no-verify`.
- Avant de rendre la main : `npm run validate` doit passer.

## Environnement cloud

- `docs.expo.dev` et `api.expo.dev` sont inaccessibles. Pour connaître une API Expo, lire les types et sources dans `node_modules/<paquet>/` (ex. `node_modules/expo-modules-core/ios/`, `node_modules/expo-modules-core/android/`).
- `npx expo install` doit être lancé avec `EXPO_OFFLINE=1`.
- Pas d'Android SDK, pas de Xcode : le code natif n'est pas compilé ici. La CI GitHub Actions compile Android (et iOS sur déclenchement manuel).
