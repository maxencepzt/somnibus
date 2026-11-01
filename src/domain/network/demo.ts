import type { TransitNetwork } from './types';

/**
 * Préfixe de `source.feedVersion` des réseaux de démonstration (fixture embarquée par défaut,
 * notamment dans les APK de la CI). Un réseau généré par `npm run gtfs` ne le porte jamais.
 */
export const DEMO_FEED_VERSION_PREFIX = 'demo-';

/** Vrai si le réseau est la démo (métro 1 et RER B) : l'UI affiche alors un bandeau. */
export const isDemoNetwork = (network: Pick<TransitNetwork, 'source'>): boolean =>
  network.source.feedVersion?.startsWith(DEMO_FEED_VERSION_PREFIX) ?? false;
