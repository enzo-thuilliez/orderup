"""Fewer triangles for a cook seen from afar or in a crowd.

The light version keeps the skeleton, the colours and the baked shade, and borrows the normals of
the full one: the light falls on both the same way, so changing one for the other does not show.
"""

import bpy
import numpy as np
from mathutils import Vector

from shade import normals, tree
from shapes import Shape


def pieces(shape):
    """Faces that hang together: a button must not lose the triangles of the jacket."""
    parent = list(range(len(shape.verts)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for f in shape.faces:
        for i in f[1:]:
            parent[find(i)] = find(f[0])
    groups = {}
    for k, f in enumerate(shape.faces):
        groups.setdefault(find(f[0]), []).append(k)
    return list(groups.values())


def collapse(verts, faces, slots, target):
    """Blender's decimation. Gives back points, triangles and their slots."""
    size = sum(len(f) - 2 for f in faces)
    data = bpy.data.meshes.new("lite")
    data.from_pydata(verts, [], faces)
    names = sorted(set(slots))
    for name in names:
        data.materials.append(bpy.data.materials.new(f"lite-{name}"))
    data.polygons.foreach_set("material_index", [names.index(s) for s in slots])
    obj = bpy.data.objects.new("lite", data)
    bpy.context.collection.objects.link(obj)
    less = obj.modifiers.new("less", "DECIMATE")
    less.ratio = min(1.0, target / size)
    less.use_collapse_triangulate = True
    done = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = (
        [tuple(v.co) for v in done.vertices],
        [tuple(p.vertices) for p in done.polygons],
        [names[p.material_index] for p in done.polygons],
    )
    obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    bpy.data.objects.remove(obj)
    for material in list(data.materials):
        bpy.data.materials.remove(material)
    bpy.data.meshes.remove(data)
    return out


def lighten(shape, ratio, least=20):
    """`ratio` of the triangles, but every piece keeps `least` of them if it has as many."""
    full = normals(shape)
    out = Shape([], [], "")
    out.normals = np.zeros((0, 3))
    for piece in pieces(shape):
        used = sorted({i for k in piece for i in shape.faces[k]})
        place = {v: i for i, v in enumerate(used)}
        faces = [tuple(place[i] for i in shape.faces[k]) for k in piece]
        size = sum(len(f) - 2 for f in faces)
        # Squares that lose their corners are no longer a gingham.
        checked = any(shape.slots[k] == "scarfMid" for k in piece)
        kept = max(ratio, 0.75) if checked else ratio
        verts, tris, slots = collapse(
            shape.verts[used].tolist(), faces, [shape.slots[k] for k in piece],
            max(size * kept, min(size, least)),
        )
        part = Shape(shape.verts[used], faces, "")
        bvh = tree([part])
        less = Shape(verts, tris, "")
        less.slots, less.weights, less.normals = slots, [], np.zeros((len(verts), 3))
        for i, p in enumerate(verts):
            # What the closest point of the full shape has, mixed from the corners of its face.
            at, _, face, _ = bvh.find_nearest(Vector(p))
            corners = [used[c] for c in faces[face]]
            near = np.array([
                1 / (np.linalg.norm(shape.verts[c] - np.array(at)) + 1e-5) for c in corners
            ])
            near = near / near.sum()
            less.tint[i] = sum(k * shape.tint[c] for k, c in zip(near, corners))
            normal = sum(k * full[c] for k, c in zip(near, corners))
            less.normals[i] = normal / max(np.linalg.norm(normal), 1e-9)
            bones = {}
            for k, c in zip(near, corners):
                for bone, w in shape.weights[c].items():
                    bones[bone] = bones.get(bone, 0) + w * k
            # Four bones at most, like the format.
            best = sorted(bones.items(), key=lambda b: (-b[1], b[0]))[:4]
            total = sum(w for _, w in best)
            less.weights.append({b: w / total for b, w in best})
        whole = np.concatenate([out.normals, less.normals])
        out = out + less
        out.normals = whole
    return out
