import { router } from 'expo-router';

/** Écran du trajet en cours, avec seulement l'accueil dessous. `notice` : avertissements du départ. */
export function showTripScreen(notice: string | null = null): void {
  router.dismissTo('/');
  router.push(notice !== null ? { pathname: '/trip/active', params: { notice } } : '/trip/active');
}
