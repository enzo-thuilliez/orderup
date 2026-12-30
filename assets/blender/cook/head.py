"""The head: skull, ears, nose, the features of the face, hair and what some cooks wear."""

from math import atan2, cos, pi, sin

import numpy as np

from rig import BROW, EYE, MOUTH
from shapes import ball, grid, join, mix, smooth, tube

CENTRE_Y = 1.412
HALF = 0.330
WIDE = 0.372
DEEP = 0.334
POWER = 2.04


def radii(y):
    """Half width and half depth of the head at a height: full cheeks, a rounder top."""
    v = min(1.0, max(-1.0, (y - CENTRE_Y) / HALF))
    r = (1 - abs(v) ** 2.18) ** (1 / 2.18)
    cheeks = 1 + 0.055 * np.exp(-(((v + 0.38) / 0.36) ** 2)) - 0.05 * smooth(0.0, 1.0, v)
    return WIDE * r * cheeks, DEEP * r * (1 + 0.02 * np.exp(-(((v + 0.35) / 0.4) ** 2)))


def depth(x, y):
    rx, rz = radii(y)
    return rz * (1 - min(1.0, abs(x) / max(rx, 1e-6)) ** POWER) ** (1 / POWER)


def normal(x, y):
    e = 1e-3
    n = np.array([
        (depth(x - e, y) - depth(x + e, y)) / (2 * e),
        (depth(x, y - e) - depth(x, y + e)) / (2 * e),
        1.0,
    ])
    return n / np.linalg.norm(n)


def on_head(x, y, off=0.0):
    """The front of the head at (x, y)."""
    return np.array([x, y, depth(x, y)]) + off * normal(x, y)


def round_head(angle, y, off=0.0):
    """A point around the head. Angle 0 is the face."""
    rx, rz = radii(y)
    s, c = sin(angle), cos(angle)
    k = (abs(s) ** POWER + abs(c) ** POWER) ** (-1 / POWER)
    return ((rx + off) * s * k, y, (rz + off) * c * k)


def skull():
    n, rings = 28, 15
    rows = []
    for i in range(1, rings):
        y = CENTRE_Y - HALF * cos(pi * i / rings)
        rows.append([round_head(2 * pi * j / n, y) for j in range(n)])
        # Every hat covers the rest.
        if y > HAT_Y + 0.02:
            break
    head = grid(rows, "skin", True, (0, CENTRE_Y - HALF, 0)).outward((0, CENTRE_Y, 0))
    # Soft blush, whatever the skin.
    for i, (x, y, z) in enumerate(head.verts):
        d = ((abs(x) - 0.215) / 0.085) ** 2 + ((y - 1.285) / 0.062) ** 2
        k = np.exp(-d) if z > 0 else 0
        head.tint[i] = (1 - 0.02 * k, 1 - 0.30 * k, 1 - 0.27 * k)
    return head


def ears():
    ear = ball(0.030, 0.062, 0.046, "skin", 10, 7)
    for i, (x, y, z) in enumerate(ear.verts):
        if x > 0:
            dent = np.exp(-((y / 0.034) ** 2 + (z / 0.024) ** 2))
            ear.verts[i][0] = x - 0.024 * dent
            ear.tint[i] = (1 - 0.05 * dent, 1 - 0.28 * dent, 1 - 0.30 * dent)
    ear.turn("y", 0.25).move(0.374, 1.365, -0.015)
    return join(ear, ear.mirrored())


def nose():
    x, y, z = on_head(0, 1.322)
    shape = ball(0.036, 0.029, 0.030, "skin", 10, 6).move(x, y, z + 0.008)
    shape.tint[:] = (1.0, 0.86, 0.84)
    return shape


def lay(shape, at, off=0.0):
    """Lay a flat shape (x, y, height above the skin) on the face around a point."""
    ax, ay = at
    return shape.map(lambda x, y, h: on_head(ax + x, ay + y, h + off))


def eyes():
    """Dark beads with two glints, both on the same side: the light comes from there."""
    out = []
    for k, name in ((1, "eyeL"), (-1, "eyeR")):
        x, y = k * EYE[0], EYE[1]
        n = normal(x, y)
        side = np.cross((0, 1, 0), n)
        side = side / np.linalg.norm(side)
        bead = ball(0.041, 0.057, 0.022, "eye", 14, 8)
        big = ball(0.0145, 0.0165, 0.006, "hat", 8, 5).move(-0.011, 0.021, 0.0185)
        small = ball(0.0065, 0.007, 0.004, "hat", 6, 4).move(0.013, -0.021, 0.0175)
        both = join(bead, big, small)
        out.append(both.frame(on_head(x, y, 0.002), side, np.cross(n, side), n).bone(name))
    return join(*out)


def stroke(points, width, slot, at, name, height=0.006, n=5):
    path = [(x, y, height * 0.4) for x, y in points]
    return lay(tube(path, width, slot, n, 0.75), at).bone(name)


def pad(outline, slot, lift, at, name, dome=0.003):
    """A filled shape on the face, a little rounder in the middle."""
    pts = np.array(outline, dtype=float)
    c = pts.mean(axis=0)
    rows = []
    for t, h in ((1.0, -0.006), (0.97, lift), (0.55, lift + dome)):
        rows.append([(*(c + (p - c) * t), h) for p in pts])
    shape = grid(rows, slot, True, None, (*c, lift + dome)).outward((*c, -1))
    return lay(shape, at).bone(name)


def oval(rx, ry, y=0.0, n=16):
    return [(rx * cos(2 * pi * i / n), y + ry * sin(2 * pi * i / n)) for i in range(n)]


def face():
    parts = [eyes()]
    for k, side in ((1, "L"), (-1, "R")):
        at = (k * EYE[0], EYE[1])
        # A smiling closed eye, and a sleepy one.
        arc = [(0.050 * cos(a), 0.040 * sin(a) - 0.018) for a in np.linspace(0.12, pi - 0.12, 8)]
        parts.append(stroke(arc, 0.0115, "eye", at, f"arc{side}"))
        parts.append(stroke([(x, -0.6 * y - 0.012) for x, y in arc], 0.0105, "eye", at, f"sleep{side}"))
        # Squeezed shut: > <
        wince = [(k * 0.040, 0.036), (k * -0.030, 0.002), (k * 0.040, -0.032)]
        parts.append(stroke(wince, 0.0115, "eye", at, f"wince{side}"))
        brow = [(-0.048, -0.004), (-0.018, 0.007), (0.016, 0.008), (0.048, -0.006)]
        line = [(k * x, y) for x, y in brow]
        widths = [0.0115, 0.0145, 0.014, 0.010]
        parts.append(stroke(line, widths, "hair", (k * BROW[0], BROW[1]), f"brow{side}", 0.012))

    sweep = np.linspace(pi + 0.18, 2 * pi - 0.18, 9)
    smile = [(0.062 * cos(a), 0.040 * sin(a) + 0.018) for a in sweep]
    parts.append(stroke(smile, 0.0100, "mouth", MOUTH, "smile"))
    # Laid at its own height: the chin goes back, a turned smile would sink into it.
    frown = [(0.050 * cos(a), 0.030 * sin(a) - 0.020) for a in np.linspace(0.22, pi - 0.22, 9)]
    parts.append(stroke(frown, 0.0100, "mouth", MOUTH, "frown"))
    wobble = [(x, 0.011 * sin(x * 95 + 0.4)) for x in np.linspace(-0.062, 0.062, 11)]
    parts.append(stroke(wobble, 0.0095, "mouth", MOUTH, "wobble"))

    # A wide open smile: teeth above, tongue below.
    top = [(x, 0.030 - 0.006 * (1 - (x / 0.08) ** 2)) for x in np.linspace(-0.08, 0.08, 9)]
    low = [(0.08 * cos(a), 0.030 - 0.082 * sin(a)) for a in np.linspace(0, pi, 13)[1:-1]]
    parts.append(pad(top + low, "mouth", 0.004, MOUTH, "grin"))
    teeth = [(-0.062, 0.026), (0, 0.020), (0.062, 0.026), (0.055, 0.010), (0, 0.004), (-0.055, 0.010)]
    parts.append(pad(teeth, "hat", 0.0085, MOUTH, "grin", 0.0005))
    parts.append(pad(oval(0.040, 0.019, -0.026), "tongue", 0.0085, MOUTH, "grin", 0.001))

    parts.append(pad(oval(0.033, 0.040), "mouth", 0.004, MOUTH, "oh"))
    parts.append(pad(oval(0.021, 0.012, -0.022, 12), "tongue", 0.0085, MOUTH, "oh", 0.001))

    lick = ball(0.017, 0.022, 0.009, "tongue", 8, 5).move(0, -0.012, 0.006)
    parts.append(lay(lick, (0.030, 1.255)).bone("tongue"))
    return join(*parts)


# --- Hair, all under the hat -----------------------------------------------------------------

#: The hat sits here: hair starts just under its band.
HAT_Y = 1.545


def shell(hairline, thick, slot="hair", n=48, top=HAT_Y + 0.035):
    """A coat of hair from the hat down to `hairline(angle)`, rolled under at its edge."""
    rows = []
    for t, k in ((0, 0.25), (0.35, 0.85), (0.70, 1.0), (0.90, 0.88), (1.0, 0.45), (0.97, -0.12)):
        row = []
        for i in range(n):
            a = 2 * pi * i / n
            a = atan2(sin(a), cos(a))
            y = mix(top, min(top - 0.01, hairline(a)), t)
            row.append(round_head(a, y, thick(a) * k))
        rows.append(row)
    return grid(rows, slot).outward((0, 1.45, 0)).bone("head")


def around(angle, y, off):
    return np.array(round_head(angle, y, off))


def curve(points):
    """A smooth even function of the angle through (angle, value) points."""
    xs, ys = zip(*points)

    def at(a):
        a = abs(a)
        for i in range(len(xs) - 1):
            if a <= xs[i + 1]:
                return mix(ys[i], ys[i + 1], smooth(xs[i], xs[i + 1], a))
        return ys[-1]

    return at


def hairstyles():
    """Hairlines are drops below the hat, from the face (0) to the neck (3.14). Ears are at 1.6."""

    def front(a):
        return smooth(0.95, 0.55, abs(a))

    drop = curve([(0, 0.030), (0.62, 0.030), (0.86, 0.050), (1.12, 0.150), (1.26, 0.150),
                  (1.50, 0.075), (1.72, 0.075), (2.10, 0.205), (2.50, 0.250), (3.15, 0.262)])
    wave_ = curve([(0, 0.0), (0.70, 0.0), (1.05, 0.105), (1.22, 0.105), (1.48, 0.078),
                   (1.74, 0.078), (2.15, 0.215), (2.6, 0.262), (3.15, 0.275)])

    def short(a):
        return HAT_Y - drop(a)

    def swoop(a):
        lock = 0.085 * front(a) * (0.65 + 0.35 * cos((a - 0.35) * 5.2))
        return HAT_Y - 0.022 - lock - wave_(a)

    def bob(a):
        side = smooth(0.62, 1.16, abs(a))
        return HAT_Y - 0.020 - 0.050 * front(a) - 0.330 * side

    def full(a):
        return 0.024 + 0.016 * smooth(1.7, 2.3, abs(a))

    styles = {
        "short": shell(short, full),
        "swoop": shell(swoop, lambda a: full(a) + 0.014 * front(a)),
        "bob": shell(bob, lambda a: 0.032 + 0.034 * smooth(0.45, 1.25, abs(a))),
    }

    neat = shell(lambda a: short(a) + 0.02 * smooth(1.8, 2.4, abs(a)), full)

    def tie(y, z):
        ring = [(0.045 * cos(a), y + 0.045 * sin(a), z) for a in np.linspace(0, 2 * pi, 11)]
        return tube(ring, 0.012, "apron", 6).bone("head")

    bun = ball(0.082, 0.074, 0.072, "hair", 12, 9).move(0, 1.395, -0.375).bone("head")
    styles["bun"] = join(neat, bun, tie(1.40, -0.335))

    path = [
        (0, 1.435, -0.34), (0, 1.430, -0.40), (0, 1.385, -0.46), (0, 1.31, -0.485),
        (0, 1.225, -0.480), (0, 1.145, -0.455), (0, 1.09, -0.425),
    ]
    tail = tube(path, [0.036, 0.060, 0.076, 0.080, 0.070, 0.046, 0.018], "hair", 10, up=(1, 0, 0))

    def swing(x, y, z):
        k = smooth(1.38, 1.12, y)
        return {"head": 1 - 0.5 * k, "puff": 0.5 * k}

    styles["tail"] = join(neat, tail.skin(swing), tie(1.425, -0.355))

    curls = [shell(lambda a: HAT_Y - 0.03 - 0.10 * smooth(0.8, 1.1, abs(a)) - 0.16 * smooth(1.75, 2.3, abs(a)), lambda a: 0.02)]
    for a, y, r in (
        (0.98, 1.50, 0.066), (1.20, 1.40, 0.078), (1.62, 1.46, 0.088), (1.75, 1.33, 0.082),
        (2.25, 1.42, 0.092), (2.35, 1.28, 0.080), (2.85, 1.38, 0.092), (2.95, 1.25, 0.078),
        (0.62, 1.545, 0.048), (0.22, 1.552, 0.046),
    ):
        for k in (-1, 1):
            curls.append(ball(r, r * 0.92, r, "hair", 8, 5).move(*around(k * a, y, 0.004)))
    styles["curls"] = join(*curls).bone("head")
    return styles


# --- Beards, moustaches, glasses ---------------------------------------------------------------


def moustache():
    out = []
    for k in (-1, 1):
        curve = [(0.004, 0.004), (0.035, 0.006), (0.070, -0.008), (0.098, 0.008)]
        path = [(k * x, y, 0.010) for x, y in curve]
        out.append(lay(tube(path, [0.016, 0.022, 0.017, 0.006], "hair", 9, 0.8), (0, 1.292)))
    return join(*out).bone("head")


def beard():
    """From one sideburn to the other: down the cheeks and all around the chin."""
    n = 32
    upper = curve([(0, 1.212), (0.30, 1.222), (0.62, 1.288), (0.92, 1.375), (1.20, 1.450), (1.36, 1.470)])
    lower = curve([(0, 1.090), (0.80, 1.092), (1.02, 1.130), (1.20, 1.235), (1.36, 1.420)])
    rows = []
    for t, k in ((0, -0.10), (0.05, 0.60), (0.22, 1.0), (0.50, 1.12), (0.78, 1.05), (0.95, 0.75),
                 (1.0, 0.1)):
        row = []
        for i in range(n + 1):
            a = mix(-1.36, 1.36, i / n)
            edge = 1 - smooth(1.18, 1.36, abs(a)) * 0.75
            chin = 1 + 0.45 * smooth(0.7, 0.0, abs(a))
            y = mix(upper(a), lower(a), t)
            row.append(round_head(a, y, (0.030 * chin * k if k > 0 else -0.004) * edge))
        rows.append(row)
    # Closed under the chin.
    return grid(rows, "hair", False).outward((0, 1.25, 0)).bone("head")


def glasses():
    parts = []
    for k in (-1, 1):
        ring = []
        for a in np.linspace(0, 2 * pi, 17):
            ring.append(on_head(k * 0.140 + 0.076 * cos(a), 1.372 + 0.076 * sin(a), 0.026))
        parts.append(tube(ring, 0.0085, "frame", 5))
        temple = [
            on_head(k * 0.213, 1.385, 0.026),
            around(k * 1.15, 1.39, 0.020),
            around(k * 1.52, 1.39, 0.010),
        ]
        parts.append(tube(temple, 0.0075, "frame", 5, up=(0, 1, 0)))
    xs = np.linspace(-0.066, 0.066, 5)
    bridge = [on_head(x, 1.385 + 0.010 * (1 - (x / 0.066) ** 2), 0.028) for x in xs]
    parts.append(tube(bridge, 0.0085, "frame", 5))
    return join(*parts).bone("head")


def head():
    return {"head": join(skull(), ears(), nose()).bone("head"), "face": face()}
