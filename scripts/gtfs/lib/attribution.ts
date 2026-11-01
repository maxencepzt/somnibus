import type { NetworkSource } from '../../../src/domain/network/types';

/**
 * Jeu « Horaires prévus sur les lignes de transport en commun d'Île-de-France (GTFS Datahub) »,
 * publié par Île-de-France Mobilités (data.gouv.fr, id 60d2b1e50215101bf6f9ae1b).
 * Licence et attribution : voir docs/DATA.md (§ Licence). La Licence Mobilités est retenue à titre
 * provisoire : data.gouv.fr ne renseigne pas de licence, et les pages PRIM et transport.data.gouv.fr
 * qui la mentionnent n'ont pas pu être lues (non vérifié). À vérifier avant toute diffusion publique.
 */
export const IDFM_GTFS_SOURCE: Omit<NetworkSource, 'feedVersion'> = {
  name: "Île-de-France Mobilités : horaires prévus sur les lignes de transport en commun d'Île-de-France (GTFS Datahub)",
  license: 'Licence Mobilités (fondée sur l’ODbL 1.0)',
  licenseUrl: 'https://prim.iledefrance-mobilites.fr/fr/licences',
  url: 'https://www.data.gouv.fr/datasets/horaires-prevus-sur-les-lignes-de-transport-en-commun-dile-de-france-gtfs-datahub/',
  attribution:
    'Données transport : Île-de-France Mobilités, « Horaires prévus sur les lignes de transport en commun d’Île-de-France (GTFS) », Licence Mobilités.',
};
