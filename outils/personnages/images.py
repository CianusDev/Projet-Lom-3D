"""Images des pièces : quatre poids par point, sans aucune couleur de vêtement ni de peau.

Corps : ombrage de la peau, du haut, du bas, puis ce qui garde sa propre clarté (chaussures, montre).
Tête : ombrage de la peau, du couvre-chef d'origine, des cheveux, puis yeux.
Le jeu multiplie chaque ombrage par la couleur ou le tissu tiré au sort pour la personne.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

C = 640  # côté d'une image

# Zones (c0, c1, y0, y1), avec c = distance au bord gauche ou droit : les dépliages sont symétriques.
# `peau` : là où l'image montre de la peau. `nu` : toute la zone. `pli` : l'ombrage vient du relief,
# quand l'image d'origine porte un motif ou une marque qu'on ne veut pas garder.
CORPS = {
    'm001_body': dict(bas=[(0, .31, 0, .435)], haut=[(.315, .5, 0, .86), (0, .315, .435, .61)], peau=[(0, .31, .55, 1)]),
    'm110_body': dict(bas=[(0, .31, 0, .435)], haut=[(.31, .5, 0, .73), (.38, .5, .7, .8), (0, .315, .435, .845)], nu=[(0, .25, .845, 1)]),
    'm016_body': dict(bas=[(0, .3, 0, .435)], haut=[(.3, .5, 0, .87), (0, .3, .435, .84)], nu=[(0, .25, .835, 1)], clair=True),
    'm017_body': dict(bas=[(0, .31, 0, .44)], haut=[(.32, .5, 0, .87), (0, .315, .43, .578)], nu=[(0, .3, .578, .72), (0, .235, .72, 1)], pli=[(.4, .5, .5, .72)], tache=[(0, .3, .72, .85)]),
    'm014_body': dict(bas=[(0, .29, 0, .455)], haut=[(.29, .5, 0, 1), (0, .305, .44, .732)], nu=[(0, .25, .732, 1)]),
    'm012_body': dict(bas=[(0, .3, 0, .455)], haut=[(.31, .5, .14, .9), (.27, .4, .4, .75), (0, .3, .44, .845)], nu=[(0, .25, .845, 1)]),
    'm002_body': dict(bas=[(0, .31, 0, .248)], haut=[(.32, .5, 0, .93), (0, .31, .435, .615)], nu=[(0, .31, .248, .435), (0, .3, .615, .7), (0, .23, .7, 1)], pli=[(.3, .5, 0, .93), (0, .31, .435, .615)]),
    'm301_body': dict(bas=[(0, .3, 0, .2)], haut=[(.25, .5, .05, .85), (0, .27, .31, .57)], nu=[(0, .285, .2, .31), (0, .29, .59, .73), (0, .23, .73, 1)], pli=[(0, .5, 0, .2), (.25, .5, .05, .85), (0, .27, .31, .57)]),
    'm204_body': dict(bas=[(0, .33, 0, .44)], haut=[(.33, .5, 0, 1), (0, .33, .43, .84), (.27, .36, .44, .7)], nu=[(0, .235, .838, 1)], sombre=[(.2, .335, .69, 1)]),
    'f022_body': dict(haut=[(.305, .5, 0, .86)], peau=[(0, .305, 0, 1)], pli=[(.305, .5, 0, .86)], tache=[(.225, .315, .285, .345)]),
    'f152_body': dict(bas=[(0, .3, .59, 1), (.47, .5, .485, .82), (.33, .5, .82, .9)], haut=[(.33, .5, 0, .485), (.285, .33, .28, .53), (.31, .47, .485, .82), (.3, .5, .9, 1)], peau=[(0, .285, .28, .53), (0, .2, 0, .27)]),
    'f169_body': dict(bas=[(0, .31, .53, 1)], haut=[(.265, .5, .15, .9), (0, .28, .465, .53)], peau=[(0, .3, .28, .5), (0, .2, 0, .27)], pli=[(.28, .4, .7, .85)]),
    'f008_body': dict(bas=[(0, .33, .56, 1)], haut=[(.335, .5, 0, .775)], nu=[(0, .335, .27, .53), (0, .2, 0, .27)], pli=[(.42, .5, .47, .62)]),
    'f006_body': dict(bas=[(0, .335, .55, 1)], haut=[(.33, .5, 0, .88), (.285, .34, .28, .53)], peau=[(0, .3, .27, .53), (0, .2, 0, .27), (.42, .5, .4, .55)]),
    'cm012_body': dict(bas=[(0, .3, 0, .235)], haut=[(.315, .5, 0, .9), (0, .3, .43, .59)], nu=[(0, .3, .235, .43), (0, .3, .59, .72), (0, .235, .72, 1)], pli=[(.4, .5, .55, .73)]),
    'cf011_body': dict(bas=[(0, .315, .635, 1)], haut=[(.33, .5, 0, 1), (0, .33, .36, .635)], peau=[(0, .205, 0, .27)]),
}


def ouvrir(depot, nom, genre='color'):
    f = next(depot.glob(f'Assets/Avatars/*/*/Textures/{nom}_{genre}.tga'))
    return np.asarray(Image.open(f).convert('RGB').resize((C, C), Image.LANCZOS), float) / 255


lum = lambda x: x @ np.array([0.3, 0.59, 0.11])


def lisse(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def peau_de(src):
    """Points de peau : teinte orangée, ni gris, ni noirs."""
    mx, mn = src.max(2), src.min(2)
    return (src[..., 0] - src[..., 2] > 0.13) & (mx > 0.28) & (src[..., 0] >= src[..., 1]) & (mn > 0.03)


def boucher(img, vide):
    """Remplit ce que le modèle n'utilise pas avec le bord le plus proche : pas de liseré sombre aux coutures."""
    i = distance_transform_edt(vide, return_distances=False, return_indices=True)
    return img[tuple(i)]


def reperes():
    x, y = np.meshgrid((np.arange(C) + 0.5) / C, (np.arange(C) + 0.5) / C)
    return x, y, np.minimum(x, 1 - x)


def corps(depot, nom, gilet=False):
    z = CORPS[nom]
    s, nrm = ouvrir(depot, nom), ouvrir(depot, nom, 'normal')
    vide = s.max(2) < 0.012
    x, y, c = reperes()
    dans = lambda r: np.any([(c >= a) & (c <= b) & (y >= d) & (y <= e) for a, b, d, e in r], 0) if r else np.zeros((C, C), bool)
    haut, bas = dans(z.get('haut')), dans(z.get('bas'))
    haut &= ~bas
    peau = dans(z.get('nu')) | (dans(z.get('peau')) & peau_de(s))
    if 'sombre' in z:  # chaussures prises dans la zone du vêtement
        haut &= ~(dans(z['sombre']) & (lum(s) < 0.45))
    fixe = ~(haut | bas | peau)
    if 'clair' in z:  # chemise et cravate sous la veste
        violet = (s[..., 0] - s[..., 1] > 0.06) & (s[..., 2] - s[..., 1] > 0.06)
        cravate = violet & (c > 0.482 - 0.05 * lisse(.47, .6, y)) & (y > .43)
        fixe |= violet
        haut &= ~violet
    for t in [z.get('tache')] if 'tache' in z else []:
        k = dans(t) & peau
        s[k] = np.median(s[peau & ~k], 0)
    g = lum(s)
    n = nrm - gaussian_filter(nrm, (25, 25, 0))
    relief = np.clip(1 + 1.0 * n[..., 1] + 0.6 * n[..., 0], 0.6, 1.4)
    out = np.zeros((C, C, 4))
    plis = dans(z.get('pli'))
    for i, m, k in ((0, peau, 0.8), (1, haut, 0.8), (2, bas, 0.75)):
        m = m & ~vide
        if m.sum() < 50:
            continue
        o = np.clip(g / np.median(g[m]), 0.2, 1.7) ** k
        if i:
            o = np.where(plis, relief ** 1.3, o * relief ** 0.4)
        out[..., i] = np.where(m, np.minimum(o, 1.4) * 0.5, 0)
    out[..., 3] = np.where(fixe, np.clip(g, 0.03, 0.72), 0)
    if 'clair' in z:
        out[..., 3] = np.where(violet, np.where(cravate, 0.12, np.clip(g / np.median(g[violet]), 0.6, 1.1) * 0.86), out[..., 3])
    if gilet:
        torse = (c > .315) & (y < .86) & haut
        o = np.clip(g / np.median(g[torse]), 0.3, 1.4) ** 0.7
        bande = np.any([(y > a) & (y < b) for a, b in ((.10, .135), (.20, .235), (.655, .69), (.755, .79))], 0)
        col = np.hypot((x - .5) * 1.1, y - .46) < .075
        t = torse & ~col
        out[t, 1] = 0
        # Au-dessus de 0,8, le jeu laisse la clarté telle quelle : ce sont les bandes réfléchissantes.
        out[..., 3] = np.where(t, np.where(bande, np.clip(0.9 * o, 0.84, 1), np.clip(0.66 * o, 0.1, 0.76)), out[..., 3])
    return finir(boucher(out, vide))


def boucles(graine=3):
    """Texture de cheveux crépus : petites boucles serrées."""
    r = np.random.default_rng(graine).normal(size=(C, C))
    b = gaussian_filter(r, 1.1, mode='wrap') - gaussian_filter(r, 2.6, mode='wrap')
    return np.clip(1 + 0.42 * b / b.std() * 0.6, 0.45, 1.7)


def tete(depot, nom):
    s = ouvrir(depot, nom)
    vide = s.max(2) < 0.012
    x, y, c = reperes()
    ref = (np.abs(x - .5) < .13) & (y > .28) & (y < .42)
    if (ref & peau_de(s)).sum() > 500:
        ref &= peau_de(s)
    moy = s[ref].mean(0)
    g, gm = lum(s), lum(moy)
    oeil = (x < .32) & (y > .715)
    coiffe = np.zeros((C, C), bool)
    if nom == 'm204_head':
        coiffe = ((y > .58) & (x >= .36)) | ((y > .62) & (y < .78) & (x > .1))
        oeil &= ~coiffe
    elif nom == 'm110_head':
        coiffe = ((y < .19) & ((c < .33))) | ((y > .69) & (x > .2))
        oeil &= ~coiffe
    elif nom == 'cf011_head':
        # Tout ce qui entoure le visage est du voile.
        bord = np.hypot((x - .5) / .235, (y - .37) / .225)
        coiffe = (bord > 1) | ((bord > .72) & ~peau_de(s))
        coiffe &= ~oeil
    # Cheveux, sourcils et barbe : plus sombres que la peau.
    seuil = (.30, .55) if nom == 'cm012_head' else (.42, .78)
    a = lisse(seuil[0] * gm, seuil[1] * gm, g)
    visage = (np.abs(x - .5) < .2) & (y > .2) & (y < .56)
    if nom == 'cf011_head':  # sous le voile, seuls les sourcils sont des poils
        a = np.where((np.abs(x - .5) < .13) & (y > .27) & (y < .36), a, 1)
    if nom[0] == 'f':  # reflets clairs du chignon, tout en haut et tout en bas de l'image : ce ne sont pas de la peau
        a = np.where((y > .84) | (y < .07), 0, a)
    out = np.zeros((C, C, 4))
    teinte = np.clip(g / gm, 0.35, 1.5) ** .85
    levres = np.exp(-(((x - .5) / .055) ** 2 + ((y - .405) / .018) ** 2))
    out[..., 0] = a * teinte * 0.5 * (1 - .12 * levres)
    poil = 1 - a
    ch = np.median(g[(poil > .5) & ~visage & ~vide & ~oeil & ~coiffe]) if ((poil > .5) & ~visage & ~vide & ~oeil & ~coiffe).sum() > 200 else .1
    o = np.clip(g / max(ch, .03), .4, 1.8) ** .45
    out[..., 2] = poil * np.where(visage, np.minimum(o, 1.0), o * boucles()) * 0.5
    if coiffe.any():
        o = np.clip(g / np.median(g[coiffe & ~vide]), .3, 1.5)
        out[coiffe] = 0
        out[..., 1] = np.where(coiffe, o * .5, 0)
    out[oeil] = 0
    out[..., 3] = np.where(oeil, g, 0)
    return finir(boucher(out, vide))


def finir(o):
    return np.clip(gaussian_filter(o, (.5, .5, 0)), 0, 1)


def ecrire(o, chemin):
    """Les quatre poids côte à côte, en niveaux de gris : la compression ne les mélange pas."""
    q = (o * 255 + .5).astype(np.uint8)
    m = np.vstack([np.hstack([q[..., 0], q[..., 1]]), np.hstack([q[..., 2], q[..., 3]])])
    Image.fromarray(m).convert('RGB').save(chemin, quality=74, method=6)
