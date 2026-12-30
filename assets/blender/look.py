"""Close-ups of a model, several views in one picture.

python assets/blender/look.py grill --out /tmp/grill.png [--views front,left,top] [--size 640]
The name is a group of parts (`with kit.group("grill")`), a moving part, or `all`.
"""

import argparse
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import build_stage  # noqa: E402
from kit.model import bake_shade, mesh_of, to_object  # noqa: E402
from kit.shapes import Kit  # noqa: E402
from kit.stage import app_values  # noqa: E402

GLOW = {"flame", "lampLight"}
SHINY = {"steel": 0.32, "copper": 0.28, "brass": 0.28, "darkSteel": 0.45, "enamel": 0.3}
# Turn around y and height, in degrees.
VIEWS = {
    "hero": (32, 28), "left": (-35, 18), "front": (0, 8), "top": (0, 75), "back": (180, 25), "backleft": (215, 30),
    "eye": (12, 32), "overview": (28.4, 30.5),
}  # fmt: skip


def linear(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def material(name, hex_color):
    m = bpy.data.materials.new(name)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    rgb = (*(linear((hex_color >> s) & 255) for s in (16, 8, 0)), 1)
    shade = nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "shade"
    mix = nodes.new("ShaderNodeVectorMath")
    mix.operation = "MULTIPLY"
    mix.inputs[1].default_value = rgb[:3]
    links.new(shade.outputs["Color"], mix.inputs[0])
    links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = SHINY.get(name, 0.65)
    if name in GLOW:
        links.new(mix.outputs[0], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.2
    return m


def main():
    p = argparse.ArgumentParser()
    p.add_argument("names")
    p.add_argument("--out", required=True)
    p.add_argument("--views", default="hero,left,front,top")
    p.add_argument("--size", type=int, default=640)
    p.add_argument("--samples", type=int, default=24)
    p.add_argument("--focus", help="x,y,z,radius instead of the whole model")
    p.add_argument("--away", type=float, default=3.6)
    p.add_argument("--open", action="store_true", help="without the moving parts")
    args = p.parse_args()

    stage = build_stage()
    wanted = set(args.names.split(","))
    kits = Kit()
    for kit in stage.still.values():
        kits.parts += [q for q in kit.parts if "all" in wanted or q.group in wanted]
    for name in wanted & set(stage.moving):
        kits.parts += stage.moving[name].parts
    # Moving parts at rest, where they belong. They cast no baked shade: they won't stay there.
    loose = Kit()
    for place in [] if args.open else stage.places:
        if "all" in wanted or place.get("group") in wanted:
            with loose.at(*place["at"], ry=math.degrees(place["turn"])):
                for q in stage.moving[place["model"]].parts:
                    loose.add(q.color, q.points, q.faces, q.weights, q.crease, q.tone)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = [mesh_of(q.parts) for q in (kits, loose) if q.parts]
    print([(len(m.points), sum(map(len, m.triangles.values()))) for m in meshes])
    palette = app_values("palette.ts", "palette")["palette"]
    looks = {c: material(c, palette[c]) for m in meshes for c in m.triangles}
    for i, m in enumerate(meshes):
        if len(m.points) < 60_000:
            bake_shade([m])
        to_object(f"model{i}", m, looks)
    points = np.vstack([m.points for m in meshes])

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = args.size, int(args.size * 0.75)
    world = bpy.data.worlds.new("world")
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.65
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 2.6, 0.15
    sun.data.color = (1, 0.93, 0.82)
    sun.rotation_euler = Vector((6, 8, -12)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 60
    scene.collection.objects.link(camera)
    scene.camera = camera

    low, high = points.min(axis=0), points.max(axis=0)
    center, radius = (low + high) / 2, float(np.linalg.norm(high - low)) / 2
    if args.focus:
        *center, radius = map(float, args.focus.split(","))
    pictures = []
    tile = Path(args.out).with_suffix(".tile.png")
    for view in args.views.split(","):
        turn, height = (math.radians(v) for v in VIEWS[view])
        away = radius * args.away
        x = center[0] + away * math.sin(turn) * math.cos(height)
        y = center[1] + away * math.sin(height)
        z = center[2] + away * math.cos(turn) * math.cos(height)
        camera.location = (x, -z, y)
        to = Vector((center[0], -center[2], center[1])) - camera.location
        camera.rotation_euler = to.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(tile)
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(str(tile), check_existing=False)
        w, h = image.size
        pictures.append(np.array(image.pixels[:]).reshape(h, w, 4))
    tile.unlink()
    columns = 1 if len(pictures) == 1 else 2
    while len(pictures) % columns:
        pictures.append(np.ones_like(pictures[0]))
    rows = [np.hstack(pictures[i : i + columns]) for i in range(0, len(pictures), columns)]
    sheet = np.vstack(rows[::-1])
    out = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0])
    out.pixels[:] = sheet.ravel()
    out.filepath_raw, out.file_format = args.out, "PNG"
    out.save()


if __name__ == "__main__":
    main()
