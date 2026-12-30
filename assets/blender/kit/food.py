"""Food and small tools. Each stands on y = 0 of the current frame, a little oversized."""

import math

import numpy as np


def star(k, y, r):
    """The green crown of a tomato."""
    points = [(0, y + 0.004, 0)]
    for i in range(10):
        a = math.pi * i / 5
        q, drop = (r, 0.012) if i % 2 == 0 else (r * 0.35, 0)
        points.append((q * math.cos(a), y - drop, q * math.sin(a)))
    k.add("leaf", points, [(0, 1 + (i + 1) % 10, 1 + i) for i in range(10)], crease=80)
    k.cylinder("leaf", 0.006, 0.022, 0, y, 0, n=6, bevel=0.002, tone=0.8)


def tomato(k, x=0.0, z=0.0, y=0.0, r=0.06, tilt=0.0, seed=0):
    with k.at(x, y, z, ry=seed * 77, rx=tilt):
        k.lathe("tomato", [(0.001, 0.004), (r * 0.5, 0), (r * 0.92, r * 0.42), (r, r * 0.85), (r * 0.85, r * 1.32), (r * 0.45, r * 1.55), (0.001, r * 1.46)], n=14, crease=80)  # fmt: skip
        star(k, r * 1.56, r * 0.7)


def carrot(k, x=0.0, z=0.0, y=0.0, ry=0.0, s=1.0, tops=True):
    with k.at(x, y + 0.034 * s, z, ry=ry, s=s), k.at(rz=-90):
        k.lathe("carrot", [(0.002, 0), (0.012, 0.012), (0.022, 0.08), (0.031, 0.17), (0.034, 0.2), (0.026, 0.222), (0.008, 0.226)], n=10, crease=60)  # fmt: skip
        if tops:
            for i in range(5):
                k.leaf("leaf", 0.13 + 0.02 * (i % 2), 0.04, 0, 0.22, 0, ry=72 * i, lift=66, curl=35, tone=0.82 + 0.09 * (i % 3))


def carrot_slice(k, x=0.0, z=0.0, y=0.0, r=0.027, rx=0.0, ry=0.0):
    with k.at(x, y, z, rx=rx, ry=ry):
        k.cylinder("carrot", r, 0.012, n=12, bevel=0.003)
        k.cylinder("mustard", r * 0.4, 0.002, 0, 0.0115, 0, n=8, bevel=0.0005)


def lettuce(k, x=0.0, z=0.0, y=0.0, r=0.11, seed=1):
    with k.at(x, y, z, ry=seed * 41):
        k.ball("basil", r * 0.66, 0, r * 0.72, 0, n=12, m=7, lump=0.22, seed=seed)
        for ring, (count, lift, size) in enumerate(((5, 68, 1.2), (7, 44, 1.35))):
            for i in range(count):
                a = i * 360 / count + ring * 25
                petal(k, r * size, r * 1.15, a, lift, tone=0.78 + 0.07 * ((i + ring) % 3))


def petal(k, length, width, turn, lift, tone=1.0, color="leaf", fine=False):
    """A cupped salad leaf with a wavy edge, seen from both sides."""
    rows = [(0.0, 0.3), (0.3, 0.9), (0.62, 1.0), (0.88, 0.7), (1.0, 0.2)] if fine else [(0.0, 0.3), (0.5, 1.0), (1.0, 0.5)]
    points = []
    with k.at(ry=turn, rx=-lift):
        for i, (t, w) in enumerate(rows):
            cup = -length * 0.42 * t * t
            wave = 0.012 if i % 2 else -0.006
            for s in (-1, 0, 1):
                points.append((s * width / 2 * w, cup + abs(s) * (width * 0.14 * w + wave), length * t))
        front = []
        for i in range(len(rows) - 1):
            for j in range(2):
                a = i * 3 + j
                front.append((a, a + 3, a + 4, a + 1))
        # Leaves lying flat show one side only.
        back = [tuple(reversed(f)) for f in front] if lift > 30 else []
        k.add(color, points, front + back, crease=60, tone=tone)


def lemon(k, x=0.0, z=0.0, y=0.0, ry=0.0):
    with k.at(x, y + 0.038, z, ry=ry), k.at(rz=90):
        k.lathe("mustard", [(0.002, -0.063), (0.011, -0.054), (0.03, -0.034), (0.038, 0), (0.03, 0.034), (0.011, 0.054), (0.002, 0.063)], n=12, crease=80)


def corn(k, x=0.0, z=0.0, y=0.0, ry=0.0):
    with k.at(x, y + 0.03, z, ry=ry), k.at(rz=-90):
        rows = []
        for i in range(8):
            r = 0.03 * math.sqrt(max(0.05, 1 - (i / 8.5) ** 3))
            rows += [(r, i * 0.02 + 0.002), (r, i * 0.02 + 0.017), (r * 0.86, i * 0.02 + 0.0195)]
        k.lathe("mustard", rows + [(0.002, 0.162)], n=10, crease=35)
        for i in range(3):
            k.leaf("leaf", 0.12, 0.05, 0, 0.01, 0, ry=120 * i, lift=-55, curl=20, tone=0.9)


def bun(k, x=0.0, z=0.0, y=0.0, r=0.055, tone=1.0):
    k.lathe("bun", [(r * 0.8, 0), (r, r * 0.3), (r * 0.93, r * 0.68), (r * 0.6, r * 1.0), (0.001, r * 1.12)], n=14, x=x, y=y, z=z, crease=80, tone=tone)


def croissant(k, x=0.0, z=0.0, y=0.0, ry=0.0, s=1.0):
    """Fat rings on an arc, thinner towards the horns."""
    with k.at(x, y, z, ry=ry, s=s):
        sizes = [0.012, 0.024, 0.036, 0.043, 0.036, 0.024, 0.012]
        path, radii = [], []
        for i, r in enumerate(sizes):
            for d, q in ((-0.42, 0.78), (0, 1.0), (0.42, 0.9)):
                a = math.radians(200 + 140 * (i + d) / 6)
                path.append((0.085 * math.cos(a), max(0.034, 0.034), 0.05 + 0.085 * math.sin(a)))
                radii.append(r * q)
        k.pipe("bun", path, radii, n=9, tone=0.88)


def loaf(k, x=0.0, z=0.0, y=0.0, ry=0.0, s=1.0):
    """A country loaf with three cuts."""
    with k.at(x, y, z, ry=ry, s=s):
        k.ball("bun", 0.09, 0, 0.058, 0, n=16, m=9, sx=1.85, sy=0.68, tone=0.86)
        for i in (-1, 0, 1):
            with k.at(i * 0.075, 0.1185 - 0.0065 * abs(i), 0, ry=35, rz=-10 * i):
                k.ball("cream", 0.05, 0, 0, 0, n=8, m=4, sx=0.24, sy=0.12, sz=1.0, tone=0.95)


def plates(k, x=0.0, z=0.0, y=0.0, count=5, r=0.15, color="plate", rim=None, n=24):
    """A stack of plates; `rim` paints the edge of each one."""
    step = 0.022
    for i in range(count):
        y0 = y + i * step
        last = i == count - 1
        side = [(r * 0.97, y0 + 0.012), (r, y0 + 0.016), (r * 0.995, y0 + 0.021)]
        # Between two plates only the edge shows.
        k.lathe(color, [(r * 0.93, y0 - 0.0005) if i else (r * 0.6, y0), *side], n=n, x=x, z=z, crease=50, caps=(False, False))
        k.lathe(rim or color, [(r * 0.995, y0 + 0.021), (r * 0.93, y0 + 0.0215)], n=n, x=x, z=z, crease=80, caps=(False, False))
        if last:
            k.lathe(color, [(r * 0.93, y0 + 0.0215), (r * 0.68, y0 + 0.0105), (0.001, y0 + 0.0095)], n=n, x=x, z=z, crease=50)


def bowl(k, color="enamel", x=0.0, z=0.0, y=0.0, r=0.14, h=0.1, n=22, fill=None, rim="blue", tone=1.0):
    """An enamel bowl with a painted rim."""
    outer = [(r * 0.44, 0), (r * 0.72, h * 0.32), (r * 0.92, h * 0.72), (r * 0.97, h * 0.95)]
    inner = [(r * 0.94, h * 0.95), (r * 0.7, h * 0.35), (0.001, h * 0.14)]
    k.lathe(color, outer, n=n, x=x, y=y, z=z, crease=60, tone=tone)
    k.lathe(rim or color, [outer[-1], (r, h), inner[0]], n=n, x=x, y=y, z=z, crease=80, caps=(False, False))
    if fill:
        k.lathe(fill, [(r * 0.9, h * 0.78), (r * 0.5, h * 0.88), (0.001, h * 0.92)], n=n, x=x, y=y, z=z, crease=70)
    else:
        k.lathe(color, inner, n=n, x=x, y=y, z=z, crease=60, tone=tone)


def pot(k, color="copper", x=0.0, z=0.0, y=0.0, r=0.15, h=0.2, ry=0.0, fill="broth", grip="brass"):
    """An open pot with a rolled rim and two riveted ears."""
    with k.at(x, y, z, ry=ry):
        k.lathe(color, [(r - 0.022, 0), (r - 0.006, 0.006), (r, 0.022), (r, h - 0.016), (r + 0.01, h - 0.01), (r + 0.012, h - 0.004), (r + 0.004, h), (r - 0.008, h - 0.004), (r - 0.01, h - 0.05)], n=28, crease=60)  # fmt: skip
        k.lathe(fill, [(r - 0.009, h - 0.046), (r * 0.5, h - 0.04), (0.001, h - 0.04)], n=20, crease=70)
        for s in (-1, 1):
            path = [(s * (r - 0.004), h * 0.74, -0.05), (s * (r + 0.03), h * 0.76, -0.052), (s * (r + 0.05), h * 0.77, -0.03), (s * (r + 0.05), h * 0.77, 0.03), (s * (r + 0.03), h * 0.76, 0.052), (s * (r - 0.004), h * 0.74, 0.05)]  # fmt: skip
            k.pipe(grip, path, 0.0105, n=8, caps=False)


def pot_lid(k, r=0.15, color="copper", grip="brass"):
    """Sits on the rim of a pot of the same radius; y = 0 is the rim."""
    k.lathe(color, [(r - 0.012, -0.012), (r + 0.006, -0.002), (r + 0.012, 0.005), (r + 0.004, 0.011), (r * 0.72, 0.034), (r * 0.36, 0.047), (0.001, 0.05)], n=28, crease=60)
    k.lathe(grip, [(0.016, 0.046), (0.011, 0.056), (0.013, 0.066), (0.027, 0.074), (0.029, 0.084), (0.02, 0.094), (0.001, 0.097)], n=14, crease=60)


def pan(k, r=0.15, color="darkSteel", grip="wood", length=0.24):
    """A frying pan, its handle along +z."""
    k.lathe(color, [(r * 0.74, 0), (r * 0.8, 0.005), (r * 0.98, 0.046), (r, 0.052), (r * 0.965, 0.052), (r * 0.78, 0.012), (0.001, 0.012)], n=28, crease=50)
    k.box(color, 0.05, 0.028, 0.03, 0, 0.028, r - 0.002, bevel=0.006)
    k.pipe(color, [(0, 0.043, r), (0, 0.056, r + 0.06)], 0.009, n=8)
    k.pipe(grip, [(0, 0.053, r + 0.045), (0, 0.057, r + 0.062), (0, 0.068, r + 0.12), (0, 0.078, r + length - 0.02), (0, 0.08, r + length)], [0.011, 0.016, 0.017, 0.019, 0.012], n=10)  # fmt: skip


def hook(k, x, y, z, color="brass"):
    """An S-hook over a rail at (x, y, z), its low end 0.055 below."""
    path = k.arc((x, y, z), 0.022, 200, 20, 4, "zy") + k.arc((x, y - 0.04, z + 0.013), 0.012, 0, -200, 4, "zy")
    k.pipe(color, path, 0.005, n=6)


def hung_pan(k, x, y, z, r=0.15, color="copper"):
    """A pan hanging flat from a rail, its bottom towards the room."""
    hook(k, x, y, z)
    with k.at(x, y - 0.05, z + 0.012):
        handle = 0.2
        k.pipe("darkSteel", k.arc((0, -0.004, 0), 0.013, 0, 360, 10)[:-1], 0.005, n=6, closed=True)
        k.pipe("darkSteel", [(0, -0.016, 0), (0, -0.05, 0.004), (0, -handle, 0.008)], [0.008, 0.012, 0.01], n=8)
        with k.at(0, -handle - r + 0.012, -0.03, rx=90):
            k.lathe(color, [(r * 0.96, 0.002), (r, 0.0), (r * 0.985, 0.012), (r * 0.8, 0.052), (r * 0.74, 0.056), (0.001, 0.056)], n=28, crease=50)
            k.lathe(color, [(0.001, 0.045), (r * 0.76, 0.045), (r * 0.96, 0.002)], n=28, crease=50, tone=0.8)
        for s in (-1, 1):
            with k.at(s * 0.0, -handle - 0.004 + s * 0.012, 0.016, rx=90):
                k.cylinder("brass", 0.006, 0.006, n=8, bevel=0.002)


def hung_tool(k, x, y, z, head="ladle", color="steel"):
    hook(k, x, y, z)
    with k.at(x, y - 0.05, z + 0.012):
        k.pipe(color, k.arc((0, -0.004, 0), 0.012, 0, 360, 10)[:-1], 0.004, n=6, closed=True)
        k.pipe("blue", [(0, -0.016, 0), (0, -0.03, 0), (0, -0.12, 0), (0, -0.13, 0)], [0.008, 0.012, 0.011, 0.008], n=8)
        k.pipe(color, [(0, -0.12, 0), (0, -0.3, 0)], 0.007, n=8)
        if head == "ladle":
            with k.at(0, -0.325, 0.03, rx=20):
                r = 0.052
                k.lathe(color, [(0.001, -0.036), (r * 0.6, -0.028), (r * 0.94, -0.004), (r, 0.012), (r * 0.94, 0.012), (r * 0.55, -0.02), (0.001, -0.026)], n=16, crease=60)
        elif head == "whisk":
            for i in range(4):
                a = math.pi * i / 4
                c, s = math.cos(a), math.sin(a)
                side = [(0.022, -0.31), (0.034, -0.36), (0.03, -0.41), (0.0, -0.435)]
                loop = [(c * q, h, s * q) for q, h in side] + [(-c * q, h, -s * q) for q, h in side[-2::-1]]
                k.pipe(color, loop, 0.0028, n=5, caps=False)
        elif head == "skimmer":
            with k.at(0, -0.355, 0.0, rx=90):
                k.lathe(color, [(0.05, -0.004), (0.056, 0.0), (0.05, 0.004), (0.001, 0.001)], n=18, crease=60)
                k.lathe(color, [(0.001, -0.004), (0.05, -0.004)], n=18, crease=60)
        else:
            with k.at(0, -0.36, -0.004, rx=90):
                k.prism(color, [(0.042, 0.06), (-0.042, 0.06), (-0.036, -0.06), (0.036, -0.06)], 0.008, bevel=0.002)


def jar(k, fill, x=0.0, z=0.0, y=0.0, r=0.055, h=0.13, cap="wood", label=True):
    """The glass and what it holds are one shape."""
    k.lathe(fill, [(r - 0.012, 0), (r - 0.003, 0.004), (r, 0.016), (r, h - 0.03), (r * 0.82, h - 0.004), (r * 0.8, h + 0.004)], n=18, x=x, y=y, z=z, crease=60)
    k.cylinder(cap, r * 0.92, 0.034, x, y + h, z, n=18, bevel=0.007)
    if label:
        # A paper label with a blue line, round the front.
        for color, low, high, out in (("cream", 0.28, 0.66, 0.003), ("blue", 0.42, 0.52, 0.0055)):
            rings = [
                [((r + out) * math.sin(a), y + h * q, (r + out) * math.cos(a)) for a in np.linspace(-0.8, 0.8, 6)]
                for q in (low, high)
            ]
            points = [(px + x, py, pz + z) for ring in rings for px, py, pz in ring]
            k.add(color, points, [(i, i + 1, i + 7, i + 6) for i in range(5)], crease=60)


def bottle(k, color, x=0.0, z=0.0, y=0.0, r=0.04, h=0.26, cap="brass", label="cream"):
    k.lathe(color, [(r - 0.008, 0), (r - 0.002, 0.003), (r, 0.012), (r, h * 0.52), (r * 0.86, h * 0.62), (r * 0.42, h * 0.76), (r * 0.38, h * 0.93), (r * 0.46, h * 0.935), (r * 0.46, h * 0.96)], n=16, x=x, y=y, z=z, crease=50)  # fmt: skip
    k.cylinder(cap, r * 0.42, 0.024, x, y + h * 0.955, z, n=12, bevel=0.005)
    if label:
        k.lathe(label, [(r + 0.003, h * 0.14), (r + 0.003, h * 0.42)], n=16, x=x, y=y, z=z, caps=(False, False))


def herb(k, x=0.0, z=0.0, y=0.0, kind="bushy", s=1.0, ry=0.0, band="blue"):
    """A herb in an enamel pot with a blue band."""
    r, h = 0.08, 0.13
    with k.at(x, y, z, s=s, ry=ry):
        k.lathe("enamel", [(r * 0.7, 0), (r * 0.75, 0.006), (r * 0.94, h - 0.034)], n=18, crease=60)
        k.lathe(band, [(r * 0.94, h - 0.034), (r * 1.08, h - 0.032), (r * 1.1, h - 0.004), (r * 1.06, h), (r * 0.94, h - 0.002), (r * 0.9, h - 0.02)], n=18, crease=50)
        k.lathe("coffee", [(r * 0.91, h - 0.022), (r * 0.5, h - 0.012), (0.001, h - 0.01)], n=12, crease=80)
        if kind == "bushy":
            for i in range(19):
                t = i / 19
                a = i * 137.5
                out = 0.075 * math.sqrt(t)
                with k.at(out * math.cos(math.radians(a)), h + 0.09 - 0.07 * t, out * math.sin(math.radians(a))):
                    petal(k, 0.075, 0.062, 90 - a, 48 - 40 * t, tone=0.76 + 0.08 * (i % 4), color="basil" if i % 3 else "leaf")
            k.ball("leaf", 0.07, 0, h + 0.035, 0, n=8, m=5, tone=0.55)
        elif kind == "tall":
            for i in range(20):
                a = i * 137.5
                c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
                k.leaf("leaf", 0.24 + 0.05 * (i % 3), 0.022, 0.035 * c, h - 0.02, 0.035 * q, ry=90 - a, lift=78 - 3 * (i % 5), curl=40, tone=0.78 + 0.07 * (i % 4))
        else:
            for i in range(9):
                a = i * 137.5
                c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
                top = (0.075 * c, h + 0.12 + 0.02 * (i % 3), 0.075 * q)
                k.pipe("leaf", [(0, h - 0.015, 0), (0.03 * c, h + 0.07, 0.03 * q), top], 0.004, n=4, tone=0.8)
                for j in range(3):
                    with k.at(*top):
                        petal(k, 0.05, 0.05, 90 - a + (j - 1) * 80, 15, tone=0.8 + 0.08 * (i % 3))


def knife(k, x=0.0, z=0.0, y=0.0, ry=0.0):
    """A chef's knife lying flat, its point along +x."""
    with k.at(x, y, z, ry=ry):
        blade = [(0.255, -0.026), (0.22, 0.0), (0.16, 0.02), (0.08, 0.03), (0.0, 0.032), (0.0, -0.028), (0.16, -0.03)]
        k.prism("steel", blade, 0.006, bevel=0.002, y=0.008)
        k.box("steel", 0.02, 0.02, 0.04, -0.008, 0.001, 0.0, bevel=0.005)
        k.box("blueDeep", 0.13, 0.024, 0.034, -0.08, 0, 0, bevel=0.008, r=0.012)
        for i in (-0.115, -0.08, -0.045):
            k.cylinder("brass", 0.005, 0.003, i, 0.0225, 0, n=8, bevel=0.001)


def crate(k, w=0.5, d=0.36, h=0.22, x=0.0, z=0.0, y=0.0, ry=0.0, slats=3):
    """An open wooden crate."""
    with k.at(x, y, z, ry=ry):
        t = 0.018
        k.box("woodDark", w - 2 * t, 0.014, d - 2 * t, 0, 0.004, 0, bevel=0)
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.box("woodDark", 0.032, h - 0.01, 0.032, sx * (w / 2 - t - 0.016), 0.005, sz * (d / 2 - t - 0.016), bevel=0.004)
        gap = 0.016
        sh = (h - gap * (slats - 1)) / slats
        for i in range(slats):
            y0 = i * (sh + gap)
            tone = (1, 0.92, 0.96)[i % 3]
            for s in (-1, 1):
                k.box("wood", w, sh, t, 0, y0, s * (d / 2 - t / 2), bevel=0.004, tone=tone)
                k.box("wood", t, sh, d - 2 * t, s * (w / 2 - t / 2), y0, 0, bevel=0.004, tone=tone * 0.95)


def heap(make, w, d, y, count, step, seed=0, layers=2):
    """Fill a box of w x d with `make(x, z, y, i)`, the middle higher than the sides."""
    rng = np.random.default_rng(seed)
    number = 0
    for layer in range(layers):
        shrink = 1 - 0.36 * layer
        n = max(1, round(count * shrink * shrink))
        cols = max(1, round(math.sqrt(n * w / d)))
        rows = max(1, round(n / cols))
        for i in range(cols * rows):
            c, r = i % cols, i // cols
            x = ((c + 0.5 + (r % 2) * 0.24 - 0.12) / cols - 0.5) * w * shrink
            z = ((r + 0.5) / rows - 0.5) * d * shrink
            jx, jz = (rng.random(2) - 0.5) * 0.02
            make(x + jx, z + jz, y + layer * step, number)
            number += 1
