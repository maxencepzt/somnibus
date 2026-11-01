import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Écrit le journal d'un trajet dans le cache puis ouvre la feuille de partage.
 * Rejette si le partage est indisponible sur l'appareil.
 */
export async function shareJournalJson(tripId: string, json: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Le partage de fichiers est indisponible sur cet appareil.');
  }
  const safeId = tripId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = new File(Paths.cache, `somnibus-trajet-${safeId}.json`);
  file.create({ overwrite: true });
  await file.write(json);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Journal du trajet',
  });
}
