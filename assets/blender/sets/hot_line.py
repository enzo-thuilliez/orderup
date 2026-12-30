"""Along the back wall: fridge, bread oven, three ranges under the hood, cold prep, plate rack."""

import math

from kit import food
from kit.furniture import (
    GRATE,
    HEIGHT,
    arch,
    arch_outline,
    arched_front,
    burner,
    cabinet,
    handle,
    hearth,
    hollow,
    knob,
    log,
    log_pile,
    panel,
    plinth,
    shelf,
    towel,
    worktop,
)
from kit.shapes import SOFT, ellipse, rounded_rect

from .moving import FRIDGE_DOOR, OVEN_DOOR, rest

RANGE_WIDTH = 1.28


def cutting(stage, k, station, what, w=0.62):
    """A board as its cook sees it: +x on its left, +z ahead. Returns where the knife comes down."""
    top = 0.035
    k.box("cream", w, top, 0.4, 0, 0, 0, bevel=0.009, r=0.04, under=0.004)
    k.box("blue", w - 0.12, 0.0012, 0.012, 0, top, 0.155, bevel=0)
    x, z = -0.03, -0.035
    if what == "carrot":
        # Its thick end is cut first; the rest is under the left hand.
        k.pipe("carrot", [(x + 0.012, top + 0.031, z), (x + 0.1, top + 0.03, z), (x + 0.2, top + 0.024, z), (x + 0.25, top + 0.017, z)], [0.032, 0.031, 0.022, 0.006], n=12)
    else:
        k.pipe("leaf", [(x + 0.012, top + 0.031, z), (x + 0.2, top + 0.031, z), (x + 0.23, top + 0.03, z), (x + 0.245, top + 0.03, z)], [0.032, 0.031, 0.024, 0.008], n=12)
    for n, (dx, dz, lean) in enumerate(((-0.022, 0.0, 74), (-0.05, 0.004, 62), (-0.095, -0.004, 0), (-0.13, 0.03, 0), (-0.15, -0.03, 0), (-0.19, 0.012, 0))):
        if x + dx < -w / 2 + 0.05:
            continue
        with k.at(x + dx, top + 0.03 * math.sin(math.radians(lean)) + 0.0005, z + dz, rz=lean):
            if what == "carrot":
                food.carrot_slice(k, r=0.031)
            else:
                k.cylinder("leaf", 0.031, 0.01, n=14, bevel=0.002)
                k.cylinder("cucumber", 0.026, 0.0015, 0, 0.0095, 0, n=14, bevel=0.0004)
    rest(stage, k, "knife", station, -w / 2 + 0.12, top + 0.016, -0.12, ry=82, rz=90)
    return x, top, z


def hob(stage, k, station, color, fill):
    """A pot on a small stove, the ladle in it. Returns the height of the bottom of the pot."""
    k.box("enamel", 0.27, 0.032, 0.27, bevel=0.009, r=0.035)
    k.box("blue", 0.274, 0.008, 0.274, 0, 0.004, 0, bevel=0.002, r=0.037)
    k.cylinder("darkSteel", 0.062, 0.008, 0, 0.031, 0, n=18, bevel=0.003)
    stage.place(k, "flame", 0, 0.036, 0, role="flame")
    for turn in (45, 135):
        with k.at(0, 0.03, 0, ry=turn):
            k.box("darkSteel", 0.2, 0.026, 0.011, bevel=0.003)
    bottom = 0.057
    food.pot(k, color, 0, 0, bottom, r=0.115, h=0.13, ry=0, fill=fill)
    # Leaning on the rim, on the cook's right.
    rest(stage, k, "ladle", station, -0.045, bottom + 0.322, -0.045, ry=35, rx=-80)
    return bottom

def build(stage):
    k = stage.kit("kitchen")
    bc, xs = stage.layout["BACK_COUNTER"], stage.layout["ISLAND_XS"]
    z, depth = bc["z"], bc["depth"]
    wall = stage.layout["ROOM"]["minZ"] - z
    with k.at(0, 0, z):
        with k.group("fridge"), k.at(bc["minX"] + 0.47, 0, 0.02):
            fridge(stage, k, depth)
        with k.group("bread"), k.at(xs[0]):
            bread(stage, k, depth)
        for i, x in enumerate(xs[1:4]):
            with k.group(f"range{i}"), k.at(x):
                stove(stage, k, depth, i)
        with k.group("cold"), k.at(xs[4]):
            cold(stage, k, depth, wall)
        with k.group("rack"), k.at(bc["maxX"] - 0.42):
            rack(k, depth)
        # Cabinets in the gaps, one worktop for each run between two tall things.
        half = RANGE_WIDTH / 2
        left, right = bc["minX"] + 0.94, bc["maxX"] - 0.84
        runs = [(left, xs[1] - half)] + [(a + half, b - half) for a, b in ((xs[1], xs[2]), (xs[2], xs[3]))]
        runs.append((xs[3] + half, right))
        with k.group("counters"):
            for n, (a, b) in enumerate(runs):
                worktop(k, b - a - 0.012, depth, "counterTop", (a + b) / 2)
                # Dark behind the joints between the cabinets.
                k.box("navy", b - a - 0.03, HEIGHT - 0.2, 0.02, (a + b) / 2, 0.1, depth / 2 - 0.5, bevel=0)
                if n == 0:
                    wood_store(k, xs[0], depth)
                    pieces = [(a, xs[0] - 0.5), (xs[0] + 0.5, b)]
                elif n == 3:
                    larder(k, xs[4], depth)
                    pieces = [(a, xs[4] - 0.55), (xs[4] + 0.55, b)]
                else:
                    pieces = [(a, b)]
                for c, e in pieces:
                    cabinet(k, e - c - 0.012, depth - 0.06, (c + e) / 2, -0.03, doors=max(1, round((e - c) / 0.55)))
        with k.group("counters"):
            between(k, runs[1], 0)
            between(k, runs[2], 1)
        with k.group("hood"):
            hood(k, wall, xs[2], 7.9)


def between(k, run, i):
    """What stands on the counter between two ranges."""
    x = sum(run) / 2
    with k.at(x, HEIGHT, -0.28):
        k.box("wood", 0.62, 0.02, 0.2, 0, 0, 0, bevel=0.006, r=0.03)
        if i == 0:
            for j, (c, h) in enumerate((("mustard", 0.3), ("leaf", 0.27), ("tomato", 0.24))):
                food.bottle(k, c, -0.21 + j * 0.105, 0, 0.02, r=0.043, h=h)
            for j, c in enumerate(("carrot", "cream")):
                food.jar(k, c, 0.12 + j * 0.13, 0, 0.02, h=0.12)
        else:
            crock(k, -0.18, 0, 0.02)
            for j, c in enumerate(("tomato", "mustard")):
                food.jar(k, c, 0.03 + j * 0.13, 0, 0.02, h=0.12)
    with k.at(x, HEIGHT, 0.2):
        if i == 0:
            food.lemon(k, -0.12, 0.02, ry=20)
            food.lemon(k, 0.0, 0.08, ry=-50)
            food.tomato(k, 0.16, 0.0)
        else:
            food.plates(k, 0.05, 0.02, count=6, r=0.15, rim="blue")


def wood_store(k, x, depth):
    """Under the bread oven: an arched hole full of logs."""
    front = depth / 2 - 0.06
    plinth(k, 1.0, depth - 0.06, x, -0.03)
    with k.light(0.4):
        arched_front(k, "counter", 1.0, HEIGHT - 0.15, 0.38, 0.3, x, 0.09, front, bottom=0.06)
    with k.at(x):
        arch(k, "brass", 0.38, 0.3, 0.022, 0.15, front - 0.01, 0.022)
        for tone, a, b in ((0.8, 0, 0.5), (0.55, 0.5, 1)):
            arch_points = arch_outline(0.38, 0.3)
            n = len(arch_points)
            points = [(px, 0.15 + py, front - 0.35 * q) for q in (a, b) for px, py in arch_points]
            k.add("coffee", points, [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)], crease=60, tone=tone)
        k.box("wood", 0.76, 0.012, 0.36, 0, 0.141, front - 0.18, bevel=0.002)
        k.box("coffee", 0.8, 0.62, 0.02, 0, 0.15, front - 0.37, bevel=0, tone=0.5)
        log_pile(k, 0.74, 0.36, 0.062, 0, 0.154, front - 0.03)


def larder(k, x, depth):
    """Open shelves with crates and enamel bowls."""
    front = depth / 2 - 0.06
    with k.at(x):
        plinth(k, 1.1, depth - 0.06, 0, -0.03)
        hollow(k, 1.1, HEIGHT - 0.15, depth - 0.06, 0, 0.09, -0.03, inside=(0.94, 0.66, 0.46), color="counter", lining="wood")
        k.box("wood", 0.94, 0.022, 0.42, 0, 0.47, front - 0.23, bevel=0.004)
        z = front - 0.22
        food.crate(k, 0.44, 0.36, 0.15, -0.23, z, 0.165)
        food.heap(lambda px, pz, y, n: k.ball("wood", 0.043, -0.23 + px, y + 0.03, z + pz, n=10, m=6, sx=1.25, sy=0.85, lump=0.15, seed=n, tone=0.9), 0.36, 0.28, 0.26, 12, 0.05)
        food.crate(k, 0.44, 0.36, 0.15, 0.24, z, 0.165)
        food.heap(lambda px, pz, y, n: food.tomato(k, 0.24 + px, z + pz, y, r=0.05, seed=n), 0.36, 0.28, 0.24, 11, 0.06)
        for n in range(3):
            food.bowl(k, "enamel", -0.26, z, 0.492 + n * 0.035, r=0.14, h=0.1)
        food.pot(k, "copper", 0.05, z, 0.492, r=0.11, h=0.17, fill="darkSteel")
        food.loaf(k, 0.31, z, 0.492, ry=70)


def crock(k, x, z, y):
    """Wooden spoons in an enamel jar."""
    with k.at(x, y, z):
        k.lathe("enamel", [(0.058, 0), (0.064, 0.006), (0.066, 0.12)], n=20, crease=60)
        k.lathe("blue", [(0.066, 0.12), (0.07, 0.126), (0.066, 0.133), (0.058, 0.128), (0.056, 0.07), (0.001, 0.07)], n=20, crease=60, caps=(False, False))
        for i, (color, turn, lean) in enumerate((("wood", 10, 14), ("woodDark", 130, 12), ("wood", 250, 16), ("steel", 70, 9))):
            with k.at(0, 0.03, 0, ry=turn, rx=lean):
                k.pipe(color, [(0, 0, 0), (0, 0.22, 0)], 0.008, n=8)
                k.ball(color, 0.034, 0, 0.255, 0, n=10, m=6, sy=1.3, sz=0.35)


def stove(stage, k, depth, i):
    """A white enamel range with blue edges and a brass rail."""
    w, front = RANGE_WIDTH, depth / 2
    plinth(k, w, depth)
    hollow(k, w - 0.012, 0.6, depth - 0.03, 0, 0.1, -0.015, inside=(0.74, 0.4, 0.62), at=(0, 0.0), color="enamel", lining="darkSteel", r=0.03)  # fmt: skip
    # In the oven: light at the back, a rack and bread.
    inner = front - 0.03
    panel(k, "flame", 0.6, 0.26, 0, 0.27, inner - 0.615, out=0.006, bevel=0.002, r=0.04)
    for q in range(6):
        k.pipe("steel", [(-0.36, 0.33, inner - 0.08 - q * 0.09), (0.36, 0.33, inner - 0.08 - q * 0.09)], 0.005, n=6)
    food.loaf(k, -0.14, inner - 0.3, 0.335, ry=80)
    food.loaf(k, 0.15, inner - 0.3, 0.335, ry=95)
    stage.place(k, "oven-door", 0, 0.15, inner + 0.002, station=6 + i, role="oven-door")
    # Controls between two blue lines, under the steel top.
    k.box("enamel", w - 0.012, 0.17, depth - 0.03, 0, 0.705, -0.015, bevel=0, r=0.02)
    for y in (0.7, 0.872):
        k.box("blue", w + 0.002, 0.016, depth - 0.016, 0, y, -0.015, bevel=0.005, r=0.022, under=0.005)
    for j in range(5):
        knob(k, (j - 2) * 0.2, 0.79, inner, r=0.03, color="blue" if j != 2 else "tomato", turn=(20, -50, 0, 75, -15)[j])
    k.box("steel", w, 0.062, depth, 0, HEIGHT - 0.062, 0, bevel=0.014, r=0.03, under=0.008, seg=2)
    k.box("steel", w - 0.02, 0.12, 0.035, 0, HEIGHT - 0.01, -front + 0.02, bevel=0.01)
    k.pipe("brass", [(-w / 2 + 0.03, 0.905, front + 0.05), (w / 2 - 0.03, 0.905, front + 0.05)], 0.015, n=12)
    for s in (-1, 1):
        k.ball("brass", 0.022, s * (w / 2 - 0.03), 0.905, front + 0.05, n=12, m=8)
        k.pipe("brass", [(s * (w / 2 - 0.08), 0.905, front - 0.02), (s * (w / 2 - 0.08), 0.905, front + 0.05)], 0.01, n=8)

    if i != 1:
        towel(k, 0.36 if i == 0 else -0.36, 0.905, front + 0.05, long=0.34)

    top = HEIGHT + GRATE
    a, b, c = 0.32, -0.25, 0.26
    if i < 2:
        for x in (-a, a):
            for z in (b, c):
                burner(k, x, z)
                stage.place(k, "flame", x, HEIGHT + 0.02, z, role="flame")
        px = a
        stage.place(k, "pan", px, top, c, station=6 + i, role="pan")
        bites(stage, k, px, top, c, 6 + i)
    if i < 2:
        # In front what the cook uses, on its left and on its right; behind, what simmers alone.
        food.pot(k, ("copper", "enamel")[i], -a, c, top, r=0.15, h=0.13, ry=20, grip=("brass", "blue")[i])
        stage.place(k, "pot-lid", -a, top + 0.13, c, station=6 + i, role="lid")
    if i == 0:
        food.bowl(k, "enamel", a, b, top, r=0.12, h=0.13, fill="tomato")
        food.pot(k, "copper", -a, b, top, r=0.14, h=0.22, ry=-20, fill="broth")
    elif i == 1:
        food.pot(k, "enamel", a, b, top, r=0.16, h=0.27, ry=-15, grip="blue", fill="carrot")
        food.pot(k, "copper", -a, b, top, r=0.13, h=0.18, ry=60, fill="tomato")
    else:
        griddle(stage, k)
    stage.station(6 + i, "griddle" if i == 2 else "range", k, {})


def bites(stage, k, x, y, z, station):
    """Vegetables in a pan: each jumps on its own when it is tossed."""
    names = ("bite-carrot", "bite-mushroom", "bite-basil")
    for i in range(9):
        a = i * 2.4
        r = 0.095 * math.sqrt((i + 0.5) / 9)
        stage.place(k, names[i % 3], x + r * math.cos(a), y + 0.016 + 0.006 * (i % 2), z + r * math.sin(a), ry=i * 77 % 360, station=station, role="food")  # fmt: skip


def griddle(stage, k):
    """The third range: a hot plate with breakfast on it, and a fryer."""
    y = HEIGHT
    k.box("darkSteel", 0.74, 0.03, 0.78, -0.21, y - 0.004, 0.0, bevel=0.008, r=0.02)
    for s in (-1, 1):
        k.box("steel", 0.02, 0.07, 0.78, -0.21 + s * 0.37, y - 0.004, 0.0, bevel=0.006)
    k.box("steel", 0.76, 0.09, 0.02, -0.21, y - 0.004, -0.39, bevel=0.006)
    top = y + 0.026
    for j, (x, z) in enumerate(((-0.42, -0.2), (-0.24, -0.24), (-0.42, 0.02))):
        egg = [(q * (1 + 0.14 * math.sin(3 * a + j)) * math.cos(a), q * (1 + 0.12 * math.cos(2 * a + j)) * math.sin(a)) for q, a in ((0.075, 2 * math.pi * n / 18) for n in range(18))]
        k.prism("cream", egg, 0.012, bevel=0.005, y=top, x=x, z=z)
        k.ball("mustard", 0.027, x + 0.008, top + 0.012, z, n=14, m=6, sy=0.62)
    for j, (x, z) in enumerate(((-0.04, -0.24), (-0.05, -0.05), (-0.24, 0.0))):
        steak(k, x, z, top, ry=25 * j)
    for j in range(2):
        stage.place(k, "patty", -0.12 + j * 0.17, top, 0.2, ry=30 * j, station=8, role="patty")
    for j in range(3):
        k.ball("tomato", 0.03, -0.4 + j * 0.075, top + 0.016, 0.24, n=12, m=6, sy=0.6)
    # On the steel edge between the plate and the fryer, its handle towards the cook.
    rest(stage, k, "turner", 8, 0.17, top + 0.016, 0.38, ry=-14 + 180)
    # Fryer: a tank of oil and its two baskets.
    with k.at(0.4, y, 0.0):
        k.box("steel", 0.4, 0.035, 0.7, 0, -0.004, 0, bevel=0.008, r=0.02)
        k.box("broth", 0.33, 0.004, 0.6, 0, 0.0305, 0.0, bevel=0, r=0.02, tone=0.85)
        basket(k, 0, -0.17, 0.035)
        stage.place(k, "chip-basket", 0, 0.047, 0.12, station=8, role="basket")


def steak(k, x, z, y, ry=0.0):
    shape = [(0.075, 0.0), (0.066, 0.036), (0.03, 0.05), (-0.03, 0.042), (-0.07, 0.022), (-0.072, -0.016), (-0.04, -0.04), (0.02, -0.044), (0.06, -0.034)]
    with k.at(x, y, z, ry=ry):
        k.prism("meat", shape, 0.028, bevel=0.009, under=0.004)
        for i in (-0.036, 0, 0.036):
            k.box("coffee", 0.008, 0.002, 0.062, i, 0.0275, 0.0, bevel=0.0005)


def basket(k, x, z, y):
    """Chips in a wire basket, its handle towards the cook's right."""
    w, d, h = 0.27, 0.24, 0.085
    for q in (0.012, h):
        k.pipe("steel", [(x + px, y + q, z + pz) for px, pz in rounded_rect(w, d, 0.03, 2)][::-1], 0.005, n=6, closed=True)
    for i, (px, pz) in enumerate(rounded_rect(w, d, 0.03, 2)):
        k.pipe("steel", [(x + px, y + 0.012, z + pz), (x + px, y + h, z + pz)], 0.003, n=4, caps=False)
    for i in range(5):
        for s in (-1, 1):
            px = (i - 2) * 0.05
            k.pipe("steel", [(x + px, y + 0.012, z + s * d / 2), (x + px, y + h, z + s * d / 2)], 0.003, n=4, caps=False)
    for i in range(30):
        a = i * 137.5
        r = 0.095 * math.sqrt((i + 0.5) / 30)
        with k.at(x + 1.1 * r * math.cos(a), y + 0.045 + 0.022 * (i % 3), z + 0.95 * r * math.sin(a), ry=a, rx=(i * 37) % 50 - 25):
            k.box("mustard", 0.013, 0.013, 0.078, bevel=0.002, tone=0.9 + 0.05 * (i % 3))
    k.pipe("steel", [(x + w / 2, y + h, z), (x + w / 2 + 0.05, y + h + 0.05, z)], 0.007, n=8)
    k.pipe("blue", [(x + w / 2 + 0.045, y + h + 0.045, z), (x + w / 2 + 0.13, y + h + 0.1, z)], [0.012, 0.014], n=10)


def fridge(stage, k, depth):
    """A round-shouldered enamel fridge, freezer on top."""
    w, d = 0.92, 0.88
    z = -depth / 2 + d / 2 + 0.02
    front = z + d / 2
    k.box("navy", w - 0.1, 0.08, d - 0.1, 0, 0, z, bevel=0)
    hollow(k, w, 1.5, d, 0, 0.08, z, inside=(0.76, 1.28, 0.6), color="enamel", lining="enamel", r=0.06)
    with k.at(0, 1.58, z):
        # The rounded top.
        rings = []
        for i in range(6):
            a = math.pi / 2 * i / 5
            rings.append([(px, 0.42 + 0.14 * math.sin(a), pz) for px, pz in rounded_rect(w - 0.28 * (1 - math.cos(a)), d - 0.2 * (1 - math.cos(a)), 0.06, 2)])
        base = [(px, 0, pz) for px, pz in rounded_rect(w, d, 0.06, 2)]
        k.loft("enamel", [base, *rings], [1.0, SOFT, SOFT, SOFT, SOFT, SOFT], caps=(False, True))
        panel(k, "enamel", 0.84, 0.4, 0, 0.04, d / 2, out=0.075, bevel=0.028, r=0.07)
        panel(k, "blue", 0.3, 0.05, 0, 0.27, d / 2 + 0.072, out=0.008, bevel=0.003, r=0.024)
        with k.at(0.32, 0.16, d / 2 + 0.073, rz=90):
            handle(k, 0.18, 0, 0, 0, "brass", r=0.016, out=0.06)
    k.box("blue", w + 0.004, 0.018, d + 0.004, 0, 1.572, z, bevel=0.006, under=0.006, r=0.062)
    # Inside: a lamp and three full shelves.
    panel(k, "lampLight", 0.4, 0.05, 0, 1.28, front - 0.605, out=0.01, bevel=0.003, r=0.02)
    for i, y in enumerate((0.2, 0.56, 0.92)):
        k.box("steel", 0.75, 0.014, 0.5, 0, y, front - 0.34, bevel=0.003)
        with k.at(0, y + 0.014, front - 0.3):
            if i == 0:
                food.crate(k, 0.34, 0.34, 0.16, -0.18, 0)
                food.heap(lambda x, z, h, n: food.tomato(k, x - 0.18, z, h, seed=n), 0.26, 0.26, 0.06, 6, 0.06)
                food.lettuce(k, 0.14, 0.0, seed=2)
                food.lettuce(k, 0.27, -0.12, seed=5, r=0.09)
            elif i == 1:
                for j, c in enumerate(("cream", "mustard", "cream", "tomato", "cream")):
                    food.bottle(k, c, -0.28 + j * 0.14, 0.05 * (j % 2), 0, r=0.045, h=0.26, cap="blue")
            else:
                cheese(k, -0.17, 0)
                food.bowl(k, "enamel", 0.17, 0, 0, r=0.13, h=0.1, fill="basil")
    stage.place(k, "fridge-door", -0.42, 0.15, front + 0.002, station=5, role="fridge-door")
    # A basket of baguettes up there.
    with k.at(0, 2.145, z - 0.04):
        k.lathe("wood", [(0.17, 0), (0.2, 0.1), (0.21, 0.11), (0.19, 0.11), (0.17, 0.03), (0.001, 0.03)], n=18, crease=50)
        for i in range(5):
            with k.at((i - 2) * 0.055, 0.05, 0.03 * (i % 2), rz=(2 - i) * 9, rx=8 * (i % 2)):
                k.lathe("bun", [(0.012, 0), (0.032, 0.03), (0.036, 0.16), (0.033, 0.28), (0.014, 0.33), (0.001, 0.335)], n=10, crease=80, tone=0.86 + 0.05 * (i % 3))


def cheese(k, x, z, y=0.0, s=1.0):
    """A wheel with a slice missing."""
    with k.at(x, y, z, s=s):
        n = 18
        arc = [(0.13 * math.cos(a), 0.13 * math.sin(a)) for a in (math.radians(50 + 290 * i / n) for i in range(n + 1))]
        points = [(0, 0, 0), (0, 0.09, 0)]
        for px, pz in arc:
            points += [(px, 0, pz), (px, 0.09, pz)]
        faces, top = [], []
        for i in range(n):
            a, b = 2 + i * 2, 4 + i * 2
            faces.append((b, a, a + 1, b + 1))
            top += [(1, b + 1, a + 1), (0, a, b)]
        end = 2 + n * 2
        k.add("mustard", points, faces, crease=40, tone=0.86)
        k.add("mustard", points, [*top, (0, 1, 3, 2), (1, 0, end, end + 1)])


def bread(stage, k, depth):
    """A domed bread oven, tiled white and blue, with a fire inside."""
    y0 = HEIGHT
    with k.at(0, y0, -0.07):
        r, rz = 0.56, 0.46
        k.prism("steel", ellipse(r + 0.03, rz + 0.02, 40), 0.035, bevel=0.01)
        k.prism("blueDeep", ellipse(r + 0.005, rz + 0.005, 40), 0.08, bevel=0.01, y=0.034)
        dome_top = 0.11
        # The dome, open in front.
        rows, cols = 8, 40
        for color, a0, a1 in (("enamel", 0, 1), ("blue", 1, 2), ("enamel", 2, rows)):
            rings = []
            for i in range(a0, a1 + 1):
                a = math.radians(88 * i / rows)
                q = max(math.cos(a) ** 0.85, 0.03)
                rings.append([(px, dome_top + 0.56 * math.sin(a), pz) for px, pz in ellipse(r * q, rz * q, cols)])
            k.loft(color, rings, crease=60, caps=(False, a1 == rows))
        # The mouth stands out of the dome: an arch of bricks round a glowing hole.
        front = rz + 0.16
        arch(k, "blue", 0.25, 0.2, 0.075, dome_top - 0.002, front - 0.3, 0.3)
        hearth(k, 0.25, 0.2, 0, dome_top, front - 0.012, 0.105)
        # The fire is on both sides: the bread comes out in the middle.
        for x, tilt in ((-0.185, 12), (0.18, -10)):
            for h, turn in ((0.032, 0), (0.08, 14)):
                with k.at(x, dome_top + h, front - 0.05, ry=tilt + turn):
                    log(k, 0.026, 0.1)
        k.box("steel", 0.68, 0.022, 0.2, 0, dome_top - 0.014, front - 0.08, bevel=0.006, r=0.03)
        # The flue.
        k.lathe("copper", [(0.12, 0.64), (0.105, 0.675), (0.085, 0.7), (0.085, 1.05)], n=20, crease=50, caps=(False, False))
        k.lathe("brass", [(0.09, 0.86), (0.096, 0.87), (0.096, 0.89), (0.09, 0.9)], n=20, crease=50, caps=(False, False))
        k.lathe("copper", [(0.085, 1.05), (0.15, 1.07), (0.15, 1.08), (0.03, 1.16), (0.001, 1.165)], n=20, crease=50, caps=(False, False))
        # A thermometer.
        with k.at(0.0, 0.565, 0.265, rx=38):
            k.cylinder("brass", 0.045, 0.02, n=20, bevel=0.005)
            k.cylinder("cream", 0.036, 0.004, 0, 0.0195, 0, n=20, bevel=0.001)
            k.box("tomato", 0.006, 0.003, 0.028, 0.006, 0.023, -0.01, bevel=0)
    # Bread cooling on the side, a peel against the wall.
    with k.at(0.98, HEIGHT, 0.0):
        k.box("wood", 0.5, 0.025, 0.62, 0, 0, 0, bevel=0.008, r=0.04)
        food.loaf(k, -0.04, -0.17, 0.025, ry=8)
        food.loaf(k, 0.05, 0.05, 0.025, ry=-12)
        food.croissant(k, -0.12, 0.19, 0.025, ry=20, s=0.9)
        food.croissant(k, 0.1, 0.2, 0.025, ry=-30, s=0.9)
    # In the oven with a loaf on it: the cook pulls it out to have a look.
    stage.place(k, "peel", 0, y0 + 0.122, 0.36, station=5, role="peel")
    stage.station(5, "bakery", k, {})


def cold(stage, k, depth, wall):
    """The last bay: sauces and herbs under two shelves of jars."""
    y = HEIGHT
    # As the cook sees it, who faces the wall.
    with k.at(-0.06, y, 0.29, ry=180):
        cut = cutting(stage, k, 9, "carrot")
    with k.at(0.56, y, 0.29, ry=180):
        pot = hob(stage, k, 9, "enamel", "tomato")
    with k.at(-0.5, y, 0.3):
        food.tomato(k, 0.0, 0.0, 0)
        food.tomato(k, -0.12, 0.04, 0, r=0.055, seed=2)
        food.tomato(k, -0.05, -0.1, 0, r=0.05, seed=4)
    # Mortar and pestle.
    with k.at(0.5, y, -0.12):
        k.lathe("enamel", [(0.075, 0), (0.08, 0.01), (0.05, 0.035), (0.09, 0.07), (0.11, 0.13), (0.112, 0.14), (0.098, 0.14), (0.07, 0.08), (0.001, 0.06)], n=22, crease=50)
        k.lathe("basil", [(0.085, 0.105), (0.04, 0.115), (0.001, 0.117)], n=14, crease=80)
        with k.at(0.02, 0.09, 0, rz=-32):
            k.lathe("wood", [(0.02, 0), (0.028, 0.02), (0.014, 0.07), (0.016, 0.16), (0.02, 0.185), (0.001, 0.195)], n=12, crease=70)
    for i, (x, kind) in enumerate(((-1.05, "bushy"), (-0.42, "tall"), (0.92, "broad"))):
        food.herb(k, x, -0.3, y, kind, s=1.15, ry=i * 50)
    for x, c, h in ((-0.12, "mustard", 0.28), (0.02, "leaf", 0.25), (0.16, "tomato", 0.27)):
        food.bottle(k, c, x, -0.36, y, r=0.042, h=h)
    fill = ("carrot", "mustard", "leaf", "cream", "tomato", "coffee", "bun")
    for row, (sy, w) in enumerate(((1.62, 2.1), (2.08, 2.1))):
        shelf(k, w, -0.05, sy, wall, d=0.27, brackets=3)
        x, i = -0.05 - w / 2 + 0.13, row * 3
        while x < -0.05 + w / 2 - 0.1:
            if i % 5 == 3:
                food.bowl(k, "enamel", x + 0.06, wall + 0.14, sy + 0.045, r=0.1, h=0.08)
                food.bowl(k, "enamel", x + 0.06, wall + 0.14, sy + 0.08, r=0.1, h=0.08)
                x += 0.27
            else:
                tall = (0.15, 0.12, 0.17)[i % 3]
                food.jar(k, fill[i % 7], x, wall + 0.14, sy + 0.045, r=0.06, h=tall, cap="wood" if i % 2 else "blue")
                x += 0.16
            i += 1
    stage.station(9, "soup", k, {"cut": (-0.06 - cut[0], y + cut[1], 0.29 - cut[2]), "pot": (0.56, y + pot, 0.29)})


def rack(k, depth):
    """Clean plates on open steel shelves."""
    w, d, h = 0.8, 0.62, 2.15
    z = -depth / 2 + d / 2 + 0.03
    for sx in (-1, 1):
        for sz in (-1, 1):
            x0, z0 = sx * (w / 2 - 0.02), z + sz * (d / 2 - 0.02)
            k.pipe("steel", [(x0, 0.03, z0), (x0, h, z0)], 0.017, n=10)
            k.ball("brass", 0.024, x0, h, z0, n=12, m=6)
            k.cylinder("darkSteel", 0.024, 0.035, x0, 0, z0, n=12, bevel=0.006)
    for i, y in enumerate((0.22, 0.72, 1.18, 1.62, 2.02)):
        k.box("steel", w - 0.02, 0.028, d - 0.02, 0, y, z, bevel=0.007, r=0.015, under=0.005)
        with k.at(0, y + 0.028, z):
            if i == 0:
                food.pot(k, "steel", -0.17, 0, r=0.17, h=0.27, fill="darkSteel", grip="blue")
                food.pot(k, "copper", 0.2, 0.05, r=0.14, h=0.2, fill="darkSteel")
            elif i == 1:
                food.plates(k, -0.19, 0.05, count=9, r=0.165, rim="blue")
                food.plates(k, 0.19, 0.05, count=7, r=0.165, rim="blue")
            elif i == 2:
                for x in (-0.24, 0.0, 0.24):
                    for n in range(4):
                        food.bowl(k, "enamel", x, 0.08, n * 0.03, r=0.11, h=0.085, n=20)
            elif i == 3:
                for n in range(8):
                    glass(k, -0.27 + (n % 4) * 0.18, 0.13 - (n // 4) * 0.18)
            else:
                food.pot(k, "copper", -0.17, 0, r=0.16, h=0.17, fill="darkSteel")
                food.bowl(k, "steel", 0.2, 0, r=0.17, h=0.13, rim="steel")


def glass(k, x, z, y=0.0):
    k.lathe("tape", [(0.03, 0), (0.034, 0.004), (0.043, 0.12), (0.04, 0.12), (0.032, 0.012), (0.001, 0.012)], n=14, x=x, y=y, z=z, crease=50)


def hood(k, wall, cx, w):
    """Blue enamel with brass bands, pans and tools on its rail."""
    low, high = 2.06, 2.62
    back = wall + 0.01
    deep, shallow = 0.8, 0.42
    # From the side: a straight lip, a curve, a flat top.
    side = [(deep, low), (deep, low + 0.13)]
    for i in range(1, 7):
        t = i / 6
        side.append((deep + (shallow - deep) * (1 - (1 - t) ** 2), low + 0.13 + (high - low - 0.13) * t))
    soft = 0.03
    rings = []
    for x, d in ((-w / 2, soft), (-w / 2 + soft, 0), (w / 2 - soft, 0), (w / 2, soft)):
        rings.append([(cx + x, y - (d if i == len(side) - 1 else 0), back + q - d) for i, (q, y) in enumerate(side)] + [(cx + x, high - d, back), (cx + x, low, back)])
    n = len(rings[0])
    points = [p for r in rings for p in r]
    faces, weights = [], []
    for i in range(3):
        for j in range(n - 1):
            faces.append((i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1))
            weights.append(1.0 if i == 1 else SOFT)
    faces += [tuple(range(n)), tuple(range(4 * n - 1, 3 * n - 1, -1))]
    k.add("enamel", points, faces, weights + [1, 1], crease=40)
    k.box("blue", w + 0.012, 0.075, deep + 0.006, cx, low + 0.028, back + deep / 2, bevel=0)
    k.box("blue", w + 0.03, 0.045, shallow + 0.03, cx, high - 0.03, back + shallow / 2 + 0.008, bevel=0.012, under=0.012)
    for y, d, h in ((low - 0.006, deep, 0.03), (low + 0.108, deep, 0.026)):
        k.box("brass", w + 0.02, h, 0.022, cx, y, back + d, bevel=0.007, under=0.007)
        for s in (-1, 1):
            k.box("brass", 0.022, h, d, cx + s * w / 2, y, back + d / 2, bevel=0.007, under=0.007)
    # Ribs in brass follow the curve above each gap.
    for x in (-w / 2 + 0.03, -1.5, 1.5, w / 2 - 0.03):
        k.pipe("brass", [(cx + x, y, back + q + 0.002) for q, y in side[1:]], 0.013, n=8)
    # Filters and light underneath.
    k.box("steel", w - 0.12, 0.02, deep - 0.12, cx, low + 0.01, back + deep / 2, bevel=0)
    for i in range(24):
        k.box("darkSteel", 0.2, 0.012, deep - 0.3, cx + (i - 11.5) * 0.32, low + 0.002, back + deep / 2 - 0.05, bevel=0)
    for x in (-3, 0, 3):
        k.box("lampLight", 0.9, 0.02, 0.05, cx + x, low - 0.004, back + deep - 0.1, bevel=0.005, under=0.004)
    # The rail hangs under the hood: in front of it, pans would touch the hats of the cooks.
    y, z = low - 0.05, back + deep - 0.26
    k.pipe("brass", [(cx - w / 2 + 0.06, y, z), (cx + w / 2 - 0.06, y, z)], 0.014, n=12)
    for i in range(6):
        x = cx + (i - 2.5) * (w - 0.3) / 5
        k.pipe("brass", [(x, low + 0.01, z), (x, y, z)], 0.009, n=8)
    for s in (-1, 1):
        k.ball("brass", 0.024, cx + s * (w / 2 - 0.05), y, z, n=12, m=8)
    things = {
        -3.62: ("pan", 0.12), -3.28: ("pan", 0.15), -2.9: ("pan", 0.17), -2.56: "ladle", -2.4: "whisk",
        -1.75: ("pan", 0.13), -1.28: "skimmer", -1.1: "turner", -0.62: ("pan", 0.16), -0.24: ("pan", 0.13), 0.12: "ladle", 0.3: "skimmer",
        0.72: ("pan", 0.17), 1.25: "whisk", 1.75: ("pan", 0.14), 2.1: "turner", 2.28: "ladle", 2.72: ("pan", 0.12), 3.05: ("pan", 0.15), 3.45: ("pan", 0.17),
    }  # fmt: skip
    for x, what in things.items():
        if isinstance(what, tuple):
            food.hung_pan(k, cx + x, y, z, r=what[1])
        else:
            food.hung_tool(k, cx + x, y, z, what)
