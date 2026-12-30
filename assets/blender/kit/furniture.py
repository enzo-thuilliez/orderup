"""What the stations are built from. Fronts face +z."""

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
    path = [(-w / 2, 0), (-w / 2, out - c), (-w / 2 + c, out), (w / 2 - c, out), (w / 2, out - c), (w / 2, 0)]
    k.pipe(color, [(x + px, y, z + pz) for px, pz in path], r, n=10, caps=False)
    for s in (-1, 1):
        with k.at(x + s * w / 2, y, z, rx=90):
            k.cylinder(color, r * 1.7, 0.008, n=12, bevel=0.003)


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
