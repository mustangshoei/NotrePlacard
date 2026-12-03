# CLAUDE.md — Le Carnet Commun

> Appli partagée de maison pour un couple (Théo + sa moitié) : **Nos Placards** (stock), **Le Panier** (courses), **Prix** (comparateur), **Nos Envies** (souhaits). Synchro via un **dossier Google Drive partagé**. Langue de l'interface et des échanges : **français, tutoiement, ton chaleureux et un peu joueur**.

## 1. Source de vérité visuelle et fonctionnelle

Le prototype **V2** (artefact claude.ai) est la référence. Il est fourni ici :

- `reference/carnet-commun-v2-source.html` — source lisible, fichier unique HTML/CSS/JS vanilla (~1 500 lignes). **C'est la spec exécutable.** Quand ce document et le code se contredisent, le code gagne, sauf mention contraire.
- `reference/artefact-v2-pc-et-mobile.html` — la page finale (sélecteur PC / Mobile, deux iframes). Ouvre-la dans un navigateur pour voir le rendu cible.
- `reference/galerie-illustrations.html` — galerie des 120 dessins d'origine (les 14 ajoutés en déc. 2026 sont dans `docs/captures/dessins-nouveaux.png`).

Règle d'or : **ne rien redessiner, ne rien « moderniser »**. Reproduire fidèlement ; toute évolution visuelle se discute avec Théo.

## 2. Design (tokens)

| Rôle | Valeur |
|---|---|
| Fond | `#181715` |
| Cartes | `#24221F`, bordure `#36332E`, rayon 16 px |
| Texte | `#F4F1EA` (principal), `#A8A298` (secondaire) |
| Ocre (stock, panier) | `#E09F3E` |
| Sauge (envies) | `#6BA392` |
| Terracotta (stock bas) | `#D95D39` |
| Titres | Fraunces / Lora (serif) |
| Corps | Plus Jakarta Sans |
| Palette graphiques de prix (suit l'enseigne) | `#338ced #e76624 #00a888 #d28e05 #e24d8b #0aac23` |

Ambiance : « carnet de maison & épicerie de poche ». Grosses cartes (≥ 72 px de haut), cibles tactiles ≥ 44 px. **Jamais** de `alert/confirm/prompt` : tout passe par des feuilles (sheets) et des toasts avec « Annuler » (undo).

## 3. Mise en page

- **Nos Placards en sections** : une section par catégorie (ordre de `CATEGORIES`, vides masquées), intitulé collant (nom, trait, nombre), repliable par appui, état mémorisé sur l'appareil (`carnet-commun:replis`). Dans une section : articles sans sous-catégorie d'abord, puis un sous-intitulé par sous-catégorie. Un filtre de catégorie n'affiche qu'une section ; une recherche ouvre toutes les sections. Le panier en tri « Rayon » suit les mêmes sections et sous-sections.
- **Mobile (< 900 px)** : navigation fixe en bas, 4 onglets + bouton « + » flottant centré surélevé (`grid 1fr 1fr 62px 1fr 1fr`). Feuilles en bas d'écran.
- **PC (≥ 900 px)** : barre latérale 264 px + grille ; feuilles en modale centrée ; **zoom** de la grille (Mosaïque / Compact / Normal / Grand), mémorisé (`carnet-commun:zoom`).
- Un seul code, deux mises en page (CSS + classe `body.pc` dans le proto). Ne pas dupliquer la logique.
- Sélecteur de profil **Lui / Elle** (prénoms modifiables). Pas de bouton « Mode Aperçu » dans la vraie appli : il est remplacé par l'état réel de synchro (voir docs/PROMPT.md).

## 4. Modèle de données (version 1)

```
db = {
  version, updatedAt, activeProfile,
  profiles: { lui, elle },
  stores:  [{ id, name, hidden? }],                         // « supprimer » = archiver, l'historique reste
  subcategories: [{ id, category, name, hidden? }],         // idem ; liste de départ à ids fixes (« sc-frais-fromages »)
  prices:  [{ id, name, brand, storeId, price, qty, unit, date, demo?, last }],
  stock:   [], cart: [], lists: [], wishes: [],
  artPrefs: { nameKey: artKey }                             // dessin mémorisé par nom d'article
}
```

- Article de stock : `name, category, qty, unit, threshold (nombre ou null), note, photo (JPEG 240 px en data URL), brand, strict, stepUp{value,unit}, stepDown{value,unit}, art?, noMemo?`.
- Article de stock ou de panier : `subcategory?` (id d'une sous-catégorie de **sa** catégorie, facultatif). Transmise au panier, conservée en rangeant les courses.
- Article de panier : idem + `checked, storeId`.
- Chaque enregistrement porte `last: {by, verb, at}` (« modifié par Elle », etc.). **N'afficher ces tampons que dans la feuille de paramètres de l'article**, jamais sur les cartes.
- Clés « annulables » (undo) : `stock, cart, lists, wishes, stores, prices, subcategories, artPrefs`.
- Migration : un carnet ancien sans `artPrefs` / `prices` / `stores` / `subcategories` doit se charger sans erreur (sous-catégories : liste de départ ; articles : aucune, rien n'est rempli en masse sans accord — le bouton « Ranger automatiquement » est annulable).

## 5. Règles métier (à conserver telles quelles)

- **Unités** : `g, kg, ml, L, unité, boîte, paquet`, avec conversion **par famille** (masse, volume, pièce).
- **Pas +/−** par article, modifiables (ex. « + » ajoute 1 L au lieu de 500 mL ; « − » retire 100 mL). `STEP` / `RESTOCK` par défaut selon l'unité.
- **Stock bas** (règle de déc. 2026, remplace l'ancienne) : `isLow = threshold !== null && threshold !== undefined && threshold !== "" && (qty <= 0 || (threshold > 0 && qty <= threshold))`.
  - **Seuil vide** (`threshold: null`) : jamais d'alerte, même à 0 (ex. steak haché). La quantité 0 s'affiche en gris discret, hors compteurs « stock bas ».
  - **Seuil 0** : alerte quand il n'y en a plus. **Seuil > 0** : alerte dès que `qty <= threshold`.
  - Formulaire : champ vide → `null` (jamais `0`). `null` doit survivre à la synchro JSON / Drive. Les `0` des carnets existants restent des `0` (aucune conversion automatique).
  - Articles créés en rangeant les courses : `threshold: null`.
- **Envoyer au panier** : quantité suggérée = `max(RESTOCK[unit], ceil(max(0, threshold*2 − qty) / base) * base)` (un seuil `null` compte comme 0). L'envoi manuel reste possible sans seuil.
- **Ranger les courses** (`putAway`) : les articles cochés fusionnent dans le stock par **nom + famille d'unité** (conversion), sinon création.
- **Marques fusionnées par défaut** : 200 g Lustucru + 300 g Panzani de pennes = 500 g de pennes. `strict` garde une marque à part.
- **nameKey** : clé de nom insensible aux accents, à la casse et au pluriel (sert à la fusion, aux prix et à la mémoire des dessins).
- **Comparateur** : comparaison au **prix unitaire** (€/kg, €/L, €/unité) dans une même famille d'unité ; dernier relevé par enseigne + marque ; tendance vs relevé précédent ; relevé **périmé > 90 jours** signalé ; historique + courbe par article ; prix de démo marqués `demo:true` et effaçables.
- **Panier** : tri « Rayon | Enseigne » (groupé par magasin, estimation au prorata).
- **Pas de quantité négative**, pas de doublons silencieux, undo partout.

## 6. Dessins (SVG)

- 134 illustrations originales (120 + 14 de la série 3), `viewBox 64`, trait `#3A2F25`, tuile crème `#EFE6D4`. Fichiers dans `assets/illustrations/avec-fond/` et `transparent/`, index dans `assets/illustrations/catalog.json` (`key, nom, rayon, mots, serie, sousRayon?`). `mots` : expression régulière **sans accents** ; l'ordre du catalogue est l'ordre de priorité, le plus précis d'abord.
- **Dessins paramétrés** (`assets/illustrations/variantes.json`) : un seul SVG, couleurs remplacées au rendu. Clé `base~variante` (ex. `potyaourt~pistache`), la variante par défaut garde la clé de base. Yaourts : 12 parfums reconnus dans le nom (sinon nature). Chocolat en poudre : pot jaune (défaut) ou marron, au choix dans le sélecteur.
- `sousRayon` sert à **suggérer** rayon et sous-catégorie à la saisie du nom (appliquée d'office sur un nouvel article tant qu'on n'a pas touché aux listes, sinon proposée en un bouton).
- **Résolution du dessin** d'un article (`artFor`), dans cet ordre : **photo** → **choix manuel** → **mémoire par `nameKey`** (`artPrefs`) → **mot-clé** (regex du catalogue, ordre de priorité du catalogue, voir `reference/`) → **défaut du rayon** → « panier ».
- Sélecteur de dessin intégré dans la feuille de l'article (recherche, aperçu en direct, « se souvenir pour ce nom »).
- Ces dessins sont **embarqués dans l'appli** (disponibles hors ligne, zéro dépendance Drive). Le dossier Drive accueille en plus les **dessins ajoutés par les utilisateurs** (voir docs/PROMPT.md).

## 7. Contraintes et conventions de code

- Phase 1 : **vanilla HTML/CSS/JS, sans framework**, comme le proto, sauf décision contraire documentée. Cœur logique (modèle, règles §5, fusion de synchro) **séparé de l'UI** dans des modules sans accès au DOM → réutilisable dans l'appli native.
- Tout le texte visible en français ; microcopy chaleureuse (« Le placard est vide, on fait les courses ? »).
- Accessibilité : contrastes AA, `aria-label` sur les boutons icônes, focus visible, `prefers-reduced-motion`.
- Pas de clé secrète dans le dépôt. Les identifiants OAuth publics (client ID web) vont dans une config, pas en dur dans la logique.

## 8. Tests

- Tests unitaires du cœur : conversions d'unités, `isLow`, quantité suggérée, `putAway`, fusion de marques, prix unitaire, fusion de synchro.
- Tests de bout en bout Playwright (mobile 390×844 **et** PC 1440×900) : ajout/édition d'un article, +/− avec pas personnalisé, envoi au panier, rangement des courses, tri par enseigne, comparateur, sélecteur de dessin, **aucun débordement horizontal en mobile**, undo.
- Les polices Google échouent en bac à sable : c'est attendu, ne pas conclure à un bug.
- Avant de dire « terminé » : lancer les tests, ouvrir l'appli, regarder une capture PC et une capture mobile.

## 9. Où sont les fichiers

- Racine : seulement `CLAUDE.md`, `package.json` / `package-lock.json` (npm) et `tsconfig.json` (éditeur).
- `src/` : l'appli. `src/index.html` (page d'entrée, racine Vite), `src/core/` (cœur sans DOM), `src/ui/`, `src/art/`, `src/storage/` (IndexedDB), `src/drive/` (connexion Google, Picker, appels Drive), `src/sync/` (moteur de synchro), `src/pwa/` (service worker), `src/public/` (manifeste, icônes).
- `tests/core/` (Vitest), `tests/e2e/` (Playwright : parcours, stockage, `pwa.spec.ts` hors ligne sur la version construite, `captures.spec.ts` comparaison au pixel avec le prototype).
- `config/` : `vite.config.ts`, `playwright.config.ts`, `tsconfig.core.json` (garde-fou « pas de DOM dans le cœur »), `google.json` (identifiants Google publics : ID client, clé API restreinte, numéro de projet).
- `docs/` : `PROMPT.md` (le cahier des charges), décisions, spike, guide Google, `captures/`.
- `assets/`, `reference/` (prototype V2), `spike/` (page de test Drive, publiée sous `/spike/`).
- Commandes : `npm run dev`, `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e`, `npm run captures`.

## 10. Façon de travailler

- Commits petits, messages en français ou anglais cohérents.
- Pour toute décision qui change le comportement visible ou les données partagées : **demander à Théo** (voir la liste dans docs/PROMPT.md).
- Ne jamais supprimer ou écraser des données du Drive de façon destructive sans passer par le mécanisme de corbeille/tombstone décrit dans docs/PROMPT.md.
