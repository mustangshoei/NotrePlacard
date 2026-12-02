# Spike Drive : ce que `drive.file` permet vraiment à deux

**Statut : mené le 2026-12-02 avec deux vrais comptes. Stratégie B validée par Théo.**

Conditions : compte A sur PC (Firefox 161), compte B sur téléphone Android (Samsung Internet 30, moteur Chrome 143), dossier partagé par l'appli elle-même (A2).

## Pourquoi ce spike

On veut le scope **`drive.file`** (non sensible, pas de vérification lourde) plutôt que `drive` (sensible). Avec `drive.file`, l'appli n'accède qu'aux fichiers **qu'elle a créés pour cet utilisateur** ou que **cet utilisateur a choisis dans le Google Picker**. La documentation Google ne dit rien sur trois points qui décident de toute l'architecture :

1. Choisir un **dossier** dans le Picker donne-t-il accès à ses **enfants** ?
2. Un fichier créé par l'appli chez A est-il accessible à l'appli chez B (après partage) **sans** Picker ? Et l'inverse ?
3. L'API v3 respecte-t-elle une **écriture conditionnelle** (`If-Match`) ? (La page de référence de `files.update` n'en parle pas.)

On mesure donc, avec deux vrais comptes.

## Hypothèses (ce que j'attends)

| # | Hypothèse | Test | Attendu |
|---|---|---|---|
| H1 | Partager le dossier dans Drive ne suffit pas : sans Picker, l'appli chez B ne voit rien | B0 | ❌ (404) |
| H2 | Choisir le **dossier** dans le Picker donne le dossier mais **pas ses enfants** | B1 | ❌ (liste vide ou incomplète) |
| H3 | Choisir **`carnet.json`** dans le Picker (via le lien d'invitation) donne lecture + écriture durables | B6, B3, B4 | ✅ |
| H4 | L'appli chez A **ne voit pas** les fichiers créés par B (même si Drive les affiche à A) | A3a, A4 | ❌ |
| H5 | Un fichier créé par A **après** le Picker de B reste invisible pour l'appli chez B | B7 | ❌ |
| H6 | `If-Match` : ignoré en v3 ? respecté en v2 ? | C1 | incertain |
| H7 | Sans verrou, « relire → fusionner par enregistrement → réécrire » répare les écrasements en un cycle de sondage | C2, C3 | ✅ |
| H8 | Sonder `files.get` (champ `version`) toutes les 10–30 s suffit, en ~100–300 ms, sans rien télécharger | D1 | ✅ |
| H9 | `changes.list` voit les écritures de l'autre sur `carnet.json` | D2 | probable |
| H10 | Le jeton se renouvelle sans fenêtre sur PC | T1 | probable (à revoir sur Android) |

## Mise en place

1. Suis **[google-cloud.md](google-cloud.md)** (≈ 15 min) pour obtenir l'ID client, la clé API et le numéro du projet.
2. La page de test est en ligne : **<https://mustangshoei.github.io/NotrePlacard/spike/>**. Pas de serveur à lancer.
3. Deux comptes sur le même PC : utilise **deux profils Chrome** (icône de profil → Ajouter), chacun connecté à un des deux comptes Google. Évite la navigation privée et **Edge** : sa « prévention du suivi » bloque déjà le stockage d'`apis.google.com` (vu en test), ce qui peut casser le Picker.
4. Dans le profil A : colle les 3 valeurs dans « Réglages », puis **Copier un lien avec ces réglages** et ouvre ce lien dans le profil B. Le lien d'invitation (A1) contient lui aussi les réglages. Dans chaque profil, choisis ensuite le rôle (A ou B).

En local (facultatif, pour modifier la page) : `python -m http.server 5173 --bind 127.0.0.1 --directory spike`, puis <http://localhost:5173> (pas `127.0.0.1` : l'origine déclarée est `localhost`).

## Protocole (respecte l'ordre : un accès accordé ne se reprend pas)

**Compte A**
1. **T0** se connecter.
2. **A1** créer le carnet de test → copie le **lien d'invitation**.
3. **A2** partager avec B (ou à la main dans Drive : dossier → Partager → B en « Éditeur »).
4. Envoie le lien d'invitation à B (ou colle-le toi-même dans l'autre profil).

**Compte B**
5. Ouvre le lien d'invitation (ou colle-le dans « Lien d'invitation reçu de A »), puis **T0**.
6. **B0** (avant tout Picker !) → **B1** (dossier seul) → **B6** (carnet.json via le lien) → **B2** (photos/a-1.jpg) → **B3** → **B4** → **B5**.

**Compte A**
7. **A3** → **A4** → **A5**.

**Compte B**
8. **B7**.

**Les deux**
9. **C1** et **C2** : un seul des deux suffit.
10. **C3** : cliquez **tous les deux dans la même minute, avant la seconde 40**. Les deux pages doivent afficher la même heure prévue. Attendez ~1 min 30.
11. **D1** chez A, puis **B4** chez B (deux ou trois fois, espacées), puis arrête D1 chez A. Refaites dans l'autre sens si vous avez le temps.
12. **D2** : « Démarrer » chez A, **B4** chez B, « lire » chez A.
13. **T1** : idéalement plus d'une heure après T0 (jeton expiré). Note si une fenêtre s'est ouverte.
14. Chacun clique **Copier le rapport** et le colle à Claude.

Optionnel, mais utile : refaire T0, B6, B4 et T1 **sur le téléphone Android**, dans Chrome. Envoie-toi le lien de réglages (ou le lien d'invitation) et ouvre-le sur le téléphone : même adresse, rien à retaper. Comme la cible est Android seulement, le risque iPhone/Safari (cookies tiers bloqués, connexion dans une PWA installée) ne nous concerne pas.

## Règle de décision

- **H2, H4 et H5 démenties** (enfants et nouveaux fichiers visibles des deux côtés) → **Stratégie A** : l'arborescence prévue (`photos/`, `illustrations/`, `historique/`) est tenable.
- Sinon, **H3 confirmée** → **Stratégie B** : un petit nombre de fichiers **fixes**, créés une fois par celui qui crée le carnet, choisis une fois par l'autre via le lien d'invitation (Picker pré-filtré sur leurs ID). Proposition :
  - `carnet.json` : les données (petit, réécrit à chaque synchro) ;
  - `photos.json` : les miniatures 240 px par id d'article (réécrit seulement quand une photo change) ;
  - les SVG ajoutés par vous deux, dans `carnet.json` (ou un `illustrations.json` s'ils grossissent) ;
  - les dossiers `photos/`, `illustrations/` et `historique/` deviennent des **copies de confort** visibles dans Drive, jamais relues par l'appli.
- **H3 démentie** → **Stratégie C** (scope `drive` complet, en mode test), avec ses limites : autorisation à renouveler tous les 7 jours, avertissement d'appli non vérifiée.
- **Concurrence** : si `If-Match` est respecté (H6), on l'utilise. Sinon, la fusion par enregistrement suffit (H7) : chaque appareil garde sa copie locale, compare après chaque sondage et réécrit si l'autre a écrasé ses changements. Les suppressions passent par des tombstones pour ne jamais « ressusciter » un article.

## Résultats

| # | Résultat | Mesure |
|---|---|---|
| H1 | ✅ confirmée | B0 : dossier, carnet.json, photos, SVG → tous **404** sans Picker, alors que Drive les montre à B. |
| H2 | ✅ confirmée | B1 : après choix du dossier seul, **0 enfant visible**, carnet.json toujours 404. |
| H3 | ✅ confirmée | B6 : carnet.json choisi via le lien (Picker pré-filtré) → lisible, `canEdit` vrai ; B4 : écriture OK. Le Picker fonctionne sur le téléphone. |
| H4 | ✅ confirmée | A4 : modifier le fichier créé par B → **404**. (A3 n'a pas été enregistré.) |
| H5 | ✅ confirmée | B7 : `a-2.jpg`, créée par A après le Picker de B, **invisible** pour B. B ne voit que carnet.json et ses propres fichiers. |
| H6 | ✅ comme prévu | C1 : v3 **ignore** `If-Match` (valeur bidon → 200, pas d'ETag lisible) ; v2 le **respecte** (frais → 200, périmé → **412**). |
| H7 | ✅ confirmée | C2 : changement distant repéré avant écriture, les deux appareils gardent leurs données. C3 (course réelle, même seconde) : les deux enregistrements présents, 1 réparation faite chez A. |
| H8 | ✅ confirmée | D1 : écriture de l'autre repérée en ≤ 1 s, ~510 ms par sondage (plus que les 100–300 ms prévus), rien téléchargé. |
| H9 | ❌ démentie (ou mal mesurée) | D2 : `changes.list` n'a rien rendu. Le sondage de D1 suffit : on s'en passe. |
| H10 | ❌ démentie (Firefox PC) | T1 : jeton renouvelé avec `prompt` vide en 6,5 s, mais **une fenêtre s'est ouverte**. Le modèle « jeton » de Google ouvre toujours une fenêtre, et un navigateur ne l'autorise qu'après un geste de l'utilisateur. Non testé sur le téléphone. |

À noter aussi : B5 montre que B peut **créer** des fichiers dans le dossier de A, mais que l'appli chez A ne pourra jamais les lire (H4). B2 (multi-sélection) n'a pas été enregistré. Il est sans enjeu après H2/H5.

## Stratégie retenue

**B : un petit nombre de fichiers fixes.** Validée par Théo le 2026-12-02.

1. **Créer le carnet** (une seule fois, par l'un des deux) : l'appli crée le dossier `Le Carnet Commun`, puis dedans `carnet.json` et `photos.json`. Elle les partage elle-même en écriture avec l'autre (A2 l'a prouvé), et affiche un **lien d'invitation** contenant leurs ID.
2. **Rejoindre le carnet** (une seule fois, par l'autre) : le lien ouvre le Picker **pré-filtré sur ces deux fichiers**. Un toucher sur « Sélectionner », et l'accès est acquis pour de bon.
3. **Ensuite, plus jamais de nouveau fichier partagé.** Tout ce qui doit être vu des deux vit dans ces deux fichiers :
   - `carnet.json` : stock, courses, listes, envies, magasins, prix, préférences, et les SVG importés ;
   - `photos.json` : miniatures 240 px en JPEG/base64, par id d'article, réécrit seulement quand une photo change. S'il grossit trop, on le découpe en quelques fichiers fixes créés d'avance (`photos-1.json`…), jamais à la demande.
   - Les copies de confort visibles dans Drive (`photos/`, `historique/`) restent possibles, mais l'appli ne les relit jamais.
4. **Synchro** : local d'abord (IndexedDB), sondage de la `version` de `carnet.json` toutes les 10–30 s (et au retour au premier plan), puis relire → fusionner par enregistrement (le plus récent gagne, tombstones pour les suppressions) → réécrire.
5. **Écrasements** : écriture conditionnelle via l'**API v2** (`If-Match` → 412, puis on refusionne et on réessaie). La fusion de H7 reste le filet de sécurité si v2 disparaît un jour.
6. **Jeton (H10)** : il dure 1 h et ne se renouvelle pas en silence. L'appli marche hors ligne quoi qu'il arrive. Quand le jeton a expiré, elle le renouvelle au **premier geste** de l'utilisateur (une fenêtre Google s'ouvre et se referme seule), ou affiche un discret « Toucher pour synchroniser ». Jamais de fenêtre sans geste.
7. **Si le lien d'invitation se perd** : « Rejoindre » peut aussi ouvrir le Picker non filtré, avec la consigne « choisis carnet.json et photos.json dans le dossier Le Carnet Commun ».
