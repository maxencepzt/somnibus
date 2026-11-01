# Données transport

Somnibus embarque un fichier `network.json` (contrat `TransitNetwork`, `src/domain/network/types.ts`) produit à partir du GTFS d'Île-de-France Mobilités par `scripts/gtfs/build-network.ts`. L'app et le script valident ce fichier avec la même fonction, `validateNetwork` (`src/domain/network/validate.ts`).

## Source

|                         |                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jeu de données          | « Horaires prévus sur les lignes de transport en commun d'Ile-de-France (GTFS Datahub) »                                                             |
| Producteur              | Île-de-France Mobilités (IDFM)                                                                                                                       |
| Page                    | https://www.data.gouv.fr/datasets/horaires-prevus-sur-les-lignes-de-transport-en-commun-dile-de-france-gtfs-datahub/ (id `60d2b1e50215101bf6f9ae1b`) |
| Zip GTFS                | https://eu.ftp.opendatasoft.com/stif/GTFS/IDFM-gtfs.zip (ressource « Horaires au format GTFS », id `f9fff5b1-f9e4-4ec2-b8b3-8ad7005d869c`)           |
| Documentation GTFS IDFM | https://eu.ftp.opendatasoft.com/stif/GTFS/opendata_gtfs.pdf                                                                                          |
| Contenu                 | offre prévue sur les 30 prochains jours, toutes lignes (train, RER, métro, tram, bus, cars), mise à jour 3 fois par jour (8 h, 13 h, 17 h)           |

Les URL ont été relevées le 1er novembre 2026 via l'API data.gouv.fr. Si le zip a changé d'adresse, reprendre l'URL de la ressource « Horaires au format GTFS » sur la page du jeu.

## Licence

Ce qu'on sait, source par source :

- **data.gouv.fr** : le champ licence du jeu vaut `notspecified` (licence non renseignée).
- **PRIM (portail open data d'IDFM)**, page des licences (https://prim.iledefrance-mobilites.fr/fr/licences) : les données de passage théoriques et temps réel du réseau IDFM relèvent de la **Licence Mobilités**, les autres données restent en Licence Ouverte (Etalab) ou ODbL. Les horaires prévus GTFS sont des données de passage théoriques.
- **transport.data.gouv.fr** : le jeu IDFM « Réseaux urbains et interurbains », qui contient ce GTFS, est affiché sous Licence Mobilités.
- **Documentation GTFS d'IDFM** (PDF ci-dessus, plus ancienne) : « Données sous licence ODbL ».

Somnibus retient donc la **Licence Mobilités**. C'est la plus récente et la plus exigeante des deux, et elle reprend les obligations de l'ODbL 1.0 : citer la source, partager à l'identique la base dérivée, ne pas en restreindre l'accès techniquement. Elle y ajoute la possibilité pour le producteur d'identifier les réutilisateurs. Le PRIM et transport.data.gouv.fr n'étaient pas joignables depuis l'environnement de développement : **vérifier la page des licences PRIM avant toute diffusion publique de l'app.**

Conséquences pour Somnibus :

1. **Attribution** : afficher dans l'app, sur l'écran « À propos » ou « Sources », le texte de `network.source.attribution` :

   > Données transport : Île-de-France Mobilités, « Horaires prévus sur les lignes de transport en commun d'Île-de-France (GTFS) », Licence Mobilités.

   avec un lien vers `network.source.licenseUrl`. Le texte vient de `scripts/gtfs/lib/attribution.ts` : le modifier là, et pas dans l'app.

2. **Partage à l'identique** : `network.json` est une base de données dérivée. Si l'app est diffusée publiquement, ce fichier doit rester disponible sous la même licence, par exemple en le publiant à côté de l'app ou dans le dépôt public.

La fixture `fixtures/network.fixture.json` reprend les gares du jeu « Gares et stations du réseau ferré d'Île-de-France (par ligne) » (IDFM, data.gouv.fr id `56f26f0cb595087c66b9b2f8`), publié sous **Licence Ouverte 2.0** (attribution : « Île-de-France Mobilités »).

## Générer `network.json` (sur le Mac)

Node 22 ou plus, depuis la racine du dépôt :

```sh
# Télécharge et convertit directement (le zip passe par un fichier temporaire, supprimé à la fin)
npm run gtfs -- --input https://eu.ftp.opendatasoft.com/stif/GTFS/IDFM-gtfs.zip --out assets/data/network.json

# Ou à partir d'un zip déjà téléchargé, ou d'un dossier dézippé
curl -L -o ~/Downloads/IDFM-gtfs.zip https://eu.ftp.opendatasoft.com/stif/GTFS/IDFM-gtfs.zip
npm run gtfs -- --input ~/Downloads/IDFM-gtfs.zip --out assets/data/network.json

# Avec les bus (fichier beaucoup plus gros)
npm run gtfs -- --input ~/Downloads/IDFM-gtfs.zip --out assets/data/network.json --modes metro,rer,train,tram,bus
```

Options :

| Option                        | Rôle                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `--input <zip\|dossier\|url>` | flux GTFS (obligatoire)                                                                                                                      |
| `--out <fichier>`             | fichier JSON de sortie, dossiers créés au besoin (obligatoire)                                                                               |
| `--modes <liste>`             | parmi `metro,rer,train,tram,bus` ; défaut `metro,rer,train,tram`                                                                             |
| `--generated-at <iso>`        | horodatage écrit dans le fichier ; défaut : maintenant. À fixer pour obtenir un fichier identique octet pour octet d'une exécution à l'autre |
| `--pretty`                    | JSON indenté, environ deux fois plus gros                                                                                                    |

Le script affiche sa progression puis un résumé : fichier écrit, taille, nombre de lignes par mode, de dessertes, de gares, lignes de `stop_times.txt` lues, avertissements. Il valide le réseau avec `validateNetwork` avant d'écrire, et n'écrit rien si la validation échoue (code de sortie 1).

Débit mesuré sur un flux synthétique : 2 millions de lignes de `stop_times.txt` en 13 s, 170 Mo de mémoire au plus. Le GTFS IDFM complet compte de l'ordre de 15 à 20 millions de lignes, soit 2 à 3 minutes.

## Ce que fait le script

Code dans `scripts/gtfs/lib/` (un module par étape, chacun testé) :

| Module         | Rôle                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `source.ts`    | ouvre un dossier, un zip local (`yauzl`, lecture entrée par entrée) ou une URL (téléchargement en flux vers un fichier temporaire) |
| `csv.ts`       | lit un fichier CSV en flux (`csv-parse`) : BOM, CRLF, espaces, guillemets                                                          |
| `modes.ts`     | `route_type` → mode (voir plus bas), option `--modes`                                                                              |
| `colors.ts`    | couleurs `#RRGGBB` normalisées ; texte noir ou blanc calculé si `route_text_color` manque ; gris `#6E6E6E` si `route_color` manque |
| `time.ts`      | heures GTFS, y compris au-delà de 24:00:00 (`25:10:00`)                                                                            |
| `median.ts`    | médiane exacte par histogramme : mémoire proportionnelle au nombre de durées distinctes, pas au nombre de voyages                  |
| `aggregate.ts` | regroupement des voyages en dessertes, temps médians, girouette la plus fréquente                                                  |
| `build.ts`     | enchaînement complet, tri déterministe                                                                                             |
| `cli.ts`       | arguments, validation, écriture, résumé                                                                                            |

Étapes :

1. `routes.txt` : on ne garde que les modes demandés.
2. `trips.txt` : voyages de ces lignes (ligne, `direction_id`, `trip_headsign`).
3. `stops.txt` : chaque quai est rattaché à sa gare en remontant `parent_station` jusqu'à un arrêt `location_type=1`. Un arrêt sans parent (arrêt de tram ou de bus isolé) est sa propre gare.
4. `stop_times.txt`, lu en flux, voyage par voyage. Les arrêts sont triés par `stop_sequence`, les arrêts consécutifs dans la même gare fusionnés. Chaque voyage alimente la desserte (ligne, sens, suite exacte de gares) qui lui correspond. Pour chaque segment, l'écart entre les deux heures d'arrivée est ajouté à un histogramme. Le temps d'un segment inclut donc l'arrêt en gare au départ.
5. Pour chaque desserte : `segmentSeconds` = médiane arrondie à la seconde (moyenne des deux valeurs centrales si le nombre d'observations est pair), au moins 30 s, 60 s si aucune heure n'est exploitable ; `tripCount` = nombre de voyages ; `headsign` = girouette la plus fréquente (ordre alphabétique en cas d'égalité), ou nom du terminus si elle est vide.
6. Sortie : gares desservies seulement, triées par identifiant, coordonnées arrondies à 5 décimales (environ 1 m). Lignes triées par mode (métro, RER, train, tram, bus) puis par numéro en ordre naturel. Dessertes triées par sens, puis nombre de voyages décroissant, puis suite de gares. Identifiant de desserte : `<route_id>:<sens>:<rang>`. JSON compact sur une ligne.

### Modes

| `route_type`                                            | Mode Somnibus                                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 0, 900–999 (tram)                                       | `tram`                                                                                                     |
| 1, 400–499 (métro)                                      | `metro`                                                                                                    |
| 2, 100–199 (train)                                      | `rer` si `route_short_name` vaut A à E ou si le nom long contient « RER », sinon `train` (Transilien, TER) |
| 3, 11, 700–899 (bus, trolleybus)                        | `bus`                                                                                                      |
| 7, 1400–1499 (funiculaire)                              | ignoré                                                                                                     |
| 4, 5, 6, 1200–1399 (bateau, tram à câble, téléphérique) | ignoré                                                                                                     |

Le funiculaire de Montmartre est ignoré : deux stations, 90 secondes de trajet, aucun risque de s'y endormir. Le téléphérique Câble C1 est ignoré pour la même raison, et parce que le GPS y est inutile.

## Taille de sortie estimée

Ordres de grandeur, à confirmer au premier passage sur le vrai flux. Le résumé du script affiche la taille réelle.

| Modes                                | Lignes  | Gares           | Dessertes | `network.json`              |
| ------------------------------------ | ------- | --------------- | --------- | --------------------------- |
| métro                                | ~16     | ~310            | ~60       | ~0,1 Mo                     |
| + RER                                | ~5      | ~250            | ~300      | ~0,3 Mo                     |
| + train (Transilien, TER)            | ~15     | ~400            | ~500      | ~0,4 Mo                     |
| + tram                               | ~15     | ~250            | ~50       | ~0,05 Mo                    |
| **défaut (métro, RER, train, tram)** | **~50** | **~1 100**      | **~900**  | **~1 Mo** (~0,2 Mo en gzip) |
| + bus (`--modes ...,bus`)            | ~1 900  | ~20 000 et plus | ~10 000   | ~10 Mo et plus              |

Les dessertes du RER et du Transilien sont nombreuses, une par mission (omnibus, semi-direct, terminus partiel). C'est ce poste qui pèse le plus.

## Fixtures

- `fixtures/gtfs-mini/` : mini GTFS écrit à la main pour les tests du script. Il couvre une ligne de métro dans les deux sens avec quais regroupés sous leur gare, une ligne de RER à deux branches avec une mission directe qui saute des gares, un voyage après minuit (`24:50:00` → `25:10:00`), une ligne de Transilien sans couleurs, un tram sans couleur de texte avec deux arrêts à la même minute, et un bus et un funiculaire à filtrer. Les arrêts d'un voyage y sont volontairement dans le désordre, et une gare n'est desservie par aucun voyage. Les tests (`scripts/gtfs/lib/build.test.ts`) le lisent comme dossier et comme zip fabriqué à la volée.
- `fixtures/network.fixture.json` : réseau compact pour les tests du domaine et le trajet simulé. Il contient le métro 1 complet (25 stations, La Défense ↔ Château de Vincennes, une desserte par sens) et le RER B avec trois missions par sens :
  - Aéroport CDG 2 ↔ Saint-Rémy-lès-Chevreuse, omnibus : branche CDG, tronc, branche Saint-Rémy ;
  - Aéroport CDG 2 ↔ Massy-Palaiseau, directe entre Aéroport CDG 1 et Gare du Nord, sans arrêt intermédiaire ;
  - Mitry-Claye ↔ Robinson, omnibus : branche Mitry, tronc, branche Robinson.

  Les identifiants de gares (`IDFM:<zone de correspondance>`, par exemple `IDFM:71517` pour La Défense), les noms et les coordonnées sont réels. Ils viennent du jeu « Gares et stations du réseau ferré d'Île-de-France (par ligne) », interrogé via l'API tabulaire de data.gouv.fr le 1er novembre 2026. Les couleurs viennent du référentiel IDFM : métro 1 `#FFCD00`, texte noir ; RER B `#5291CE`, texte blanc. Les temps de parcours, eux, sont estimés : pour le métro, 60 à 120 s par interstation, choisis à la main ; pour le RER, 50 s plus la distance à vol d'oiseau majorée de 15 % à 14 m/s, arrondi à 30 s, avec un minimum de 90 s ; 22 min pour le direct Aéroport CDG 1 → Gare du Nord. Les nombres de voyages sont fictifs. `src/domain/network/fixture.test.ts` vérifie que la fixture passe `validateNetwork`.

## Limites connues

- **Dessertes exactes, sans fusion.** Deux voyages qui diffèrent d'une seule gare forment deux dessertes : terminus partiel, arrêt sauté un soir, variante de travaux. On garde tout et le poids `tripCount` permet de choisir la desserte la plus courante. Aucune desserte rare n'est filtrée.
- **Toute la période du flux.** Les 30 jours sont agrégés sans tenir compte de `calendar.txt` : semaine, week-end, nuit et travaux se mélangent. Les temps médians reflètent la journée type. Une desserte de travaux temporaire apparaît comme une desserte comme les autres, avec peu de voyages.
- **Temps médians.** Le temps d'un segment est la médiane des écarts entre heures d'arrivée et inclut l'arrêt à la gare de départ. Les horaires IDFM du RER et du Transilien sont souvent à la minute : un segment peut valoir 0 s, ramené à 30 s, et la précision est d'environ ±30 s. Pas de distinction heure de pointe / heure creuse.
- **Branches.** Une ligne à branches n'a pas de « forme » propre : chaque mission est une desserte linéaire indépendante. C'est au domaine de choisir la bonne desserte pour un trajet (`tripCount`, gares de départ et d'arrivée).
- **Sens.** `direction_id` absent vaut 0. Le sens 0 d'IDFM n'a pas de signification géographique fixe.
- **`stop_times.txt` doit être groupé par `trip_id`.** C'est le cas du flux IDFM. Sinon le script s'arrête avec un message explicite, plutôt que de tout charger en mémoire.
- **Arrêts inconnus.** Un voyage qui référence un arrêt absent de `stops.txt`, ou une gare sans coordonnées, est ignoré et compté dans les avertissements.
- **Identifiants.** La gare d'un quai est son `parent_station` du GTFS. On suppose qu'il s'agit de l'identifiant de zone de correspondance `IDFM:<id>`, comme dans la fixture, mais cela n'a pas pu être vérifié sur le vrai flux depuis l'environnement de développement. Les identifiants de la fixture pourraient donc ne pas correspondre exactement à ceux du `network.json` généré.
- **Couleurs.** Celles de `routes.txt` sont prises telles quelles. En leur absence, gris neutre `#6E6E6E`.
