# ROADMAP.md — carte du projet RUTC (DEUX applications)

But : comprendre tout le projet sans relire le code. **À mettre à jour à chaque évolution, pour les deux applications.** Ce fichier est dans `rutc-new/` (Manager) ; la Station est le dossier `rutc-new/rutc-station/` (imbriqué dans le projet, version compilée indépendante).

## 0. Vue d'ensemble
| | **RUTC Manager** (partie A) | **RUTC Station** (partie B) |
|---|---|---|
| Rôle | Gère la compétition (pools, planning, matchs, rapports, présentation) et **héberge le serveur de saisie** | Poste du participant : Monkeytype embarqué + barre de contrôle ; envoie le WPM au Manager |
| Dossier | `rutc-new/` | `rutc-new/rutc-station/` |
| Techno | Tauri v2 + React + SQLite + crate `rutc-remote` | Tauri v2 (webviews multiples) + page React / HeroUI / Tailwind v4 / Vite (même thème que le Manager) |
| Installé sur | l'ordinateur central (un seul) | chaque poste de participant |
| Parle à | téléphones (page web) et postes (HTTP) | le Manager uniquement (HTTP, + monkeytype.com pour le test) |

Schéma :
```
 Téléphone (navigateur) ──ws/http + jeton mobile──┐
                                                    ├─► serveur rutc-remote (port 8787) ─► événement Tauri ─► lib/remote.ts ─► SQLite
 RUTC Station ──http + STATION_TOKEN (commandes station…)┘      ▲ instantané (GET /api/state) régénéré à chaque changement
        └─ webview Monkeytype (probe.js lit le WPM)
```
Règles d'or : (1) la source de vérité est TOUJOURS le Manager (scores, places, minuteur) ; la Station ne fait que demander et vérifier ; (2) un changement du protocole doit être fait des DEUX côtés (partie C) ; (3) le facteur et les totaux ne sortent jamais du Manager.

# PARTIE A — RUTC Manager (application bureau, `rutc-new/`)

## 1. Stack
Tauri v2 (Rust + SQLite) · React 18 · HeroUI v2 · Tailwind v4 · TypeScript (`strict: false`) · alias `@` = `src/`.
Vérifier : `npm install && npx tsc --noEmit` ; serveur de saisie mobile : `cd src-tauri/remote-server && cargo test`.
Connexion : admin / admin. Interface en français. Commentaires de code en français.

## 2. Modèle de données (`src/types.ts`)
- `CompetitionData` = `competition` (réglages) + `participants` + `matches` + `pools` + `winners` + `completedStages` + `isStarted` + `trophyImage` + `matchLimits`.
- Règle de catégorie par section : `CategoryRule` = `isActive`, `minScore`, `maxScore`, `part1DurationSeconds`, `part2DurationSeconds`, **`part1SessionSeconds`** (durée imposée de chaque séance Monkeytype en partie 1 ; 0 ou absent = pas de contrôle ; 30 par défaut pour les nouvelles catégories). Les catégories sont un JSON libre côté Rust (`categories: Value`) : un champ ajouté dans une règle est conservé sans toucher à `database.rs`.
- **Matchs amicaux** : tableau séparé `data.friendlyMatches` (type `Match` avec `friendly: true`, `nameA` / `nameB` = noms complets libres, `stage = 'friendly'`, `participantAId/BId` vides) + réglages `data.friendlyOptions` (`enabled` = autorisation pour les postes Station, `part1DurationSeconds`, `part2DurationSeconds`, `part1SessionSeconds`). Le moteur (pools, étapes, classements, bonus, rapports, planning) ne les voit JAMAIS ; aucun bonus, aucune étape suivante. Tout ce qui les distingue est dans `lib/engine/friendly.ts` (`allMatches`, `findAnyMatch`, `sideName`, `addFriendlyMatch`, `matchOutcome`, `cleanFullName`, `friendlyOptionsOf`).
- Groupe = `section|catégorie|label` (clé), membres triés par level décroissant (`buildGroups`).
- Clés d'étapes (`match.stage`, `data.winners[étape]`) :
  - montée : `sec|cat|label|m` ; qualifié du label : `sec|cat|label|L`
  - tournoi : `sec|cat|label|pN` (pool N, N=0 → lettre Z, 1 → Y…), `sec|cat|label|w` (pool des gagnants)
  - finale de section : `sec|cat|f` ; ultime finale (entre sections) : `cat|u`
- Finale / ultime finale : toujours générées par `advance.ts` (un seul participant = gagnant d'office).

## 3. Persistance (IMPORTANT)
- SQLite géré par Rust : `src-tauri/src/database.rs` (structs typées, **un champ inconnu du struct est perdu à l'enregistrement**).
- Tables `competitions`, `participants`, `matches`. Les données d'état sans colonne dédiée vont dans le JSON de la colonne `competitions.state` : `pools`, `winners`, `completedStages`, `isStarted`, `trophyImage`, `matchLimits`, `friendlyMatches`, `friendlyOptions`, `competitionOptions`. (`friendlyMatches` / `friendlyOptions` sont des `Value` JSON libres côté Rust : un champ ajouté à un match amical est conservé sans toucher à `database.rs`.)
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
- **Compétitions** : `CompetitionsPage` (réglages, trophée, périodes d'inactivité **avec import/export**, sections, catégories avec scores min/max, durées des parties 1 et 2 et durée d'une séance de la partie 1, sons, images).
- **Planning** : `PlanningPage` → `PlanningToolbar`, `MatchLimits` (plafonds de matchs par intervalle / jour / jours choisis, avec import/export), `DisplayOptions`, `PlanningFilters`, `PlanningTable`. `PrintHeader` est placé avant le titre imprimé ; tableau avec bordures et en-tête coloré.
- **Matchs** : `MatchesPage` (calendrier, sélection d’une plage de dates pour imprimer les affiches ou résultats ; affiche matchs officiels ET amicaux du jour) ; `FriendlyPanel` (interrupteur « Autoriser les matchs amicaux sur les postes Station », durées des parties des matchs amicaux, bouton « Programmer un match amical » : deux noms complets + date + heure ; la programmation reste possible même option désactivée, seul l'onglet de la Station disparaît) ; `MatchCard` (heure de match modifiable ; pastille « Match amical » + bouton « Supprimer » pour un match amical non terminé ; durées prises dans `friendlyOptions` ; `SeatStatus` = postes participants installés ; `TimerControls` = minuteur avec compte à rebours de préparation de 5 s, voir `lib/matchTimer.ts`) ; `MatchBanner` (présentation visuelle des affiches et résultats) ; `DayResultsSheet` (impression groupée par journée) ; `PresentationPage` (diffusion avec chronomètre numérique au-dessus du VS).
- **Rapports** : `BonusConfig` (seul endroit) + `ReportsTable`.

## 6b. Impression, zoom, menu contextuel
- Pools / Organisation : bloc `print:block` = une page par section+catégorie (`PrintHeader`, ligne « Label A | catégorie | Label B », labels en colonnes). L'écran reste inchangé.
- Roadmap : 2 canvas par catégorie (`RoadmapCanvas`) : écran (spacieux, zoom boutons / Ctrl+molette, `data-zoomable`) et impression (`mode: 'print'`, compact, disposition **verticale**, paysage Letter 8,5×11 ou Legal 8,5×14 via `@page` choisi dans `PoolsVisualization`). Le trophée peut aussi s'ajouter dans l'onglet Visualisation.
- `lib/lockdown.ts` (appelé par `main.tsx`) : zoom de l'interface bloqué (molette, clavier, pincement ; sauf `[data-zoomable]`) ; menu contextuel bloqué en production (sauf `[data-allow-contextmenu]`) ; meta viewport `user-scalable=no`.
- Zoom du roadmap : pourcentage saisissable, mémorisé dans localStorage `rutc2.roadmapZoom.<catégorie>`.
- Impression Organisation : une ligne = un groupe par label (`break-inside-avoid`) pour ne jamais couper un groupe ; fond blanc, sans ombres (`index.css`, `@media print`).
- Impression Planning : le tableau utilise `planning-print-table` ; en impression, le `thead` est forcé en `table-header-group` pour répéter les colonnes sur chaque page, les conteneurs débordants sont désactivés et les lignes restent indivisibles.
- Impression Matchs : `DayResultsSheet` crée deux feuilles dédiées (affiches des matchs à jouer et résultats des matchs terminés) ; une plage de dates est sélectionnable. Pour les affiches, l'image d'en-tête ne paraît qu'une fois et tous les blocs de matchs sont empilés dans une seule feuille continue, avec un intertitre par journée si plusieurs dates sont sélectionnées (pas de saut de page forcé entre journées). Les résultats conservent une page par journée. `body.print-posters` / `body.print-results` choisit la feuille imprimée. Les options communes `matchDisplaySettingsStore` (localStorage `rutc2.matchDisplaySettings`) permettent d'afficher/masquer le nom de la compétition et la date sur l'écran de présentation et les feuilles imprimées ; valeurs par défaut : affichés.
- `PoolActions` : « Annuler le lancement » (aucun match joué) et « Annuler la compétition » (cas extrême, mot de passe, `resetCompetition`).

## 6c. Saisie mobile des scores (téléphone / tablette Android)
Objectif : entrer les scores pendant un match depuis un téléphone, en temps réel, sans compte. **Le téléphone n'installe rien** : il ouvre une page web servie par l'application bureau (Chrome Android).
- **Page mobile = même code que le bureau** : `mobile.html` + `src/mobile/` (React + HeroUI + lucide, même thème `hero.ts` / `index.css`, mêmes composants `Tabs`/`Card`/`Chip`/`Button`, même `ConfirmHost` pour les confirmations). Vite construit 2 pages (`vite.config.ts` : `index.html` bureau, `mobile.html` mobile). Pas d'emoji : uniquement des icônes lucide. Barre du haut marine avec l'anneau or/sable du menu bureau.
  - `useRemote.ts` : connexion (WebSocket + secours HTTP, reconnexion), identité de l'appareil (`rutc.clientId` en localStorage + nom « Téléphone ab12 »), file d'envoi fiable (une saisie non reçue est renvoyée ; même clé = la plus récente remplace).
  - `MatchList.tsx` (liste), `MatchEntry.tsx` (onglets Partie 1 / Partie 2 sans icône, minuteur, bouton flottant, verrou, validation), `ScoreField.tsx` (saisie : envoi après 350 ms, jamais écrasée pendant la frappe), `sound.ts` (WebAudio), `MobileHeader.tsx`.
- **Serveur** : crate Rust indépendante `src-tauri/remote-server/` (`rutc-remote`, axum + tokio, aucune dépendance Tauri, `cargo test`). Relais seulement : ne touche JAMAIS à SQLite. Routes : `GET /` (= `mobile.html`), `GET /<fichier>` (scripts, styles, polices), `GET /ws?t=` (WebSocket), `GET /api/state?t=`, `POST /api/command?t=`. Les fichiers viennent d'un `AssetProvider` fourni par l'application (`src-tauri/src/remote.rs::asset_provider`) : version installée = ressources embarquées (`frontendDist`) ; développement = dossier `dist/` (`scripts/dev.mjs`, lancé par `npm run tauri dev`, fait `vite build --watch` + `vite`). Si la page est introuvable, le serveur affiche un message (`npm run build`).
  - Deux accès distincts : (1) un lien permanent avec jeton stable, conservé dans `remote.json` et jamais renouvelé ; son autorisation peut être activée/révoquée indépendamment, sans affecter les liens temporaires ; (2) un lien temporaire à jeton aléatoire, renouvelable, dont la régénération invalide les anciens liens temporaires. Le serveur reste actif tant que l’accès mobile est démarré. Les jetons sont comparés en temps constant. Écoute sur `0.0.0.0`, port 8787 (ou le premier libre jusqu’à +20).
- **Glue Tauri** : `src-tauri/src/remote.rs` (config `remote.json` : `enabled` pour le serveur, `permanentEnabled`, `permanentToken` immuable, `token` temporaire renouvelable, `port`, `publicUrl`). Commandes : `remote_info`, `remote_start` (démarrage indépendant du serveur), `remote_set_enabled` (autorisation du lien permanent uniquement), `remote_regenerate_token` (lien temporaire uniquement), `remote_set_public_url`, `remote_publish`. Commande reçue → évènement Tauri `remote:command` → fenêtre principale. QR code SVG dessiné par Rust.
- **Flux** : téléphone → `POST /api/command` → `remote:command` → `lib/remote.ts::applyCommand` (MÊME code que l'écran Matchs : `calculateMatchScores`, `validateMatch`) → `updateActiveCompetition` (SQLite) → `competitionStore` / `liveMatchStore` / verrous `.subscribe` → `remote_publish` (instantané regroupé 120 ms) → WebSocket → tous les téléphones. Bureau et téléphones restent synchronisés dans les deux sens.
- **Protocole** : `lib/remoteProtocol.ts` (types partagés bureau/mobile : `RemoteSnapshot`, `RemoteCommand`, `LOCK_TTL_MS`). Commandes mobiles : `lock`, `unlock`, `setScore` (`side`, `field` p1|p2, `index` 0‑2, `value` ≥ 0 ou null), `timer` (`start`+`part`, `pause`, `resume`, `stopSound`, `show` = Diffuser, `hide` = Retirer de l'écran, `reset`+`part` = Réinitialiser, refusé si le match n'est pas à l'écran), `validate`. Chaque commande porte `clientId` / `clientName` / `competitionId` / `matchId`. Les commandes `station…` (postes participants) existent aussi dans ce protocole : voir la partie C ; un téléphone ne peut jamais en envoyer.
- **Verrou de saisie (un seul appareil par match)** : `lib/remoteLocks.ts` (en mémoire, autorité = bureau). Le téléphone demande le verrou en ouvrant un match (`lock`), le renouvelle toutes les 10 s, le libère en quittant (`unlock`, aussi via `sendBeacon` à la fermeture de la page). Sans signe de vie, il expire après 30 s (`sweepLocks` toutes les 5 s). Toute commande `setScore` / `timer` / `validate` d'un autre appareil que le détenteur est refusée. Si le verrou est libre, un autre appareil ne le reprend pas de force : bouton « Saisir ce match ». Le bureau est aussi un « appareil » : `MatchCard` passe en lecture seule (scores, minuteur, validation) avec le bandeau « Saisie en cours sur … » et le bouton « Reprendre la main » (`forceReleaseLock`). Le verrou est libéré à la validation.
- **Facteur : bureau uniquement.** Il n'est jamais envoyé au téléphone, et `applyCommand` refuse tout champ autre que `p1` / `p2`. Les totaux calculés ne sont pas envoyés non plus (ils permettraient de deviner le facteur) : le téléphone n'affiche aucun résultat chiffré. Sur le bureau, le facteur reste modifiable même si un téléphone détient le verrou (`ScoreRow.factorDisabled`).
- **Instantané** (`buildRemoteSnapshot`) : compétition active ; matchs planifiés ≤ aujourd'hui non terminés + terminés aujourd'hui (200 max) ; noms (`sideName` : libres pour un match amical), scores p1/p2, forfait, durées des parties, `friendly`, `result` (`A` / `B` / `draw` d'un match terminé, jamais de totaux), minuteur `{part, running, left, prep}` (lu dans `liveMatchStore` ; `prep` = secondes avant le départ pendant la préparation), verrou, et pour les postes : `seats`, `started`, `sessionSeconds` (partie C). Pas de planning, participants ni rapports sur mobile. L'instantané porte aussi `friendly` (salle d'attente des matchs amicaux, voir C4).
- **Minuteur** : le MÊME que sur l'écran Matchs / présentation (`liveMatchStore`). Quand des postes participants sont installés sur le match, « Démarrer » d'une partie à temps complet (bureau OU téléphone) lance d'abord 5 s de préparation (`startMatchTimer`, champ `prepUntil`) : minuteur à l'arrêt, puis démarrage automatique (`activatePreparedTimers`). Le téléphone prolonge le décompte lui-même (`left` mesuré à la réception). Boutons flottants (colonne en bas à droite) : « Afficher à l'écran / Retirer de l'écran » (présent = un minuteur existe dans `liveMatchStore`), « Réinitialiser » (partie de l'onglet actif, grisé si le match n'est pas à l'écran) et le bouton principal Lancer → Pause → Reprendre ; temps écoulé → Stop (coupe le son, `stopAllSounds` sur le bureau) → Relancer. Les sons du bureau restent gérés par `TimerSounds` (« Jouer sur ») ; le téléphone a ses propres sons (bips des 10 dernières secondes + sonnerie 5 s, seulement sur l'appareil qui détient le verrou), coupables avec l'icône haut-parleur.
- **Validation** : bouton « Valider » dans la barre du haut ; si un participant (non forfait) n'a aucun score en partie 1 ou pas de score en partie 2, une alerte liste les manques et demande confirmation.
- **Accès mobile : deux familles de liens indépendantes.** Le lien permanent conserve exactement la même URL et le même jeton à travers les activations, désactivations et redémarrages ; le commutateur ne fait qu’autoriser ou révoquer ce jeton. La révocation coupe immédiatement les sessions WebSocket authentifiées par ce lien, sans déconnecter les appareils utilisant un lien temporaire. Les liens temporaires utilisent un jeton aléatoire distinct ; « Nouveau code d’accès » le renouvelle et invalide seulement les anciens liens temporaires. Les deux types de liens sont disponibles en LAN (une URL par carte réseau) et, si configuré, via l’adresse publique. La stabilité complète de l’URL dépend aussi de la stabilité de l’adresse IP/du port ou de l’adresse publique.
- **Postes participants** : le même serveur accepte aussi le code fixe `STATION_TOKEN` (rôle « station », limité aux commandes `station…`). Les liens du modal « Saisie mobile » ne le contiennent jamais. Voir parties B et C.
- **Rejouer un match** : `replayMatch` / `replayBlockedReason` (`lib/engine/validate.ts`), bouton « Rejouer le match » de `MatchCard`. Autorisé seulement si `scheduledDay >= aujourd'hui`. Rouvre le match (scores conservés, bonus retirés) et supprime les étapes suivantes non jouées (`downstreamOf`) ; refusé si une étape suivante a déjà des scores.
- **Ajouter une commande mobile** : (1) type dans `RemoteCommand` (`lib/remoteProtocol.ts`), (2) `applyCommand` dans `lib/remote.ts` (passer par `claimLock`), (3) champ éventuel dans `RemoteSnapshot` + `buildRemoteSnapshot`, (4) interface dans `src/mobile/`. Ne jamais y mettre le facteur.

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

# PARTIE B — RUTC Station (poste participant, `rutc-station/`)

## B1. Rôle et expérience du participant
1. Écran d'accueil : en-tête marine (anneau or/sable) + deux **onglets à largeur variable** (selon le texte) : **Participant** et **Serveur**. Premier lancement (rien de configuré) : l'onglet Serveur s'ouvre ; on y saisit **l'IP de l'ordinateur central** (+ port, 8787 par défaut). Aucun code à saisir (code d'accès « station » fixe, voir C2).
2. Onglet Participant : les participants des matchs jouables du jour sont **regroupés par match, 2 par 2** (une carte = un match : titre, heure, les deux adversaires). Un nom déjà choisi par un autre poste est désactivé et barré (« Déjà choisi »). Recherche par nom.
3. Attente (plein écran) : adversaire prêt ? (pastille verte ou `CircularProgress` indéterminé), puis attente du lancement par le Manager. « Changer de nom » possible tant que la partie n'est pas lancée.
4. Compte à rebours de 5 s (plein écran) : `CircularProgress` HeroUI qui se vide avec le chiffre au centre, déclenché par le « Démarrer » du Manager (ou d'un téléphone).
5. Épreuve : Monkeytype en haut, **barre de 96 px en bas** = nom + compteur de séance (gauche) | **minuteur géant** (centre) | bouton **Valider** (droite). Plus de changement de nom.
6. Valider : lit le WPM affiché par Monkeytype, l'enregistre dans le Manager (première case libre de la partie 1, 3 séances ; case unique en partie 2). Message : « 47.2 WPM enregistré » ou l'erreur précise (ex. durée de séance incorrecte).
7. **Le Manager commande l'écran** : « Retirer de l'écran », « Réinitialiser » ou **Pause pendant le compte à rebours** (bureau ou téléphone) → la Station revient à l'attente (compteur arrêté, « Changer de nom » disponible). **Pause / Reprise** pendant la partie → le minuteur du poste s'arrête / repart.
8. Match validé par le Manager → **écran de résultat plein écran** (`ResultScreen`) : le gagnant voit « Félicitations » (icône trophée) ; le perdant « Match terminé » ; égalité « Match nul » ; bouton « Retour à l'accueil » dans tous les cas (sans emoji).
8b. **Onglet « Match amical »** (visible seulement si l'option est activée sur le Manager) : le joueur saisit d'abord son **nom complet** (au moins 2 mots, mémorisé localement), puis voit la liste des autres joueurs en attente. Il peut **proposer** un match à l'un d'eux ; l'invité voit la demande en haut de l'onglet et peut **Accepter** ou **Refuser** (le refus s'affiche 10 s chez l'invitant). Attentes = `CircularProgress`. Acceptation : le Manager crée le match amical (aujourd'hui, maintenant), installe d'office les deux postes (A = invitant, B = invité) et chaque poste rejoint l'écran d'attente habituel. Quitter l'onglet quitte la salle d'attente. Les matchs amicaux programmés par le Manager apparaissent dans l'onglet Participant avec la pastille « Match amical ».
9. Aucun emoji ni symbole texte (✓, ⏳…) dans l'interface : icônes lucide et composants HeroUI seulement.

## B2. Fichiers
```
rutc-station/
  package.json  vite.config.ts  tsconfig.json  index.html   Vite + React 18 + HeroUI v2 + Tailwind v4 (comme le Manager), port de dev 1421
  src/
    main.tsx  index.css  hero.ts       point d'entrée, thème (copie de `rutc-new/src/hero.ts` : à garder identique)
    api.ts                             appels `invoke` vers Rust + types (`Status`, `MatchTimer`, `Participant`)
    timer.ts                           calcul du minuteur (`computeTimer`), `useNow`, `useMonotonicSeconds`, `mmss`, `PREP_SECONDS`
    App.tsx                            machine à états : onglets, sélection, attente / préparation / épreuve
    components/ Brand, ServerForm, ParticipantPicker, WaitScreen, RunBar, ResultScreen, FriendlyTab
  src-tauri/
    Cargo.toml                     tauri 2 + feature `unstable` (multi-webview), ureq, serde, getrandom
    build.rs                       AppManifest : liste TOUTES les commandes (sinon pas de permission possible)
    tauri.conf.json                `windows: []` (fenêtre créée en Rust), `devUrl` 1421, `frontendDist` = `../dist`
    capabilities/bar.json          permissions de la page locale `bar` (core:default + allow-<commande>)
    capabilities/monkeytype.json   page distante `mt` : UNIQUEMENT `allow-report-result`, URLs monkeytype.com
    src/main.rs                    toute la logique Rust
    src/probe.js                   script injecté dans Monkeytype (lecture du résultat)
```
Configuration persistée : `station.json` dans le dossier de config de l'application (`ip`, `port`, `clientId` aléatoire de 16 hex = identité du poste).

## B3. Fenêtre et disposition
- `WindowBuilder` + `Window::add_child` (API **unstable**, bureau seulement) : webview `bar` (page locale `index.html`) et webview `mt` (`https://monkeytype.com`, `on_navigation` limité à monkeytype.com/*.monkeytype.com).
- `layout(app, fullscreen)` : `fullscreen=true` → `bar` plein écran, `mt` réduit à 1×1 px dans le coin ; `false` → `mt` en haut, `bar` (96 px) en bas. Rappelée à chaque redimensionnement. Constante `BAR_HEIGHT`.
- La page `bar` choisit l'affichage via la commande `set_view("full" | "play")`.

## B4. Commandes Rust (`main.rs`)
| Commande | Appelée par | Rôle |
|---|---|---|
| `config`, `set_server(ip, port?)` | bar | lit / enregistre l'adresse (nettoie `http://`, `/…`, `:port`) |
| `participants` | bar | liste des côtés A/B des matchs `playable` non terminés, avec `taken` |
| `seat(matchId, competitionId, side, name)` | bar | envoie `stationSeat`, vérifie (jusqu'à 2 s) que la place est à nous, sinon erreur « nom déjà pris » |
| `leave` | bar | `stationUnseat` + retour liste |
| `set_view(mode)` | bar | `layout` |
| `status` | bar (toutes les 400 ms) | état : adversaire prêt, `started`, `canChange`, `done`, `timer` (avec `endAt` / `prepAt`), **`clockOffset`** (ms, heure du Manager − heure du poste, lissé), `p1Filled/p1Total/p2Filled`, `sessionSeconds`, `seated`, **`result`** (`win` / `lose` / `draw` / null, vu depuis ce poste), `friendly` |
| `check` | bar (Valider) | `eval` dans `mt` : `window.__rutcCheck()` |
| `friendly_state` | bar (accueil, toutes les 1,5 s) | option activée, `joined`, autres joueurs en attente, invitations reçues (`incoming`) / envoyées (`outgoing`), `matched` = match amical déjà créé où notre place est réservée |
| `friendly_join(competitionId, fullName)` | bar | entre dans la salle d'attente (≥ 2 mots) et vérifie l'inscription (nom déjà pris = erreur) ; renouvelée par le signe de vie toutes les 10 s |
| `friendly_leave`, `friendly_invite(targetId)`, `friendly_respond(inviteId, accept)` | bar | quitter / proposer / accepter ou refuser |
| `report_result(wpm, mode, seconds, error)` | **page Monkeytype** (seule commande autorisée à la page distante) | contrôles + `stationScore` + vérification dans l'instantané ; réponse à la barre par l'évènement `check:result` |
- Un **signe de vie** (thread, 10 s) renouvelle `stationSeat` ; sans lui la place expire après 30 s côté Manager.
- Réseau : `ureq` (bloquant) dans `spawn_blocking`. Jamais d'appel réseau dans une commande synchrone (elle tournerait sur le fil principal).

## B5. Page `bar` : machine à états (`src/App.tsx`, `src/timer.ts`)
Phases : `select → wait ⇄ prep → play → result`, **entièrement déduites de la dernière réponse de `status`** : `done` → écran de résultat (testé AVANT `seated`, car le Manager libère les places à la validation ; l'interrogation s'arrête, « Retour à l'accueil » appelle `leave`) ; `!seated` → retour liste (« place perdue ») ; sinon `!started` → `wait` ; `started` avec départ dans le futur → `prep` ; sinon `play`. La disposition de la fenêtre suit la phase (`set_view('play')` seulement en `play`).

**Minuteur sans dérive** (correction de la v2 initiale, où le temps « restant » de l'instantané, figé à sa publication, était prolongé depuis l'instant de lecture : le compteur oscillait 01:07 → 01:06 → 01:07…) :
- le Manager publie des heures **absolues** (`timer.endAt`, `timer.prepAt`, horloge du Manager) ; la Station mesure le décalage d'horloge (en-tête `x-server-time` de `GET /api/state`, méthode NTP : milieu de l'échange, lissage 80/20, échanges > 800 ms ignorés) et calcule `reste = (endAt − (maintenant + clockOffset)) / 1000` à chaque image (100 ms) ;
- fin du compte à rebours : le minuteur est considéré parti à `prepAt` (le Manager confirme ensuite) ;
- `useMonotonicSeconds` : les secondes affichées ne remontent jamais pendant un même décompte ;
- ancien Manager (sans `endAt` / en-tête) : repli sur l'ancien calcul relatif (`left` / `prep` − âge de la lecture).
Le minuteur passe en rouge à ≤ 10 s, en grisé « en pause » s'il est arrêté.

## B6. Lecture du WPM (`probe.js`) — SEUL fichier à corriger si Monkeytype change son HTML
- Injecté par `initialization_script` ; actif seulement sur `*.monkeytype.com`.
- Résultat visible = `#result` (avec `getClientRects().length > 0`). Blocs `[data-ui-element="resultStat"]` repérés par leur intitulé (premier enfant) : **`wpm`** → valeur dans `[data-ui-element="resultStatValue"]` attribut `aria-label` (« 47.20 wpm », plus précis que « 47 ») ; **`test type`** → « time 15 english » → mode `time`, durée 15.
- Empreinte du résultat (toutes les `resultStatValue`) : un même résultat ne peut pas être envoyé deux fois (réinitialisée quand l'écran de résultat disparaît, ou si le Manager refuse l'enregistrement : `__rutcForget`).
- Si l'unité affichée n'est pas « wpm » → erreur explicite.
- Testé hors application sur un DOM d'exemple (jsdom). Non testé sur Monkeytype en conditions réelles : à valider à chaque mise à jour du site.

## B7. Règles appliquées à Valider (`submit`) — doublées côté Manager (C3)
Place encore à nous ; partie lancée (`started`) ; pas pendant la préparation ; case choisie selon la partie du minuteur (partie 1 → première case libre parmi 3 ; partie 2 → case unique, non remplie) ; **partie 1 : mode `time` et durée == `sessionSeconds`** (si > 0) sinon erreur « la séance doit durer N secondes (votre test : M s) » ; WPM entre 0 et 500 ; valeur arrondie à 0,01 ; puis vérification dans l'instantané (6 × 400 ms).

## B8. Sécurité Tauri
- `build.rs` déclare toutes les commandes (`AppManifest`) → permissions `allow-<commande>` ; `bar.json` (page locale) en reçoit 13 (dont les 5 `friendly_*`, aussi listées dans `build.rs`), `monkeytype.json` (page distante) UNIQUEMENT `allow-report-result`. Ajouter une commande = l'ajouter à `build.rs`, `generate_handler!` et (si besoin) à `bar.json`. La page `bar` n'utilise plus `withGlobalTauri` : elle importe `@tauri-apps/api`.
- Le code d'accès `STATION_TOKEN` est compilé dans le binaire : il ne protège que des téléphones et curieux du réseau, pas d'un participant qui décompile le poste. Le Manager applique de toute façon ses propres contrôles (C3).

## B9. Lancer, tester, installer
- Développement : `cd rutc-station && npm install && npm run tauri dev` (lance Vite sur le port 1421 ; Rust + WebView2/WebKitGTK requis ; le Manager doit tourner et avoir ouvert « Saisie mobile » au moins une fois pour que le serveur démarre).
- Vérification du front seul : `npm run build` (`tsc --noEmit` + Vite). Installateur : `npm run tauri build` → `src-tauri/target/release/bundle/`.
- Icônes : `npx tauri icon app-icon.png` (déjà générées).
- **État de vérification** : Rust non compilé dans l'environnement de rédaction (pas de cargo) ; `probe.js` et le TypeScript du Manager vérifiés ; le front de la Station compile (`tsc`, `vite build`) et a été testé dans Chromium avec un faux Manager (horloge décalée de 3 s, instantané périmé) : compte à rebours 5→1 régulier, minuteur strictement décroissant, pause qui fige, retrait de l'écran qui ramène à l'attente. Points à valider en premier : la page Monkeytype peut appeler `report_result` (capacité distante) ; la lecture du WPM ; le contrôle de durée.
- Test manuel de bout en bout : 2 postes, 1 match du jour → noms barrés pour l'autre ; adversaire prêt ; Démarrer sur le Manager → 5…1 (sans saut ni blocage) → minuteur régulier ; Pause / Reprise sur le Manager ET sur un téléphone → le poste se fige / repart ; « Retirer de l'écran » (pendant le 5…1 et pendant la partie) → retour à l'attente avec « Changer de nom » ; Valider avec un test de la mauvaise durée → erreur ; bonne durée → score dans la carte du match ; « Changer » absent ; Valider le match → retour liste ; « Réinitialiser » avant départ → « Changer » revient ; un téléphone garde le verrou sans bloquer le poste.

## B10. Dépannage
| Symptôme | Cause probable |
|---|---|
| « Could not connect to monkeytype.com: Connection refused » dans la fenêtre | DNS filtrant (NextDNS, Pi-hole, contrôle parental) qui répond `0.0.0.0` : `nslookup monkeytype.com`. Ajouter `monkeytype.com` à l'**Allowlist** du DNS (les navigateurs passent souvent par leur DNS chiffré, pas l'application). |
| « Réponse inattendue de http://IP:port (HTTP …) : … » ou « Réponse vide… » | ce qui répond n'est pas le Manager (`read_json`) : mauvais port (voir l'adresse dans « Saisie mobile », le port peut passer à 8788…), autre programme sur ce port, ou filtre / portail du réseau scolaire qui renvoie une page. L'extrait affiché dit ce qui a été reçu. |
| « Ordinateur central injoignable » | mauvaise IP/port, pare-feu du Manager, serveur non démarré (ouvrir « Saisie mobile » une fois) |
| « Accès refusé par l'ordinateur central » | `STATION_TOKEN` différent entre Manager et Station, ou Manager trop ancien |
| Liste vide | aucun match `playable` du jour, ou instantané pas encore publié |
| Valider ne ramène rien | capacité `monkeytype.json` / `report_result` refusé ; sélecteurs de `probe.js` périmés |
| « Non enregistré : le temps est écoulé… » | minuteur arrêté depuis plus de 15 s, ou durée de séance refusée par le Manager |

# PARTIE C — Contrat Manager ↔ Station (à garder synchronisé des deux côtés)

## C1. Routes du serveur (`rutc-remote`) et rôles
| Route | Mobile (jeton temporaire/permanent) | Station (`STATION_TOKEN`) |
|---|---|---|
| `GET /api/state?t=` | oui | oui |
| `POST /api/command?t=` | commandes mobiles | commandes `station…` |
| `GET /ws?t=` | oui | non utilisé |
Cloisonnement dans `command` (`remote-server/src/lib.rs`, `Shared::role`) : rôle station ⇔ `type` commençant par `station` ; sinon 403. Un téléphone ne peut donc jamais envoyer de commande station, et un poste jamais de commande mobile (ni verrou, ni minuteur, ni validation).

## C2. Codes d'accès
- Temporaire (aléatoire, renouvelable) et permanent (immuable, révocable) : saisie mobile, affichés dans le modal du Manager.
- **Station** : constante `STATION_TOKEN` (32 hex) dans `remote-server/src/lib.rs` ET `rutc-station/src-tauri/src/main.rs`. Toujours accepté, jamais affiché. **Pour le changer : modifier les deux fichiers, recompiler et réinstaller les deux applications.**

## C3. Commandes station (`lib/remoteProtocol.ts` → `lib/remote.ts::applyStationCommand`)
Appelée AVANT toute logique de verrou : **un poste ne prend jamais le verrou de saisie** (le verrou reste partagé téléphones ↔ Manager). Champs communs : `clientId`, `clientName`, `competitionId`, `matchId`, `side` (`A`|`B`).
- `stationSeat` : réserve le côté (premier arrivé) ; le nom enregistré est celui du match (jamais celui envoyé) ; renouvelé toutes les 10 s ; un poste n'occupe qu'une place. Refusé si match non jouable ou côté forfait.
- `stationUnseat` : libère la place, **refusé si la partie est lancée**.
- `stationScore` (`field` p1|p2, `index` 0‑2 pour p1, `value` 0‑1000, `testMode`, `testSeconds`) : exige la place du poste ; minuteur présent et acceptant des scores (en marche, ou arrêté depuis < 15 s, ou en pause avec temps restant ; jamais pendant la préparation) ; `p1` seulement si le minuteur est en partie 1, `p2` en partie 2 ; en partie 1 : `testMode == 'time'` et `testSeconds == sessionSeconds` quand > 0 ; **n'écrase jamais une case non vide**.
**Commandes hors match (salle d'attente des matchs amicaux, sans `matchId`, traitées par `applyFriendlyCommand`)** : `stationFriendlyJoin` (`fullName` ≥ 2 mots ; nom unique parmi les joueurs en attente ; renouvelée toutes les 10 s), `stationFriendlyLeave`, `stationFriendlyInvite` (`targetId`, une invitation en cours par invitant, 60 s), `stationFriendlyRespond` (`inviteId`, `accept`, seul l'invité peut répondre). Toutes refusées (et la salle vidée) si `friendlyOptions.enabled` est faux. Acceptation : `addFriendlyMatch` (aujourd'hui, heure actuelle) puis `claimSeat` des deux postes.
Les refus sont silencieux (l'instantané à jour est republié) : la Station vérifie le résultat dans l'instantané.

## C4. Ajouts à l'instantané (`RemoteMatch`, tous optionnels pour les anciens clients)
- `seats: { A: {clientId,name}|null, B: … }` — places des postes.
- `started: boolean` — partie lancée : minuteur en marche, en préparation (`prepUntil`), entamé (`remainingSeconds` < durée partie 1), ou en partie 2. « Réinitialiser » (partie 1, temps complet, à l'arrêt) ou « Retirer de l'écran » repasse à `false`. « Diffuser » seul ne lance rien.
- `sessionSeconds: number` — `CategoryRule.part1SessionSeconds` de la catégorie du match (0 = libre).
- `friendly?: boolean` et `result?: 'A'|'B'|'draw'|null` sur `RemoteMatch` ; `friendly?: { enabled, lobby: [{clientId, name}], invites: [{id, fromId, fromName, toId, toName, status: 'pending'|'refused'}] }` sur `RemoteSnapshot` (vide si l'option est désactivée). `result` n'expose que le vainqueur, jamais de totaux ni de facteur.
- `timer.prep: number|null` — secondes avant le départ pendant la préparation (**valeur figée à la construction de l'instantané**).
- `timer.endAt: number|null` — heure de fin (ms, horloge du Manager) quand le minuteur tourne ; `timer.prepAt: number|null` — heure de départ pendant la préparation. **Ce sont elles que lit la Station** (`left` et `prep` sont périmés dès que l'instantané est relu plus tard : le Manager ne republie que sur changement, + toutes les 30 s).
- En-tête HTTP `x-server-time` de `GET /api/state?t=` (`remote-server/src/lib.rs::state`) : heure du Manager (ms depuis 1970) à la réponse ; sert à la Station pour mesurer `clockOffset`. Le téléphone ne s'en sert pas (il reçoit l'instantané par WebSocket, juste après publication).

## C5. Mécanismes côté Manager
- **Places** : `lib/remoteSeats.ts` (en mémoire, TTL = `LOCK_TTL_MS` 30 s ; `claimSeat/releaseSeat/releaseMatchSeats/sweepSeats/useRemoteSeats`). Libérées à la validation du match (`publishNow`) et à l'expiration (`sweepSeats` toutes les 5 s). Perdues au redémarrage du Manager (les postes les reprennent au signe de vie suivant tant que le nom est libre).
- **Salle d'attente amicale** : `lib/remoteFriendly.ts` (en mémoire : joueurs TTL 30 s, invitations 60 s, refus visible 10 s ; `joinLobby/leaveLobby/invite/respond/sweepFriendly/friendlySnapshot`), balayée toutes les 5 s par le pont distant. Perdue au redémarrage du Manager (les postes se réinscrivent à leur prochain signe de vie).
- **Compte à rebours** : `lib/matchTimer.ts` (`PREP_SECONDS = 5`). `startMatchTimer(matchId, fullSeconds)` ne pose `prepUntil` que si des places existent ET que la partie repart du temps complet ; sinon démarrage immédiat comme avant. Pause / Réinitialiser / Partie 2 annulent la préparation. `activatePreparedTimers` (250 ms, pont distant) démarre le minuteur à l'échéance.
- **Sons du Manager** (`TimerSounds`, `lib/sound.ts`) : vérification toutes les 100 ms + à chaque retour de focus / visibilité ; une seconde jouée n'est pas rejouée (clé = minuteur + heure de fin) ; sonnerie de fin rattrapée jusqu'à 15 s de retard (fenêtre ralentie par le système) ; `installAudioUnlock` débloque l'audio de CHAQUE fenêtre au premier geste (clic, touche, toucher) et relance une sonnerie refusée par le navigateur si elle dure encore. Cas typique : fenêtre de présentation jamais cliquée, ou minuteur lancé depuis un téléphone / un poste (aucun clic sur le bureau) → sans geste, le navigateur refuse tout son. Un minuteur en préparation (`prepUntil`) ne joue rien.
- **Interface Manager** : `SeatStatus` (« Postes : Nom ✓ · en attente »), champ « Séance partie 1 (s, 0 = libre) » dans `CategoryCard`.

## C6. Checklists
- **Ajouter une commande station** : (1) type dans `RemoteCommand` ; (2) `applyStationCommand` (contrôles + refus silencieux) ; (3) Station : commande Rust qui construit le JSON (`command()` met `type`, `matchId`, `competitionId`, `clientId`, `clientName`, `side`) ; (4) si lecture nécessaire : champ dans `RemoteMatch` + `buildRemoteSnapshot` ; (5) tests manuels B9.
- **Ajouter un champ à l'instantané** : toujours optionnel (`?`) ; la Station lit avec des valeurs par défaut (`as_u64().unwrap_or(0)`…).
- **Changer l'unité ou la durée par défaut d'une séance** : `CategoryRule.part1SessionSeconds` seulement (aucun changement côté Station).
- **Monkeytype modifie son HTML** : corriger uniquement `probe.js` (B6) et le tester sur le DOM réel.

# Historique (les deux applications)
- Évolution 16 : **Matchs amicaux et écran de victoire**. Station : écran de résultat (félicitations au gagnant, message neutre au perdant, égalité), onglet « Match amical » (nom complet, liste d'attente, proposer / accepter / refuser, `CircularProgress`), pastille « Match amical » pour les matchs programmés par le Manager. Manager : `friendlyMatches` / `friendlyOptions` (persistés dans `state`), panneau « Matchs amicaux » dans Matchs (autorisation Station, durées, programmation de deux noms complets), `lib/engine/friendly.ts`, `lib/remoteFriendly.ts`, commandes `stationFriendly*`, champs `friendly` / `result` dans l'instantané. Les matchs amicaux sont hors compétition (pas de bonus, pas d'étape suivante, absents du planning et des rapports).
- Évolution 15 : Station : `read_json` remplace l'erreur « Failed to read JSON » par un message précis (HTTP, type, extrait reçu). Saisie mobile : boutons flottants « Afficher à l'écran / Retirer de l'écran » et « Réinitialiser » (actions `show` / `hide` / `reset` de la commande `timer`).
- Évolution 14 : **Station v2.1** : interface refaite en React + HeroUI (Vite, thème du Manager), onglets Participant / Serveur à largeur variable, participants regroupés par match 2 par 2, plus d'emoji (CircularProgress pour l'attente et le compte à rebours de 5 s), minuteur sans dérive (heures absolues `endAt` / `prepAt` + décalage d'horloge `x-server-time`, secondes jamais croissantes), retour à l'attente quand le Manager retire / réinitialise / met en pause pendant le départ, interrogation toutes les 400 ms. Manager : instantané enrichi, en-tête `x-server-time`, sons fiabilisés (déblocage par fenêtre, rattrapage, clé par minuteur), symbole « ✓ » retiré de `SeatStatus`.
- Évolution 13 : **Station v2** : places par nom (noms indisponibles pour les autres), attente de l'adversaire et du lancement, compte à rebours de 5 s (`matchTimer.ts`), minuteur géant dans la barre, barre en bas, changement de nom bloqué une fois la partie lancée, durée de séance imposée en partie 1 (`part1SessionSeconds`, contrôle des deux côtés), code station fixe (`STATION_TOKEN`) + cloisonnement des commandes, un poste ne prend jamais le verrou. Connexion par IP + port (8787 par défaut).
- Évolution 12 : **Station v1** (Tauri : Monkeytype embarqué, lecture du WPM, `setScore` via le serveur existant). Lien permanent mobile fiabilisé : port demandé conservé (3 s de tentatives, avertissement si repli), cartes réseau virtuelles (WSL, VirtualBox, Hyper-V, Docker) classées après les physiques, carte choisie mémorisée (`rutc2.remotePermanentIface`), lien permanent autorisé d'office sur une nouvelle installation.
- Évolution 10 : impression des affiches sur une feuille continue avec une seule image d’en-tête et un intertitre par journée ; l’impression des résultats garde son découpage par journée.
- Évolution 11 : séparation des accès mobiles : lien permanent à jeton immuable, autorisation/révocation indépendante et immédiate ; lien temporaire à jeton aléatoire renouvelable. Révoquer l’un ne coupe pas les sessions de l’autre.
- Évolution 9 : saisie mobile refaite en React + HeroUI (même design que le bureau, icônes lucide, `Tabs` sans icône), verrou de saisie par match (+ « Reprendre la main » sur le bureau), facteur et totaux retirés du mobile. Voir §6c.
- Évolution 8 : saisie mobile avec onglets Partie 1 / Partie 2, minuteur partagé + bouton flottant + sons, validation dans la barre du haut avec alerte de données manquantes ; « Rejouer le match » sur le bureau. Voir §6c.
- Évolution 7 : saisie mobile des scores en temps réel (serveur Rust `rutc-remote`, page web Android, code/URL/QR, réseau local ou distant) ; extraction de `lib/engine/validate.ts` ; `competitionStore.subscribe`. Voir §6c.
- Évolution 6 : toutes les images importées dans l'application (fond de présentation, entête et trophée) passent par `lib/image.ts` et sont encodées en PNG avec canal alpha, afin d'éviter tout fond noir lié à une conversion JPEG.
- v1 : montée / tournoi, pools, planning, matchs, rapports, présentation.
- Évolution 4 : options communes d'affichage des matchs pour montrer/masquer le nom de la compétition et la date sur la présentation en direct, les affiches et les résultats imprimés ; réglages partagés entre les fenêtres et conservés localement, activés par défaut.
- Évolution 2 : onglets Pools (Organisation / Visualisation), ordre section > catégorie > label, roadmap canvas imprimable + trophée, plafonds de matchs par intervalle (import/export), import/export des périodes d'inactivité, suppression du doublon « Configuration des bonus » dans Rapports.
- Évolution 3 : plafonds de planning configurables sur tout l'intervalle, chaque jour ou certains jours de semaine ; options aller-retour pour la phase initiale et les phases finales ; contrainte canonique par catégorie `poolSize × 2ⁿ` (n ≥ 1) vérifiée avant lancement du tournoi ; en-tête et tableau améliorés à l'impression du planning. Les options de compétition sont persistées dans `state.competitionOptions` avec des valeurs par défaut pour les anciennes compétitions.

# Idées / limites connues (les deux applications)
## Manager
- Le lien permanent conserve son jeton à travers les activations, désactivations et redémarrages. Son adresse réseau reste dépendante de l’IP/du port local ou de l’adresse publique configurée.
- Vérification de cette évolution : `npm ci` n'a pas terminé dans l'environnement de modification et Cargo n'y est pas installé ; lancer `npm ci && npm run build`, puis `cd src-tauri/remote-server && cargo test` sur le poste de développement avant publication. La stabilité du favori local dépend de la stabilité de l'adresse IP du PC hôte et du port du serveur.
- Saisie mobile : si Windows/Linux bloque le port, la page ne s'ouvre pas (pare-feu). Développement : `npm run tauri dev` reconstruit `dist/` en continu pour la page mobile ; en cas de problème, `npm run build`. Le protocole est HTTP (pas HTTPS) ; le code d'accès est dans l'URL. En accès distant, préférer un tunnel/VPN qui chiffre (Tailscale, Cloudflare Tunnel). L'application bureau doit rester ouverte (c'est elle qui héberge le serveur et applique les scores). Pas de gestion des forfaits sur mobile (le minuteur, lui, existe). Si Windows demande d'autoriser le pare-feu au premier lancement, accepter les réseaux privés.
- Saisie mobile : `remote.rs` (glue Tauri) et le lien Tauri↔serveur n'ont pas pu être compilés ici (pas de webkit) ; la crate `rutc-remote` est compilée et testée seule (`cd src-tauri/remote-server && cargo test`). Lancer `npm run tauri dev` pour valider. Une application Android native (APK Tauri) n'est pas faite : la page web suffit pour l'usage décrit.
- Un roadmap très large (2 sections, 3 niveaux) est réduit à l'impression : choisir une grande feuille (A3) ou exporter en PNG.
- Le code Rust modifié (champs `trophy_image`, `match_limits`) n'a pas pu être compilé dans l'environnement de rédaction : lancer `npm run tauri dev` pour vérifier.

## Station
- Matchs amicaux : le code Rust ajouté (commandes `friendly_*`, `match_result` côté Station ; champs `friendly_matches` / `friendly_options` dans `database.rs`) n'a pas été compilé (pas de cargo dans l'environnement de rédaction). Le TypeScript des deux applications compile (`tsc`, `vite build`) et la logique de la salle d'attente a été testée à part. À valider : `cargo check` dans `src-tauri/` et `rutc-station/src-tauri/`, puis test manuel : 2 postes, onglet Match amical, noms complets, proposer / refuser / accepter, match, félicitations au gagnant.
- Un WPM lu à l'écran n'est pas infalsifiable : un participant déterminé peut manipuler la page ou le poste. Le Manager limite les dégâts (durée de séance, place, case vide, minuteur en cours, valeur 0‑1000) mais ne voit pas le test lui-même. Piste : API Monkeytype avec clé personnelle (`ApeKey`) pour lire le dernier résultat enregistré, ou Monkeytype auto-hébergé (non retenu).
- Dépend du HTML de monkeytype.com (`probe.js`) et d'un accès réseau/DNS non filtré vers ce site.
- Les places sont en mémoire : un redémarrage du Manager les efface (reprises automatiquement tant que les noms restent libres). Le compte à rebours est calé sur la publication de l'instantané + l'interrogation toutes les 700 ms : précision ≈ 1 s.
- Pas de contrôle de durée en partie 2 (non demandé). Le serveur doit tourner sur l'ordinateur central (ouvrir « Saisie mobile » une fois). Pas de chiffrement (HTTP) : réseau local de confiance.
- Une Station suppose un Manager de version compatible (partie C) : mettre à jour les deux ensemble.
- Sans cargo dans l'environnement de rédaction, le Rust de la Station et le code de `remote-server` modifié (rôles, `STATION_TOKEN`) n'ont pas été compilés : lancer `cd rutc-new/src-tauri/remote-server && cargo test` puis `npm run tauri dev` des deux côtés.
