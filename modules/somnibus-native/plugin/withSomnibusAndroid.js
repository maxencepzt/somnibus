// @ts-check
/**
 * Configuration Android de somnibus-native. Propriété de l'agent android-native.
 *
 * Les permissions, le service, l'activité d'alarme et les receivers sont déclarés dans le manifeste
 * de la bibliothèque (modules/somnibus-native/android/src/main/AndroidManifest.xml), fusionné
 * automatiquement par Gradle : ils ne dépendent pas de l'app et restent à côté des classes Kotlin
 * qu'ils nomment. Ce plugin ne fait que ce qui dépend du projet :
 * - copier assets/sounds/*.wav dans android/app/src/main/res/raw/ avec des noms de ressource
 *   valides (minuscules : gentleChime.wav -> gentlechime.wav), lus par SoundPlayer via getIdentifier
 *   (même règle de nommage que SoundPlayer.resourceName, préfixe `s_` compris) ;
 * - écrire res/raw/keep.xml (`tools:keep`) : les sons ne sont référencés que par leur nom, le
 *   réducteur de ressources (shrinkResources) les supprimerait sinon ;
 * - supprimer les sons copiés lors d'un prebuild précédent et retirés depuis de assets/sounds
 *   (la liste précédente est relue dans keep.xml).
 *
 * Idempotent : un fichier identique déjà présent n'est pas réécrit.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const SOUNDS_DIR = path.join('assets', 'sounds');
const SOUND_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.m4a']);
const KEEP_FILE = 'keep.xml';
const KEEP_MARKER = 'somnibus-native';

/**
 * Nom de ressource Android valide : minuscules, [a-z0-9_], ne commence pas par un chiffre.
 * @param {string} fileName
 */
function toResourceFileName(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  let base = path
    .basename(fileName, path.extname(fileName))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  if (/^[0-9]/.test(base)) base = `s_${base}`;
  return `${base}${ext}`;
}

/**
 * Noms de ressources (sans extension) listés dans un keep.xml écrit par ce plugin.
 * @param {string} keepPath
 * @returns {string[]}
 */
function readKeptNames(keepPath) {
  if (!fs.existsSync(keepPath)) return [];
  const xml = fs.readFileSync(keepPath, 'utf8');
  if (!xml.includes(KEEP_MARKER)) return [];
  const match = xml.match(/tools:keep="([^"]*)"/);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((entry) => entry.trim().replace(/^@raw\//, ''))
    .filter(Boolean);
}

/**
 * @param {string[]} names
 */
function keepXml(names) {
  const keep = names.map((name) => `@raw/${name}`).join(',');
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<!-- Généré par ${KEEP_MARKER} (withSomnibusAndroid.js) : sons lus par nom, à ne pas supprimer au shrink. -->`,
    `<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="${keep}" />`,
    '',
  ].join('\n');
}

/**
 * @param {string} projectRoot
 * @param {string} platformProjectRoot
 */
function copySounds(projectRoot, platformProjectRoot) {
  const source = path.join(projectRoot, SOUNDS_DIR);
  const target = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
  const keepPath = path.join(target, KEEP_FILE);
  const previous = readKeptNames(keepPath);
  const entries = fs.existsSync(source)
    ? fs
        .readdirSync(source)
        .filter((entry) => SOUND_EXTENSIONS.has(path.extname(entry).toLowerCase()))
    : [];
  if (entries.length === 0 && previous.length === 0) return;
  fs.mkdirSync(target, { recursive: true });

  /** @type {string[]} */
  const copied = [];
  for (const entry of entries) {
    const fileName = toResourceFileName(entry);
    const to = path.join(target, fileName);
    const data = fs.readFileSync(path.join(source, entry));
    copied.push(path.basename(fileName, path.extname(fileName)));
    if (fs.existsSync(to) && fs.readFileSync(to).equals(data)) continue;
    fs.writeFileSync(to, data);
  }

  // Sons copiés par un prebuild précédent puis retirés de assets/sounds.
  const removed = previous.filter((name) => !copied.includes(name));
  if (removed.length > 0) {
    for (const file of fs.readdirSync(target)) {
      const base = path.basename(file, path.extname(file));
      if (removed.includes(base) && SOUND_EXTENSIONS.has(path.extname(file).toLowerCase())) {
        fs.rmSync(path.join(target, file));
      }
    }
  }

  if (copied.length === 0) {
    if (fs.existsSync(keepPath)) fs.rmSync(keepPath);
    return;
  }
  const xml = keepXml(copied.sort());
  if (!fs.existsSync(keepPath) || fs.readFileSync(keepPath, 'utf8') !== xml) {
    fs.writeFileSync(keepPath, xml);
  }
}

/**
 * Aucune option pour l'instant (`options.android` de plugin/index.js est ignoré).
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const withSomnibusAndroid = (config) =>
  withDangerousMod(config, [
    'android',
    (modConfig) => {
      copySounds(modConfig.modRequest.projectRoot, modConfig.modRequest.platformProjectRoot);
      return modConfig;
    },
  ]);

module.exports = withSomnibusAndroid;
module.exports.toResourceFileName = toResourceFileName;
