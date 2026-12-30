"""Ambient occlusion per point, traced here rather than rendered: same input, same output."""

from math import pi, sqrt

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

RAYS = 72
REACH = 0.34
#: What a fully hidden corner keeps of its colour: a little blue, never black.
DARK = np.array([0.36, 0.38, 0.50])


def normals(shape):
    out = np.zeros_like(shape.verts)
    for f in shape.faces:
        p = shape.verts[list(f)]
        for i in range(1, len(f) - 1):
            n = np.cross(p[i] - p[0], p[i + 1] - p[0])
            for k in (0, i, i + 1):
                out[f[k]] += n
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def _directions():
    """Evenly spread over a half sphere, more of them near the pole."""
    golden = pi * (3 - sqrt(5))
    out = []
    for i in range(RAYS):
        r2 = (i + 0.5) / RAYS
        r = sqrt(r2)
        out.append((r * np.cos(i * golden), r * np.sin(i * golden), sqrt(1 - r2)))
    return np.array(out)


def tree(shapes):
    verts, faces = [], []
    for s in shapes:
        n = len(verts)
        verts += [Vector(v) for v in s.verts]
        faces += [[i + n for i in f] for f in s.faces]
    return BVHTree.FromPolygons(verts, faces)


def shade(shape, blockers, reach=REACH, strength=1.0):
    """Darken the tint of each point by how much the blockers hide it."""
    bvh = tree(blockers)
    rays = _directions()
    for i, n in enumerate(normals(shape)):
        if not n.any():
            continue
        t = np.cross(n, (0.0, 1.0, 0.0) if abs(n[1]) < 0.9 else (1.0, 0.0, 0.0))
        t = t / np.linalg.norm(t)
        b = np.cross(n, t)
        start = Vector(shape.verts[i] + n * 0.0015)
        hidden = 0.0
        for d in rays:
            hit = bvh.ray_cast(start, Vector(d[0] * t + d[1] * b + d[2] * n), reach)
            if hit[0] is not None:
                hidden += 1 - (hit[3] / reach) ** 0.5
        open_ = 1 - min(1.0, hidden / RAYS * 1.25) * strength
        shape.tint[i] = shape.tint[i] * (DARK + (1 - DARK) * open_)
    return shape
