# Décisions

Journal des choix validés par Théo (le plus récent en haut).

| Date | Sujet | Décision | Conséquences |
|---|---|---|---|
| 2026-12-02 | Appli native (phase 2) | **Android seulement**, plus tard | Pas de contrainte iPhone/Safari : Chrome Android gère bien l'installation des PWA, les fenêtres de connexion Google et le Picker. Piste à comparer dans `docs/native.md` : PWA emballée en TWA (Trusted Web Activity) contre Capacitor. |
| 2026-12-02 | Hébergement de la PWA | **GitHub Pages**, dépôt public [`mustangshoei/NotrePlacard`](https://github.com/mustangshoei/NotrePlacard) | Site : `https://mustangshoei.github.io/NotrePlacard/`, page de test : `…/spike/`. Publication automatique par GitHub Actions à chaque envoi sur `main` (`.github/workflows/pages.yml`). Origine `https://mustangshoei.github.io` à déclarer dans l'ID client OAuth et dans les restrictions de la clé API. Aucun secret dans le code. |

## En attente

| Sujet | Défaut proposé |
|---|---|
| Stratégie Drive (A, B ou C) | **B**, soutenue par le spike du 2026-12-02 (`docs/spike-drive.md`) : reste l'accord de Théo |
| Photos : dans le JSON ou fichiers séparés | `photos.json` fixe (les fichiers créés après coup sont invisibles pour l'autre, H5) |
| Données de démo | Gardées derrière « Essayer en démo » |
| Dessins utilisateur | Import de `.svg` seulement |
| Nom, icône, écran de lancement | « Le Carnet Commun », tuile crème et ocre. Le dépôt s'appelle NotrePlacard : nom de l'appli à trancher. |
