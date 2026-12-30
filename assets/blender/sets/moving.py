"""Parts that move, each built around the point it turns or slides from (y up, front +z)."""

import math
from contextlib import contextmanager

import numpy as np
from kit import food
from kit.furniture import handle, panel
from kit.shapes import rotation, rounded_rect, translation

OVEN_DOOR = (0.86, 0.5)


def oven_door(k):
    """Hinged along its bottom edge."""
    w, h = OVEN_DOOR
    panel(k, "blue", w, h, 0, 0, 0, out=0.03, bevel=0.01, r=0.035)
    panel(k, "enamel", w - 0.045, h - 0.045, 0, 0.0225, 0.022, out=0.02, bevel=0.007, r=0.03)
    ww, wh = 0.54, 0.24
    panel(k, "darkSteel", ww, wh, 0, 0.075, 0.036, out=0.014, bevel=0.005, r=0.05)
    panel(k, "flame", ww - 0.05, wh - 0.05, 0, 0.1, 0.046, out=0.0055, bevel=0.0015, r=0.035)
    # Bread and a rack against the light.
    y = 0.15
    k.box("darkSteel", ww - 0.06, 0.009, 0.003, 0, y, 0.0505, bevel=0)
    outline = [(0.15 * math.cos(a), y + 0.008 + 0.075 * math.sin(a) ** 0.7) for a in (math.pi * i / 16 for i in range(17))]
    k.add("woodDark", [(px, py, 0.0525) for px, py in outline], [tuple(range(17))])
    for cx in (-0.07, 0.0, 0.07):
        cut = [(cx - 0.018, 0.05), (cx - 0.006, 0.05), (cx + 0.018, 0.072), (cx + 0.006, 0.072)]
        k.add("bun", [(px, y - 0.006 + py, 0.053) for px, py in cut], [(0, 1, 2, 3)])
    handle(k, w * 0.72, 0, h - 0.075, 0.04, r=0.014, out=0.05)
    # The side you see when it is open.
    with k.at(0, 0, 0, ry=180):
        panel(k, "steel", w - 0.1, h - 0.08, 0, 0.04, 0, out=0.012, bevel=0.005, r=0.03)
        panel(k, "darkSteel", ww, wh, 0, 0.08, 0.012, out=0.003, bevel=0.001, r=0.04)


FRIDGE_DOOR = (0.84, 1.36)


def fridge_door(k):
    """Hinged on its left side: x goes from 0 to its width."""
    w, h = FRIDGE_DOOR
    k_w = w / 2
    panel(k, "enamel", w, h, k_w, 0, 0, out=0.075, bevel=0.028, r=0.07)
    panel(k, "blue", w - 0.12, 0.028, k_w, h - 0.2, 0.072, out=0.006, bevel=0.002, r=0.012)
    with k.at(w - 0.1, h * 0.5, 0.073, rz=90):
        handle(k, 0.42, 0, 0, 0, "brass", r=0.016, out=0.06)
    # Notes under magnets: nothing you can read.
    for x, y, color, tilt in ((0.3, 0.86, "cream", 4), (0.47, 0.78, "tape", -5)):
        with k.at(x, y, 0.0745, rz=tilt):
            panel(k, color, 0.13, 0.16, 0, 0, 0, out=0.002, bevel=0, r=0)
            for i in range(3):
                panel(k, "inkSoft", 0.085 - 0.02 * i, 0.007, -0.01 * i, 0.1 - 0.028 * i, 0.002, out=0.0008, bevel=0, r=0)
            with k.at(0, 0.142, 0.002, rx=90):
                k.cylinder("tomato" if color == "cream" else "mustard", 0.014, 0.012, n=14, bevel=0.004)
    # Inside: shelves in the door with bottles.
    with k.at(k_w, 0, 0, ry=180):
        panel(k, "steel", w - 0.1, h - 0.1, 0, 0.05, 0, out=0.012, bevel=0.005, r=0.05)
        for y in (0.16, 0.7):
            k.box("enamel", w - 0.18, 0.03, 0.11, 0, y, 0.065, bevel=0.006)
            k.pipe("steel", [(-w / 2 + 0.1, y + 0.1, 0.115), (w / 2 - 0.1, y + 0.1, 0.115)], 0.006, n=6)
        for x, c in ((-0.22, "leaf"), (-0.08, "tomato"), (0.06, "mustard"), (0.2, "cream")):
            food.bottle(k, c, x, 0.066, 0.19, r=0.042, h=0.27)
            food.jar(k, c, x + 0.02, 0.066, 0.73, r=0.045, h=0.1, label=False)


def pan(k):
    food.pan(k, r=0.15)


def bite_carrot(k):
    with k.at(0, -0.006, 0, rx=12):
        food.carrot_slice(k, r=0.03)


def bite_mushroom(k):
    k.lathe("cream", [(0.009, 0), (0.008, 0.012), (0.026, 0.013), (0.026, 0.02), (0.017, 0.032), (0.001, 0.037)], n=12, crease=60)


def bite_basil(k):
    food.petal(k, 0.06, 0.045, 20, 8, color="basil")
    food.petal(k, 0.05, 0.04, 150, 14, color="basil", tone=0.85)


def pot_lid(k):
    food.pot_lid(k, r=0.15)


def mixer_head(k):
    """Turns up around its back joint. The front looks towards +x."""
    with k.at(0, 0.06, 0, rz=-90):
        profile = [(0.001, -0.07), (0.045, -0.062), (0.07, -0.035), (0.08, 0.02), (0.082, 0.14), (0.078, 0.24), (0.066, 0.285), (0.04, 0.305), (0.001, 0.309)]
        k.lathe("blue", profile, n=22, crease=80)
        k.lathe("steel", [(0.0828, 0.128), (0.0845, 0.134), (0.0845, 0.146), (0.0828, 0.152)], n=22, crease=50, caps=(False, False))
        k.cylinder("steel", 0.03, 0.02, 0, 0.3, 0, n=16, bevel=0.005)
    for s in (-1, 1):
        with k.at(0.03, 0.05, s * 0.074, rx=90 * s):
            k.cylinder("steel", 0.018, 0.012, n=14, bevel=0.004)
    k.cylinder("steel", 0.028, 0.036, 0.215, -0.045, 0, n=16, bevel=0.004)


def mixer_whisk(k):
    """Hangs from the head and turns around y."""
    k.cylinder("steel", 0.01, 0.05, 0, -0.05, 0, n=10, bevel=0.003)
    for i in range(4):
        a = math.pi * i / 4
        c, s = math.cos(a), math.sin(a)
        side = [(0.008, -0.045), (0.036, -0.08), (0.046, -0.115), (0.034, -0.145), (0.0, -0.157)]
        loop = [(c * r, h, s * r) for r, h in side] + [(-c * r, h, -s * r) for r, h in side[-2::-1]]
        k.pipe("steel", loop, 0.003, n=6, caps=False)


def tap_water(k):
    """Hangs down from the tap, 1 m long: scaled to the height it falls."""
    k.lathe("water", [(0.013, -1), (0.0095, -0.8), (0.009, -0.3), (0.012, 0)], n=12)


def drawer(k):
    """Slides out along +z, with its front at z = 0."""
    w, d = 0.5, 0.42
    k.box("wood", w - 0.03, 0.01, d, 0, 0.02, -d / 2, bevel=0)
    for s in (-1, 1):
        k.box("wood", 0.014, 0.09, d, s * (w / 2 - 0.02), 0.02, -d / 2, bevel=0.003)
    k.box("wood", w - 0.03, 0.09, 0.014, 0, 0.02, -d + 0.007, bevel=0.003)
    panel(k, "counter", w, 0.145, 0, 0, -0.004, out=0.024, bevel=0.006)
    handle(k, 0.2, 0, 0.075, 0.018, r=0.009, out=0.036)
    # Cutlery in two rows.
    for i in range(5):
        x = -0.17 + i * 0.045
        k.box("steel", 0.012, 0.006, 0.2, x, 0.034, -0.21, bevel=0.002)
        k.box("steel", 0.026, 0.006, 0.06, x, 0.034, -0.11, bevel=0.002, r=0.01)
    k.box("tape", 0.18, 0.03, 0.3, 0.12, 0.03, -0.2, bevel=0.01)


def bell_dome(k):
    """A small one for each place at the pass, on its own foot."""
    r = 0.092
    k.cylinder("blue", r * 1.12, 0.022, n=28, bevel=0.006)
    with k.fine(), k.at(s=0.62, y=0.0):
        r = 0.15
        k.lathe("brass", [(r, 0.034), (r * 1.03, 0.038), (r * 1.02, 0.046), (r * 0.985, 0.052), (r * 0.95, 0.085), (r * 0.78, 0.128), (r * 0.5, 0.158), (r * 0.2, 0.17), (0.001, 0.171)], n=36, crease=60, caps=(False, False))
        k.lathe("brass", [(0.001, 0.05), (r, 0.034)], n=36, crease=60, tone=0.6, caps=(False, False))
        k.lathe("brass", [(0.03, 0.166), (0.03, 0.176), (0.022, 0.181), (0.001, 0.182)], n=18, crease=50)


def bell_button(k):
    k.cylinder("steel", 0.006, 0.03, 0, 0.104, 0, n=12, bevel=0.002)
    k.lathe("brass", [(0.008, 0.128), (0.02, 0.132), (0.022, 0.139), (0.016, 0.147), (0.001, 0.149)], n=18, crease=60)


def heat_lamp(k):
    """Hangs from y = 0."""
    k.pipe("darkSteel", [(0, 0, 0), (0, -0.17, 0)], 0.006, n=8, caps=False)
    k.lathe("brass", [(0.03, -0.012), (0.03, 0.0), (0.001, 0.004)], n=16, crease=50)
    k.lathe("brass", [(0.028, -0.21), (0.03, -0.18), (0.022, -0.165), (0.001, -0.162)], n=18, crease=50)
    r = 0.15
    shade = [(r, -0.365), (r * 1.03, -0.36), (r * 1.02, -0.35), (r * 0.94, -0.315), (r * 0.72, -0.265), (r * 0.42, -0.225), (0.026, -0.207)]
    k.lathe("copper", shade, n=28, crease=60, caps=(False, False))
    inner = [(q - 0.008 if i else r, h - 0.003) for i, (q, h) in enumerate(shade)]
    k.lathe("cream", inner[::-1], n=28, crease=60, caps=(False, False))
    k.ball("lampLight", 0.052, 0, -0.318, 0, n=16, m=9)


def flame(k):
    """A ring of gas flames, standing on the burner."""
    for i in range(9):
        a = 2 * math.pi * i / 9
        x, z = 0.062 * math.cos(a), 0.062 * math.sin(a)
        k.lathe("flame", [(0.004, 0), (0.012, 0.01), (0.0105, 0.022), (0.004, 0.04), (0.0005, 0.05)], n=7, x=x, z=z, crease=80)


def plate(k):
    food.plates(k, count=1, r=0.17, rim="blue", n=32)


def tray(k):
    """A baking tray full of buns, 0.6 x 0.42, held by its long sides."""
    w, d = 0.6, 0.4
    k.box("steel", w, 0.012, d, bevel=0.004, r=0.03)
    k.pipe("steel", [(x, 0.018, z) for x, z in rounded_rect(w, d, 0.03, 2)][::-1], 0.009, n=6, closed=True)
    for i in range(12):
        x, z = (i % 4 - 1.5) * 0.135, (i // 4 - 1) * 0.12
        if i // 4 == 1:
            food.croissant(k, x, z - 0.02, 0.008, ry=8 * (i % 3) - 8, s=0.62)
        else:
            food.bun(k, x, z, 0.012, r=0.05, tone=(1, 0.93, 0.97)[i % 3])


def spike_ticket(k):
    """A ticket pushed on the spike, a little bent."""
    rows = [(-0.085, 0.012), (-0.03, 0.0), (0.03, 0.0), (0.085, 0.01)]
    points = [(x, y, z) for z, y in rows for x in (-0.05, 0.05)]
    front = [(i * 2 + 1, i * 2, i * 2 + 2, i * 2 + 3) for i in range(3)]
    k.add("cream", points, front + [f[::-1] for f in front], crease=60)
    for color, z0, z1, wide in (("tomato", 0.05, 0.08, 0.05), ("ticketInk", 0.026, 0.034, 0.036), ("ticketInk", 0.008, 0.016, 0.028), ("ticketInk", -0.045, -0.037, 0.036)):
        lift = [0.003 + 0.2 * max(0, z - 0.03) for z in (z0, z1)]
        k.add(color, [(x, y, z) for z, y in ((z0, lift[0]), (z1, lift[1])) for x in (-wide, wide)], [(1, 0, 2, 3)])


# --- What a cook takes in its hand ---------------------------------------------------------------
#
# Drawn in the axes of the hand at rest, with the middle of the palm on the origin: the fingers of
# the right hand point to -x (of the left one to +x), the palm looks down, the thumb is on +z.
# `hold` in packages/web/src/scene/kitchenParts.ts moves them with the hand; `rest` puts them down.

# How far the middle of a handle is under the middle of the palm.
GRIP = 0.033


def grip(angle):
    """A tool with its handle on the origin and its useful end towards +z. 90: along the fingers."""
    return translation(0, -GRIP, 0) @ rotation("y", -angle)


IN_HAND = {
    "knife": grip(75),
    "ladle": grip(12),
    "tongs": grip(90),
    "turner": grip(90),
    "sponge": translation(-0.012, -0.066, 0),
    # On the open left hand, its bottom on the palm.
    "dish": translation(0.075, -0.03, 0) @ rotation("z", 180),
}


@contextmanager
def moved(k, m):
    before = k.frame
    k.frame = before @ m
    try:
        yield k
    finally:
        k.frame = before


def rest(stage, k, tool, station, x, y, z, ry=0.0, rx=0.0, rz=0.0):
    """Where a tool lies when nobody holds it: the place of its own frame, not of the hand."""
    with k.at(x, y, z, ry=ry, rx=rx, rz=rz), moved(k, np.linalg.inv(IN_HAND[tool])):
        stage.place(k, tool, station=station, role=tool)


def knife(k):
    with moved(k, IN_HAND["knife"]), k.at(ry=-90, rx=90, s=1.2):
        food.knife(k, 0.07, 0, -0.012)


def ladle(k):
    """Hangs from the hand: its bowl is on the side of the little finger, 0.3 below the palm."""
    with moved(k, IN_HAND["ladle"]):
        k.pipe("steel", [(0, 0, 0.11), (0, 0, -0.1), (0, 0, -0.262)], [0.0095, 0.009, 0.008], n=8)
        k.pipe("blue", [(0, 0, 0.125), (0, 0, 0.115), (0, 0, -0.035), (0, 0, -0.045)], [0.011, 0.0165, 0.0155, 0.011], n=10)
        with k.at(0, -0.036, -0.272, rx=90):
            r = 0.05
            k.lathe("steel", [(0.001, -0.032), (r * 0.6, -0.026), (r * 0.94, -0.004), (r, 0.014), (r * 0.92, 0.014), (r * 0.55, -0.016), (0.001, -0.022)], n=16, crease=60)  # fmt: skip


def tongs(k):
    with moved(k, IN_HAND["tongs"]):
        for s in (-1, 1):
            k.pipe("steel", [(0, 0, -0.075), (s * 0.016, 0, 0.0), (s * 0.028, 0, 0.14), (s * 0.02, 0, 0.225)], [0.009, 0.01, 0.0085, 0.012], n=8)
            k.pipe("blue", [(s * 0.012, 0, -0.03), (s * 0.026, 0, 0.09)], 0.0135, n=8)
            k.ball("steel", 0.02, s * 0.019, 0, 0.232, n=10, m=6, sx=0.5, sz=1.2)
        k.ball("brass", 0.015, 0, 0, -0.075, n=10, m=6)


def turner(k):
    with moved(k, IN_HAND["turner"]):
        k.pipe("blue", [(0, 0, -0.07), (0, 0, -0.06), (0, 0, 0.07), (0, 0, 0.08)], [0.011, 0.016, 0.0155, 0.011], n=10)
        k.pipe("steel", [(0, 0, 0.075), (0, -0.004, 0.14), (0, -0.026, 0.185)], 0.008, n=8)
        k.box("steel", 0.1, 0.005, 0.11, 0, -0.03, 0.238, bevel=0.0015, r=0.012)


def sponge(k):
    with moved(k, IN_HAND["sponge"]):
        k.box("leaf", 0.125, 0.014, 0.085, 0, -0.02, 0, bevel=0.004, r=0.014)
        k.box("mustard", 0.125, 0.034, 0.085, 0, -0.007, 0, bevel=0.009, r=0.014)


def dish(k):
    with moved(k, IN_HAND["dish"]):
        food.plates(k, count=1, r=0.135, rim="blue", n=28)


# --- What stays at the station and is moved with both hands --------------------------------------


def pin(k):
    """Along x, around its axis."""
    with k.at(rz=90):
        k.lathe("wood", [(0.012, -0.235), (0.018, -0.23), (0.02, -0.2), (0.014, -0.165), (0.014, -0.15)], n=14, crease=50)
        k.lathe("wood", [(0.026, -0.15), (0.032, -0.144), (0.032, 0.144), (0.026, 0.15), (0.014, 0.15), (0.014, 0.165), (0.02, 0.2), (0.018, 0.23), (0.012, 0.235), (0.001, 0.236)], n=18, crease=50)  # fmt: skip
        # A band on each side: you see it turn.
        for h in (-0.12, 0.12):
            k.lathe("blue", [(0.0325, h - 0.006), (0.0325, h + 0.006)], n=18, caps=(False, False))


def salad_bowl(k):
    with k.fine():
        k.lathe("wood", [(0.1, 0), (0.11, 0.008), (0.19, 0.06), (0.235, 0.13), (0.245, 0.15), (0.232, 0.153), (0.18, 0.085), (0.001, 0.06)], n=30, crease=50)
    for n in range(24):
        a = math.radians(n * 137.5)
        r = 0.12 * math.sqrt((n + 0.5) / 24)
        with k.at(r * math.cos(a), 0.1 + 0.05 * (1 - (r / 0.12) ** 2), r * math.sin(a)):
            food.petal(k, 0.1, 0.085, 90 - n * 137.5, 28 + 9 * (n % 3), tone=0.84 + 0.05 * (n % 4), color="basil" if n % 3 == 0 else "leaf", fine=True)
    for px, pz in ((0.06, 0.07), (-0.09, 0.03), (0.02, -0.09), (0.12, -0.03), (-0.04, 0.12)):
        k.ball("tomato", 0.028, px, 0.16 - 1.4 * (px * px + pz * pz), pz, n=12, m=7)


def bite_tomato(k):
    k.ball("tomato", 0.026, 0, 0.012, 0, n=10, m=6)


def patty(k):
    """The same upside down: it can be turned for ever."""
    with k.at(0, 0.017, 0):
        k.lathe("meat", [(0.056, -0.017), (0.066, -0.01), (0.068, 0), (0.066, 0.01), (0.056, 0.017), (0.001, 0.0175)], n=22, crease=70)
        for s in (-1, 1):
            for i in (-0.03, 0, 0.03):
                long = 2 * math.sqrt(0.054**2 - i * i)
                with k.at(rx=0 if s > 0 else 180):
                    k.box("coffee", 0.009, 0.0022, long, i, 0.0168, 0, bevel=0.0005)


def peel(k):
    """A wooden shovel with a loaf on it, its handle towards +z."""
    blade = [(0.1, 0.1), (0.05, 0.15), (-0.05, 0.15), (-0.1, 0.1), (-0.105, -0.11), (-0.085, -0.14), (0.085, -0.14), (0.105, -0.11)]
    k.prism("wood", blade, 0.012, bevel=0.004)
    k.pipe("wood", [(0, 0.006, 0.13), (0, 0.016, 0.2), (0, 0.02, 0.39)], [0.012, 0.014, 0.0155], n=10)
    k.ball("blue", 0.02, 0, 0.02, 0.395, n=12, m=7)
    food.loaf(k, 0, -0.01, 0.012, ry=0, s=0.8)


def chip_basket(k):
    """A wire basket of chips, its handle towards +z."""
    w, d, h = 0.25, 0.25, 0.085
    outline = rounded_rect(w, d, 0.03, 2)
    for q in (0.0, h):
        k.pipe("steel", [(px, q, pz) for px, pz in outline][::-1], 0.005, n=6, closed=True)
    for px, pz in outline:
        k.pipe("steel", [(px, 0, pz), (px, h, pz)], 0.003, n=4, caps=False)
    for i in range(5):
        for s in (-1, 1):
            q = (i - 2) * 0.045
            k.pipe("steel", [(q, 0, s * d / 2), (q, h, s * d / 2)], 0.003, n=4, caps=False)
            k.pipe("steel", [(s * w / 2, 0, q), (s * w / 2, h, q)], 0.003, n=4, caps=False)
    for i in range(30):
        a = i * 137.5
        r = 0.09 * math.sqrt((i + 0.5) / 30)
        with k.at(1.05 * r * math.cos(a), 0.033 + 0.022 * (i % 3), 0.95 * r * math.sin(a), ry=a, rx=(i * 37) % 50 - 25):
            k.box("mustard", 0.013, 0.013, 0.078, bevel=0.002, tone=0.9 + 0.05 * (i % 3))
    k.pipe("steel", [(0, h, d / 2), (0, h + 0.05, d / 2 + 0.05)], 0.007, n=8)
    k.pipe("blue", [(0, h + 0.045, d / 2 + 0.045), (0, h + 0.085, d / 2 + 0.17)], [0.013, 0.0165], n=10)


MODELS = {
    "knife": knife,
    "ladle": ladle,
    "tongs": tongs,
    "turner": turner,
    "sponge": sponge,
    "dish": dish,
    "pin": pin,
    "salad-bowl": salad_bowl,
    "bite-tomato": bite_tomato,
    "patty": patty,
    "peel": peel,
    "chip-basket": chip_basket,
    "oven-door": oven_door,
    "fridge-door": fridge_door,
    "pan": pan,
    "bite-carrot": bite_carrot,
    "bite-mushroom": bite_mushroom,
    "bite-basil": bite_basil,
    "pot-lid": pot_lid,
    "mixer-head": mixer_head,
    "mixer-whisk": mixer_whisk,
    "tap-water": tap_water,
    "drawer": drawer,
    "bell-dome": bell_dome,
    "bell-button": bell_button,
    "heat-lamp": heat_lamp,
    "flame": flame,
    "plate": plate,
    "tray": tray,
    "spike-ticket": spike_ticket,
}


def build(stage):
    for name, make in MODELS.items():
        stage.model(name, make)
