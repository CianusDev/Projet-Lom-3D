# Projet Lomé 3D (nom provisoire)

Un jeu 3D dans le navigateur où l'on incarne un conducteur de zémidjan dans un quartier de Lomé.

**État : étape 1, prototype de conduite.** Une moto pilotable dans une rue fictive de 200 m, avec une petite place à chaque bout pour faire demi-tour. Pas encore de son, de circulation ni de mission.

## Lancer le jeu

Il faut Node.js 22 ou plus récent.

```
npm install
npm run dev
```

`npm run dev` affiche aussi une adresse réseau, à ouvrir sur un téléphone connecté au même Wi-Fi.

| Commande | Effet |
|---|---|
| `npm test` | Teste la physique de la moto |
| `npm run build` | Vérifie les types et crée le site dans `dist/` |
| `npm run build:page-unique` | Met tout le jeu dans un seul fichier HTML |

## Commandes

| Action | Clavier | Tactile |
|---|---|---|
| Accélérer | ↑ ou Z | Gaz |
| Freiner, puis reculer | ↓, S ou Espace | Frein |
| Tourner | ← → ou Q D | Glisser le pouce gauche |
| Changer de vue | C | Vue |
| Revenir au départ | R | Départ |

## Organisation du code

| Fichier | Rôle |
|---|---|
| `src/monde/plan.ts` | Dimensions, sols, trous et obstacles ; aucune dépendance à three.js |
| `src/moto/physique.ts` | Physique de la moto ; tous les réglages de conduite sont en haut du fichier |
| `src/moto/modele.ts` | Moto et conducteur en 3D |
| `src/monde/` | Rue, bâtiments, textures, lumière |
| `src/camera.ts`, `src/commandes.ts`, `src/qualite.ts` | Vues, clavier et tactile, niveaux de qualité |

Repère : x = est, z = sud, en mètres, comme dans le script de téléchargement OpenStreetMap.

## Choix faits à cette étape

- **Physique maison plutôt que Rapier.** Une seule moto et des murs simples n'ont pas besoin d'un moteur complet, et le jeu reste léger. À revoir quand la circulation arrivera.
- **Aucun fichier importé.** Modèles et textures sont dessinés par le code ; voir `CREDITS.md`.
- **Moto, tenue et enseignes inventées.** Elles seront remplacées par des observations faites sur place.
