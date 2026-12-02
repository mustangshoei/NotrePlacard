# Configurer Google pour Le Carnet Commun

Compte : celui de Théo (c'est lui qui « possède » l'appli). Durée : environ 15 min. Gratuit.

## En deux mots

- Pour lire et écrire dans Google Drive, une appli doit être **déclarée chez Google**. Cette déclaration s'appelle un **projet Google Cloud** : c'est la fiche d'identité de l'appli. Elle se trouve dans la **console Google Cloud** (<https://console.cloud.google.com>) et **n'apparaît pas dans Google Drive**. C'est normal.
- **Dans Drive, tu n'as rien à créer.** La page de test, puis l'appli, créeront elles-mêmes leur dossier.
- Le but de ce guide : obtenir **3 valeurs** à coller dans la page de test, puis plus tard dans la config de l'appli :

| Valeur | Ressemble à | Secrète ? |
|---|---|---|
| ID client OAuth (Web) | `1234-abcd….apps.googleusercontent.com` | Non (publique par nature) |
| Clé API (pour le Picker) | `AIza…` | Non, mais **restreinte** à notre site et au Picker |
| Numéro du projet | `123456789012` | Non |

> ⚠️ La console propose aussi un **« code secret du client »** (client secret). L'appli n'en a pas besoin : ne le copie nulle part.

Les libellés de la console changent souvent. Le nom anglais ou l'ancien nom est indiqué entre parenthèses.

---

## 0. Retrouver ton projet

Tu as créé le projet mais tu ne le vois pas ? Dans l'ordre :

1. Ouvre la liste de tous tes projets : <https://console.cloud.google.com/cloud-resource-manager>
2. Regarde l'**avatar en haut à droite** : c'est bien ton compte Gmail ? Si plusieurs comptes Google sont connectés, la console en ouvre parfois un autre. Clique l'avatar pour changer de compte.
3. Juste après la création, le projet peut mettre une minute à apparaître (la cloche 🔔 en haut affiche « Créer le projet » en cours).
4. Clique sur `carnet-commun` pour le **sélectionner**. Son nom s'affiche alors en haut à gauche, à côté du logo « Google Cloud ». Tu peux aussi passer par ce sélecteur → onglet **Tous** (All).

Tous les liens ci-dessous ouvrent la page **du projet sélectionné**. Vérifie à chaque fois que `carnet-commun` est bien affiché en haut.

Si le projet n'existe vraiment pas : <https://console.cloud.google.com/projectcreate> → nom `carnet-commun` → **Créer**.

## 1. Activer les deux API

Ouvre chaque lien et clique **Activer** (Enable). Si le bouton indique **Gérer** (Manage), l'API est déjà activée.

- Google Drive API : <https://console.cloud.google.com/apis/library/drive.googleapis.com>
- Google Picker API : <https://console.cloud.google.com/apis/library/picker.googleapis.com>

## 2. Écran de consentement : ce que Google affiche à la connexion

<https://console.cloud.google.com/auth/overview> → **Commencer** (Get started) :

1. **Informations sur l'application** : nom `Le Carnet Commun`, e-mail d'assistance : le tien.
2. **Audience** : **Externe** (External).
3. **Coordonnées** : ton e-mail → accepte le règlement → **Créer**.

Ensuite :

4. **Audience** : <https://console.cloud.google.com/auth/audience>
   - Le statut doit être **En test** (Testing). Ne clique pas sur « Publier l'application ».
   - Section **Utilisateurs test** → **Add users** → ajoute **vos deux adresses Gmail** (la tienne et celle de la personne avec qui tu partages le carnet) → **Enregistrer**.
5. **Accès aux données** (Data access) : <https://console.cloud.google.com/auth/scopes>
   - **Ajouter ou supprimer des champs d'application** → coche
     `https://www.googleapis.com/auth/drive.file`
     (« … uniquement les fichiers Google Drive que vous utilisez avec cette application »).
     Il n'est pas dans la liste ? Colle-le dans **Ajouter manuellement**.
   - **Mettre à jour** → **Enregistrer**. Il doit apparaître sous **Champs d'application non sensibles**.
   - Ne coche **pas** `…/auth/drive` tout court : celui-là donne accès à tout ton Drive.

## 3. ID client OAuth

<https://console.cloud.google.com/auth/clients> → **Créer un client** (Create client) :

1. **Type d'application** : **Application Web**. Nom : `Carnet web`.
2. **Origines JavaScript autorisées** → **Ajouter un URI**, deux fois :
   - `https://mustangshoei.github.io` (le site sur GitHub Pages ; c'est juste le domaine, **sans** `/NotrePlacard`)
   - `http://localhost:5173` (pour le développement sur le PC)
3. **URI de redirection autorisés** → **Ajouter un URI**, deux fois (connexion sur téléphone, par redirection) :
   - `https://mustangshoei.github.io/NotrePlacard/` (avec le `/` final, cette fois)
   - `http://localhost:5173/`
4. **Créer** → copie l'**ID client** (valeur n° 1).

> Une nouvelle origine peut mettre quelques minutes à être prise en compte. Si la connexion affiche `origin_mismatch`, attends 5 minutes et réessaie.

## 4. Clé API (pour le Picker)

<https://console.cloud.google.com/apis/credentials> → **Créer des identifiants** → **Clé API**. Si une fenêtre propose d'emblée des restrictions, remplis-les ; sinon, ouvre la clé (**Modifier la clé**) :

1. **Restrictions relatives aux applications** : **Sites web**, puis ajoute :
   - `https://mustangshoei.github.io/*`
   - `http://localhost:5173/*`
2. **Restrictions relatives aux API** : **Restreindre la clé** → coche uniquement **Google Picker API**.
3. **Enregistrer** → copie la clé (valeur n° 2).

## 5. Numéro du projet

<https://console.cloud.google.com/iam-admin/settings> → **Numéro du projet** (valeur n° 3).

Il ne contient que des chiffres. Ne le confonds pas avec l'**ID** du projet (`carnet-commun-…`).
Il sert d'« App ID » au Picker : c'est lui qui relie un fichier choisi dans le Picker à notre appli.

## 6. Coller les valeurs dans la page de test

1. Ouvre <https://mustangshoei.github.io/NotrePlacard/spike/> dans ton profil Chrome.
2. Colle les 3 valeurs dans **0 · Réglages et connexion**.
3. Clique **Copier un lien avec ces réglages**, puis ouvre ce lien dans l'autre profil Chrome (ou sur le téléphone) : les réglages s'y remplissent tout seuls.

La suite du test est décrite dans [spike-drive.md](spike-drive.md).

## 7. Bon à savoir sur le mode « En test »

- À la connexion, Google affiche **« Google n'a pas validé cette application »** : clique **Continuer**. C'est normal pour une appli perso en test.
- Seuls les **utilisateurs test** (vos deux adresses) peuvent se connecter.
- En mode test, **l'autorisation expire au bout de 7 jours** : il faudra recliquer « Autoriser » chaque semaine. C'est gênant au quotidien, mais sans importance pour le test.
- Comme `drive.file` est un scope **non sensible**, on devrait pouvoir passer l'appli **en production** sans la vérification lourde des scopes sensibles. À confirmer au moment du déploiement (étape 8 du plan).
