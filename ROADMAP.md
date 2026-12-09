# ROADMAP.md — carte du projet (à lire AVANT toute modification)

But : comprendre le projet sans relire tout le code. Mettre ce fichier à jour à chaque évolution.

## 1. Stack
Tauri v2 (Rust + SQLite) · React 18 · HeroUI v2 · Tailwind v4 · TypeScript (`strict: false`) · alias `@` = `src/`.
Vérifier : `npm install && npx tsc --noEmit` ; serveur de saisie mobile : `cd src-tauri/remote-server && cargo test`.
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
- **Protocole** : `lib/remoteProtocol.ts` (types partagés bureau/mobile : `RemoteSnapshot`, `RemoteCommand`, `LOCK_TTL_MS`). Commandes : `lock`, `unlock`, `setScore` (`side`, `field` p1|p2, `index` 0‑2, `value` ≥ 0 ou null), `timer` (`start`+`part`, `pause`, `resume`, `stopSound`), `validate`. Chaque commande porte `clientId` / `clientName` / `competitionId` / `matchId`.
- **Verrou de saisie (un seul appareil par match)** : `lib/remoteLocks.ts` (en mémoire, autorité = bureau). Le téléphone demande le verrou en ouvrant un match (`lock`), le renouvelle toutes les 10 s, le libère en quittant (`unlock`, aussi via `sendBeacon` à la fermeture de la page). Sans signe de vie, il expire après 30 s (`sweepLocks` toutes les 5 s). Toute commande `setScore` / `timer` / `validate` d'un autre appareil que le détenteur est refusée. Si le verrou est libre, un autre appareil ne le reprend pas de force : bouton « Saisir ce match ». Le bureau est aussi un « appareil » : `MatchCard` passe en lecture seule (scores, minuteur, validation) avec le bandeau « Saisie en cours sur … » et le bouton « Reprendre la main » (`forceReleaseLock`). Le verrou est libéré à la validation.
- **Facteur : bureau uniquement.** Il n'est jamais envoyé au téléphone, et `applyCommand` refuse tout champ autre que `p1` / `p2`. Les totaux calculés ne sont pas envoyés non plus (ils permettraient de deviner le facteur) : le téléphone n'affiche aucun résultat chiffré. Sur le bureau, le facteur reste modifiable même si un téléphone détient le verrou (`ScoreRow.factorDisabled`).
- **Instantané** (`buildRemoteSnapshot`) : compétition active ; matchs planifiés ≤ aujourd'hui non terminés + terminés aujourd'hui (200 max) ; noms, scores p1/p2, forfait, durées des parties, minuteur `{part, running, left}` (lu dans `liveMatchStore`), verrou. Pas de planning, participants ni rapports sur mobile.
- **Minuteur** : le MÊME que sur l'écran Matchs / présentation (`liveMatchStore`). Le téléphone prolonge le décompte lui-même (`left` mesuré à la réception). Bouton flottant : Lancer → Pause → Reprendre ; temps écoulé → Stop (coupe le son, `stopAllSounds` sur le bureau) → Relancer. Les sons du bureau restent gérés par `TimerSounds` (« Jouer sur ») ; le téléphone a ses propres sons (bips des 10 dernières secondes + sonnerie 5 s, seulement sur l'appareil qui détient le verrou), coupables avec l'icône haut-parleur.
- **Validation** : bouton « Valider » dans la barre du haut ; si un participant (non forfait) n'a aucun score en partie 1 ou pas de score en partie 2, une alerte liste les manques et demande confirmation.
- **Accès mobile : deux familles de liens indépendantes.** Le lien permanent conserve exactement la même URL et le même jeton à travers les activations, désactivations et redémarrages ; le commutateur ne fait qu’autoriser ou révoquer ce jeton. La révocation coupe immédiatement les sessions WebSocket authentifiées par ce lien, sans déconnecter les appareils utilisant un lien temporaire. Les liens temporaires utilisent un jeton aléatoire distinct ; « Nouveau code d’accès » le renouvelle et invalide seulement les anciens liens temporaires. Les deux types de liens sont disponibles en LAN (une URL par carte réseau) et, si configuré, via l’adresse publique. La stabilité complète de l’URL dépend aussi de la stabilité de l’adresse IP/du port ou de l’adresse publique.
- **Rejouer un match** : `replayMatch` / `replayBlockedReason` (`lib/engine/validate.ts`), bouton « Rejouer le match » de `MatchCard`. Autorisé seulement si `scheduledDay >= aujourd'hui`. Rouvre le match (scores conservés, bonus retirés) et supprime les étapes suivantes non jouées (`downstreamOf`) ; refusé si une étape suivante a déjà des scores.
- **Ajouter une commande mobile** : (1) type dans `RemoteCommand` (`lib/remoteProtocol.ts`), (2) `applyCommand` dans `lib/remote.ts` (passer par `claimLock`), (3) champ éventuel dans `RemoteSnapshot` + `buildRemoteSnapshot`, (4) interface dans `src/mobile/`. Ne jamais y mettre le facteur.

## 6d. Poste participant « RUTC Station » (dossier séparé `rutc-station/`, petite app Tauri v2)
- Une fenêtre, deux webviews (API Tauri `unstable` : `Window::add_child`, bureau uniquement) : `bar` (page locale `ui/`) et `mt` (`https://monkeytype.com`, navigation limitée à ce domaine). Choix du nom : la barre occupe toute la fenêtre ; ensuite elle se réduit à 56 px (bouton « Valider » + compteur « Score n / 4 ») et Monkeytype apparaît dessous.
- Liaison au bureau : le poste colle UNE fois le lien permanent (stocké dans `station.json`). Il utilise le serveur `rutc-remote` EXISTANT (`GET /api/state`, `POST /api/command`) : liste = côtés A/B des matchs `playable` non terminés (snapshot) ; verrou `lock` renouvelé toutes les 10 s ; clic sur « Valider » = commande `setScore` dans la première case libre (p1[0..2], puis p2) → même chemin que la saisie mobile (`applyCommand`, verrou, `calculateMatchScores`). Aucune modification du protocole ni du bureau. Le poste vérifie ensuite dans le snapshot que la valeur a bien été prise.
- Lecture du WPM : `src-tauri/src/probe.js` (injecté dans Monkeytype) lit `#result [data-ui-element="resultStat"]` dont l'intitulé est `wpm`, puis `resultStatValue[aria-label]` (« 47.20 wpm »). Empreinte du résultat = pas d'envoi en double. Si Monkeytype change son HTML, ne corriger que ce fichier.
- Sécurité Tauri : la page Monkeytype (origine distante) ne peut appeler QUE `report_result` (`build.rs` AppManifest + `capabilities/monkeytype.json`). Compteur et nombre de cases (4) = règle de la fonction `slots` (`main.rs`).
- Non compilé dans l'environnement de rédaction : lancer `npm install && npm run tauri dev` dans `rutc-station/`.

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
- Évolution 12 : poste participant `rutc-station/` (§6d). Lien permanent fiabilisé : port demandé conservé (3 s de tentatives, avertissement si repli), cartes réseau virtuelles (WSL, VirtualBox, Hyper-V, Docker) classées après les physiques, carte choisie mémorisée (`rutc2.remotePermanentIface`), lien permanent autorisé d'office sur une nouvelle installation.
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

## 10. Idées / limites connues
- Le lien permanent conserve son jeton à travers les activations, désactivations et redémarrages. Son adresse réseau reste dépendante de l’IP/du port local ou de l’adresse publique configurée.
- Vérification de cette évolution : `npm ci` n'a pas terminé dans l'environnement de modification et Cargo n'y est pas installé ; lancer `npm ci && npm run build`, puis `cd src-tauri/remote-server && cargo test` sur le poste de développement avant publication. La stabilité du favori local dépend de la stabilité de l'adresse IP du PC hôte et du port du serveur.
- Saisie mobile : si Windows/Linux bloque le port, la page ne s'ouvre pas (pare-feu). Développement : `npm run tauri dev` reconstruit `dist/` en continu pour la page mobile ; en cas de problème, `npm run build`. Le protocole est HTTP (pas HTTPS) ; le code d'accès est dans l'URL. En accès distant, préférer un tunnel/VPN qui chiffre (Tailscale, Cloudflare Tunnel). L'application bureau doit rester ouverte (c'est elle qui héberge le serveur et applique les scores). Pas de minuteur ni de forfait sur mobile. Si Windows demande d'autoriser le pare-feu au premier lancement, accepter les réseaux privés.
- Saisie mobile : `remote.rs` (glue Tauri) et le lien Tauri↔serveur n'ont pas pu être compilés ici (pas de webkit) ; la crate `rutc-remote` est compilée et testée seule (`cd src-tauri/remote-server && cargo test`). Lancer `npm run tauri dev` pour valider. Une application Android native (APK Tauri) n'est pas faite : la page web suffit pour l'usage décrit.
- Un roadmap très large (2 sections, 3 niveaux) est réduit à l'impression : choisir une grande feuille (A3) ou exporter en PNG.
- Le code Rust modifié (champs `trophy_image`, `match_limits`) n'a pas pu être compilé dans l'environnement de rédaction : lancer `npm run tauri dev` pour vérifier.
