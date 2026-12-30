# Le monde : quartier du Grand Marché

## Repères

- Secteur jouable : 1 000 × 1 120 m, de x = −500 à 500 et de z = −500 à 620, mer comprise.
- 1 unité = 1 mètre. x = est, z = sud, y = haut.
- Origine : 6,1256° N, 1,2254° E.
- Au-delà des barrières rouges et blanches, on ne voit que des silhouettes inventées.

## Ce qui est réel, estimé ou inventé

| Élément | Fiabilité | Source ou raison |
|---|---|---|
| Tracé et noms des rues | Réel | OpenStreetMap |
| Contours des 2 066 bâtiments | Réel, à quelques mètres près | OpenStreetMap, Google Open Buildings, Microsoft, via Overture Maps |
| Position de certains murs | Corrigée | Bâtiments qui mordaient sur une rue, écartés de 2,5 m au plus |
| Boulevard de la République et côte au sud | Réel | OpenStreetMap ; la côte suit le boulevard |
| Largeur de la plage, 120 à 150 m, et ligne d'eau | Estimé | Absentes des données |
| Pirogues, paillotes, cocotiers de plage | Inventé | Inspirés d'une photo du bord de mer |
| Largeur des rues, revêtement quand OSM ne dit rien | Estimé | Selon l'importance de la rue ; sol gris lisse sur la photo de 2017 |
| Grand Marché : emprise | Réel | OpenStreetMap |
| Grand Marché : quatre niveaux, façades | Approximatif | La presse parle de quatre ou cinq niveaux ; aucune image de la façade finale utilisée |
| Cathédrale : emprise, clochers, flèches ajourées, horloge, toit vert, couleurs | Réel dans l'ensemble | Plan OSM et photo de 2017 |
| Cathédrale : mesures exactes, bas de la façade, chevet, parvis | Approximatif | Masqués ou absents sur la photo |
| Couleurs des murs, toits de tôle, parasols délavés | Inspiré du réel | Photos du marché, 2017 et 2019 ; répartis au hasard |
| Hauteur et façade des autres bâtiments | Inventé | Aucune donnée |
| Commerces et enseignes | Inventé | Aucun nom réel n'est repris volontairement |
| Étals, poteaux, arbres, clôtures, nids-de-poule | Inventé | Placés par le code le long des vraies rues |

Photos utilisées : voir `CREDITS.md`.

## Sources écrites

- Goethe-Institut, goethe.de, pages 20808951 et 20808983, sur la cathédrale et les rues anciennes.
- republiquetogolaise.com et howwemadeitinafrica.com, sur la reconstruction du marché.
- Wikipédia, *Sacred Heart Cathedral, Lomé*.

## Chargement par morceaux

La ville est découpée en carrés de 48 m. Ceux à moins de 150 m du joueur sont fabriqués en détail, quelques millisecondes par image, puis libérés plus loin. Au-delà, `lointain.ts` dessine tous les bâtiments en blocs simples et les arbres en silhouettes, en trois appels de dessin.

## La vie dans les rues

Tout est inventé. Loin du marché, on trouve des kiosques, des buvettes, du linge qui sèche, des couturiers et des foyers de cuisine. Des gens sont assis sur les bancs et aux terrasses, debout sur le pas des portes, ou travaillent près des pirogues. Des poules et des chèvres vivent dans les rues calmes et s'écartent devant la moto (`animaux.ts`).

## Contre la répétition

- Six familles de bâtiments : boutiques, maisons à galerie, bureaux, entrepôts, maisons basses, chantiers.
- 48 enseignes et 16 petits panneaux, distribués sans doublon entre voisins.
- 14 sortes d'étals, 19 sortes d'objets de rue, six genres de clôtures.
- Taches et poussière des murs posées selon la position, donc jamais identiques.

## Refaire le plan

`node outils/preparer-quartier.mjs chemin/vers/quartier.json` produit `src/assets/quartier.json`. Le fichier d'entrée vient du dossier de ressources du projet.

## À observer sur place

Hauteurs et couleurs autour du marché, façade nord du marché, portail et clochers de la cathédrale, vrai revêtement des petites rues.
