"""Out of the back door: a wooden deck, a coffee cart, a table, lights on a string."""

import math

from kit import food
from kit.furniture import handle, panel

from .service import chair, cup, round_table


def build(stage):
    k = stage.kit("kitchen")
    p, t = stage.layout["PATIO"], stage.layout["COFFEE_TABLE"]
    exit_z = stage.layout["DOOR"]["z"]
    x0 = p["minX"] + 0.2
    with k.group("deck"):
        deck(k, x0, p)
    with k.group("coffee-table"), k.at(t["x"], 0, t["z"]):
        round_table(k, stage.layout["COFFEE_TABLE_RADIUS"], 0.9)
        cup(k, 0.2, 0.1, 0.9, turn=30)
        cup(k, -0.12, -0.22, 0.9, turn=200)
        cup(k, -0.2, 0.16, 0.9, turn=120)
        food.plates(k, 0.1, -0.16, 0.9, count=1, r=0.12, rim="blue")
        food.croissant(k, 0.1, -0.2, 0.912, ry=30, s=0.7)
    with k.group("patio"):
        for dz, turn in ((0.95, 215), (-0.95, 325)):
            with k.at(t["x"] + 0.82, 0, t["z"] + dz, ry=turn):
                chair(k)
        # Planters on the three open sides; a gap where cooks come and go.
        for i in range(3):
            with k.at(x0 + 0.85 + i * 1.42, 0, p["maxZ"] - 0.17, ry=180):
                planter(k, 1.2, i)
        for i, z in enumerate((p["maxZ"] - 0.9, p["minZ"] + 0.9)):
            with k.at(p["maxX"] - 0.17, 0, z, ry=-90):
                planter(k, 1.2, i + 3)
        with k.at(x0 + 0.85, 0, p["minZ"] + 0.17):
            planter(k, 1.2, 5)
        lights(k, x0, p, exit_z)
    with k.group("cart"), k.at(t["x"] - 0.15, 0, p["minZ"] + 0.5):
        cart(k)


def deck(k, x0, p):
    w, d = p["maxX"] - p["minX"], p["maxZ"] - p["minZ"]
    k.box("woodDark", p["maxX"] - x0, 0.17, d, (x0 + p["maxX"]) / 2, -0.2, (p["minZ"] + p["maxZ"]) / 2, bevel=0, r=0.02)
    boards = round(d / 0.25)
    each = d / boards
    for i in range(boards):
        z = p["minZ"] + (i + 0.5) * each
        cut = (0.36, 0.62, 0.48)[i % 3] * (p["maxX"] - x0)
        for a, b in ((x0, x0 + cut), (x0 + cut, p["maxX"])):
            tone = 1 - 0.05 * ((i * 7 + (a > x0) * 3) % 4)
            # Cut in two along x: more points for the baked shade.
            k.box("patio", b - a - 0.008, 0.035, each - 0.01, (a + b) / 2, -0.035, z, bevel=0.006, r=0.006, under=0, tone=tone)


def planter(k, w, seed):
    h, d = 0.36, 0.3
    k.box("blue", w, h, d, 0, 0.03, 0, bevel=0.012, r=0.03, under=0.012)
    k.box("enamel", w + 0.024, 0.035, d + 0.024, 0, h, 0, bevel=0.01, r=0.036, under=0.008)
    for s in (-1, 1):
        k.box("brass", 0.05, 0.035, d - 0.04, s * (w / 2 - 0.1), 0, 0, bevel=0.006)
    k.box("coffee", w - 0.06, 0.01, d - 0.06, 0, h + 0.03, 0, bevel=0, r=0.02)
    kinds = ("bushy", "tall", "broad", "bushy")
    for i in range(4):
        with k.at((i - 1.5) * w * 0.235, h - 0.1, 0.02 * (i % 2), s=1.12, ry=i * 70 + seed * 40):
            plant(k, kinds[(i + seed) % 4], i + seed)


def plant(k, kind, seed):
    """What grows out of a herb pot, without the pot."""
    y = 0.1
    if kind == "tall":
        for i in range(16):
            a = i * 137.5
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            k.leaf("leaf", 0.26 + 0.05 * (i % 3), 0.026, 0.04 * c, y, 0.04 * s, ry=90 - a, lift=76 - 4 * (i % 5), curl=40, tone=0.8 + 0.06 * (i % 4))
        return
    k.ball("leaf", 0.075, 0, y + 0.05, 0, n=8, m=5, tone=0.6)
    for i in range(20):
        t = i / 20
        a = i * 137.5 + seed * 30
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        out = 0.085 * math.sqrt(t)
        with k.at(out * c, y + 0.13 - 0.09 * t, out * s):
            food.petal(k, 0.085, 0.07, 90 - a, 48 - 42 * t, tone=0.8 + 0.06 * (i % 4), color="basil" if i % 3 else "leaf")
    if kind == "broad":
        for i in range(7):
            a = i * 2.4 + seed
            top = (0.07 * math.cos(a), y + 0.17 + 0.02 * (i % 3), 0.07 * math.sin(a))
            k.pipe("leaf", [(top[0] * 0.5, y + 0.08, top[2] * 0.5), top], 0.0035, n=4)
            with k.at(*top):
                for n in range(5):
                    food.petal(k, 0.028, 0.022, n * 72, 15, color="cream")
                k.ball("mustard", 0.01, 0, 0.005, 0, n=7, m=4)


def lights(k, x0, p, z):
    """Four posts, two sagging cables, warm bulbs."""
    posts = [(p["maxX"] - 0.17, p["minZ"] + 0.17), (p["maxX"] - 0.17, p["maxZ"] - 0.17)]
    high = 2.5
    for x, pz in posts:
        k.box("wood", 0.08, high, 0.08, x, 0, pz, bevel=0.012)
        k.box("blue", 0.1, 0.05, 0.1, x, high, pz, bevel=0.012, under=0.01)
    for x, pz in posts:
        a, b = (x0, high + 0.1, z + (0.95 if pz > z else -0.95)), (x, high - 0.05, pz)
        n = 16
        path = []
        for i in range(n + 1):
            t = i / n
            path.append(tuple(q + (r - q) * t for q, r in zip(a, b, strict=True)))
            path[-1] = (path[-1][0], path[-1][1] - 0.42 * math.sin(math.pi * t), path[-1][2])
        k.pipe("navy", path, 0.007, n=6)
        for i in range(1, n, 2):
            bx, by, bz = path[i]
            k.cylinder("navy", 0.017, 0.035, bx, by - 0.035, bz, n=10, bevel=0.004)
            k.lathe("lampLight", [(0.001, -0.115), (0.022, -0.105), (0.035, -0.08), (0.03, -0.055), (0.016, -0.035)], n=12, x=bx, y=by, z=bz, crease=80)


def cart(k):
    """A coffee cart with a striped awning, its counter towards the cooks."""
    w, d, h = 1.7, 0.6, 0.9
    k.box("blue", w, h - 0.28, d, 0, 0.2, 0, bevel=0, r=0.05, under=0.015)
    for i in range(3):
        panel(k, "enamel", w / 3 - 0.07, 0.42, (i - 1) * (w / 3 - 0.02), 0.28, d / 2, out=0.014, bevel=0.005, r=0.03)
    cup_relief(k, 0, 0.36, d / 2 + 0.014)
    k.box("wood", w + 0.1, 0.05, d + 0.1, 0, h - 0.08, 0, bevel=0.014, r=0.05, under=0.01, seg=2)
    y = h - 0.03
    for x in (-0.55, 0.55):
        for s in (-1, 1):
            with k.at(x, 0.2, s * (d / 2 + 0.03), rx=90 * s):
                k.lathe("navy", [(0.2, -0.02), (0.205, 0.0), (0.2, 0.02), (0.165, 0.02), (0.16, 0.0)], n=30, crease=50)
                k.lathe("navy", [(0.16, 0.0), (0.165, -0.02), (0.2, -0.02)], n=30, crease=50, caps=(False, False))
                k.cylinder("brass", 0.035, 0.04, 0, -0.015, 0, n=16, bevel=0.008)
                for q in range(8):
                    a = math.pi * q / 4
                    k.pipe("brass", [(0.03 * math.cos(a), 0, 0.03 * math.sin(a)), (0.165 * math.cos(a), 0, 0.165 * math.sin(a))], 0.007, n=6)
    espresso(k, -0.28, -0.04, y)
    grinder(k, 0.36, -0.06, y)
    for i in range(6):
        cup(k, 0.58 + 0.1 * (i % 2), -0.16 + 0.12 * (i // 2), y, turn=40, saucer=False, fill="enamel")
    food.jar(k, "coffee", 0.52, 0.2, y, r=0.05, h=0.12)
    # Awning on two posts.
    top = 2.05
    for s in (-1, 1):
        k.pipe("brass", [(s * (w / 2 - 0.06), y, -d / 2 + 0.05), (s * (w / 2 - 0.06), top + 0.2, -d / 2 + 0.05)], 0.018, n=12)
        k.pipe("brass", [(s * (w / 2 - 0.06), top - 0.25, -d / 2 + 0.05), (s * (w / 2 - 0.06), top, d / 2 + 0.18)], 0.01, n=8)
    stripes, wide = 10, (w + 0.16) / 10
    slope = [(-d / 2, top + 0.24), (-d / 2 + 0.2, top + 0.2), (d / 2 - 0.05, top + 0.1), (d / 2 + 0.2, top)]
    for i in range(stripes):
        xa = -w / 2 - 0.08 + i * wide
        color = "blue" if i % 2 else "cream"
        points = [(x, py, pz) for x in (xa, xa + wide) for pz, py in slope]
        n = len(slope)
        up = [(q, q + 1, q + 1 + n, q + n) for q in range(n - 1)]
        k.add(color, points, up + [f[::-1] for f in up], crease=70)
        # The round flap in front.
        flap = [(xa, top), (xa + wide, top)] + [(xa + wide / 2 + wide / 2 * math.cos(a), top - 0.1 - wide / 2 * math.sin(a)) for a in (math.pi * q / 8 for q in range(9))]
        z = d / 2 + 0.2
        face = (0, *range(10, 1, -1), 1)
        k.add(color, [(px, py, z) for px, py in flap], [face])
        k.add(color, [(px, py, z - 0.006) for px, py in flap], [face[::-1]])


def cup_relief(k, x, y, z):
    """A cup and its steam on the middle panel."""
    with k.at(x, y, z):
        for i in range(3):
            k.pipe("blue", [((i - 1) * 0.04 + 0.01 * math.sin(q * 1.4), 0.15 + q * 0.018, 0.004) for q in range(6)], 0.006, n=6)
        shape = [(-0.08, 0.13), (-0.07, 0.05), (-0.04, 0.02), (0.04, 0.02), (0.07, 0.05), (0.08, 0.13)]
        k.add("blue", [(px, py, 0.006) for px, py in shape], [tuple(range(6))])
        k.pipe("blue", [(0.075, 0.11, 0.006), (0.115, 0.105, 0.006), (0.11, 0.065, 0.006), (0.068, 0.055, 0.006)], 0.007, n=6)


def espresso(k, x, z, y):
    """A two-group machine: brass eagle dome would be too much, so a low steel body."""
    with k.at(x, y, z):
        k.box("steel", 0.72, 0.05, 0.4, 0, 0.02, 0, bevel=0.012, r=0.03)
        for sx in (-1, 1):
            for sz in (-1, 1):
                k.cylinder("darkSteel", 0.02, 0.025, sx * 0.3, 0, sz * 0.15, n=12, bevel=0.004)
        k.box("blue", 0.7, 0.3, 0.2, 0, 0.06, -0.09, bevel=0, r=0.03)
        k.box("blue", 0.72, 0.15, 0.38, 0, 0.3, 0.0, bevel=0.03, r=0.05, under=0.012, seg=3)
        k.box("brass", 0.724, 0.014, 0.384, 0, 0.33, 0, bevel=0.004, r=0.05, under=0.004)
        k.pipe("brass", [(-0.33, 0.49, 0.15), (0.33, 0.49, 0.15)], 0.007, n=8)
        k.pipe("brass", [(-0.33, 0.49, -0.15), (0.33, 0.49, -0.15)], 0.007, n=8)
        for sx in (-0.33, 0, 0.33):
            for sz in (-0.15, 0.15):
                k.pipe("brass", [(sx, 0.44, sz), (sx, 0.49, sz)], 0.006, n=6)
        for i in range(5):
            cup(k, (i - 2) * 0.125, 0.0, 0.45, turn=50, saucer=False, fill="enamel")
        for s in (-1, 1):
            cx = s * 0.16
            k.cylinder("steel", 0.045, 0.05, cx, 0.26, 0.11, n=20, bevel=0.006)
            k.lathe("steel", [(0.03, 0.225), (0.042, 0.235), (0.042, 0.262)], n=20, x=cx, z=0.11, crease=50)
            k.pipe("woodDark", [(cx, 0.245, 0.145), (cx, 0.24, 0.27)], [0.012, 0.018], n=10)
            cup(k, cx, 0.11, 0.07, turn=60, saucer=False)
            k.pipe("steel", [(s * 0.32, 0.31, 0.15), (s * 0.34, 0.24, 0.19), (s * 0.33, 0.13, 0.19)], 0.007, n=8)
            with k.at(s * 0.27, 0.385, 0.19, rx=90):
                k.cylinder("woodDark", 0.024, 0.03, n=16, bevel=0.007)
        with k.at(0, 0.385, 0.188, rx=90):
            k.cylinder("brass", 0.04, 0.014, n=22, bevel=0.004)
            k.cylinder("cream", 0.033, 0.003, 0, 0.0135, 0, n=22, bevel=0.001)
            with k.at(0, 0.0165, 0, ry=40):
                k.box("tomato", 0.004, 0.0015, 0.026, 0, 0, -0.008, bevel=0)
        k.box("darkSteel", 0.6, 0.008, 0.14, 0, 0.066, 0.115, bevel=0.002, r=0.01)


def grinder(k, x, z, y):
    with k.at(x, y, z):
        k.box("steel", 0.16, 0.22, 0.2, 0, 0, 0, bevel=0.025, r=0.04, seg=2)
        k.lathe("coffee", [(0.03, 0.22), (0.035, 0.24), (0.075, 0.33), (0.08, 0.38)], n=20, crease=60, tone=0.9)
        k.cylinder("blue", 0.085, 0.022, 0, 0.378, 0, n=20, bevel=0.007)
        k.box("darkSteel", 0.05, 0.03, 0.05, 0, 0.14, 0.11, bevel=0.007)
        handle(k, 0.06, 0, 0.09, 0.1, "steel", r=0.006, out=0.03)
