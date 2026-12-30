"""From parts to a mesh: smooth normals, baked shade, GLB."""

import math
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

RAYS = 40
REACH = 0.45
"""Shade of a corner no light reaches, linear RGB. Never black: shadows stay warm."""
DARK = np.array([0.5, 0.45, 0.46])
"""Leaves let light through."""
THIN = {"leaf": 0.5, "basil": 0.5}


@dataclass
class Mesh:
    """Triangles by colour, vertices already split where normals differ."""

    points: np.ndarray
    normals: np.ndarray
    tones: np.ndarray
    strength: np.ndarray
    shade: np.ndarray
    triangles: dict  # color -> list of index triples


def triangulate(points, face):
    """Fan from the first corner; quads split along the shorter diagonal."""
    if len(face) == 4:
        a, b, c, d = face
        if np.linalg.norm(points[a] - points[c]) > np.linalg.norm(points[b] - points[d]) + 1e-6:
            return [(a, b, d), (b, c, d)]
        return [(a, b, c), (a, c, d)]
    return [(face[0], face[i], face[i + 1]) for i in range(1, len(face) - 1)]


def face_normal(points, face):
    """Newell: works for any flat polygon. Its length is twice the area."""
    p = points[list(face)]
    q = np.roll(p, -1, axis=0)
    return np.cross(p, q).sum(axis=0)


def mesh_of(parts):
    points, normals, tones, strength, triangles = [], [], [], [], {}
    index = {}
    for number, part in enumerate(parts):
        p = part.points
        tone = np.broadcast_to(np.asarray(part.tone, float), (len(p), 3))
        big = [face_normal(p, f) for f in part.faces]
        area = [float(np.linalg.norm(n)) for n in big]
        unit = [n / a if a > 1e-12 else n for n, a in zip(big, area, strict=True)]
        # Points at the same place (poles, seams) share their faces.
        key = [tuple(np.round(q, 5)) for q in p]
        around = {}
        for i, f in enumerate(part.faces):
            if area[i] > 1e-12:
                for v in f:
                    around.setdefault(key[v], []).append(i)
        limit = math.cos(math.radians(part.crease))
        for i, f in enumerate(part.faces):
            if area[i] <= 1e-12:
                continue
            corner = {}
            for v in f:
                n = sum(
                    unit[g] * area[g] * part.weights[g]
                    for g in around[key[v]]
                    if g == i or unit[g] @ unit[i] > limit
                )
                n = n / np.linalg.norm(n)
                same = index.setdefault((number, key[v], tuple(np.round(tone[v], 3))), [])
                # Close enough (4 degrees) to share a vertex.
                corner[v] = next((q for q in same if normals[q] @ n > 0.9975), None)
                if corner[v] is None:
                    corner[v] = len(points)
                    same.append(len(points))
                    points.append(p[v])
                    normals.append(n)
                    tones.append(tone[v])
                    strength.append(part.shade * THIN.get(part.color, 1))
            for t in triangulate(p, f):
                ids = tuple(corner[v] for v in t)
                if len(set(ids)) == 3:
                    triangles.setdefault(part.color, []).append(ids)
    return Mesh(
        np.array(points), np.array(normals), np.array(tones), np.array(strength), np.ones((len(points), 3)), triangles
    )


def directions(count):
    """Rays spread evenly over the half ball around +z, more of them near the middle."""
    out = []
    for i in range(count):
        r = math.sqrt((i + 0.5) / count)
        a = i * math.pi * (3 - math.sqrt(5))
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    return out


def bake_shade(meshes, blockers=()):
    """Ambient occlusion of every vertex, with all the meshes in the way of each other."""
    points, triangles, start = [], [], 0
    for m in [*meshes, *blockers]:
        points.extend(map(tuple, m.points))
        triangles.extend(tuple(i + start for i in t) for ts in m.triangles.values() for t in ts)
        start += len(m.points)
    tree = BVHTree.FromPolygons(points, triangles)
    rays = directions(RAYS)
    for m in meshes:
        for i, (p, n) in enumerate(zip(m.points, m.normals, strict=True)):
            n = Vector(n)
            origin = Vector(p) + n * 0.006
            side = n.orthogonal().normalized()
            other = n.cross(side)
            blocked = 0.0
            for x, y, z in rays:
                hit = tree.ray_cast(origin, side * x + other * y + n * z, REACH)[3]
                if hit is not None:
                    blocked += 1 - hit / REACH
            light = (1 - blocked / RAYS) ** 1.2
            light = 1 - (1 - light) * m.strength[i]
            m.shade[i] = np.minimum(1, (DARK + (1 - DARK) * light) * m.tones[i])


def to_object(name, m, looks=None):
    """A Blender object. `looks` gives a material per colour, else empty ones are made."""
    data = bpy.data.meshes.new(name)
    faces, slots = [], []
    for color in sorted(m.triangles):
        slot = len(data.materials)
        look = looks[color] if looks else bpy.data.materials.get(color)
        data.materials.append(look or bpy.data.materials.new(color))
        faces.extend(m.triangles[color])
        slots.extend([slot] * len(m.triangles[color]))
    # Blender is z up; the exporter turns it back.
    data.from_pydata([(x, -z, y) for x, y, z in m.points.tolist()], [], faces)
    data.polygons.foreach_set("material_index", slots)
    data.polygons.foreach_set("use_smooth", [True] * len(faces))
    shade = data.color_attributes.new("shade", "BYTE_COLOR", "POINT")
    shade.data.foreach_set("color", np.c_[m.shade, np.ones(len(m.points))].ravel())
    data.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in m.normals.tolist()])
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return obj


def export(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_materials="EXPORT",
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )
