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

> **À vérifier avant toute diffusion publique de l'app.** Seul le champ licence de data.gouv.fr a pu être lu directement. Les autres sources n'étaient pas joignables depuis l'environnement de développement et ne sont connues que par des résultats de recherche web : elles sont marquées « non vérifié ».

Ce qu'on sait, source par source :

- **data.gouv.fr** (lu via l'API le 1er novembre 2026) : le champ licence du jeu vaut `notspecified` (licence non renseignée).
- **PRIM (portail open data d'IDFM)**, page des licences (https://prim.iledefrance-mobilites.fr/fr/licences), **non vérifié** : les données de passage théoriques et temps réel du réseau IDFM relèveraient de la **Licence Mobilités**, les autres données restant en Licence Ouverte (Etalab) ou ODbL. Les horaires prévus GTFS sont des données de passage théoriques.
- **transport.data.gouv.fr**, **non vérifié** : le jeu IDFM « Réseaux urbains et interurbains », qui contient ce GTFS, serait affiché sous Licence Mobilités.
- **Documentation GTFS d'IDFM** (PDF ci-dessus, plus ancienne ; contenu connu par recherche web, **non vérifié**) : « Données sous licence ODbL ».

Somnibus retient donc, à titre provisoire, la **Licence Mobilités**. C'est la plus récente et la plus exigeante des deux, et elle reprend les obligations de l'ODbL 1.0 : citer la source, partager à l'identique la base dérivée, ne pas en restreindre l'accès techniquement. Elle y ajoute la possibilité pour le producteur d'identifier les réutilisateurs. **Lire la page des licences PRIM et celle de transport.data.gouv.fr avant toute diffusion publique, et corriger `scripts/gtfs/lib/attribution.ts` si besoin.**

Conséquences pour Somnibus :

1. **Attribution** : afficher dans l'app, sur l'écran « À propos » ou « Sources », le texte de `network.source.attribution` :

   > Données transport : Île-de-France Mobilités, « Horaires prévus sur les lignes de transport en commun d'Île-de-France (GTFS) », Licence Mobilités.

   avec un lien vers `network.source.licenseUrl`. Le texte vient de `scripts/gtfs/lib/attribution.ts` : le modifier là, et pas dans l'app.

2. **Partage à l'identique** : `network.json` est une base de données dérivée. Si l'app est diffusée publiquement, ce fichier doit rester disponible sous la même licence, par exemple en le publiant à côté de l'app ou dans le dépôt public.

La fixture `fixtures/network.fixture.json` reprend les gares du jeu « Gares et stations du réseau ferré d'Île-de-France (par ligne) » (IDFM, data.gouv.fr id `56f26f0cb595087c66b9b2f8`), publié sous **Licence Ouverte 2.0** (lu via l'API data.gouv.fr ; attribution : « Île-de-France Mobilités »). Ses deux couleurs de ligne viennent du « Référentiel des lignes de transport en commun d'Île-de-France » (IDFM, data.gouv.fr id `5e2fb37edee7e72427f5c8eb`, ODbL, lu via l'API data.gouv.fr).

## Réseau de démonstration

`npm install` (script `postinstall`, `scripts/data/ensure-network.js`) copie la fixture dans `assets/data/network.json` quand aucun réseau n'y est. Ce réseau de démonstration (métro 1 et RER B) porte `source.feedVersion: "demo-fixture-1"`. Le préfixe `demo-` est réservé à la démo ; `isDemoNetwork(network)` (`src/domain/network/demo.ts`) le teste, et l'UI s'en sert pour afficher un bandeau « réseau de démonstration ».

Au `npm install` suivant :

- si `assets/data/network.json` est encore une démo (`feedVersion` commençant par `demo-`, ou `fixture-1` pour la toute première copie) et que la fixture a changé, la copie est remplacée ;
- un réseau généré par `npm run gtfs` (son `feedVersion` est celui du flux IDFM) ou un fichier illisible n'est jamais touché.

**Les APK construits par la CI embarquent la démo** : la CI lance `npm ci`, donc `postinstall`, et ne génère pas de réseau complet (le zip IDFM n'est pas téléchargé en CI). Pour une version avec le réseau complet, générer `assets/data/network.json` sur le Mac avant le build local ou EAS.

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
| `--min-trips <n>`             | écarte les dessertes de moins de `n` voyages (travaux, voyages isolés), sauf la plus fréquente de chaque sens ; défaut 2                     |
| `--unsorted`                  | lit `stop_times.txt` en mémoire au lieu de le supposer groupé par `trip_id` (automatique s'il ne l'est pas)                                  |
| `--allow-http`                | accepte une URL `http:` ; refusée par défaut, le zip n'étant pas signé                                                                       |
| `--generated-at <iso>`        | horodatage écrit dans le fichier ; défaut : maintenant. À fixer pour obtenir un fichier identique octet pour octet d'une exécution à l'autre |
| `--pretty`                    | JSON indenté, environ deux fois plus gros                                                                                                    |

Le script affiche sa progression puis un résumé : fichier écrit, taille, nombre de lignes par mode, de dessertes et de gares, lignes de `stop_times.txt` lues, voyages retenus et agrégés, dessertes rares écartées, girouettes remplacées, puis la liste des avertissements (voyages écartés et pourquoi, lignes CSV mal formées, fichiers en double dans le zip…). Il valide le réseau avec `validateNetwork` avant d'écrire, et n'écrit rien si la validation échoue (code de sortie 1). L'écriture est atomique : fichier temporaire voisin puis renommage, donc jamais de `network.json` à moitié écrit.

Le téléchargement est abandonné au bout de 15 minutes. Un Ctrl-C (SIGINT) ou un SIGTERM pendant l'exécution supprime le dossier temporaire du zip.

Débit mesuré sur un flux synthétique : 2 millions de lignes de `stop_times.txt` en 13 à 17 s, 175 Mo de mémoire au plus en lecture groupée, 210 Mo en lecture en mémoire (`--unsorted`, 800 000 lignes retenues). Le GTFS IDFM complet compte de l'ordre de 15 à 20 millions de lignes, soit 2 à 3 minutes.

## Ce que fait le script

Code dans `scripts/gtfs/lib/` (un module par étape, chacun testé) :

| Module         | Rôle                                                                                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `source.ts`    | ouvre un dossier, un zip local (`yauzl`, lecture entrée par entrée ; en cas de nom en double, l'entrée la moins profonde est retenue avec un avertissement) ou une URL `https:` (téléchargement en flux vers un fichier temporaire, délai maximal, nettoyage sur signal) |
| `csv.ts`       | lit un fichier CSV en flux (`csv-parse`) : BOM, CRLF, espaces, guillemets isolés tolérés, lignes au nombre de colonnes incorrect comptées ; le fichier est fermé même si la lecture s'arrête avant la fin                                                                |
| `modes.ts`     | `route_type` → mode (voir plus bas), option `--modes`                                                                                                                                                                                                                    |
| `colors.ts`    | couleurs `#RRGGBB` normalisées ; texte noir ou blanc calculé si `route_text_color` manque ; gris `#6E6E6E` si `route_color` manque                                                                                                                                       |
| `time.ts`      | heures GTFS, y compris au-delà de 24:00:00 (`25:10:00`)                                                                                                                                                                                                                  |
| `median.ts`    | médiane exacte par histogramme : mémoire proportionnelle au nombre de durées distinctes, pas au nombre de voyages                                                                                                                                                        |
| `aggregate.ts` | regroupement des voyages en dessertes, temps médians, girouette, boucles, dessertes rares, segments invraisemblables                                                                                                                                                     |
| `build.ts`     | enchaînement complet, tri déterministe                                                                                                                                                                                                                                   |
| `cli.ts`       | arguments, validation, écriture, résumé                                                                                                                                                                                                                                  |

Étapes :

1. `routes.txt` : on ne garde que les modes demandés.
2. `trips.txt` : voyages de ces lignes (ligne, `direction_id`, `trip_headsign`).
3. `stops.txt` : chaque quai est rattaché à sa gare en remontant `parent_station` jusqu'à un arrêt `location_type=1`. Un arrêt sans parent (arrêt de tram ou de bus isolé) est sa propre gare. Une gare parente sans coordonnées prend celles d'un de ses quais (compté dans le résumé) ; si ni la gare ni le quai n'en ont, les voyages qui y passent sont écartés.
4. `stop_times.txt`. On suppose qu'il est groupé par `trip_id` : **supposé pour IDFM, à confirmer au premier passage** (le résumé l'indique). Il est alors lu en flux, voyage par voyage, sans rien garder d'autre que le voyage en cours. Si un voyage réapparaît plus loin, le script relit le fichier en gardant en mémoire, sous forme compacte (4 entiers par arrêt), les seules lignes des voyages retenus, regroupées par `trip_id`, puis agrège ; `--unsorted` force ce mode dès le départ. Dans les deux cas :
   - une ligne où `pickup_type` et `drop_off_type` valent tous deux 1 (le train passe sans s'arrêter) est ignorée ;
   - un voyage dont un `stop_sequence` est absent ou non entier, ou qui référence un arrêt inconnu, est écarté et compté ;
   - les arrêts sont triés par `stop_sequence`, les arrêts consécutifs dans la même gare fusionnés ;
   - un voyage qui repasse par une gare déjà desservie (boucle A B C B D) est écarté et compté : une gare ne peut figurer qu'une fois dans une desserte ;
   - chaque voyage alimente la desserte (ligne, sens, suite exacte de gares) qui lui correspond. Pour chaque segment, l'écart entre les deux heures d'arrivée est ajouté à un histogramme. Le temps d'un segment inclut donc l'arrêt en gare au départ. Un écart de plus de 2 h est ignoré comme invraisemblable ; une desserte dont un segment n'a que de tels écarts est écartée.
5. Pour chaque desserte : `segmentSeconds` = médiane arrondie à la seconde (moyenne des deux valeurs centrales si le nombre d'observations est pair), au moins 30 s, 60 s si aucune heure n'est exploitable ; `tripCount` = nombre de voyages ; `headsign` = girouette la plus fréquente (ordre alphabétique en cas d'égalité) si elle désigne une gare de la desserte, sinon nom du terminus (les `trip_headsign` du RER sont souvent des codes mission comme « KOHL »). Les dessertes de moins de `--min-trips` voyages (2 par défaut) sont écartées, sauf la plus fréquente de chaque sens.
6. Sortie : gares desservies seulement, triées par identifiant, coordonnées arrondies à 5 décimales (environ 1 m). Lignes triées par mode (métro, RER, train, tram, bus) puis par numéro en ordre naturel. Dessertes triées par sens, puis nombre de voyages décroissant, puis suite de gares. Identifiant de desserte : `<route_id>:<sens>:<rang>`. JSON compact sur une ligne.

### Modes

| `route_type`                                            | Mode Somnibus                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 0, 900–999 (tram)                                       | `tram`                                                                                       |
| 1, 400–499 (métro)                                      | `metro`                                                                                      |
| 2, 100–199 (train)                                      | `rer` si `route_short_name` vaut exactement A, B, C, D ou E, sinon `train` (Transilien, TER) |
| 3, 11, 700–899 (bus, trolleybus)                        | `bus`                                                                                        |
| 7, 1400–1499 (funiculaire)                              | ignoré                                                                                       |
| 4, 5, 6, 1200–1399 (bateau, tram à câble, téléphérique) | ignoré                                                                                       |

Les trams-trains (T4, T11, T12, T13) suivent leur `route_type` : `tram` s'ils sont publiés en 0, `train` s'ils le sont en 2 (leur nom court n'est pas une lettre A à E). À vérifier au premier passage.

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

- `fixtures/gtfs-mini/` : mini GTFS écrit à la main pour les tests du script. Il couvre une ligne de métro dans les deux sens avec quais regroupés sous leur gare, une ligne de RER à deux branches avec une mission directe qui saute des gares (dont un passage sans arrêt `pickup_type=1`/`drop_off_type=1`) et des girouettes en code mission, un voyage après minuit (`24:50:00` → `25:10:00`), une gare parente sans coordonnées, une ligne de Transilien sans couleurs avec un écart invraisemblable de 3 h, un tram sans couleur de texte avec deux arrêts à la même minute et un voyage en boucle, un voyage au `stop_sequence` invalide, un voyage sans horaires, et un bus et un funiculaire à filtrer. Les arrêts d'un voyage y sont volontairement dans le désordre, et une gare n'est desservie par aucun voyage. Les tests (`scripts/gtfs/lib/build.test.ts`) le lisent comme dossier, comme zip fabriqué à la volée, et avec un `stop_times.txt` entrelacé (non groupé par voyage) qui doit donner exactement le même réseau.
- `fixtures/network.fixture.json` : réseau compact pour les tests du domaine et le trajet simulé. C'est aussi le réseau de démonstration (voir plus haut). Il contient le métro 1 complet (25 stations, La Défense ↔ Château de Vincennes, une desserte par sens) et le RER B avec quatre missions par sens :
  - Aéroport CDG 2 ↔ Saint-Rémy-lès-Chevreuse, omnibus : branche CDG, tronc, branche Saint-Rémy (38 voyages) ;
  - Aéroport CDG 2 ↔ Massy-Palaiseau, directe entre Aéroport CDG 1 et Gare du Nord, sans arrêt intermédiaire (32 voyages) ;
  - Mitry-Claye ↔ Robinson, omnibus : branche Mitry, tronc, branche Robinson (54 voyages) ;
  - Gare du Nord ↔ Massy-Palaiseau, omnibus à terminus partiel (20 voyages).

  Les identifiants de gares (`IDFM:<zone de correspondance>`, par exemple `IDFM:71517` pour La Défense), les noms et les coordonnées sont réels. Ils viennent du jeu « Gares et stations du réseau ferré d'Île-de-France (par ligne) », interrogé via l'API tabulaire de data.gouv.fr le 1er novembre 2026. Les couleurs viennent du « Référentiel des lignes » d'IDFM (champs `ColourWeb_hexa` et `TextColourWeb_hexa`) : métro 1 `#FFBE00`, texte noir ; RER B `#5091CB`, texte blanc. Les temps de parcours, eux, sont estimés : pour le métro, 60 à 120 s par interstation, choisis à la main ; pour le RER, 50 s plus la distance à vol d'oiseau majorée de 15 % à 14 m/s, arrondi à 30 s, avec un minimum de 90 s ; 22 min pour le direct Aéroport CDG 1 → Gare du Nord. Les nombres de voyages (`tripCount`) sont fictifs, mais **ils influencent les estimations du domaine** : `planTrip` (`src/domain/planning/planTrip.ts`) départage les dessertes également complètes par `tripCount`, et cale ses horaires estimés sur la mission la plus rapide parmi celles qui pèsent au moins 10 % de la plus fréquente (`FAST_MISSION_MIN_TRIP_SHARE`). Modifier ces nombres peut donc changer un plan de trajet de la démo et les tests qui s'appuient dessus. `src/domain/network/fixture.test.ts` vérifie que la fixture passe `validateNetwork`.

## Limites connues

- **Dessertes exactes, sans fusion.** Deux voyages qui diffèrent d'une seule gare forment deux dessertes : terminus partiel, arrêt sauté un soir, variante de travaux. Les dessertes de moins de `--min-trips` voyages sont écartées (sauf la plus fréquente de chaque sens) ; les autres sont gardées, et le poids `tripCount` permet de choisir la plus courante.
- **Boucles.** Les voyages qui repassent par une gare (y compris les lignes circulaires dont le terminus est aussi l'origine) sont écartés. Une ligne de bus circulaire disparaît donc entièrement.
- **Toute la période du flux.** Les 30 jours sont agrégés sans tenir compte de `calendar.txt` : semaine, week-end, nuit et travaux se mélangent. Les temps médians reflètent la journée type. Une desserte de travaux temporaire apparaît comme une desserte comme les autres, avec peu de voyages.
- **Temps médians.** Le temps d'un segment est la médiane des écarts entre heures d'arrivée et inclut l'arrêt à la gare de départ. Les horaires IDFM du RER et du Transilien sont souvent à la minute : un segment peut valoir 0 s, ramené à 30 s, et la précision est d'environ ±30 s. Pas de distinction heure de pointe / heure creuse.
- **Branches.** Une ligne à branches n'a pas de « forme » propre : chaque mission est une desserte linéaire indépendante. C'est au domaine de choisir la bonne desserte pour un trajet (`tripCount`, gares de départ et d'arrivée).
- **Sens.** `direction_id` absent vaut 0. Le sens 0 d'IDFM n'a pas de signification géographique fixe.
- **`stop_times.txt` groupé par `trip_id` : supposé, à confirmer au premier passage.** Sinon le script le détecte et relit le fichier en mémoire (voyages retenus seulement). Avec les bus, ce mode peut demander plusieurs centaines de Mo de mémoire en plus.
- **Arrêts inconnus.** Un voyage qui référence un arrêt absent de `stops.txt`, ou une gare sans coordonnées, est ignoré et compté dans les avertissements.
- **Identifiants de gares.** L'identifiant d'une gare (`StationId`) est la zone d'arrêt parente IDFM telle qu'elle figure dans `parent_station` du GTFS, sans transformation. La fixture utilise `IDFM:<zone de correspondance>` (par exemple `IDFM:71517`), tiré du jeu des gares. **Le format réel dans le GTFS (`IDFM:NNNNN`, `IDFM:monomodalStopPlace:NNNNN` ou autre) est à vérifier au premier passage** : il n'a pas pu être lu depuis l'environnement de développement. Les identifiants de la fixture peuvent donc différer de ceux du `network.json` généré. Conséquence : les favoris enregistrés sur le réseau de démonstration (ils stockent des `StationId`) ne seront plus reconnus après passage au réseau complet, et inversement ; à traiter dans l'app (purge ou correspondance par nom) si c'est gênant.
- **Couleurs.** Celles de `routes.txt` sont prises telles quelles. En leur absence, gris neutre `#6E6E6E`.
- **Passages sans arrêt.** Seules les lignes où `pickup_type` et `drop_off_type` valent tous deux 1 sont ignorées. Une gare où l'on peut seulement monter ou seulement descendre reste dans la desserte.
