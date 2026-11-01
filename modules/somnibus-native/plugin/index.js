// @ts-check
const { createRunOncePlugin } = require('expo/config-plugins');

const withSomnibusIos = require('./withSomnibusIos');
const withSomnibusAndroid = require('./withSomnibusAndroid');

/**
 * @typedef {{ ios?: Parameters<typeof withSomnibusIos>[1], android?: Parameters<typeof withSomnibusAndroid>[1] }} SomnibusPluginOptions
 */

/**
 * Options par plateforme, ex. dans app.json :
 * ["./modules/somnibus-native/app.plugin.js", { "ios": { "timeSensitiveNotifications": true } }]
 * @type {import('expo/config-plugins').ConfigPlugin<SomnibusPluginOptions | void>}
 */
const withSomnibusNative = (config, options) => {
  const { ios, android } = options ?? {};
  return withSomnibusAndroid(withSomnibusIos(config, ios), android);
};

module.exports = createRunOncePlugin(withSomnibusNative, 'somnibus-native', '0.1.0');
