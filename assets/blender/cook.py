"""Builds the cook: python assets/blender/cook.py, then npm run assets.

Writes assets/src/cook.glb: one skeleton and one mesh per part, so that the scene can put
together a cook from a body, a hat, a haircut and so on. Each face names a palette colour with its
material; vertex colours hold the shade. Needs the bpy module (Blender 5) and nothing else.
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "cook"))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402

from body import body  # noqa: E402
from hats import hats  # noqa: E402
from head import beard, glasses, hairstyles, head, moustache  # noqa: E402
from lite import lighten  # noqa: E402
from props import props  # noqa: E402
from rig import BONES  # noqa: E402
from shade import shade  # noqa: E402
from shapes import join  # noqa: E402

OUT = HERE.parent / "src" / "cook.glb"


def parts():
    """Every mesh of the file, shaded."""
    b, h, hat, hair = body(), head(), hats(), hairstyles()
    trunk = [b["torso"], b["apron"], b["legs"], h["head"]]
    shade(b["torso"], trunk)
    shade(b["apron"], trunk)
    shade(b["legs"], trunk)
    # The arms are lifted at rest: only their own folds darken them.
    shade(b["arms"], [b["arms"]], 0.12)
    shade(h["face"], [h["face"]], 0.02, 0.5)
    shade(h["head"], [h["head"], b["torso"], hat["toque"]], 0.22, 0.9)
    extras = {"moustache": moustache(), "beard": beard(), "glasses": glasses()}
    out = {"body": join(b["torso"], b["apron"], b["arms"], b["legs"], h["head"], h["face"])}
    for name, shape in hat.items():
        # The dots of the bandana would each get a dark ring.
        near = 0.02 if name == "bandana" else 0.34
        out[f"hat-{name}"] = shade(shape, [shape, h["head"]], near)
    for name, shape in hair.items():
        out[f"hair-{name}"] = shade(shape, [shape, h["head"], hat["toque"]], 0.2)
    for name, shape in extras.items():
        out[f"extra-{name}"] = shade(shape, [shape, h["head"]], 0.12, 0.8)
    # The same again with about 4,000 triangles instead of 11,000.
    keep = {"torso": 0.28, "apron": 0.50, "arms": 0.30, "legs": 0.26, "head": 0.40, "face": 0.42}
    light = [lighten({**b, **h}[name], ratio) for name, ratio in keep.items()]
    less = {"body": together(light)}
    for name, shape in list(out.items())[1:]:
        less[name] = lighten(shape, 0.32 if name == "hair-curls" else 0.36)
    out.update({f"lite-{name}": shape for name, shape in less.items()})
    things = props()
    for name, shape in things.items():
        out[f"prop-{name}"] = shade(shape, [shape], 0.2)
    return out


def together(shapes):
    whole = join(*shapes)
    whole.normals = np.concatenate([s.normals for s in shapes])
    return whole


def blender(p):
    """Y up to Blender's Z up."""
    return (p[0], -p[2], p[1])


def skeleton():
    armature = bpy.data.armatures.new("cook")
    rig = bpy.data.objects.new("cook", armature)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (at, parent) in BONES.items():
        bone = armature.edit_bones.new(name)
        x, y, z = blender(at)
        bone.head, bone.tail = (x, y, z), (x, y, z + 0.05)
        if parent:
            bone.parent = armature.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def add(name, shape, rig, materials):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender(v) for v in shape.verts], [], shape.faces)
    used = sorted(set(shape.slots))
    for slot in used:
        if slot not in materials:
            materials[slot] = bpy.data.materials.new(slot)
        data.materials.append(materials[slot])
    data.polygons.foreach_set("material_index", [used.index(s) for s in shape.slots])
    data.shade_smooth()
    if hasattr(shape, "normals"):
        data.normals_split_custom_set_from_vertices([blender(n) for n in shape.normals])
    else:
        data.set_sharp_from_angle(angle=1.2)
    tint = data.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(shape.tint):
        tint.data[i].color = (*c, 1.0)
    data.color_attributes.active_color = tint
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    for bone in BONES:
        members = [(i, w[bone]) for i, w in enumerate(shape.weights) if bone in w]
        if members:
            group = obj.vertex_groups.new(name=bone)
            for i, w in members:
                group.add([i], w, "REPLACE")
    obj.parent = rig
    obj.modifiers.new("rig", "ARMATURE").object = rig


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = skeleton()
    materials = {}
    for name, shape in parts().items():
        add(name, shape, rig, materials)
        print(f"{name}: {shape.triangles} triangles")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT),
        export_format="GLB",
        export_yup=True,
        export_animations=False,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_materials="EXPORT",
        export_texcoords=False,
    )
    print(f"{OUT.name}: {OUT.stat().st_size} bytes")


main()
