# Projet Lomé 3D (nom provisoire)

Un jeu 3D dans le navigateur où l'on incarne un conducteur de zémidjan dans un quartier de Lomé.

**État : monde vivant.** À pied ou à moto, au milieu de la circulation, dans un kilomètre carré du vrai centre de Lomé, du Grand Marché à la plage, avec étals, cycle jour/nuit, pluie et sons de rue. Ce qui est réel ou inventé est détaillé dans [docs/WORLD_LOME.md](docs/WORLD_LOME.md). On prend des clients et on négocie les courses ; pas encore d'histoire.

## Lancer le jeu

Il faut Node.js 22 ou plus récent.

```
npm install
npm run dev
```

`npm run dev` affiche aussi une adresse réseau, à ouvrir sur un téléphone connecté au même Wi-Fi.

| Commande | Effet |
|---|---|
| `npm test` | Teste la moto, la marche, la circulation, les courses et le quartier |
| `npm run build` | Vérifie les types et crée le site dans `dist/` |
| `npm run build:page-unique` | Met tout le jeu dans un seul fichier HTML |

## Commandes

| Action | Clavier | Tactile |
|---|---|---|
| Conduire ou marcher | Z Q S D ou flèches | Pouce gauche, Gaz, Frein |
| Monter sur la moto, en descendre | F ou Entrée | Monter, Descendre |
| Courir, sauter (à pied) | Maj, Espace | Courir, Sauter |
| Freiner, puis reculer (à moto) | S ou Espace | Frein |
| Regarder autour | Souris ; clic pour la capturer | Glisser à droite |
| Annoncer un prix, refuser un client | 1 2 3, X (à l'arrêt près d'un client) | Toucher le prix |
| Grande carte, destination | G, puis clic | Toucher la mini-carte |
| Klaxonner | H | Klaxon |
| Couper le son | M | Son |
| Lancer ou arrêter la pluie | P | Réglages |
| Avancer d'une heure | T | Réglages |
| Changer de vue à moto | C | Vue |
| Revenir au départ | R | Départ |

## Organisation du code

| Fichier | Rôle |
|---|---|
| `outils/preparer-quartier.mjs` | Transforme les données de carte en `src/assets/quartier.json` |
| `src/monde/plan.ts` | Rues, murs, sols, trous et obstacles ; aucune dépendance à three.js |
| `src/monde/monuments.ts` | Grand Marché et cathédrale |
| `src/monde/troncons.ts`, `lointain.ts` | Chargement de la ville par morceaux, et ville vue de loin |
| `src/monde/style.ts`, `facades.ts`, `batiments.ts` | Aspect de chaque bâtiment, façades, toits et clôtures |
| `src/monde/decor.ts`, `objets.ts`, `animaux.ts`, `mer.ts` | Étals, objets de rue, poules, chèvres et oiseaux, mer |
| `src/personnages/peuplement.ts` | Qui se trouve où : étals, clients, groupes, trajets à pied ; aucune dépendance à three.js |
| `src/personnages/index.ts` | Vie des personnages : horaires, marche, écart devant la moto |
| `src/personnages/garderobe.ts` | Tire au sort chaque personne : corps, tête, habits, accessoires, corpulence |
| `src/personnages/tissus.ts` | Motifs de pagne et de chemise, couleurs, teints |
| `src/personnages/foule.ts` | Dessine toute la foule en peu d'appels, animée par la carte graphique |
| `src/personnages/conducteur.ts` | Conducteur dont les mains et les pieds suivent la moto |
| `galerie.html` | Voir chaque personnage de près : `npm run dev`, puis `/galerie.html` |
| `outils/personnages/` | Fabrique les personnages ; voir son README |
| `src/moto/physique.ts` | Physique de la moto ; tous les réglages de conduite sont en haut du fichier |
| `src/moto/moteur.ts` | Régime et boîte de vitesses |
| `src/joueur/joueur.ts` | Passage de la moto à la marche, chocs avec les véhicules |
| `src/joueur/pieton.ts` | Marche, course, saut ; réglages en haut du fichier |
| `src/courses/course.ts` | Règles des courses : prix, négociation, confort, pourboire. Les tarifs sont estimés, à corriger par des habitants |
| `src/courses/client.ts`, `index.ts` | Client qui monte et descend, affichage, argent gardé dans le navigateur |
| `src/circulation/reseau.ts` | Voies, carrefours et itinéraires, déduits des vraies rues |
| `src/circulation/trafic.ts` | Conduite des véhicules ; types et fréquences en haut du fichier |
| `src/circulation/formes.ts`, `rendu.ts`, `sons.ts` | Carrosseries, dessin groupé, moteurs et klaxons |
| `src/interface/carte.ts` | Mini-carte, grande carte, itinéraire |
| `src/son.ts` | Bruit du moteur, klaxon, roulement, chocs |
| `src/sonsRue.ts` | Marché, maquis, vendeur de glaces et nuit, selon l'heure et la position |
| `src/moto/modele.ts` | Moto et conducteur en 3D |
| `src/monde/soleil.ts` | Position réelle du soleil à Lomé, un 15 décembre |
| `src/monde/ambiance.ts` | Ciel, heure, pluie, éclairage de nuit |
| `src/monde/` | Rue, bâtiments, étals, textures, matériaux |
| `src/camera.ts`, `src/commandes.ts`, `src/qualite.ts` | Vues, clavier et tactile, niveaux de qualité |

Repère : x = est, z = sud, en mètres, comme dans le script de téléchargement OpenStreetMap.

## Choix faits à cette étape

- **Physique maison plutôt que Rapier.** Une seule moto et des murs simples n'ont pas besoin d'un moteur complet, et le jeu reste léger. La circulation suit des trajectoires et ses chocs se règlent avec des cercles, donc ce choix tient toujours.
- **Peu de fichiers importés.** Modèles, textures et bruits de la moto sont fabriqués par le code. Seuls les sons de rue sont des enregistrements, limités à un usage non commercial ; voir `CREDITS.md`.
- **Pas de vol de véhicule ni de violence.** Le ton du jeu n'est pas décidé ; seule la moto du joueur se conduit.
- **Types, couleurs et proportions des véhicules estimés.** À corriger par des habitants de Lomé.
- **Moto, tenue et enseignes inventées.** Elles seront remplacées par des observations faites sur place.
