// Installe le réseau de démonstration (fixture métro 1 + RER B) dans assets/data/network.json.
// Lancé automatiquement par `npm install` (postinstall) pour que l'app et les tests démarrent toujours.
//
// - aucun réseau : la démo est copiée ;
// - la copie en place est encore une démo (source.feedVersion commence par "demo-") et la fixture a
//   changé : elle est remplacée ;
// - un réseau généré par `npm run gtfs` (ou illisible) n'est jamais touché.
const { copyFileSync, existsSync, mkdirSync, readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

const DEMO_FEED_VERSION_PREFIX = 'demo-';
// Première version de la fixture, copiée avant l'introduction du préfixe "demo-".
const LEGACY_DEMO_FEED_VERSIONS = ['fixture-1'];

/** @param {string | null} feedVersion */
const isDemo = (feedVersion) =>
  feedVersion !== null &&
  (feedVersion.startsWith(DEMO_FEED_VERSION_PREFIX) ||
    LEGACY_DEMO_FEED_VERSIONS.includes(feedVersion));

/** @param {string} path */
function readFeedVersion(path) {
  try {
    const feedVersion = JSON.parse(readFileSync(path, 'utf8'))?.source?.feedVersion;
    return typeof feedVersion === 'string' ? feedVersion : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ target: string, fixture: string }} paths
 * @returns {'no-fixture' | 'copied' | 'updated' | 'unchanged' | 'kept'}
 */
function ensureNetwork({ target, fixture }) {
  if (!existsSync(fixture)) return 'no-fixture';
  if (!existsSync(target)) {
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(fixture, target);
    return 'copied';
  }
  if (!isDemo(readFeedVersion(target))) return 'kept';
  if (readFileSync(target).equals(readFileSync(fixture))) return 'unchanged';
  copyFileSync(fixture, target);
  return 'updated';
}

module.exports = { ensureNetwork, DEMO_FEED_VERSION_PREFIX };

if (require.main === module) {
  const root = join(__dirname, '..', '..');
  const action = ensureNetwork({
    target: join(root, 'assets', 'data', 'network.json'),
    fixture: join(root, 'fixtures', 'network.fixture.json'),
  });
  if (action === 'copied' || action === 'updated') {
    console.warn(
      `Somnibus : réseau de démonstration ${action === 'copied' ? 'copié' : 'mis à jour'} (métro 1, RER B). Voir docs/DATA.md pour le réseau complet.`,
    );
  }
}
