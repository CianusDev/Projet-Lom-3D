# Fabriquer les personnages

Le jeu contient déjà le résultat, dans `src/personnages/donnees`. Ces scripts servent à changer une tenue, un modèle ou un mouvement.

```
pip install bpy numpy scipy pillow meshoptimizer
git clone --depth 1 https://github.com/microsoft/Microsoft-Rocketbox
python extraire.py extraits <les fichiers .fbx cités dans construire.py>
python construire.py extraits Microsoft-Rocketbox ../../src/personnages/donnees
```

1. `extraire.py` lit les fichiers FBX avec Blender et garde sommets, os et mouvements.
2. `construire.py` recompose les corps, ajoute pagnes, foulards et accessoires, repeint les habits, allège, puis écrit tout.
3. `motifs.py` dessine les tissus.

Pour ajouter une tenue, ajoute une ligne à `TENUES` dans `construire.py`. Pour ajouter un modèle, ajoute une ligne à `MODELES`.

## Budgets

| Élément | Valeur |
|---|---|
| Triangles, de près puis de loin | 3 000 et 750 (conducteur : 5 200) |
| Os | 29, contre 80 à l'origine |
| Tenue | une image 1024 x 1024, réduite à 512 en qualité basse et moyenne |

## Ce qui est réel ou inventé

Tenues, couleurs et motifs sont inventés, sans photo de référence. À vérifier par des habitants de Lomé : la tenue actuelle des zéms, la façon de nouer le foulard et le pagne, le geste pour appeler un zém.
