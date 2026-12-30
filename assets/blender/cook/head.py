"""The head: skull, ears, nose, the features of the face, hair and what some cooks wear."""

from math import cos, pi, sin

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


def even(n):
    """Angles around the head, closer together at the temples where hairlines bend."""
    fine = np.linspace(-pi, pi, 721)
    dense = 1 + 1.6 * np.exp(-(((np.abs(fine) - 1.0) / 0.38) ** 2))
    total = np.concatenate([[0], np.cumsum((dense[1:] + dense[:-1]) / 2)])
    return np.interp(np.arange(n) / n * total[-1], total, fine)


def locks(a, count):
    """1 on top of a lock of hair, 0 in the crease between two of them."""
    return abs(cos(a * count / 2)) ** 0.6


def shell(hairline, thick, slot="hair", n=72, top=HAT_Y + 0.035):
    """A coat of hair from the hat down to `hairline(angle)`, rolled under at its edge."""
    rows = []
    for t, k in (
        (0, 0.25), (0.35, 0.85), (0.64, 1.0), (0.82, 0.98), (0.93, 0.82), (0.99, 0.52),
        (1.0, 0.22), (0.97, -0.12)
    ):
        row = []
        for a in even(n):
            y = mix(top, min(top - 0.01, hairline(a)), t)
            row.append(round_head(a, y, thick(a) * k))
        rows.append(row)
    return grid(rows, slot).outward((0, 1.45, 0)).bone("head")


def spline(points, n):
    """A smooth path through the points, `n` steps between two of them."""
    p = [np.array(v, dtype=float) for v in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for t in np.arange(n) / n:
            out.append(0.5 * (
                2 * p[i] + (p[i + 1] - p[i - 1]) * t
                + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t**2
                + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t**3
            ))
    return [*out, p[-2]]


def around(angle, y, off):
    return np.array(round_head(angle, y, off))


def curve(points):
    """An even function of the angle through (angle, value) points, round at every one of them."""
    xs, ys = (np.array(v, dtype=float) for v in zip(*points))
    slopes = np.diff(ys) / np.diff(xs)
    ends = np.zeros(len(xs))
    for i in range(1, len(xs) - 1):
        before, after = slopes[i - 1], slopes[i]
        # No bump past the highest and the lowest point.
        ends[i] = 0 if before * after <= 0 else 2 * before * after / (before + after)

    def at(a):
        a = min(max(abs(a), xs[0]), xs[-1])
        i = min(int(np.searchsorted(xs, a, "right")) - 1, len(xs) - 2)
        h = xs[i + 1] - xs[i]
        t = (a - xs[i]) / h
        return (
            ys[i] * (1 + 2 * t) * (1 - t) ** 2 + h * ends[i] * t * (1 - t) ** 2
            + ys[i + 1] * t**2 * (3 - 2 * t) + h * ends[i + 1] * t**2 * (t - 1)
        )

    return at


def hairstyles():
    """Hairlines are drops below the hat, from the face (0) to the neck (3.14). Ears are at 1.6."""

    def front(a):
        return smooth(0.95, 0.55, abs(a))

    drop = curve([(0, 0.030), (0.55, 0.030), (0.90, 0.075), (1.17, 0.158), (1.44, 0.085),
                  (1.62, 0.070), (1.80, 0.100), (2.14, 0.215), (2.50, 0.252), (3.15, 0.262)])
    wave_ = curve([(0, 0.0), (0.62, 0.0), (0.90, 0.045), (1.14, 0.112), (1.42, 0.084),
                   (1.62, 0.072), (1.80, 0.100), (2.18, 0.225), (2.6, 0.264), (3.15, 0.275)])

    def behind(a):
        return smooth(1.65, 2.05, abs(a))

    def short(a):
        return HAT_Y - drop(a) + 0.022 * behind(a) * (1 - locks(a, 9))

    def swoop(a):
        lock = 0.085 * front(a) * (0.65 + 0.35 * cos((a - 0.35) * 5.2))
        return HAT_Y - 0.022 - lock - wave_(a) + 0.022 * behind(a) * (1 - locks(a, 9))

    curtain = curve([(0, 0.050), (0.56, 0.050), (0.70, 0.085), (0.82, 0.200), (0.94, 0.285),
                     (1.15, 0.325), (1.5, 0.335), (3.15, 0.335)])

    def bob(a):
        # Falls beside the cheek, with a corner that turns in under the jaw.
        return HAT_Y - 0.020 - curtain(a)

    def full(a):
        return (0.026 + 0.020 * behind(a)) * (1 - 0.30 * behind(a) * (1 - locks(a, 9)))

    def heavy(a):
        k = smooth(0.55, 0.95, abs(a))
        return (0.030 + 0.036 * k) * (1 - 0.22 * k * (1 - locks(a + pi / 11, 11)))

    styles = {
        "short": shell(short, full),
        "swoop": shell(swoop, lambda a: full(a) + 0.014 * front(a)),
        "bob": shell(bob, heavy),
    }

    neat = shell(lambda a: short(a) + 0.02 * smooth(1.8, 2.4, abs(a)), full)

    def tie(y, z):
        ring = [(0.045 * cos(a), y + 0.045 * sin(a), z) for a in np.linspace(0, 2 * pi, 11)]
        return tube(ring, 0.012, "apron", 6).bone("head")

    bun = ball(0.082, 0.074, 0.072, "hair", 16, 11).move(0, 1.395, -0.385).bone("head")
    styles["bun"] = join(neat, bun, tie(1.40, -0.335))

    path = spline([
        (0, 1.435, -0.33), (0, 1.440, -0.40), (0, 1.375, -0.465), (0, 1.25, -0.475),
        (0, 1.13, -0.445), (0, 1.06, -0.445),
    ], 3)
    steps = np.linspace(0, 1, len(path))
    girth = np.interp(steps, [0, 0.12, 0.35, 0.6, 0.82, 1], [0.034, 0.052, 0.080, 0.080, 0.056, 0.016])
    tail = tube(path, list(girth), "hair", 12, up=(1, 0, 0))

    def swing(x, y, z):
        k = smooth(1.38, 1.12, y)
        return {"head": 1 - 0.5 * k, "puff": 0.5 * k}

    styles["tail"] = join(neat, tail.skin(swing), tie(1.425, -0.355))

    # A cap of hair, then balls half sunk in it, big ones low and small ones on the forehead.
    curls = [shell(
        lambda a: HAT_Y - 0.03 - 0.10 * smooth(0.8, 1.1, abs(a)) - 0.17 * smooth(1.75, 2.3, abs(a)),
        lambda a: 0.030,
        n=32,
    )]
    for a, y, r in (
        (0.96, 1.505, 0.068), (1.17, 1.405, 0.080), (1.60, 1.475, 0.092), (1.82, 1.350, 0.092),
        (2.18, 1.465, 0.092), (2.36, 1.315, 0.096), (2.78, 1.440, 0.100), (2.90, 1.285, 0.090),
        (0.60, 1.545, 0.052), (0.20, 1.555, 0.050),
    ):
        for k in (-1, 1):
            curls.append(ball(r, r * 0.96, r, "hair", 12, 7).move(*around(k * a, y, -0.004)))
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
    """A soft roll from under the hat, down the cheek in front of the ear and around the chin."""
    middle = [(1.16, HAT_Y + 0.02), (1.20, 1.44), (1.17, 1.345), (1.02, 1.245), (0.74, 1.180),
              (0.38, 1.152), (0, 1.146)]
    middle = middle[:-1] + [(-a, y) for a, y in reversed(middle)]
    path = spline([(*p, 0) for p in middle], 3)
    rows = []
    for i, (a, y, _) in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        # Angles as distances on the head, to go straight across the roll.
        d = np.array([d[0] * 0.33, d[1]])
        across = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        chin = smooth(0.95, 0.15, abs(a)) if y < 1.30 else 0.0
        high = smooth(1.34, 1.46, y)
        half = mix(mix(0.066, 0.040, high), 0.062, chin)
        puffy = mix(mix(0.036, 0.022, high), 0.052, chin)
        row = []
        for u in (-1.0, -0.93, -0.72, -0.36, 0.0, 0.36, 0.72, 0.93, 1.0):
            lift = puffy * (1 - abs(u) ** 2.6) ** 0.6 - 0.005
            row.append(round_head(a + across[0] * u * half / 0.33, y + across[1] * u * half, lift))
        rows.append(row)
    return grid(rows, "hair", False).outward((0, 1.35, 0)).bone("head")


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
