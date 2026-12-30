"""What the cooks hold: tools in a hand, and things that stand in front of them.

A tool is drawn with its handle on the origin and its useful end towards +Z, then put in the right
palm. The hand points to -X, its palm looks down and its thumb is on the +Z side.
"""

from math import cos, pi, radians, sin

import numpy as np

from rig import BONES, PALM_X, PAN_REACH, SHOULDER
from shapes import ball, hoop, join, lathe, rounded_box, slab, tube


def held(shape, angle, down=0.030, along=0.0):
    """Put a tool in the right palm. `angle` turns its end from the thumb to the fingers."""
    shape.turn("y", -radians(angle))
    return shape.move(-PALM_X - along, SHOULDER[1] - down, SHOULDER[2])


def upright(outline, thick, slot, bevel):
    """An outline (along Z, up) as a thin standing plate."""
    return slab(outline, -thick / 2, thick / 2, slot, bevel).map(lambda x, y, z: (z, y, x)).outward()


def knife():
    blade = upright(
        [(0.055, 0.020), (0.055, -0.040), (0.13, -0.041), (0.20, -0.026), (0.245, 0.006),
         (0.25, 0.016), (0.16, 0.021)],
        0.009, "steel", 0.0025,
    )
    handle = tube([(0, 0, -0.065), (0, 0, 0.0), (0, 0, 0.052)], [0.017, 0.019, 0.017], "blue", 8)
    collar = tube([(0, -0.004, 0.050), (0, -0.004, 0.060)], 0.016, "steel", 8)
    return held(join(blade, handle, collar).scale(1.25).move(0, 0, 0.045), 75).bone("knife")


def ladle():
    # Hangs from the hand: its bowl is on the side of the little finger.
    stick = tube([(0, 0, 0.09), (0, 0, -0.05), (0.0, 0, -0.215)], [0.010, 0.010, 0.009], "steel", 7)
    grip = tube([(0, 0, 0.095), (0, 0, 0.02)], 0.0155, "blue", 8)
    cup = lathe(
        [(-0.036, 0.012), (-0.030, 0.034), (-0.012, 0.049), (0.006, 0.052), (0.004, 0.045),
         (-0.014, 0.036), (-0.022, 0.014)], "steel", 12,
    ).turn("x", pi / 2).move(0, -0.030, -0.235)
    return held(join(stick, grip, cup), 12, 0.028).bone("ladle")


def spoon():
    stick = tube([(0, 0, -0.075), (0, 0, 0.05), (0, 0.004, 0.13)], [0.011, 0.0095, 0.009], "wood", 7)
    cup = ball(0.031, 0.014, 0.040, "wood", 10, 6).move(0, 0.004, 0.165)
    sauce = ball(0.022, 0.008, 0.029, "tomato", 9, 5).move(0, 0.015, 0.165)
    return held(join(stick, cup, sauce), 25).bone("spoon")


def mug():
    cup = lathe(
        [(-0.058, 0.044), (-0.052, 0.050), (0.050, 0.056), (0.058, 0.054), (0.054, 0.047),
         (0.032, 0.045)], "enamel", 16, close=(True, False),
    )
    rim = hoop(0.0535, 0.0535, 0.006, 0.006, "blue", 16, 6, 0.057)
    coffee = lathe([(0.030, 0.046), (0.034, 0.040)], "coffee", 14)
    ear = tube([(0, 0.034, 0.050), (0, 0.030, 0.082), (0, 0.0, 0.092), (0, -0.030, 0.080),
                (0, -0.034, 0.048)], 0.0085, "enamel", 6, up=(1, 0, 0))
    # Its axis follows the thumb, its handle is in the palm.
    shape = join(cup, rim, coffee, ear).scale(1.3).turn("x", pi / 2)
    return shape.move(-PALM_X - 0.030, SHOULDER[1] - 0.122, SHOULDER[2] + 0.012).bone("mug")


def pan():
    dish = lathe(
        [(-0.028, 0.085), (-0.024, 0.098), (0.014, 0.124), (0.020, 0.124), (0.019, 0.117),
         (-0.014, 0.094), (-0.016, 0.06)], "darkSteel", 20,
    ).move(-PAN_REACH, 0, 0)
    handle = tube([(0.055, 0.004, 0), (-0.06, 0.004, 0), (-0.155, 0.0, 0)],
                  [0.0165, 0.0165, 0.012], "darkSteel", 8, 0.75, (0, 1, 0))
    base = join(dish, handle).move(-PALM_X, SHOULDER[1] - 0.028, SHOULDER[2]).bone("pan")
    bits = []
    for i, (slot, a, r) in enumerate((
        ("tomato", 0.4, 0.052), ("leaf", 1.7, 0.058), ("carrot", 2.9, 0.050), ("broth", 4.1, 0.056),
        ("tomato", 5.2, 0.050), ("carrot", 0.0, 0.004),
    )):
        size = 0.027 + 0.004 * (i % 2)
        bits.append(ball(size, size * 0.72, size, slot, 8, 5, 2.8)
                    .turn("y", a).move(r * cos(a), 0.004 * (i % 3), r * sin(a)))
    x, y, z = BONES["toss"][0]
    return join(base, join(*bits).move(x, y, z).bone("toss"))


def sponge():
    pts = rounded_box(0.095, 0.070, 0.016, 2)
    soft = slab(pts, -0.013, 0.013, "broth", 0.004)
    scour = slab(pts, -0.022, -0.012, "leaf", 0.002)
    shape = join(scour, soft).turn("x", -pi / 2)
    foam = [ball(r, r, r, "enamel", 7, 5).move(x, -0.012, z) for x, z, r in
            ((0.045, 0.03, 0.017), (-0.040, 0.034, 0.013), (0.03, -0.036, 0.014), (-0.05, -0.02, 0.016))]
    return join(shape, *foam).move(-PALM_X - 0.02, SHOULDER[1] - 0.062, SHOULDER[2]).bone("sponge")


def paper(w, h, header, lines, zig=0):
    """A sheet standing up, printed on both sides."""
    if zig:
        bottom = [(-w / 2 + w * i / zig, -h / 2 + (0.0 if i % 2 else 0.010)) for i in range(zig + 1)]
        outline = bottom + [(w / 2, h / 2), (-w / 2, h / 2)]
    else:
        outline = rounded_box(w, h, 0.012, 2)
    sheet = [slab(outline, -0.003, 0.003, "paper", 0.001)]
    for k in (-1, 1):
        bar = slab(rounded_box(w * 0.80, h * 0.13, 0.006, 1), 0.0025, 0.0048, header)
        rows = [bar.move(0, h * 0.34, 0)]
        for i in range(lines):
            wide = w * (0.74 if i % 3 != 2 else 0.46)
            y = h * (0.16 - 0.145 * i)
            left = -w * 0.37 + wide / 2
            line = slab([(-wide / 2, -0.004), (wide / 2, -0.004), (wide / 2, 0.004),
                         (-wide / 2, 0.004)], 0.0025, 0.0042, "tape")
            rows.append(line.move(left, y, 0))
        side = join(*rows)
        sheet.append(side if k > 0 else side.turn("y", pi))
    return join(*sheet)


def card():
    return paper(0.250, 0.300, "blue", 5).bone("card")


def ticket():
    shape = paper(0.140, 0.215, "blue", 4, 7)
    # Pinched at its top between the thumb and the palm, it hangs past the fingers.
    shape.turn("z", pi / 2).turn("x", pi / 2)
    return shape.move(-PALM_X - 0.170, SHOULDER[1] - 0.030, SHOULDER[2] + 0.012).bone("ticket")


def tray():
    disc = lathe(
        [(0.0, 0.140), (0.004, 0.150), (0.020, 0.158), (0.021, 0.150), (0.009, 0.142), (0.008, 0.08)],
        "enamel", 24,
    )
    rim = hoop(0.156, 0.156, 0.0055, 0.0055, "blue", 24, 6, 0.021)
    food = [
        ball(0.040, 0.036, 0.040, "tomato", 11, 7).move(-0.045, 0.043, 0.020),
        ball(0.010, 0.006, 0.010, "leaf", 6, 4).move(-0.045, 0.079, 0.020),
        ball(0.036, 0.032, 0.036, "tomato", 11, 7).move(0.030, 0.040, 0.060),
        ball(0.010, 0.006, 0.010, "leaf", 6, 4).move(0.030, 0.072, 0.060),
        tube([(-0.06, 0.030, -0.070), (0.01, 0.030, -0.055), (0.085, 0.024, -0.030)],
             [0.024, 0.020, 0.009], "carrot", 8, up=(0, 1, 0)),
        tube([(-0.065, 0.032, -0.072), (-0.105, 0.045, -0.085)], [0.009, 0.014], "leaf", 6),
    ]
    # On an open palm: the hand is upside down when it carries it.
    shape = join(disc, rim, *food).turn("x", pi)
    return shape.move(PALM_X + 0.005, SHOULDER[1] - 0.046, SHOULDER[2]).bone("tray")


def dinner_plate(r=0.155):
    disc = lathe(
        [(0.0, r * 0.55), (0.003, r * 0.62), (0.020, r * 0.97), (0.024, r), (0.021, r * 0.94),
         (0.010, r * 0.62), (0.009, r * 0.4)], "enamel", 24,
    )
    return join(disc, hoop(r * 0.985, r * 0.985, 0.0048, 0.0042, "blue", 24, 6, 0.0235))


def dish():
    shape = dinner_plate(0.135).turn("x", pi / 2).turn("x", pi / 2)
    # Upright, held by its edge: it goes up with the thumb.
    return shape.move(PALM_X + 0.01, SHOULDER[1] - 0.040, SHOULDER[2] + 0.135).bone("dish")


def plate():
    """Tonight's dish: a nest of pasta, tomatoes and a basil leaf."""
    parts = [dinner_plate()]
    for i, (r, y, k) in enumerate(((0.072, 0.026, 0.021), (0.052, 0.044, 0.021), (0.030, 0.060, 0.020))):
        ring = hoop(r, r, k, k * 0.95, "broth", 16, 7, y)
        ring.map(lambda x, yy, z, i=i: (x, yy + 0.006 * sin(3 * np.arctan2(z, x) + i * 2), z))
        parts.append(ring)
    parts.append(ball(0.034, 0.020, 0.034, "tomato", 11, 6).move(0, 0.080, 0))
    for a in (0.5, 2.6, 4.7):
        parts.append(ball(0.021, 0.019, 0.021, "tomato", 9, 6)
                     .move(0.098 * cos(a), 0.034, 0.098 * sin(a)))
    for k in (-1, 1):
        leaf = ball(0.030, 0.006, 0.017, "leaf", 9, 5).move(0.024, 0, 0).turn("z", 0.45)
        parts.append(leaf.turn("y", 0.6 + k * 1.1).move(0, 0.098, 0))
    return join(*parts).bone("plate")


def veg():
    """A carrot being cut, along X: the slices are on the side of the knife."""
    root = tube([(0.02, 0.030, 0), (0.09, 0.029, 0), (0.17, 0.024, 0)], [0.030, 0.029, 0.022],
                "carrot", 10, up=(0, 1, 0))
    tops = [tube([(0.185, 0.026, 0), (0.235, 0.040 + 0.012 * k, 0.022 * k)], [0.007, 0.014], "leaf", 6)
            for k in (-1, 0, 1)]
    slices = []
    for x, z, lean in ((-0.035, 0.004, 0.35), (-0.072, -0.010, 0.75), (-0.105, 0.012, 1.45),
                       (-0.085, 0.052, 1.5), (-0.140, -0.026, 1.5)):
        coin = lathe([(-0.006, 0.026), (0.006, 0.026)], "carrot", 10).turn("z", pi / 2 - lean)
        slices.append(coin.move(x, 0.007 + 0.022 * cos(lean), z))
    return join(root, *tops, *slices).bone("veg")


def pot():
    """A small copper pan with its handle on the left."""
    body = lathe(
        [(0.0, 0.098), (0.006, 0.106), (0.085, 0.110), (0.096, 0.115), (0.100, 0.111),
         (0.094, 0.102), (0.064, 0.100)], "copper", 20, close=(True, False),
    )
    soup = lathe([(0.062, 0.102), (0.066, 0.06)], "tomato", 18)
    handle = tube([(0.105, 0.072, 0), (0.17, 0.082, 0), (0.255, 0.098, 0)], [0.013, 0.012, 0.015],
                  "darkSteel", 8, 0.7, (0, 1, 0))
    leaf = ball(0.020, 0.004, 0.012, "leaf", 8, 4).move(-0.045, 0.068, 0.030)
    return join(body, soup, handle, leaf).bone("pot")


def bowl():
    shell = lathe(
        [(0.0, 0.055), (0.005, 0.064), (0.040, 0.118), (0.085, 0.145), (0.092, 0.145),
         (0.088, 0.137), (0.050, 0.108)], "enamel", 22, close=(True, False),
    )
    rim = hoop(0.1435, 0.1435, 0.006, 0.0055, "blue", 22, 6, 0.091)
    leaves = [ball(0.112, 0.030, 0.112, "leaf", 14, 6).move(0, 0.066, 0)]
    for i in range(7):
        a = 2 * pi * i / 7
        r = 0.066 if i % 2 else 0.082
        leaf = ball(0.045, 0.014, 0.032, "leaf", 8, 5).turn("z", 0.5).turn("y", -a)
        leaves.append(leaf.move(r * cos(a), 0.092, r * sin(a)))
    for a, r in ((0.3, 0.035), (2.3, 0.045), (4.4, 0.040)):
        leaves.append(ball(0.022, 0.019, 0.022, "tomato", 9, 6).move(r * cos(a), 0.105, r * sin(a)))
    return join(shell, rim, *leaves).bone("bowl")


def dough():
    return ball(0.115, 0.040, 0.095, "dough", 16, 9, 2.3).map(
        lambda x, y, z: (x, max(y, -0.024) + 0.024, z)
    ).bone("dough")


def pin():
    roll = tube([(-0.125, 0, 0), (0, 0, 0), (0.125, 0, 0)], [0.034, 0.035, 0.034], "wood", 12)
    ends = [tube([(k * 0.150, 0, 0), (k * 0.215, 0, 0)], 0.0165, "blue", 8) for k in (-1, 1)]
    return join(roll, *ends).bone("pin")


def tomato():
    fruit = ball(0.045, 0.039, 0.045, "tomato", 12, 8)
    star = [tube([(0, 0.038, 0), (0.024 * cos(a), 0.038, 0.024 * sin(a))], [0.006, 0.003], "leaf", 5,
                 up=(0, 1, 0)) for a in np.linspace(0, 2 * pi, 6)[:-1]]
    return join(fruit, *star).bone("tomato")


def bell():
    base = lathe([(0.0, 0.100), (0.006, 0.104), (0.018, 0.102), (0.022, 0.092)], "blue", 20)
    dome = [(0.020, 0.086), (0.030, 0.087)]
    dome += [(0.030 + 0.062 * sin(a), 0.086 * cos(a)) for a in np.linspace(0.25, 1.45, 6)]
    shape = join(base, lathe(dome, "brass", 20)).bone("bell")
    knob = lathe([(0.086, 0.010), (0.104, 0.010), (0.106, 0.018), (0.114, 0.018), (0.118, 0.010)],
                 "brass", 10).bone("bellTop")
    return join(shape, knob)


def props():
    makers = (knife, ladle, spoon, mug, pan, sponge, ticket, card, tray, dish, plate, veg, pot, bowl,
              dough, pin, tomato, bell)
    return {make.__name__: make() for make in makers}


