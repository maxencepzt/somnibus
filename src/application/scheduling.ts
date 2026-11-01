import type { DurationMs, Unsubscribe } from '@/domain';

/** Génère un identifiant unique (trajet, favori). Injecté pour rester déterministe en test. */
export type IdGenerator = () => string;

/** Horloge à intervalle régulier, injectée pour être pilotée en test. */
export interface Ticker {
  every(ms: DurationMs, callback: () => void): Unsubscribe;
}

/** Ticker réel basé sur setInterval. */
export const intervalTicker: Ticker = {
  every(ms, callback) {
    const handle = setInterval(callback, ms);
    return () => clearInterval(handle);
  },
};

/** Minuterie ponctuelle, injectée pour être pilotée en test. */
export interface Timer {
  after(ms: DurationMs, callback: () => void): Unsubscribe;
}

/** Minuterie réelle basée sur setTimeout. */
export const timeoutTimer: Timer = {
  after(ms, callback) {
    const handle = setTimeout(callback, ms);
    return () => clearTimeout(handle);
  },
};
