# Fabriquer les personnages

Le jeu contient déjà le résultat, dans `src/personnages/donnees`. Ces scripts servent à changer une forme, un accessoire ou un mouvement.

```
pip install bpy numpy scipy pillow meshoptimizer
git clone --depth 1 https://github.com/microsoft/Microsoft-Rocketbox
python extraire.py extraits <les fichiers .fbx cités dans construire.py>
python construire.py extraits Microsoft-Rocketbox ../../src/personnages/donnees
```

1. `extraire.py` lit les fichiers FBX avec Blender et garde sommets, os et mouvements.
2. `construire.py` prépare les pièces (corps, têtes, accessoires), les allège, et adapte les mouvements.
3. `images.py` retire les couleurs d'origine : il ne reste que l'ombrage de la peau, du haut, du bas et des cheveux.
4. `pilote.py` calcule les gestes du joueur : courir, sauter, conduire, monter sur la moto, en descendre.

## Comment une personne est composée

Une personne, c'est un modèle (« marchande », « ecolier »…) et un numéro de tenue. `src/personnages/garderobe.ts` en tire toujours la même personne : corps, tête, accessoires, tissus, teint, corpulence, visage, taille. Changer le numéro change la personne.

- Ajouter un motif : une fonction dans `MOTIFS` de `src/personnages/tissus.ts`, et son nom dans `PAGNES` ou `CHEMISES`.
- Ajouter des couleurs : une ligne dans `GAMMES` ou `UNIS`, même fichier. Rien à reconstruire.
- Ajouter un accessoire : une ligne à `PIECES` dans `construire.py`, puis le proposer dans `garderobe.ts`.

## Budgets

| Élément | Valeur |
|---|---|
| Triangles d'une personne entière | moins de 5 200 de près, moins de 1 250 de loin |
| Os | 29, contre 80 à l'origine |
| Images | 640 x 640, réduites à 384 en qualité basse et moyenne |

## Ce qui est réel ou inventé

Tenues, couleurs et motifs sont inventés, sans photo de référence. À vérifier par des habitants de Lomé : la tenue actuelle des zéms, la façon de nouer le foulard et le pagne, l'uniforme kaki des écoles, le geste pour appeler un zém.
