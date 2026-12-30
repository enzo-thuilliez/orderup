"""Mesh building blocks for the cook. Y is up and the cook faces +Z, like in the scene."""

from math import cos, pi, sin

import numpy as np


class Shape:
    """Points, faces, one palette slot per face, bone weights and a tint per point."""

    def __init__(self, verts, faces, slot, bone="root"):
        self.verts = np.array(verts, dtype=float).reshape(-1, 3)
        self.faces = [tuple(f) for f in faces]
        self.slots = [slot] * len(self.faces)
        self.weights = [{bone: 1.0} for _ in self.verts]
        self.tint = np.ones((len(self.verts), 3))

    def __add__(self, other):
        out = Shape(np.concatenate([self.verts, other.verts]), [], "")
        n = len(self.verts)
        out.faces = self.faces + [tuple(i + n for i in f) for f in other.faces]
        out.slots = self.slots + other.slots
        out.weights = self.weights + other.weights
        out.tint = np.concatenate([self.tint, other.tint])
        return out

    def move(self, x=0, y=0, z=0):
        self.verts = self.verts + np.array([x, y, z])
        return self

    def scale(self, x, y=None, z=None):
        self.verts = self.verts * np.array([x, x if y is None else y, x if z is None else z])
        return self

    def turn(self, axis, angle, about=(0, 0, 0)):
        c, s = cos(angle), sin(angle)
        a, b = {"x": (1, 2), "y": (2, 0), "z": (0, 1)}[axis]
        p = self.verts - about
        q = p.copy()
        q[:, a] = p[:, a] * c - p[:, b] * s
        q[:, b] = p[:, a] * s + p[:, b] * c
        self.verts = q + about
        return self

    def frame(self, origin, x, y, z):
        """From local axes to the given ones."""
        self.verts = np.array(origin) + self.verts @ np.array([x, y, z])
        return self

    def map(self, fn):
        self.verts = np.array([fn(*v) for v in self.verts])
        return self

    def skin(self, fn):
        """`fn(x, y, z)` gives the weight of each bone. They are made to add up to one."""
        self.weights = []
        for v in self.verts:
            w = {b: k for b, k in fn(*v).items() if k > 0.004}
            total = sum(w.values())
            self.weights.append({b: k / total for b, k in w.items()})
        return self

    def bone(self, name):
        self.weights = [{name: 1.0} for _ in self.verts]
        return self

    def outward(self, centre=None):
        """Make every face look away from the middle of the shape, as a whole."""
        c = self.verts.mean(axis=0) if centre is None else np.array(centre)
        total = 0.0
        for f in self.faces:
            p = self.verts[list(f)]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            if len(f) == 4:
                n = n + np.cross(p[2] - p[0], p[3] - p[0])
            total += float(n @ (p.mean(axis=0) - c))
        if total < 0:
            self.faces = [f[::-1] for f in self.faces]
        return self

    def mirrored(self):
        """The same on the other side. Bones ending in R become L and the other way round."""
        out = Shape(self.verts * np.array([-1, 1, 1]), [f[::-1] for f in self.faces], "")
        out.slots = list(self.slots)
        swap = {"R": "L", "L": "R"}
        out.weights = [
            {b[:-1] + swap[b[-1]] if b[-1] in swap else b: k for b, k in w.items()}
            for w in self.weights
        ]
        out.tint = self.tint.copy()
        return out

    @property
    def triangles(self):
        return sum(len(f) - 2 for f in self.faces)


def join(*shapes):
    out = shapes[0]
    for s in shapes[1:]:
        out = out + s
    return out


def grid(rows, slot, wrap=True, start=None, end=None):
    """Quads between rows of points. `start` and `end` close the shape on one point."""
    n = len(rows[0])
    verts = [p for row in rows for p in row]
    faces = []
    span = n if wrap else n - 1
    for r in range(len(rows) - 1):
        for i in range(span):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    if start is not None:
        verts.append(start)
        k = len(verts) - 1
        faces += [(k, (i + 1) % n, i) for i in range(span)]
    if end is not None:
        verts.append(end)
        k, last = len(verts) - 1, (len(rows) - 1) * n
        faces += [(k, last + i, last + (i + 1) % n) for i in range(span)]
    return Shape(verts, faces, slot)


def circle(n, rx, rz, y=0.0, power=2.0, x0=0.0, z0=0.0, start=0.0):
    """A ring at height `y`. A `power` above 2 makes it squarer."""
    out = []
    for i in range(n):
        a = start + 2 * pi * i / n
        c, s = sin(a), cos(a)
        k = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        out.append((x0 + rx * c * k, y, z0 + rz * s * k))
    return out


def lathe(profile, slot, n=16, power=2.0, close=(True, True)):
    """Rings stacked from (y, radius) or (y, rx, rz[, z shift]) tuples."""
    rows, ends = [], []
    for p in profile:
        y, rx = p[0], p[1]
        rz = p[2] if len(p) > 2 else rx
        z0 = p[3] if len(p) > 3 else 0.0
        rows.append(circle(n, rx, rz, y, power, 0.0, z0))
        ends.append((0.0, y, z0))
    shape = grid(rows, slot, True, ends[0] if close[0] else None, ends[-1] if close[1] else None)
    return shape.outward()


def ball(rx, ry, rz, slot, n=12, rings=7, power=2.0):
    """An ellipsoid with its poles up and down."""
    rows = []
    for i in range(1, rings):
        a = pi * i / rings
        k = sin(a)
        rows.append(circle(n, rx * k, rz * k, -ry * cos(a), power))
    return grid(rows, slot, True, (0, -ry, 0), (0, ry, 0)).outward()


def tube(path, radii, slot, n=8, flat=1.0, up=(0, 0, 1)):
    """A tube along a path, round at both ends. `flat` squashes it along `up`."""
    path = [np.array(p, dtype=float) for p in path]
    if not hasattr(radii, "__len__"):
        radii = [radii] * len(path)
    up = np.array(up, dtype=float)
    along = path[1] - path[0]
    if abs(along @ up) > 0.95 * np.linalg.norm(along):
        up = np.array([1.0, 0.0, 0.0])
    rows = []

    def ring(centre, side, top, r):
        return [
            centre + side * sin(2 * pi * k / n) * r + top * cos(2 * pi * k / n) * r * flat
            for k in range(n)
        ]

    last = len(path) - 1
    for i, p in enumerate(path):
        d = path[min(i + 1, last)] - path[max(i - 1, 0)]
        d = d / np.linalg.norm(d)
        side = np.cross(d, up)
        side = side / np.linalg.norm(side)
        top = np.cross(side, d)
        r = radii[i]
        if i == 0:
            start = p - d * r
            rows.append(ring(p - d * r * 0.7, side, top, r * 0.7))
        rows.append(ring(p, side, top, r))
        if i == last:
            end = p + d * r
            rows.append(ring(p + d * r * 0.7, side, top, r * 0.7))
    shape = grid(rows, slot, True, start, end)
    # A bent tube has no inside its middle could stand for: check one ring against its centre.
    f = shape.verts[list(shape.faces[n])]
    normal = np.cross(f[1] - f[0], f[2] - f[0])
    if normal @ (f.mean(axis=0) - (path[0] + path[min(1, last)]) / 2) < 0:
        shape.faces = [f[::-1] for f in shape.faces]
    return shape


def hoop(rx, rz, thick, tall, slot, n=24, m=6, y=0.0, power=2.0):
    """A ring lying flat, with an oval section."""
    rows = []
    for j in range(m):
        a = 2 * pi * j / m
        r = cos(a) * thick
        rows.append(circle(n, rx + r, rz + r, y + sin(a) * tall, power))
    shape = grid(rows, slot)
    last = (m - 1) * n
    for i in range(n):
        j = (i + 1) % n
        shape.faces.append((last + i, last + j, j, i))
        shape.slots.append(slot)
    # The first face is on the outside of the ring.
    f = shape.verts[list(shape.faces[0])]
    normal = np.cross(f[1] - f[0], f[2] - f[0])
    if normal @ (f.mean(axis=0) - np.array([0, y, 0])) < 0:
        shape.faces = [f[::-1] for f in shape.faces]
    return shape


def slab(outline, z0, z1, slot, bevel=0.0):
    """A flat outline (x, y) given a thickness, with a small bevel on both sides."""
    pts = np.array(outline, dtype=float)
    centre = pts.mean(axis=0)

    def row(z, inset):
        d = pts - centre
        size = np.linalg.norm(d, axis=1, keepdims=True)
        p = pts - d / np.maximum(size, 1e-6) * inset
        return [(x, y, z) for x, y in p]

    rows = [row(z0, 0), row(z1, 0)]
    if bevel:
        rows = [row(z0, bevel), row(z0 + bevel, 0), row(z1 - bevel, 0), row(z1, bevel)]
    return grid(rows, slot, True, (*centre, z0), (*centre, z1)).outward()


def star(size, inner=0.5, points=5):
    out = []
    for i in range(points * 2):
        a = pi / 2 + pi * i / points
        r = size if i % 2 == 0 else size * inner
        out.append((r * cos(a), r * sin(a)))
    return out


def rounded_box(w, h, r, steps=3):
    """Outline of a rectangle with round corners."""
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for i in range(steps + 1):
            a = pi / 2 * (a0 + i / steps)
            out.append((cx * (w / 2 - r) + r * cos(a), cy * (h / 2 - r) + r * sin(a)))
    return out


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t
