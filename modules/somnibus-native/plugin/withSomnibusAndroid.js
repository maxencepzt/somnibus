// @ts-check
/**
 * Configuration Android de somnibus-native. Propriété de l'agent android-native.
 *
 * Les permissions, le service, l'activité d'alarme et les receivers sont déclarés dans le manifeste
 * de la bibliothèque (modules/somnibus-native/android/src/main/AndroidManifest.xml), fusionné
 * automatiquement par Gradle : ils ne dépendent pas de l'app et restent à côté des classes Kotlin
 * qu'ils nomment. Ce plugin ne fait que ce qui dépend du projet :
 * - copier assets/sounds/*.wav dans android/app/src/main/res/raw/ avec des noms de ressource
 *   valides (minuscules : gentleChime.wav -> gentlechime.wav), lus par SoundPlayer via getIdentifier.
 *
 * Idempotent : un fichier identique déjà présent n'est pas réécrit.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const SOUNDS_DIR = path.join('assets', 'sounds');
const SOUND_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.m4a']);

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
 * @param {string} projectRoot
 * @param {string} platformProjectRoot
 */
function copySounds(projectRoot, platformProjectRoot) {
  const source = path.join(projectRoot, SOUNDS_DIR);
  if (!fs.existsSync(source)) return;
  const target = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source)) {
    if (!SOUND_EXTENSIONS.has(path.extname(entry).toLowerCase())) continue;
    const from = path.join(source, entry);
    const to = path.join(target, toResourceFileName(entry));
    const data = fs.readFileSync(from);
    if (fs.existsSync(to) && fs.readFileSync(to).equals(data)) continue;
    fs.writeFileSync(to, data);
  }
}

/** @type {import('expo/config-plugins').ConfigPlugin} */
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
