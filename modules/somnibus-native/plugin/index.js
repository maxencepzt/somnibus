// @ts-check
const { withPlugins, createRunOncePlugin } = require('expo/config-plugins');

const withSomnibusIos = require('./withSomnibusIos');
const withSomnibusAndroid = require('./withSomnibusAndroid');

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withSomnibusNative = (config) => withPlugins(config, [withSomnibusIos, withSomnibusAndroid]);

module.exports = createRunOncePlugin(withSomnibusNative, 'somnibus-native', '0.1.0');
