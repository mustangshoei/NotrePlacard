# Décisions

Journal des choix validés par Théo (le plus récent en haut).

| Date | Sujet | Décision | Conséquences |
|---|---|---|---|
| 2026-12-02 | Stratégie Drive | **B : fichiers fixes** `carnet.json` + `photos.json`, créés par l'un, rejoints une fois par l'autre via un lien d'invitation (Picker pré-filtré) | Aucun nouveau fichier partagé après la création. Synchro par sondage de `version` + fusion par enregistrement + `If-Match` v2. Le jeton se renouvelle au premier geste (une fenêtre Google s'ouvre brièvement). Détails : `docs/spike-drive.md`. |
| 2026-12-02 | Appli native (phase 2) | **Android seulement**, plus tard | Pas de contrainte iPhone/Safari : Chrome Android gère bien l'installation des PWA, les fenêtres de connexion Google et le Picker. Piste à comparer dans `docs/native.md` : PWA emballée en TWA (Trusted Web Activity) contre Capacitor. |
| 2026-12-02 | Hébergement de la PWA | **GitHub Pages**, dépôt public [`mustangshoei/NotrePlacard`](https://github.com/mustangshoei/NotrePlacard) | Site : `https://mustangshoei.github.io/NotrePlacard/`, page de test : `…/spike/`. Publication automatique par GitHub Actions à chaque envoi sur `main` (`.github/workflows/pages.yml`). Origine `https://mustangshoei.github.io` à déclarer dans l'ID client OAuth et dans les restrictions de la clé API. Aucun secret dans le code. |

## En attente

| Sujet | Défaut proposé |
|---|---|
| Photos : dans le JSON ou fichiers séparés | `photos.json` fixe (les fichiers créés après coup sont invisibles pour l'autre, H5) |
| Données de démo | Gardées derrière « Essayer en démo » |
| Dessins utilisateur | Import de `.svg` seulement |
| Nom, icône, écran de lancement | « Le Carnet Commun », tuile crème et ocre. Le dépôt s'appelle NotrePlacard : nom de l'appli à trancher. |
