"""Gestes du joueur : courir, sauter, conduire, monter sur la moto, en descendre, être passager.

Les poses sur la moto sont calculées : on donne la place du bassin, des mains et des pieds
à quelques instants, et les bras et les jambes suivent. Repère du personnage : x à sa gauche,
z devant lui, origine au milieu de la moto, au sol. Mêmes repères que conducteur.ts.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

GUIDON = (0.325, 1.06, 0.325)
V = lambda *a: np.array(a, float)


def euler(x, y=0., z=0.):
    """Ordre YXZ, comme dans three.js."""
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])


def pose(**k):
    """Une pose debout au repos, dont on change ce qu'on veut."""
    p = dict(
        bassin=(0, 0.93, 0), incl=(0, 0, 0), dos=(0.02, 0.03, 0.03), torsion=0., cou=0.05, tete=(0, 0, 0),
        mainG=(0.27, 0.80, 0.05), mainD=(-0.27, 0.80, 0.05), doigtsG=(0.05, -1, 0.15), doigtsD=(-0.05, -1, 0.15),
        paumeG=(-1, -0.1, -0.1), paumeD=(1, -0.1, -0.1), serreG=0.3, serreD=0.3,
        coudeG=(0.5, -0.3, -1), coudeD=(-0.5, -0.3, -1),
        piedG=(0.1, 0.105, -0.03), piedD=(-0.1, 0.105, -0.03), semG=(0, 0.12), semD=(0, -0.12),
        genouG=(0.15, 0, 1), genouD=(-0.15, 0, 1))
    assert set(k) <= set(p), set(k) - set(p)
    p.update(k)
    return p


ASSIS = dict(incl=(0.02, 0, 0), dos=(0.1, 0.17, 0.22), cou=0.24, tete=(0.1, 0, 0))


def poignees(cotes='GD'):
    k = {}
    for c in cotes:
        s = 1 if c == 'G' else -1
        k |= {f'main{c}': (s * (GUIDON[0] - 0.012), GUIDON[1] + 0.036, GUIDON[2] - 0.082), f'doigts{c}': (s * 0.12, -0.1, 1),
              f'paume{c}': (0, -1, -0.1), f'serre{c}': 1.0, f'coude{c}': (s * 0.75, -0.65, -0.35)}
    return k


def repose(c, z=-0.2, x=0.185, y=0.415):
    s = 1 if c == 'G' else -1
    return {f'pied{c}': (s * x, y, z), f'sem{c}': (0.1, s * 0.12), f'genou{c}': (s * 0.32, 0.25, 1)}


SOL = dict(piedG=(0.3, 0.105, -0.06), semG=(0, 0.12), genouG=(0.32, 0.25, 1))


def articuler(sq, OS, I, PARENT, base, rot_axe, p):
    S = np.tile(np.eye(3), (len(OS), 1, 1))
    P = np.zeros((len(OS), 3))
    O = sq.O

    def enchainer(b):
        pa = I[PARENT[OS[b]]]
        P[b] = P[pa] + S[pa] @ (O[b] - O[pa])

    def membre(a, b, c, cible, s, s0):
        enchainer(a)
        l1, l2 = np.linalg.norm(O[b] - O[a]), np.linalg.norm(O[c] - O[b])
        v = cible - P[a]
        d = min(np.linalg.norm(v), l1 + l2 - 0.004)
        v /= np.linalg.norm(v)
        s = s - v * (s @ v)
        s /= np.linalg.norm(s)
        x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        m = P[a] + v * x + s * np.sqrt(max(0, l1 * l1 - x * x))
        S[a] = base(m - P[a], s) @ base(O[b] - O[a], s0).T
        S[b] = base(P[a] + v * d - m, s) @ base(O[c] - O[b], s0).T
        enchainer(b)
        enchainer(c)

    P[I['Pelvis']] = p['bassin']
    S[I['Pelvis']] = euler(*p['incl'])
    lacet, roulis = p['incl'][1], p['incl'][2]
    # Le dos se penche en plus du bassin ; il se redresse peu à peu quand le bassin roule.
    for n, a, f in zip(('Spine', 'Spine1', 'Spine2'), p['dos'], (0.3, 0.65, 1)):
        S[I[n]] = euler(a + p['incl'][0] * (1 - f), lacet + p['torsion'] * f, roulis * (1 - 0.7 * f))
        enchainer(I[n])
    S[I['Neck']] = euler(p['cou'], lacet * 0.5 + p['torsion'] * 0.5 + p['tete'][1] * 0.4)
    enchainer(I['Neck'])
    S[I['Head']] = euler(*p['tete'])
    enchainer(I['Head'])
    for c, C, s in (('L', 'G', 1), ('R', 'D', -1)):
        k = lambda n: I[f'{c} {n}']
        S[k('Clavicle')] = S[I['Spine2']] @ euler(0, -s * 0.1 * p[f'serre{C}'], 0)
        enchainer(k('Clavicle'))
        membre(k('UpperArm'), k('Forearm'), k('Hand'), p[f'main{C}'], p[f'coude{C}'], V(0, 0, -1))
        axe = O[k('Finger2')] - O[k('Hand')]
        main = base(p[f'doigts{C}'], p[f'paume{C}']) @ base(axe, np.cross(axe, V(0, 0, 1)) * s).T
        S[k('Hand')] = main
        # Les doigts se referment vers la paume, autour de l'axe qui traverse la main.
        d = p[f'doigts{C}'] / np.linalg.norm(p[f'doigts{C}'])
        q = p[f'paume{C}'] - d * (p[f'paume{C}'] @ d)
        pli = np.cross(d, q)
        pli /= np.linalg.norm(pli)
        for n, a in (('Finger0', 0.25), ('Finger2', 1.0), ('Finger21', 2.3)):
            S[k(n)] = rot_axe(pli, a * p[f'serre{C}']) @ main
            enchainer(k(n))
        membre(k('Thigh'), k('Calf'), k('Foot'), p[f'pied{C}'], p[f'genou{C}'], V(0, 0, 1))
        S[k('Foot')] = S[k('Toe0')] = euler(*p[f'sem{C}'])
        enchainer(k('Toe0'))
    return S, P[I['Pelvis']].copy()


def suite(outils, cles, duree, boucle=False):
    """Passe par les poses `cles` = [(instant, pose), ...], à 15 images/s."""
    t = [a for a, _ in cles]
    courbes = {n: PchipInterpolator(t, np.array([p[n] for _, p in cles], float)) for n in cles[0][1]}
    n = round(duree * 15) + (0 if boucle else 1)
    r = [articuler(*outils, {k: f(i / 15) for k, f in courbes.items()}) for i in range(n)]
    return {'S': np.array([a for a, _ in r]), 'pelvis': np.array([b for _, b in r]), 'duree': (n if boucle else n - 1) / 15, 'vitesse': 0.0, 'unique': not boucle}


def melange_marche(a, b, moyenne_rot, k=0.5):
    """Course entre deux allures : même phase du pas, vitesse et durée moyennes."""
    duree = a['duree'] * (1 - k) + b['duree'] * k
    n = round(duree * 15)

    def lire(c, u):
        m = len(c['S'])
        x = (u % 1) * m
        i, t = int(x), x - int(x)
        j = (i + 1) % m
        return np.array([moyenne_rot(p, q, t) if t > 1e-6 else p for p, q in zip(c['S'][i], c['S'][j])]), c['pelvis'][i] * (1 - t) + c['pelvis'][j] * t
    # Les deux courses ne partent pas du même pied : on cherche le décalage qui les met en phase.
    pas = [lire(a, i / 12)[0] for i in range(12)]
    dec = min(np.arange(24) / 24, key=lambda d: sum(((pas[i] - lire(b, i / 12 + d)[0]) ** 2).sum() for i in range(12)))
    S, pel = [], []
    for i in range(n):
        (A, p), (B, q) = lire(a, i / n), lire(b, i / n + dec)
        S.append([moyenne_rot(x, y, k) for x, y in zip(A, B)])
        pel.append(p * (1 - k) + q * k)
    dist = a['vitesse'] * a['duree'] * (1 - k) + b['vitesse'] * b['duree'] * k
    return {'S': np.array(S), 'pelvis': np.array(pel), 'duree': duree, 'vitesse': dist / duree}


def clips(H, F, OS, I, PARENT, base, rot_axe, moyenne_rot):
    h, f = (H, OS, I, PARENT, base, rot_axe), (F, OS, I, PARENT, base, rot_axe)
    c = {'h.court': melange_marche(H.clip('m_run_neutral_02', marche=True), H.clip('m_run_fast_01', marche=True), moyenne_rot)}

    def conduit(k):
        a = 0.006 * np.sin(k)
        q = ASSIS | dict(dos=(0.1 + a, 0.17 + a, 0.22 + a), tete=(0.1, 0.05 * np.sin(k), 0))
        return pose(bassin=(0, 0.925, -0.235), **q, **poignees(), **repose('G'), **repose('D'))
    c['h.conduit'] = suite(h, [(i * 0.5, conduit(np.pi * i / 2)) for i in range(5)], 2.0, True)

    def passager(k, g):
        a = 0.008 * np.sin(k)
        s = 0.0 if g == 'h' else 0.02
        return pose(bassin=(0, 0.965, -0.62), incl=(-0.03, 0, 0), dos=(0.02 + a, 0.06 + a, 0.08 + a), cou=0.1, tete=(0.02, 0.18 * np.sin(k), 0),
                    mainG=(0.15 + s, 0.99, -0.27), mainD=(-0.15 - s, 0.99, -0.27), doigtsG=(-0.25, -0.45, 1), doigtsD=(0.25, -0.45, 1),
                    paumeG=(-0.25, -1, -0.4), paumeD=(0.25, -1, -0.4), serreG=0.35, serreD=0.35,
                    coudeG=(0.6, -0.5, -0.6), coudeD=(-0.6, -0.5, -0.6), **repose('G', -0.46, 0.2, 0.46), **repose('D', -0.46, 0.2, 0.46))
    for g, o in (('h', h), ('f', f)):
        c[f'{g}.passager'] = suite(o, [(i * 0.75, passager(np.pi * i / 2, g)) for i in range(5)], 3.0, True)

    x, z = 0.75, -0.235
    debout = pose(bassin=(x, 0.93, z), piedG=(x + 0.1, 0.105, z - 0.03), piedD=(x - 0.1, 0.105, z - 0.03),
                  mainG=(x + 0.27, 0.80, z + 0.05), mainD=(x - 0.27, 0.80, z + 0.05))
    droite = dict(genouD=(-0.3, -0.5, 0.8))
    approche = pose(bassin=(0.55, 0.91, -0.22), incl=(0.12, -0.05, 0), dos=(0.2, 0.26, 0.3), cou=0.3, tete=(0.2, -0.15, 0),
                    piedG=(0.62, 0.17, -0.12), semG=(0.25, 0.1), piedD=(0.62, 0.105, -0.27),
                    **(poignees('GD') | dict(mainD=(-0.05, 1.05, 0.22), serreG=0.7, serreD=0.5)))
    elan = pose(bassin=(0.40, 0.92, -0.20), incl=(0.35, -0.1, 0.22), dos=(0.42, 0.45, 0.45), cou=0.3, tete=(0.2, -0.1, 0),
                **SOL | dict(piedG=(0.40, 0.105, -0.10)), piedD=(0.52, 0.45, -0.72), semD=(0.9, 0), **droite, **poignees())
    haut = pose(bassin=(0.24, 0.97, -0.18), incl=(0.55, -0.12, 0.38), dos=(0.55, 0.5, 0.48), cou=0.3, tete=(0.2, -0.05, 0),
                **SOL | dict(piedG=(0.36, 0.105, -0.08)), piedD=(0.06, 1.05, -0.86), semD=(1.2, 0.1), genouD=(-0.9, -0.1, 0.4), **poignees())
    passe = pose(bassin=(0.10, 0.99, -0.21), incl=(0.25, -0.05, 0.2), dos=(0.3, 0.33, 0.34), cou=0.28, tete=(0.15, 0, 0),
                 **SOL, piedD=(-0.42, 0.80, -0.55), semD=(0.6, -0.2), genouD=(-0.9, 0.3, 0.8), **poignees())
    pose_ = pose(bassin=(0.035, 0.915, -0.235), **ASSIS | dict(incl=(0.04, 0, -0.03)), **SOL, **repose('D'), **poignees())
    assis = pose(bassin=(0.035, 0.895, -0.235), **ASSIS | dict(incl=(0.02, 0, -0.05)), **SOL, **repose('D'), **poignees())
    monte = [(0, debout), (0.27, approche), (0.5, elan), (0.72, haut), (0.92, passe), (1.12, pose_), (1.2, assis)]
    c['h.monte'] = suite(h, monte, 1.2)
    m = c['h.monte']
    c['h.descend'] = m | {'S': m['S'][::-1].copy(), 'pelvis': m['pelvis'][::-1].copy()}

    # Saut : on se ramasse, on pousse, les genoux montent, on amortit. La hauteur vient du jeu.
    bras = lambda y, z, e: dict(mainG=(0.3 + e, y, z), mainD=(-0.3 - e, y, z), coudeG=(0.7, -0.4, -0.7), coudeD=(-0.7, -0.4, -0.7))
    creux = pose(bassin=(0, 0.74, -0.08), incl=(0.35, 0, 0), dos=(0.45, 0.5, 0.5), cou=0.25, tete=(0.05, 0, 0), **bras(0.75, -0.28, 0.02))
    pousse = pose(bassin=(0, 0.96, 0.02), incl=(0.05, 0, 0), dos=(0.05, 0.05, 0.03), **bras(1.2, 0.36, 0.05), doigtsG=(0, 0.5, 1), doigtsD=(0, 0.5, 1),
                  piedG=(0.1, 0.14, -0.08), piedD=(-0.1, 0.14, -0.08), semG=(0.6, 0.1), semD=(0.6, -0.1))
    air = pose(bassin=(0, 0.95, 0), incl=(0.15, 0, 0), dos=(0.2, 0.22, 0.2), **bras(1.12, 0.3, 0.16), doigtsG=(0.3, 0.1, 1), doigtsD=(-0.3, 0.1, 1),
               piedG=(0.12, 0.42, 0.06), piedD=(-0.12, 0.26, -0.28), semG=(0.2, 0.1), semD=(0.6, -0.1))
    touche = pose(bassin=(0, 0.88, -0.03), incl=(0.18, 0, 0), dos=(0.2, 0.22, 0.2), **bras(1.0, 0.2, 0.14))
    c['h.saute'] = suite(h, [(0, pose()), (0.1, creux), (0.2, pousse), (0.36, air), (0.52, touche), (0.6, creux | dict(bassin=(0, 0.79, -0.06))), (0.7333, pose())], 0.7333)
    return c
