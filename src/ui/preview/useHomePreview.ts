import type { HomeScreenProps } from '../screens/HomeScreen';
import { FAVORITES } from './sampleData';

/** Aperçu de l'accueil. À remplacer par les favoris et l'état des permissions réels. */
export function useHomePreview(): Pick<HomeScreenProps, 'favorites' | 'permissionWarning'> {
  return {
    favorites: FAVORITES,
    permissionWarning: {
      title: 'Localisation « Toujours » désactivée',
      message: "Si le téléphone ferme l'app, seule l'alarme de secours sonnera.",
    },
  };
}
