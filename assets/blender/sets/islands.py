"""The five islands. Guests see the front (+z), the cook works from behind (-z).

The context pot of the cook stands left of the middle, 0.2 in front of it (`potSpot`): keep that
corner free, and the same one on the right.
"""

import math

from kit import food
from kit.furniture import (
    HEIGHT,
    TOP,
    arch,
    arched_front,
    handle,
    hearth,
    hollow,
    knob,
    log_pile,
    panel,
    plinth,
    shaker,
    side_rail,
    towel,
    upright,
    worktop,
)
from kit.shapes import SOFT, rounded_rect

from .hot_line import steak


def build(stage):
    k = stage.kit("kitchen")
    makers = (prep, salad, grill, pastry, dishes)
    for i, (x, make) in enumerate(zip(stage.layout["ISLAND_XS"], makers, strict=True)):
        with k.group(make.__name__), k.at(x, 0, stage.layout["ISLAND"]["z"]):
            make(stage, k, i, stage.layout["ISLAND"]["width"], stage.layout["ISLAND"]["depth"])


def prep(stage, k, i, w, d):
    """A butcher's table with crates of vegetables underneath."""
    leg = 0.11
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 - 0.1), sz * (d / 2 - 0.1)
            k.box("counter", leg, HEIGHT - 0.1, leg, x, 0, z, bevel=0.008, r=0.014, under=0.006)
            k.box("brass", leg + 0.012, 0.07, leg + 0.012, x, 0, z, bevel=0.006, r=0.016)
    for z in (-1, 1):
        k.box("counter", w - 0.3, 0.17, 0.04, 0, HEIGHT - 0.27, z * (d / 2 - 0.1), bevel=0)
    for x in (-1, 1):
        k.box("counter", 0.04, 0.17, d - 0.3, x * (w / 2 - 0.1), HEIGHT - 0.27, 0, bevel=0)
    # The low shelf, in slats.
    for j in range(5):
        k.box("wood", w - 0.2, 0.03, 0.14, 0, 0.17, (j - 2) * 0.155, bevel=0.007, tone=(1, 0.93, 0.97)[j % 3])
    # The top: thick strips glued side by side.
    strips = 6
    each = d / strips
    for j in range(strips):
        r = 0.02 if j in (0, strips - 1) else 0.004
        k.box("wood", w, 0.1, each - 0.002, 0, HEIGHT - 0.1, (j - (strips - 1) / 2) * each, bevel=0.008 if r > 0.01 else 0.0035, r=r, under=0.004, tone=(1, 0.92, 0.97, 0.9, 1, 0.94)[j])
    # Drawers on the cook's side: the middle one opens.
    with k.at(0, 0, -d / 2 + 0.08, ry=180):
        stage.place(k, "drawer", 0, HEIGHT - 0.255, 0.0, station=i, role="drawer")
        for x in (-0.53, 0.53):
            panel(k, "counter", 0.5, 0.145, x, HEIGHT - 0.255, -0.004, out=0.024, bevel=0.006)
            handle(k, 0.2, x, HEIGHT - 0.18, 0.018, r=0.009, out=0.036)
    # Guests see three crates and a cloth on a brass bar.
    with k.at(0, 0.2, 0.08):
        for x, name in ((-0.54, "carrots"), (0.0, "tomatoes"), (0.54, "greens")):
            food.crate(k, 0.5, 0.52, 0.24, x, 0)
            if name == "carrots":
                for n in range(16):
                    row = n % 8
                    food.carrot(k, x + 0.19 - row * 0.054, 0.02 - 0.03 * (n % 2), 0.13 + 0.05 * (n // 8) + 0.01 * (row % 2), ry=-86 + (n * 31) % 14, s=1.15)
            elif name == "tomatoes":
                food.heap(lambda px, pz, y, n: food.tomato(k, px, pz, y, r=0.063, tilt=(n * 23) % 30 - 10, seed=n), 0.42, 0.44, 0.12, 12, 0.085)
            else:
                for n, (px, pz) in enumerate(((-0.12, -0.12), (0.12, -0.11), (-0.11, 0.12), (0.12, 0.12))):
                    food.lettuce(k, x + px, pz, 0.12, r=0.115, seed=n + 1)
    handle(k, 0.62, 0.42, HEIGHT - 0.185, d / 2 - 0.08, r=0.01, out=0.05)
    towel(k, 0.42, HEIGHT - 0.185, d / 2 - 0.03)
    # On the top: the board, the knife and what is being cut.
    y = HEIGHT
    k.box("cream", 0.72, 0.035, 0.42, 0, y, -0.2, bevel=0.009, r=0.04, under=0.004)
    k.box("blue", 0.6, 0.0012, 0.012, 0, y + 0.035, -0.035, bevel=0)
    top = y + 0.035
    food.carrot(k, -0.26, -0.21, top, ry=0, s=1.15, tops=False)
    for n in range(4):
        with k.at(0.03 + n * 0.03, top + 0.031, -0.21, rz=-76):
            food.carrot_slice(k, r=0.031)
    for n in range(3):
        food.carrot_slice(k, 0.2 + n * 0.05, -0.28 + 0.05 * (n % 2), top, r=0.031)
    food.knife(k, 0.04, -0.1, top, ry=12)
    for n in range(12):
        a = n * 137.5
        r = 0.05 * math.sqrt((n + 0.5) / 12)
        with k.at(-0.24 + r * math.cos(a), top + 0.004 * (n % 4), -0.32 + 0.6 * r * math.sin(a)):
            food.petal(k, 0.035, 0.03, a, 12 + (n % 3) * 10, color="basil", tone=0.85 + 0.05 * (n % 3))
    food.bowl(k, "enamel", 0.62, -0.28, y, r=0.13, h=0.1)
    for n in range(14):
        a = n * 137.5
        r = 0.082 * math.sqrt((n + 0.5) / 14)
        with k.at(0.62 + r * math.cos(a), y + 0.05 + 0.02 * (n % 2) + 0.03 * (1 - r / 0.082), -0.28 + r * math.sin(a), ry=a, rx=20 * (n % 3)):
            k.box("tomato", 0.032, 0.03, 0.032, bevel=0.005, under=0.004)
    food.bowl(k, "enamel", -0.62, -0.28, y, r=0.13, h=0.1)
    for n, (px, pz, py) in enumerate(((-0.05, 0.02, 0.05), (0.04, 0.04, 0.05), (0.0, -0.05, 0.05), (0.0, 0.01, 0.1))):
        food.lemon(k, -0.62 + px, -0.28 + pz, y + py, ry=n * 55)
    # Facing the guests: a kitchen scale and loose vegetables.
    scale(k, 0.3, 0.26, y)
    food.lettuce(k, -0.4, 0.27, y, r=0.12, seed=3)
    food.tomato(k, -0.13, 0.3, y, r=0.066, seed=2)
    food.tomato(k, 0.0, 0.24, y, r=0.058, seed=4)
    food.carrot(k, -0.12, 0.13, y, ry=172, s=1.1)
    stage.station(i, "prep", k,
        {"rest": (0.24, top + 0.03, -0.42), "board": (0.17, top + 0.05, -0.23), "drawer": (0.07, HEIGHT - 0.18, -d / 2 + 0.02)},
        {"rest": (-0.24, top + 0.03, -0.42), "knife": (-0.04, top + 0.05, -0.1), "drawer": (-0.07, HEIGHT - 0.18, -d / 2 + 0.02)},
    )  # fmt: skip


def scale(k, x, z, y):
    """A shop scale: an enamel body, a round dial, a steel pan."""
    with k.at(x, y, z):
        k.box("blue", 0.2, 0.05, 0.17, 0, 0, 0, bevel=0.012, r=0.03)
        k.box("blue", 0.13, 0.12, 0.1, 0, 0.045, -0.01, bevel=0.02, r=0.03, seg=2)
        k.cylinder("steel", 0.02, 0.05, 0, 0.155, -0.01, n=12, bevel=0.003)
        k.lathe("steel", [(0.03, 0.2), (0.12, 0.208), (0.15, 0.235), (0.153, 0.24), (0.146, 0.24), (0.115, 0.215), (0.001, 0.21)], n=26, crease=50, z=-0.01)
        with k.at(0, 0.1, 0.035, rx=82):
            k.cylinder("brass", 0.066, 0.022, n=26, bevel=0.005)
            k.cylinder("cream", 0.056, 0.003, 0, 0.0215, 0, n=26, bevel=0.0008)
            for n in range(12):
                a = 2 * math.pi * n / 12
                with k.at(0.046 * math.sin(a), 0.0245, 0.046 * math.cos(a), ry=math.degrees(a)):
                    k.box("ticketInk", 0.004, 0.0008, 0.009, bevel=0)
            with k.at(0, 0.0255, 0, ry=130):
                k.box("tomato", 0.005, 0.0012, 0.046, 0, 0, 0.016, bevel=0)
        food.tomato(k, -0.045, -0.02, 0.212, r=0.05, seed=1)
        food.tomato(k, 0.05, 0.01, 0.212, r=0.047, seed=3)


def salad(stage, k, i, w, d):
    """The cold station: a row of steel tubs, a wooden bowl, a lit fridge for the guests."""
    plinth(k, w - 0.06, d - 0.06)
    hollow(k, w - 0.06, HEIGHT - TOP - 0.1, d - 0.06, 0, 0.1, 0, inside=(w - 0.3, 0.56, 0.42), at=(0, 0), color="counter", lining="enamel")
    front = d / 2 - 0.03
    panel(k, "lampLight", w - 0.5, 0.025, 0, 0.71, front - 0.425, out=0.012, bevel=0.004, r=0.012)
    k.box("steel", w - 0.31, 0.014, 0.36, 0, 0.42, front - 0.23, bevel=0.003)
    k.box("steel", 0.03, 0.56, 0.36, 0, 0.215, front - 0.23, bevel=0.003)
    k.pipe("brass", [(px, 0.495 + pz, front + 0.004) for px, pz in rounded_rect(w - 0.28, 0.58, 0.04, 3)], 0.011, n=8, closed=True)
    z = front - 0.2
    for n, c in enumerate(("cream", "mustard", "cream", "tomato", "leaf")):
        food.bottle(k, c, -0.68 + n * 0.135, z - 0.05 * (n % 2), 0.22, r=0.045, h=0.18, cap="blue")
    food.crate(k, 0.6, 0.3, 0.12, 0.42, z, 0.22)
    food.heap(lambda px, pz, y, n: food.lemon(k, 0.42 + px, z + pz, y, ry=n * 67), 0.52, 0.22, 0.28, 10, 0.05)
    for n in range(3):
        food.lettuce(k, -0.6 + n * 0.23, z, 0.434, r=0.1, seed=n + 4)
    for n in range(3):
        food.bowl(k, "enamel", 0.2 + n * 0.23, z, 0.434, r=0.1, h=0.085, fill=("tomato", "basil", "mustard")[n])
    # Back: cabinet doors.
    with k.at(0, 0, -front, ry=180):
        for x in (-0.68, -0.23, 0.23, 0.68):
            shaker(k, 0.43, HEIGHT - TOP - 0.17, x, 0.13, 0)
            upright(k, 0.13, x + (0.16 if x in (-0.68, 0.23) else -0.16), 0.68, 0.022, r=0.008, out=0.034)
    worktop(k, w, d, "counterTop")
    side_rail(k, w / 2 - 0.03, 0.62)
    with k.at(w / 2 + 0.03, 0.8, 0, ry=90):
        towel(k, 0.14, 0, 0)
        for px, what in ((-0.22, "whisk"), (-0.08, "ladle")):
            food.hung_tool(k, px, 0, 0, what)
    y = HEIGHT
    # The tubs, in a raised steel frame.
    tubs = ("leaf", "tomato", "corn", "olive", "cheese")
    tw, td, x0, z0 = 0.222, 0.25, -0.444, 0.24
    k.box("steel", 5 * tw + 0.04, 0.05, td + 0.05, 0, y - 0.004, z0, bevel=0.01, r=0.025)
    for n, what in enumerate(tubs):
        x = x0 + n * tw
        tub(k, x, z0, y + 0.046, tw - 0.012, td, what)
    # The big bowl the cook tosses.
    with k.at(0, y, -0.22):
        with k.fine():
            k.lathe("wood", [(0.1, 0), (0.11, 0.008), (0.19, 0.06), (0.235, 0.13), (0.245, 0.15), (0.232, 0.153), (0.18, 0.085), (0.001, 0.06)], n=30, crease=50)
        for n in range(24):
            a = n * 137.5
            r = 0.12 * math.sqrt((n + 0.5) / 24)
            with k.at(r * math.cos(math.radians(a)), 0.105 + 0.05 * (1 - (r / 0.12) ** 2), r * math.sin(math.radians(a))):
                food.petal(k, 0.1, 0.085, 90 - a, 28 + 9 * (n % 3), tone=0.84 + 0.05 * (n % 4), color="basil" if n % 3 == 0 else "leaf", fine=True)
        for n, (px, pz) in enumerate(((0.06, 0.07), (-0.09, 0.03), (0.02, -0.09), (0.12, -0.03), (-0.04, 0.12))):
            k.ball("tomato", 0.028, px, 0.165 - 1.4 * (px * px + pz * pz), pz, n=12, m=7)
        for n, (px, pz) in enumerate(((-0.03, 0.0), (0.09, 0.1), (-0.12, -0.05))):
            with k.at(px, 0.172 - 1.4 * (px * px + pz * pz), pz, rx=18 * (n - 1), rz=14):
                cucumber(k)
    for s in (-1, 1):
        with k.at(0.14 * s, y + 0.16, -0.3, ry=s * 28, rx=-38, rz=s * 10):
            k.pipe("woodDark", [(0, 0, 0.06), (0, 0, -0.14)], [0.008, 0.011], n=8)
            k.ball("woodDark", 0.036, 0, 0, 0.08, n=10, m=6, sy=0.25, sz=1.3)
    for n, (c, h) in enumerate((("mustard", 0.29), ("coffee", 0.25))):
        food.bottle(k, c, 0.52 + n * 0.12, -0.3, y, r=0.042, h=h, cap="woodDark")
    food.plates(k, -0.6, -0.28, y, count=5, r=0.15, rim="blue")
    stage.station(i, "salad", k,
        {"rest": (0.24, y + 0.03, -0.44), "bowl": (0.19, y + 0.25, -0.38)},
        {"rest": (-0.24, y + 0.03, -0.44), "bowl": (-0.19, y + 0.25, -0.38), "plates": (-0.6, y + 0.13, -0.4)},
    )  # fmt: skip


def cucumber(k, r=0.03):
    k.cylinder("leaf", r, 0.009, n=14, bevel=0.002)
    k.cylinder("cucumber", r * 0.84, 0.0015, 0, 0.0085, 0, n=14, bevel=0.0004)


def tub(k, x, z, y, w, d, what):
    outer = rounded_rect(w, d, 0.03, 3)
    inner = rounded_rect(w - 0.024, d - 0.024, 0.024, 3)
    ring = lambda o, h: [(x + px, y + h, z + pz) for px, pz in o]  # noqa: E731
    k.loft("steel", [ring(outer, -0.003), ring(outer, 0.006), ring(inner, 0.008), ring(inner, -0.03)], [1, SOFT, 1], caps=(False, False), crease=60)
    base = y - 0.02
    fill = {"leaf": "leaf", "tomato": "tomato", "corn": "mustard", "olive": "leaf", "cheese": "cream"}[what]
    k.loft(fill, [ring(inner, -0.02), [(x + px * 0.6, y + 0.004, z + pz * 0.6) for px, pz in inner]], crease=80, tone=0.7, caps=(False, True))
    count = {"leaf": 16, "tomato": 13, "corn": 34, "olive": 22, "cheese": 14}[what]
    for n in range(count):
        a = n * 137.5
        q = math.sqrt((n + 0.5) / count)
        px, pz = 0.44 * w * q * math.cos(math.radians(a)), 0.44 * d * q * math.sin(math.radians(a))
        py = base + 0.026 + 0.028 * (1 - q * q)
        with k.at(x + px, py, z + pz, ry=a, rx=(n * 29) % 40 - 20):
            if what == "leaf":
                food.petal(k, 0.075, 0.065, 0, 30, tone=0.85 + 0.05 * (n % 4), color="basil" if n % 2 else "leaf", fine=True)
            elif what == "tomato":
                k.ball("tomato", 0.027, 0, 0.008, 0, n=11, m=6)
            elif what == "corn":
                k.ball("mustard", 0.0135, 0, 0.006, 0, n=7, m=4)
            elif what == "olive":
                if n % 3:
                    k.ball("leaf", 0.018, 0, 0.007, 0, n=9, m=5, sx=1.25, tone=0.62)
                else:
                    cucumber(k, 0.032)
            else:
                k.box("cream", 0.036, 0.034, 0.036, 0, -0.004, 0, bevel=0.004, under=0.003)


def grill(stage, k, i, w, d):
    """Charcoal under a cast-iron grate, logs in the hearth below."""
    bw, bd = w - 0.06, d - 0.06
    plinth(k, bw, bd)
    front = bd / 2
    # The body: a shell with an arched hearth in its front.
    r = 0.03
    low, high = 0.09, HEIGHT - 0.11
    sides = [(-bw / 2 + r, front), (-bw / 2, front - r), (-bw / 2, -front + r), (-bw / 2 + r, -front), (bw / 2 - r, -front), (bw / 2, -front + r), (bw / 2, front - r), (bw / 2 - r, front)]
    points = [(px, y, pz) for y in (low, high) for px, pz in sides]
    with k.light(0.08):
        k.add("enamel", points, [(q, q + 8, q + 9, q + 1) for q in range(7)], crease=60)
        arched_front(k, "enamel", bw - 2 * r, high - low, 0.29, 0.16, 0, low, front, bottom=0.09)
    arch(k, "blue", 0.29, 0.16, 0.05, low + 0.09, front - 0.02, 0.05)
    k.box("steel", 0.72, 0.025, 0.09, 0, low + 0.065, front + 0.01, bevel=0.007, r=0.012)
    hearth(k, 0.29, 0.16, 0, low + 0.09, front, 0.4)
    log_pile(k, 0.34, 0.16, 0.042, 0, low + 0.093, front - 0.06, length=0.2)
    for y in (0.115, HEIGHT - 0.14):
        k.box("blue", bw + 0.014, 0.022, bd + 0.014, 0, y, 0, bevel=0.006, r=0.034, under=0.006)
    for s in (-1, 1):
        shaker_x = s * 0.64
        panel(k, "enamel", 0.4, 0.46, shaker_x, 0.2, front, out=0.022, bevel=0.007, r=0.03)
        for n in range(4):
            panel(k, "blue", 0.24, 0.016, shaker_x, 0.29 + n * 0.055, front + 0.02, out=0.006, bevel=0.002, r=0.007)
        handle(k, 0.2, shaker_x, 0.585, front + 0.02, r=0.01)
    # Cook's side: doors.
    with k.at(0, 0, -front, ry=180):
        for x in (-0.62, 0.0, 0.62):
            panel(k, "enamel", 0.56, 0.58, x, 0.17, 0, out=0.022, bevel=0.007, r=0.03)
            handle(k, 0.26, x, 0.68, 0.02, r=0.01)
    # The steel top around a bed of coals.
    gw, gd = 1.12, 0.74
    y = HEIGHT
    gz = -0.04
    ring = lambda o, h, dz=0.0: [(px, h, pz + dz) for px, pz in o]  # noqa: E731
    outer = rounded_rect(w, d, 0.045, 3)
    hole = rounded_rect(gw, gd, 0.04, 3)
    with k.light(0.15):
        k.loft("steel", [ring(outer, y - 0.112), ring(outer, y - 0.014), ring(rounded_rect(w - 0.02, d - 0.02, 0.04, 3), y), ring(rounded_rect(gw + 0.05, gd + 0.05, 0.05, 3), y, gz), ring(hole, y, gz), ring(hole, y - 0.07, gz)], [1, SOFT, 1, 1, 1], caps=(True, False))
    k.add("coffee", ring(hole, y - 0.065, gz), [tuple(range(len(hole) - 1, -1, -1))], tone=0.8)
    for n in range(70):
        a = math.radians(n * 137.5)
        q = math.sqrt((n + 0.5) / 70)
        px, pz = 0.5 * gw * q * math.cos(a) * 1.02, 0.5 * gd * q * math.sin(a) * 1.02
        if abs(px) > gw / 2 - 0.04 or abs(pz) > gd / 2 - 0.04:
            continue
        with k.at(px, y - 0.062, pz + gz, ry=n * 50, rx=(n * 31) % 30 - 15):
            k.ball("flame" if n % 5 < 3 else "coffee", 0.043, 0, 0.012, 0, n=7, m=4, sy=0.6, lump=0.3, seed=n)
    top = y + 0.018
    for n in range(17):
        px = (n - 8) * 0.0675
        k.box("darkSteel", 0.02, 0.022, gd + 0.03, px, y - 0.004, gz, bevel=0.006, r=0.004)
    for pz in (-gd / 2 - 0.012, gd / 2 + 0.012):
        k.box("darkSteel", gw + 0.05, 0.026, 0.03, 0, y - 0.004, gz + pz, bevel=0.007)
    # Dinner.
    for n, (px, pz) in enumerate(((-0.4, -0.2), (-0.2, -0.24), (-0.38, -0.02), (-0.18, -0.04))):
        steak(k, px, pz, top, ry=62 + 9 * n)
    for n in range(3):
        skewer(k, 0.16 + n * 0.12, -0.08, top + 0.022, seed=n)
    for n in range(2):
        food.corn(k, -0.42 + n * 0.02, 0.13 + n * 0.075, top, ry=4 * n)
    for n in range(3):
        with k.at(-0.1 + n * 0.1, top, 0.2, ry=30 * n):
            k.cylinder("tomato", 0.042, 0.018, n=16, bevel=0.005)
    side_rail(k, bw / 2, 0.62, 0.74)
    with k.at(bw / 2 + 0.06, 0.74, 0, ry=90):
        for px, what in ((-0.2, "turner"), (-0.06, "skimmer")):
            food.hung_tool(k, px, 0, 0, what)
        towel(k, 0.15, 0, 0)
    # Tongs, salt and a small brush pot.
    with k.at(0.7, y, -0.28, ry=96):
        for s in (-1, 1):
            k.pipe("steel", [(0, 0.012, 0), (0.1, 0.014, s * 0.022), (0.28, 0.012, s * 0.03), (0.34, 0.01, s * 0.022)], [0.01, 0.009, 0.008, 0.012], n=8)
        k.cylinder("blue", 0.017, 0.02, -0.004, 0.002, 0, n=12, bevel=0.005)
    food.bowl(k, "enamel", -0.76, -0.28, y, r=0.09, h=0.07, fill="cream")
    stage.station(i, "grill", k,
        {"rest": (0.24, y + 0.05, -0.45), "tongs": (0.36, y + 0.09, -0.3)},
        {"rest": (-0.24, y + 0.05, -0.45), "tongs": (-0.18, y + 0.09, -0.22)},
    )  # fmt: skip


def skewer(k, x, z, y, seed=0):
    k.pipe("steel", [(x, y, z - 0.26), (x, y, z + 0.25)], 0.004, n=6)
    k.pipe("steel", k.arc((x, y, z - 0.278), 0.018, 0, 360, 10, "xz")[:-1], 0.004, n=6, closed=True)
    for n in range(7):
        pz = z - 0.17 + n * 0.057
        what = ("meat", "tomato", "leaf", "mustard")[(n + seed) % 4]
        with k.at(x, y, pz, rz=(n * 40 + seed * 20) % 90):
            if what == "tomato":
                k.ball("tomato", 0.03, n=12, m=7)
            elif what == "meat":
                k.box("meat", 0.056, 0.05, 0.045, 0, -0.025, 0, bevel=0.012, under=0.012, r=0.012)
            else:
                k.box(what, 0.054, 0.05, 0.02, 0, -0.025, 0, bevel=0.007, under=0.007, r=0.007)


def pastry(stage, k, i, w, d):
    """Marble on top, trays of buns in the front, a stand mixer for the cook."""
    bw, bd = w - 0.06, d - 0.06
    front = bd / 2
    plinth(k, bw, bd)
    hollow(k, bw, HEIGHT - TOP - 0.1, bd, 0, 0.1, 0, inside=(0.68, 0.66, 0.5), at=(0.0, 0.0), color="counter", lining="steel")
    for n in range(4):
        y = 0.19 + n * 0.158
        for s in (-1, 1):
            k.box("darkSteel", 0.03, 0.01, 0.46, s * 0.325, y - 0.012, front - 0.25, bevel=0.002)
        stage.place(k, "tray", 0, y, front - 0.215, station=i, role="tray")
    for s in (-1, 1):
        x = s * 0.64
        shaker(k, 0.5, 0.52, x, 0.13, front)
        upright(k, 0.13, x - s * 0.19, 0.55, front + 0.022, r=0.008, out=0.034)
        panel(k, "counter", 0.5, 0.17, x, 0.675, front, out=0.024, bevel=0.006)
        handle(k, 0.22, x, 0.76, front + 0.022, r=0.008, out=0.034)
    with k.at(0, 0, -front, ry=180):
        for n in range(3):
            x = (n - 1) * 0.6
            shaker(k, 0.57, 0.52, x, 0.13, 0)
            upright(k, 0.13, x + 0.23, 0.55, 0.022, r=0.008, out=0.034)
            panel(k, "counter", 0.57, 0.17, x, 0.675, 0, out=0.024, bevel=0.006)
            handle(k, 0.24, x, 0.76, 0.022, r=0.008, out=0.034)
    worktop(k, w, d, "enamel")
    y = HEIGHT
    side_rail(k, bw / 2, 0.62)
    with k.at(bw / 2 + 0.06, 0.8, 0, ry=90):
        towel(k, -0.12, 0, 0)
        for px, what in ((0.1, "whisk"), (0.24, "turner")):
            food.hung_tool(k, px, 0, 0, what)
    # Flour, dough and the pin.
    flour = [(0.27 * (1 + 0.1 * math.sin(3 * a) + 0.05 * math.cos(7 * a)) * math.cos(a), 0.19 * (1 + 0.1 * math.cos(4 * a)) * math.sin(a)) for a in (2 * math.pi * n / 30 for n in range(30))]
    k.prism("cream", flour, 0.004, bevel=0.003, y=y, x=-0.12, z=-0.2)
    dough = [(0.155 * (1 + 0.05 * math.sin(3 * a + 1)) * math.cos(a), 0.125 * (1 + 0.05 * math.cos(2 * a)) * math.sin(a)) for a in (2 * math.pi * n / 26 for n in range(26))]
    k.prism("dough", dough, 0.028, bevel=0.016, y=y + 0.003, x=-0.12, z=-0.19, seg=3)
    with k.at(-0.12, y + 0.062, -0.21, ry=8, rz=90):
        k.lathe("wood", [(0.012, -0.235), (0.018, -0.23), (0.02, -0.2), (0.014, -0.165), (0.014, -0.15)], n=14, crease=50)
        k.lathe("wood", [(0.026, -0.15), (0.032, -0.144), (0.032, 0.144), (0.026, 0.15), (0.014, 0.15), (0.014, 0.165), (0.02, 0.2), (0.018, 0.23), (0.012, 0.235), (0.001, 0.236)], n=18, crease=50)
    for n, (px, pz) in enumerate(((-0.56, -0.36), (-0.46, -0.3), (-0.58, -0.24))):
        k.ball("dough", 0.045, px, y + 0.028, pz, n=14, m=7, sy=0.72)
    mixer(stage, k, i, 0.36, -0.22, y)
    cake(k, -0.38, 0.23, y)
    # Tarts for the guests.
    k.box("wood", 0.5, 0.022, 0.24, 0.2, y, 0.26, bevel=0.007, r=0.03)
    for n in range(6):
        tart(k, 0.04 + (n % 3) * 0.16, 0.2 + (n // 3) * 0.12, y + 0.022, ("tomato", "mustard")[n % 2])
    stage.station(i, "pastry", k,
        {"rest": (0.1, y + 0.05, -0.42), "pin": (0.09, y + 0.085, -0.21), "mixer": (0.18, y + 0.3, -0.24)},
        {"rest": (-0.34, y + 0.05, -0.42), "pin": (-0.33, y + 0.085, -0.21)},
    )  # fmt: skip


def mixer(stage, k, i, x, z, y):
    """The bowl is on its left as the cook sees it: the head points to +x."""
    with k.at(x, y, z):
        k.prism("blue", rounded_rect(0.44, 0.22, 0.1, 5), 0.045, bevel=0.016, seg=2, x=0.1)
        # The column leans back into the head's joint.
        rings = []
        for h, cx, a, b in ((0.03, -0.04, 0.15, 0.16), (0.08, -0.045, 0.12, 0.135), (0.18, -0.045, 0.11, 0.125), (0.26, -0.04, 0.125, 0.13), (0.285, -0.035, 0.12, 0.12)):
            rings.append([(cx + px, h, pz) for px, pz in rounded_rect(a, b, 0.045, 4)])
        k.loft("blue", rings, crease=70)
        with k.at(-0.04, 0.2, -0.066, rx=-90):
            k.cylinder("steel", 0.02, 0.016, n=16, bevel=0.004)
        # The bowl.
        bx = 0.175
        k.cylinder("steel", 0.06, 0.014, bx, 0.044, 0, n=22, bevel=0.004)
        k.lathe("steel", [(0.05, 0.056), (0.075, 0.066), (0.1, 0.1), (0.108, 0.15), (0.108, 0.185), (0.113, 0.19), (0.108, 0.194), (0.102, 0.188), (0.1, 0.14), (0.088, 0.11)], n=28, x=bx, crease=60)
        k.lathe("dough", [(0.1, 0.122), (0.07, 0.137), (0.001, 0.132)], n=20, x=bx, crease=80)
        k.pipe("steel", [(bx + 0.1, 0.165, 0.03), (bx + 0.145, 0.165, 0.028), (bx + 0.15, 0.13, 0.0), (bx + 0.1, 0.105, 0.0)], 0.008, n=8)
        stage.place(k, "mixer-head", -0.04, 0.275, 0, station=i, role="mixer-head")
        stage.place(k, "mixer-whisk", bx, 0.255, 0, station=i, role="mixer-whisk")


def cake(k, x, z, y):
    """A layer cake on a stand, one slice gone."""
    with k.at(x, y, z):
        k.lathe("enamel", [(0.08, 0), (0.082, 0.006), (0.03, 0.02), (0.018, 0.05), (0.03, 0.082), (0.165, 0.094), (0.172, 0.1), (0.17, 0.106), (0.001, 0.106)], n=32, crease=50)
        k.lathe("blue", [(0.1725, 0.097), (0.175, 0.1015), (0.1705, 0.107)], n=32, crease=80, caps=(False, False))
        with k.at(0, 0.106, 0):
            r, n = 0.125, 26
            arc = [(math.radians(75 + 305 * q / n)) for q in range(n + 1)]
            layers = (("bun", 0.0, 0.034), ("cream", 0.034, 0.044), ("bun", 0.044, 0.078), ("cream", 0.078, 0.098))
            for color, low, high in layers:
                out = r if color == "bun" else r + 0.004
                points = [(0, low, 0), (0, high, 0)]
                for a in arc:
                    points += [(out * math.cos(a), low, out * math.sin(a)), (out * math.cos(a), high, out * math.sin(a))]
                side = [(4 + q * 2, 2 + q * 2, 3 + q * 2, 5 + q * 2) for q in range(n)]
                lids = [(1, 5 + q * 2, 3 + q * 2) for q in range(n)]
                end = 2 + n * 2
                k.add(color, points, side + lids + [(0, 1, 3, 2), (1, 0, end, end + 1)], crease=40, tone=0.95 if color == "bun" else 1)
            # Icing running down, and strawberries.
            for q in range(12):
                a = arc[2 * q + 1]
                k.ball("cream", 0.017, r * math.cos(a), 0.078 - 0.012 * (q % 3), r * math.sin(a), n=8, m=5, sy=1.7)
            for q in range(7):
                a = arc[0] + 0.25 + q * 0.78
                k.ball("cream", 0.022, 0.09 * math.cos(a), 0.1, 0.09 * math.sin(a), n=10, m=5, sy=0.7)
                with k.at(0.09 * math.cos(a), 0.112, 0.09 * math.sin(a)):
                    k.lathe("tomato", [(0.016, 0), (0.019, 0.008), (0.012, 0.026), (0.001, 0.036)], n=10, crease=80)


def tart(k, x, z, y, fruit):
    k.lathe("bun", [(0.042, 0), (0.056, 0.024), (0.052, 0.027), (0.046, 0.018)], n=16, x=x, y=y, z=z, crease=50)
    k.lathe("cream", [(0.049, 0.019), (0.001, 0.022)], n=16, x=x, y=y, z=z, crease=80)
    for n in range(5):
        a = 2 * math.pi * n / 5
        k.ball(fruit, 0.015, x + 0.026 * math.cos(a), y + 0.026, z + 0.026 * math.sin(a), n=8, m=5)
    k.ball(fruit, 0.015, x, y + 0.031, z, n=8, m=5)


def dishes(stage, k, i, w, d):
    """A deep sink, a tall tap, plates drying, and a dishwasher with a porthole."""
    bw, bd = w - 0.06, d - 0.06
    front = bd / 2
    plinth(k, bw, bd)
    k.box("steel", bw, HEIGHT - TOP - 0.09, bd, 0, 0.09, 0, bevel=0, r=0.02, under=0.01)
    # The dishwasher: plates behind a wide window.
    x = -0.45
    panel(k, "enamel", 0.86, 0.72, x, 0.13, front, out=0.03, bevel=0.01, r=0.04)
    panel(k, "blue", 0.72, 0.42, x, 0.18, front + 0.028, out=0.016, bevel=0.006, r=0.06)
    panel(k, "blueLight", 0.65, 0.35, x, 0.215, front + 0.04, out=0.0055, bevel=0.0015, r=0.045)
    for n in range(5):
        with k.at(x + (n - 2) * 0.105, 0.375, front + 0.0455 + 0.0012 * n, rx=90):
            k.cylinder("plate", 0.098, 0.0012, n=24, bevel=0.0005)
            k.lathe("tape", [(0.074, 0.0013), (0.07, 0.0013)], n=24, caps=(False, False))
    k.box("steel", 0.6, 0.02, 0.012, x, 0.265, front + 0.05, bevel=0.004)
    for n, (px, py, r) in enumerate(((-0.24, 0.13, 0.02), (-0.2, 0.17, 0.013), (0.1, 0.15, 0.022), (0.24, 0.12, 0.016), (0.0, 0.14, 0.014), (0.27, 0.17, 0.012))):
        k.ball("enamel", r, x + px, 0.37 + py, front + 0.05, n=12, m=6, sz=0.5)
    handle(k, 0.5, x, 0.66, front + 0.028, r=0.012)
    for n in range(3):
        knob(k, -0.76 + n * 0.1, 0.775, front + 0.03, r=0.02, color=("blue", "mustard", "blue")[n], turn=n * 40)
    panel(k, "basil", 0.12, 0.03, -0.17, 0.77, front + 0.028, out=0.004, bevel=0.001, r=0.012)
    # Two crates of glasses beside it.
    panel(k, "darkSteel", 0.74, 0.7, 0.46, 0.14, front, out=0.004, bevel=0, r=0.02, tone=0.8)
    for n, y in enumerate((0.16, 0.49)):
        basket(k, 0.46, front - 0.04, y, n)
    with k.at(0, 0, -front, ry=180):
        for x in (-0.62, 0.0, 0.62):
            panel(k, "steel", 0.58, 0.66, x, 0.14, 0, out=0.022, bevel=0.007, r=0.02)
            handle(k, 0.26, x, 0.72, 0.02, r=0.01, color="steel")
    side_rail(k, bw / 2, 0.66)
    with k.at(bw / 2 + 0.06, 0.8, 0, ry=90):
        towel(k, -0.16, 0, 0)
        towel(k, 0.14, 0, 0, long=0.26)
    # The top with its basin.
    y = HEIGHT
    sx, sz, sw, sd = 0.18, -0.13, 0.66, 0.5
    ring = lambda o, h, dx=0.0, dz=0.0: [(px + dx, h, pz + dz) for px, pz in o]  # noqa: E731
    outer = rounded_rect(w, d, 0.045, 4)
    with k.light(0.15):
        k.loft(
        "steel",
        [
            ring(outer, y - TOP), ring(outer, y + 0.004), ring(rounded_rect(w - 0.016, d - 0.016, 0.04, 4), y + 0.012),
            ring(rounded_rect(w - 0.05, d - 0.05, 0.035, 4), y + 0.012), ring(rounded_rect(w - 0.07, d - 0.07, 0.03, 4), y),
            ring(rounded_rect(sw + 0.07, sd + 0.07, 0.1, 4), y, sx, sz), ring(rounded_rect(sw + 0.02, sd + 0.02, 0.09, 4), y, sx, sz), ring(rounded_rect(sw, sd, 0.08, 4), y - 0.008, sx, sz), ring(rounded_rect(sw - 0.04, sd - 0.04, 0.08, 4), y - 0.06, sx, sz),
        ],
        [1, SOFT, 1, SOFT, 1, 1, SOFT, 1], caps=(True, False),
    )  # fmt: skip
    k.add("water", ring(rounded_rect(sw - 0.03, sd - 0.03, 0.08, 4), y - 0.045, sx, sz), [tuple(range(19, -1, -1))])
    # Foam in heaps, plates and a pan in the water.
    for n in range(46):
        a = math.radians(n * 137.5)
        q = math.sqrt((n + 0.5) / 46)
        px, pz = sx + 0.27 * q * math.cos(a), sz + 0.19 * q * math.sin(a)
        if math.hypot(px - sx + 0.02, pz - sz - 0.05) < 0.1:
            continue
        k.ball("enamel", 0.03 + 0.012 * ((n * 7) % 4), px, y - 0.042 + 0.012 * (n % 3), pz, n=10, m=6, sy=0.8)
    for n, (px, pz, turn, lean) in enumerate(((0.33, -0.2, 24, 58), (0.27, -0.24, 14, 64))):
        with k.at(px, y - 0.03, pz, ry=turn, rx=lean):
            food.plates(k, count=1, r=0.13, rim="blue", y=-0.02)
    tap(stage, k, i, sx, sz + sd / 2 + 0.06, y)
    plate_rack(k, -0.4, 0.2, y)
    # Soap and a sponge.
    with k.at(0.66, y, -0.22):
        k.box("mustard", 0.12, 0.03, 0.08, bevel=0.007, r=0.012)
        k.box("leaf", 0.12, 0.014, 0.08, 0, 0.03, 0, bevel=0.004, r=0.012)
    food.plates(k, -0.62, -0.26, y, count=7, r=0.15, rim="blue")
    food.plates(k, -0.3, -0.3, y, count=4, r=0.11, rim="blue")
    stage.station(i, "dishes", k,
        {"rest": (0.38, y + 0.03, -0.42), "tap": (0.29, y + 0.12, 0.13), "sink": (0.32, y + 0.03, -0.2)},
        {"rest": (-0.02, y + 0.03, -0.42), "sink": (0.05, y + 0.03, -0.2), "plates": (-0.4, y + 0.14, -0.3)},
    )  # fmt: skip


def basket(k, x, z, y, seed):
    """A dishwasher crate with glasses standing out of it."""
    w, h = 0.6, 0.13
    k.box("blue", w, 0.02, 0.3, x, y, z, bevel=0.004)
    for py in (0.05, h):
        k.box("blue", w, 0.022, 0.02, x, y + py, z + 0.14, bevel=0.005)
        for s in (-1, 1):
            k.box("blue", 0.02, 0.022, 0.3, x + s * (w / 2 - 0.01), y + py, z, bevel=0.005)
    for n in range(7):
        k.box("blue", 0.018, h + 0.01, 0.018, x + (n - 3) * (w - 0.02) / 6, y, z + 0.14, bevel=0.004)
    for n in range(5):
        px = x + (n - 2) * 0.112
        if seed == 0:
            food.bowl(k, "enamel", px, z + 0.06, y + 0.05, r=0.05, h=0.15, n=16)
        else:
            k.lathe("glass", [(0.028, 0.03), (0.032, 0.035), (0.042, 0.2), (0.038, 0.2), (0.03, 0.05), (0.001, 0.05)], n=16, x=px, y=y, z=z + 0.06, crease=50)


def tap(stage, k, i, x, z, y):
    """A chef's tap: a spring arch and a spray head over the sink."""
    k.lathe("brass", [(0.05, 0), (0.052, 0.006), (0.036, 0.016), (0.028, 0.03), (0.026, 0.12), (0.022, 0.125), (0.016, 0.16)], n=20, x=x, y=y, z=z, crease=50)
    path = [(x, y + 0.15, z), (x, y + 0.42, z)] + k.arc((x, y + 0.42, z - 0.11), 0.11, 0, 180, 12, "zy")[1:] + [(x, y + 0.37, z - 0.22)]
    k.pipe("steel", path, 0.01, n=10)
    # Rings along the tube read as a spring.
    dense = []
    for a, b in zip(path, path[1:], strict=False):
        dist = math.dist(a, b)
        count = max(1, round(dist / 0.017))
        dense += [tuple(p + (q - p) * n / count for p, q in zip(a, b, strict=True)) for n in range(count)]
    radii = [0.0175 if n % 2 else 0.0125 for n in range(len(dense))]
    k.pipe("steel", dense, radii, n=10)
    k.lathe("brass", [(0.013, 0.255), (0.024, 0.262), (0.026, 0.33), (0.02, 0.375), (0.012, 0.385)], n=16, x=x, y=y, z=z - 0.22, crease=50)
    stage.place(k, "tap-water", x, y + 0.257, z - 0.22, station=i, role="tap-water")
    # The lever, and the arm that holds the head.
    with k.at(x + 0.024, y + 0.085, z, rz=-90):
        k.cylinder("brass", 0.013, 0.05, n=12, bevel=0.003)
    k.pipe("blue", [(x + 0.07, y + 0.085, z), (x + 0.09, y + 0.125, z - 0.03), (x + 0.1, y + 0.15, z - 0.05)], [0.008, 0.01, 0.012], n=8)
    k.pipe("brass", [(x, y + 0.31, z), (x, y + 0.31, z - 0.195)], 0.007, n=8)


def plate_rack(k, x, z, y):
    """Six plates standing in a wire rack."""
    w, d = 0.44, 0.28
    frame = [(x + px, y + 0.022, z + pz) for px, pz in rounded_rect(w, d, 0.03, 3)][::-1]
    k.pipe("blue", frame, 0.009, n=8, closed=True)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.ball("blue", 0.013, x + sx * (w / 2 - 0.02), y + 0.012, z + sz * (d / 2 - 0.02), n=8, m=5)
    for n in range(7):
        px = x + (n - 3) * 0.066
        k.pipe("blue", [(px, y + 0.022, z - d / 2), (px, y + 0.1, z - 0.07), (px, y + 0.1, z + 0.07), (px, y + 0.022, z + d / 2)], 0.0055, n=6)
    for n in range(6):
        px = x + (n - 2.5) * 0.066
        r = 0.135 if n % 3 else 0.115
        with k.at(px + 0.01, y + 0.026 + r, z, rz=-83):
            food.plates(k, count=1, r=r, rim="blue", y=-0.012)
