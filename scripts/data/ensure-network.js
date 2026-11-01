// Copie la fixture (métro 1 + RER B) vers assets/data/network.json si aucun réseau n'a été généré.
// Lancé automatiquement par `npm install` (postinstall) pour que l'app et les tests démarrent toujours.
const { copyFileSync, existsSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..', '..');
const target = join(root, 'assets', 'data', 'network.json');
const fixture = join(root, 'fixtures', 'network.fixture.json');

if (!existsSync(target) && existsSync(fixture)) {
  mkdirSync(join(root, 'assets', 'data'), { recursive: true });
  copyFileSync(fixture, target);
  console.warn(
    'Somnibus : réseau de démonstration copié (métro 1, RER B). Voir docs/DATA.md pour le réseau complet.',
  );
}
