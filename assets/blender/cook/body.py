"""The body: jacket, neckerchief, apron, sleeves, mittens, legs and shoes."""

from math import cos, pi, sin

import numpy as np

from rig import ANKLE_Y, ELBOW_X, HIP, KNEE_Y, PALM_X, SHOULDER, WRIST_X
from shapes import Shape, ball, grid, hoop, join, lathe, mix, rounded_box, slab, smooth, tube

#: Height, half width, half depth, shift forward.
TORSO = [
    (0.395, 0.215, 0.200, 0.0),
    (0.415, 0.268, 0.245, 0.0),
    (0.470, 0.288, 0.268, 0.004),
    (0.550, 0.298, 0.282, 0.010),
    (0.640, 0.296, 0.280, 0.012),
    (0.730, 0.284, 0.262, 0.010),
    (0.820, 0.266, 0.238, 0.006),
    (0.900, 0.246, 0.212, 0.002),
    (0.965, 0.218, 0.182, 0.0),
    (1.015, 0.176, 0.150, 0.0),
    (1.050, 0.128, 0.118, 0.0),
]
POWER = 2.25
WAIST = 0.655


def girth(y):
    """Half width, half depth and shift of the torso at a height."""
    ys = [p[0] for p in TORSO]
    return tuple(float(np.interp(y, ys, [p[i] for p in TORSO])) for i in (1, 2, 3))


def on_torso(angle, y, off=0.0):
    """A point of the torso's surface. Angle 0 is the front, a quarter turn is the left side."""
    rx, rz, z0 = girth(y)
    s, c = sin(angle), cos(angle)
    k = (abs(s) ** POWER + abs(c) ** POWER) ** (-1 / POWER)
    return ((rx + off) * s * k, y, z0 + (rz + off) * c * k)


def torso_skin(x, y, z):
    spine = smooth(0.50, 0.70, y)
    chest = smooth(0.70, 0.90, y)
    return {"hips": 1 - spine, "spine": spine * (1 - chest), "chest": chest}


def patch(angles, heights, off, slot, edge=0.004):
    """A piece of cloth on the torso: `angles(v)` gives both sides at a height, `off` lifts it."""
    cols = 9
    rows = []
    for y in heights:
        a, b = angles(y)
        row = [on_torso(a, y, -edge), on_torso(a, y, off)]
        row += [on_torso(mix(a, b, i / cols), y, off) for i in range(1, cols)]
        rows.append(row + [on_torso(b, y, off), on_torso(b, y, -edge)])
    for y, at in ((heights[0], 0), (heights[-1], len(rows))):
        a, b = angles(y)
        row = [on_torso(mix(a, b, i / cols), y, -edge) for i in range(cols + 1)]
        rows.insert(at, [row[0], *row, row[-1]])
    middle = (heights[0] + heights[-1]) / 2
    return grid(rows, slot, wrap=False).outward((0, middle, 0))


def button(angle, y):
    p = np.array(on_torso(angle, y, 0.012))
    out = p - np.array(on_torso(angle, y, 0.0))
    out = out / np.linalg.norm(out)
    side = np.cross((0, 1, 0), out)
    side = side / np.linalg.norm(side)
    shape = lathe([(-0.006, 0.021), (0.005, 0.022), (0.011, 0.017)], "blue", 12)
    return shape.frame(p, side, out, np.cross(side, out)).skin(torso_skin)


def jacket():
    torso = lathe(TORSO, "jacket", 26, POWER).skin(torso_skin)

    # The front that crosses over, wider at the top, with a blue edge.
    def wide(y):
        return mix(0.40, 0.66, smooth(0.62, 0.98, y))

    heights = [0.985, 0.93, 0.87, 0.81, 0.75, 0.69, 0.63]
    front = patch(lambda y: (-wide(y), wide(y)), heights, 0.010, "jacket").skin(torso_skin)
    edges = []
    for k in (-1, 1):
        line = [on_torso(k * wide(y), y, 0.010) for y in heights]
        edges.append(tube(line, 0.0065, "blue", 4).skin(torso_skin))
    buttons = [
        button(k * a, y) for y, a in ((0.905, 0.40), (0.82, 0.34), (0.735, 0.29)) for k in (-1, 1)
    ]
    # A blank name tag: a strip of blue tape on the chest.
    tag = slab(rounded_box(0.088, 0.034, 0.003, 1), 0, 0.005, "tape", 0.001)
    p = np.array(on_torso(0.86, 0.865, 0.0035))
    out = np.array(on_torso(0.86, 0.865, 0.1)) - p
    out[1] += 0.022
    out = out / np.linalg.norm(out)
    side = np.cross((0.06, 1, 0), out)
    side = side / np.linalg.norm(side)
    tag.frame(p, side, np.cross(out, side), out).skin(torso_skin)
    neck = lathe([(1.00, 0.112), (1.05, 0.118), (1.13, 0.125)], "skin", 16).bone("chest")
    return join(torso, neck, front, *edges, *buttons, tag)


#: Gingham: white, half tone and full tone.
CHECK = ("scarfLight", "scarfMid", "scarf")


def checked(shape, columns, rows, size=1):
    """Colour the first `rows` x `columns` faces of a grid as gingham squares."""
    for r in range(rows):
        for c in range(columns):
            shape.slots[r * columns + c] = CHECK[(r // size) % 2 + (c // size) % 2]
    return shape


def neckerchief():
    roll = checked(hoop(0.168, 0.158, 0.052, 0.046, "scarf", 24, 8), 24, 8)
    # Higher at the back, lower at the front, like a rolled scarf.
    roll.map(lambda x, y, z: (x, y + 1.060 - 0.15 * z, z)).bone("chest")
    knot = ball(0.040, 0.034, 0.030, "scarf", 9, 6).move(0, 1.022, 0.212).bone("scarf")
    tails = []
    for k, length, lean in ((-1, 0.135, 0.44), (1, 0.115, 0.50)):
        rows = []
        steps = 6
        for i in range(steps + 1):
            t = i / steps
            w = mix(0.018, 0.040, smooth(0, 0.6, t)) * (1 - 0.92 * smooth(0.55, 1.0, t))
            d = length * t
            cx, cy = k * sin(lean) * d, -cos(lean) * d
            ux, uy = cos(lean), k * sin(lean)
            z = 0.012 * sin(pi * t) - 0.004 * t
            front = [(cx + ux * w * s, cy + uy * w * s, z + 0.007) for s in (-1, 0, 1)]
            back = [(cx + ux * w * s, cy + uy * w * s, z - 0.007) for s in (1, 0, -1)]
            rows.append(front + back)
        tail = grid(rows, "scarf", True, rows[0][1], rows[-1][1]).outward()
        tails.append(checked(tail, 6, steps).move(0, 1.012, 0.222).bone("scarf"))
    return join(roll, knot, *tails)


def apron():
    """A waist apron: a band all round, a skirt open at the back, a pocket and a bow."""

    def skin(x, y, z):
        drop = smooth(WAIST, 0.36, y)
        front = max(0.0, z) / 0.3
        thigh = 0.35 * smooth(0.52, 0.34, y) * front
        side = smooth(-0.09, 0.09, x)
        free = 0.55 * drop * front
        return {
            "hips": 1 - thigh - free,
            "apron": free,
            "legL": thigh * side,
            "legR": thigh * (1 - side),
        }

    half = 2.05
    cols, drops = 22, [0.0, 0.12, 0.42, 0.75, 1.0]

    def cloth(angle, t, off):
        y = WAIST - 0.335 * t
        # Its corners are round.
        y += 0.075 * smooth(0.72, 1.0, abs(angle) / half) * t
        x, _, z = on_torso(angle, max(y, 0.47), off + 0.012 + 0.030 * t * t)
        ripple = 1 + 0.018 * t * cos(angle * 7)
        return (x * ripple, y, z * ripple)

    outer = [[cloth(half * (2 * i / cols - 1), t, 0.007) for i in range(cols + 1)] for t in drops]
    inner = [[cloth(half * (2 * i / cols - 1), t, -0.004) for i in range(cols + 1)] for t in drops]
    skirt = grid(outer + inner[::-1], "apron", wrap=False)
    outside = Shape(skirt.verts, skirt.faces[: (len(drops) - 1) * cols], "apron")
    if outside.outward((0, 0.5, 0)).faces[0] != skirt.faces[0]:
        skirt.faces = [f[::-1] for f in skirt.faces]
    skirt.skin(skin)

    lines = []
    for dy, off in ((-0.024, 0.006), (-0.021, 0.019), (0.021, 0.019), (0.024, 0.004)):
        lines.append([on_torso(2 * pi * i / 24, WAIST + dy, off) for i in range(24)])
    belt = grid(lines, "apron").outward((0, WAIST, 0)).skin(skin)

    def pocket_point(u, v, lift):
        return cloth(u * 0.42, mix(0.30, 0.72, v), 0.007 + lift)

    rows = []
    for v, lift in (
        (0, -0.004), (0, 0.010), (0.16, 0.012), (0.55, 0.012), (0.86, 0.011), (1, 0.008), (1, -0.004)
    ):
        narrow = 1 - 0.10 * v - 0.12 * smooth(0.8, 1, v)
        us = [-1, -1, -0.5, 0, 0.5, 1, 1]
        lifts = [-0.004, lift, lift, lift, lift, lift, -0.004]
        rows.append([pocket_point(u * narrow, v, k) for u, k in zip(us, lifts)])
    pocket = grid(rows, "apron", wrap=False).outward((0, 0.5, 0)).skin(skin)
    line = [pocket_point(u, 0.02, 0.012) for u in (-0.96, -0.5, 0, 0.5, 0.96)]
    hem = tube(line, 0.006, "jacket", 6).skin(skin)

    # The bow at the back.
    back = np.array(on_torso(pi, WAIST, 0.028))
    bow = [ball(0.024, 0.022, 0.018, "apron", 7, 5).move(*back)]
    for k in (-1, 1):
        loop = ball(0.052, 0.030, 0.014, "apron", 8, 5).move(k * 0.060, 0, 0)
        bow.append(loop.turn("z", k * 0.28).move(*back))
        line = [(k * 0.010, -0.01, 0), (k * 0.030, -0.07, -0.010), (k * 0.045, -0.145, -0.006)]
        path = [back + np.array(p) for p in line]
        bow.append(tube(path, [0.011, 0.014, 0.017], "apron", 6, 0.4))
    return join(skirt, belt, pocket, hem, join(*bow).bone("hips"))


def around_arm(profile, slot, n=12, start=None):
    """Rings around the arm: (distance from the shoulder, radius)."""
    sx, sy, sz = SHOULDER
    rows = []
    for d, r in profile:
        angles = [2 * pi * i / n for i in range(n)]
        rows.append([(sx + d, sy + r * cos(a), sz + r * sin(a)) for a in angles])
    shape = grid(rows, slot, True, start)
    # The widest ring looks away from the arm.
    k = max(range(len(profile) - 1), key=lambda i: profile[i][1] + profile[i + 1][1])
    f = shape.verts[list(shape.faces[k * n])]
    away = f.mean(axis=0) - np.array([f[:, 0].mean(), sy, sz])
    if np.cross(f[1] - f[0], f[2] - f[0]) @ away < 0:
        shape.faces = [q[::-1] for q in shape.faces]
    return shape


def arm():
    """The left arm, pointing to +X, palm down and thumb forward."""
    sx, sy, sz = SHOULDER

    def skin(x, y, z):
        # Wide enough for the elbow to bend like a stuffed sleeve.
        elbow = smooth(ELBOW_X - 0.060, ELBOW_X + 0.060, x)
        return {"armL": 1 - elbow, "foreL": elbow}

    line = [
        (-0.070, 0.050), (-0.045, 0.082), (0.0, 0.096), (0.05, 0.094), (0.095, 0.089),
        (0.135, 0.085), (0.170, 0.083), (0.205, 0.082), (0.240, 0.081), (0.275, 0.080),
        (0.315, 0.081), (0.358, 0.084),
    ]
    sleeve = around_arm(line, "jacket", 12, (sx - 0.08, sy, sz)).skin(skin)
    cuff = around_arm(
        [(0.340, 0.078), (0.338, 0.092), (0.352, 0.097), (0.390, 0.100), (0.404, 0.094),
         (0.400, 0.060), (0.392, 0.02)],
        "jacket",
    ).bone("foreL")
    piping = around_arm(
        [(0.333, 0.082), (0.330, 0.096), (0.339, 0.1005), (0.348, 0.096), (0.346, 0.082)], "blue"
    ).bone("foreL")

    # A mitten: a soft palm, flatter towards the fingertips, and a thumb.
    palm = ball(0.066, 0.102, 0.083, "skin", 12, 8, 2.2).turn("z", -pi / 2)

    def shape(x, y, z):
        tip = max(0.0, x) / 0.102
        return (x, y * (1 - 0.22 * tip) - 0.016 * tip * tip, z * (1 - 0.06 * tip))

    palm.map(shape).move(PALM_X + 0.022, sy, sz).bone("handL")
    thumb = tube(
        [
            (PALM_X - 0.030, sy - 0.004, sz + 0.050),
            (PALM_X - 0.006, sy - 0.012, sz + 0.092),
            (PALM_X + 0.022, sy - 0.018, sz + 0.110),
        ],
        [0.031, 0.034, 0.030], "skin", 7, up=(0, 1, 0),
    ).bone("handL")
    return join(sleeve, cuff, piping, palm, thumb)


def leg():
    """The left leg and its kitchen clog."""
    hx = HIP[0]

    def skin(x, y, z):
        knee = smooth(KNEE_Y + 0.055, KNEE_Y - 0.055, y)
        foot = smooth(ANKLE_Y + 0.02, ANKLE_Y - 0.01, y)
        return {"legL": 1 - knee, "shinL": knee * (1 - foot), "footL": foot}

    trouser = lathe(
        [(0.080, 0.090), (0.086, 0.104), (0.105, 0.106), (0.15, 0.100), (0.19, 0.099),
         (0.225, 0.101), (0.255, 0.103), (0.285, 0.106), (0.32, 0.111), (0.37, 0.115),
         (0.43, 0.110), (0.47, 0.07)],
        "trousers", 12,
    ).move(hx, 0, 0).skin(skin)

    def last(y, grow, z0=0.052, front=0.150, back=0.112, w=0.086):
        """Outline of the shoe at a height: round toe, narrower heel."""
        out = []
        for i in range(16):
            a = 2 * pi * i / 16
            s, c = sin(a), cos(a)
            depth = front if c > 0 else back
            wide = w * (1.0 + 0.10 * c)
            k = (abs(s) ** 2.4 + abs(c) ** 2.4) ** (-1 / 2.4)
            out.append((hx + 0.008 + (wide + grow) * s * k, y, z0 + (depth + grow) * c * k))
        return out

    sole = grid(
        [last(0.0, -0.006), last(0.006, 0.004), last(0.026, 0.006), last(0.032, 0.0)],
        "enamel", True, (hx, 0, 0.05), (hx, 0.032, 0.05),
    ).outward()
    # The upper slopes from the instep down to a round toe.
    rows = []
    for t in (0.0, 0.2, 0.45, 0.68, 0.86, 0.96):
        shrink = 1 - (1 - (1 - t**2.4) ** (1 / 2.4)) * 0.92
        rows.append([
            (
                hx + 0.008 + (x - hx - 0.008) * shrink,
                0.030 + 0.092 * t - 0.020 * smooth(0.05, 0.2, z) * t,
                mix(0.030, 0.052, shrink) + (z - 0.052) * shrink,
            )
            for x, _, z in last(0, 0.001)
        ])
    upper = grid(rows, "shoe", True, None, (hx, 0.122, 0.03)).outward((hx, 0.05, 0.05))
    return join(trouser, sole.bone("footL"), upper.bone("footL"))


def body():
    left_arm, left_leg = arm(), leg()
    return {
        "torso": join(jacket(), neckerchief()),
        "apron": apron(),
        "arms": join(left_arm, left_arm.mirrored()),
        "legs": join(left_leg, left_leg.mirrored()),
    }
