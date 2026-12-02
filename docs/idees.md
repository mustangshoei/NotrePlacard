# Idées pour plus tard

Hors périmètre pour l'instant (voir `docs/PROMPT.md` §8). Notées pour ne pas les perdre, sans être construites.

## Plus de deux personnes dans un carnet

Question de Théo (2026-12-02) : et si on ajoute d'autres utilisateurs ?

- **Google et Drive : rien à changer.** Chaque nouvelle personne est ajoutée aux « Utilisateurs test » de la console (jusqu'à 100 en mode test), puis rejoint le carnet une fois via le lien d'invitation (stratégie B, `docs/spike-drive.md`).
- **Appli : à adapter.** Le modèle a deux profils fixes (`profiles: {lui, elle}`, `last.by: "lui" | "elle"`), et l'interface aussi (sélecteur Lui / Elle, couleurs, « modifié par Elle »).
- Piste : `profiles: [{id, name, color}]`, avec migration de `lui` / `elle` vers deux entrées de cette liste. Le sélecteur deviendrait une liste, ou un choix fait une fois par appareil.
- Mieux vaut décider **avant** que le carnet soit utilisé pour de vrai : changer le format des données partagées ensuite demande une migration côté Drive.

## Autres

- Notifications quand l'autre ajoute au panier.
- Scan de code-barres pour ajouter au placard.
- Import de tickets de caisse pour remplir le comparateur.
