"""Floor, walls, windows, the back door and the sign over the hot line.

Each wall is a model of its own: the page fades the ones between the camera and the cooks.
"""

import math

import numpy as np
from kit import food
from kit.furniture import HEIGHT, arch, arch_outline, handle, panel, shelf
from kit.shapes import rounded_rect

THICK = 0.2
TILE = 0.24


def build(stage):
    room = stage.layout["ROOM"]
    with stage.kit("kitchen").group("floor"):
        floor(stage.kit("kitchen"), room)
    with stage.kit("wall-back").group("wall-back"):
        back_wall(stage.kit("wall-back"), room, stage.layout["WALL_HEIGHT"])
    with stage.kit("wall-left").group("wall-left"):
        left_wall(stage.kit("wall-left"), room, stage.layout["WALL_HEIGHT"])
    with stage.kit("wall-right").group("wall-right"):
        right_wall(stage.kit("wall-right"), room, stage.layout["WALL_HEIGHT"], stage.layout["DOOR"])
    with stage.kit("kitchen").group("sign"), stage.kit("kitchen").at(0, 2.62, room["minZ"] + 0.24):
        sign(stage.kit("kitchen"))


def floor(k, room):
    """Butter tiles, two tones like a chessboard, with a blue line inlaid all round."""
    w, d = room["maxX"] - room["minX"], room["maxZ"] - room["minZ"]
    x0, x1, z0, z1 = -7.25, 7.25, -4.25, 6.25
    line, gap, top = 0.12, 0.012, 0.03
    k.box("enamel", w + 2 * THICK, 0.17, d + THICK + 0.06, 0, -0.2, (room["minZ"] + room["maxZ"] - THICK + 0.06) / 2, bevel=0.02, under=0.02, r=0.05)
    with k.light(0):
        k.box("floorGrout", w, 0.012, d, 0, -0.031, (room["minZ"] + room["maxZ"]) / 2, bevel=0, tone=0.82)
    rng = np.random.default_rng(7)

    def tile(color, a, b, c, e, tone=1.0):
        slab_tile(k, color, b - a - gap, e - c - gap, 0.006, (a + b) / 2, -top, (c + e) / 2, top, tone)

    def cuts(a, b, size):
        n = max(1, round((b - a) / size))
        return [a + (b - a) * i / n for i in range(n + 1)]

    def field(xs, zs, shift=0):
        for i in range(len(xs) - 1):
            for j in range(len(zs) - 1):
                if zs[j + 1] < -5.05:
                    continue  # under the back counter
                color = "floorTile" if (i + j + shift) % 2 else "floorGrout"
                tile(color, xs[i], xs[i + 1], zs[j], zs[j + 1], 1 - 0.07 * rng.random())

    inside_x, inside_z = cuts(x0, x1, 0.5), cuts(z0, z1, 0.5)
    field(inside_x, inside_z)
    a, b, c, e = x0 - line, x1 + line, z0 - line, z1 + line
    for i in range(len(inside_x) - 1):
        tile("blue", inside_x[i], inside_x[i + 1], c, z0)
        tile("blue", inside_x[i], inside_x[i + 1], z1, e)
    for j in range(len(inside_z) - 1):
        tile("blue", a, x0, inside_z[j], inside_z[j + 1])
        tile("blue", x1, b, inside_z[j], inside_z[j + 1])
    for px in ((a, x0), (x1, b)):
        for pz in ((c, z0), (z1, e)):
            tile("blue", *px, *pz)
    # Outside the line: one row, and what is under the counters.
    xs, zs = [a, *inside_x[1:-1], b], [c, *inside_z[1:-1], e]
    field([room["minX"], *xs, room["maxX"]], [e, room["maxZ"]], 1)
    field([room["minX"], *xs, room["maxX"]], cuts(room["minZ"], c, 0.55), 1)
    field([room["minX"], a], zs, 1)
    field([b, room["maxX"]], zs, 0)


def slab_tile(k, color, w, d, bevel, x, y, z, h, tone):
    """A tile lying flat: its top and the bevel around it."""
    w, d = w / 2, d / 2
    points = [(x + sx * (w - q), y + t, z + sz * (d - q)) for t, q in ((h - bevel * 2, 0), (h, bevel)) for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    faces = [((m + 1) % 4, m, m + 4, (m + 1) % 4 + 4) for m in range(4)] + [(7, 6, 5, 4)]
    k.add(color, points, faces, [1e-3] * 4 + [1], tone=tone)


def tiles(k, length, y0, rows, stripe=None, size=TILE, skip=None):
    """White square tiles on a wall facing +z, x from 0 to `length`; row `stripe` is blue."""
    n = round(length / size)
    each = length / n
    rng = np.random.default_rng(n)
    for j in range(rows):
        for i in range(n):
            x, y = (i + 0.5) * each, y0 + j * size
            if skip and skip(x, y + size / 2):
                continue
            tone = 1 - 0.05 * rng.random()
            color = "blue" if j == stripe else "tileSplash"
            with k.at(x, y + size / 2, 0, rx=90):
                slab_tile(k, color, each - 0.008, size - 0.008, 0.006, 0, 0, 0, 0.012, tone)


def rim(k, length, height, x=0.0):
    """The rolled blue edge on top of a wall, like on enamelware. Runs along x, from x."""
    with k.at(x + length / 2, height, 0):
        k.box("blue", length, 0.1, THICK + 0.08, 0, -0.03, 0, bevel=0.045, under=0.03, r=0.045, seg=3)


def back_wall(k, room, high):
    w = room["maxX"] - room["minX"]
    with k.light(0.15):
        k.box("wall", w + 2 * THICK, high, THICK, 0, 0, room["minZ"] - THICK / 2, bevel=0, r=0)
    with k.at(room["minX"], 0, room["minZ"]):
        with k.light(0):
            k.box("floorGrout", w, 1.2, 0.004, w / 2, HEIGHT - 0.03, 0.001, bevel=0, tone=0.95)
        tiles(k, w, HEIGHT - 0.02, 5, stripe=3)
        k.box("blue", w, 0.03, 0.026, w / 2, HEIGHT - 0.02 + 5 * TILE, 0.012, bevel=0.008, under=0.008)
        rim(k, w + 2 * THICK + 0.04, high, -THICK - 0.02)
        k.name = "wall-back"
        clock(k, 3.3, 2.44)


def clock(k, x, y):
    with k.at(x, y, 0.0, rx=90):
        k.lathe("blue", [(0.24, 0), (0.24, 0.04), (0.225, 0.052), (0.205, 0.05), (0.2, 0.03)], n=40, crease=50)
        with k.light(0.15):  # still white in the shade of its rim
            # Flat to its edge, with rings inside: light must not run across the dial.
            k.lathe("cream", [(0.203, 0), *((r, 0.032) for r in (0.203, 0.15, 0.08, 0))], n=40)
        for i in range(12):
            with k.at(ry=30 * i):
                k.box("ticketInk", 0.01 if i % 3 else 0.016, 0.003, 0.03 if i % 3 else 0.045, 0, 0.031, -0.165, bevel=0)
        for turn, long, wide in ((-50, 0.1, 0.016), (60, 0.15, 0.011)):
            with k.at(0, 0.034, 0, ry=turn):
                k.box("ticketInk", wide, 0.004, long, 0, 0, -long / 2 + 0.015, bevel=0.001)
        k.cylinder("tomato", 0.014, 0.012, 0, 0.034, 0, n=14, bevel=0.003)


def pierced(k, length, high, holes, x=0.0):
    """A wall along x, THICK deep behind z = 0, with arched holes: (middle, half-width, straight height, sill)."""
    with k.light(0.15):
        edge = x
        for cx, hw, straight, sill in sorted(holes):
            slab(k, edge, cx - hw, 0, high)
            slab(k, cx - hw, cx + hw, 0, sill)
            outline = [(px + cx, py + sill) for px, py in arch_outline(hw, straight, 16, 1.0)]
            for z, turn in ((0.0, False), (-THICK, True)):
                points, faces = [], []
                for (ax, ay), (bx, by) in zip(outline[1:-1], outline[2:-1], strict=False):
                    i = len(points)
                    points += [(bx, by, z), (ax, ay, z), (ax, high, z), (bx, high, z)]
                    f = (i, i + 1, i + 2, i + 3)
                    faces.append(f[::-1] if turn else f)
                k.add("wall", points, faces)
            outline = outline[1:-1]  # the straight sides are the ends of the slabs
            n = len(outline)
            k.add("wall", [(px, py, z) for z in (0.0, -THICK) for px, py in outline], [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)], crease=60)
            edge = cx + hw
        slab(k, edge, x + length, 0, high)


def slab(k, a, b, low, high):
    if b - a < 1e-3 or high - low < 1e-3:
        return
    # A hair wider: no light through the seams.
    k.box("wall", b - a + 0.004, high - low, THICK, (a + b) / 2, low, -THICK / 2, bevel=0, r=0)


def window(k, cx, hw, straight, sill, herbs=True):
    """A blue arched frame, thin bars, a deep sill with herbs."""
    with k.at(cx, sill, 0):
        arch(k, "blue", hw - 0.004, straight, 0.075, 0, -0.02, 0.055, n=20, rise=1.0)
        for x in (0.0,):
            k.box("blue", 0.032, straight + hw, 0.035, x, 0, -THICK / 2, bevel=0.006)
        k.box("blue", 2 * hw, 0.032, 0.035, 0, straight, -THICK / 2, bevel=0.006, under=0.006)
        k.pipe("blue", [(hw * 0.98 * math.cos(a), straight + hw * 0.98 * math.sin(a), -THICK / 2) for a in (math.pi * i / 16 for i in range(17))], 0.018, n=6)
        k.box("wood", 2 * hw + 0.3, 0.05, THICK + 0.18, 0, -0.045, 0.0, bevel=0.012, under=0.008, r=0.02)
        if herbs:
            for i, kind in enumerate(("bushy", "tall", "broad")):
                food.herb(k, (i - 1) * hw * 0.62, 0.045, 0.005, kind, s=0.95, ry=i * 40, band=("blue", "tape", "blue")[i])


def dado(k, length, skip=None):
    """Tiles up to the height of a counter, a blue row on top and a wooden rail."""
    with k.light(0):
        if not skip:
            k.box("floorGrout", length, 0.8, 0.004, length / 2, 0.0, 0.001, bevel=0, tone=0.95)
    tiles(k, length, 0.08, 3, stripe=2)
    k.box("blue", length, 0.08, 0.035, length / 2, 0, 0.017, bevel=0.01)
    k.box("wood", length, 0.045, 0.06, length / 2, 0.8, 0.03, bevel=0.012, under=0.01)


def left_wall(k, room, high):
    d = room["maxZ"] - room["minZ"]
    # Runs from the front to the back, facing the room.
    with k.at(room["minX"], 0, room["maxZ"], ry=90):
        at = lambda z: room["maxZ"] - z  # noqa: E731
        holes = [(at(3.07), 0.52, 0.55, 1.16), (at(-3.2), 0.52, 0.55, 1.16)]
        pierced(k, d, high, holes)
        rim(k, d + 0.02, high, -0.02)
        dado(k, d)
        for h in holes:
            window(k, *h)
        # A shelf of copper above the space next to the fridge.
        with k.at(at(-4.55), 0, 0):
            shelf(k, 0.95, 0, 1.75, 0.0, d=0.26)
            food.pot(k, "copper", -0.24, 0.14, 1.795, r=0.12, h=0.16, fill="darkSteel")
            food.pot(k, "copper", 0.1, 0.14, 1.795, r=0.1, h=0.12, fill="darkSteel")
            food.jar(k, "mustard", 0.34, 0.14, 1.795, r=0.06, h=0.14)


def right_wall(k, room, high, door):
    d = room["maxZ"] - room["minZ"]
    a, b = door["z"] - door["width"] / 2, door["z"] + door["width"] / 2
    with k.at(room["maxX"], 0, room["minZ"], ry=-90):
        # x runs from the back to the front here.
        u, v = a - room["minZ"], b - room["minZ"]
        with k.light(0.15):
            slab(k, 0, u, 0, high)
            slab(k, u, v, door["height"], high)
            slab(k, v, d, 0, high)
        rim(k, d + 0.02, high, 0)
        dado(k, u - 0.08)
        with k.at(v + 0.08):
            dado(k, d - v - 0.08)
        # The frame, on both sides of the wall.
        for z in (-THICK - 0.03, -0.01):
            for x in (u, v):
                k.box("blue", 0.1, door["height"] + 0.06, 0.05, x, 0, z + 0.02, bevel=0.012)
            k.box("blue", v - u + 0.1, 0.1, 0.05, (u + v) / 2, door["height"], z + 0.02, bevel=0.012, under=0.01)
        k.box("wood", v - u, 0.012, THICK + 0.06, (u + v) / 2, -0.004, -THICK / 2, bevel=0.004)
        # A lamp over the door, outside.
        with k.at((u + v) / 2, door["height"] + 0.32, -THICK - 0.02, ry=180):
            k.pipe("brass", [(0, 0, 0), (0, 0.05, 0.1), (0, 0.02, 0.18)], 0.01, n=8)
            k.lathe("blue", [(0.1, -0.06), (0.095, -0.03), (0.04, 0.0), (0.02, 0.03)], n=20, z=0.18, crease=60)
            k.ball("lampLight", 0.045, 0, -0.045, 0.18, n=12, m=8)
        # Aprons on hooks, and a shelf of herbs.
        with k.at(v + 1.6, 0, 0):
            k.box("wood", 1.5, 0.09, 0.03, 0, 1.68, 0.015, bevel=0.008, under=0.008)
            for i in range(4):
                x = (i - 1.5) * 0.38
                k.pipe("brass", [(x, 1.72, 0.03), (x, 1.72, 0.07), (x, 1.75, 0.085)], 0.008, n=8)
                if i < 3:
                    apron(k, x, 1.7, 0.06, ("blue", "cream", "tape")[i])
        with k.at(v + 7.6, 0, 0):
            menu(k)
        with k.at(v + 4.4, 0, 0):
            shelf(k, 1.6, 0, 1.5, 0.0)
            for i, kind in enumerate(("bushy", "broad", "tall", "bushy")):
                food.herb(k, (i - 1.5) * 0.36, 0.14, 1.545, kind, ry=i * 60)
    door_leaf(k, room, door, b)


def menu(k):
    """The menu on a slate: three plates with their price, and TODAY in chalk."""
    w, h, y = 1.5, 1.15, 1.18
    k.box("wood", w, h, 0.045, 0, y, 0.022, bevel=0.012, under=0.012)
    k.box("navy", w - 0.14, h - 0.14, 0.02, 0, y + 0.07, 0.045, bevel=0)
    z = 0.058
    chalk(k, "TODAY", 0, y + h - 0.32, 0.15, z, "cream", 0.009)
    k.box("mustard", 0.56, 0.01, 0.004, 0, y + h - 0.37, z, bevel=0)
    for i, (color, wide) in enumerate((("tomato", 0.5), ("basil", 0.38), ("mustard", 0.45))):
        row = y + 0.58 - i * 0.19
        with k.at(-0.5, row, z - 0.004, rx=90):
            k.cylinder("plate", 0.062, 0.006, n=20, bevel=0.002)
            k.cylinder(color, 0.036, 0.016, n=14, bevel=0.008)
        for j, part in enumerate((1.0, 0.62)):
            k.box("cream", wide * part, 0.013, 0.004, -0.38 + wide * part / 2, row + 0.018 - 0.045 * j, z, bevel=0, tone=1 - 0.25 * j)
        dots = 3 - i % 2
        for j in range(dots):
            with k.at(0.36 + j * 0.07, row, z - 0.002, rx=90):
                k.cylinder("mustard", 0.02, 0.005, n=10, bevel=0.001)
    # Chalks on the ledge.
    k.box("wood", w * 0.5, 0.02, 0.06, 0, y - 0.02, 0.06, bevel=0.005)
    for i, color in enumerate(("cream", "tomato", "cream")):
        with k.at(-0.12 + i * 0.11, y + 0.008, 0.07, rz=90):
            k.cylinder(color, 0.008, 0.07, n=8, bevel=0.002)


def chalk(k, text, x, y, size, z, color, r):
    """A word in tubes, centred on x."""
    gap = 0.26
    width = (sum(LETTERS[c][0] + gap for c in text) - gap) * size
    at = x - width / 2
    for c in text:
        wide, strokes = LETTERS[c]
        for stroke in strokes:
            k.pipe(color, [(at + px * size, y + py * size, z) for px, py in stroke], r, n=5)
        at += (wide + gap) * size


def apron(k, x, y, z, color):
    shape = [(-0.045, 0), (0.045, 0), (0.075, -0.14), (0.15, -0.22), (0.16, -0.6), (-0.16, -0.6), (-0.15, -0.22), (-0.075, -0.14)]
    points = [(x + px, y + py, z + 0.02 * math.sin(px * 30)) for px, py in shape]
    points.append((x, y - 0.35, z + 0.02))
    front = [(8, (i + 1) % 8, i) for i in range(8)]
    k.add(color, points, front + [f[::-1] for f in front], crease=80)
    pocket = [(x + px, y + py, z + 0.026) for px, py in ((-0.075, -0.45), (0.075, -0.45), (0.075, -0.33), (-0.075, -0.33))]
    k.add("cream" if color != "cream" else "blue", pocket, [(0, 1, 2, 3)])


def door_leaf(k, room, door, b):
    """A swing door with a porthole, open towards the patio."""
    w, h = door["width"] - 0.08, door["height"] - 0.04
    with k.at(room["maxX"] + THICK + 0.02, 0.02, b - 0.02, ry=-80):
        # Folded back against the patio side of the wall: nobody walks into it.
        k.box("blueDeep", w, h, 0.055, w / 2, 0, 0, bevel=0.012, under=0.01, r=0.012)
        for s, turn in ((1, 0), (-1, 180)):
            with k.at(w / 2, 0, 0, ry=turn):
                with k.at(0, h * 0.72, 0.0275, rx=90):
                    k.lathe("brass", [(0.24, 0), (0.24, 0.012), (0.228, 0.02), (0.205, 0.02), (0.2, 0.008)], n=36, crease=50)
                    k.lathe("sky", [(0.2, 0.008), (0.001, 0.012)], n=36, crease=80, caps=(False, False))
                panel(k, "steel", w - 0.06, 0.26, 0, 0.03, 0.0275, out=0.006, bevel=0.002, r=0.01)
                with k.at(s * (w / 2 - 0.12), h * 0.45, 0.0275, rz=90):
                    handle(k, 0.3, 0, 0, 0, r=0.013)


# Letters drawn with one stroke, like bent tubes: 1 high, y up.
def bend(cx, cy, rx, ry, a, b, n=10):
    return [(cx + rx * math.cos(t), cy + ry * math.sin(t)) for t in (math.radians(a + (b - a) * i / n) for i in range(n + 1))]


LETTERS = {
    "O": (0.62, [bend(0.31, 0.5, 0.31, 0.5, 90, 450, 26)]),
    "R": (0.54, [[(0, 0), (0, 1), (0.24, 1), *bend(0.24, 0.74, 0.28, 0.26, 90, -90)[1:], (0.0, 0.48)], [(0.26, 0.48), (0.54, 0)]]),
    "D": (0.58, [[(0, 0), (0, 1), (0.18, 1), *bend(0.18, 0.5, 0.4, 0.5, 90, -90, 14)[1:], (0, 0)]]),
    "E": (0.46, [[(0.46, 1), (0, 1), (0, 0), (0.46, 0)], [(0, 0.5), (0.38, 0.5)]]),
    "T": (0.56, [[(0.28, 0), (0.28, 1)], [(0, 1), (0.56, 1)]]),
    "A": (0.6, [[(0, 0), (0.3, 1), (0.6, 0)], [(0.11, 0.36), (0.49, 0.36)]]),
    "Y": (0.56, [[(0.28, 0), (0.28, 0.46)], [(0, 1), (0.28, 0.46), (0.56, 1)]]),
    "U": (0.56, [[(0, 1), (0, 0.29), *bend(0.28, 0.29, 0.28, 0.29, 180, 360)[1:], (0.56, 1)]]),
    "P": (0.52, [[(0, 0), (0, 1), (0.24, 1), *bend(0.24, 0.72, 0.28, 0.28, 90, -90)[1:], (0, 0.44)]]),
}


def fillet(path, r=0.09, n=5):
    """Round the sharp corners of a stroke, as a glass tube is bent."""
    out = [path[0]]
    for a, b, c in zip(path, path[1:], path[2:], strict=False):
        p, q, s = (np.array(v, float) for v in (a, b, c))
        u, v = p - q, s - q
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        if (u @ v) / (lu * lv) < -0.75:
            out.append(b)
            continue
        cut = min(r, lu / 2, lv / 2)
        start, end = q + u / lu * cut, q + v / lv * cut
        for i in range(n + 1):
            t = i / n
            out.append(tuple(start * (1 - t) ** 2 + 2 * q * t * (1 - t) + end * t * t))
    return [*out, path[-1]]


def sign(k):
    """ORDER UP in light tubes next to a cloche, on a blue enamel plate standing on the hood."""
    size, gap, space = 0.4, 0.3, 0.42
    text = "ORDER UP"
    width = sum(space if c == " " else LETTERS[c][0] + gap for c in text) * size - gap * size
    icon = 0.86
    w, h = icon + width + 0.42, 0.82
    y0 = 0.1
    for x in (-w * 0.32, w * 0.32):
        k.pipe("brass", [(x, -0.06, 0), (x, y0 + 0.1, 0)], 0.024, n=12)
        k.pipe("brass", [(x, -0.03, -0.05), (x, y0 + 0.3, -0.05)], 0.014, n=8)
    with k.at(0, y0 + h / 2, 0, rx=90):
        with k.light(0.4):
            k.prism("brass", rounded_rect(w + 0.05, h + 0.05, 0.27, 8), 0.07, bevel=0.018, under=0.014, y=-0.035, seg=2)
            k.prism("blue", rounded_rect(w - 0.03, h - 0.03, 0.24, 8), 0.02, bevel=0.008, y=0.03)
    front = 0.052
    # The cloche of the tab icon.
    with k.at(-w / 2 + 0.22 + icon / 2 - 0.1, y0 + 0.2, front):
        dome = [(0.27 * math.cos(a), 0.09 + 0.27 * math.sin(a)) for a in (math.pi * i / 20 for i in range(21))]
        relief(k, "cream", dome, 0.045)
        relief(k, "mustard", capsule(0.0, 0.03, 0.66, 0.075), 0.05)
        relief(k, "cream", [(0.05 * math.cos(a), 0.4 + 0.05 * math.sin(a)) for a in (2 * math.pi * i / 16 for i in range(16))], 0.045)
        shine = [*bend(0, 0.09, 0.21, 0.21, 165, 118, 6)]
        k.pipe("tape", [(x, y, 0.047) for x, y in shine], 0.011, n=6)
    x = -w / 2 + 0.22 + icon
    for c in text:
        if c == " ":
            x += space * size
            continue
        wide, strokes = LETTERS[c]
        for stroke in strokes:
            closed = c == "O"
            # A closed outline starts halfway up its first side, so that both ends meet in line.
            if not closed and math.dist(stroke[0], stroke[-1]) < 1e-6:
                half = (0.0, 0.5)
                stroke = [half, *stroke[1:-1], (0.0, 0.0), half]
            stroke = stroke if closed else fillet(stroke)
            path = [(x + px * size, y0 + h / 2 + (py - 0.5) * size, front + 0.022) for px, py in (stroke[:-1] if closed else stroke)]
            k.pipe("lampLight", path, 0.027, n=10, closed=closed)
            if not closed:
                for end in (path[0], path[-1]):
                    k.ball("lampLight", 0.027, *end, n=10, m=6)
        x += (wide + gap) * size


def capsule(cx, cy, w, h, n=8):
    r = h / 2
    right = bend(cx + w / 2 - r, cy, r, r, -90, 90, n)
    return right + bend(cx - w / 2 + r, cy, r, r, 90, 270, n)


def relief(k, color, outline, out):
    """A flat shape standing out of z = 0; the outline turns counter-clockwise."""
    with k.at(0, 0, 0, rx=90):
        k.prism(color, [(x, -y) for x, y in outline][::-1], out, bevel=0.012, seg=2)
