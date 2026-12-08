# RUTC Manager

> Carte détaillée du projet pour les futures modifications : voir `ROADMAP.md`.
 — Tauri v2 + React 18 + HeroUI v2 + Tailwind CSS v4

## Lancer
```
npm install
npm run tauri dev      # développement
npm run tauri build    # installateur
```
Prérequis : Node 18+, Rust, et sous Linux `libwebkit2gtk-4.1-dev` (voir https://v2.tauri.app/start/prerequisites/).
Connexion : admin / admin (bouton « Mot de passe » pour changer).
Saisie mobile : onglet Matchs → « Saisie mobile » → activer, puis scanner le QR code avec le téléphone (même Wi-Fi) — voir `ROADMAP.md` §6c.
Import Excel : colonnes `code, nom, prenom, section, classe, label, level`.

## Où modifier quoi
```
src/
  App.tsx                 navigation + mise en page
  hero.ts                 couleurs du thème HeroUI
  index.css               Tailwind + police
  types.ts                tous les types de données
  lib/
    store.ts              données (cache + SQLite via Rust) + synchro des 2 fenêtres
    database.ts           appels aux commandes Rust (invoke)
    dates.ts              formats de date (« 12 décembre 2026 »), jours disponibles
    factory.ts            création / remise à zéro d'une compétition
    excel.ts              lecture du fichier Excel des participants
    engine/
      scoring.ts          calcul des scores, facteur, vainqueur
      groups.ts           catégories, groupes, répartition des labels
      pools.ts            découpage en pools (tournoi)
      advance.ts          déroulement : montée, pools, finales, ultime finale
      forfeit.ts          forfaits
      schedule.ts         planification automatique
      labels.ts           libellés des étapes, infos d'un match
  components/<page>/      un composant = un fichier
  pages/                  une page = un fichier
```
Les compétitions sont dans une base SQLite `rutc.db` située dans le dossier de données de l'application (hors du projet).
Seuls les minuteurs et les images de fond restent en localStorage (clés `rutc2.*`).
