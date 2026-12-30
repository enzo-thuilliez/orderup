"""Hats. The band has the apron's colour: from above it is what tells two cooks apart."""

from math import cos, pi, sin

import numpy as np

from body import CHECK
from head import HAT_Y, POWER, radii, round_head
from shapes import ball, grid, hoop, join, lathe, mix, slab, smooth, star, tube

#: Points around a hat. A puff has four per pleat.
N = 36
#: Hats lean back a little so that the face stays in the light.
TILT = -0.10


def tilt(shape):
    return shape.turn("x", TILT, (0, HAT_Y, 0))


def ring(y, r, rz=None, squash=None, n=N):
    """A ring that follows the head: `r` is the half width."""
    rz = r * 0.93 if rz is None else rz
    out = []
    for i in range(n):
        a = 2 * pi * i / n
        s, c = sin(a), cos(a)
        k = (abs(s) ** POWER + abs(c) ** POWER) ** (-1 / POWER)
        lobe = squash(a) if squash else 1.0
        out.append((r * s * k * lobe, y, rz * c * k * lobe))
    return out


def band(height, slot="apron", grow=0.0):
    """The stiff band around the head."""
    base = HAT_Y - 0.012
    r = radii(HAT_Y)[0] + 0.014
    rows = [
        ring(base + 0.004, r - 0.020),
        ring(base, r - 0.002),
        ring(base + 0.008, r + 0.008),
        ring(base + height * 0.5, r + 0.007 + grow * 0.5),
        ring(base + height - 0.008, r + 0.008 + grow),
        ring(base + height, r - 0.004 + grow),
        ring(base + height - 0.006, r - 0.030 + grow),
    ]
    return grid(rows, slot).outward((0, base + height / 2, 0)).bone("head")


def puff(base, tall, wide, lean=(0.0, 0.0), lobes=9, deep=0.13, waist=0.292, flop=0.0):
    """The cloth of a toque: gathered in the band, then blown up in big soft pleats."""

    def pleat(amount):
        # Round lobes with a tight crease between them.
        return lambda a: 1 - amount * (1 - abs(cos(a * lobes / 2)) ** 0.55)

    shape = []
    # Height, radius and depth of the pleats along the cloth, from the band to the top.
    for t, r, p in (
        (0.00, waist, 0.02), (0.10, mix(waist, wide, 0.30), 0.35), (0.24, mix(waist, wide, 0.74), 0.7),
        (0.42, wide * 0.985, 1.0), (0.60, wide, 1.0), (0.76, wide * 0.925, 1.0),
        (0.89, wide * 0.74, 1.05), (0.97, wide * 0.48, 1.1), (0.985, wide * 0.22, 1.0),
    ):
        row = ring(base + tall * t, r, r * 0.95, pleat(deep * p), lobes * 4)
        shift = t * t
        shape.append([
            (x + lean[0] * shift, y - flop * shift * max(0, x) / wide, z + lean[1] * shift)
            for x, y, z in row
        ])
    top = (lean[0], base + tall * 0.95, lean[1])
    cloth = grid(shape, "hat", True, None, top).outward((lean[0] / 2, base + tall / 2, 0))

    def skin(x, y, z):
        k = smooth(base, base + tall * 0.5, y)
        return {"head": 1 - k, "puff": k}

    return cloth.skin(skin)


def on_band(shape, y, off):
    """Put a flat badge on the front of the band."""
    r = (radii(HAT_Y)[0] + 0.014) * 0.93 + 0.008
    return shape.move(0, y, r + off).bone("head")


def bandana():
    """A square of cloth tied at the back, tight on the skull."""
    rows = []
    for i, y in enumerate((HAT_Y - 0.020, HAT_Y - 0.026, HAT_Y, 1.60, 1.65, 1.695, 1.725)):
        off = (0.004, 0.017, 0.024, 0.024, 0.024, 0.026, 0.030)[i]
        row = []
        for j in range(N):
            a = 2 * pi * j / N
            x, yy, z = round_head(a, y, off)
            row.append((x, yy + 0.014 * cos(a) * smooth(1.62, 1.54, y), z))
        rows.append(row)
    cloth = grid(rows, "apron", True, None, (0, 1.768, 0)).outward((0, 1.6, 0))
    # Dots, so that it is not a plain cap from above.
    dots = []
    for y, n, phase in ((1.590, 9, 0.0), (1.668, 7, 0.4)):
        for j in range(n):
            a = phase + 2 * pi * j / n
            p = np.array(round_head(a, y, 0.023))
            out = np.array(round_head(a, y, 0.1)) - p
            out[1] += 0.10 * smooth(1.55, 1.70, y) * 1.4
            out = out / np.linalg.norm(out)
            side = np.cross((0, 1, 0), out)
            side = side / np.linalg.norm(side)
            dot = lathe([(-0.004, 0.016), (0.004, 0.014)], "hat", 9)
            dots.append(dot.frame(p, side, out, np.cross(side, out)))
    knot = ball(0.036, 0.030, 0.028, "apron", 9, 6).move(0, 1.545, -0.340)
    ends = []
    for k in (-1, 1):
        path = [(k * 0.02, 1.54, -0.345), (k * 0.065, 1.50, -0.375), (k * 0.085, 1.42, -0.385)]
        ends.append(tube(path, [0.016, 0.028, 0.012], "apron", 7, 0.4))

    def loose(x, y, z):
        k = smooth(-0.33, -0.38, z)
        return {"head": 1 - 0.6 * k, "puff": 0.6 * k}

    return join(cloth, *dots, knot, join(*ends).skin(loose)).skin(loose)


def beanie():
    """A knitted hat with a thick turn-up and a pompom."""
    ribs = 14

    def rib(a, deep=0.030):
        return 1 - deep * (1 - abs(cos(a * ribs / 2)) ** 0.7)

    r = radii(HAT_Y)[0] + 0.012
    base = HAT_Y - 0.022
    up = [
        ring(base + 0.006, r - 0.02), ring(base, r + 0.008), ring(base + 0.016, r + 0.030),
        ring(base + 0.050, r + 0.036), ring(base + 0.082, r + 0.028), ring(base + 0.094, r + 0.006),
        ring(base + 0.084, r - 0.02),
    ]
    fold = grid(up, "hat").outward((0, base + 0.04, 0))
    dome = []
    for t in (0.0, 0.16, 0.34, 0.52, 0.68, 0.82, 0.92, 0.98):
        k = (1 - t**2.0) ** 0.5
        dome.append(ring(base + 0.075 + 0.250 * t, (r + 0.010) * k, None, lambda a: rib(a), ribs * 4))
    top = base + 0.325
    cap = grid(dome, "apron", True, None, (0, top, 0)).outward((0, base + 0.1, 0))
    pompom = ball(0.066, 0.062, 0.066, "hat", 14, 9).move(0, top + 0.034, 0)
    return join(join(fold, cap).bone("head"), pompom.bone("puff"))


def cap():
    """The commis' checked cap: a short band and a soft crown that puffs out over it."""
    base = HAT_Y - 0.012 + 0.052
    r = radii(HAT_Y)[0] + 0.014
    columns = 40

    def gather(amount):
        return lambda a: 1 - amount * (1 - abs(cos(a * 5)) ** 0.6)

    rows = [
        ring(base + y, r * k, None, gather(deep), columns)
        for y, k, deep in (
            (-0.004, 0.975, 0.01), (0.022, 1.085, 0.03), (0.056, 1.150, 0.035), (0.092, 1.130, 0.035),
            (0.124, 1.010, 0.035), (0.146, 0.780, 0.03), (0.156, 0.500, 0.02), (0.158, 0.230, 0.0),
        )
    ]
    # Lower at the back, like a cloth cap.
    rows = [[(x, y - 0.030 * max(0, -z) / r * (y > base + 0.05), z) for x, y, z in row] for row in rows]
    top = grid(rows, "hat", True, None, (0, base + 0.158, 0)).outward((0, base + 0.06, 0))
    for i in range(len(rows) - 1):
        for j in range(columns):
            top.slots[i * columns + j] = CHECK[(i // 2) % 2 + (j // 4) % 2]
    button = ball(0.030, 0.018, 0.030, "apron", 12, 6).move(0, base + 0.162, 0)
    return join(band(0.056), top.bone("head"), button.bone("head"))


def hats():
    out = {
        "toque": join(band(0.110), puff(HAT_Y + 0.080, 0.400, 0.410, (0, -0.015), 9, 0.17, 0.306)),
        "floppy": join(
            band(0.070),
            puff(HAT_Y + 0.045, 0.250, 0.430, (0.100, -0.045), 10, 0.15, 0.300, 0.100),
        ),
        "bandana": bandana(),
        "beanie": beanie(),
        "cap": cap(),
    }
    # The head chef: half as tall again, a white star on the band.
    badge = on_band(slab(star(0.044, 0.52), -0.006, 0.008, "hat", 0.003), HAT_Y + 0.062, 0.010)
    piping = [
        hoop(radii(HAT_Y)[0] + 0.022, (radii(HAT_Y)[0] + 0.014) * 0.93 + 0.008, 0.007, 0.007, "hat",
             N, 4, HAT_Y + y, POWER).bone("head")
        for y in (0.006, 0.126)
    ]
    chef = puff(HAT_Y + 0.118, 0.520, 0.430, (0, -0.02), 9, 0.16, 0.312)
    out["chef"] = join(band(0.140, "blue", 0.010), *piping, badge, chef)
    return {name: tilt(shape) for name, shape in out.items()}


