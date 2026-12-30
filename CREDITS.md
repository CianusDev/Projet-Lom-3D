# Crédits

À compléter à chaque élément importé : nom, auteur, lien, licence.

## Bibliothèques incluses dans le jeu

| Nom | Auteur | Lien | Licence |
|---|---|---|---|
| three.js | three.js authors | https://threejs.org | MIT |

## Sons

Auteur : Colin Verot, [Field recordings in Togo](https://www.verot.net/field_recordings_togo.htm). Licence : [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/deed.fr), donc crédit visible, pas d'usage commercial, et partage des extraits sous la même licence.
Modifications : extraits découpés, passés en mono, mis à niveau et mélangés dans le jeu.

| Fichier | Enregistrement d'origine | Passage |
|---|---|---|
| `marche-1.mp3` | [Inside the Market, Agoè-Nyivé, Togo](https://www.verot.net/res/mp3s/150212___Inside_the_Market_Agoe_Nyive_Togo.mp3) | 107,25 s, durée 28 s |
| `marche-2.mp3` | le même | 184 s, durée 28 s |
| `nuit.mp3` | [Night in Lome, Togo](https://www.verot.net/res/mp3s/110102___Night_in_Lome_Togo.mp3) | 240 s, durée 28 s |
| `maquis.mp3` | [Restaurant in Lome, Togo](https://www.verot.net/res/mp3s/110106___Restaurant_in_Lome_Togo.mp3) | 75,25 s, durée 28 s |
| `mer.mp3` | [Ocean in Lome, Togo (5 meters)](https://www.verot.net/res/mp3s/110111___Ocean_in_Lome_Togo__5_meters_.mp3) | 60 s, durée 28 s |
| `fan-milk.mp3` | [Fan Milk Call in Lome, Togo, part 2](https://www.verot.net/res/mp3s/110111___Fan_Milk_Call_in_Lome_Togo_part_2.mp3) | 19,1 s, durée 1,82 s |

## Images, modèles et données

| Fichier | Contenu | Auteurs | Licence |
|---|---|---|---|
| `src/assets/quartier.json` | Rues et contours de bâtiments, positions en partie corrigées | © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://overturemaps.org), Google Open Buildings (CC BY 4.0), Microsoft (ODbL) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |

Ce fichier dérivé reste sous ODbL : toute version modifiée doit être partagée sous la même licence. Aucune photo n'est incluse dans le jeu. Le décor, la moto, leurs textures, le bruit du moteur, le klaxon et la pluie sont produits par le code du projet, et les noms des enseignes sont inventés.

### Photos de référence

Regardées pour modeler le quartier, sans en reprendre l'image.

| Photo | Auteur | Licence | A servi pour |
|---|---|---|---|
| [Lomé Grand Marché with the Cathédrale du Sacré Coeur](https://commons.wikimedia.org/wiki/File:Lom%C3%A9_Grand_March%C3%A9_with_the_Cath%C3%A9drale_du_Sacr%C3%A9_Coeur_%2833592985581%29.jpg) | Dan Sloan | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) | Cathédrale, vêtements pendus, auvent de béton, sol |
| [Lomé Grand Market in full swing](https://commons.wikimedia.org/wiki/File:Lom%C3%A9_Grand_Market_in_full_swing.jpg) | Francisco Anzola | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Parasols, toits de tôle, couleurs des murs |
| [Cathedral and marketgoers](https://commons.wikimedia.org/wiki/File:Cathedral_and_marketgoers_%2832566714347%29.jpg) | Francisco Anzola | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Façade de la cathédrale, parasols |
| [Street Houphouet Boigny](https://commons.wikimedia.org/wiki/File:Street_Houphouet_Boigny_-_panoramio.jpg) | Milos58 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Brume, chantier en béton, bidons jaunes, motos garées |
| [Zemidjan à Lomé, Togo](https://commons.wikimedia.org/wiki/File:Zemidjan_%C3%A0_Lom%C3%A9,_Togo.jpg) | Rtemanou | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Boulevard du bord de mer, palmiers, bordures |
| [Aboukey photo7](https://commons.wikimedia.org/wiki/File:Aboukey_photo7.jpg) | Aboukey | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Immeubles en béton brut |

## Personnages

Maillages, visages et mouvements : [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), © 2020 Microsoft, licence [MIT](src/personnages/donnees/LICENCE.md).

| Élément | Avatars ou animations d'origine |
|---|---|
| Hommes | Male_Adult_01, 08, 09, 11, 12, 14 et 15, Construction_Male_03, Wood_Male_01, Business_Male_05, Sports_Male_02 |
| Femmes | Female_Party_02, Female_Adult_08, 11 et 17, Business_Female_01, Medical_Female_01, Pilot_Female_02 |
| Enfants | Male_Child_02, Female_Child_02 |
| Mouvements | marches, courses, attentes, discussions, rires, téléphone, danse, positions assises et accroupies, dans `Assets/Animations` |

Modifications : modèles allégés et recomposés, couleurs d'origine retirées, tissus et teints calculés par le jeu, motifs dessinés par le code, ajout de pagnes, foulards, chapeaux, sacs, bassines, plateaux, casque et chariot. Les gestes de vente, de portage, de conduite, de saut, de montée sur la moto et d'appel d'un zém sont ajoutés par le code.
