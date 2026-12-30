"""Étape 1 : lit un FBX de Microsoft Rocketbox avec Blender (module bpy) et en garde l'essentiel en .npz.

Usage : python extraire.py <sortie> <fichier.fbx>...
Repère de sortie : x = gauche du personnage, y = haut, z = devant, en mètres.
"""
import sys
from pathlib import Path

import bpy
import numpy as np

# Blender : z en haut, le personnage regarde vers -y.
VERS_JEU = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)


def matrice(m):
    m = np.array(m)
    rot = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
    return VERS_JEU @ rot, VERS_JEU @ m[:3, 3]


def extraire(fbx: Path, sortie: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(fbx))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    mailles = [o for o in bpy.data.objects if o.type == 'MESH']
    os_ = [b.name for b in arm.data.bones if 'Nub' not in b.name]
    d = {'os': np.array(os_)}
    if mailles:
        o = mailles[0]
        me = o.data
        me.calc_loop_triangles()
        mw = np.array(o.matrix_world)
        co = np.array([v.co for v in me.vertices]) @ mw[:3, :3].T + mw[:3, 3]
        no = np.array([c.vector for c in me.corner_normals]) @ np.linalg.inv(mw[:3, :3])
        no /= np.linalg.norm(no, axis=1, keepdims=True)
        uv = np.array([u.uv for u in me.uv_layers[0].data])
        poids = np.zeros((len(co), len(os_)))
        noms = [g.name for g in o.vertex_groups]
        for v in me.vertices:
            for g in v.groups:
                if noms[g.group] in os_:
                    poids[v.index, os_.index(noms[g.group])] += g.weight
        d |= {
            'pos': co @ VERS_JEU.T, 'nor': no @ VERS_JEU.T, 'uv': uv, 'poids': poids,
            'coins': np.array([l.vertex_index for l in me.loops]),
            'tris': np.array([t.loops for t in me.loop_triangles]),
            'mat': np.array([t.material_index for t in me.loop_triangles]),
            'matieres': np.array([m.name for m in me.materials]),
        }
        repos = [matrice(arm.matrix_world @ arm.data.bones[n].matrix_local) for n in os_]
        d |= {'rot': np.array([r for r, _ in repos]), 'orig': np.array([p for _, p in repos])}
    else:
        a, b = map(int, max((x.frame_range for x in bpy.data.actions), key=lambda f: f[1]))
        racine = next((o for o in bpy.data.objects if o.name.startswith('MotionExtraction')), None)
        rot, pos, dep = [], [], []
        for f in range(a, b + 1):
            bpy.context.scene.frame_set(f)
            m = [matrice(arm.matrix_world @ arm.pose.bones[n].matrix) for n in os_]
            rot.append([r for r, _ in m])
            pos.append([p for _, p in m])
            dep.append(VERS_JEU @ np.array(racine.matrix_world)[:3, 3] if racine else np.zeros(3))
        d |= {'rot': np.array(rot, 'f4'), 'pos': np.array(pos, 'f4'), 'deplacement': np.array(dep)}
    np.savez_compressed(sortie / (fbx.name.split('.')[0] + '.npz'), **d)


if __name__ == '__main__':
    dossier = Path(sys.argv[1])
    dossier.mkdir(parents=True, exist_ok=True)
    for chemin in sys.argv[2:]:
        extraire(Path(chemin), dossier)
