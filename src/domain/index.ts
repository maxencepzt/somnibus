/**
 * API publique du domaine Somnibus (TypeScript pur, déterministe).
 * Les autres couches importent depuis `@/domain`, pas depuis les fichiers internes.
 */

// Contrats
export type * from './alarm/types';
export type * from './favorites/types';
export type * from './geo/types';
export type * from './journal/types';
export type * from './network/types';
export type * from './planning/types';
export type * from './ports';
export type * from './shared/time';
export type * from './trigger/types';
export type * from './trip/types';
export * from './shared/result';

// Géométrie
export * from './geo/distance';
export * from './geo/projection';
export * from './geo/polyline';

// Réseau
export * from './network/demo';
export * from './network/queries';

// Planification
export * from './planning/origin';
export * from './planning/planTrip';
export * from './planning/safetyNet';

// Déclenchement
export * from './trigger/zone';
export * from './trigger/evaluateFix';
export * from './trigger/signal';

// Alarme
export * from './alarm/patterns';
export * from './alarm/program';
export * from './alarm/preflight';

// Trajet
export * from './trip/reduceTrip';
export * from './trip/status';

// Favoris
export * from './favorites/favorites';
