"""The pass, where the plates go out, and the guests' side in front of it."""

import math

import numpy as np
from kit import food
from kit.furniture import HEIGHT, handle, hollow, plinth
from kit.shapes import ellipse, rounded_rect

# Same as RAIL_Y and RAIL_Z in packages/web/src/scene/kitchen.ts.
RAIL_Y = 2.45
RAIL_OUT = 0.1


def build(stage):
    k = stage.kit("kitchen")
    p = stage.layout["PASS"]
    with k.at(0, 0, p["z"]):
        with k.group("pass"):
            counter(k, p["maxX"] - p["minX"], p["depth"])
            gantry(stage, k, p["maxX"] - p["minX"])
            on_top(stage, k)
    for i, x in enumerate(stage.layout["STOOL_XS"]):
        with k.group("stool" if i == 0 else "stools"), k.at(x, 0, stage.layout["STOOL_Z"], ry=i * 25):
            stool(k)
    for i, t in enumerate(stage.layout["TABLES"]):
        with k.group("table" if i == 0 else "tables"), k.at(t["x"], 0, t["z"], ry=-12 + 30 * i):
            table(k, i)


def counter(k, w, d):
    """Fluted in front, round at both ends, open shelves on the cooks' side."""
    r, bd = 0.28, d - 0.12
    front, half = bd / 2, w / 2 - 0.06
    # The path of the front, from the back left corner to the back right one.
    path = [(-half, -front), (-half, front - r)]
    path += [(-half + r - r * math.cos(a), front - r + r * math.sin(a)) for a in (math.pi / 2 * i / 8 for i in range(1, 9))]
    path += [(half - r + r * math.sin(a), front - r + r * math.cos(a)) for a in (math.pi / 2 * i / 8 for i in range(9))]
    path += [(half, -front)]
    p = np.array(path)
    steps = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    flutes = round(steps[-1] / 0.115)
    around = []
    for i in range(flutes * 3):
        s = steps[-1] * (i + 0.5) / (flutes * 3)
        x, z = np.interp(s, steps, p[:, 0]), np.interp(s, steps, p[:, 1])
        ahead = np.interp(s + 0.01, steps, p[:, 0]) - np.interp(s - 0.01, steps, p[:, 0]), np.interp(s + 0.01, steps, p[:, 1]) - np.interp(s - 0.01, steps, p[:, 1])
        n = np.array([-ahead[1], ahead[0]]) / (math.hypot(*ahead) or 1)
        out = 0.026 * math.sin(math.pi * ((i % 3) + 0.5) / 3)
        around.append((x + n[0] * out, z + n[1] * out))
    low, high = 0.12, HEIGHT - 0.075
    n = len(around)
    points = [(x, y, z) for y in (low, high) for x, z in around]
    faces = [(q * n + i, q * n + i + 1, (q + 1) * n + i + 1, (q + 1) * n + i) for q in range(1) for i in range(n - 1)]
    k.add("blue", points, faces, crease=70)

    def slab(color, grow, y, h, bevel, **more):
        o = [(x, z) for x, z in rounded_rect(w + grow, d + grow, 0.32, 7)]
        k.prism(color, o, h, bevel=bevel, under=bevel * 0.6, y=y, **more)

    k.prism("navy", rounded_rect(w - 0.26, bd - 0.1, 0.2, 5), 0.13, bevel=0)
    k.prism("brass", rounded_rect(w - 0.04, d - 0.04, 0.3, 7), 0.024, bevel=0.006, under=0.006, y=0.118)
    slab("brass", -0.02, HEIGHT - 0.086, 0.026, 0.006)
    slab("counterTop", 0.0, HEIGHT - 0.062, 0.062, 0.02, seg=3)
    # The foot rail.
    y, z = 0.2, d / 2 + 0.12
    k.pipe("brass", [(-w / 2 + 0.5, y, z), (w / 2 - 0.5, y, z)], 0.022, n=14)
    for i in range(8):
        x = (i - 3.5) * (w - 1.2) / 7
        k.pipe("brass", [(x, 0.0, z), (x, y, z)], 0.014, n=10)
        k.cylinder("brass", 0.035, 0.012, x, 0, z, n=14, bevel=0.004)
        k.ball("brass", 0.03, x, y, z, n=12, m=8)
    # Behind the round ends.
    for s in (-1, 1):
        k.box("counter", 0.36, HEIGHT - 0.19, 0.04, s * (half - 0.16), 0.12, -front + 0.03, bevel=0.006)
    # Cooks' side: five open shelves with plates ready to go.
    each = (w - 0.7) / 5
    with k.at(0, 0, 0, ry=180):
        for i in range(5):
            x = (i - 2) * each
            hollow(k, each, HEIGHT - 0.19, bd - 0.08, x, 0.12, 0.04, inside=(each - 0.16, 0.56, 0.4), color="counter", lining="enamel")
            k.box("steel", each - 0.17, 0.018, 0.36, x, 0.47, front - 0.2, bevel=0.004)
            for j in range(4):
                px = x + (j - 1.5) * 0.56
                what = (i * 2 + j) % 4
                if what < 2:
                    food.plates(k, px, front - 0.2, 0.232 if what else 0.488, count=4, r=0.16, rim="blue", n=14)
                elif what == 2:
                    for q in range(3):
                        food.bowl(k, "enamel", px, front - 0.2, 0.488 + q * 0.03, r=0.12, h=0.085, n=18)
                else:
                    food.pot(k, "copper", px, front - 0.2, 0.232, r=0.12, h=0.15, fill="darkSteel")


def gantry(stage, k, w):
    """Brass posts, the steel rail for the tickets, and heat lamps behind it."""
    top = RAIL_Y + 0.17
    for x in (-w / 2 + 0.32, -w / 6, w / 6, w / 2 - 0.32):
        k.lathe("brass", [(0.07, 0), (0.07, 0.01), (0.045, 0.024), (0.026, 0.05), (0.022, 0.09)], n=18, x=x, y=HEIGHT - 0.002, crease=50)
        k.pipe("brass", [(x, HEIGHT + 0.05, 0), (x, top, 0)], 0.022, n=14)
        k.ball("brass", 0.036, x, top + 0.012, 0, n=14, m=8)
        for y in (HEIGHT + 0.75,):
            k.lathe("brass", [(0.022, -0.02), (0.031, -0.008), (0.031, 0.008), (0.022, 0.02)], n=14, x=x, y=y, crease=70, caps=(False, False))
        k.pipe("brass", [(x, top - 0.03, -0.13), (x, top - 0.03, 0.0), (x, RAIL_Y + 0.02, RAIL_OUT)], 0.012, n=8)
    k.pipe("brass", [(-w / 2 + 0.1, top, 0), (w / 2 - 0.1, top, 0)], 0.024, n=14)
    k.pipe("brass", [(-w / 2 + 0.25, top - 0.03, -0.13), (w / 2 - 0.25, top - 0.03, -0.13)], 0.014, n=10)
    for s in (-1, 1):
        k.ball("brass", 0.038, s * (w / 2 - 0.1), top, 0, n=14, m=10)
        k.ball("brass", 0.022, s * (w / 2 - 0.25), top - 0.03, -0.13, n=12, m=8)
    # The ticket rail: a steel channel with a blue edge.
    k.box("steel", w - 0.4, 0.06, 0.05, 0, RAIL_Y - 0.018, RAIL_OUT, bevel=0.012, under=0.012, r=0.012)
    k.box("blue", w - 0.44, 0.022, 0.006, 0, RAIL_Y + 0.002, RAIL_OUT + 0.024, bevel=0.002)
    for i in range(7):
        stage.place(k, "heat-lamp", (i - 3) * 1.87, top - 0.03, -0.13, role="heat-lamp")


def on_top(stage, k):
    y = HEIGHT
    # The service bell on its own stand.
    with k.fine():
        k.cylinder("darkSteel", 0.155, 0.022, 0, y, 0, n=32, bevel=0.007)
        k.lathe("brass", [(0.158, 0.0), (0.168, 0.005), (0.158, 0.012)], n=32, y=y, crease=60, caps=(False, False))
    k.cylinder("darkSteel", 0.03, 0.04, 0, y + 0.02, 0, n=14, bevel=0.004)
    stage.place(k, "bell-dome", 0, y, 0, role="bell")
    stage.place(k, "bell-button", 0, y, 0, role="bell-button")
    # The spike with the tickets already served.
    with k.at(0.42, y, 0.08), k.fine():
        k.cylinder("blue", 0.1, 0.024, n=26, bevel=0.008)
        k.lathe("steel", [(0.006, 0.02), (0.0045, 0.2), (0.0005, 0.23)], n=8, crease=60)
        for i in range(4):
            stage.place(k, "spike-ticket", 0, 0.034 + i * 0.013, 0, ry=(i * 53) % 90 - 40, role="spike-ticket")
    printer(k, -0.62, 0.06, y)
    # Clean plates, and dishes waiting for a guest.
    for x in (-1.4, 1.4):
        stage.place(k, "plate", x, y, -0.02, role="plate")
    cloche(k, 1.95, 0.12, y)
    burger(k, -2.8, 0.14, y)
    spaghetti(k, 2.8, 0.14, y)
    fried_egg(k, -4.2, 0.14, y)
    pancakes(k, 4.2, 0.14, y)
    food.plates(k, 5.6, 0.1, y, count=9, r=0.17, rim="blue")
    food.plates(k, 5.97, 0.12, y, count=6, r=0.17, rim="blue")
    cutlery(k, -5.6, 0.12, y)
    food.herb(k, -6.35, 0.08, y, "bushy", s=1.2)
    food.herb(k, 6.5, 0.08, y, "broad", s=1.15)


def printer(k, x, z, y):
    """The printer the orders come out of."""
    with k.at(x, y, z, ry=-8):
        side = [(0.12, 0), (0.12, 0.05), (0.07, 0.13), (-0.08, 0.15), (-0.12, 0.13), (-0.12, 0)]
        rings = []
        for px, s in ((-0.115, 0.94), (-0.105, 1.0), (0.105, 1.0), (0.115, 0.94)):
            rings.append([(px, q * s + 0.075 * (1 - s), pz * s) for pz, q in side])
        n = len(side)
        points = [p for r in rings for p in r]
        faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(3) for j in range(n)]
        faces += [tuple(range(n - 1, -1, -1)), tuple(range(3 * n, 4 * n))]
        faces = [f[::-1] for f in faces]
        k.add("blue", points, faces, [1e-3] * n + [1] * n + [1e-3] * n + [1, 1], crease=48)
        # Paper feeding out over the front.
        paper = [(0.085, 0.112), (0.1, 0.14), (0.13, 0.16), (0.17, 0.158), (0.2, 0.135)]
        pts = [(px, q, pz) for pz, q in paper for px in (-0.07, 0.07)]
        up = [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(paper) - 1)]
        k.add("cream", pts, up + [f[::-1] for f in up], crease=80)
        lines = [(0.128, 0.1595), (0.14, 0.1615), (0.155, 0.1605), (0.167, 0.16)]
        for i, (pz, q) in enumerate(lines):
            k.add("ticketInk", [(-0.05, q + 0.001, pz), (0.05 - 0.03 * (i % 2), q + 0.001, pz), (0.05 - 0.03 * (i % 2), q + 0.001, pz + 0.006), (-0.05, q + 0.001, pz + 0.006)], [(3, 2, 1, 0)])
        k.ball("basil", 0.009, 0.075, 0.137, 0.03, n=8, m=5)
        k.box("navy", 0.17, 0.006, 0.02, 0, 0.127, 0.066, bevel=0.002)


def cloche(k, x, z, y):
    with k.at(x, y, z), k.fine():
        food.plates(k, count=1, r=0.24, rim="blue", n=36)
        k.lathe("steel", [(0.195, 0.022), (0.2, 0.026), (0.196, 0.034), (0.188, 0.06), (0.165, 0.11), (0.12, 0.15), (0.06, 0.172), (0.001, 0.177)], n=36, crease=60)
        k.lathe("brass", [(0.012, 0.172), (0.01, 0.19), (0.022, 0.198), (0.026, 0.212), (0.018, 0.226), (0.001, 0.23)], n=18, crease=60)


def burger(k, x, z, y):
    with k.at(x, y, z):
        food.plates(k, count=1, r=0.19, rim="blue", n=32)
        with k.at(-0.04, 0.012, -0.01):
            k.lathe("bun", [(0.068, 0), (0.078, 0.01), (0.076, 0.026)], n=22, crease=60)
            wave = [(0.09 + 0.008 * math.sin(6 * a), a) for a in (2 * math.pi * i / 36 for i in range(36))]
            k.prism("basil", [(r * math.cos(a), r * math.sin(a)) for r, a in wave], 0.01, bevel=0.003, y=0.026)
            k.cylinder("tomato", 0.074, 0.013, 0, 0.036, 0, n=22, bevel=0.005)
            k.cylinder("meat", 0.082, 0.028, 0, 0.048, 0, n=22, bevel=0.01)
            with k.at(0, 0.0755, 0, ry=20):
                k.box("mustard", 0.135, 0.006, 0.135, bevel=0.002)
            k.lathe("bun", [(0.076, 0.081), (0.083, 0.09), (0.08, 0.108), (0.062, 0.13), (0.034, 0.142), (0.001, 0.145)], n=24, crease=80)
            for i in range(12):
                a, r = i * 137.5, 0.058 * math.sqrt((i + 0.5) / 14)
                k.ball("cream", 0.0055, r * math.cos(a), 0.1425 - 4.6 * r * r * 1.1, r * math.sin(a), n=6, m=4, sy=0.7)
        for i in range(12):
            with k.at(0.105 + 0.018 * (i % 3 - 1), 0.02 + 0.011 * (i // 4), 0.02 + 0.016 * (i % 4 - 1.5), ry=65 + (i * 47) % 50):
                k.box("mustard", 0.012, 0.012, 0.075, bevel=0.002, tone=0.9 + 0.05 * (i % 3))


def spaghetti(k, x, z, y):
    with k.at(x, y, z):
        food.plates(k, count=1, r=0.19, rim="blue", n=32)
        for i in range(8):
            r = 0.03 + 0.009 * i
            path = [((r + 0.006 * math.sin(3 * a + i)) * math.cos(a), 0.022 + 0.05 * (1 - (r / 0.12) ** 1.5) + 0.006 * math.sin(4 * a + i * 2), (r + 0.006 * math.sin(3 * a + i)) * math.sin(a)) for a in (2 * math.pi * q / 14 for q in range(14))]
            k.pipe("mustard", path[::-1], 0.0095, n=6, closed=True, tone=0.92 + 0.04 * (i % 3))
        k.ball("tomato", 0.05, 0, 0.066, 0, n=16, m=8, sy=0.55, lump=0.12, seed=2)
        for i in range(3):
            k.ball("meat", 0.021, 0.026 * math.cos(i * 2.1), 0.092, 0.026 * math.sin(i * 2.1), n=10, m=6)
        for i in range(3):
            with k.at(0.0, 0.11, 0.0):
                food.petal(k, 0.045, 0.034, i * 120 + 20, 20, color="basil")


def fried_egg(k, x, z, y):
    with k.at(x, y, z):
        food.plates(k, count=1, r=0.19, rim="blue", n=32)
        for i, (px, pz) in enumerate(((-0.05, -0.02), (0.04, 0.035))):
            shape = [((0.062 + 0.008 * math.sin(3 * a + i)) * math.cos(a), (0.055 + 0.007 * math.cos(2 * a + i)) * math.sin(a)) for a in (2 * math.pi * q / 24 for q in range(24))]
            k.prism("cream", shape, 0.012, bevel=0.005, y=0.011, x=px, z=pz)
            k.ball("mustard", 0.024, px, 0.022, pz, n=16, m=7, sy=0.62)
        for i in range(3):
            with k.at(0.06, 0.018, -0.06 + i * 0.022, ry=20 + 6 * i):
                k.box("tomato", 0.12, 0.007, 0.016, bevel=0.003, tone=0.9)
        food.petal(k, 0.06, 0.04, -120, 15, color="basil")


def pancakes(k, x, z, y):
    with k.at(x, y, z):
        food.plates(k, count=1, r=0.19, rim="blue", n=32)
        for i in range(5):
            dx, dz = 0.007 * math.cos(i * 2.2), 0.007 * math.sin(i * 2.2)
            k.lathe("bun", [(0.082, 0.0), (0.095, 0.005), (0.096, 0.013), (0.086, 0.019), (0.001, 0.0195)], n=26, x=dx, y=0.012 + i * 0.0185, z=dz, crease=80, tone=(1, 0.93)[i % 2])
        top = 0.012 + 5 * 0.0185
        syrup = [((0.07 + 0.014 * math.sin(5 * a)) * math.cos(a), (0.07 + 0.014 * math.sin(5 * a)) * math.sin(a)) for a in (2 * math.pi * q / 40 for q in range(40))]
        k.prism("broth", syrup, 0.006, bevel=0.003, y=top, tone=0.9)
        with k.at(0.0, top + 0.005, 0.0, ry=25):
            k.box("cream", 0.04, 0.018, 0.04, bevel=0.004)
        for i in range(5):
            a = 3.4 + i * 0.35
            k.ball("tape", 0.014, 0.128 * math.cos(a), 0.03, 0.128 * math.sin(a), n=10, m=6)


def cutlery(k, x, z, y):
    """Forks and knives standing in an enamel pot, napkins beside it."""
    with k.at(x, y, z):
        k.lathe("enamel", [(0.052, 0), (0.058, 0.005), (0.062, 0.12)], n=22, crease=60)
        k.lathe("blue", [(0.062, 0.12), (0.066, 0.126), (0.062, 0.132), (0.055, 0.128), (0.054, 0.08), (0.001, 0.08)], n=22, crease=60, caps=(False, False))
        for i in range(7):
            with k.at(0.026 * math.cos(i * 2.4), 0.06, 0.026 * math.sin(i * 2.4), ry=-i * 137, rz=-5):
                k.box("steel", 0.011, 0.13, 0.004, bevel=0.0015)
                k.box("steel", 0.021, 0.06, 0.004, 0, 0.125, 0, bevel=0.0015, r=0.0015)
        for i in range(7):
            k.box("cream" if i % 3 else "tape", 0.16, 0.007, 0.16, 0.2, i * 0.0075, 0, bevel=0.002, r=0.006)


def stool(k):
    h = 0.68
    k.lathe("brass", [(0.17, 0), (0.172, 0.01), (0.12, 0.024), (0.04, 0.04), (0.024, 0.07)], n=26, crease=50)
    k.pipe("brass", [(0, 0.05, 0), (0, h - 0.05, 0)], 0.022, n=14)
    ring = [(0.13 * math.cos(a), 0.24, 0.13 * math.sin(a)) for a in (2 * math.pi * i / 18 for i in range(18))]
    k.pipe("brass", ring[::-1], 0.011, n=8, closed=True)
    for i in range(3):
        a = 2 * math.pi * i / 3
        k.pipe("brass", [(0.02 * math.cos(a), 0.24, 0.02 * math.sin(a)), (0.13 * math.cos(a), 0.24, 0.13 * math.sin(a))], 0.008, n=8)
    k.lathe("brass", [(0.06, h - 0.06), (0.17, h - 0.035), (0.19, h - 0.03), (0.192, h - 0.012), (0.18, h - 0.008)], n=28, crease=50)
    with k.fine():
        k.lathe("blue", [(0.178, h - 0.012), (0.196, h + 0.004), (0.2, h + 0.026), (0.188, h + 0.048), (0.14, h + 0.06), (0.001, h + 0.054)], n=28, crease=80)
        k.lathe("cream", [(0.2, h + 0.022), (0.206, h + 0.027), (0.2, h + 0.032)], n=28, crease=80, caps=(False, False))
    k.ball("cream", 0.014, 0, h + 0.054, 0, n=10, m=6, sy=0.5)


def chair(k):
    """Bent wood, a round blue seat."""
    h = 0.46
    k.lathe("wood", [(0.185, h - 0.03), (0.2, h - 0.026), (0.202, h - 0.004), (0.19, h + 0.002)], n=26, crease=60)
    k.lathe("blue", [(0.176, h - 0.002), (0.184, h + 0.014), (0.16, h + 0.026), (0.001, h + 0.022)], n=26, crease=80)
    for sx in (-1, 1):
        k.pipe("wood", [(sx * 0.12, h - 0.02, 0.12), (sx * 0.15, 0.0, 0.17)], [0.017, 0.013], n=10)
        k.pipe("wood", [(sx * 0.13, h - 0.02, -0.11), (sx * 0.15, 0.0, -0.19)], [0.017, 0.013], n=10)
    hoop = [(0.115 * math.cos(a), 0.2, 0.115 * math.sin(a)) for a in (2 * math.pi * i / 14 for i in range(14))]
    k.pipe("wood", [(x * 1.16, y, z * 1.2 - 0.005) for x, y, z in hoop][::-1], 0.009, n=8, closed=True)

    def back(w, top, r):
        path = [(-w, h - 0.02, -0.13), (-w * 1.04, h + 0.2, -0.17)]
        path += [(-w * 1.04 * math.cos(a), h + 0.2 + (top - 0.2) * math.sin(a), -0.17 - 0.06 * math.sin(a)) for a in (math.pi * i / 9 for i in range(1, 9))]
        path += [(w * 1.04, h + 0.2, -0.17), (w, h - 0.02, -0.13)]
        k.pipe("wood", path, r, n=10)

    back(0.165, 0.42, 0.015)
    back(0.09, 0.32, 0.011)


def round_table(k, r, h, stem="brass"):
    k.lathe(stem, [(0.24, 0), (0.243, 0.01), (0.17, 0.028), (0.05, 0.05), (0.03, 0.1), (0.027, h - 0.12), (0.06, h - 0.06), (0.12, h - 0.045)], n=28, crease=50)
    k.lathe("blue", [(r - 0.02, h - 0.045), (r, h - 0.04), (r + 0.003, h - 0.022), (r, h - 0.005), (r - 0.01, h - 0.001)], n=44, crease=60)
    k.lathe("enamel", [(r - 0.01, h - 0.001), (r * 0.5, h), (0.001, h)], n=44, crease=60, caps=(False, False))


def cup(k, x, z, y, turn=0.0, saucer=True, fill="coffee"):
    with k.at(x, y, z, ry=turn):
        base = 0.0
        if saucer:
            food.plates(k, count=1, r=0.08, rim="blue", n=22)
            base = 0.012
        k.lathe("enamel", [(0.024, base), (0.028, base + 0.004), (0.042, base + 0.03), (0.045, base + 0.062)], n=20, crease=60)
        k.lathe("blue", [(0.045, base + 0.062), (0.0465, base + 0.065), (0.043, base + 0.067), (0.041, base + 0.055)], n=20, crease=80, caps=(False, False))
        k.lathe(fill, [(0.042, base + 0.054), (0.001, base + 0.055)], n=20, crease=80, caps=(False, False))
        k.pipe("enamel", [(0.042, base + 0.05, 0), (0.063, base + 0.05, 0), (0.068, base + 0.035, 0), (0.056, base + 0.02, 0), (0.037, base + 0.02, 0)], 0.0055, n=8)


def table(k, i):
    h = 0.74
    round_table(k, 0.46, h)
    for turn in ((90, -90), (60, -120))[i]:
        a = math.radians(turn)
        with k.at(0.66 * math.sin(a), 0, 0.66 * math.cos(a), ry=turn + 180):
            chair(k)
    # A flower in a bottle, cups and a menu.
    with k.at(0, h, 0):
        k.lathe("tape", [(0.03, 0), (0.036, 0.006), (0.036, 0.06), (0.014, 0.09), (0.013, 0.12), (0.017, 0.124)], n=16, crease=60)
        for j in range(3):
            q = j * 2.2
            top = (0.05 * math.cos(q), 0.22 + 0.03 * j, 0.05 * math.sin(q))
            k.pipe("leaf", [(0, 0.1, 0), (top[0] * 0.4, 0.17, top[2] * 0.4), top], 0.004, n=5)
            with k.at(*top):
                for n in range(6):
                    food.petal(k, 0.034, 0.024, n * 60, 18, color="cream")
                k.ball("mustard", 0.013, 0, 0.006, 0, n=8, m=5)
    cup(k, 0.24, 0.12, h, turn=-40)
    cup(k, -0.25, -0.08, h, turn=150)
    with k.at(0.03, h, 0.27, ry=12):
        k.box("cream", 0.15, 0.004, 0.2, bevel=0.001, r=0.004)
        k.box("blue", 0.11, 0.0008, 0.03, 0, 0.004, -0.07, bevel=0)
        for n in range(4):
            k.box("inkSoft", 0.1 - 0.02 * (n % 2), 0.0008, 0.005, 0, 0.004, -0.025 + n * 0.025, bevel=0)
