# Baut Fahrzeuge und kleine Boote in Blender und schreibt sie als js/modelle.js (Daten für js/render-3d-modelle.js).
# Aufruf (Blender 5, ohne Fenster):
#   blender -b --factory-startup --python-exit-code 1 -P tools/blender-modelle.py -- [bild.png] [name,name]
# bild.png: zusätzlich ein Übersichtsbild. Namen: nur diese Modelle ins Bild (die Datei enthält immer alle).
#
# Maße in Spieleinheiten (1 Einheit = rund 0,2 m). x zeigt nach vorn, z nach oben, Ursprung am Boden bzw. an der Wasserlinie.
# Je Eckpunkt werden Lage, Normale, Umgebungsschatten (in Blender berechnet) und Stoffnummer gespeichert.
import base64, json, math, os, struct, sys
import bpy
from mathutils import Vector

ORDNER = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

# Stoffe: Farbe, Rauheit, Metall, Art (0 fest, 1 Lack: Farbe kommt erst im Spiel dazu, 2 Scheinwerfer, 3 Rücklicht)
STOFFE = {
    'lack': ('#ffffff', .34, .15, 1), 'glas': ('#1b2a35', .1, .3, 0), 'gummi': ('#1a1b1d', .9, 0, 0), 'felge': ('#b4b9be', .35, .7, 0),
    'dunkel': ('#26292d', .7, .1, 0), 'schwarz': ('#0f1011', .8, 0, 0), 'chrom': ('#c9ced2', .25, .8, 0), 'grau': ('#5a6067', .6, .3, 0),
    'licht': ('#f4f1e2', .2, .1, 2), 'rueck': ('#b01616', .25, 0, 3), 'blinker': ('#e98a1c', .3, 0, 0), 'schild': ('#eef0ea', .5, 0, 0),
    'gelb': ('#eaa91c', .45, .1, 0), 'orange': ('#ee6a1e', .5, 0, 0), 'weiss': ('#f1f0ea', .45, 0, 0), 'rot': ('#b8322a', .5, 0, 0),
    'antifouling': ('#7a2f28', .8, 0, 0), 'deck': ('#7d8a86', .85, 0, 0), 'holz': ('#a77b4d', .75, 0, 0), 'planken': ('#c2a175', .8, 0, 0),
    'stahl': ('#8b949b', .5, .55, 0), 'grund': ('#8a5a48', .75, .1, 0), 'grund2': ('#6d4638', .8, .1, 0), 'segel': ('#f8f6ee', .85, 0, 0),
    'haut': ('#d9a57f', .8, 0, 0), 'overall': ('#24476b', .85, 0, 0), 'blau': ('#2a5a86', .5, 0, 0), 'karton': ('#b98a4f', .9, 0, 0),
    'gurt': ('#d8782a', .8, 0, 0), 'plane': ('#d7d9d6', .8, 0, 0),
}
NAMEN = list(STOFFE)


def linear(hexfarbe):
    w = [int(hexfarbe[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4 for c in w]


class Bau:
    """Sammelt Flächen eines Modells: Punkte, Flächen und Stoff je Fläche."""
    def __init__(self):
        self.v, self.f, self.s = [], [], []

    def flaeche(self, punkte, stoff):
        a = len(self.v)
        self.v += [tuple(p) for p in punkte]
        self.f.append(tuple(range(a, a + len(punkte))))
        self.s.append(stoff)

    def netz(self, reihen, stoff, zu=False, deckel=True):
        """Haut über gleich lange Punktreihen. stoff: Name oder Funktion(reihe, spalte). zu: Reihen sind Ringe.
        deckel: Enden schließen, auf Wunsch mit eigenem Stoff."""
        a, n, erste = len(self.v), len(reihen[0]), len(self.f)
        for r in reihen:
            self.v += [tuple(p) for p in r]
        for i in range(len(reihen) - 1):
            for k in range(n if zu else n - 1):
                l = (k + 1) % n
                self.f.append((a + i * n + k, a + i * n + l, a + (i + 1) * n + l, a + (i + 1) * n + k))
                self.s.append(stoff(i, k) if callable(stoff) else stoff)
        if zu and deckel:
            for i, dreh in ((0, True), (len(reihen) - 1, False)):
                ring = [a + i * n + k for k in range(n)]
                self.f.append(tuple(ring[::-1] if dreh else ring))
                self.s.append(deckel if isinstance(deckel, str) else stoff(min(i, len(reihen) - 2), 0) if callable(stoff) else stoff)
        if zu:   # Flächen müssen nach außen zeigen (der Browser zeichnet nur die Vorderseite): Rauminhalt negativ -> umdrehen
            m, inhalt = Vector(self.v[a]), 0
            for f in self.f[erste:]:
                q = [Vector(self.v[k]) - m for k in f]
                inhalt += sum(q[0].dot(q[k].cross(q[k + 1])) for k in range(1, len(q) - 1))
            if inhalt < 0:
                self.f[erste:] = [f[::-1] for f in self.f[erste:]]

    def kiste(self, x0, y0, z0, x1, y1, z1, stoff, fase=0):
        """Quader mit abgeschrägten senkrechten und oberen Kanten."""
        if not fase:
            r = [[(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)] for x in (x0, x1)]
            return self.netz(r, stoff, True)
        def ring(e, z):
            q = fase
            return [(x0 + e, y0 + q + e * .3, z), (x0 + q + e * .3, y0 + e, z), (x1 - q - e * .3, y0 + e, z), (x1 - e, y0 + q + e * .3, z),
                    (x1 - e, y1 - q - e * .3, z), (x1 - q - e * .3, y1 - e, z), (x0 + q + e * .3, y1 - e, z), (x0 + e, y1 - q - e * .3, z)]
        self.netz([ring(0, z0), ring(0, z1 - fase), ring(fase * .8, z1)], stoff, True)

    def stab(self, p, q, b, stoff, h=None):
        """Vierkant von p nach q, Breite b, Höhe h."""
        p, q = Vector(p), Vector(q)
        d = (q - p).normalized()
        s = d.cross(Vector((0, 0, 1)) if abs(d.z) < .95 else Vector((0, 1, 0))).normalized()
        o = s.cross(d)
        h = h or b
        self.netz([[m + s * (i * b / 2) + o * (k * h / 2) for i, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for m in (p, q)], stoff, True)

    def rohr(self, p, q, r, stoff, n=6, r2=None):
        p, q = Vector(p), Vector(q)
        d = (q - p).normalized()
        s = d.cross(Vector((0, 0, 1)) if abs(d.z) < .95 else Vector((0, 1, 0))).normalized()
        o = s.cross(d)
        self.netz([[m + s * (math.cos(w) * g) + o * (math.sin(w) * g) for w in [k / n * math.tau for k in range(n)]]
                   for m, g in ((p, r), (q, r if r2 is None else r2))], stoff, True)

    def drehen(self, mitte, achse, profil, n, stoffe):
        """Drehkörper: profil = [(Abstand entlang der Achse, Radius)], ein Stoff je Abschnitt."""
        m, d = Vector(mitte), Vector(achse)
        s = d.cross(Vector((0, 0, 1)) if abs(d.z) < .95 else Vector((0, 1, 0))).normalized()
        o = s.cross(d)
        self.netz([[m + d * a + s * (math.cos(w) * r) + o * (math.sin(w) * r) for w in [k / n * math.tau for k in range(n)]]
                   for a, r in profil], lambda i, k: stoffe[i], True, profil[-1][1] > .01)

    def kugel(self, x, y, z, rx, ry, rz, stoff, n=8, m=5, von=0.0):
        self.netz([[(x + rx * math.cos(w) * math.sin(t), y + ry * math.sin(w) * math.sin(t), z - rz * math.cos(t)) for w in [k / n * math.tau for k in range(n)]]
                   for t in [max(.02, von + (math.pi - von) * i / m) for i in range(m)] + [math.pi - .02]], stoff, True)

    def rad(self, x, y, r, b, n=14, doppelt=False):
        """Rad mit Reifen und Felge, Außenseite zeigt von der Mitte weg."""
        s = 1 if y > 0 else -1
        self.drehen((x, y, r), (0, s, 0), [(-b, r * .97), (-b * .15, r), (0, r * .9), (-b * .04, r * .66), (-b * .2, r * .58), (-b * .12, r * .2), (0, .01)],
                    n, ['gummi', 'gummi', 'gummi', 'felge', 'dunkel' if doppelt else 'felge', 'felge'])
        if not doppelt:   # Lücken zwischen den Speichen
            for k in range(5):
                w = k / 5 * math.tau
                p = [(x + math.cos(w + dw) * r * f, y + s * (.03 - b * .16 * .9), r + math.sin(w + dw) * r * f) for f, dw in ((.27, -.3), (.53, -.36), (.53, .36), (.27, .3))]
                self.flaeche(p if s < 0 else p[::-1], 'schwarz')

    def fahrer(self, x, y, z, jacke='overall', helm='gelb', g=1.0):
        """Sitzende Figur, z = Sitzhöhe."""
        self.kugel(x, y, z + 1.7 * g, .8 * g, 1.05 * g, 1.9 * g, jacke)
        self.kugel(x + .1 * g, y, z + 4.0 * g, .52 * g, .48 * g, .62 * g, 'haut', 7, 4)
        self.kugel(x + .02 * g, y, z + 4.25 * g, .66 * g, .6 * g, .62 * g, helm, 8, 3, 1.35)
        for s in (1, -1):
            self.stab((x + .2, y + s * .5 * g, z + .3), (x + 2 * g, y + s * .5 * g, z + .4), .75 * g, 'dunkel')
            self.stab((x + 1.9 * g, y + s * .5 * g, z + .5), (x + 2.1 * g, y + s * .5 * g, z - 1.5 * g), .6 * g, 'dunkel')
            self.stab((x + .1, y + s * 1.0 * g, z + 2.7 * g), (x + 1.7 * g, y + s * .6 * g, z + 1.9 * g), .45 * g, jacke)


def lage(kurve, x):
    """Zwischenwert aus [(x, wert)], weich verrundet."""
    if x <= kurve[0][0]:
        return kurve[0][1]
    for (a, p), (b, q) in zip(kurve, kurve[1:]):
        if x <= b:
            return p + (q - p) * (x - a) / (b - a)
    return kurve[-1][1]


# ---------- Autos ------------------------------------------------------------------
def pkw(L, B, dach, haube, heck, kabine, rad=1.75, achsen=None, kasten=False):
    """L, B Länge/Breite, dach Höhe, haube/heck Höhe der Motorhaube und des Hecks.
    kabine = (hinten unten, hinten oben, vorn oben, vorn unten) als x-Werte."""
    b, h, w = Bau(), L / 2, B / 2
    va, ha = achsen or (h * .62, -h * .6)
    guertel = max(haube, heck)
    oben = [(-h, heck - .9), (-h + .35, heck - .15), (-h + 1, heck), (kabine[0], guertel), (kabine[3], guertel - .05), (h - 2.6, haube - .25), (h - .9, haube - .7), (h, haube - 1.5)]
    breit = [(-h, .82), (-h + .5, .93), (-h + 2, .99), (0, 1), (h - 2.5, .98), (h - .9, .92), (h - .25, .8), (h, .68)]
    unten = [(-h, 1.9), (-h + 1, 1.35), (h - 1.4, 1.2), (h, 1.6)]
    ra = rad * 1.17
    xs = [-h, -h + .35, -h + 1, -h + 2, kabine[0], 0, kabine[3], h - 2.6, h - 1.6, h - .9, h - .25, h]
    for a in (va, ha):
        xs += [a - ra - .01, a + ra + .01] + [a + ra * math.cos(t) for t in [math.pi * k / 5 for k in range(6)]]
    xs = sorted(set(round(x, 3) for x in xs if abs(x) <= h))
    reihen, arch = [], []
    for x in xs:
        zu, zo, y = lage(unten, x), lage(oben, x), w * lage(breit, x)
        d = min(abs(x - va), abs(x - ha))
        inArch = d <= ra
        if inArch:
            zu = max(zu, rad + math.sqrt(max(0, ra * ra - d * d)))
        arch.append(inArch)
        zm = max(zu + .05, zu + (zo - zu) * .45)
        halb = [(y * .3, zu), (y * .95, zu), (y, zm), (y * .985, zu + (zo - zu) * .72), (y * .93, zo - .12), (y * .84, zo), (y * .4, zo + .12)]
        reihen.append([(x, -p, z) for p, z in halb] + [(x, p, z) for p, z in halb[::-1]])
    n = 14
    b.netz(reihen, lambda i, k: 'schwarz' if k in (0, 12, 13) else 'lack', True, 'lack')
    # Aufbau: Glaskörper, darüber Dach und Holme in Wagenfarbe
    k0, k1, k2, k3 = kabine
    yu, yo, z0 = w * .885, w * .7, guertel - .1
    def rahmen(x, y, z):
        return [(x, -y, z), (x, -y * .5, z), (x, y * .5, z), (x, y, z)]
    zs = dach - .35
    r = lambda xa, xb, y, z, vor: [(xa, -y, z), (xa - vor, 0, z), (xa, y, z), (xb, y, z), (xb + vor, 0, z), (xb, -y, z)]
    b.netz([r(k0, k3, yu, z0, .25)[::-1], r(k1, k2, yo, zs, .15)[::-1]], 'glas', True)
    b.netz([r(k1 - .12, k2 + .12, yo + .1, zs - .12, .15)[::-1], r(k1 - .05, k2 + .05, yo + .06, zs + .12, .15)[::-1], r(k1 + .5, k2 - .6, yo - .45, dach - .04, .1)[::-1]], 'lack', True)
    km = k2 - (k2 - k1) * .46
    for s in (1, -1):
        sy = lambda f, o=.05: s * (yu + (yo - yu) * f + o)
        b.stab((k3 - .05, sy(0), z0), (k2, sy(1), zs), .34, 'lack', .24)
        b.stab((k0 + .15, sy(0), z0), (k1 + .1, sy(1), zs), .75 if not kasten else .5, 'lack', .3)
        b.stab((km, sy(0), z0), (km, sy(1), zs), .16, 'dunkel', .34)
        if kasten:   # Kombi, Kleinbus: weitere Säule
            kk = k1 + (km - k1) * .42
            b.stab((kk, sy(0), z0), (kk, sy(1), zs), .16, 'dunkel', .3)
        b.stab((k0 + .3, s * (yu + .16), z0 + .1), (k3 - .1, s * (yu + .16), z0 + .1), .1, 'chrom', .12)
        # Spiegel, Türfugen, Griffe
        b.kiste(k3 - 1.5, min(s * w, s * (w + .8)), guertel - .05, k3 - .95, max(s * w, s * (w + .8)), guertel + .5, 'lack', .12)
        for x in (km, k3 - .9, max(k0 + .9, ha + ra + .1)):
            b.stab((x, s * w * 1.0, 1.7), (x, s * w * .985, guertel - .5), .07, 'schwarz', .07)
        for x in (km + .7, max(k0 + 1.8, ha + ra + 1)):
            b.stab((x, s * w * 1.0, guertel - .85), (x + .8, s * w * 1.0, guertel - .85), .12, 'chrom')
        # Lampen
        b.kiste(h - 1.25, min(s * w * .5, s * w * .86), haube - 1.55, h - .12, max(s * w * .5, s * w * .86), haube - .92, 'licht', .15)
        b.kiste(-h - .06, min(s * w * .5, s * w * .84), heck - 1.5, -h + .55, max(s * w * .5, s * w * .84), heck - .75, 'rueck', .12)
        for a in (va, ha):
            b.rad(a, s * (w + .02), rad, 1.5, 11)
    b.kiste(h - .5, -w * .36, haube - 1.5, h + .05, w * .36, haube - 1.1, 'schwarz')
    b.kiste(h - .5, -w * .5, 1.35, h + .06, w * .5, 1.8, 'dunkel')
    b.kiste(h - .5, -1.1, 2.1, h + .12, 1.1, 2.55, 'schild')
    b.kiste(-h - .08, -1.1, 2.6, -h + .3, 1.1, 3.05, 'schild')
    b.kiste(-h - .06, -w * .7, 1.5, -h + .4, w * .7, 2.0, 'dunkel')
    return b


def limousine():
    return pkw(18.5, 8, 7.3, 4.9, 5.1, (-6.4, -3.6, 1.7, 4.9))


def kombi():
    return pkw(18.8, 8, 7.5, 4.9, 5.2, (-8.8, -7.4, 1.7, 4.9), kasten=True)


def kleinwagen():
    return pkw(15.6, 7.6, 7.6, 5.0, 5.3, (-7.2, -5.6, 1.6, 4.6), rad=1.65)


def kleinbus():
    return pkw(20.5, 8.4, 10.4, 5.6, 6.2, (-9.9, -9.3, 4.6, 7.6), rad=1.8, achsen=(6.6, -6), kasten=True)


# ---------- Lastwagen ------------------------------------------------------------------
def lkw():
    b = Bau()
    # Sattelzugmaschine: Fahrerhaus als Haut über Querschnitten von unten nach oben
    def ring(z, x0, x1, y, e=.7):
        return [(x0, -y, z), (x1 - e, -y, z), (x1, -y + e, z), (x1 + .12, 0, z), (x1, y - e, z), (x1 - e, y, z), (x0, y, z)]
    schnitte = [(2.4, 21, 31, 6.1), (6.2, 21, 31.2, 6.3), (9.4, 21, 31.1, 6.3), (14.2, 21, 30.0, 6.0), (16.6, 21.2, 28.9, 5.7), (17.3, 22, 27.6, 5.1)]
    b.netz([ring(*s) for s in schnitte], lambda i, k: 'glas' if i == 2 and k in (2, 3) else 'lack', True)
    b.netz([[(21.2, y, 17), (25, y, 17), (21.2, y, 19.6)] for y in (-4.6, 4.6)], 'lack', True)   # Windabweiser
    b.kiste(30.2, -5.6, 13.9, 31.3, 5.6, 14.7, 'dunkel', .2)   # Sonnenblende
    for k in range(4):
        b.kiste(30.8, -3.9, 4.6 + k * .95, 31.42, 3.9, 5.15 + k * .95, 'dunkel')
    b.kiste(29.4, -6.35, 1.6, 31.7, 6.35, 3.5, 'grau', .5)
    b.kiste(31.5, -1.3, 2.2, 31.8, 1.3, 2.75, 'schild')
    for s in (1, -1):
        q = lambda a, c: (min(s * a, s * c), max(s * a, s * c))
        y0, y1 = q(4.1, 6.05); b.kiste(30.4, y0, 3.5, 31.55, y1, 4.6, 'licht', .25)
        p = [(24.2, s * 6.36, 9.6), (29.6, s * 6.36, 9.6), (29.0, s * 6.12, 13.6), (24.2, s * 6.12, 13.6)]
        b.flaeche(p if s < 0 else p[::-1], 'glas')
        b.stab((29.4, s * 6.2, 13.2), (30.2, s * 7.4, 13.2), .25, 'dunkel'); y0, y1 = q(7.1, 7.9); b.kiste(29.9, y0, 9.6, 30.5, y1, 13.3, 'dunkel', .2)
        for x in (24, 29.9):
            b.stab((x, s * 6.35, 4), (x, s * 6.33, 9.4), .08, 'schwarz')
        y0, y1 = q(6.2, 6.45); b.kiste(22.3, y0, 7.6, 23.6, y1, 8, 'chrom')
        y0, y1 = q(3.6, 6.2); b.kiste(15.2, y0, 1.8, 20.6, y1, 4.6, 'chrom', .5)      # Tanks
        y0, y1 = q(3.6, 6.3); b.kiste(9.7, y0, 5.35, 16.2, y1, 5.7, 'dunkel')         # Kotflügel
        b.rad(26.2, s * 6.3, 2.6, 2.2); b.rad(12.9, s * 6.3, 2.6, 3.4, doppelt=True)
        for x in (-9, -14.6, -20.2):
            b.rad(x, s * 6.3, 2.5, 3.2, 12, True)
        # Auflieger: Längsträger, Unterfahrschutz, Rungen, Leuchten
        y0, y1 = q(2.2, 3.0); b.kiste(-23.6, y0, 3.4, 19, y1, 5.2, 'grau')
        b.stab((-6.5, s * 5.9, 3.1), (7.5, s * 5.9, 3.1), .3, 'chrom', .5); b.stab((-6.5, s * 5.9, 4.1), (7.5, s * 5.9, 4.1), .3, 'chrom', .5)
        y0, y1 = q(3.4, 4.2); b.kiste(5.5, y0, 1.2, 6.5, y1, 5, 'grau')
        y0, y1 = q(3.6, 5.6); b.kiste(-24.4, y0, 3.7, -23.8, y1, 4.6, 'rueck')
        for x in range(-22, 19, 5):
            y0, y1 = q(5.95, 6.2); b.kiste(x, y0, 4.9, x + .5, y1, 5.6, 'gelb')
    b.kiste(-24, -6, 5.1, 19.4, 6, 5.75, 'grau')
    b.kiste(-23.9, -5.7, 5.75, 19.2, 5.7, 5.85, 'planken')
    b.kiste(18.9, -6, 5.7, 19.4, 6, 10.2, 'lack')   # Stirnwand
    b.kiste(10, -2.6, 3, 21.5, 2.6, 4.6, 'dunkel')
    b.kiste(-24.2, -5.8, 2.2, -23.7, 5.8, 2.7, 'grau')
    b.kiste(-24.3, -1.3, 3.7, -23.9, 1.3, 4.3, 'schild')
    b.rohr((21.3, -5.2, 4), (20.6, -5.2, 16.5), .35, 'chrom', 7)
    return b


def last_stahl():
    b, z = Bau(), 5.85
    for x in (-19, -9, 1, 11):
        b.kiste(x, -5.2, z, x + .9, 5.2, z + .7, 'holz')
    for k, (x0, x1, y) in enumerate([(-21, 15, 5.2), (-20.3, 15.6, 5.0), (-21.2, 14.6, 5.2), (-20, 15.2, 4.9), (-20.8, 14.9, 5.1)]):
        b.kiste(x0, -y, z + .7 + k * .55, x1, y, z + 1.15 + k * .55, 'stahl')
    for x in (-15, -4, 8):
        b.kiste(x, -5.3, z + .5, x + .5, 5.3, z + 3.55, 'gurt')
    return b


def last_container():
    b, z = Bau(), 5.85
    x0, x1, y, h = -23, 18.6, 5.75, 14.2
    n, wel = 26, []
    for k in range(n):   # Trapezblech
        a, d = x0 + .7 + (x1 - x0 - 1.4) * k / n, (x1 - x0 - 1.4) / n
        wel += [(a, 0), (a + d * .35, 0), (a + d * .5, .28), (a + d * .85, .28)]
    for s in (1, -1):
        r = [[(x, s * (y - .1 - t), hh) for x, t in wel] for hh in (z + .6, z + h - .5)]
        b.netz(r if s < 0 else r[::-1], 'lack')
        for hh in (z, z + h - .6):
            b.kiste(x0, min(s * y, s * (y - .5)), hh, x1, max(s * y, s * (y - .5)), hh + .6, 'lack')
        for x in (x0, x1 - .7):
            b.kiste(x, min(s * y, s * (y - .7)), z, x + .7, max(s * y, s * (y - .7)), z + h, 'lack')
    b.kiste(x0 + .3, -y + .2, z + .1, x1 - .3, y - .2, z + h - .15, 'lack')
    for yy in (-3.6, -1.4, 1.4, 3.6):   # Türverschlüsse
        b.rohr((x0 + .1, yy, z + .6), (x0 + .1, yy, z + h - .6), .16, 'chrom', 5)
    b.kiste(x0 + .15, -.08, z + .6, x0 + .35, .08, z + h - .6, 'schwarz')
    return b


# ---------- Stapler, Schwerlasttransporter --------------------------------------------------
def stapler():
    b = Bau()
    def ring(z, x0, x1, y, e=1):
        return [(x0 + e, -y, z), (x1, -y, z), (x1, y, z), (x0 + e, y, z), (x0, y - e, z), (x0, -y + e, z)]
    b.netz([ring(1.8, -9.2, -4.8, 4.2), ring(6.6, -9.8, -4.8, 4.4), ring(8.2, -9.4, -4.8, 4.1), ring(8.8, -8.6, -5, 3.5)], 'dunkel', True)   # Gegengewicht
    b.netz([ring(2, -5.6, 7, 4.3, .4), ring(5.2, -5.6, 7, 4.5, .4), ring(5.8, -5.4, 6.6, 4.2, .4)], 'gelb', True)
    b.kiste(-5, -3.4, 5.6, .6, 3.4, 7.6, 'gelb', .5)
    b.kiste(-3.2, -1.8, 7.5, .4, 1.8, 8.1, 'schwarz', .25); b.kiste(-3.9, -1.7, 7.8, -3.1, 1.7, 11, 'schwarz', .25)
    b.kiste(5.3, -3.4, 5.6, 6.7, 3.4, 9, 'gelb', .4)
    b.rohr((5.4, 0, 8.6), (3.9, 0, 9.6), .2, 'schwarz'); b.drehen((3.8, 0, 9.7), (-.8, 0, .6), [(0, 1.2), (.2, 1.2), (.2, .01)], 10, ['schwarz', 'dunkel'])
    b.fahrer(-1.9, 0, 8.1)
    for s in (1, -1):
        b.stab((6.2, s * 3.8, 8.8), (4.2, s * 3.6, 16.2), .5, 'dunkel'); b.stab((-5.8, s * 3.8, 8), (-5, s * 3.6, 16.2), .5, 'dunkel')
        b.stab((-5.2, s * 3.6, 16.2), (4.5, s * 3.6, 16.2), .5, 'dunkel')
        b.rad(4.2, s * 4.9, 2.4, 1.9, 12); b.rad(-6, s * 4.6, 2, 1.6, 12)
        b.stab((8, s * 2.6, 1), (8, s * 2.6, 17.6), .9, 'grau', .8); b.stab((8.6, s * 1.9, 1.3), (8.6, s * 1.9, 14.5), .5, 'stahl', .5)
        b.kiste(5.8, s * 3 - .5, 7.6, 7.1, s * 3 + .5, 8.5, 'licht', .15); b.kiste(-9.95, s * 3 - .5, 6.9, -9.4, s * 3 + .5, 7.6, 'rueck')
    for x in [-3.6 + k * 1.5 for k in range(5)]:
        b.stab((x, -3.6, 16.2), (x, 3.6, 16.2), .3, 'dunkel')
    for z in (4, 10.5, 17.4):
        b.stab((8, -2.8, z), (8, 2.8, z), .5, 'grau')
    b.rohr((7.6, 0, 1.4), (7.6, 0, 13), .35, 'chrom')
    return b


def gabel(z):
    """Gabeln auf Höhe z (leer unten, beladen angehoben)."""
    b = Bau()
    b.kiste(9, -3.4, z + .8, 9.5, 3.4, z + 1.6, 'grau'); b.kiste(9, -3.4, z + 3.4, 9.5, 3.4, z + 4.2, 'grau')
    for s in (1, -1):
        b.kiste(9.4, s * 1.9 - .55, z, 9.9, s * 1.9 + .55, z + 4.6, 'dunkel'); b.kiste(9.4, s * 1.9 - .55, z, 17.4, s * 1.9 + .55, z + .4, 'dunkel')
    return b


def gabel_leer():
    return gabel(1)


def palette(b, z):
    for y in (-3.9, -.5, 2.9):
        b.kiste(9.9, y, z + .4, 17.6, y + 1, z + 1.2, 'holz')
    for k in range(5):
        b.kiste(9.9 + k * 1.6, -4, z + 1.2, 11.1 + k * 1.6, 4, z + 1.5, 'planken')


def gabel_stahl():
    b = gabel(3); palette(b, 3)
    for k in range(6):
        b.kiste(10.2 + .15 * (k % 2), -3.8 + .2 * (k % 3), 4.5 + k * .42, 17.3 + .15 * (k % 2), 3.6 + .2 * (k % 3), 4.84 + k * .42, 'stahl')
    for y in (-2, 2):
        b.kiste(10.1, y, 4.5, 17.6, y + .3, 7.1, 'gurt')
    return b


def gabel_kisten():
    b = gabel(3); palette(b, 3)
    for x, y, z, g in ((10, -3.9, 4.5, 3.7), (13.8, -3.9, 4.5, 3.7), (10, .1, 4.5, 3.7), (13.8, .1, 4.5, 3.7), (11.2, -2.6, 8.2, 3.6)):
        b.kiste(x, y, z, x + g, y + g + .1, z + 3.6, 'karton', .12); b.kiste(x + g * .4, y - .02, z + 3.55, x + g * .6, y + g + .12, z + 3.63, 'plane')
    return b


def blockwagen():
    b = Bau()
    b.kiste(-24, -9.5, 4, 24, 9.5, 5.8, 'gelb', .35)
    b.kiste(-23.6, -9.1, 5.8, 23.6, 9.1, 6, 'grau')
    b.kiste(-23, -3, 2.6, 23, 3, 4, 'dunkel')
    for k in range(7):
        x = -21 + k * 7
        for s in (1, -1):
            b.kiste(x - .5, min(s * 5, s * 6), 1.6, x + .5, max(s * 5, s * 6), 4, 'grau')
            for y in (8.9, 4.7):
                b.drehen((x, s * y, 1.75), (0, s, 0), [(-1.7, 1.2), (-1.6, 1.7), (-.2, 1.75), (0, 1.5), (-.15, 1.0), (-.3, .01)], 10, ['gummi', 'gummi', 'gummi', 'felge', 'dunkel'])
    # Antriebsaggregat und Lampen
    b.kiste(24.2, -6, 3, 30, 6, 9.6, 'gelb', .6)
    for k in range(5):
        b.kiste(29.9, -4.6, 4.6 + k * .8, 30.12, 1.6, 5 + k * .8, 'schwarz')
    b.rohr((26, 3.8, 9.4), (26, 3.8, 11.6), .45, 'dunkel', 7); b.kiste(25, -4.6, 9.55, 28.6, 1.8, 9.8, 'dunkel')
    for s in (1, -1):
        b.kiste(29.8, s * 4.6 - .6, 8, 30.2, s * 4.6 + .6, 8.9, 'licht'); b.kiste(-24.2, s * 7.6 - .8, 4.4, -23.9, s * 7.6 + .8, 5.2, 'rueck')
        for k in range(12):
            x = -23 + k * 4
            p = [(x, s * 9.53, 4.2), (x + 1.4, s * 9.53, 4.2), (x + 2.4, s * 9.53, 5.4), (x + 1, s * 9.53, 5.4)]
            b.flaeche(p if s < 0 else p[::-1], 'schwarz')
    return b


def last_block():
    """Rumpfblock in Grundierung: Außenhaut, offene Stirnseiten mit Decks, Spanten und Trägern."""
    b = Bau()
    x0, x1, y, z0, z1 = -19, 19, 9.4, 7.2, 24.5
    for x in (-15, -5, 5, 15):
        b.kiste(x - 1, -7, 6, x + 1, 7, 7.2, 'holz')
    d = .35
    for z in (z0, z0 + 6, z0 + 11.6, z1 - d):
        b.kiste(x0, -y, z, x1, y, z + d, 'grund')
    for s in (1, -1):
        b.kiste(x0, min(s * y, s * (y - d)), z0, x1, max(s * y, s * (y - d)), z1, 'grund')
        b.kiste(x0 + .3, min(s * 3.1, s * 3.4), z0, x1 - .3, max(s * 3.1, s * 3.4), z1, 'grund2')
        for k in range(6):   # Schweißnähte außen
            x = x0 + 3.2 + k * 6.3
            b.kiste(x, min(s * y, s * (y + .1)), z0, x + .18, max(s * y, s * (y + .1)), z1, 'grund2')
    b.kiste(-.2, -y, z0, .2, y, z1, 'grund2')
    for x in (x0 + .6, x1 - .9):   # Spanten an beiden offenen Enden
        for z, h in ((z0, 6), (z0 + 6, 5.6), (z0 + 11.6, 5.7)):
            for yy in (-6.3, 0, 6.3):
                b.kiste(x, yy - .12, z, x + .3, yy + .12, z + h, 'grund2')
            b.kiste(x, -y, z + h - 1, x + .3, y, z + h, 'grund2')
    for x in (-13, 13):
        for yy in (-6, 6):
            b.kiste(x - .8, yy - .15, z1, x + .8, yy + .15, z1 + 1.3, 'gelb')
    return b


# ---------- Boote ------------------------------------------------------------------------
def rumpf(b, L, B, tief, bord, bug=1.6, spiegel=.8, scheuer='gummi', deck='deck', schanz=.9, voll=.5, unten='antifouling', seite='lack', n=15, plan=None):
    """Bootsrumpf, Wasserlinie bei z = 0. bug: wie viel höher der Bug ist, spiegel: Breite am Heck, voll: ab hier wird es schmaler.
    Gibt eine Funktion x -> (halbe Breite an Deck, Höhe Deck) zurück."""
    h = L / 2
    def halb(x):
        t = (x + h) / L
        if t < voll:
            return B / 2 * (spiegel + (1 - spiegel) * math.sin(t / voll * math.pi / 2))
        return B / 2 * max(.02, 1 - ((t - voll) / (1 - voll)) ** (plan or 2.4))
    def hoch(x):
        t = (x + h) / L
        return bord + bug * max(0, t - .35) ** 2 / .42 + .25 * max(0, .25 - t) * 4 * .5
    haut, kante, decks = [], [], []
    for i in range(n + 1):
        x = -h + L * (1 - (1 - i / n) ** 1.35)
        t, y, z = (x + h) / L, halb(x), hoch(x)
        rueck = max(0, t - .72) / .28          # Vorsteven fällt nach vorn aus
        k = -tief * (1 - rueck ** 2.2)
        X = lambda f: x - (1 - f) * rueck ** 2 * L * .07
        halbe = [(X(0), 0, k), (X(.2), y * .55 * (1 - rueck * .5), k * .8), (X(.5), y * (.9 - rueck * .35), k * .28), (X(.62), y * (.95 - rueck * .22), .35), (X(1), y, z)]
        haut.append([(a, -c, d) for a, c, d in halbe[::-1]] + [(a, c, d) for a, c, d in halbe[1:]])
        kante.append((x, y, z)); decks.append((x, max(.01, y - .35), z - schanz))
    b.netz(haut, lambda i, k: seite if k in (0, 7) else unten)
    b.flaeche(haut[0][::-1], seite)
    b.netz([[(x, y, z), (x, -y, z)] for x, y, z in decks], deck)
    _, y0, z0 = decks[0]   # Heckspiegel von innen
    b.flaeche([(-h + .3, -y0, z0), (-h + .3, y0, z0), (-h + .3, y0, kante[0][2]), (-h + .3, -y0, kante[0][2])], seite)
    b.kiste(-h - .02, -kante[0][1], kante[0][2] - .05, -h + .4, kante[0][1], kante[0][2] + .2, 'holz' if scheuer == 'holz' else seite)
    for s in (1, -1):   # Schanzkleid innen, Handlauf, Scheuerleiste
        innen = [[(x, s * y, z), (x, s * y, z + schanz)] for x, y, z in decks]
        b.netz(innen if s < 0 else [r[::-1] for r in innen], seite)
        lauf = [[(x, s * (y + .12), z - .05), (x, s * (y + .12), z + .2), (x, s * max(.0, y - .4), z + .2), (x, s * max(.0, y - .4), z - .05)] for x, y, z in kante]
        b.netz(lauf if s < 0 else [r[::-1] for r in lauf], 'holz' if scheuer == 'holz' else seite, True)
        if scheuer:
            leiste = [[(x, s * (y * .985 - .1), z - 1.35), (x, s * (y + .3), z - 1.2), (x, s * (y + .3), z - .75), (x, s * (y - .05), z - .6)] for x, y, z in kante]
            b.netz(leiste if s > 0 else [r[::-1] for r in leiste], scheuer, True)
    return lambda x: (halb(x) - .35, hoch(x) - schanz)


def haus(b, x0, x1, y, z0, z1, stoff='weiss', vorn=.4, hinten=0, ein=.25, rund=.8, scheiben=None, dach=None):
    """Aufbau mit abgerundeten Ecken. scheiben = (z unten, z oben, Anzahl vorn, Anzahl Seite). vorn: Neigung der Front (minus = überhängend)."""
    def ring(z, plus=0):
        f = (z - z0) / (z1 - z0)
        a, c, w = x0 + hinten * f - plus, x1 - vorn * f + plus, y - ein * f + plus
        r = rund
        return [(a, -w + r * .6, z), (a + r * .6, -w, z), (c - r, -w, z), (c - r * .3, -w + r * .3, z), (c, -w + r, z), (c, w - r, z), (c - r * .3, w - r * .3, z), (c - r, w, z), (a + r * .6, w, z), (a, w - r * .6, z)]
    b.netz([ring(z0), ring(z1)], stoff, True)
    if dach:
        b.netz([ring(z1 - .05, .35), ring(z1 + .3, .35), ring(z1 + .5, -.1)], dach, True)
    if scheiben:
        zu, zo, nv, ns = scheiben
        fu, fo = (zu - z0) / (z1 - z0), (zo - z0) / (z1 - z0)
        def feld(p0, p1, q1, q0):
            b.flaeche([p0, p1, q1, q0], 'glas')
        xv = lambda f: x1 - vorn * f + .05
        yv = lambda f: y - ein * f
        breit = 2 * (y - ein * fu - rund) / nv
        for k in range(nv):
            a = -(y - ein * fu - rund) + k * breit + .12
            c = a + breit - .24
            feld((xv(fu), a, zu), (xv(fu), c, zu), (xv(fo), c, zo), (xv(fo), a, zo))
        l0, l1 = x0 + rund, x1 - vorn * fo - rund * 1.1
        br = (l1 - l0) / ns
        for k in range(ns):
            for s in (1, -1):
                a, c = l0 + k * br + .15, l0 + (k + 1) * br - .15
                p = [(a, s * (yv(fu) + .05), zu), (c, s * (yv(fu) + .05), zu), (c, s * (yv(fo) + .05), zo), (a, s * (yv(fo) + .05), zo)]
                b.flaeche(p if s < 0 else p[::-1], 'glas')
        # schräge Eckscheiben
        for s in (1, -1):
            p = [(xv(f) - rund * (1 - d), s * (yv(f) - rund * d + .04), z) for f, z, d in ((fu, zu, .08), (fu, zu, .92), (fo, zo, .92), (fo, zo, .08))]
            b.flaeche(p[::-1] if s > 0 else p, 'glas')


def reling(b, punkte, h, stoff='weiss', d=.12):
    for p, q in zip(punkte, punkte[1:]):
        for f in (1, .5):
            b.stab((p[0], p[1], p[2] + h * f), (q[0], q[1], q[2] + h * f), d, stoff)
    for p in punkte:
        b.stab(p, (p[0], p[1], p[2] + h), d, stoff)


def reifen(b, x, y, z, r, winkel):
    """Autoreifen als Fender; winkel: Richtung nach außen."""
    d = Vector((math.cos(winkel), math.sin(winkel), 0))
    b.drehen((x, y, z), d, [(0, r * .5), (.05, r * .95), (.45, r), (.65, r * .8), (.6, r * .5), (.1, r * .42)], 9, ['gummi'] * 5)


def schlepper():
    b = Bau()
    deck = rumpf(b, 27, 10.4, 3.2, 3.6, 2.6, .86, deck='deck', schanz=1.2, voll=.62)
    # Reifenfender an den Seiten, dicker Bugfender
    for x in (-9.5, -6, -2.5, 1, 4.5):
        for s in (1, -1):
            reifen(b, x, s * (deck(x)[0] + .3), deck(x)[1] - .3, 1.25, s * math.pi / 2)
    for i in range(5):
        w = (i - 2) * .42
        reifen(b, 11.9 - abs(i - 2) ** 1.6 * .75, math.sin(w) * 3.1, 4.2, 1.35, w * 1.1)
    z = deck(0)[1]
    haus(b, -4.5, 6.6, 3.5, z, z + 3.6, 'weiss', .5, 0, .15, 1, dach='weiss')
    for s in (1, -1):
        for x in (-2.4, .2, 2.8):   # Bullaugen
            b.drehen((x, s * 3.38, z + 2), (0, s, 0), [(0, .62), (.14, .62), (.16, .42), (.1, .01)], 9, ['chrom', 'chrom', 'glas'])
        b.kiste(-4, min(s * 3.42, s * 3.5), z + .1, -2.9 + .0, max(s * 3.42, s * 3.5), z + 2.9, 'holz')
    haus(b, -1.6, 5.4, 3.0, z + 4, z + 7.6, 'weiss', -.7, .2, -.25, .8, (z + 5.4, z + 7.1, 3, 3), 'rot')
    zd = z + 8.1
    reling(b, [(-4.2, -3.2, z + 4), (-4.2, 3.2, z + 4)], 1.5); reling(b, [(-4.2, 3.2, z + 4), (-1.7, 3.2, z + 4)], 1.5); reling(b, [(-4.2, -3.2, z + 4), (-1.7, -3.2, z + 4)], 1.5)
    # Schornsteine, Mast mit Radar und Lampen
    for s in (1, -1):
        b.netz([[(-4.6 - f + a * .9, s * 2 + c * .7, zz) for a, c in ((-1, -1), (1, -1), (1.1, 0), (1, 1), (-1, 1), (-1.1, 0))] for zz, f in ((z + 3, 0), (z + 8.4, .5))], 'schwarz', True)
        b.netz([[(-4.86 - f + a * .96, s * 2 + c * .76, zz) for a, c in ((-1, -1), (1, -1), (1.1, 0), (1, 1), (-1, 1), (-1.1, 0))] for zz, f in ((z + 6, 0), (z + 7, .1))], 'gelb', True)
    b.rohr((.8, 0, zd), (.5, 0, zd + 4.4), .22, 'weiss', 6, .12)
    b.stab((.6, -1.5, zd + 2.6), (.6, 1.5, zd + 2.6), .16, 'weiss'); b.kiste(1, -1.3, zd + 1.4, 1.35, 1.3, zd + 1.75, 'weiss')
    b.kugel(.5, 0, zd + 4.5, .28, .28, .3, 'licht', 6, 4); b.kugel(2.9, 1.5, zd + .3, .45, .45, .4, 'licht', 7, 4)
    # Achterdeck: Schleppwinde, Haken, Poller
    za = deck(-7)[1]
    b.drehen((-7.4, -1.5, za + 1.4), (0, 1, 0), [(0, 1.3), (.25, 1.3), (.25, .8), (2.75, .8), (2.75, 1.3), (3, 1.3)], 11, ['grau', 'grau', 'planken', 'grau', 'grau'])
    b.kiste(-8.6, -1.9, za, -6.2, -1.5, za + 1.6, 'gelb'); b.kiste(-8.6, 1.5, za, -6.2, 1.9, za + 1.6, 'gelb')
    b.stab((-10.4, -3.2, za + 1.9), (-10.4, 3.2, za + 1.9), .5, 'grau')
    for s in (1, -1):
        b.stab((-10.4, s * 3.1, za), (-10.4, s * 3.1, za + 1.9), .5, 'grau')
        for x in (-11.8, 8.6):
            b.rohr((x, s * (1.4 if x > 0 else 3), deck(x)[1]), (x, s * (1.4 if x > 0 else 3), deck(x)[1] + 1.3), .4, 'dunkel', 7)
    b.drehen((8.9, -1.2, deck(9)[1] + 1.1), (0, 1, 0), [(0, .9), (.2, .9), (.2, .5), (2.2, .5), (2.2, .9), (2.4, .9)], 9, ['grau', 'grau', 'planken', 'grau', 'grau'])
    b.fahrer(-9.4 + 2.2, 3.1, za + .9, 'orange', 'weiss', .9)
    return b


def lotsenboot():
    b = Bau()
    deck = rumpf(b, 21, 7, 2.2, 2.7, 1.9, .84, deck='deck', schanz=.5, voll=.5, plan=2.1)
    z = deck(0)[1]
    for s in (1, -1):   # Kennstreifen
        r = [[(x, s * (deck(x)[0] + .38), deck(x)[1] - 1.05), (x, s * (deck(x)[0] + .4), deck(x)[1] - .6)] for x in (-1.5, 0, 1.5)]
        b.netz(r[::-1] if s > 0 else r, 'weiss')
    haus(b, -4.6, 5.2, 2.5, z, z + 2.6, 'orange', 1.2, 0, .15, .8)
    haus(b, -3.6, 3.2, 2.35, z + 2.4, z + 5.6, 'weiss', 1.0, .5, .3, .7, (z + 3.4, z + 5.1, 3, 3), 'orange')
    zd = z + 6.1
    b.rohr((-1.4, 0, zd), (-1.8, 0, zd + 3.6), .16, 'weiss', 6, .08); b.kiste(-1.1, -1.2, zd + 1.1, -.8, 1.2, zd + 1.4, 'weiss')
    b.stab((-1.6, -1.1, zd + 2.2), (-1.6, 1.1, zd + 2.2), .12, 'weiss'); b.kugel(-1.8, 0, zd + 3.7, .24, .24, .26, 'licht', 6, 4)
    b.kugel(1, 0, zd + .3, .4, .4, .35, 'licht', 7, 4)
    rel = [(x, s * (deck(x)[0] - .15), deck(x)[1] + .4) for s, liste in ((1, (4.6, 6.4, 8.2)), (-1, (8.2, 6.4, 4.6))) for x in liste]
    reling(b, rel, 1.7, 'chrom', .11)
    for s in (1, -1):
        reling(b, [(x, s * (deck(x)[0] - .15), deck(x)[1] + .4) for x in (-9.6, -7.4, -5.2)], 1.7, 'chrom', .11)
    b.kiste(-8.6, -1.3, deck(-8)[1], -6.6, 1.3, deck(-8)[1] + 1, 'weiss', .3)
    b.fahrer(-6.2, 1.6, z + .7, 'orange', 'orange', .85)
    return b


def motorboot():
    b = Bau()
    deck = rumpf(b, 16.5, 6.4, 1.5, 2.1, 1.5, .88, 'gummi', 'planken', .7, .45, 'blau', 'weiss', 13, 2.2)
    z = deck(0)[1]
    # Vordeck geschlossen, Windschutzscheibe, Sitze, Sonnendach
    vor = [[(x, -deck(x)[0], deck(x)[1] + .68), (x, -deck(x)[0] * .4, deck(x)[1] + 1.05 * min(1, (8.4 - x) / 3 + .3)), (x, deck(x)[0] * .4, deck(x)[1] + 1.05 * min(1, (8.4 - x) / 3 + .3)), (x, deck(x)[0], deck(x)[1] + .68)] for x in (1.6, 3.4, 5.2, 6.8, 7.9)]
    b.netz([r[::-1] for r in vor], 'weiss')
    b.flaeche([(1.6, -deck(1.6)[0], z), (1.6, -deck(1.6)[0], z + .72), (1.6, deck(1.6)[0], z + .72), (1.6, deck(1.6)[0], z)], 'weiss')
    sch = lambda f: [(1.2 - f * 1.1 - 1.6, -2.5 + f * .35, z + .7 + f * 1.9), (2.0 - f * 1.3, -1.7 + f * .3, z + .8 + f * 1.9), (2.0 - f * 1.3, 1.7 - f * .3, z + .8 + f * 1.9), (1.2 - f * 1.1 - 1.6, 2.5 - f * .35, z + .7 + f * 1.9)]
    b.netz([sch(0), sch(1)], 'glas'); b.netz([[(x - .05, y, zz) for x, y, zz in sch(1)], [(x - .05, y, zz) for x, y, zz in sch(0)]], 'glas')
    for p, q in zip(sch(1), sch(1)[1:]):
        b.stab(p, q, .14, 'chrom')
    for y in (-1.3, 1.3):
        b.kiste(-2.2, y - .85, z, -.6, y + .85, z + 1.1, 'weiss', .2); b.kiste(-2.7, y - .85, z + .9, -2.1, y + .85, z + 2.4, 'weiss', .2)
    b.kiste(-6.8, -2.2, z, -5.2, 2.2, z + 1.1, 'blau', .25)
    b.fahrer(-1.6, 1.3, z + 1.1, 'rot', 'weiss', .82); b.fahrer(-1.6, -1.3, z + 1.1, 'blau', 'holz', .78)
    b.kiste(-9.6, -.7, .6, -8.2, .7, 3.6, 'dunkel', .3); b.kiste(-9.2, -.25, -1.4, -8.6, .25, .8, 'dunkel')
    reling(b, [(x, s * (deck(x)[0] - .2), deck(x)[1] + .7) for s, l in ((1, (3.2, 5.2, 7.1)), (-1, (7.1, 5.2, 3.2))) for x in l], 1.0, 'chrom', .1)
    b.rohr((-7.4, 2.4, z), (-7.9, 2.4, z + 3.2), .08, 'chrom', 5); b.kugel(-7.9, 2.4, z + 3.3, .2, .2, .2, 'licht', 6, 4)
    return b


def segelboot():
    b = Bau()
    deck = rumpf(b, 26, 7.6, 2.2, 2.3, 1.2, .7, None, 'planken', .25, .48, 'blau', 'weiss', 15, 2.1)
    b.netz([[(x, y, z) for x, y, z in ((-2.5, 0, -2), (3.5, 0, -2), (2.4, 0, -6), (-1.6, 0, -6))], [(x, y + .3, z) for x, y, z in ((-2.5, 0, -2), (3.5, 0, -2), (2.4, 0, -6), (-1.6, 0, -6))]], 'antifouling', True)
    z = deck(0)[1]
    haus(b, -2.6, 6.2, 2.3, z, z + 1.7, 'weiss', 1.8, .2, .3, .7, (z + .6, z + 1.25, 1, 4))
    # Plicht mit Bänken, Pinne, zwei Leute
    b.kiste(-10, -2.6, z, -2.8, -1.2, z + 1, 'holz'); b.kiste(-10, 1.2, z, -2.8, 2.6, z + 1, 'holz')
    b.stab((-11.6, 0, z + 1.4), (-8, .5, z + 1.8), .18, 'holz'); b.fahrer(-8.6, 1.9, z + 1, 'rot', 'weiss', .85); b.fahrer(-5, -1.9, z + 1, 'blau', 'holz', .82)
    # Mast, Baum, Segel mit Bauch nach Lee
    b.rohr((2.2, 0, z), (2, 0, 41.5), .3, 'chrom', 7, .18); b.rohr((2, 0, 7), (-10.4, 1.4, 6.8), .22, 'chrom', 6)
    def segel(vorlieg, achter, bauch, n=6):
        """Dreieck zwischen Vorderkante und Achterkante, beide als Funktion f(0..1) -> Punkt."""
        netz = [[tuple(Vector(vorlieg(i / n)).lerp(Vector(achter(i / n)), k / n) + Vector((0, bauch * math.sin(math.pi * min(1, k / n * 1.15) ** .8) * math.sin(math.pi * (.12 + i / n * .8)), 0))) for k in range(n + 1)] for i in range(n + 1)]
        b.netz(netz, 'segel'); b.netz([[(x, y - .06, zz) for x, y, zz in r[::-1]] for r in netz], 'segel')
    segel(lambda f: (1.8, 0, 7.4 + 33.4 * f), lambda f: (-10.2 + 11.6 * f + 2.4 * math.sin(math.pi * f) * -.6, 1.4 * (1 - f), 7.2 + 33.6 * f), 1.7)
    segel(lambda f: (12.2 - 10 * f, 0, 4.2 + 32 * f), lambda f: (.8 + 1.2 * f, 1.9 * (1 - f), 5.6 + 30.6 * f), 1.5)
    for p, q in (((12.4, 0, 3.6), (2, 0, 37)), ((-12.6, 0, 3), (2, 0, 41.3)), ((1.4, 3.5, 2.4), (2, 0, 34)), ((1.4, -3.5, 2.4), (2, 0, 34))):
        b.rohr(p, q, .06, 'grau', 3)
    b.netz([[(1.9, 0, 41.4), (1.9, 0, 42.6)], [(-.4, .4, 41.8), (-.4, .4, 42.5)]], 'rot')
    reling(b, [(x, s * deck(x)[0], deck(x)[1] + .2) for s, l in ((1, (8.6, 10.6, 12)), (-1, (12, 10.6, 8.6))) for x in l], 1.4, 'chrom', .1)
    reling(b, [(-9, 2.9, z + .4), (-12, 2.6, z + .4), (-12, -2.6, z + .4), (-9, -2.9, z + .4)], 1.4, 'chrom', .1)
    return b


def kahn():
    """Torfkahn am Ufer des Fehnkanals: flacher Rumpf, Laderaum mit Torf, kleine Kajüte."""
    b = Bau()
    deck = rumpf(b, 29, 7, 1, 3, 1.1, .7, 'holz', 'planken', .4, .5, 'schwarz', 'lack', 15, 3.4)
    z = deck(0)[1]
    b.kiste(-6.5, -2.4, z, 8.5, 2.4, z + 1, 'holz')
    b.netz([r[::-1] for r in [[(x, -2.1, z + .9), (x, -1 - .2 * math.sin(x * 2), z + 1.7 + .3 * math.sin(x * 1.7)), (x, 1 + .2 * math.cos(x), z + 1.8 + .25 * math.cos(x * 2.3)), (x, 2.1, z + .9)] for x in (-6.2, -4, -1.8, .4, 2.6, 4.8, 7, 8.2)]], 'schwarz')
    haus(b, -12.4, -7.2, 2.4, z, z + 2.6, 'weiss', .2, .1, .15, .5, (z + 1.1, z + 2, 2, 2), 'antifouling')
    b.rohr((-11.2, 1.4, z + 2.8), (-11.2, 1.4, z + 4.4), .28, 'schwarz', 6)
    b.stab((-14, 0, z + .8), (-16, 0, z + 2), .3, 'holz', 1.4); b.stab((-14.6, 0, z + 1.6), (-11.8, .4, z + 3), .2, 'holz')
    b.rohr((10.8, 0, deck(10)[1]), (10.8, 0, deck(10)[1] + 1.4), .3, 'holz', 6)
    b.stab((-6, 2.5, z + 1.2), (9, 2.7, z + 1.3), .18, 'planken')
    return b


# Name -> (Bauplan, steht auf dem Boden?)
MODELLE = {
    'limousine': (limousine, True), 'kombi': (kombi, True), 'kleinwagen': (kleinwagen, True), 'kleinbus': (kleinbus, True),
    'lkw': (lkw, True), 'last_stahl': (last_stahl, False), 'last_container': (last_container, False),
    'stapler': (stapler, True), 'gabel_leer': (gabel_leer, True), 'gabel_stahl': (gabel_stahl, False), 'gabel_kisten': (gabel_kisten, False),
    'blockwagen': (blockwagen, True), 'last_block': (last_block, False),
    'schlepper': (schlepper, False), 'lotsenboot': (lotsenboot, False), 'motorboot': (motorboot, False), 'segelboot': (segelboot, False), 'kahn': (kahn, False),
}


# ---------- Blender: Körper anlegen, Umgebungsschatten rechnen, ausgeben ---------------------
def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    f, rau, met, art = STOFFE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF'].inputs
    p['Base Color'].default_value = (*(linear('#2e5d8c') if art == 1 else linear(f)), 1)
    p['Roughness'].default_value, p['Metallic'].default_value = rau, met
    return m


def koerper(name, bau):
    me = bpy.data.meshes.new(name)
    me.from_pydata(bau.v, [], bau.f)
    for s in NAMEN:
        me.materials.append(material(s))
    me.polygons.foreach_set('material_index', [NAMEN.index(s) for s in bau.s])
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    waehlen(o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=.002)
    bpy.ops.mesh.dissolve_degenerate(threshold=.001)
    bpy.ops.mesh.quads_convert_to_tris(quad_method='BEAUTY', ngon_method='BEAUTY')
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    return o


def waehlen(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def ausgeben(o):
    me = o.data
    me.calc_loop_triangles()
    ao, nor = me.color_attributes['ao'].data, me.corner_normals
    gross = max(abs(c) for v in me.vertices for c in v.co)
    ecken, idx, pos, norm, rest = {}, [], [], [], []
    for t in me.loop_triangles:
        for l in t.loops:
            p, n = me.vertices[me.loops[l].vertex_index].co, nor[l].vector
            q, m = tuple(round(c / gross * 32767) for c in p), tuple(round(c * 127) for c in n)
            a = max(.3, min(1, ao[l].color[0] * 1.12)) ** .85
            k = (q, tuple(c // 6 for c in m), t.material_index)
            if k not in ecken:
                ecken[k] = [len(ecken), a, 1]
                pos += q; norm += m; rest.append(t.material_index)
            else:
                ecken[k][1] += a; ecken[k][2] += 1
            idx.append(ecken[k][0])
    n = len(ecken)
    assert n < 65536, o.name
    schatten = [round(255 * e[1] / e[2]) for e in ecken.values()]
    roh = struct.pack(f'<{n * 3}h', *pos) + struct.pack(f'<{len(idx)}H', *idx) + struct.pack(f'<{n * 3}b', *norm) + bytes(schatten) + bytes(rest)
    print(f'MODELL {o.name:15} Dreiecke {len(idx) // 3:5}  Ecken {n:5}  {len(roh) * 4 // 3 // 1024:3} KB')
    return {'g': round(gross, 4), 'n': n, 'i': len(idx), 'd': base64.b64encode(roh).decode()}


def szene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.seed = 'CPU', 48, 1
    sc.world = bpy.data.worlds.new('welt')
    sc.world.light_settings.distance = 9
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.mesh.primitive_plane_add(size=300)
    return sc, bpy.context.object


def uebersicht(sc, boden, koerperListe, datei):
    boden.data.materials.append(material('deck')); boden.location.z = 0; boden.hide_render = False
    n = math.ceil(math.sqrt(len(koerperListe)))
    for i, o in enumerate(koerperListe):
        o.hide_render = False
        o.location = ((i % n) * 58, -(i // n) * 44, 0 if MODELLE[o.name][1] or o.name.startswith(('last', 'gabel')) else 3)
        o.rotation_euler.z = -.6
    w = sc.world; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.6, .75, .95, 1)
    bpy.ops.object.light_add(type='SUN', rotation=(.75, .3, .5)); bpy.context.object.data.energy = 3
    mitte = Vector(((n - 1) * 29, -((len(koerperListe) - 1) // n) * 22, 4))
    bpy.ops.object.camera_add(location=mitte + Vector((0, -150, 125))); c = bpy.context.object
    c.rotation_euler = (mitte - c.location).to_track_quat('-Z', 'Y').to_euler()
    c.data.type = 'ORTHO'; c.data.ortho_scale = n * 58 + 6; c.data.clip_end = 1000; sc.camera = c
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1050
    sc.cycles.samples, sc.cycles.use_denoising = 24, True
    sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.abspath(datei)
    bpy.ops.render.render(write_still=True)


sc, boden = szene()
aus, fertig = {}, {}
for name, (plan, steht) in MODELLE.items():
    o = koerper(name, plan())
    ao = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    o.data.color_attributes.active_color = ao
    boden.hide_render = not steht
    for p in fertig.values():
        p.hide_render = True
    waehlen(o)
    bpy.ops.object.bake(type='AO')
    aus[name] = ausgeben(o)
    fertig[name] = o
with open(os.path.join(ORDNER, '..', 'js', 'modelle.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('/* Fahrzeuge und kleine Boote als fertige 3D-Körper. Erzeugt mit Blender: tools/blender-modelle.py. Nicht von Hand ändern.\n'
            '   stoffe: Name, Farbe, Rauheit, Metall, Art. modelle: Größe g, Eckpunkte n, Indizes i, Daten d (siehe render-3d-modelle.js). */\n'
            '(function (root) {\n  var WT = root.WT = root.WT || {};\n  WT.MODELLE = { stoffe: ' + json.dumps([[k, *v] for k, v in STOFFE.items()]) + ',\n    modelle: {\n' +
            ',\n'.join(f'      {k}: ' + json.dumps(v) for k, v in aus.items()) + '\n    } };\n})(typeof window !== \'undefined\' ? window : globalThis);\n')
if ARGS and ARGS[0] != '-':
    zeigen = ARGS[1].split(',') if len(ARGS) > 1 else list(fertig)
    uebersicht(sc, boden, [fertig[n] for n in zeigen], ARGS[0])
