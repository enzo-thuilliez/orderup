"""Soft low-poly shapes, in the app's axes: metres, x right, y up, z towards the viewer.

Each part is named after a palette colour (packages/web/src/scene/atlas.json). A bevel costs one
strip of faces: its normals lean on the big faces next to it, so it catches light like a round edge.
"""

import math
from contextlib import contextmanager
from dataclasses import dataclass

import numpy as np

# Weight of a bevel face when normals are averaged: next to nothing, so flat faces stay flat.
SOFT = 1e-3


@dataclass
class Part:
    color: str
    points: np.ndarray  # n x 3
    faces: list  # tuples of point indices, counter-clockwise seen from outside
    weights: list  # one per face
    crease: float  # degrees: sharper edges stay sharp
    tone: object  # multiplies the baked shade: a number, or RGB per point
    group: str = ""  # what it belongs to, for look.py
    shade: float = 1.0  # how much of the baked shade it takes


def translation(x, y, z):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def rotation(axis, degrees):
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    i, j = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def rounded_rect(w, d, r, seg=2):
    """Outline (x, z) of a rectangle with round corners."""
    r = min(r, w / 2 - 1e-4, d / 2 - 1e-4)
    if r <= 0:
        return [(w / 2, d / 2), (-w / 2, d / 2), (-w / 2, -d / 2), (w / 2, -d / 2)]
    out = []
    for cx, cz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(seg + 1):
            a = math.radians(start + 90 * i / seg)
            out.append((cx * (w / 2 - r) + r * math.cos(a), cz * (d / 2 - r) + r * math.sin(a)))
    return out


def ellipse(rx, rz=None, n=16):
    rz = rx if rz is None else rz
    return [
        (rx * math.cos(2 * math.pi * i / n), rz * math.sin(2 * math.pi * i / n))
        for i in range(n)
    ]


def inset(outline, d):
    """Move the outline inwards by d."""
    n = len(outline)
    out = []
    for i in range(n):
        (ax, az), (bx, bz), (cx, cz) = outline[i - 1], outline[i], outline[(i + 1) % n]
        e1 = np.array([bz - az, ax - bx])
        e2 = np.array([cz - bz, bx - cx])
        e1 /= np.linalg.norm(e1) or 1
        e2 /= np.linalg.norm(e2) or 1
        m = (e1 + e2) / max(0.3, 1 + float(e1 @ e2))
        out.append((bx - m[0] * d, bz - m[1] * d))
    return out


# Largest radius (m) a turned shape may have for each count of sides: small things need few.
SIDES = ((0.0095, 5), (0.018, 6), (0.03, 8), (0.055, 10), (0.09, 12), (0.12, 14), (0.18, 18), (0.25, 22))


class Kit:
    """Collects the parts of one model. Shapes stand on y = 0 of the current frame."""

    def __init__(self):
        self.parts = []
        self.frame = np.eye(4)
        self.name = ""
        self.shade = 1.0
        self.smooth = False

    @contextmanager
    def fine(self):
        """As many sides as asked, for what is looked at up close."""
        before, self.smooth = self.smooth, True
        try:
            yield self
        finally:
            self.smooth = before

    @contextmanager
    def light(self, shade):
        """Large faces with few points: a dark corner would stain all of them."""
        before, self.shade = self.shade, shade
        try:
            yield self
        finally:
            self.shade = before

    @contextmanager
    def group(self, name):
        before, self.name = self.name, name
        try:
            yield self
        finally:
            self.name = before

    @contextmanager
    def at(self, x=0.0, y=0.0, z=0.0, ry=0.0, rx=0.0, rz=0.0, s=1.0):
        """Everything added inside is placed there: scaled, turned (z, x, then y), moved."""
        before = self.frame
        scale = np.diag([*(np.ones(3) * s), 1.0])
        turn = rotation("y", ry) @ rotation("x", rx) @ rotation("z", rz)
        self.frame = before @ translation(x, y, z) @ turn @ scale
        try:
            yield self
        finally:
            self.frame = before

    def sides(self, r, asked):
        if self.smooth:
            return asked
        r *= float(np.linalg.norm(self.frame[:3, 0]))
        return min(asked, next((n for limit, n in SIDES if r <= limit), asked))

    def add(self, color, points, faces, weights=None, crease=50, tone=1.0):
        p = np.asarray(points, float)
        p = p @ self.frame[:3, :3].T + self.frame[:3, 3]
        weights = weights or [1.0] * len(faces)
        self.parts.append(Part(color, p, faces, weights, crease, tone, self.name, self.shade))

    def loft(self, color, rings, weights=None, caps=(True, True), crease=50, tone=1.0):
        """Rings of points with the same count, from the bottom up, joined by quads.

        `weights` has one entry per band between two rings.
        """
        n = len(rings[0])
        points = [p for ring in rings for p in ring]
        faces, w = [], []
        for k in range(len(rings) - 1):
            for i in range(n):
                j = (i + 1) % n
                a, b = k * n, (k + 1) * n
                faces.append((a + j, a + i, b + i, b + j))
                w.append(weights[k] if weights else 1.0)
        if caps[0]:
            faces.append(tuple(range(n)))
            w.append(1.0)
        if caps[1]:
            faces.append(tuple(range(len(points) - 1, len(points) - n - 1, -1)))
            w.append(1.0)
        self.add(color, points, faces, w, crease, tone)

    def prism(self, color, outline, h, bevel=0.015, under=0.0, y=0.0, x=0.0, z=0.0, tone=1.0, seg=1):
        """An outline pulled up by h, with a bevel on top and, if asked, underneath."""
        rings, w = [], []

        def ring(d, height):
            o = inset(outline, d) if d else outline
            rings.append([(px + x, y + height, pz + z) for px, pz in o])

        if under:
            ring(under, 0)
            w.append(SOFT)
        ring(0, under)
        w.append(1.0)
        ring(0, h - bevel)
        for i in range(1, seg + 1 if bevel else 1):
            a = math.pi / 2 * i / seg
            ring(bevel * (1 - math.cos(a)), h - bevel + bevel * math.sin(a))
            w.append(SOFT)
        # Without a lower bevel it sits against something that hides its underside.
        self.loft(color, rings, w, tone=tone, caps=(under > 0, True))

    def box(self, color, w, h, d, x=0.0, y=0.0, z=0.0, bevel=0.015, r=None, under=None, tone=1.0, seg=1):
        """A box standing at (x, y, z). `r` rounds its upright edges, `bevel` its top."""
        r = bevel if r is None else r
        if under is None:
            under = bevel if min(w, h, d) > 0.045 else 0
        outline = rounded_rect(w, d, r, 1 if r < 0.016 else 2 if r <= 0.035 else 3 if r <= 0.07 else 4)
        self.prism(color, outline, h, bevel, under, y, x, z, tone, seg)

    def lathe(self, color, profile, n=16, x=0.0, y=0.0, z=0.0, crease=40, tone=1.0, caps=None):
        """Turn a profile of (radius, height), from the bottom up, around the y axis.

        Only a foot is closed: end on a tiny radius to close the top.
        """
        rings = []
        n = self.sides(max(r for r, _ in profile), n)
        for r, h in profile:
            rings.append([(x + px, y + h, z + pz) for px, pz in ellipse(max(r, 1e-4), n=n)])
        if caps is None:
            caps = (profile[0][0] > 2e-3 and profile[0][1] <= profile[1][1], False)
        self.loft(color, rings, crease=crease, tone=tone, caps=caps)

    def cylinder(self, color, r, h, x=0.0, y=0.0, z=0.0, n=16, bevel=0.01, top=None, tone=1.0):
        top = r if top is None else top
        b = min(bevel, h / 2.01)
        n = self.sides(max(r, top), n)
        rings, w = [], []
        shape = ((r - b, 0, SOFT), (r, b, 1.0), (top, h - b, SOFT), (top - b, h, 1.0))
        # Small ones sit on something: nobody sees their foot.
        small = ((r, 0, 1.0), *shape[2:]) if b else ((r, 0, 1.0), (top, h, 1.0))
        for rr, hh, ww in shape if r > 0.06 else small:
            rings.append([(x + px, y + hh, z + pz) for px, pz in ellipse(max(rr, 1e-4), n=n)])
            w.append(ww)
        self.loft(color, rings, w[:-1], tone=tone, caps=(r > 0.06, True))

    def ball(self, color, r, x=0.0, y=0.0, z=0.0, n=10, m=6, sy=1.0, sx=1.0, sz=1.0, lump=0.0, seed=0, tone=1.0):
        """A ball around (x, y, z). `lump` makes it uneven, always the same way for a seed."""
        rings = []
        n = self.sides(r * max(sx, sz), n)
        m = min(m, max(3, n // 2))
        rng = np.random.default_rng(seed)
        for k in range(m + 1):
            a = -math.pi / 2 + math.pi * k / m
            rr, hh = max(math.cos(a), 1e-4), math.sin(a)
            wobble = 1 + lump * (rng.random(n) - 0.5) * (0 if k in (0, m) else 1)
            rings.append(
                [
                    (x + r * sx * px * q, y + r * sy * hh * (1 + (q - 1) / 2), z + r * sz * pz * q)
                    for (px, pz), q in zip(ellipse(rr, n=n), wobble, strict=True)
                ]
            )
        self.loft(color, rings, crease=80, caps=(False, False), tone=tone)

    def pipe(self, color, path, r, n=8, closed=False, tone=1.0, caps=True):
        """A tube along points. `r` is one radius, or one per point."""
        p = [np.array(q, float) for q in path]
        count = len(p)
        n = self.sides(max(r) if isinstance(r, (list, tuple)) else r, n)
        radii = r if isinstance(r, (list, tuple)) else [r] * count
        rings, up = [], None
        for i in range(count):
            before = p[i - 1] if closed or i else p[i]
            after = p[(i + 1) % count] if closed or i < count - 1 else p[i]
            t = after - before
            t /= np.linalg.norm(t) or 1
            if up is None:
                up = np.array([0, 1.0, 0]) if abs(t[1]) < 0.9 else np.array([1.0, 0, 0])
            side = np.cross(up, t)
            side /= np.linalg.norm(side)
            up = np.cross(t, side)
            # Mitre: keep the tube as wide in the corners.
            wide = 1.0
            if 0 < i < count - 1 or closed:
                a = p[i] - before
                a /= np.linalg.norm(a) or 1
                wide = 1 / max(0.5, abs(float(a @ t)))
            rings.append(
                [
                    tuple(p[i] + radii[i] * wide * (math.cos(q) * side + math.sin(q) * up))
                    for q in (-2 * math.pi * k / n for k in range(n))
                ]
            )
        if closed:
            rings.append(rings[0])
        self.loft(color, rings, crease=60 if n > 4 else 40, tone=tone, caps=(caps and not closed,) * 2)

    def arc(self, center, r, start, end, n, plane="xy"):
        """Points on an arc, in degrees, for `pipe`."""
        cx, cy, cz = center
        out = []
        for i in range(n + 1):
            a = math.radians(start + (end - start) * i / n)
            u, v = r * math.cos(a), r * math.sin(a)
            out.append(
                {"xy": (cx + u, cy + v, cz), "xz": (cx + u, cy, cz + v), "zy": (cx, cy + v, cz + u)}[plane]
            )
        return out

    def leaf(self, color, length, width, x=0.0, y=0.0, z=0.0, ry=0.0, lift=35, curl=30, tone=1.0):
        """A folded leaf growing from (x, y, z), seen from both sides."""
        with self.at(x, y, z, ry=ry, rx=-lift):
            c = math.radians(curl)
            mid = (0, 0, length * 0.5)
            tip = (0, -length * 0.45 * math.sin(c), length * (0.5 + 0.5 * math.cos(c)))
            fold = width * 0.25
            left, right = (-width / 2, fold, length * 0.45), (width / 2, fold, length * 0.45)
            points = [(0, 0, 0), left, right, mid, tip]
            top = [(0, 1, 3), (0, 3, 2), (1, 4, 3), (3, 4, 2)]
            self.add(color, points, top + [tuple(reversed(f)) for f in top], crease=70, tone=tone)
