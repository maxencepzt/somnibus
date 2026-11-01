# Somnibus : parcours et wireframes

Statut : proposition, en attente de validation.

Contexte d'usage retenu pour chaque écran : debout, une main, pouce droit ou gauche, fatigué, parfois dans un tunnel avec l'écran au minimum. Au réveil : à moitié endormi, une seconde pour comprendre.

Règles communes :

- l'action principale est toujours en bas, dans la zone du pouce, hauteur ≥ 64 pt, pleine largeur ;
- zones tactiles ≥ 48 × 48 pt partout, ≥ 56 pt pour les éléments de liste ;
- une seule action principale par écran ;
- la couleur de ligne n'est jamais seule : badge avec le numéro ou la lettre, et libellé lisible par VoiceOver/TalkBack (« Métro ligne 1 ») ;
- tout le texte suit la taille dynamique ; les wireframes ci-dessous sont à taille standard, la mise en page passe en une colonne et défile quand le texte grossit ;
- thème sombre par défaut si le système est en sombre ; contraste AA vérifié par un test sur les tokens.

## Parcours principaux

**P1. Lancer un favori (le cas de tous les jours)** : ouvrir l'app → toucher la carte du favori. Le trajet démarre, l'écran « Trajet en cours » s'affiche avec un bandeau « Annuler » pendant 5 s. Un appui. Si un contrôle avant départ échoue (pas d'écouteurs en mode écouteurs uniquement, volume média à zéro, permission manquante), une feuille s'ouvre avec le problème et un bouton « Partir quand même » ou « Corriger » : deux appuis.

**P2. Nouveau trajet** : Accueil → « Nouveau trajet » → choisir la ligne (recherche + lignes récentes) → choisir la destination → départ déduit de la position, modifiable → « Me réveiller ». Option « Enregistrer en favori » cochée sur l'écran récapitulatif.

**P3. Réveil** : alarme → écran plein (ou notification plein écran Android, ou alerte AlarmKit) → « Je suis réveillé ». Fin du trajet, retour à l'accueil.

**P4. Réglage de l'alarme** : Accueil → icône réglages → « Alarme » → choisir sortie, motif, son ; chaque option a un bouton ▶ qui joue un aperçu de 3 s.

**P5. Premier lancement** : 4 écrans d'explication, un par permission, chaque fois avant la demande système. Refus → l'écran suivant dit ce qui ne marchera pas, et l'accueil garde un bandeau tant que ce n'est pas corrigé.

## Wireframes

### 1. Accueil

```
┌──────────────────────────────────┐
│ Somnibus                     ⚙︎  │
│                                  │
│ Mes trajets                      │
│ ┌──────────────────────────────┐ │
│ │ [ 1 ]  → La Défense          │ │
│ │        réveil à Esplanade    │ │
│ │        depuis Nation       ▶ │ │
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │ [ B ]  → Massy-Palaiseau     │ │
│ │        réveil à Massy-Verr.  │ │
│ │        depuis Châtelet     ▶ │ │
│ └──────────────────────────────┘ │
│                                  │
│ ⚠ Localisation « Toujours » off  │
│   Corriger ›                     │
│                                  │
│ ┌──────────────────────────────┐ │
│ │        + Nouveau trajet      │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

Carte entière tactile (≥ 88 pt de haut). Appui long : modifier, supprimer, réordonner. Sans favori, l'écran montre seulement le gros bouton « Nouveau trajet » et une phrase d'explication.

### 2. Choix de la ligne

```
┌──────────────────────────────────┐
│ ‹  Quelle ligne ?                │
│ ┌──────────────────────────────┐ │
│ │ 🔍 Rechercher (13, RER A…)   │ │
│ └──────────────────────────────┘ │
│ Récentes                         │
│  [1] [B] [13]                    │
│ Métro                            │
│  [1] [2] [3] [3b] [4] [5] [6]    │
│  [7] [7b] [8] [9] [10] [11] …    │
│ RER                              │
│  [A] [B] [C] [D] [E]             │
│ Train · Tram                     │
│  [H] [J] [K] … [T1] [T2] …       │
└──────────────────────────────────┘
```

Grille de badges de 56 pt. Le clavier n'est pas ouvert par défaut : la plupart des choix se font en un appui.

### 3. Destination (et départ)

```
┌──────────────────────────────────┐
│ ‹  [1] Où descends-tu ?          │
│ ┌──────────────────────────────┐ │
│ │ 🔍 Station                   │ │
│ └──────────────────────────────┘ │
│  Château de Vincennes            │
│  Bérault                         │
│  Saint-Mandé                     │
│  Porte de Vincennes              │
│  Nation               📍 ici     │
│  Reuilly–Diderot                 │
│  …                               │
└──────────────────────────────────┘
```

Liste dans l'ordre de la ligne, station la plus proche marquée « ici » (texte, pas seulement une icône). Toucher une station la choisit comme destination.

### 4. Récapitulatif avant départ

```
┌──────────────────────────────────┐
│ ‹                                │
│ [1]  Nation → La Défense         │
│      Départ : Nation (position)  │
│      Modifier le départ ›        │
│                                  │
│ Réveil à                         │
│  Esplanade de la Défense         │
│                                  │
│ Prévenir   [ 1 ] [ 2 ] [ 3 ]     │
│            arrêt(s) avant        │
│                                  │
│ Alarme : vibration + écouteurs › │
│ ☑ Enregistrer en favori          │
│                                  │
│ ┌──────────────────────────────┐ │
│ │        Me réveiller          │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

### 5. Contrôle avant départ (feuille, seulement si problème)

```
┌──────────────────────────────────┐
│                                  │
│  🎧  Aucun écouteur connecté     │
│                                  │
│  En mode « écouteurs seulement », │
│  tu seras réveillé par vibration │
│  uniquement.                     │
│                                  │
│ ┌──────────────────────────────┐ │
│ │      Partir en vibration     │ │
│ └──────────────────────────────┘ │
│        Choisir une autre alarme  │
└──────────────────────────────────┘
```

Même gabarit pour « volume média à 0 % », « localisation refusée » (bloquant : pas de bouton « partir »), « notifications refusées ».

### 6. Trajet en cours

```
┌──────────────────────────────────┐
│ [1] vers La Défense              │
│                                  │
│          3                       │
│   arrêts avant le réveil         │
│                                  │
│  ● Nation          (départ)      │
│  ● Reuilly–Diderot               │
│  ◉ Gare de Lyon    ← tu es ici   │
│  ○ Bastille                      │
│  ○ Saint-Paul                    │
│  ⏰ Esplanade      réveil        │
│  ◎ La Défense      descente      │
│                                  │
│ Alarme de secours : 8 h 42       │
│ Signal : approximatif (réseau)   │
│                                  │
│ ┌──────────────────────────────┐ │
│ │       Arrêter le trajet      │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

Le chiffre est l'information principale (taille ~ 96 pt). La qualité du signal est en texte. « Arrêter » demande une confirmation (appui maintenu 1 s avec remplissage animé), pour éviter un arrêt par erreur dans une poche.

### 7. Écran verrouillé (Live Activity iOS / notification Android)

```
┌──────────────────────────────────┐
│ [1] Réveil à Esplanade de la Déf.│
│ ▮▮▮▮▮▯▯   3 arrêts restants      │
│ Descente : La Défense            │
└──────────────────────────────────┘
```

Android : notification persistante du service, même contenu, bouton « Arrêter ». Dynamic Island compacte : badge de ligne + nombre d'arrêts.

### 8. Alarme

```
┌──────────────────────────────────┐
│                                  │
│  Descends à                      │
│                                  │
│  LA                              │
│  DÉFENSE                         │
│                                  │
│  dans 1 arrêt                    │
│                                  │
│ ┌──────────────────────────────┐ │
│ │                              │ │
│ │                              │ │
│ │      Je suis réveillé        │ │
│ │                              │ │
│ │                              │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```

Fond plein à fort contraste, nom de station à la taille maximale qui tient sur deux lignes, bouton sur toute la moitié basse. Rien d'autre : pas de menu, pas de lien. VoiceOver annonce « Descends à La Défense dans un arrêt » dès l'apparition. Le bouton coupe immédiatement son et vibration (retour haptique léger de confirmation).

### 9. Réglages de l'alarme

```
┌──────────────────────────────────┐
│ ‹  Alarme                        │
│ Comment te réveiller ?           │
│ ( ) Vibration                    │
│ ( ) Son                          │
│ (•) Son + vibration              │
│                                  │
│ ☑ Son seulement dans les         │
│   écouteurs                      │
│   Sinon : vibration seule.       │
│                                  │
│ Vibration                        │
│  Impulsions courtes        ▶     │
│  Impulsions longues        ▶     │
│ •Crescendo                 ▶     │
│  Battement                 ▶     │
│                                  │
│ Son                              │
│ •Carillon doux             ▶     │
│  Réveil classique          ▶     │
│                                  │
│ Si je ne réagis pas en 30 s :    │
│  plus fort + vibration     ✓     │
│                                  │
│ Tester l'alarme de secours ›     │
└──────────────────────────────────┘
```

Chaque ▶ est une zone de 48 pt séparée de la ligne (toucher la ligne sélectionne, toucher ▶ joue 3 s). « Tester l'alarme de secours » programme l'alarme système dans 10 s et rappelle de vérifier le volume « Alarmes et minuteurs » d'iOS 27.

### 10. Onboarding (4 écrans, même gabarit)

```
┌──────────────────────────────────┐
│                         1 / 4    │
│                                  │
│        [illustration]            │
│                                  │
│  Suivre ton trajet               │
│                                  │
│  Pour savoir quand tu approches, │
│  Somnibus suit ta position       │
│  pendant le trajet, même écran   │
│  verrouillé. Rien n'est envoyé   │
│  nulle part.                     │
│                                  │
│ ┌──────────────────────────────┐ │
│ │          Autoriser           │ │
│ └──────────────────────────────┘ │
│              Plus tard           │
└──────────────────────────────────┘
```

Écrans : localisation, notifications, alarmes (AlarmKit iOS / alarmes exactes Android), et sur Android seulement la batterie (avec instructions Samsung ou OnePlus selon l'appareil). Après un refus :

```
│  Sans la localisation, Somnibus  │
│  ne peut pas savoir où tu es.    │
│  Seule l'alarme de secours à     │
│  heure fixe fonctionnera.        │
│ ┌──────────────────────────────┐ │
│ │     Ouvrir les réglages      │ │
│ └──────────────────────────────┘ │
```

### 11. Banc d'essai (réglages > développeur)

```
┌──────────────────────────────────┐
│ ‹  Banc d'essai                  │
│ Lance un test, verrouille,       │
│ mets le téléphone en poche.      │
│                                  │
│ Vibration · Core Haptics     ▶   │
│ Vibration · son système      ▶   │
│ Vibration · notifications    ▶   │
│ Vibration · AlarmKit muet    ▶   │
│ Son · écouteurs              ▶   │
│ Alarme de secours            ▶   │
│ Programme complet + escalade ▶   │
│                                  │
│ Départ dans [10 s ▾]             │
│                                  │
│ Trajet simulé (métro 1)      ›   │
│ Journal des trajets          ›   │
└──────────────────────────────────┘
```

## Design system

Tokens (`src/ui/theme/tokens.ts`) :

- couleurs sémantiques (`bg`, `surface`, `text`, `textMuted`, `accent`, `danger`, `warning`, `onAccent`…) en sombre et en clair, chaque paire texte/fond testée ≥ 4,5:1 (≥ 3:1 pour les grands textes) ;
- couleurs de ligne lues depuis les données, avec choix automatique du texte noir ou blanc selon le contraste ;
- espacements 4, 8, 12, 16, 24, 32, 48 ;
- typographie : échelle basée sur la police système (SF / Roboto), tailles `display` 96, `title` 28, `body` 17, `caption` 13, toutes multipliées par le facteur de taille dynamique ;
- rayons 8, 16, 24 ; durées d'animation 150 / 250 ms, désactivées si « Réduire les animations » est actif.

Composants : `Screen`, `PrimaryButton` (64 pt), `HoldToConfirmButton`, `LineBadge`, `FavoriteCard`, `StationRow`, `StopTimeline`, `Sheet`, `Banner`, `SegmentedControl`, `PreviewRow`, `PermissionStep`.
