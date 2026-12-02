# PROMPT — Construire « Le Carnet Commun » (vraie appli, synchro Google Drive)

> À coller dans Claude Code, à la racine du projet, après avoir copié le contenu de ce dossier (`CLAUDE.md`, `reference/`, `assets/`).

---

Tu vas transformer le prototype **« Le Carnet Commun · V2 »** en vraie application utilisable à deux, synchronisée par un **dossier Google Drive partagé**.

Lis d'abord `CLAUDE.md` (design, modèle de données, règles métier, dessins, tests), puis `reference/carnet-commun-v2-source.html` en entier. Ouvre `reference/artefact-v2-pc-et-mobile.html` dans un navigateur pour voir le rendu cible. **Le prototype V2 est la référence : même design, mêmes écrans, mêmes règles.** Le prototype n'a pas de vraie persistance partagée (données en mémoire + `localStorage` + données de démo) : c'est ce que tu remplaces.

## 1. Objectif

Une appli pour deux personnes (profils « Lui » / « Elle », prénoms modifiables), qui partagent en temps quasi réel : le stock (Nos Placards), le panier (Le Panier), les prix (Comparateur) et les envies (Nos Envies).

Cibles, dans cet ordre :

1. **Phase 1 — appli web responsive (PWA)** : **mobile et PC** avec le même code, installable sur l'écran d'accueil, utilisable hors ligne. Mêmes mises en page que le prototype (mobile : barre du bas + « + » central ; PC : barre latérale + zoom de grille).
2. **Phase 2 — appli native, plus tard.** Ce n'est pas pour tout de suite. Priorité au **téléphone** ; version native **PC à décider plus tard** (la PWA pourrait suffire). **Ne construis pas la phase 2 maintenant**, mais prépare le terrain : cœur logique indépendant de l'UI (voir §5), pas de dépendance à un navigateur dans la logique de données, et une note `docs/native.md` qui compare les options (Capacitor autour de la PWA, React Native, Flutter…) avec une recommandation argumentée.

## 2. Le dossier Drive partagé

Un dossier Google Drive, **créé et partagé par l'un des deux**, sert de « base de données ». Structure cible :

```
Le Carnet Commun/            ← dossier partagé (les deux en édition)
├─ carnet.json               ← toutes les données (modèle v1 de CLAUDE.md §4)
├─ photos/                   ← photos d'articles (JPEG ~240 px) : <id>.jpg
├─ illustrations/            ← dessins SVG ajoutés par les utilisateurs
│    └─ <key>.svg            ← même convention que assets/illustrations/ + entrée dans carnet.json
└─ historique/ (optionnel)   ← instantanés datés de carnet.json (filet de sécurité)
```

**Les SVG** : les 120 dessins livrés (`assets/illustrations/`) sont **embarqués dans l'appli** pour que tout marche hors ligne et sans accès Drive. Le dossier `illustrations/` du Drive contient les dessins **supplémentaires** que le couple ajoute (import d'un `.svg` depuis l'appli ; validation et nettoyage du SVG : pas de `<script>`, pas d'événements `on*`, pas de liens externes, taille raisonnable). Ils s'ajoutent au catalogue (mêmes règles de résolution `artFor`) et apparaissent dans le sélecteur de dessin pour les deux. Prévois aussi la possibilité de **téléverser dans ce dossier** les 120 d'origine si Théo veut les y voir (option, pas obligatoire).

## 3. ⚠️ Risque technique n°1 — à valider AVANT de construire le reste

Je veux éviter le scope Google `drive` complet (sensible, vérification Google requise). Le scope **`drive.file`** (non sensible) n'accède qu'aux fichiers **créés par l'appli** ou **ouverts par l'utilisateur via le Google Picker**. Points d'incertitude connus :

- Choisir un **dossier** dans le Picker ne donne pas forcément accès à ses **enfants** (« File not found » signalé).
- Les fichiers créés par l'appli chez **A** ne sont pas automatiquement accessibles à l'appli chez **B**, même dans un dossier partagé : B doit les « ouvrir » via le Picker (ou ils doivent être créés par la même appli/client ID avec une autorisation par fichier).
- Le Picker gère aussi les **disques partagés**.

### Phase 0 — spike jetable (1 petite page, ~1 h)

Avec **deux comptes Google réels** (ceux de Théo et de sa moitié, ou deux comptes de test) :

1. Crée un projet Google Cloud (guide Théo pas à pas pour la console : écran de consentement OAuth en mode « Testing » avec les deux e-mails comme utilisateurs de test, ID client Web, API Drive + Picker activées).
2. Compte A : crée le dossier + `carnet.json` + un sous-dossier `photos/` + un `.svg`, partage le dossier avec B.
3. Compte B : se connecte, ouvre le dossier via le Picker, **lit et écrit** `carnet.json`, **liste** et lit les fichiers enfants créés par A, **crée** un fichier, et A vérifie qu'il le voit/modifie.
4. Teste la mise à jour concurrente (voir §4) et la détection de changements (`files.get` avec `modifiedTime`/`headRevisionId`, `changes.list`).
5. Écris les résultats dans `docs/spike-drive.md` : ce qui marche, ce qui casse, **la stratégie retenue**.

Stratégies à départager (prends la plus simple qui marche, dans cet ordre) :

- **A. `drive.file` + Picker** : chaque appareil ouvre une fois le dossier / les fichiers via le Picker ; l'appli mémorise les IDs.
- **B. Tout dans un seul fichier** : `carnet.json` seul est le contrat de synchro ; photos encodées **dans** le JSON (miniatures déjà petites) ou dans un second fichier unique ; plus d'arborescence à partager = moins de problèmes de droits.
- **C. Scope `drive` restreint**, en mode « Testing » (2 utilisateurs de test, usage personnel) : à n'utiliser qu'en dernier recours, en expliquant à Théo les limites (jetons de test qui expirent au bout de 7 jours en mode Testing, avertissement d'appli non vérifiée).

**Arrête-toi après le spike**, présente à Théo le résultat et la stratégie retenue, et attends son accord avant la suite.

## 4. Synchronisation (après validation du spike)

- **Hors ligne d'abord** : la source locale (IndexedDB) est utilisée en direct ; la synchro se fait en arrière-plan. L'appli fonctionne sans réseau et rattrape ensuite.
- **Un fichier de vérité** (`carnet.json`) + **fusion par enregistrement**, pas « le dernier qui écrit écrase tout » :
  - chaque enregistrement a un `id` stable, un `last: {by, verb, at}` et une `updatedAt` ;
  - **suppression = tombstone** (`deleted: true` + date), purgée après N jours ;
  - fusion : pour chaque `id`, la version la plus récente gagne ; les champs de listes (ex. quantité) suivent la dernière modification ;
  - cas particulier quantités : si deux appareils modifient le même article hors ligne, privilégie la **dernière écriture** mais journalise pour pouvoir annuler (undo) ; ne jamais faire disparaître silencieusement un article ajouté par l'autre.
- **Concurrence** : écriture conditionnelle sur la révision connue (`If-Match` / `headRevisionId`) ; en cas de conflit : relire, fusionner, réécrire (boucle limitée avec recul exponentiel).
- **Détection des changements** : sondage léger toutes les ~15–30 s quand l'appli est ouverte (et au retour au premier plan), via `modifiedTime`/`headRevisionId` — pas de re-téléchargement si rien n'a changé.
- **Indicateur d'état** à la place du bouton « Mode Aperçu » : `À jour · il y a 2 min` / `Synchro…` / `Hors ligne — les modifs partiront dès le retour du réseau` / `Reconnexion nécessaire`. Jamais d'`alert`.
- **Premier lancement** : choix « Créer notre carnet » (crée le dossier + fichiers, propose le lien à envoyer) ou « Rejoindre le carnet de [partenaire] » (Picker). Mode **démo** (données d'exemple, sans Drive) conservé pour essayer.
- **Photos** : redimensionnées côté client (≈240 px JPEG), envoyées séparément ; chargement paresseux, cache local.
- **Sécurité** : jamais de jeton ni de secret dans le dépôt ; jetons en mémoire / stockage navigateur adapté ; nettoyer les SVG importés ; échapper tout texte affiché.
- **Sauvegarde** : un instantané daté de `carnet.json` (ex. 1×/jour, 30 conservés) pour pouvoir revenir en arrière.

## 5. Architecture suggérée (à discuter si tu vois mieux)

```
src/
  core/        ← SANS DOM : modèle, unités, règles métier, prix, fusion de synchro (pur JS/TS, testé)
  storage/     ← IndexedDB local, file d'attente hors ligne
  drive/       ← auth, Picker, lecture/écriture, détection de changements (derrière une interface « SyncProvider »)
  ui/          ← écrans, feuilles, composants (reprend le design du prototype)
  art/         ← catalogue + résolution artFor + import SVG
assets/illustrations/  ← les 120 SVG + catalog.json
docs/          ← spike-drive.md, native.md, decisions.md
```

- **TypeScript recommandé** (cœur surtout), bundler léger (Vite). Pas de gros framework d'UI sans raison ; si tu en proposes un, justifie et demande.
- **Interface `SyncProvider`** (`load`, `save`, `subscribe`) : Drive aujourd'hui, autre chose demain (ou fichier local pour les tests).
- **Service worker** + manifeste PWA : icônes, thème `#181715`, mode `standalone`, démarrage hors ligne.
- Le cœur doit tourner **sans navigateur** (tests Node) → réutilisable tel quel par l'appli native.

## 6. Déroulé attendu

1. **Lecture** : `CLAUDE.md`, source de référence, capture PC + mobile du prototype (Playwright).
2. **Phase 0** : spike Drive → `docs/spike-drive.md` → **stop, validation de Théo**.
3. **Socle** : projet Vite/TS, extraction du cœur dans `core/` avec tests unitaires (reprendre toutes les règles de CLAUDE.md §5), port fidèle de l'UI du prototype en mode **démo local** (aucun Drive). Comparer visuellement au prototype (captures côte à côte, mobile et PC).
4. **Persistance locale** (IndexedDB) + PWA hors ligne.
5. **Synchro Drive** selon la stratégie validée + indicateur d'état + premier lancement (créer/rejoindre).
6. **Dessins** : catalogue embarqué + import de SVG utilisateur dans `illustrations/` du Drive.
7. **Finitions** : accessibilité, performances (liste de 500 articles fluide), tests E2E mobile/PC, deux profils sur deux appareils en parallèle.
8. **Docs** : `README.md` (installation, config Google Cloud, déploiement statique type GitHub Pages / Cloudflare Pages), `docs/native.md`.

À la fin de chaque étape : tests verts, capture(s) PC + mobile, courte note de ce qui est fait / reste à faire.

## 7. Questions à confirmer avec Théo (ne bloque pas le travail, propose un défaut)

1. **Hébergement** de la PWA : GitHub Pages, Cloudflare Pages, autre ? (défaut : GitHub Pages ; l'URL doit être en HTTPS et déclarée dans l'écran OAuth.)
2. **Comptes Google** : adresses des deux utilisateurs de test (nécessaires pour le mode « Testing »).
3. **Appli native** : confirmer l'interprétation — *téléphone en priorité, plus tard ; version PC native à voir* — et préférence éventuelle (Android seulement ? iPhone aussi ?).
4. **Photos** : dans le JSON (simple) ou fichiers séparés dans `photos/` (plus propre) si le spike le permet ?
5. **Données de démo** : les garder derrière un bouton « Essayer en démo », ou les retirer ?
6. **Dessins utilisateur** : veut-il aussi pouvoir en **dessiner/modifier** dans l'appli, ou seulement importer des `.svg` ?
7. Nom de l'appli, icône, écran de lancement : on garde « Le Carnet Commun » et la tuile crème/ocre ?

## 8. Hors périmètre pour l'instant

Comptes multiples au-delà de deux personnes, notifications push, scan de code-barres, appli native (Phase 2), import de tickets de caisse. Note-les dans `docs/idees.md` si tu as des idées, sans les implémenter.

---

**Commence par lire `CLAUDE.md` et la source de référence, résume-moi en 10 lignes ce que tu as compris (y compris les règles métier et la résolution des dessins), puis lance la Phase 0.**
