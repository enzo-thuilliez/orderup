"""What the stations are built from. Fronts face +z."""

import math

import numpy as np

from .shapes import SOFT, rounded_rect

HEIGHT = 0.95
TOP = 0.06
# Pots stand this high above the worktop.
GRATE = 0.07


def worktop(k, w, d, color="counterTop", x=0.0, z=0.0, r=0.045, h=TOP, tone=1.0):
    k.box(color, w, h, d, x, HEIGHT - h, z, bevel=0.018, r=r, under=0.01, seg=2, tone=tone)


def plinth(k, w, d, x=0.0, z=0.0):
    k.box("navy", w - 0.12, 0.1, d - 0.12, x, 0, z, bevel=0, r=0.02)


def body(k, w, d, color="counter", x=0.0, z=0.0):
    plinth(k, w, d, x, z)
    k.box(color, w, HEIGHT - TOP - 0.09, d, x, 0.09, z, bevel=0, r=0.02, under=0.012)


def hollow(k, w, h, d, x, y, z, inside=(0.7, 0.5, 0.6), at=(0.0, 0.0), color="counter", lining="darkSteel", r=0.02):
    """A box open at the front. `inside`: width, height, depth of the hole; `at`: its middle, from the box's."""
    iw, ih, idepth = inside
    cx, cy = at
    front = z + d / 2
    with k.at(x, y + h / 2, front, rx=90):
        # In this frame y comes out of the front and z goes down.
        outer = rounded_rect(w, h, r, 2)
        hole = [(px + cx, pz - cy) for px, pz in rounded_rect(iw, ih, 0.03, 2)]
        n = len(outer)
        soft = 0.008
        lip = [(px * 1.0 + (soft if px > cx else -soft), pz + (soft if pz > -cy else -soft)) for px, pz in hole]
        rings = [
            [(px, -d, pz) for px, pz in outer],
            [(px, 0, pz) for px, pz in outer],
            [(px, 0, pz) for px, pz in lip],
            [(px, -soft, pz) for px, pz in hole],
        ]
        assert len(hole) == n
        k.loft(color, rings, [1.0, 1.0, SOFT], caps=(True, False))
        k.loft(lining, [rings[3], [(px, -idepth, pz) for px, pz in hole]], caps=(False, True))


def handle(k, w, x, y, z, color="brass", r=0.011, out=0.045):
    """A bar standing off a front."""
    c = 0.018
    path = [(-w / 2, 0), (-w / 2, out - c), (-w / 2 + c * 0.3, out - c * 0.3), (-w / 2 + c, out), (w / 2 - c, out), (w / 2 - c * 0.3, out - c * 0.3), (w / 2, out - c), (w / 2, 0)]
    k.pipe(color, [(x + px, y, z + pz) for px, pz in path], r, n=10, caps=False)
    for s in (-1, 1):
        with k.at(x + s * w / 2, y, z, rx=90):
            k.cylinder(color, r * 1.7, 0.008, bevel=0)


def upright(k, h, x, y, z, color="brass", r=0.011, out=0.045):
    """The same bar, standing. y is its middle."""
    with k.at(x, y, z, rz=90):
        handle(k, h, 0, 0, 0, color, r, out)


def panel(k, color, w, h, x, y, z, out=0.02, bevel=0.007, r=0.014, tone=1.0):
    """A slab standing proud of a front. (x, y) is the middle of its bottom edge."""
    with k.at(x, y + h / 2, z, rx=90):
        k.box(color, w, out, h, bevel=bevel, r=r, tone=tone, under=0)


def shaker(k, w, h, x, y, z, color="counter", rail=0.055):
    """A framed cabinet door: a flat panel inside four raised rails."""
    panel(k, color, w, h, x, y, z, out=0.012, bevel=0.003, tone=0.86)
    for s in (-1, 1):
        panel(k, color, rail, h, x + s * (w - rail) / 2, y, z, out=0.024, bevel=0.005, r=0.006)
    for y0 in (y, y + h - rail):
        panel(k, color, w - 2 * rail + 0.004, rail, x, y0, z, out=0.024, bevel=0.005, r=0.006)


def cabinet(k, w, d, x=0.0, z=0.0, doors=2, drawers=True, color="counter", grips="brass"):
    """A cabinet without its worktop: drawers over framed doors."""
    body(k, w, d, color, x, z)
    front = z + d / 2
    low, high = 0.13, HEIGHT - TOP - 0.025
    each = (w - 0.03) / doors
    split = high - 0.17 if drawers else high
    for i in range(doors):
        cx = x - w / 2 + 0.015 + each * (i + 0.5)
        shaker(k, each - 0.018, split - low - 0.016, cx, low, front, color)
        side = 1 if i < doors / 2 else -1
        if doors == 1:
            side = 1
        upright(k, 0.13, cx + side * (each / 2 - 0.038), split - 0.14, front + 0.022, grips, r=0.008, out=0.034)
        if drawers:
            panel(k, color, each - 0.018, 0.155, cx, split, front, out=0.024, bevel=0.006)
            handle(k, min(0.24, each * 0.4), cx, split + 0.08, front + 0.022, grips, r=0.008, out=0.034)


def knob(k, x, y, z, r=0.026, color="cream", turn=0.0):
    with k.at(x, y, z, rx=90):
        k.cylinder("steel", r * 1.35, 0.008, n=20, bevel=0.003)
        k.cylinder(color, r, 0.03, 0, 0.007, 0, n=20, bevel=0.006)
        with k.at(ry=turn):
            k.box("steel", 0.007, 0.0035, r * 0.95, 0, 0.0365, -r * 0.4, bevel=0.001)


def burner(k, x, z, y=HEIGHT, r=0.12):
    """A gas ring under a cast-iron grate."""
    k.lathe("steel", [(r * 0.95, 0), (r * 0.9, 0.006), (r * 0.6, 0.004)], n=24, x=x, y=y, z=z, caps=(False, False), crease=60)
    k.cylinder("darkSteel", r * 0.52, 0.022, x, y, z, n=20, bevel=0.005)
    k.cylinder("brass", r * 0.36, 0.012, x, y + 0.021, z, n=18, bevel=0.004)
    s = r * 1.1
    top = y + GRATE - 0.009
    frame = [(px + x, top, pz + z) for px, pz in rounded_rect(2 * s, 2 * s, 0.03, 2)]
    k.pipe("darkSteel", frame[::-1], 0.009, n=6, closed=True)
    for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        a, b = s, r * 0.34
        k.pipe("darkSteel", [(x + dx * a, top, z + dz * a), (x + dx * b, top, z + dz * b)], 0.009, n=6)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.pipe("darkSteel", [(x + sx * (s - 0.008), y, z + sz * (s - 0.008)), (x + sx * (s - 0.008), top, z + sz * (s - 0.008))], 0.009, n=6, caps=False)  # fmt: skip


def shelf(k, w, x, y, z, d=0.26, brackets=2, color="wood"):
    """A thick board on brass brackets, against a wall at the back (z is the wall)."""
    k.box(color, w, 0.045, d, x, y, z + d / 2 + 0.004, bevel=0.01, r=0.012, under=0.006)
    for i in range(brackets):
        bx = x + (i / max(1, brackets - 1) - 0.5) * (w - 0.3)
        path = [(bx, y - 0.17, z + 0.012), (bx, y - 0.02, z + 0.012), (bx, y - 0.01, z + 0.03), (bx, y - 0.01, z + d - 0.03)]
        k.pipe("brass", path, 0.009, n=8)
        k.pipe("brass", [(bx, y - 0.14, z + 0.012), (bx, y - 0.012, z + d * 0.72)], 0.007, n=8)


def arch_outline(w, h, n=14, rise=0.72):
    """Half-width w, straight up to h, then round. From bottom right, over the top, to bottom left."""
    top = [(w * math.cos(a), h + w * rise * math.sin(a)) for a in (math.pi * i / n for i in range(n + 1))]
    return [(w, 0.0), *top, (-w, 0.0)]


def arch(k, color, w, h, thick, y, z, depth, n=14, rise=0.72, tone=1.0):
    """A round-topped frame, open below, from z to z + depth."""
    inner, outer = arch_outline(w, h, n, rise), arch_outline(w + thick, h, n, (w * rise + thick) / (w + thick))
    soft = min(0.01, thick / 4)
    rings = []
    for (ix, iy), (ox, oy) in zip(inner, outer, strict=True):
        ux, uy = ox - ix, oy - iy
        q = math.hypot(ux, uy) or 1
        ux, uy = ux / q * soft, uy / q * soft
        front = z + depth
        rings.append([(ix, y + iy, z), (ix, y + iy, front - soft), (ix + ux, y + iy + uy, front), (ox - ux, y + oy - uy, front), (ox, y + oy, front - soft), (ox, y + oy, z)])  # fmt: skip
    points = [p for ring in rings for p in ring]
    faces, weights = [], []
    for i in range(len(rings) - 1):
        for j, weight in enumerate((1.0, SOFT, 1.0, SOFT, 1.0)):
            a, b = i * 6 + j, (i + 1) * 6 + j
            faces.append((a, a + 1, b + 1, b))
            weights.append(weight)
    k.add(color, points, faces, weights, crease=60, tone=tone)


def arched_front(k, color, width, height, w, h, x, y, z, bottom=0.0, n=14, rise=0.72):
    """A flat front of width x height at (x, y, z), with an arched hole starting `bottom` above y."""
    outline = arch_outline(w, h, n, rise)
    points, faces = [], []

    def quad(a, b, c, d):
        i = len(points)
        points.extend((x + px, y + py, z) for px, py in (a, b, c, d))
        faces.append((i, i + 1, i + 2, i + 3))

    half = width / 2
    if bottom:
        quad((-half, 0), (half, 0), (half, bottom), (-half, bottom))
    quad((-half, bottom), (-w, bottom), (-w, height), (-half, height))
    quad((w, bottom), (half, bottom), (half, height), (w, height))
    for (ax, ay), (bx, by) in zip(outline[1:-1], outline[2:-1], strict=False):
        quad((bx, bottom + by), (ax, bottom + ay), (ax, height), (bx, height))
    k.add(color, points, faces)


def fire(k, outline, x, y, z):
    """Glow in a hole: bright in the low middle, deep red at the edges. `outline` as in arch_outline."""
    cx, cy = 0.0, max(q for _, q in outline) * 0.3
    steps = ((1.0, (0.16, 0.05, 0.04)), (0.82, (0.42, 0.14, 0.08)), (0.6, (0.9, 0.42, 0.2)), (0.32, (1, 0.85, 0.6)), (0.02, (1, 1, 1)))
    points, tones, n = [], [], len(outline)
    for size, tone in steps:
        points += [(x + cx + (px - cx) * size, y + cy + (py - cy) * size, z) for px, py in outline]
        tones += [tone] * n
    faces = []
    for ring in range(len(steps) - 1):
        for i in range(n):
            j = (i + 1) % n
            a, b = ring * n, (ring + 1) * n
            faces.append((a + i, a + j, b + j, b + i))
    k.add("flame", points, faces, tone=np.array(tones))


def hearth(k, w, h, x, y, z, depth, lining="woodDark", rise=0.72):
    """The inside of an arched hole at a front z: dark brick walls, embers on the floor, fire behind."""
    outline = arch_outline(w, h, 14, rise)
    n = len(outline)
    with k.at(x, y, z):
        for color, a, b, tone in ((lining, 0.0, 0.45, 0.75), (lining, 0.45, 1.0, 0.5)):
            near = [(px, py, -depth * a) for px, py in outline]
            far = [(px, py, -depth * b) for px, py in outline]
            k.add(color, near + far, [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)], crease=60, tone=tone)
        k.add("darkSteel", [(-w, 0.001, 0), (w, 0.001, 0), (w, 0.001, -depth), (-w, 0.001, -depth)], [(0, 1, 2, 3)], tone=0.8)
        fire(k, outline, 0, 0, -depth)
        rng = np.random.default_rng(3)
        for i in range(26):
            px, pz = (rng.random() * 1.8 - 0.9) * w, -depth * (0.35 + 0.6 * rng.random())
            hot = i % 3 != 0
            k.ball("flame" if hot else "coffee", 0.026, px, 0.014, pz, n=7, m=4, sy=0.7, lump=0.4, seed=i, tone=(1, 0.6, 0.4) if i % 2 else 1.0)


def log(k, r, length):
    """A log lying along z, its end at z = 0: bark, then rings."""
    with k.at(rx=90):
        k.lathe("woodDark", [(r * 0.96, -length), (r, -0.004), (r * 0.93, 0.002)], n=12, crease=50, tone=0.85)
        k.lathe("wood", [(r * 0.93, 0.002), (r * 0.6, 0.003)], n=12, crease=50, caps=(False, False))
        k.lathe("woodDark", [(r * 0.6, 0.003), (r * 0.5, 0.0031)], n=12, crease=50, caps=(False, False))
        k.lathe("wood", [(r * 0.5, 0.0031), (0.001, 0.004)], n=12, crease=50, caps=(False, False))


def log_pile(k, w, h, r, x, y, z, length=0.3):
    """Logs stacked in a hole of width w and height h, seen from their ends."""
    row, up = 0, r
    while up + r <= h + 1e-6:
        count = int((w - (r if row % 2 else 0)) / (2.05 * r))
        for i in range(count):
            with k.at(x + (i - (count - 1) / 2) * 2.05 * r, y + up, z - 0.02 * ((i * 3 + row) % 3)):
                log(k, r * (0.95 + 0.04 * ((i + row) % 2)), length)
        up += r * 1.78
        row += 1


def towel(k, x, y, z, w=0.26, long=0.3):
    """A striped cloth folded over a bar."""
    side = [(0.022, -long), (0.019, -long / 2), (0.017, -0.01), (0.0, 0.015), (-0.017, -0.01), (-0.016, -long * 0.4), (-0.02, -long * 0.75)]
    cuts = [-0.5, -0.33, -0.23, 0.23, 0.33, 0.5]
    for i in range(5):
        points = [(x + px * w, y + py, z + pz) for px in cuts[i : i + 2] for pz, py in side]
        n = len(side)
        front = [(a, a + n, a + n + 1, a + 1) for a in range(n - 1)]
        k.add("blue" if i % 2 else "cream", points, front + [f[::-1] for f in front], crease=80)


def side_rail(k, x, w, y=0.8):
    """A brass bar on the right side of an island; returns what puts things on it."""
    with k.at(x, 0, 0, ry=90):
        handle(k, w, 0, y, 0, r=0.011, out=0.06)
