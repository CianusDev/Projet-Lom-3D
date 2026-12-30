"""Étape 2 : prépare les pièces des personnages à partir des .npz de extraire.py.

Usage : python construire.py <dossier .npz> <dépôt Rocketbox> <src/personnages/donnees>
Sorties : personnages.bin (maillages et animations), personnages.json (sommaire), peau-<nom>.webp.

Un personnage est un assemblage de pièces : un corps, une tête, des accessoires. Toutes les pièces d'un
même groupe (h homme, f femme, g garçon, p petite fille) suivent le même squelette. Les couleurs et les
tissus ne sont pas ici : les images ne portent que l'ombrage et disent où est la peau, le haut, le bas.
"""
import ctypes
import json
import sys
from pathlib import Path

import meshoptimizer as mo
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

import images
import pilote

# Le paquet Python ne déclare pas les types de cette fonction : sans eux, l'appel échoue.
_f, _t = ctypes.POINTER(ctypes.c_float), ctypes.c_size_t
_u = ctypes.POINTER(ctypes.c_uint)
_s = mo.simplifier.lib.meshopt_simplifyWithAttributes
_s.argtypes = [_u, _u, _t, _f, _t, _t, _f, _t, _f, _t, ctypes.POINTER(ctypes.c_ubyte), _t, ctypes.c_float, ctypes.c_uint, _f]
_s.restype = _t

EX, DEPOT, SORTIE = map(Path, sys.argv[1:4])

# --- Squelette réduit : 28 os au lieu de 80, plus une racine immobile pour ce qui est poussé. Le visage suit la tête, les quatre doigts bougent ensemble.
OS = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']
for c in 'LR':
    OS += [f'{c} {n}' for n in ('Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Finger0', 'Finger2', 'Finger21')]
for c in 'LR':
    OS += [f'{c} {n}' for n in ('Thigh', 'Calf', 'Foot', 'Toe0')]
OS += ['Racine']
PARENT = {'Racine': None, 'Pelvis': None, 'Spine': 'Pelvis', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
for c in 'LR':
    PARENT |= {f'{c} Clavicle': 'Neck', f'{c} UpperArm': f'{c} Clavicle', f'{c} Forearm': f'{c} UpperArm', f'{c} Hand': f'{c} Forearm',
               f'{c} Finger0': f'{c} Hand', f'{c} Finger2': f'{c} Hand', f'{c} Finger21': f'{c} Finger2',
               f'{c} Thigh': 'Pelvis', f'{c} Calf': f'{c} Thigh', f'{c} Foot': f'{c} Calf', f'{c} Toe0': f'{c} Foot'}
I = {n: i for i, n in enumerate(OS)}


def os_garde(nom):
    n = nom[6:] if nom.startswith('Bip') else nom
    if n in I:
        return I[n]
    if 'Finger' in n:
        c, d = n[0], n.split('Finger')[1]
        return I[f'{c} Finger0' if d[0] == '0' else f'{c} Finger21' if len(d) > 1 else f'{c} Finger2']
    return I['Head']


# --- Matières. Chaque sommet dit la sienne : troisième valeur de ses coordonnées de texture.
# CORPS et TETE lisent l'image de la pièce ; PAGNE, FOULARD et ACCESSOIRE sont des tissus ; UNI garde la couleur du sommet.
CORPS, TETE, PAGNE, FOULARD, UNI, ACCESSOIRE = range(6)


def vers_atlas(uv, matiere):
    return np.stack([np.clip(uv[:, 0], 0, 1), 1 - np.clip(uv[:, 1], 0, 1), np.full(len(uv), float(matiere))], 1)


class Maille:
    """Triangles non indexés ; la soudure se fait à la fin."""

    def __init__(self):
        self.p, self.n, self.t, self.c, self.w = [], [], [], [], []

    def ajouter(self, p, n, t, w, c=(1, 1, 1)):
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        self.p.append(p), self.n.append(n), self.t.append(t), self.w.append(w)
        self.c.append(np.broadcast_to(np.asarray(c, float), p.shape).copy())

    def tout(self):
        return [np.concatenate(x) for x in (self.p, self.n, self.t, self.c, self.w)]


def poids_os(n, *noms):
    w = np.zeros((n, len(OS)))
    for nom, val in noms:
        w[:, I[nom]] += val
    return w


def lire(nom):
    d = dict(np.load(EX / f'{nom}.npz'))
    w = np.zeros((len(d['pos']), len(OS)))
    for i, n in enumerate(d['os']):
        w[:, os_garde(str(n))] += d['poids'][:, i]
    w[w.sum(1) == 0, I['Head']] = 1  # quelques sommets de cheveux n'ont aucun poids
    d['w'] = w / w.sum(1, keepdims=True)
    return d


def morceau(d, partie):
    """Triangles d'une matière (body ou head), sommets dépliés."""
    k = [i for i, m in enumerate(d['matieres']) if str(m).endswith(partie)][0]
    coins = d['tris'][d['mat'] == k].reshape(-1)
    s = d['coins'][coins]
    return d['pos'][s], d['nor'][coins], d['uv'][coins], d['w'][s]


def garder(m, masque):
    """masque : un booléen par triangle."""
    g = np.repeat(masque, 3)
    return tuple(x[g] for x in m)


# --- Formes ajoutées.
def grille(P, uv, boucle=False):
    """Surface P[i, j] ; renvoie triangles dépliés, normales lisses vers l'extérieur."""
    a, b = P.shape[:2]
    if boucle:  # la dernière colonne répète la première
        du = np.roll(P[:, :-1], -1, 1) - np.roll(P[:, :-1], 1, 1)
        du = np.concatenate([du, du[:, :1]], 1)
    else:
        du = np.gradient(P, axis=1)
    N = np.cross(du, np.gradient(P, axis=0))
    i, j = [x.ravel() for x in np.meshgrid(range(a - 1), range(b - 1), indexing='ij')]
    q = lambda di, dj: (i + di) * b + j + dj
    idx = np.stack([q(0, 0), q(1, 0), q(0, 1), q(0, 1), q(1, 0), q(1, 1)], 1).ravel()
    return P.reshape(-1, 3)[idx], N.reshape(-1, 3)[idx], uv.reshape(-1, uv.shape[-1])[idx], idx


def tourner_dehors(p, n, centre):
    """Oriente les triangles et les normales vers l'extérieur de `centre`."""
    if np.mean(np.sum(n * (p - centre), 1)) < 0:
        n = -n
    f = np.cross(p[1::3] - p[::3], p[2::3] - p[::3])
    inv = np.sum(f * (n[::3] + n[1::3] + n[2::3]), 1) < 0
    p, n = p.reshape(-1, 3, 3).copy(), n.reshape(-1, 3, 3).copy()
    p[inv], n[inv] = p[inv][:, ::-1], n[inv][:, ::-1]
    return p.reshape(-1, 3), n.reshape(-1, 3), inv


def surface(m, P, uv, w, couleur=(1, 1, 1), centre=None, boucle=True):
    p, n, t, idx = grille(P, uv, boucle)
    p, n, inv = tourner_dehors(p, n, P.reshape(-1, 3).mean(0) if centre is None else np.asarray(centre))
    t = t.reshape(-1, 3, 3).copy()
    w = (w.reshape(-1, len(OS))[idx] if w.ndim > 1 else np.broadcast_to(w, (len(p), len(OS)))).reshape(-1, 3, len(OS)).copy()
    t[inv], w[inv] = t[inv][:, ::-1], w[inv][:, ::-1]
    m.ajouter(p, n, t.reshape(-1, 3), w.reshape(-1, len(OS)), couleur)


def uv_zone(a, b, matiere, u0=0., u1=1., v0=0., v1=1.):
    j, i = np.meshgrid(np.linspace(u0, u1, b), np.linspace(v0, v1, a))
    return np.stack([j, i, np.full(j.shape, float(matiere))], 2)


BLANC_UV = np.array([0.5, 0.5, UNI])


def plat(forme, matiere):
    return np.broadcast_to(np.array([0.5, 0.5, matiere]), forme + (3,))


def revolution(m, profil, centre, os_, couleur, seg=14, ex=1.0, ez=1.0, incline=0.0, matiere=UNI):
    """Objet tourné, couleur unie. profil : [(rayon, hauteur)]."""
    a = np.linspace(0, 2 * np.pi, seg + 1)
    profil = [(max(r, 1e-3), y) for r, y in profil]  # un rayon nul n'aurait pas de normale
    P = np.array([[(r * np.cos(t) * ex, y, r * np.sin(t) * ez) for t in a] for r, y in profil])
    c, s = np.cos(incline), np.sin(incline)
    P = P @ np.array([[1, 0, 0], [0, c, s], [0, -s, c]]) + centre
    uv = uv_zone(*P.shape[:2], matiere)
    surface(m, P, uv, poids_os(1, (os_, 1))[0], couleur)


def boule(m, centre, r, os_, couleur, seg=8, etages=5, e=(1, 1, 1), matiere=UNI):
    t = np.linspace(0, np.pi, etages)
    revolution(m, [(r * np.sin(x), -r * np.cos(x) * e[1]) for x in t], centre, os_, couleur, seg, e[0], e[2], 0.0, matiere)


def lisse(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def jupe(m, corps, haut, bas, marge=0.008, ampleur=0.02, zone=PAGNE, plis=0.004, fente=0.0):
    """Pagne noué autour des jambes : enveloppe du corps, qui suit les deux jambes à la fois."""
    q = corps.reshape(-1, 3, 3)  # points ajoutés sur les arêtes : certains corps ont peu de sommets aux jambes
    p = np.concatenate([corps] + [q[:, i] * (1 - t) + q[:, (i + 1) % 3] * t for i in range(3) for t in (0.25, 0.5, 0.75)])
    A, H = 29, 13
    ang = np.linspace(0, 2 * np.pi, A)
    cz = -0.02
    rayons = []
    for y in np.linspace(haut, bas, H):
        t = p[(np.abs(p[:, 1] - max(y, 0.42)) < (0.018 if y > 0.98 else 0.045)) & (np.abs(p[:, 0]) < 0.24)]
        d = np.stack([np.sin(ang), np.cos(ang)], 1)
        support = (t[:, [0, 2]] - [0, cz]) @ d.T
        # Enveloppe convexe : fonction d'appui, puis rayon correspondant.
        h = support.max(0) + marge
        den = np.cos(ang[:, None] - ang[None, :])
        ray = np.where(den > 0.05, h[None, :] / np.maximum(den, 0.05), 9).min(1)
        rayons.append(ray)
    R = np.array(rayons)
    # Le tissu tombe des hanches : il ne se resserre presque pas ensuite.
    for i in range(1, H):
        R[i] = np.maximum(R[i], R[i - 1] * 0.975)
    R = gaussian_filter(R, (0.8, 0.8), mode=('nearest', 'wrap'))
    k = np.linspace(0, 1, H)[:, None]
    R = R + ampleur * k + plis * k * np.cos(ang * 9 + 0.6) * 2
    ys = np.linspace(haut, bas, H)[:, None] * np.ones(A)
    P = np.stack([R * np.sin(ang), ys, R * np.cos(ang) + cz], 2)
    P[:, -1] = P[:, 0]
    w = np.zeros((H, A, len(OS)))
    g = lisse(-0.11, 0.11, P[..., 0])
    cu = lisse(haut - 0.08, haut - 0.32, ys)
    mo_ = 0.72 * lisse(0.62, 0.36, ys)
    for cote, part in (('L', g), ('R', 1 - g)):
        w[..., I[f'{cote} Thigh']] = cu * (1 - mo_) * part
        w[..., I[f'{cote} Calf']] = cu * mo_ * part
    w[..., I['Pelvis']] = 1 - cu
    surface(m, P, uv_zone(H, A, zone), w)
    # Bord roulé à la taille, là où le pagne est noué.
    a = np.linspace(0, 2 * np.pi, A)
    B = np.array([[(np.sin(t) * (R[0, j] + dr), haut + dy + 0.006 * np.sin(3 * t), np.cos(t) * (R[0, j] + dr) + cz) for j, t in enumerate(a)]
                  for dr, dy in ((-0.012, 0.012), (0.008, 0.012), (0.014, -0.004), (0.004, -0.02))])
    surface(m, B, uv_zone(4, A, zone, v0=0.0, v1=0.06), poids_os(1, ('Pelvis', 1))[0])


def foulard(m, tete_p, noeud):
    """Foulard noué. Renvoie un test « ce point est caché dessous »."""
    c = np.array([0, 1.600, -0.055])
    E, S = 11, 25
    a = np.linspace(0, 2 * np.pi, S)
    crane = tete_p[(tete_p[:, 1] > 1.60)]
    P = np.zeros((E, S, 3))
    for i, f in enumerate(np.linspace(0, 1, E)):
        for j, t in enumerate(a):
            # Le bord passe au-dessus du front et des oreilles, et descend sur la nuque.
            bord = 0.12 + 0.34 * np.cos(t) + 0.02 * np.cos(2 * t)
            el = np.pi / 2 - f * (np.pi / 2 - bord)
            d = np.array([np.sin(t) * np.cos(el), np.sin(el), np.cos(t) * np.cos(el)])
            r = min(0.155, max(0.098, np.max((crane - c) @ d) + 0.008))
            pli = 0.004 * np.sin(el * 16 + 2.2 * np.sin(t)) * np.sin(f * np.pi)
            P[i, j] = c + d * (r + pli + (0.012 if noeud == 'haut' else 0) * np.sin(f * np.pi))
    P[:, -1] = P[:, 0]
    P = np.concatenate([P, (P[-1:] - c) * 0.8 + c + [0, 0.012, 0]])  # bord replié vers la peau
    surface(m, P, uv_zone(E + 1, S, FOULARD, 0, 1, 0, 0.72), poids_os(1, ('Head', 1))[0], centre=c)
    w = poids_os(1, ('Head', 1))[0]
    if noeud == 'haut':
        # Le bout du tissu, ouvert en éventail plissé sur le devant.
        u, v = np.linspace(-1, 1, 15), np.linspace(0, 1, 5)
        Q = np.array([[(np.sin(a_ * 1.25) * (0.014 + 0.115 * b), 1.705 + np.cos(a_ * 1.25) * (0.012 + (0.082 + 0.012 * np.cos(a_ * 9)) * b), 0.070 - 0.045 * b + 0.011 * b * np.sin(a_ * 15)) for a_ in u] for b in v])
        for dz in (0, -0.008):
            surface(m, Q + [0, 0, dz], uv_zone(5, 15, FOULARD, 0, 0.42, 0.7, 1), w, boucle=False, centre=Q.mean((0, 1)) - [0, 0, 0.3 if dz == 0 else -0.3])
        boule_tissu(m, (0, 1.712, 0.068), (0.034, 0.026, 0.022), w)
    else:
        boule_tissu(m, (0, 1.545, -0.165), (0.036, 0.03, 0.03), w)
        for s in (-1, 1):
            boule_tissu(m, (s * 0.035, 1.505, -0.165), (0.018, 0.05, 0.012), w)
    lim = np.array([0.12 + 0.34 * np.cos(t) + 0.02 * np.cos(2 * t) for t in a])

    def cache(p):
        v = p - c
        t = np.arctan2(v[:, 0], v[:, 2]) % (2 * np.pi)
        el = np.arctan2(v[:, 1], np.hypot(v[:, 0], v[:, 2]))
        return el > np.interp(t, a, lim) + 0.10
    return cache


def boule_tissu(m, centre, e, w, zone=FOULARD):
    a, t = np.linspace(0, 2 * np.pi, 11), np.linspace(0.02, np.pi - 0.02, 6)
    P = np.array([[(np.sin(y) * np.cos(x) * e[0], -np.cos(y) * e[1], np.sin(y) * np.sin(x) * e[2]) for x in a] for y in t]) + centre
    P[:, -1] = P[:, 0]
    surface(m, P, uv_zone(6, 11, zone, 0.5, 0.9, 0.76, 0.98), w)


def bassine(m, contenu):
    """Bassine émaillée ou plateau porté sur la tête, avec son coussin de tissu."""
    y = 1.738
    boule_tissu(m, (0, y - 0.005, -0.035), (0.085, 0.024, 0.085), poids_os(1, ('Head', 1))[0])
    c = np.array([0, y + 0.015, -0.035])
    r = np.random.default_rng(4)
    w = poids_os(1, ('Head', 1))[0]

    def tas(couches, rayon, e, couleurs, seg=7):
        i = 0
        for n, ray, h in couches:
            for k in range(n):
                t = 2 * np.pi * (k + h * 3) / n
                boule(m, c + [ray * np.cos(t), h, ray * np.sin(t)], rayon, 'Head', np.array(couleurs[i % len(couleurs)]) * (0.8 + 0.3 * r.random()), seg, 5, e)
                i += 1
    if contenu in ('pains', 'sachets'):  # plateau large et plat
        revolution(m, [(0.0, 0), (0.25, 0.0), (0.27, 0.035), (0.262, 0.04), (0.24, 0.012), (0.0, 0.012)], c, 'Head', (0.62, 0.64, 0.66), 20)
        if contenu == 'pains':
            for h, n in ((0.045, 5), (0.095, 4), (0.14, 3)):
                for k in range(n):
                    boule(m, c + [(k - (n - 1) / 2) * 0.085, h, 0.012 * (k % 2)], 0.04, 'Head', np.array([0.55, 0.27, 0.08]) * (0.85 + 0.25 * r.random()), 7, 5, (1, 0.75, 4.6))
        else:  # eau en sachet
            tas(((9, 0.17, 0.04), (7, 0.11, 0.075), (3, 0.05, 0.1)), 0.06, (1, 0.45, 0.9), [(0.72, 0.84, 0.92), (0.62, 0.78, 0.9)], 6)
        return
    revolution(m, [(0.0, 0), (0.15, 0.0), (0.225, 0.11), (0.245, 0.118), (0.24, 0.126), (0.215, 0.112), (0.19, 0.085)], c, 'Head', (0.90, 0.91, 0.88), 20)
    revolution(m, [(0.2465, 0.114), (0.249, 0.12), (0.243, 0.1275)], c, 'Head', (0.08, 0.16, 0.42), 20)
    if contenu == 'tissus':  # pagnes pliés, en pile
        for k in range(5):
            a = 0.12 * np.sin(k * 2.1)
            for dx in (-0.075, 0.075):
                pave(m, dx, y + 0.13 + k * 0.034, -0.035 + 0.01 * np.cos(k * 3), 0.14, 0.03, 0.22 - 0.015 * k, (1, 1, 1), 'Head', (PAGNE, FOULARD, ACCESSOIRE)[(k + (dx > 0)) % 3])
        return
    vert, orange, rouge = (0.18, 0.36, 0.08), (0.86, 0.42, 0.05), (0.62, 0.06, 0.03)
    if contenu == 'bananes':
        for k in range(11):
            t = 2 * np.pi * k / 11
            q = np.zeros((6, 6, 3))
            for a, x in enumerate(np.linspace(-0.4, 2.2, 6)):
                for b, f in enumerate(np.linspace(0, 2 * np.pi, 6)):
                    ray, cote = 0.12 + (0.075 + 0.018 * np.sin(f)) * np.cos(x), 0.02 * np.cos(f)
                    q[a, b] = [ray * np.cos(t) + cote * np.sin(t), 0.115 + (0.075 + 0.018 * np.sin(f)) * np.sin(x), ray * np.sin(t) - cote * np.cos(t)]
            surface(m, q + c, np.broadcast_to(BLANC_UV, (6, 6, 3)), w, np.array([0.80, 0.60, 0.09]) if k % 3 else np.array(vert) * 1.6)
    elif contenu == 'tomates':
        tas(((11, 0.165, 0.10), (8, 0.11, 0.135), (4, 0.055, 0.165), (1, 0, 0.19)), 0.032, (1, 0.85, 1), [rouge, (0.72, 0.12, 0.04), rouge, (0.5, 0.2, 0.03)], 6)
    else:
        tas(((9, 0.15, 0.10), (6, 0.095, 0.145), (3, 0.045, 0.19)), 0.04, (1, 1, 1), [orange, orange, (0.62, 0.5, 0.08)])
    revolution(m, [(0.205, 0.095), (0.12, 0.10), (0.0, 0.10)], c, 'Head', (0.30, 0.17, 0.06), 14)


def bebe(m, tete):
    """Enfant porté au dos, tenu par un pagne."""
    w = poids_os(1, ('Spine1', 0.6), ('Spine2', 0.4))[0]
    a, t = np.linspace(0, 2 * np.pi, 17), np.linspace(0.02, np.pi - 0.02, 9)
    P = np.array([[(np.sin(y) * np.cos(x) * 0.135, -np.cos(y) * 0.185, np.sin(y) * np.sin(x) * 0.115) for x in a] for y in t]) + [0, 1.155, -0.155]
    P[:, -1] = P[:, 0]
    surface(m, P, uv_zone(9, 17, FOULARD), w)
    p, n, u, _ = tete
    e = 0.66
    rot = np.array([[0.34, 0, 0.94], [0, 1, 0], [-0.94, 0, 0.34]])
    g = (p[:, 1].reshape(-1, 3).min(1) > 1.535)
    p, n, u = (x[np.repeat(g, 3)] for x in (p, n, u))
    q = (p - [0, 1.54, -0.05]) @ rot.T * e + [0.0, 1.315, -0.165]
    m.ajouter(q, n @ rot.T, u, np.broadcast_to(w, (len(q), len(OS))))


def bande_dos(m, corps_p):
    """Le pagne qui tient l'enfant fait le tour du buste, au-dessus de la poitrine."""
    ang = np.linspace(0, 2 * np.pi, 25)
    L = []
    for y in np.linspace(1.24, 1.06, 5):
        t = corps_p[(np.abs(corps_p[:, 1] - y) < 0.03) & (np.abs(corps_p[:, 0]) < 0.19)]
        d = np.stack([np.sin(ang), np.cos(ang)], 1)
        h = ((t[:, [0, 2]] - [0, -0.03]) @ d.T).max(0) + 0.016
        den = np.cos(ang[:, None] - ang[None, :])
        ray = np.where(den > 0.05, h[None] / np.maximum(den, 0.05), 9).min(1)
        L.append(np.stack([ray * np.sin(ang), np.full(25, y), ray * np.cos(ang) - 0.03], 1))
    P = np.array(L)
    P[:, -1] = P[:, 0]
    surface(m, P, uv_zone(5, 25, FOULARD, 0, 1, 0.1, 0.6), poids_os(1, ('Spine1', 0.7), ('Spine2', 0.3))[0])


def casque(m, couleur=(1, 1, 1)):
    c = np.array([0, 1.695, 0.012])
    t = np.linspace(0, 1.72, 9)
    revolution(m, [(0.139 * np.sin(x), 0.139 * np.cos(x)) for x in t] + [(0.128, -0.022)], c, 'Head', couleur, 24, 0.94, 1.08, -0.10, ACCESSOIRE)
    revolution(m, [(0.1405, 0.004), (0.1425, -0.004), (0.1405, -0.02), (0.13, -0.024)], c, 'Head', (0.05, 0.05, 0.055), 24, 0.945, 1.085, -0.10)
    # Casquette du casque, à l'avant.
    a = np.linspace(-1.0, 1.0, 9)
    P = np.array([[(np.sin(x) * (0.128 + 0.055 * k), 1.722 - 0.012 * k - 0.02 * x * x * k, 0.02 + np.cos(x) * (0.14 + 0.05 * k)) for x in a] for k in np.linspace(0, 1, 3)])
    for dy in (0, -0.005):
        surface(m, P + [0, dy, 0], np.broadcast_to(BLANC_UV, (3, 9, 3)), poids_os(1, ('Head', 1))[0], (0.05, 0.05, 0.055), boucle=False, centre=P.mean((0, 1)) - [0, 0.1 if dy == 0 else -0.1, 0])
    for s in (-1, 1):
        a_ = np.array([(s * 0.122, 1.68, 0.02), (s * 0.105, 1.60, 0.03), (s * 0.055, 1.555, 0.065), (0, 1.545, 0.085)])
        P = np.array([[q + [0, 0, d] for d in (-0.007, 0.007)] for q in a_])
        for k in (0.0, 0.002):
            surface(m, P + [s * k, -k, 0], np.broadcast_to(BLANC_UV, (4, 2, 3)), poids_os(1, ('Head', 1))[0], (0.06, 0.06, 0.06), boucle=False, centre=(0, 1.64, 0.02) if k else (s * 0.3, 1.5, 0.02))


def pave(m, x, y, z, l, h, p, couleur, os_='Racine', matiere=UNI):
    c, w = np.array([x, y, z]), poids_os(1, (os_, 1))[0]
    for a in range(3):
        for s in (-1, 1):
            u, v = np.eye(3)[(a + 1) % 3], np.eye(3)[(a + 2) % 3]
            d = np.array([l, h, p]) / 2
            P = np.array([[c + (s * np.eye(3)[a] + i * u + j * v) * d for j in (-1, 1)] for i in (-1, 1)])
            surface(m, P, uv_zone(2, 2, matiere), w, couleur, centre=c, boucle=False)


def chariot(m):
    """Glacière à roulettes poussée par le vendeur. Sans marque."""
    blanc, bleu, noir = (0.9, 0.92, 0.93), (0.05, 0.25, 0.6), (0.04, 0.04, 0.045)
    pave(m, 0, 0.62, 0.92, 0.56, 0.46, 0.72, blanc)
    pave(m, 0, 0.62, 0.92, 0.575, 0.12, 0.735, bleu)
    pave(m, 0, 0.87, 0.92, 0.59, 0.05, 0.75, bleu)
    pave(m, 0, 0.905, 0.80, 0.24, 0.025, 0.24, blanc)
    for s in (-1, 1):
        pave(m, s * 0.25, 0.905, 0.50, 0.025, 0.025, 0.24, noir)
        pave(m, s * 0.25, 0.27, 0.64, 0.03, 0.26, 0.03, noir)
        t = np.linspace(0, 2 * np.pi, 17)
        for r0, r1, y0, coul in ((0.17, 0.13, 0.02, noir), (0.13, 0.0, 0.012, (0.5, 0.52, 0.55))):
            for q in (-1, 1):
                P = np.array([[(s * 0.32 + q * y0, 0.17 + r_ * np.cos(a), 1.02 + r_ * np.sin(a)) for a in t] for r_ in (r0, max(r1, 1e-3))])
                surface(m, P, np.broadcast_to(BLANC_UV, (2, 17, 3)), poids_os(1, ('Racine', 1))[0], coul, centre=(s * 0.32, 0.17, 1.02))
        P = np.array([[(s * 0.32 + q * 0.02, 0.17 + 0.17 * np.cos(a), 1.02 + 0.17 * np.sin(a)) for a in t] for q in (-1, 1)])
        surface(m, P, np.broadcast_to(BLANC_UV, (2, 17, 3)), poids_os(1, ('Racine', 1))[0], noir)
    pave(m, 0, 0.905, 0.385, 0.54, 0.028, 0.028, noir)


def casquette(m, dy=0.0):
    c = np.array([0, 1.70 + dy, 0.012])
    t = np.linspace(0, 1.5, 7)
    revolution(m, [(0.118 * np.sin(x), 0.112 * np.cos(x)) for x in t], c, 'Head', (1, 1, 1), 20, 0.95, 1.1, -0.12, ACCESSOIRE)
    boule(m, c + [0, 0.110, -0.013], 0.014, 'Head', (0.8,) * 3, 7, 4, (1, 0.6, 1), ACCESSOIRE)
    a = np.linspace(-1.0, 1.0, 7)
    P = np.array([[(np.sin(x) * (0.105 + 0.02 * k), 1.736 + dy - 0.018 * k - 0.022 * x * x, 0.02 + np.cos(x) * (0.108 + 0.080 * k)) for x in a] for k in np.linspace(0, 1, 3)])
    for d in (0, -0.004):
        surface(m, P + [0, d, 0], uv_zone(3, 7, ACCESSOIRE), poids_os(1, ('Head', 1))[0], (0.75,) * 3, boucle=False, centre=P.mean((0, 1)) - [0, 0.1 if d == 0 else -0.1, 0])


def calotte(m):
    """Bonnet brodé, porté avec un boubou ou une chemise."""
    c = np.array([0, 1.72, 0.004])
    revolution(m, [(0.108, -0.012), (0.112, 0.0), (0.110, 0.045), (0.104, 0.076), (0.092, 0.088), (0.0, 0.094)], c, 'Head', (1, 1, 1), 18, 0.95, 1.12, -0.10, ACCESSOIRE)
    revolution(m, [(0.1135, -0.006), (0.1155, 0.002), (0.1135, 0.010)], c, 'Head', (0.55,) * 3, 18, 0.95, 1.12, -0.10, ACCESSOIRE)


def paille(m, dy=0.0):
    """Chapeau de paille à large bord."""
    c, p = np.array([0, 1.715 + dy, 0.0]), (0.72, 0.52, 0.25)
    revolution(m, [(0.215, -0.022), (0.17, 0.0), (0.112, 0.004), (0.108, 0.06), (0.09, 0.10), (0.0, 0.108)], c, 'Head', p, 18, 0.97, 1.08, -0.08)
    revolution(m, [(0.112, -0.004), (0.17, -0.006), (0.2155, -0.026)], c, 'Head', tuple(0.7 * x for x in p), 18, 0.97, 1.08, -0.08)
    revolution(m, [(0.1125, 0.004), (0.1135, 0.015), (0.110, 0.03)], c, 'Head', (1, 1, 1), 18, 0.97, 1.08, -0.08, ACCESSOIRE)


def lunettes(m, oeil):
    x, y, z = oeil
    w, noir = poids_os(1, ('Head', 1))[0], (0.03, 0.03, 0.035)
    for s in (-1, 1):
        a = np.linspace(0, 2 * np.pi, 11)
        P = np.array([[(s * (x + 0.002) + r * 0.027 * np.cos(t), y - 0.002 + r * 0.021 * np.sin(t), z + 0.027 - 0.10 * abs(s * (x + 0.002) + r * 0.027 * np.cos(t)) ** 1.3) for t in a] for r in (0.02, 1)])
        surface(m, P, np.broadcast_to(BLANC_UV, (2, 11, 3)), w, noir, centre=(0, y, z - 0.2))
        B = np.array([[(s * (0.056 + 0.017 * k), y + 0.006 + e, z + 0.021 - 0.105 * k) for k in np.linspace(0, 1, 4)] for e in (-0.003, 0.003)])
        surface(m, B, np.broadcast_to(BLANC_UV, (2, 4, 3)), w, noir, centre=(0, y, z - 0.06), boucle=False)
    P = np.array([[(e, y + 0.004 + f, z + 0.028) for e in (-0.012, 0, 0.012)] for f in (-0.0025, 0.0025)])
    surface(m, P, np.broadcast_to(BLANC_UV, (2, 3, 3)), w, noir, centre=(0, y, z - 0.2), boucle=False)


def bloc(m, centre, e, w, matiere=ACCESSOIRE, couleur=(1, 1, 1), n=0.45, seg=13, etages=7):
    """Volume aux coins arrondis."""
    f = lambda x: np.sign(x) * np.abs(x) ** n
    a, t = np.linspace(0, 2 * np.pi, seg), np.linspace(0.03, np.pi - 0.03, etages)
    P = np.array([[(f(np.sin(y)) * f(np.cos(x)) * e[0], -f(np.cos(y)) * e[1], f(np.sin(y)) * f(np.sin(x)) * e[2]) for x in a] for y in t]) + centre
    P[:, -1] = P[:, 0]
    surface(m, P, uv_zone(etages, seg, matiere, 0, 0.8, 0, 0.7), w, couleur, centre=centre)


def ruban(m, points, larg, w, matiere=ACCESSOIRE, couleur=(0.7,) * 3, dehors=(0, 1.2, -0.02)):
    """Bande plate posée sur le corps ; w(points) donne les os suivis."""
    q = np.asarray(points, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    q = np.stack([PchipInterpolator(s, q[:, i])(np.linspace(0, s[-1], 3 * len(q))) for i in range(3)], 1)
    d = np.gradient(q, axis=0)
    n = q - np.asarray(dehors)
    lat = np.cross(d, n)
    lat /= np.linalg.norm(lat, axis=1, keepdims=True)
    P = np.stack([q - lat * larg / 2, q + lat * larg / 2])
    surface(m, P, uv_zone(2, len(q), matiere), np.stack([w(q), w(q)]), couleur, centre=dehors, boucle=False)


def buste(corps):
    """Renvoie la surface du buste : devant(x, y) et derriere(x, y) donnent z."""
    p = corps[0][(np.abs(corps[0][:, 0]) < 0.23) & (corps[0][:, 1] > 0.8)]

    def cote(s):
        def z(x, y):
            v = p[(np.abs(p[:, 0] - x) < 0.035) & (np.abs(p[:, 1] - y) < 0.035)]
            return s * max((s * v[:, 2]).max() if len(v) else 0.03, 0.03)
        return z
    v_ = corps[0]

    def dessus(x):
        v = v_[(np.abs(v_[:, 0] - x) < 0.02) & (np.abs(v_[:, 2] + 0.045) < 0.025)]
        return v[:, 1].max() if len(v) else 1.4
    return cote(1), cote(-1), dessus


def poids_voisins(corps):
    """Une sangle bouge avec le vêtement qu'elle touche."""
    arbre = cKDTree(corps[0])

    def poids(q):
        d, i = arbre.query(q, k=8)
        k = 1 / (d + 0.01)[..., None]
        w = (corps[1][i] * k).sum(1)
        return w / w.sum(1, keepdims=True)
    return poids


def sac_a_dos(m, corps, k=1.0, epaule=1.46):
    dev, der, haut = buste(corps)
    y = epaule - 0.27 * k
    z = der(0, y)
    w = poids_os(1, ('Spine1', 0.5), ('Spine2', 0.5))[0]
    bloc(m, (0, y, z - 0.075 * k), (0.135 * k, 0.2 * k, 0.075 * k), w)
    bloc(m, (0, y - 0.07 * k, z - 0.15 * k), (0.095 * k, 0.09 * k, 0.03 * k), w, couleur=(0.72,) * 3)
    for s in (-1, 1):
        x = s * 0.105 * k
        L = [(x * 0.9, epaule - 0.08, der(x, epaule - 0.08) - 0.005), (x, haut(x) + 0.006, -0.045), (x, haut(x) - 0.04, dev(x, epaule - 0.07) + 0.004)]
        L += [(x * f, epaule - h * k, dev(x * f, epaule - h * k) + 0.015) for h, f in ((0.12, 1.02), (0.19, 1.1), (0.26, 1.25), (0.33, 1.45))]
        L += [(s * 0.175 * k, epaule - 0.38 * k, -0.02)]
        ruban(m, L, 0.04 * k, poids_voisins(corps), dehors=(x * 0.6, epaule - 0.25 * k, -0.03))


def sacoche(m, corps, y=0.98, epaule=1.44, grand=False, cote=-1):
    """Sac porté en bandoulière : de l'épaule à la hanche opposée."""
    dev, der, haut = buste(corps)
    x0, x1 = -cote * 0.11, cote * 0.175
    L, D = [], []
    for t in np.linspace(0, 1, 9):
        x, h = x0 + (x1 - x0) * t, epaule - 0.03 + (y + 0.08 - epaule) * t
        L.append((x, h, dev(x, h) + 0.016))
        D.append((x, h, der(x, h) - 0.016))
    ruban(m, D[::-1] + [(x0, haut(x0) + 0.01, -0.045)] + L, 0.03, poids_voisins(corps), couleur=(0.5,) * 3)
    e = (0.045, 0.13, 0.15) if grand else (0.032, 0.085, 0.11)
    bloc(m, (cote * (0.215 if grand else 0.2), y, 0.02), e, poids_os(1, ('Pelvis', 1))[0])


def sac_epaule(m, corps, epaule=1.40):
    """Sac de dame pendu à l'épaule gauche, contre la hanche."""
    dev, der, haut = buste(corps)
    w = poids_os(1, ('Spine', 0.6), ('Pelvis', 0.4))[0]
    bloc(m, (0.20, 1.03, -0.03), (0.05, 0.10, 0.145), w)
    bloc(m, (0.20, 1.115, -0.03), (0.052, 0.022, 0.12), w, couleur=(0.6,) * 3)
    x = 0.135
    L = [(0.2, 1.11, -0.11), (0.19, 1.22, der(0.13, 1.22) - 0.004), (0.16, 1.34, -0.105), (x, haut(x) + 0.01, -0.05), (0.16, 1.34, 0.045), (0.19, 1.22, dev(0.13, 1.22) + 0.0), (0.2, 1.11, 0.05)]
    ruban(m, L, 0.018, poids_voisins(corps), couleur=(0.6,) * 3, dehors=(0.05, 1.2, -0.03))


def ecouteurs(m):
    a = np.linspace(-1.45, 1.45, 11)
    P = np.array([[(np.sin(t) * 0.098, 1.70 + np.cos(t) * 0.118, 0.0 + d) for t in a] for d in (-0.012, 0.012)])
    w = poids_os(1, ('Head', 1))[0]
    surface(m, P, np.broadcast_to(BLANC_UV, (2, 11, 3)), w, (0.05,) * 3, centre=(0, 1.68, 0), boucle=False)
    for s in (-1, 1):
        bloc(m, (s * 0.092, 1.685, 0.0), (0.02, 0.036, 0.032), w, UNI, (0.05,) * 3, 0.7, 9, 5)


def bandeau(m, crane):
    """Bande de pagne nouée autour des cheveux."""
    a = np.linspace(0, 2 * np.pi, 25)
    c = np.array([0, 1.60, -0.055])
    L = []
    for j in np.linspace(0, 1, 4):
        r_ = []
        for t in a:
            el = 0.62 + 0.10 * np.cos(t) + 0.34 * j
            d = np.array([np.sin(t) * np.cos(el), np.sin(el), np.cos(t) * np.cos(el)])
            r_.append(c + d * (np.max((crane - c) @ d) + 0.004 + 0.006 * np.sin(j * np.pi)))
        L.append(r_)
    P = np.array(L)
    P[:, -1] = P[:, 0]
    w = poids_os(1, ('Head', 1))[0]
    surface(m, P, uv_zone(4, 25, FOULARD, 0, 1, 0, 0.2), w, centre=c)
    boule_tissu(m, P[2, 1] + [0, 0.012, 0.006], (0.026, 0.02, 0.018), w)


# --- Modèles.
def sans_bouche(m):
    """Retire les dents et la langue, jamais visibles, mais garde les yeux."""
    u = m[2].reshape(-1, 3, 2).mean(1)
    z = m[0][:, 2].reshape(-1, 3).mean(1)
    # Des cheveux occupent le même coin de l'image chez certaines femmes : ils sont derrière, la bouche devant.
    devant = z > m[0][:, 2].max() - 0.13
    return garder(m, ~(devant & (u[:, 0] < 0.235) & (u[:, 1] < 0.42) & ~((u[:, 0] > 0.195) & (u[:, 1] < 0.17))))


def poser(m, piece, zone, pos=None):
    p, n, u, w = piece
    m.ajouter(p if pos is None else pos, n, vers_atlas(u, zone), w)


def encolure(m, avatar, peau):
    """La peau de l'encolure appartient à la tête d'origine : on en garde le bas avec le corps, sinon une autre tête laisse un trou."""
    t = morceau(lire(avatar), 'head')
    if (t[0][:, 1].max()) < 1.6:  # un enfant garde toujours sa propre tête
        return
    cou = 1.50 if avatar.startswith(('Female', 'Business_Female', 'Medical', 'Pilot')) else 1.555
    garde = t[0][:, 1].reshape(-1, 3).max(1) < cou
    if avatar == 'Male_Adult_09':  # sa queue de cheval descend aussi bas que la nuque
        uv = t[2].reshape(-1, 3, 2).mean(1)
        garde &= ~((uv[:, 0] > 0.55) & (uv[:, 1] < 0.36))
    p, n, u, w = garder(t, garde)
    # Vers le haut, on resserre autour du cou : le bord reste caché dans la nuque.
    v = p - [0, 0, -0.045]
    r, lim = np.hypot(v[:, 0], v[:, 2]), 0.2 - 0.15 * lisse(cou - 0.095, cou - 0.02, p[:, 1])
    k = np.minimum(1, lim / np.maximum(r, 1e-6))
    p = np.stack([v[:, 0] * k, p[:, 1], v[:, 2] * k - 0.045], 1)
    # Un peu en retrait, pour passer sous la peau de la tête choisie. `peau` : un point de bras ou de main sur l'image du corps.
    m.ajouter(p - n * 0.004, n, np.broadcast_to(np.array([*peau, CORPS]), (len(p), 3)), w)


def corps_h(avatar):
    m = Maille()
    poser(m, morceau(lire(avatar), 'body'), CORPS)
    encolure(m, avatar, (0.1, 0.91))
    return m


def corps_f(avatar, longueur=None, ampleur=0.02):
    """Corps de femme ; avec `longueur`, un pagne remplace les jambes visibles jusqu'à cette hauteur."""
    m = Maille()
    c = morceau(lire(avatar), 'body')
    if longueur:
        pos = c[0]
        ym = pos[:, 1].reshape(-1, 3)
        # Sous le pagne, rien n'est visible : on retire les cuisses. Les mains, à la même hauteur, restent.
        xm = np.abs(pos[:, 0]).reshape(-1, 3).min(1)
        cachees = (ym.max(1) < 1.045) & (ym.min(1) > longueur + 0.06) & (xm < 0.26)
        jupe(m, pos, 1.06, longueur, ampleur=ampleur)
        c = garder(c, ~cachees)
    poser(m, c, CORPS)
    encolure(m, avatar, (0.1, 0.4))
    return m


def tete_seule(avatar):
    m = Maille()
    poser(m, sans_bouche(morceau(lire(avatar), 'head')), TETE)
    if avatar == 'Wood_Male_01':  # derrière l'ouverture de réglage de sa casquette
        boule(m, np.array([0, 1.70, -0.005]), 0.088, 'Head', (0.05, 0.04, 0.035))
    return m


def coiffe(noeud):
    """Un foulard assez grand pour toutes les têtes de femme ; les cheveux de l'arrière rentrent dessous dans le jeu."""
    c0 = np.array([0, 1.600, -0.055])
    pts = []
    for a in TETES_F:
        p = morceau(lire(a), 'head')[0]
        v = p - c0
        r = np.linalg.norm(v, axis=1, keepdims=True)
        rentre = (v[:, 2:] < 0.07) & (v[:, 1:2] > -0.06) & (r > 0.105)
        pts.append(np.where(rentre, c0 + v / np.maximum(r, 1e-6) * 0.105, p))
    m = Maille()
    if noeud == 'bandeau':
        bandeau(m, np.concatenate([morceau(lire('Female_Party_02'), 'head')[0]]))
    else:
        foulard(m, np.concatenate(pts), noeud)
    return m


def accessoire(f, *a, **k):
    m = Maille()
    f(m, *a, **k)
    return m


def dos_bebe():
    m = Maille()
    t = sans_bouche(morceau(lire('Female_Adult_11'), 'head'))
    bebe(m, (t[0], t[1], vers_atlas(t[2], TETE), t[3]))
    bande_dos(m, morceau(lire('Female_Party_02'), 'body')[0])
    return m


def nu(*avatars):
    """Sommets de plusieurs corps : un sac doit passer par-dessus tous."""
    m = [morceau(lire(a), 'body') for a in avatars]
    return np.concatenate([x[0] for x in m]), np.concatenate([x[3] for x in m])


HOMMES = ('Male_Adult_11', 'Wood_Male_01', 'Male_Adult_09', 'Male_Adult_08', 'Male_Adult_14', 'Business_Male_05')
FEMMES = ('Female_Party_02', 'Female_Adult_08', 'Medical_Female_01', 'Female_Adult_17', 'Pilot_Female_02')


TETES_F = ['Business_Female_01', 'Female_Adult_11', 'Female_Party_02', 'Medical_Female_01', 'Pilot_Female_02']
CORPS_LODS, HAUTE = (1900, 330), (3400, 1900, 330)
# Nom : (forme, image, triangles de près puis de loin). Une image None : la pièce n'en lit aucune.
PIECES = {
    # Corps d'homme.
    'h.chemisette': (lambda: corps_h('Male_Adult_11'), 'm001_body', HAUTE),
    'h.gilet': ('h.chemisette', 'gilet', None),
    'h.longue': (lambda: corps_h('Wood_Male_01'), 'm110_body', CORPS_LODS),
    'h.tshirt': (lambda: corps_h('Male_Adult_09'), 'm017_body', CORPS_LODS),
    'h.retroussee': (lambda: corps_h('Male_Adult_08'), 'm014_body', CORPS_LODS),
    'h.ample': (lambda: corps_h('Male_Adult_14'), 'm012_body', CORPS_LODS),
    'h.short': (lambda: corps_h('Male_Adult_01'), 'm002_body', CORPS_LODS),
    'h.maillot': (lambda: corps_h('Sports_Male_02'), 'm301_body', CORPS_LODS),
    'h.costume': (lambda: corps_h('Business_Male_05'), 'm016_body', CORPS_LODS),
    'h.boubou': (lambda: corps_h('Male_Adult_15'), 'm204_body', CORPS_LODS),
    # Têtes d'homme.
    'h.tete1': (lambda: tete_seule('Male_Adult_12'), 'm007_head', (1900, 1000, 160)),
    'h.tete2': (lambda: tete_seule('Construction_Male_03'), 'm102_head', (1000, 160)),
    'h.tete3': (lambda: tete_seule('Business_Male_05'), 'm016_head', (1000, 160)),
    'h.tete4': (lambda: tete_seule('Wood_Male_01'), 'm110_head', (1100, 170)),
    'h.tete5': (lambda: tete_seule('Male_Adult_15'), 'm204_head', (1000, 160)),
    'h.tete6': (lambda: tete_seule('Male_Adult_14'), 'm012_head', (1000, 160)),
    'h.tete7': (lambda: tete_seule('Male_Adult_09'), 'm017_head', (1000, 160)),
    # Corps de femme.
    'f.pagneLong': (lambda: corps_f('Female_Party_02', 0.16, 0.022), 'f022_body', (2100, 380)),
    'f.pagneMi': (lambda: corps_f('Female_Party_02', 0.42, 0.012), 'f022_body', (2100, 380)),
    'f.ample': (lambda: corps_f('Female_Party_02', 0.10, 0.11), 'f022_body', (2100, 380)),
    'f.tshirtPagne': (lambda: corps_f('Female_Adult_08', 0.20, 0.018), 'f008_body', (2100, 380)),
    'f.tunique': (lambda: corps_f('Medical_Female_01'), 'f152_body', CORPS_LODS),
    'f.tshirt': (lambda: corps_f('Female_Adult_08'), 'f008_body', CORPS_LODS),
    'f.haut': (lambda: corps_f('Female_Adult_17'), 'f006_body', CORPS_LODS),
    'f.chemise': (lambda: corps_f('Pilot_Female_02'), 'f169_body', CORPS_LODS),
    'f.tete1': (lambda: tete_seule('Business_Female_01'), 'f014_head', (1100, 170)),
    'f.tete2': (lambda: tete_seule('Female_Adult_11'), 'f011_head', (1100, 170)),
    'f.tete3': (lambda: tete_seule('Female_Party_02'), 'f022_head', (1100, 170)),
    'f.tete4': (lambda: tete_seule('Medical_Female_01'), 'f152_head', (1100, 170)),
    'f.tete5': (lambda: tete_seule('Pilot_Female_02'), 'f169_head', (1100, 170)),
    # Enfants.
    'g.corps': (lambda: corps_h('Male_Child_02'), 'cm012_body', (1500, 280)),
    'g.tete': (lambda: tete_seule('Male_Child_02'), 'cm012_head', (900, 150)),
    'p.corps': (lambda: corps_h('Female_Child_02'), 'cf011_body', (1500, 280)),
    'p.tete': (lambda: tete_seule('Female_Child_02'), 'cf011_head', (900, 150)),
    # Accessoires.
    'h.casque': (lambda: accessoire(casque), None, (700, 160)),
    'h.casquette': (lambda: accessoire(casquette), None, (400, 90)),
    'h.calotte': (lambda: accessoire(calotte), None, (260, 80)),
    'h.paille': (lambda: accessoire(paille), None, (320, 90)),
    'h.lunettes': (lambda: accessoire(lunettes, (0.032, 1.686, 0.094)), None, (80, 30)),
    'h.ecouteurs': (lambda: accessoire(ecouteurs), None, (180, 50)),
    'h.sacDos': (lambda: accessoire(sac_a_dos, nu(*HOMMES)), None, (440, 110)),
    'h.sacoche': (lambda: accessoire(sacoche, nu(*HOMMES)), None, (240, 70)),
    'h.chariot': (lambda: accessoire(chariot), None, (400, 180)),
    'f.foulardHaut': (lambda: coiffe('haut'), None, (650, 110)),
    'f.foulardNuque': (lambda: coiffe('nuque'), None, (600, 100)),
    'f.bandeau': (lambda: coiffe('bandeau'), None, (220, 80)),
    'f.paille': (lambda: accessoire(paille, dy=-0.075), None, (320, 90)),
    'f.lunettes': (lambda: accessoire(lunettes, (0.030, 1.612, 0.029)), None, (80, 30)),
    'f.oranges': (lambda: accessoire(bassine, 'oranges'), None, (900, 150)),
    'f.bananes': (lambda: accessoire(bassine, 'bananes'), None, (900, 150)),
    'f.tomates': (lambda: accessoire(bassine, 'tomates'), None, (900, 150)),
    'f.tissus': (lambda: accessoire(bassine, 'tissus'), None, (420, 120)),
    'f.pains': (lambda: accessoire(bassine, 'pains'), None, (700, 140)),
    'f.sachets': (lambda: accessoire(bassine, 'sachets'), None, (700, 140)),
    'f.bebe': (dos_bebe, 'f011_head', (1100, 190)),
    'f.sacEpaule': (lambda: accessoire(sac_epaule, nu(*FEMMES)), None, (300, 80)),
    'f.sacoche': (lambda: accessoire(sacoche, nu(*FEMMES), 1.0, 1.38), None, (240, 70)),
    'f.sacDos': (lambda: accessoire(sac_a_dos, nu(*FEMMES), 0.92, 1.40), None, (400, 110)),
    'g.sacDos': (lambda: accessoire(sac_a_dos, nu('Male_Child_02'), 0.78, 1.10), None, (400, 110)),
    'p.sacDos': (lambda: accessoire(sac_a_dos, nu('Female_Child_02'), 0.74, 1.09), None, (400, 110)),
}


def finir(m, budget):
    p, n, t, c, w = m.tout()
    # Quatre influences au plus, en octets dont la somme fait 255.
    ordre = np.argsort(-w, 1)[:, :4]
    v = np.take_along_axis(w, ordre, 1)
    v = v / v.sum(1, keepdims=True)
    b = np.floor(v * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    t, k_ = t[:, :2], t[:, 2:]
    cle = np.concatenate([k_, np.round(p * 5000), np.round(n * 24), np.round(t * 4096), np.round(c * 63), ordre * (b > 0), b // 8], 1).astype(int)
    _, prem, inv = np.unique(cle, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel().astype(np.uint32)
    P, N, UV, C, K = (x[prem] for x in (p, n, t, c, k_))
    J, B = ordre[prem], b[prem]
    J = np.where(B > 0, J, 0)
    att = np.concatenate([N * 0.5, UV * 6, C], 1).astype(np.float32)
    lods = []
    src = inv
    for cible in budget:
        out = np.zeros(len(inv), np.uint32)
        err = np.zeros(1, np.float32)
        k = mo.simplify_with_attributes(out, inv, P.astype(np.float32).copy(order='C'), att.copy(order='C'), np.ones(att.shape[1], np.float32) * 0.35,
                                        target_index_count=cible * 3, target_error=1.0, result_error=err)
        lods.append(out[:k].copy())
    # On ne garde que les sommets utilisés, ceux du modèle proche d'abord.
    garde = np.unique(np.concatenate(lods), return_index=True)
    ordre_s = garde[0][np.argsort(garde[1])]
    num = np.zeros(len(P), np.uint32)
    num[ordre_s] = np.arange(len(ordre_s))
    return {'pos': P[ordre_s], 'nor': N[ordre_s], 'uv': UV[ordre_s], 'col': C[ordre_s], 'mat': K[ordre_s], 'os': J[ordre_s], 'poids': B[ordre_s], 'lods': [num[x] for x in lods]}


# --- Animations.
def rot_axe(a, ang):
    a = np.asarray(a, float) / np.linalg.norm(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def base(d, s):
    """Repère direct dont le premier axe est d et le second le plus proche de s."""
    d = d / np.linalg.norm(d)
    s = s - d * (s @ d)
    s = s / np.linalg.norm(s)
    return np.stack([d, s, np.cross(d, s)], 1)


def moyenne_rot(A, B, t):
    M = A * (1 - t) + B * t
    U, _, V = np.linalg.svd(M)
    return U @ np.diag([1, 1, np.sign(np.linalg.det(U @ V))]) @ V


class Squelette:
    def __init__(self, avatar):
        d = np.load(EX / f'{avatar}.npz')
        noms = [str(x)[6:] for x in d['os']]
        ix = [noms.index(n) for n in OS[:-1]]
        self.R = np.concatenate([d['rot'][ix], np.eye(3)[None]])
        self.O = np.concatenate([d['orig'][ix], np.zeros((1, 3))])

    def clip(self, nom, debut=0, duree=None, fondu=12, marche=False):
        d = np.load(EX / f'{nom}.npz')
        noms = [str(x)[6:] for x in d['os']]
        ix = [noms.index(n) for n in OS[:-1]]
        rot = d['rot'][:, ix].astype(float)
        rot = np.concatenate([rot, np.broadcast_to(np.eye(3), (len(rot), 1, 3, 3))], 1)
        pelvis = d['pos'][:, 0].astype(float).copy()
        dep = d['deplacement']
        duree_s = (len(rot) - 1) / 30
        vitesse = 0.0
        if marche:
            vitesse = float(dep[-1][2] / duree_s)
            pelvis -= dep * [1, 0, 1]
            rot, pelvis = rot[:-1], pelvis[:-1]
        elif duree:
            f = np.arange(debut, debut + duree)
            R, p = rot[f].copy(), pelvis[f].copy()
            for k in range(fondu):  # la fin rejoint l'image qui précède le début
                t = (k + 1) / (fondu + 1)
                i = duree - fondu + k
                j = max(0, debut - fondu + k)
                for b in range(len(OS)):
                    R[i, b] = moyenne_rot(R[i, b], rot[j, b], lisse(0, 1, t))
                p[i] = p[i] * (1 - t) + pelvis[j] * t
            rot, pelvis = R, p
        else:
            rot, pelvis = rot[:-1], pelvis[:-1]
        n = max(2, round(len(rot) / (2 if marche else 3)))  # 15 images/s pour marcher, 10 pour les gestes, interpolées dans le jeu
        ech = np.arange(n) * len(rot) / n
        S = np.zeros((n, len(OS), 3, 3))
        pel = np.zeros((n, 3))
        for k, e in enumerate(ech):
            i, t = int(e), e - int(e)
            j = (i + 1) % len(rot)
            pel[k] = pelvis[i] * (1 - t) + pelvis[j] * t
            for b in range(len(OS)):
                S[k, b] = (moyenne_rot(rot[i, b], rot[j, b], t) if t > 1e-6 else rot[i, b]) @ self.R[b].T
        return {'S': S, 'pelvis': pel, 'duree': len(rot) / 30, 'vitesse': vitesse}

    def positions(self, c):
        S = c['S']
        P = np.zeros((len(S), len(OS), 3))
        for b, n in enumerate(OS):
            pa = PARENT[n]
            P[:, b] = 0 if n == 'Racine' else c['pelvis'] if pa is None else P[:, I[pa]] + np.einsum('nij,j->ni', S[:, I[pa]], self.O[b] - self.O[I[pa]])
        return P

    def main(self, c, cote, cible, coude, doigts, paume):
        """Amène une main sur `cible(k, P)`, coude vers `coude`, doigts et paume orientés."""
        P = self.positions(c)
        a, b, h = (I[f'{cote} {x}'] for x in ('UpperArm', 'Forearm', 'Hand'))
        l1, l2 = np.linalg.norm(self.O[b] - self.O[a]), np.linalg.norm(self.O[h] - self.O[b])
        for k in range(len(P)):
            A, H = P[k, a], np.asarray(cible(k, P[k]), float)
            v = H - A
            d = min(np.linalg.norm(v), l1 + l2 - 0.004)
            v = v / np.linalg.norm(v)
            x = (l1 ** 2 - l2 ** 2 + d * d) / (2 * d)
            s = np.asarray(coude, float)
            s = s - v * (s @ v)
            s /= np.linalg.norm(s)
            E = A + v * x + s * np.sqrt(max(0, l1 ** 2 - x * x))
            H = A + v * d
            ref = np.array([0, 0, -1.0])  # au repos, les coudes regardent vers l'arrière
            c['S'][k, a] = base(E - A, s) @ base(self.O[b] - self.O[a], ref).T
            c['S'][k, b] = base(H - E, s) @ base(self.O[h] - self.O[b], ref).T
            f = I[f'{cote} Finger2']
            # Au repos les bras descendent de côté : la paume regarde vers le corps et le bas.
            sens = 1 if cote == 'L' else -1
            axe = self.O[f] - self.O[h]
            repos_paume = np.cross(axe, [0, 0, 1.0]) * sens
            M = base(np.asarray(doigts, float), np.asarray(paume, float)) @ base(axe, repos_paume).T
            for n in ('Hand', 'Finger0', 'Finger2', 'Finger21'):
                c['S'][k, I[f'{cote} {n}']] = M
        return c


def animations():
    F, H = Squelette('Female_Party_02'), Squelette('Male_Adult_11')
    t = Path(EX)
    c = {}
    c['h.marche'] = H.clip('m_walk_neutral', marche=True)
    c['h.flane'] = H.clip('m_walk_stroll_01', marche=True)
    c['h.attente'] = H.clip('m_idle_neutral_01', 60, 150)
    c['h.parle'] = H.clip('m_gestic_talk_neutral_01', 90, 150)
    c['h.signe'] = H.clip('m_wave_01')
    c['h.telephone'] = H.clip('m_cell_phone_talk_01', 200, 120)
    c['h.assis'] = H.clip('m_sit_chair_idle_neutral_01', 60, 120)
    c['f.marche'] = F.clip('f_walk_neutral_02', marche=True)
    c['f.flane'] = F.clip('f_walk_stroll_01', marche=True)
    c['f.attente'] = F.clip('f_idle_neutral_01', 60, 150)
    c['f.parle'] = F.clip('f_gestic_talk_neutral_01', 90, 150)
    c['f.signe'] = F.clip('f_wave_01')
    c['f.assis'] = F.clip('f_sit_chair_idle_neutral_01', 60, 120)
    tete = I['Head']

    def bord(cote):
        s = 1 if cote == 'L' else -1

        def g(k, P):  # la main tient le bord de la bassine, qui suit la tête
            return P[tete] + [s * 0.225, 0.325, 0.0]
        return g
    for nom, src, deux in (('f.porte', F.clip('f_walk_neutral_02', marche=True), False), ('f.porteAttente', F.clip('f_idle_neutral_01', 60, 150), False)):
        for b in ('Neck', 'Head'):  # tête droite sous la charge
            for k in range(len(src['S'])):
                src['S'][k, I[b]] = moyenne_rot(src['S'][k, I[b]], np.eye(3), 0.85)
        c[nom] = F.main(src, 'R', bord('R'), (-1, -0.2, 0.15), (0.35, 1, 0.1), (1, -0.35, 0))
    # Servir un client : les mains vont et viennent au-dessus de l'étal.
    for g, sq, src, dy in (('f', F, 'f_idle_neutral_01', 0.0), ('h', H, 'm_idle_neutral_01', 0.03)):
        v = sq.clip(src, 60, 120)
        n = len(v['S'])
        for k in range(n):
            for b, a in (('Spine', 0.06), ('Spine1', 0.14), ('Spine2', 0.2), ('Neck', 0.28), ('Head', 0.36)):
                R = rot_axe((1, 0, 0), a + 0.04 * np.sin(2 * np.pi * k / n))
                v['S'][k, I[b]] = R @ v['S'][k, I[b]]
            for cote in 'LR':
                v['S'][k, I[f'{cote} Clavicle']] = rot_axe((1, 0, 0), 0.16) @ v['S'][k, I[f'{cote} Clavicle']]
        sq.main(v, 'L', lambda k, P: (0.17 + 0.05 * np.sin(2 * np.pi * k / n), 0.97 + dy + 0.02 * np.cos(4 * np.pi * k / n), 0.36 + 0.05 * np.cos(2 * np.pi * k / n)), (0.6, -0.5, -0.6), (-0.35, -0.35, 1), (-0.2, -1, -0.2))
        sq.main(v, 'R', lambda k, P: (-0.16 + 0.1 * np.sin(2 * np.pi * k / n + 1), 1.0 + dy + 0.045 * np.sin(4 * np.pi * k / n), 0.40 + 0.07 * np.cos(2 * np.pi * k / n)), (-0.6, -0.5, -0.6), (0.35, -0.35, 1), (0.2, -1, -0.2))
        c[f'{g}.vend'] = v
    # Pousser le chariot de glaces.
    p = H.clip('m_walk_stroll_01', marche=True)
    for cote, s in (('L', 1), ('R', -1)):
        H.main(p, cote, lambda k, P, s=s: (s * 0.17, 0.955, 0.33), (s * 0.7, -0.6, -0.5), (-s * 0.1, -0.35, 1), (0, -1, -0.35))
    c['h.pousse'] = p
    # Appeler un zém : bras tendu vers la chaussée, la main bat vers le bas.
    for g, sq, src in (('h', H, 'm_idle_neutral_01'), ('f', F, 'f_idle_neutral_01')):
        a = sq.clip(src, 60, 60)
        n = len(a['S'])
        for k in range(n):
            bat = 0.5 + 0.5 * np.sin(4 * np.pi * k / n)
            un = {'S': a['S'][k:k + 1], 'pelvis': a['pelvis'][k:k + 1]}
            sq.main(un, 'R', lambda _, P, b=bat: P[I['R UpperArm']] + np.array([-0.24, -0.02 + 0.10 * b, 0.44]), (-0.5, -0.8, -0.2), (-0.35, 0.35 - 0.95 * (1 - bat), 1), (0, -1, -0.2 - 0.6 * bat))
        c[f'{g}.appelle'] = a
    c |= pilote.clips(H, F, OS, I, PARENT, base, rot_axe, moyenne_rot)
    # Gestes de tous les jours, pris dans la bibliothèque.
    for nom, src, a, b in (
            ('h.ecoute', 'm_gestic_listen_accept_01', 0, 0), ('h.rit', 'm_gestic_laugh_loud', 60, 150), ('h.anime', 'm_gestic_talk_excited_01', 120, 150),
            ('h.discute', 'm_gestic_talk_relaxed_01', 200, 150), ('h.message', 'm_cell_phone_textmessage', 300, 120), ('h.regarde', 'm_idle_look_around_01', 0, 0),
            ('h.gratte', 'm_idle_scratch_head_01', 0, 0), ('h.etire', 'm_idle_stretch_arms_01', 0, 0), ('h.danse', 'm_dancing_neutral', 120, 180),
            ('h.accroupi', 'm_crouch_gestic', 90, 120), ('h.applaudit', 'm_claphands_01', 40, 90), ('h.assisRegarde', 'm_sit_chair_idle_look_around', 30, 150),
            ('h.patiente', 'm_idle_waiting_01', 500, 180), ('h.epoussette', 'm_idle_dust_01', 0, 0),
            ('f.ecoute', 'f_gestic_listen_accept_01', 0, 0), ('f.rit', 'f_gestic_laugh_loud', 60, 150), ('f.anime', 'f_gestic_talk_excited_01', 120, 150),
            ('f.discute', 'f_gestic_talk_relaxed_01', 200, 150), ('f.message', 'f_cell_phone_textmessage', 200, 120), ('f.telephone', 'f_cell_phone_talk_01', 200, 120),
            ('f.regarde', 'f_idle_look_around_01', 0, 0), ('f.cheveux', 'f_idle_touch_hair_01', 0, 0), ('f.danse', 'f_dancing_neutral', 120, 180),
            ('f.accroupie', 'f_crouch_gestic', 120, 120), ('f.assiseRegarde', 'f_sit_chair_idle_look_around', 30, 150), ('f.patiente', 'f_idle_waiting_01', 500, 180)):
        q = H if nom[0] == 'h' else F
        c[nom] = q.clip(src, a, b) if b else q.clip(src)
    c['h.presse'], c['h.cool'], c['h.lent'] = (H.clip(x, marche=True) for x in ('m_walk_fast_01', 'm_walk_cool_01', 'm_walk_slow_01'))
    c['f.presse'], c['f.cool'], c['f.lent'] = (F.clip(x, marche=True) for x in ('f_walk_fast_01', 'f_walk_cool_01', 'f_walk_slow_01'))
    c['f.court'] = F.clip('f_run_neutral_01', marche=True)
    # Enfants : les mêmes mouvements, sur leur propre squelette, à leur échelle.
    G, P = Squelette('Male_Child_02'), Squelette('Female_Child_02')
    for g, q, s in (('g', G, 'm'), ('p', P, 'f')):
        k = q.O[I['Pelvis'], 1] / (H if s == 'm' else F).O[I['Pelvis'], 1]
        for nom, src, a, b in (('marche', 'walk_cool_01' if s == 'm' else 'walk_neutral_02', 0, 0), ('court', 'run_neutral_01', 0, 0), ('attente', 'idle_neutral_01', 60, 120),
                               ('parle', 'gestic_talk_excited_01', 120, 120), ('rit', 'gestic_laugh_loud', 60, 120), ('signe', 'wave_02', 0, 0), ('danse', 'dancing_neutral', 120, 150)):
            m = q.clip(f'{s}_{src}', a, b, marche='walk' in src or 'run' in src)
            m['pelvis'], m['vitesse'] = m['pelvis'] * k, m['vitesse'] * k
            c[f'{g}.{nom}'] = m
    return c, {'h': H, 'f': F, 'g': G, 'p': P}


def quaternions(R):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(R.reshape(-1, 3, 3)).as_quat().reshape(R.shape[:-2] + (4,))


def main():
    SORTIE.mkdir(parents=True, exist_ok=True)
    blocs, taille = [], 0

    def ecrire(a):
        nonlocal taille
        b = a.tobytes()
        b += b'\0' * (-len(b) % 4)
        pos = taille
        blocs.append(b)
        taille += len(b)
        return pos

    som = {'os': OS, 'parents': [-1 if PARENT[n] is None else I[PARENT[n]] for n in OS], 'pieces': {}, 'images': [], 'clips': {}, 'repos': {}}
    for nom, (f, img, budget) in PIECES.items():
        couche = -1
        if img:
            if img not in som['images']:
                som['images'].append(img)
            couche = som['images'].index(img)
        if isinstance(f, str):  # même forme qu'une autre pièce, autre image
            som['pieces'][nom] = som['pieces'][f] | {'image': couche}
            continue
        g = finir(f(), budget)
        n = len(g['pos'])
        assert n < 65536
        som['pieces'][nom] = {
            'image': couche, 'sommets': n,
            # Positions en 1/16000 de mètre, entre -2 et 2 m.
            'pos': ecrire(np.concatenate([np.round(g['pos'] * 16000), np.zeros((n, 1))], 1).astype('<i2')),
            'nor': ecrire(np.concatenate([np.round(g['nor'] * 127), np.zeros((n, 1))], 1).astype('i1')),
            'uv': ecrire(np.round(np.clip(g['uv'], 0, 1) * 65535).astype('<u2')),
            # Quatrième valeur : la matière.
            'col': ecrire(np.concatenate([np.round(np.clip(g['col'], 0, 1) * 255), np.round(g['mat'])], 1).astype('u1')),
            'os': ecrire(g['os'].astype('u1')), 'poids': ecrire(g['poids'].astype('u1')),
            'lods': [{'debut': ecrire(x.astype('<u2')), 'indices': len(x)} for x in g['lods']],
        }
        print(f'{nom:16s} {n:5d} sommets, triangles', [len(x) // 3 for x in g['lods']])
    clips, sq = animations()
    for g, s in sq.items():
        som['repos'][g] = np.round(s.O, 5).tolist()
    # Une image : la rotation de chaque os, puis la place du bassin. Le jeu en déduit le reste.
    for nom, c in clips.items():
        q = quaternions(c['S'])
        som['clips'][nom] = {'debut': ecrire(np.concatenate([np.round(q * 32767).reshape(len(q), -1), np.round(c['pelvis'] * 8000)], 1).astype('<i2')), 'images': len(q), 'duree': round(c['duree'], 4), 'vitesse': round(c['vitesse'], 4), 'unique': c.get('unique', False)}
        print(f'{nom:16s} {len(q):3d} images, {c["duree"]:.2f} s, {c["vitesse"]:.2f} m/s')
    (SORTIE / 'personnages.bin').write_bytes(b''.join(blocs))
    for nom in som['images']:
        o = images.tete(DEPOT, nom) if nom.endswith('head') else images.corps(DEPOT, 'm001_body', True) if nom == 'gilet' else images.corps(DEPOT, nom)
        images.ecrire(o, SORTIE / f'peau-{nom}.webp')
    (SORTIE / 'personnages.json').write_text(json.dumps(som, separators=(',', ':'), ensure_ascii=False))
    print('total', sum(f.stat().st_size for f in SORTIE.iterdir()) // 1024, 'Ko')


main()
