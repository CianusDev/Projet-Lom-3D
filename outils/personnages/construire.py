"""Étape 2 : assemble les personnages du jeu à partir des .npz de extraire.py.

Usage : python construire.py <dossier .npz> <dépôt Rocketbox> <src/personnages/donnees>
Sorties : personnages.bin (maillages et animations), personnages.json (sommaire), tenue-XX.webp.
"""
import ctypes
import json
import sys
from pathlib import Path

import meshoptimizer as mo
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

import pilote
from motifs import motif, rvb, toile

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
    n = nom.replace('Bip01 ', '')
    if n in I:
        return I[n]
    if 'Finger' in n:
        c, d = n[0], n.split('Finger')[1]
        return I[f'{c} Finger0' if d[0] == '0' else f'{c} Finger21' if len(d) > 1 else f'{c} Finger2']
    return I['Head']


# --- Atlas d'une tenue, 1024 x 1024 : (x, y, largeur, hauteur) de chaque zone.
T = 1024
CORPS, TETE, PAGNE, FOULARD, BLANC = (0, 0, 576, 704), (576, 0, 448, 512), (0, 704, 576, 320), (576, 512, 448, 384), (576, 896, 448, 128)


def vers_atlas(uv, zone):
    x, y, l, h = zone
    return np.stack([(x + np.clip(uv[:, 0], 0.002, 0.998) * l) / T, (y + (1 - np.clip(uv[:, 1], 0.002, 0.998)) * h) / T], 1)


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
    return P.reshape(-1, 3)[idx], N.reshape(-1, 3)[idx], uv.reshape(-1, 2)[idx], idx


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
    t = t.reshape(-1, 3, 2).copy()
    w = (w.reshape(-1, len(OS))[idx] if w.ndim > 1 else np.broadcast_to(w, (len(p), len(OS)))).reshape(-1, 3, len(OS)).copy()
    t[inv], w[inv] = t[inv][:, ::-1], w[inv][:, ::-1]
    m.ajouter(p, n, t.reshape(-1, 2), w.reshape(-1, len(OS)), couleur)


def uv_zone(a, b, zone, u0=0., u1=1., v0=0., v1=1.):
    x, y, l, h = zone
    j, i = np.meshgrid(np.linspace(u0, u1, b), np.linspace(v0, v1, a))
    return np.stack([(x + 3 + j * (l - 6)) / T, (y + 3 + i * (h - 6)) / T], 2)


BLANC_UV = np.array([(BLANC[0] + BLANC[2] / 2) / T, (BLANC[1] + BLANC[3] / 2) / T])


def revolution(m, profil, centre, os_, couleur, seg=14, ex=1.0, ez=1.0, incline=0.0):
    """Objet tourné, couleur unie. profil : [(rayon, hauteur)]."""
    a = np.linspace(0, 2 * np.pi, seg + 1)
    profil = [(max(r, 1e-3), y) for r, y in profil]  # un rayon nul n'aurait pas de normale
    P = np.array([[(r * np.cos(t) * ex, y, r * np.sin(t) * ez) for t in a] for r, y in profil])
    c, s = np.cos(incline), np.sin(incline)
    P = P @ np.array([[1, 0, 0], [0, c, s], [0, -s, c]]) + centre
    surface(m, P, np.broadcast_to(BLANC_UV, P.shape[:2] + (2,)), poids_os(1, (os_, 1))[0], couleur)


def boule(m, centre, r, os_, couleur, seg=8, etages=5, e=(1, 1, 1)):
    t = np.linspace(0, np.pi, etages)
    revolution(m, [(r * np.sin(x), -r * np.cos(x) * e[1]) for x in t], centre, os_, couleur, seg, e[0], e[2])


def lisse(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def jupe(m, corps, haut, bas, marge=0.008, ampleur=0.02, zone=PAGNE, plis=0.004, fente=0.0):
    """Pagne noué autour des jambes : enveloppe du corps, qui suit les deux jambes à la fois."""
    p = corps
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
        # Deux pans dressés sur le devant.
        for s in (-1, 1):
            u = np.linspace(0, 1, 6)
            Q = np.array([[(s * (0.012 + 0.085 * x) + 0.0 * y, 1.712 + 0.085 * x - 0.02 * x * x + y * (0.022 + 0.035 * np.sin(x * 2.6)), 0.062 - 0.05 * x + 0.014 * np.cos(y * 1.5) + 0.01)
                           for y in np.linspace(-1, 1, 5)] for x in u])
            for dz in (0, -0.014):
                surface(m, Q + [0, 0, dz], uv_zone(6, 5, FOULARD, 0.1, 0.4, 0.74, 1), w, boucle=False, centre=Q.mean((0, 1)) - [0, 0, 0.007 if dz == 0 else -0.02])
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
    """Bassine émaillée portée sur la tête, avec son coussin de tissu."""
    y = 1.738
    boule_tissu(m, (0, y - 0.005, -0.035), (0.085, 0.024, 0.085), poids_os(1, ('Head', 1))[0])
    c = np.array([0, y + 0.015, -0.035])
    revolution(m, [(0.0, 0), (0.15, 0.0), (0.225, 0.11), (0.245, 0.118), (0.24, 0.126), (0.215, 0.112), (0.19, 0.085)], c, 'Head', (0.90, 0.91, 0.88), 20)
    revolution(m, [(0.2465, 0.114), (0.249, 0.12), (0.243, 0.1275)], c, 'Head', (0.08, 0.16, 0.42), 20)
    r = np.random.default_rng(4)
    if contenu == 'oranges':
        for n, ray, h in ((9, 0.15, 0.10), (6, 0.095, 0.145), (3, 0.045, 0.19)):
            for k in range(n):
                t = 2 * np.pi * (k + h * 3) / n
                boule(m, c + [ray * np.cos(t), h, ray * np.sin(t)], 0.04, 'Head', np.array([0.86, 0.42, 0.05]) * (0.8 + 0.3 * r.random()), 7, 5)
    revolution(m, [(0.205, 0.095), (0.12, 0.10), (0.0, 0.10)], c, 'Head', (0.35, 0.18, 0.05), 14)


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


def casque(m, couleur=(0.72, 0.09, 0.07)):
    c = np.array([0, 1.695, 0.012])
    t = np.linspace(0, 1.72, 9)
    revolution(m, [(0.139 * np.sin(x), 0.139 * np.cos(x)) for x in t] + [(0.128, -0.022)], c, 'Head', couleur, 24, 0.94, 1.08, -0.10)
    revolution(m, [(0.1405, 0.004), (0.1425, -0.004), (0.1405, -0.02), (0.13, -0.024)], c, 'Head', (0.05, 0.05, 0.055), 24, 0.945, 1.085, -0.10)
    # Casquette du casque, à l'avant.
    a = np.linspace(-1.0, 1.0, 9)
    P = np.array([[(np.sin(x) * (0.128 + 0.055 * k), 1.722 - 0.012 * k - 0.02 * x * x * k, 0.02 + np.cos(x) * (0.14 + 0.05 * k)) for x in a] for k in np.linspace(0, 1, 3)])
    for dy in (0, -0.005):
        surface(m, P + [0, dy, 0], np.broadcast_to(BLANC_UV, (3, 9, 2)), poids_os(1, ('Head', 1))[0], (0.05, 0.05, 0.055), boucle=False, centre=P.mean((0, 1)) - [0, 0.1 if dy == 0 else -0.1, 0])
    for s in (-1, 1):
        a_ = np.array([(s * 0.122, 1.68, 0.02), (s * 0.105, 1.60, 0.03), (s * 0.055, 1.555, 0.065), (0, 1.545, 0.085)])
        P = np.array([[q + [0, 0, d] for d in (-0.007, 0.007)] for q in a_])
        for k in (0.0, 0.002):
            surface(m, P + [s * k, -k, 0], np.broadcast_to(BLANC_UV, (4, 2, 2)), poids_os(1, ('Head', 1))[0], (0.06, 0.06, 0.06), boucle=False, centre=(0, 1.64, 0.02) if k else (s * 0.3, 1.5, 0.02))


def pave(m, x, y, z, l, h, p, couleur, os_='Racine'):
    c, w = np.array([x, y, z]), poids_os(1, (os_, 1))[0]
    for a in range(3):
        for s in (-1, 1):
            u, v = np.eye(3)[(a + 1) % 3], np.eye(3)[(a + 2) % 3]
            d = np.array([l, h, p]) / 2
            P = np.array([[c + (s * np.eye(3)[a] + i * u + j * v) * d for j in (-1, 1)] for i in (-1, 1)])
            surface(m, P, np.broadcast_to(BLANC_UV, (2, 2, 2)), w, couleur, centre=c, boucle=False)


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
                surface(m, P, np.broadcast_to(BLANC_UV, (2, 17, 2)), poids_os(1, ('Racine', 1))[0], coul, centre=(s * 0.32, 0.17, 1.02))
        P = np.array([[(s * 0.32 + q * 0.02, 0.17 + 0.17 * np.cos(a), 1.02 + 0.17 * np.sin(a)) for a in t] for q in (-1, 1)])
        surface(m, P, np.broadcast_to(BLANC_UV, (2, 17, 2)), poids_os(1, ('Racine', 1))[0], noir)
    pave(m, 0, 0.905, 0.385, 0.54, 0.028, 0.028, noir)


def casquette(m, couleur):
    c = np.array([0, 1.70, 0.012])
    t = np.linspace(0, 1.5, 7)
    revolution(m, [(0.118 * np.sin(x), 0.112 * np.cos(x)) for x in t], c, 'Head', couleur, 20, 0.95, 1.1, -0.12)
    a = np.linspace(-1.0, 1.0, 7)
    P = np.array([[(np.sin(x) * (0.105 + 0.02 * k), 1.722 - 0.016 * k - 0.022 * x * x, 0.02 + np.cos(x) * (0.118 + 0.075 * k)) for x in a] for k in np.linspace(0, 1, 3)])
    for dy in (0, -0.004):
        surface(m, P + [0, dy, 0], np.broadcast_to(BLANC_UV, (3, 7, 2)), poids_os(1, ('Head', 1))[0], np.array(couleur) * 0.8, boucle=False, centre=P.mean((0, 1)) - [0, 0.1 if dy == 0 else -0.1, 0])


# --- Modèles.
def etoffer(p, k):
    """Donne plus de corpulence au buste, aux hanches et aux bras."""
    h = np.exp(-((p[:, 1] - 1.02) / 0.24) ** 2)
    buste = np.abs(p[:, 0]) < 0.24
    q = p.copy()
    f = 1 + k * h * np.where(buste, 1, 0.0)
    q[:, 0] *= 1 + (f - 1) * 0.8
    q[:, 2] = (q[:, 2] + 0.02) * (1 + (f - 1) * 1.15) - 0.02
    return q


def sans_bouche(m):
    """Retire les dents et la langue, jamais visibles, mais garde les yeux."""
    u = m[2].reshape(-1, 3, 2).mean(1)
    return garder(m, ~((u[:, 0] < 0.235) & (u[:, 1] < 0.42) & ~((u[:, 0] > 0.195) & (u[:, 1] < 0.17))))


def poser(m, piece, zone, pos=None):
    p, n, u, w = piece
    m.ajouter(p if pos is None else pos, n, vers_atlas(u, zone), w)


def homme(corps, tete, chapeau=None):
    m = Maille()
    poser(m, morceau(lire(corps), 'body'), CORPS)
    t = sans_bouche(morceau(lire(tete), 'head'))
    if chapeau:  # les cheveux ne doivent pas traverser le casque
        c = np.array([0, 1.70, 0.01])
        v = t[0] - c
        r = np.linalg.norm(v, axis=1, keepdims=True)
        haut = (v[:, 1:2] > (-0.02 if chapeau[0] == 'casque' else 0.02))
        lim = 0.122 if chapeau[0] == 'casque' else 0.106
        t = (np.where(haut & (r > lim), c + v / np.maximum(r, 1e-6) * lim, t[0]),) + t[1:]
        (casque if chapeau[0] == 'casque' else casquette)(m, *chapeau[1:])
    poser(m, t, TETE)
    return m


def femme(tete, longueur, k=0.0, noeud=None, extra=None):
    m = Maille()
    c = morceau(lire('Female_Party_02'), 'body')
    pos = etoffer(c[0], k)
    ym = pos[:, 1].reshape(-1, 3)
    # Sous le pagne, rien n'est visible : on retire les cuisses et la mini-jupe d'origine.
    # Les mains pendent à la même hauteur que les hanches : elles restent.
    xm = np.abs(pos[:, 0]).reshape(-1, 3).min(1)
    cachees = (ym.max(1) < 1.045) & (ym.min(1) > longueur + 0.06) & (xm < 0.26)
    jupe(m, pos, 1.06, longueur, ampleur=0.012 + 0.02 * k)
    poser(m, garder((pos,) + c[1:], ~cachees), CORPS)
    t = sans_bouche(morceau(lire(tete), 'head'))
    if extra == 'bebe':
        bebe(m, (t[0], t[1], vers_atlas(t[2], TETE), t[3]))
        bande_dos(m, pos)
    if noeud:
        cache = foulard(m, t[0], noeud)
        t = garder(t, ~cache(t[0]).reshape(-1, 3).all(1))
        # Chignon et mèches d'origine : rentrés sous le foulard.
        c0 = np.array([0, 1.600, -0.055])
        v = t[0] - c0
        derriere = (v[:, 2] < -0.02) & (v[:, 1] > -0.06)
        r = np.linalg.norm(v, axis=1)
        q = np.where((derriere & (r > 0.1))[:, None], c0 + v / r[:, None] * 0.1, t[0])
        t = (q,) + t[1:]
    poser(m, t, TETE)
    if extra == 'bassine':
        bassine(m, 'oranges')
    return m


def vendeur():
    m = homme('Male_Adult_11', 'Construction_Male_03', ('casquette', (0.05, 0.25, 0.6)))
    chariot(m)
    return m


MODELES = {
    'conducteur': lambda: homme('Male_Adult_11', 'Male_Adult_12', ('casque',)),
    'homme': lambda: homme('Male_Adult_11', 'Male_Adult_12'),
    'casquette': lambda: homme('Male_Adult_11', 'Construction_Male_03', ('casquette', (0.12, 0.2, 0.42))),
    'glacier': lambda: vendeur(),
    'boubou': lambda: homme('Male_Adult_15', 'Male_Adult_15'),
    'marchande': lambda: femme('Business_Female_01', 0.16, 0.34, 'haut'),
    'porteuse': lambda: femme('Business_Female_01', 0.22, 0.14, 'nuque', 'bassine'),
    'mere': lambda: femme('Female_Adult_11', 0.2, 0.18, 'nuque', 'bebe'),
    'jeune': lambda: femme('Female_Party_02', 0.42, 0.04),
}
# Triangles visés : de près, puis de loin.
BUDGET = {'glacier': (3300, 950), 'conducteur': (5200, 1400)}


def finir(m, budget):
    p, n, t, c, w = m.tout()
    # Quatre influences au plus, en octets dont la somme fait 255.
    ordre = np.argsort(-w, 1)[:, :4]
    v = np.take_along_axis(w, ordre, 1)
    v = v / v.sum(1, keepdims=True)
    b = np.floor(v * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    cle = np.concatenate([np.round(p * 5000), np.round(n * 24), np.round(t * 4096), np.round(c * 63), ordre * (b > 0), b // 8], 1).astype(int)
    _, prem, inv = np.unique(cle, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel().astype(np.uint32)
    P, N, UV, C = (x[prem] for x in (p, n, t, c))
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
    return {'pos': P[ordre_s], 'nor': N[ordre_s], 'uv': UV[ordre_s], 'col': C[ordre_s], 'os': J[ordre_s], 'poids': B[ordre_s], 'lods': [num[x] for x in lods]}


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
        noms = [str(x).replace('Bip01 ', '') for x in d['os']]
        ix = [noms.index(n) for n in OS[:-1]]
        self.R = np.concatenate([d['rot'][ix], np.eye(3)[None]])
        self.O = np.concatenate([d['orig'][ix], np.zeros((1, 3))])

    def clip(self, nom, debut=0, duree=None, fondu=12, marche=False):
        d = np.load(EX / f'{nom}.npz')
        noms = [str(x).replace('Bip01 ', '') for x in d['os']]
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
        n = max(2, round(len(rot) / 2))  # 15 images/s, interpolées dans le jeu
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
    v = F.clip('f_idle_neutral_01', 60, 120)
    n = len(v['S'])
    for k in range(n):
        for b, a in (('Spine', 0.06), ('Spine1', 0.14), ('Spine2', 0.2), ('Neck', 0.28), ('Head', 0.36)):
            R = rot_axe((1, 0, 0), a + 0.04 * np.sin(2 * np.pi * k / n))
            v['S'][k, I[b]] = R @ v['S'][k, I[b]]
        for cote in 'LR':
            v['S'][k, I[f'{cote} Clavicle']] = rot_axe((1, 0, 0), 0.16) @ v['S'][k, I[f'{cote} Clavicle']]
    F.main(v, 'L', lambda k, P: (0.17 + 0.05 * np.sin(2 * np.pi * k / n), 0.97 + 0.02 * np.cos(4 * np.pi * k / n), 0.36 + 0.05 * np.cos(2 * np.pi * k / n)), (0.6, -0.5, -0.6), (-0.35, -0.35, 1), (-0.2, -1, -0.2))
    F.main(v, 'R', lambda k, P: (-0.16 + 0.1 * np.sin(2 * np.pi * k / n + 1), 1.0 + 0.045 * np.sin(4 * np.pi * k / n), 0.40 + 0.07 * np.cos(2 * np.pi * k / n)), (-0.6, -0.5, -0.6), (0.35, -0.35, 1), (0.2, -1, -0.2))
    c['f.vend'] = v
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
    return c, {'h': H, 'f': F}


# --- Textures.
def image(nom, l, h, genre='color'):
    f = next(DEPOT.glob(f'Assets/Avatars/*/*/Textures/{nom}_{genre}.tga'))
    return np.asarray(Image.open(f).convert('RGB').resize((l, h), Image.LANCZOS), float) / 255


lum = lambda x: x @ np.array([0.3, 0.59, 0.11])


def teinter(src, masque, cible, force=1.0, detail=1.0):
    """Ramène la couleur moyenne de la zone à `cible` en gardant ombres et détails."""
    moy = src[masque].mean(0)
    r = np.clip(src / moy, 0, 3) ** detail
    return np.clip(src * (1 - force) + force * r * cible, 0, 1)


def peau_de(src):
    """Texels de peau : teinte orangée, ni gris, ni noirs."""
    mx, mn = src.max(2), src.min(2)
    return (src[..., 0] - src[..., 2] > 0.13) & (mx > 0.28) & (src[..., 0] >= src[..., 1]) & (mn > 0.05)


def grilles(l, h):
    x, y = np.meshgrid((np.arange(l) + 0.5) / l, (np.arange(h) + 0.5) / h)
    return x, y


def tissu(genre, coul, x, y):
    return motif(genre, coul, x * 1.75, y * 1.75, 0.004)


def corps_homme(t, peau):
    l, h = CORPS[2:]
    s = image('m001_body', l, h)
    x, y = grilles(l, h)
    cote = np.minimum(x, 1 - x)
    bras = (cote < 0.31) & (y > 0.55) & peau_de(s)
    pant = (cote < 0.31) & (y < 0.425)
    centre = (cote > 0.315) & (y < 0.86)
    manche = (cote < 0.315) & (y >= 0.425) & (y < 0.61) & ~bras
    haut = centre | manche
    out = s.copy()
    g = lum(s)
    for z, (genre, coul), k in ((haut, t['haut'], 0.8), (pant, t['bas'], 0.75)):
        ref = np.median(g[z])
        o = np.clip(g / ref, 0.15, 1.9) ** k
        out[z] = (tissu(genre, coul, x, y) * np.minimum(o, 1.35)[..., None])[z]
    out[bras] = teinter(s, bras, peau * 1.02, detail=0.8)[bras]
    pied = ~haut & ~bras & ~pant
    if t.get('pieds') == 'sandales':
        # Pied nu dans une sandale : semelle et deux brides sombres.
        bride = (np.abs((y * 26) % 3 - 1.5) < 0.42) | (g < 0.10)
        o = np.clip(g / 0.22, 0.5, 1.25)[..., None]
        out[pied] = (np.where(bride[..., None], np.array([0.13, 0.08, 0.05]), peau) * o)[pied]
    if 'gilet' in t:
        c = rvb(t['gilet'])
        o = np.clip(g / np.median(g[centre]), 0.3, 1.5) ** 0.7
        col = np.ones_like(s) * c
        for a, b in ((0.10, 0.135), (0.20, 0.235), (0.655, 0.69), (0.755, 0.79)):
            col[(y > a) & (y < b)] = (0.82, 0.84, 0.82)
        out[centre] = (col * o[..., None])[centre]
        col_ = (np.hypot((x - 0.5) * 1.1, y - 0.46) < 0.075) & centre  # la chemise dépasse à l'encolure
        out[col_] = (tissu(*t['haut'], x, y) * o[..., None])[col_]
    return out


def corps_boubou(t, peau):
    l, h = CORPS[2:]
    s = image('m204_body', l, h)
    x, y = grilles(l, h)
    cote = np.minimum(x, 1 - x)
    main = (y > 0.835) & (cote < 0.235)
    pied = (y > 0.69) & (cote > 0.2) & (cote < 0.335) & (lum(s) < 0.45)
    g = lum(s)
    o = np.clip(g / np.median(g[~main & ~pied]), 0.2, 1.3) ** 1.3
    out = tissu(*t['haut'], x, y) * o[..., None]
    if 'broderie' in t:  # encolure et plastron brodés
        d = np.maximum(np.abs(x - 0.5) - 0.035, np.abs(y - 0.56) - 0.075)
        fil = (np.abs(d) < 0.006) | ((d < 0) & (np.sin(y * 260) * np.sin(x * 420) > 0.35))
        out[fil] = (rvb(t['broderie']) * o[..., None])[fil]
    out[main] = teinter(s, main & peau_de(s), peau, detail=0.8)[main]
    out[pied] = s[pied] * 0.8
    return out


def corps_femme(t, peau):
    l, h = CORPS[2:]
    s = image('f022_body', l, h)
    nrm = image('f022_body', l, h, 'normal')
    x, y = grilles(l, h)
    cote = np.minimum(x, 1 - x)
    centre = (cote > 0.305) & (y < 0.86)
    pk = peau_de(s) & ~centre
    out = s * 0.8
    # Le motif d'origine empêche de lire les plis dans la couleur : on les prend dans le relief.
    n = nrm - gaussian_filter(nrm, (25, 25, 0))
    pli = np.clip(1 + 1.3 * n[..., 1] + 0.7 * n[..., 0], 0.55, 1.4)
    omb = 1 - 0.28 * np.exp(-((y - 0.43) / 0.05) ** 2) * (np.abs(x - 0.5) < 0.09)
    out[centre] = (tissu(*t['haut'], x, y) * (pli * omb)[..., None])[centre]
    jambes = pk & (y > 0.27)
    mains = pk & (y <= 0.27)
    # Le modèle d'origine porte un tatouage au bras : on le recouvre de la peau voisine.
    tat = (cote > 0.225) & (cote < 0.315) & (y > 0.285) & (y < 0.345)
    s[tat] = s[pk & (y > 0.36) & (y < 0.44)].mean(0)
    pk |= tat
    jambes |= tat
    for z in (jambes, mains):
        out[z] = teinter(s, z, peau, detail=0.75)[z]
    return out


def tete(t, peau):
    l, h = TETE[2:]
    nom = t['tete']
    s = image(nom + '_head', l, h)
    x, y = grilles(l, h)
    # Peau de référence : joues et front, au centre du visage.
    ref = (np.abs(x - 0.5) < 0.13) & (y > 0.28) & (y < 0.42) & peau_de(s)
    if ref.sum() < 50:
        ref = (np.abs(x - 0.5) < 0.13) & (y > 0.28) & (y < 0.42)
    moy = s[ref].mean(0)
    g, gm = lum(s), lum(moy)
    # Les cheveux, sourcils et barbes restent sombres ; seule la peau change de teinte.
    a = lisse(0.42 * gm, 0.8 * gm, g)[..., None]
    out = s * (1 - a) * 0.75 + a * np.clip((s / moy) ** 0.85 * peau, 0, 1)
    out = np.where((g < 0.42 * gm)[..., None], s * np.minimum(1, 0.10 / max(0.05, np.median(g[g < 0.42 * gm]))) if t.get('cheveux') else s * 0.75, out)
    # Lèvres un peu plus chaudes que la peau, comme sur les photos d'origine.
    bouche = np.exp(-(((x - 0.5) / 0.055) ** 2 + ((y - 0.405) / 0.018) ** 2))[..., None]
    out = out * (1 - 0.35 * bouche) + 0.35 * bouche * out * [1.12, 0.86, 0.86]
    bas = y > 0.58
    oeil = (x < 0.36) & (y > 0.72)
    out[oeil] = s[oeil]
    if nom == 'm204':  # calotte
        cal = bas & ~(x < 0.36) | ((y > 0.62) & (y < 0.78) & (x > 0.1))
        o = np.clip(g / np.median(g[cal & (g > 0.1)]), 0.3, 1.5)[..., None]
        out[cal] = (rvb(t.get('calotte', '#d9d2c0')) * o)[cal]
    return np.clip(out, 0, 1)


BRUN = {'ebene': '#5a3929', 'cacao': '#6d4733', 'noisette': '#83583d', 'fonce': '#4d3125'}
B, N = '#f3ecd8', '#17181c'
TENUES = [
    # hommes : modèles conducteur, homme, casquette
    dict(m=['conducteur'], tete='m007', peau='cacao', haut=('uni', ['#c9ccd0']), bas=('uni', ['#39425a']), gilet='#e8a21a', pieds='sandales'),
    dict(m=['homme', 'casquette'], tete='m007', peau='ebene', haut=('medaillons', ['#154a86', B, '#e39a1d', '#b3261e']), bas=('uni', ['#2e3036']), pieds='sandales'),
    dict(m=['homme', 'casquette', 'glacier'], tete='m102', peau='cacao', haut=('carreaux', ['#d8dfe6', '#4c79ab', '#b03a2e']), bas=('uni', ['#5d6d83'])),
    dict(m=['homme', 'casquette'], tete='m102', peau='fonce', haut=('uni', ['#1f7a4d']), bas=('uni', ['#8b7650']), pieds='sandales'),
    dict(m=['homme'], tete='m007', peau='noisette', haut=('feuilles', ['#7a2130', '#e6a92c', '#f0e2bd', '#2a5d4a']), bas=('uni', ['#1f2a44'])),
    dict(m=['homme'], tete='m102', peau='cacao', haut=('uni', ['#e9e6dc']), bas=('uni', ['#33363c'])),
    dict(m=['boubou'], tete='m204', peau='ebene', haut=('uni', ['#8fb3cf']), broderie='#f4efe0', calotte='#f0eadb'),
    dict(m=['boubou'], tete='m204', peau='cacao', haut=('uni', ['#ece5d2']), broderie='#a9854a', calotte='#6a4326'),
    # femmes : corsage et pagne assortis, foulard assorti ou uni
    dict(m=['marchande', 'porteuse'], tete='f014', peau='cacao', haut=('medaillons', ['#d9541e', '#f6d24a', '#1c3f7a', B]), foulard=None),
    dict(m=['marchande', 'porteuse'], tete='f014', peau='ebene', haut=('eventails', ['#123f73', '#f1e6c8', '#e2a321', '#a8242a', '#123f73']), foulard=('uni', ['#e2a321'])),
    dict(m=['marchande', 'porteuse'], tete='f014', peau='noisette', haut=('uni', ['#efe9dc']), pagne=('feuilles', ['#1d6b46', '#f0c330', '#d5452c', B]), foulard=('feuilles', ['#1d6b46', '#f0c330', '#d5452c', B])),
    dict(m=['mere'], tete='f011', peau='cacao', haut=('uni', ['#b5305c']), pagne=('losanges', ['#5b1f5e', '#f3b63a', '#e8e0cb', '#d4452f']), foulard=('losanges', ['#5b1f5e', '#f3b63a', '#e8e0cb', '#d4452f'])),
    dict(m=['mere'], tete='f011', peau='ebene', haut=('uni', ['#e7c94c']), pagne=('eventails', ['#0f6d78', B, '#d6602a', '#f0c948', '#0f6d78']), foulard=('uni', ['#0f6d78'])),
    dict(m=['jeune'], tete='f022', peau='noisette', haut=('losanges', ['#0e7a72', '#f5d565', '#e25a2b', B]), foulard=None),
    dict(m=['jeune'], tete='f022', peau='cacao', haut=('uni', ['#f2efe6']), pagne=('medaillons', ['#a01f3c', '#f2c94c', '#17375e', B]), foulard=None),
]


def tenue(t):
    A = np.ones((T, T, 3))

    def coller(img, z):
        A[z[1]:z[1] + z[3], z[0]:z[0] + z[2]] = img
    peau = rvb(BRUN[t['peau']])
    f = corps_boubou if t['m'][0] == 'boubou' else corps_homme if t['tete'][0] == 'm' else corps_femme
    coller(f(t, peau), CORPS)
    coller(tete(t, peau), TETE)
    if t['tete'][0] == 'f':
        pagne = t.get('pagne') or t['haut']
        l, h = PAGNE[2:]
        img = toile(*pagne, l, h, 1.35, 0.82)
        x, y = grilles(l, h)
        # Plis verticaux, ourlet, et bord du pagne rabattu sur le devant gauche.
        pli = 1 + 0.10 * np.sin(x * 57 + 2 * np.sin(y * 3)) * y + 0.07 * np.sin(x * 23 + 1) * y
        rab = 1 - 0.45 * np.exp(-((x - 0.085 - 0.02 * y) / 0.006) ** 2)
        pli = pli * rab * (1 - 0.25 * (y > 0.975)) * (0.86 + 0.14 * lisse(0, 0.12, y))
        coller(np.clip(img * pli[..., None], 0, 1), PAGNE)
        l, h = FOULARD[2:]
        x, y = grilles(l, h)
        img = toile(*(t['foulard'] or pagne), l, h, 0.75, 0.42)
        coller(np.clip(img * (1 + 0.13 * np.sin(y * 40 + 3 * np.sin(x * 9)))[..., None], 0, 1), FOULARD)
    return Image.fromarray((np.clip(A, 0, 1) * 255 + 0.5).astype(np.uint8))


# --- Écriture.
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

    som = {'os': OS, 'parents': [-1 if PARENT[n] is None else I[PARENT[n]] for n in OS], 'modeles': {}, 'clips': {}, 'tenues': [], 'repos': {}}
    for nom, f in MODELES.items():
        g = finir(f(), BUDGET.get(nom, (3000, 750)))
        n = len(g['pos'])
        assert n < 65536
        som['modeles'][nom] = {
            'sexe': 'h' if nom in ('conducteur', 'homme', 'casquette', 'glacier', 'boubou') else 'f', 'sommets': n,
            # Positions en 1/16000 de mètre, entre -2 et 2 m.
            'pos': ecrire(np.concatenate([np.round(g['pos'] * 16000), np.zeros((n, 1))], 1).astype('<i2')),
            'nor': ecrire(np.concatenate([np.round(g['nor'] * 127), np.zeros((n, 1))], 1).astype('i1')),
            'uv': ecrire(np.round(np.clip(g['uv'], 0, 1) * 65535).astype('<u2')),
            'col': ecrire(np.concatenate([np.round(np.clip(g['col'], 0, 1) * 255), np.full((n, 1), 255)], 1).astype('u1')),
            'os': ecrire(g['os'].astype('u1')), 'poids': ecrire(g['poids'].astype('u1')),
            'lods': [{'debut': ecrire(x.astype('<u2')), 'indices': len(x)} for x in g['lods']],
        }
        print(f'{nom:12s} {n:5d} sommets, triangles', [len(x) // 3 for x in g['lods']])
    clips, sq = animations()
    for g, s in sq.items():
        som['repos'][g] = np.round(s.O, 5).tolist()
    for nom, c in clips.items():
        S = sq[nom[0]]
        P = S.positions(c)
        # Position telle que : point = R * sommet + d
        d = P - np.einsum('nbij,bj->nbi', c['S'], S.O)
        q = quaternions(c['S'])
        som['clips'][nom] = {'debut': ecrire(np.concatenate([np.round(q * 32767), np.round(d * 8000)], 2).astype('<i2')), 'images': len(q), 'duree': round(c['duree'], 4), 'vitesse': round(c['vitesse'], 4), 'unique': c.get('unique', False)}
        print(f'{nom:16s} {len(q):3d} images, {c["duree"]:.2f} s, {c["vitesse"]:.2f} m/s')
    (SORTIE / 'personnages.bin').write_bytes(b''.join(blocs))
    for i, t in enumerate(TENUES):
        tenue(t).save(SORTIE / f'tenue-{i:02d}.webp', quality=82, method=6)
        som['tenues'].append(t['m'])
    (SORTIE / 'personnages.json').write_text(json.dumps(som, separators=(',', ':'), ensure_ascii=False))
    print('total', sum(f.stat().st_size for f in SORTIE.iterdir()) // 1024, 'Ko')


main()
