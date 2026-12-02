# Suivi-évaluation IGDKR (React)

Application **Vite + React**, déployable sur **Vercel**, avec deux modes :

- **Supabase** (recommandé) : base de données partagée entre tous les appareils, cache local automatique pour le mode hors ligne.
- **Local** : sans configuration Supabase, les données restent dans le `localStorage` du navigateur.

## Fonctionnalités

- Base **vierge** : aucune donnée de démonstration, aucun élève fictif.
- 3 rôles : Super Administrateur, Administrateur (périmètre global / district / école), Opérateur (une école).
- Écoles créables à l’unité, en lot CSV, ou via « Initialiser 40 écoles vides ».
- Listes d’élèves (saisie manuelle, collage depuis Excel/Word, import CSV).
- Saisie S1–S4 + Grand Test Mensuel, mois d’**Octobre à Juin**.
- 8 rubriques et barèmes APC exacts, Total /280, note sur /20, seuil à 50 % configurable.
- Statuts : À noter / Partiel / Noté / Absent.
- Supervision par école et par test, verrouillage du Grand Test, fusion des fichiers d’écoles.
- Synthèse globale et par école : graphiques, évolution hebdo vs grand test, groupe de besoin, diagnostic et suggestions automatiques.
- Export/import CSV (Excel), JSON (sauvegarde complète ou par école), impression / PDF.

## Premier accès

`cniefgranddakar@education.sn` / `admin2026` — modifiable via **Mot de passe** dans le menu latéral.

## Développement local

```bash
npm install
npm run dev
```

Puis ouvrir l’URL affichée par Vite (généralement `http://localhost:5173`).

## Base de données Supabase

### 1. Créer le projet

1. Créer un projet sur [supabase.com/dashboard](https://supabase.com/dashboard) (offre gratuite suffisante).
2. Ouvrir **SQL Editor**, coller le contenu de `supabase/schema.sql`, puis **Run**.
   - Cela crée la table `app_state` (document unique de l’application) et les politiques d’accès.

### 2. Récupérer les clés

Dans **Project Settings → API** :

- **Project URL** → `VITE_SUPABASE_URL`
- **anon public** → `VITE_SUPABASE_ANON_KEY`

### 3. Configurer l’application

Créer un fichier `.env.local` à la racine du projet (copie de `.env.example`) :

```bash
VITE_SUPABASE_URL=https://votre-projet.supabase.co
VITE_SUPABASE_ANON_KEY=votre-cle-anon
```

Puis relancer `npm run dev`.

> Le projet IGDKR embarque aussi l’URL et la clé publique de son instance Supabase comme **solution de repli** (`src/lib/supabase.js`). Si la variable d’environnement d’hébergement est absente ou mal saisie, l’application vérifie la clé au démarrage et bascule automatiquement sur la clé intégrée : le déploiement reste fonctionnel même en cas de faute de frappe dans Vercel. Corriger la variable d’environnement reste la méthode recommandée.

### 4. Comportement de synchronisation

- **Premier démarrage** : si Supabase est vide, les données locales sont automatiquement migrées vers Supabase (mots de passe hachés SHA-256). Si Supabase contient déjà des données, elles sont chargées et fusionnées sans écraser les données existantes.
- **Fonctionnement courant** : chaque modification est écrite dans le `localStorage` immédiatement, puis envoyée à Supabase (envoi différé ~1 s). Les autres appareils récupèrent les changements toutes les 20 s et au retour sur l’onglet.
- **Hors ligne** : si Supabase est inaccessible, l’application continue de fonctionner sur le cache local et resynchronise dès que possible.
- **Paramètres → Sauvegarde & maintenance** : bouton **Synchroniser maintenant** et état de la connexion.

> Les mots de passe sont stockés **hachés (SHA-256)** dans Supabase. L’authentification reste gérée par l’application (email + mot de passe), sans Supabase Auth.

## Déploiement Vercel

1. Créer un dépôt Git et pousser **ce dossier** sur GitHub/GitLab.
   - Si votre dépôt contient déjà d’autres projets, utilisez *Root Directory* = `cm2-apc-react` dans les paramètres Vercel.
2. Sur [vercel.com/new](https://vercel.com/new), importer le dépôt.
   - Framework : **Vite**
   - Build Command : `npm run build`
   - Output Directory : `dist`
   - `vercel.json` fourni applique déjà ces réglages.
3. Dans **Settings → Environment Variables**, ajouter :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Déployer (les variables sont lues au moment du build).

## Important

- **Avec Supabase** : les données sont partagées entre tous les appareils et conservées si le navigateur est vidé.
- **Sans Supabase** : le `localStorage` est local à chaque navigateur/ordinateur ; exportez régulièrement une sauvegarde complète (Paramètres) ou fusionnez les fichiers d’écoles via **Supervision / Exports**.
- 
