# ROADMAP.md — carte du projet (à lire AVANT toute modification)

But : comprendre le projet sans relire tout le code. Mettre ce fichier à jour à chaque évolution.

## 1. Stack
Tauri v2 (Rust + SQLite) · React 18 · HeroUI v2 · Tailwind v4 · TypeScript (`strict: false`) · alias `@` = `src/`.
Vérifier : `npm install && npx tsc --noEmit` (le build Rust n'est pas testable sans cargo).
Connexion : admin / admin. Interface en français. Commentaires de code en français.

## 2. Modèle de données (`src/types.ts`)
- `CompetitionData` = `competition` (réglages) + `participants` + `matches` + `pools` + `winners` + `completedStages` + `isStarted` + `trophyImage` + `matchLimits`.
- Groupe = `section|catégorie|label` (clé), membres triés par level décroissant (`buildGroups`).
- Clés d'étapes (`match.stage`, `data.winners[étape]`) :
  - montée : `sec|cat|label|m` ; qualifié du label : `sec|cat|label|L`
  - tournoi : `sec|cat|label|pN` (pool N, N=0 → lettre Z, 1 → Y…), `sec|cat|label|w` (pool des gagnants)
  - finale de section : `sec|cat|f` ; ultime finale (entre sections) : `cat|u`
- Finale / ultime finale : toujours générées par `advance.ts` (un seul participant = gagnant d'office).

## 3. Persistance (IMPORTANT)
- SQLite géré par Rust : `src-tauri/src/database.rs` (structs typées, **un champ inconnu du struct est perdu à l'enregistrement**).
- Tables `competitions`, `participants`, `matches`. Les données d'état sans colonne dédiée vont dans le JSON de la colonne `competitions.state` : `pools`, `winners`, `completedStages`, `isStarted`, `trophyImage`, `matchLimits`, `competitionOptions`.
- **Ajouter un champ au niveau `CompetitionData`** : (1) `types.ts`, (2) `factory.newCompetition`, (3) struct `CompetitionData` Rust avec `#[serde(default)]`, (4) lecture `load_all_inner` (`state.get(..)`), (5) écriture `save_inner` (`json!{..}`). Aucune migration SQL nécessaire.
- Les options de format des matchs (`poolHomeAndAway`, `finalsHomeAndAway`, `canonicalPoolCount`) sont conservées dans `competitions.state.competitionOptions` pour ne pas ajouter de colonnes SQL et rester compatibles avec les anciennes bases.
- **Ajouter un champ dans `Competition`** : colonne dédiée → struct + `init_schema` (migration `ALTER TABLE`) + SELECT + INSERT/UPDATE (4 endroits).
- Front : `lib/store.ts` (cache + `updateActiveCompetition(mutate)` qui enregistre et synchronise les 2 fenêtres). Hors base (localStorage `rutc2.*`) : minuteurs, images de fond/entête, matchs par jour (`lib/planner.ts`). Toutes les images importées (fond, entête, trophée) sont normalisées en PNG via `lib/image.ts` afin de préserver la transparence.
- Heure des matchs : `Match.scheduledTime` (`HH:MM`), persistée dans la colonne SQLite `matches.scheduled_time` avec migration additive ; défaut interface/nouveaux matchs `11:40`.

## 4. Moteur (`src/lib/engine/`)
| Fichier | Rôle |
|---|---|
| `groups.ts` | catégorie d'un participant, `buildGroups` (ordre moteur), `sortedGroups` (ordre d'affichage : section > catégorie > label) |
| `pools.ts` | découpe en pools (strict / permissif), déplacements |
| `advance.ts` | `progressCompetition` : génère les matchs de chaque étape quand la précédente est finie |
| `standings.ts` | classement J V N D PTS d'une étape |
| `schedule.ts` | `Scheduler` (matchs/jour, repos, plafonds `matchLimits` par intervalle / jour / jours de semaine) + `planMatches` |
| `simulate.ts` | simulation au lancement (utilise aussi `Scheduler` + `matchLimits`) |
| `labels.ts` | libellés des étapes (`stepLabel`, `stageDescription`) |
| `scoring.ts`, `forfeit.ts` | scores, forfaits |

## 5. Roadmap des pools (visualisation)
- `lib/roadmap/tree.ts` : `buildRoadmaps(data)` → arbre par catégorie (pools → pool des gagnants → finale de section → ultime finale). Étapes futures = *placeholders* (« 1er du Pool Z », « Qualifié · Label A », « Vainqueur · Section »), remplacés par les noms dès que `data.winners` / les matchs existent. Pools non générés → aperçu via `computePools`.
- `lib/roadmap/draw.ts` : disposition + dessin canvas (étape finale au centre, sous-arbres alternés gauche/droite, pools à l'extérieur, trophée au-dessus de la racine). Constantes de taille en haut du fichier.
- `components/pools/RoadmapCanvas.tsx` (canvas, export PNG), `PoolsVisualization.tsx` (impression paysage, 1 catégorie / page).
- Images importées : `lib/image.ts` centralise la conversion en PNG avec canal alpha et redimensionnement ; utilisé par le fond, l'entête et le trophée. Le trophée est limité à 600 px, les images de présentation à 1920 px.

## 6. Pages et composants
- `App.tsx` : navigation par onglets (`Accueil, Compétitions, Participants, Pools, Planning, Matchs, Rapports`) ; `PresentationPage` = 2ᵉ fenêtre (`#/present`).
- **Pools** : `PoolsPage` (onglets Organisation / Visualisation) → `PoolsOrganization` (sections > catégories > labels, `GroupCard`, `PoolActions`, `SwapPlayers`, `MovePlayers`, `FinalsSummary`).
- **Compétitions** : `CompetitionsPage` (réglages, trophée, périodes d'inactivité **avec import/export**, sections, catégories, sons, images).
- **Planning** : `PlanningPage` → `PlanningToolbar`, `MatchLimits` (plafonds de matchs par intervalle / jour / jours choisis, avec import/export), `DisplayOptions`, `PlanningFilters`, `PlanningTable`. `PrintHeader` est placé avant le titre imprimé ; tableau avec bordures et en-tête coloré.
- **Matchs** : `MatchesPage` (calendrier, sélection d’une plage de dates pour imprimer les affiches ou résultats) ; `MatchCard` (heure de match modifiable) ; `MatchBanner` (présentation visuelle des affiches et résultats) ; `DayResultsSheet` (impression groupée par journée) ; `PresentationPage` (diffusion avec chronomètre numérique au-dessus du VS).
- **Rapports** : `BonusConfig` (seul endroit) + `ReportsTable`.

## 6b. Impression, zoom, menu contextuel
- Pools / Organisation : bloc `print:block` = une page par section+catégorie (`PrintHeader`, ligne « Label A | catégorie | Label B », labels en colonnes). L'écran reste inchangé.
- Roadmap : 2 canvas par catégorie (`RoadmapCanvas`) : écran (spacieux, zoom boutons / Ctrl+molette, `data-zoomable`) et impression (`mode: 'print'`, compact, disposition **verticale**, paysage Letter 8,5×11 ou Legal 8,5×14 via `@page` choisi dans `PoolsVisualization`). Le trophée peut aussi s'ajouter dans l'onglet Visualisation.
- `lib/lockdown.ts` (appelé par `main.tsx`) : zoom de l'interface bloqué (molette, clavier, pincement ; sauf `[data-zoomable]`) ; menu contextuel bloqué en production (sauf `[data-allow-contextmenu]`) ; meta viewport `user-scalable=no`.
- Zoom du roadmap : pourcentage saisissable, mémorisé dans localStorage `rutc2.roadmapZoom.<catégorie>`.
- Impression Organisation : une ligne = un groupe par label (`break-inside-avoid`) pour ne jamais couper un groupe ; fond blanc, sans ombres (`index.css`, `@media print`).
- Impression Planning : le tableau utilise `planning-print-table` ; en impression, le `thead` est forcé en `table-header-group` pour répéter les colonnes sur chaque page, les conteneurs débordants sont désactivés et les lignes restent indivisibles.
- Impression Matchs : `DayResultsSheet` crée deux feuilles dédiées (affiches des matchs à jouer et résultats des matchs terminés) ; une plage de dates est sélectionnable et chaque journée commence sur une nouvelle page. `body.print-posters` / `body.print-results` choisit la feuille imprimée. Les options communes `matchDisplaySettingsStore` (localStorage `rutc2.matchDisplaySettings`) permettent d'afficher/masquer le nom de la compétition et la date sur l'écran de présentation et les feuilles imprimées ; valeurs par défaut : affichés.
- `PoolActions` : « Annuler le lancement » (aucun match joué) et « Annuler la compétition » (cas extrême, mot de passe, `resetCompetition`).

## 7. Import / export Excel
- `lib/tabular.ts` : lecture (`readRows`, `parseDateCell` accepte AAAA-MM-JJ, JJ/MM/AAAA, dates Excel), écriture `.xlsx` via dialogue Tauri + `writeFileBytes`.
- `lib/periods.ts` : périodes d'inactivité (`debut`, `fin`) et plafonds de matchs (`debut`, `fin`, `qte_match`).
- Boutons réutilisables : `components/common/ImportExportButtons.tsx`.
- Participants : `lib/excel.ts` (`code, nom, prenom, section, classe, label, level`).

## 8. Conventions
- Un composant = un fichier ; une page = un fichier. Dates en `AAAA-MM-JJ` en interne, `formatDate` pour l'affichage.
- Éléments à masquer à l'impression : classe `no-print`. Couleurs de fond imprimées : `print-exact`.
- Modifier une compétition : toujours via `updateActiveCompetition((data) => { ... })`.
- Les dates saisies à la main dans le planning ne sont pas bloquées par les plafonds (seule la planification automatique les respecte).

## 9. Historique
- Évolution 6 : toutes les images importées dans l'application (fond de présentation, entête et trophée) passent par `lib/image.ts` et sont encodées en PNG avec canal alpha, afin d'éviter tout fond noir lié à une conversion JPEG.
- v1 : montée / tournoi, pools, planning, matchs, rapports, présentation.
- Évolution 4 : options communes d'affichage des matchs pour montrer/masquer le nom de la compétition et la date sur la présentation en direct, les affiches et les résultats imprimés ; réglages partagés entre les fenêtres et conservés localement, activés par défaut.
- Évolution 2 : onglets Pools (Organisation / Visualisation), ordre section > catégorie > label, roadmap canvas imprimable + trophée, plafonds de matchs par intervalle (import/export), import/export des périodes d'inactivité, suppression du doublon « Configuration des bonus » dans Rapports.
- Évolution 3 : plafonds de planning configurables sur tout l'intervalle, chaque jour ou certains jours de semaine ; options aller-retour pour la phase initiale et les phases finales ; contrainte canonique par catégorie `poolSize × 2ⁿ` (n ≥ 1) vérifiée avant lancement du tournoi ; en-tête et tableau améliorés à l'impression du planning. Les options de compétition sont persistées dans `state.competitionOptions` avec des valeurs par défaut pour les anciennes compétitions.

## 10. Idées / limites connues
- Un roadmap très large (2 sections, 3 niveaux) est réduit à l'impression : choisir une grande feuille (A3) ou exporter en PNG.
- Le code Rust modifié (champs `trophy_image`, `match_limits`) n'a pas pu être compilé dans l'environnement de rédaction : lancer `npm run tauri dev` pour vérifier.
