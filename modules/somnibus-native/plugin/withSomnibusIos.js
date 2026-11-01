// @ts-check
/**
 * Configuration iOS : Info.plist (descriptions d'usage, UIBackgroundModes), sons embarqués.
 * Propriété de l'agent ios-native. Idempotent : peut être appliqué à chaque `expo prebuild`
 * sans jamais éditer `ios/` à la main.
 */
const fs = require('fs');
const path = require('path');
const {
  withInfoPlist,
  withXcodeProject,
  withEntitlementsPlist,
  IOSConfig,
} = require('expo/config-plugins');

/** Textes affichés par iOS dans les demandes d'autorisation (français, honnêtes, précis). */
const USAGE_DESCRIPTIONS = {
  NSLocationWhenInUseUsageDescription:
    'Somnibus suit ta position pendant le trajet pour te réveiller avant ton arrêt, même écran verrouillé. Ta position reste sur ton téléphone.',
  NSLocationAlwaysAndWhenInUseUsageDescription:
    'Avec « Toujours », iOS peut relancer Somnibus à l’approche de ton arrêt si l’app a été fermée en arrière-plan. La position ne sert que pendant un trajet et ne quitte pas ton téléphone.',
  NSAlarmKitUsageDescription:
    'Somnibus programme une alarme de secours à l’heure d’arrivée prévue, au cas où la position ne suffirait pas (sous terre par exemple).',
};

/** location : positions en arrière-plan ; audio : son d'alarme et maintien en vie. */
const BACKGROUND_MODES = ['location', 'audio'];

/** Sons attendus par le natif (AVAudioPlayer, notifications, AlarmKit) dans le bundle principal. */
const SOUND_FILES = ['gentleChime.wav', 'classicAlarm.wav', 'risingTone.wav', 'silence.wav'];
const SOUNDS_DIR = 'assets/sounds';
const RESOURCES_GROUP = 'Resources';

const TIME_SENSITIVE_ENTITLEMENT = 'com.apple.developer.usernotifications.time-sensitive';

/**
 * @typedef {object} SomnibusIosProps
 * @property {boolean} [timeSensitiveNotifications] Ajoute l'entitlement « Time Sensitive
 *   Notifications ». Désactivé par défaut : sa disponibilité avec un compte Apple gratuit n'est
 *   pas vérifiée et un entitlement non autorisé fait échouer la signature.
 */

/** @param {Record<string, any>} infoPlist */
function applyInfoPlist(infoPlist) {
  Object.assign(infoPlist, USAGE_DESCRIPTIONS);
  const modes = Array.isArray(infoPlist.UIBackgroundModes) ? infoPlist.UIBackgroundModes : [];
  infoPlist.UIBackgroundModes = [...new Set([...modes, ...BACKGROUND_MODES])];
  return infoPlist;
}

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withSomnibusInfoPlist = (config) =>
  withInfoPlist(config, (cfg) => {
    applyInfoPlist(cfg.modResults);
    return cfg;
  });

/**
 * Référence les sons de `assets/sounds/` comme ressources de la cible de l'app : Xcode les
 * copie à la racine du bundle principal, où AVAudioPlayer, UNNotificationSound et AlarmKit les
 * cherchent. Même technique que expo-asset ; un fichier déjà présent dans le groupe est ignoré.
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const withSomnibusSounds = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const { projectRoot, platformProjectRoot } = cfg.modRequest;
    const group = IOSConfig.XcodeUtils.ensureGroupRecursively(project, RESOURCES_GROUP);
    for (const file of SOUND_FILES) {
      const absolute = path.join(projectRoot, SOUNDS_DIR, file);
      if (!fs.existsSync(absolute)) {
        throw new Error(`[somnibus-native] Son manquant : ${path.join(SOUNDS_DIR, file)}`);
      }
      const alreadyAdded = group?.children?.some(
        (/** @type {{ comment?: string }} */ child) => child.comment === file,
      );
      if (alreadyAdded) {
        continue;
      }
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: path.relative(platformProjectRoot, absolute),
        groupName: RESOURCES_GROUP,
        project,
        isBuildFile: true,
        verbose: false,
      });
    }
    return cfg;
  });

/** @type {import('expo/config-plugins').ConfigPlugin<SomnibusIosProps | void>} */
const withSomnibusEntitlements = (config, props) =>
  withEntitlementsPlist(config, (cfg) => {
    if (props && props.timeSensitiveNotifications) {
      cfg.modResults[TIME_SENSITIVE_ENTITLEMENT] = true;
    }
    return cfg;
  });

/** @type {import('expo/config-plugins').ConfigPlugin<SomnibusIosProps | void>} */
const withSomnibusIos = (config, props) => {
  config = withSomnibusInfoPlist(config);
  config = withSomnibusSounds(config);
  config = withSomnibusEntitlements(config, props);
  return config;
};

module.exports = withSomnibusIos;
module.exports.applyInfoPlist = applyInfoPlist;
module.exports.SOUND_FILES = SOUND_FILES;
