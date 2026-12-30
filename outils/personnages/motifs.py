"""Tissus dessinés par le code, dans l'esprit des pagnes imprimés. Aucun motif de marque n'est copié."""
import numpy as np


def rvb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def adoucir(d, e):
    """1 à l'intérieur (d < 0), 0 dehors, bord de largeur e."""
    return np.clip(0.5 - d / e, 0, 1)[..., None]


def motif(genre, couleurs, u, v, e):
    """Couleur du tissu aux points (u, v), en mètres. `e` : taille d'un pixel, pour lisser les bords."""
    c = [rvb(x) for x in couleurs]
    img = np.ones(u.shape + (3,)) * c[0]

    def poser(d, i):
        nonlocal img
        a = adoucir(d, e)
        img = img * (1 - a) + c[i % len(c)] * a

    if genre == 'uni':
        pass
    elif genre == 'medaillons':
        t = 0.17
        lig = np.floor(v / (t * 0.87))
        x = (u + (lig % 2) * t / 2) % t - t / 2
        y = v % (t * 0.87) - t * 0.435
        r, a = np.hypot(x, y), np.arctan2(y, x)
        poser(r - 0.073, 1)
        poser(r - 0.063 - 0.006 * np.cos(12 * a), 2)
        poser(r - 0.042, 0)
        poser(r - 0.026 - 0.012 * np.cos(6 * a), 1)
        poser(r - 0.010, 3)
        for k in range(12):
            b = k * np.pi / 6
            poser(np.hypot(x - 0.083 * np.cos(b), y - 0.083 * np.sin(b)) - 0.0035, 3)
    elif genre == 'eventails':
        t = 0.12
        for k in (3, 2, 1, 0):
            lig = np.floor(v / (t / 2)) + k
            x = (u + (lig % 2) * t / 2) % t - t / 2
            y = lig * t / 2 - v
            r = np.hypot(x, y)
            for j, ray in enumerate((0.060, 0.050, 0.038, 0.026, 0.013)):
                poser(r - ray, j + 1 if j % 2 == 0 else 0)
    elif genre == 'feuilles':
        t = 0.13
        lig = np.floor(v / t)
        x = (u + (lig % 2) * t / 2) % t - t / 2
        y = v % t - t / 2
        for s, i in ((1, 1), (-1, 2)):
            p, q = (x + s * y) * 0.707, (y - s * x) * 0.707
            f = np.abs(q) - 0.022 * np.clip(1 - (p / 0.062) ** 2, 0, None)
            poser(f, i)
            poser(np.maximum(np.abs(q) - 0.0018, np.abs(p) - 0.05), 3)
        poser(np.hypot(x, y) - 0.009, 3)
        x2, y2 = (u + (lig % 2) * t / 2 + t / 2) % t - t / 2, y
        for k in range(5):
            b = k * 2 * np.pi / 5
            poser(np.hypot(x2 - 0.012 * np.cos(b), y2 - 0.012 * np.sin(b)) - 0.007, 2)
    elif genre == 'losanges':
        tx, ty = 0.09, 0.13
        d = np.abs(u % tx - tx / 2) / (tx / 2) + np.abs(v % ty - ty / 2) / (ty / 2)
        for s, i in ((0.92, 1), (0.72, 0), (0.55, 2), (0.3, 3)):
            poser((d - s) * 0.035, i)
    elif genre == 'carreaux':
        for w, i in ((u, 1), (v, 1)):
            a = 0.45 * adoucir(np.abs(w % 0.06 - 0.03) - 0.013, e)
            img = img * (1 - a) + c[i] * a
        for w in (u, v):
            a = 0.8 * adoucir(np.abs((w + 0.03) % 0.06 - 0.03) - 0.0015, e)
            img = img * (1 - a) + c[2 % len(c)] * a
    elif genre == 'rayures':
        poser(np.abs(u % 0.05 - 0.025) - 0.009, 1)
        poser(np.abs(u % 0.05 - 0.025) - 0.0025, 2)
    return np.clip(img, 0, 1)


def toile(genre, couleurs, l, h, larg_m, haut_m):
    u, v = np.meshgrid((np.arange(l) + 0.5) / l * larg_m, (np.arange(h) + 0.5) / h * haut_m)
    return motif(genre, couleurs, u, v, larg_m / l * 1.5)
