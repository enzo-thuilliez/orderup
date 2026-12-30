"""Models what lies around the tray: python assets/blender/table/setting.py, then npm run assets.

Writes assets/src/table-setting.glb. Everything stands where it is seen, in one model: x and y as
in the scene seen from above (y away from the viewer), z = 0 on the cloth. Materials are named
after the slots of packages/web/src/scene/atlas.json. The shade is baked with Cycles.
"""

import math
import random
from pathlib import Path

import bpy  # Before the two modules it brings.
import bmesh
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parents[2] / "src" / "table-setting.glb"
TAU = math.tau
# Same as packages/web/src/logic/table.ts, for the shade the tray throws on its neighbours.
TRAY = {"x": (-9.7, 14.5), "y": (-8.7, 7.7), "flat": 0.75}

parts = []


def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def add(name, verts, faces, slot, smooth=0, angle=40, slots=None):
    """A mesh from raw data. `slots` gives a slot per face, else `slot` for all."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    names = [slot] if slots is None else sorted(set(slots))
    for s in names:
        mesh.materials.append(material(s))
    if slots is not None:
        for poly, s in zip(mesh.polygons, slots):
            poly.material_index = names.index(s)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if smooth:
        sub = obj.modifiers.new("smooth", "SUBSURF")
        sub.levels = sub.render_levels = smooth
    obj["angle"] = angle
    parts.append(obj)
    return obj


def move(obj, at=(0, 0, 0), turn=0.0, tilt=0.0, size=1.0):
    obj.matrix_world = (
        Matrix.Translation(Vector(at))
        @ Matrix.Rotation(turn, 4, "Z")
        @ Matrix.Rotation(tilt, 4, "X")
        @ Matrix.Scale(size, 4)
        @ obj.matrix_world
    )
    return obj


def loft(name, sections, slot, n=10):
    """A body along y. Each section: y, x, z, half width, half thickness."""
    verts, faces = [], []
    for y, x, z, w, t in sections:
        for i in range(n):
            c, s = math.cos(TAU * i / n), math.sin(TAU * i / n)
            # Between an ellipse and a box: a flat stem with round edges.
            across = math.copysign(abs(c) ** 0.7, c)
            up = math.copysign(abs(s) ** 0.8, s)
            verts.append((x + w * across, y, z + t * up))
    for k in range(len(sections) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    last = (len(sections) - 1) * n
    faces += [tuple(range(n)), tuple(last + i for i in range(n))]
    return add(name, verts, faces, slot, smooth=1)


def lathe(name, bands, n=48):
    """A turned body. `bands`: slot and outline (radius, z), from the foot up."""
    made = []
    for slot, outline in bands:
        verts = [
            (r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z)
            for r, z in outline
            for i in range(n)
        ]
        faces = [
            (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
            for k in range(len(outline) - 1)
            for i in range(n)
        ]
        made.append(add(f"{name}-{slot}", verts, faces, slot, angle=50))
    return made


def arc(cx, cz, r, start, end, steps, squash=1.0):
    angles = [math.radians(start + (end - start) * i / steps) for i in range(steps + 1)]
    return [(cx + r * math.cos(a), cz + squash * r * math.sin(a)) for a in angles]


def ball(name, slot, scale, at, turn=0.0, detail=3):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    verts = [tuple(v.co[i] * scale[i] for i in range(3)) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return move(add(name, verts, faces, slot, angle=180), at, turn)


HANDLE = [
    (0.0, 0, 0.13, 0.30, 0.07),
    (0.12, 0, 0.14, 0.50, 0.11),
    (0.6, 0, 0.15, 0.66, 0.13),
    (1.6, 0, 0.17, 0.62, 0.13),
    (4.0, 0, 0.28, 0.40, 0.13),
    (6.2, 0, 0.52, 0.27, 0.15),
    (7.8, 0, 0.62, 0.27, 0.15),
]


def fork(at, turn):
    stem = HANDLE + [
        (8.6, 0, 0.58, 0.55, 0.12),
        (9.3, 0, 0.48, 0.95, 0.10),
        (10.0, 0, 0.40, 1.06, 0.095),
        (10.5, 0, 0.37, 1.07, 0.09),
        (10.62, 0, 0.365, 1.04, 0.07),
    ]
    made = [loft("fork", stem, "steel", n=14)]
    for i in range(4):
        x = (i - 1.5) * 0.60
        tine = [
            (10.2, x, 0.375, 0.18, 0.08),
            (10.9, x, 0.35, 0.165, 0.085),
            (12.0, x * 1.01, 0.38, 0.15, 0.085),
            (13.2, x * 1.02, 0.56, 0.12, 0.075),
            (13.8, x * 1.02, 0.70, 0.05, 0.04),
        ]
        made.append(loft("tine", tine, "steel", n=8))
    for obj in made:
        move(obj, at, turn)


def spoon(at, turn):
    neck = [(8.7, 0, 0.56, 0.34, 0.12), (9.2, 0, 0.5, 0.4, 0.07)]
    made = [loft("spoon", HANDLE + neck, "steel", n=14)]
    n, rings = 28, 7
    verts, faces = [(0, 0, 0.0)], []
    for k in range(1, rings + 1):
        r = k / rings
        for i in range(n):
            a = TAU * i / n
            egg = 1 - 0.13 * math.sin(a)
            verts.append((1.42 * r * math.cos(a) * egg, 1.95 * r * math.sin(a), 0.62 * r**2.1))
    faces += [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    for k in range(rings - 1):
        for i in range(n):
            a, b = 1 + k * n + i, 1 + k * n + (i + 1) % n
            faces.append((a, a + n, b + n, b))
    bowl = add("spoon-bowl", verts, faces, "steel", smooth=1, angle=70)
    thick = bowl.modifiers.new("thick", "SOLIDIFY")
    thick.thickness = 0.1
    move(bowl, (0, 10.9, 0.06))
    for obj in [*made, bowl]:
        move(obj, at, turn)


def knife(at, turn):
    handle = [
        (0.0, 0, 0.26, 0.28, 0.14),
        (0.15, 0, 0.26, 0.48, 0.21),
        (1.0, 0, 0.27, 0.58, 0.24),
        (3.5, 0, 0.27, 0.50, 0.23),
        (6.0, 0, 0.26, 0.42, 0.21),
        (6.6, 0, 0.25, 0.40, 0.17),
    ]
    blade = [
        (6.4, 0.0, 0.25, 0.34, 0.12),
        (7.0, -0.05, 0.22, 0.46, 0.06),
        (8.0, -0.14, 0.20, 0.62, 0.045),
        (10.5, -0.20, 0.19, 0.72, 0.045),
        (13.0, -0.14, 0.19, 0.68, 0.04),
        (14.4, 0.10, 0.19, 0.44, 0.035),
        (14.9, 0.32, 0.19, 0.15, 0.03),
    ]
    for obj in (loft("knife", handle, "steel", n=14), loft("blade", blade, "steel", n=12)):
        move(obj, at, turn)


def napkin(at, turn, width=5.6, length=11.0):
    """Folded in three: each layer a little smaller and not quite straight."""
    rng = random.Random(4)
    nx, ny = 28, 44
    for layer in range(3):
        w, h = width - layer * 0.16, length - layer * 0.12
        z0 = 0.03 + layer * 0.13
        skew = rng.uniform(-0.012, 0.012)
        phase = rng.uniform(0, 6)
        verts, faces, slots = [], [], []
        for j in range(ny + 1):
            for i in range(nx + 1):
                # Finer near the edges, where the fold turns down to the cloth.
                u = 0.5 - 0.5 * math.cos(math.pi * i / nx)
                v = 0.5 - 0.5 * math.cos(math.pi * j / ny)
                edge = min(1.0, min(u, 1 - u) * w / 0.22, min(v, 1 - v) * h / 0.22)
                soft = math.sqrt(1 - (1 - edge) ** 2)
                swell = 0.05 * math.sin(math.pi * u) * math.sin(math.pi * v)
                wave = 0.02 * math.sin(v * 13 + phase + u * 3) + 0.012 * math.sin(u * 17 + phase)
                x = (u - 0.5) * w + 0.05 * math.sin(v * 5 + phase) + skew * (v - 0.5) * h
                verts.append((x, (v - 0.5) * h, z0 + 0.14 * soft + (swell + wave) * edge))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                faces.append((a, a + 1, a + nx + 2, a + nx + 1))
                # Blue bands of a kitchen cloth, along both long sides.
                slots.append("counter" if i in (6, 7, 9, 18, 20, 21) else "plate")
        move(add("napkin", verts, faces, "plate", angle=60, slots=slots), at, turn)


def cloche(at):
    dome = [(7.35, 0.02), (7.42, 0.12), (7.36, 0.22), (7.0, 0.3), (6.78, 0.42), (6.7, 0.7)]
    dome += arc(0, 0.9, 6.68, 2, 86, 26, 0.86) + [(0.42, 6.62)]
    knob = [(0.62, 6.58), (0.6, 6.72), (0.34, 6.86), (0.3, 7.1), *arc(0, 7.72, 0.72, -62, 90, 12)]
    for obj in lathe("cloche", [("steel", dome)], n=72) + lathe("knob", [("brass", knob)], n=32):
        move(obj, at)


def shaker(at, body, band):
    cap = [(1.02, 3.14), (1.1, 3.17), (1.12, 3.28), (1.09, 3.75), (1.0, 4.05), (0.78, 4.32)]
    made = lathe(
        "shaker",
        [
            (body, [(0.0, 0.02), (1.08, 0.02), (1.22, 0.1), (1.27, 0.3), (1.24, 0.9)]),
            (band, [(1.24, 0.9), (1.225, 1.15)]),
            (body, [(1.225, 1.15), (1.215, 1.3)]),
            (band, [(1.215, 1.3), (1.21, 1.38)]),
            (body, [(1.21, 1.38), (1.12, 2.4), (1.02, 3.2)]),
            ("steel", [*cap, (0.4, 4.46), (0.0, 4.5)]),
        ],
        n=40,
    )
    for i in range(6):
        a, r = TAU * i / 5, 0.42 if i < 5 else 0.0
        spot = (r * math.cos(a), r * math.sin(a), 4.45 if i < 5 else 4.5)
        made.append(ball("hole", "eye", (0.085, 0.085, 0.03), spot, detail=1))
    for obj in made:
        move(obj, at)


def lemon_half(at, turn, tilt, size):
    """Cut face up before it is tilted."""
    pith = [(1.0, 0.0), (0.97, 0.03), (0.9, 0.035), (0.0, 0.03)]
    made = lathe("lemon", [("lemon", arc(0, 0, 1.0, -90, 0, 14, 1.12)), ("cream", pith)], n=44)
    made.append(ball("tip", "lemon", (0.2, 0.2, 0.22), (0, 0, -1.12), detail=2))
    for i in range(9):
        a0, a1 = TAU * (i + 0.09) / 9, TAU * (i + 0.91) / 9
        mid = (a0 + a1) / 2
        ring = [(0.12 * math.cos(mid), 0.12 * math.sin(mid))]
        for k in range(6):
            a = a0 + (a1 - a0) * k / 5
            ring.append((0.86 * math.cos(a), 0.86 * math.sin(a)))
        m = len(ring)
        verts = [(x, y, 0.0) for x, y in ring] + [(x * 0.96, y * 0.96, 0.065) for x, y in ring]
        faces = [tuple(range(m, 2 * m))]
        faces += [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)]
        made.append(add("segment", verts, faces, "lemonFlesh", angle=30))
    for obj in made:
        move(obj, at, turn, tilt, size)


def leaf(at, turn, length, lift, curl=0.5):
    nu, nv = 8, 12
    verts, faces = [], []
    for j in range(nv + 1):
        v = j / nv
        half = 0.36 * math.sin(math.pi * (v * 0.96 + 0.02) ** 0.8) ** 0.9
        for i in range(nu + 1):
            u = 2 * i / nu - 1
            bulge = 0.10 * math.sin(v * 16) * (1 - abs(u)) * abs(u)
            z = lift * v - curl * v * v + 0.44 * abs(u) ** 1.3 * half + bulge
            verts.append((u * half * length, v * length, z * length))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    obj = add("leaf", verts, faces, "leaf", smooth=1, angle=60)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.05
    return move(obj, at, turn)


def garnish(x, y, z):
    """In the free corner of the tray, as on a plate that leaves the pass."""
    lemon_half((x + 1.2, y - 0.1, z + 0.82), math.radians(16), math.radians(56), 1.08)
    lemon_half((x - 0.9, y + 0.3, z + 0.72), math.radians(-28), math.radians(60), 0.88)
    leaves = ((150, 1.5, 0.62), (205, 1.7, 0.5), (255, 1.4, 0.7), (100, 1.2, 0.8), (178, 1.0, 1.05))
    for turn, length, lift in leaves:
        leaf((x - 0.35, y - 0.55, z + 0.05), math.radians(turn), length, lift)


def olives(at, size):
    foot = [(0.0, 0.05), (1.15, 0.02), (1.25, 0.1), (1.2, 0.3), (1.5, 0.4), (2.3, 0.85)]
    made = lathe(
        "bowl",
        [
            ("plate", [*foot, (2.75, 1.45), (2.86, 1.85)]),
            ("counter", [(2.86, 1.85), (2.87, 1.95), (2.8, 2.01), (2.72, 1.95)]),
            ("plate", [(2.72, 1.95), (2.55, 1.45), (2.1, 0.95), (1.3, 0.6), (0.0, 0.52)]),
        ],
    )
    rng = random.Random(11)
    spots = [(0.0, 0.0, 2.3)]
    for count, r, z, start in ((10, 1.85, 1.4, 0.3), (5, 0.95, 1.2, 0.0), (6, 1.15, 1.95, 0.8)):
        for i in range(count):
            a = TAU * i / count + start
            spots.append((r * math.cos(a), r * math.sin(a), z))
    for spot in spots:
        turn, tip = rng.uniform(0, TAU), rng.uniform(0.3, 1.5)
        olive = ball("olive", "olive", (0.46, 0.46, 0.62), (0, 0, 0), detail=2)
        stuffing = ball("pimento", "tomato", (0.17, 0.17, 0.1), (0, 0, 0.57), detail=1)
        made += [move(obj, spot, turn, tip) for obj in (olive, stuffing)]
    for obj in made:
        move(obj, at, size=size)


def crumbs():
    rng = random.Random(7)
    for i in range(24):
        near = i < 17
        x = rng.gauss(-3.5, 1.5) if near else rng.uniform(-8, 12)
        y = -10.6 + rng.gauss(0, 0.55) if near else rng.uniform(-12.4, -9.8)
        s = rng.uniform(0.07, 0.2)
        size = (s, s * rng.uniform(0.7, 1), s * 0.7)
        crumb = ball("crumb", "wood", size, (x, y, s * 0.7), rng.uniform(0, 3), detail=1)
        crumb["angle"] = 20


def bake(obj):
    """Cycles ambient occlusion into the vertex colours, with the cloth and the tray around."""
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=120)
    ground = bpy.context.object
    (x0, x1), (y0, y1) = TRAY["x"], TRAY["y"]
    middle = ((x0 + x1) / 2, (y0 + y1) / 2, TRAY["flat"] / 2 - 0.02)
    bpy.ops.mesh.primitive_cube_add(size=1, location=middle)
    tray = bpy.context.object
    tray.scale = (x1 - x0 - 1, y1 - y0 - 1, TRAY["flat"])
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 96
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 3
    if scene.world is None:
        scene.world = bpy.data.worlds.new("world")
    scene.world.light_settings.distance = 4.0
    shade = obj.data.color_attributes.new("Shade", "FLOAT_COLOR", "POINT")
    obj.data.color_attributes.active_color = shade
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    for c in obj.data.color_attributes["Shade"].data:
        # Never black: the shadow map still adds its own.
        v = 0.34 + 0.66 * min(1.0, c.color[0] * 1.06)
        c.color = (v, v, v, 1)
    for helper in (ground, tray):
        bpy.data.objects.remove(helper)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Left of the tray, right of it, behind it, then on it.
    napkin((-14.1, -1.0, 0), math.radians(3))
    fork((-14.2, -7.4, 0.42), math.radians(4))
    knife((17.7, -7.6, 0), math.radians(-1.5))
    spoon((20.6, -7.2, 0), math.radians(-4))
    cloche((15.6, 17.6, 0))
    shaker((-14.6, 11.4, 0), "plate", "counter")
    shaker((-11.3, 13.4, 0), "counter", "plate")
    garnish(11.1, -2.0, TRAY["flat"])
    olives((11.3, -5.0, TRAY["flat"]), 0.64)
    crumbs()

    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        bpy.ops.object.transform_apply()
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(obj["angle"]))
        obj.select_set(False)
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    setting = bpy.context.object
    setting.name = "table-setting"
    bake(setting)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
    )
    print("triangles", sum(len(p.vertices) - 2 for p in setting.data.polygons))


main()
