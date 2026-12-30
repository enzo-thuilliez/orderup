"""Bones of the cook: where each joint is at rest, and what it hangs from.

At rest the arms point sideways, palms down. The scene gives every bone the axes of the world, so
only these positions matter. `packages/web/src/scene/cook/` animates them.
"""

SHOULDER = (0.225, 0.955, -0.005)
UPPER_ARM = 0.205
FOREARM = 0.200
HIP = (0.115, 0.42, 0.0)
KNEE_Y = 0.255
ANKLE_Y = 0.09
MOUTH = (0.0, 1.262)
EYE = (0.137, 1.375)
BROW = (0.14, 1.475)
#: The middle of the palm, from the wrist.
PALM = 0.065

_sx, _sy, _sz = SHOULDER
ELBOW_X = _sx + UPPER_ARM
WRIST_X = ELBOW_X + FOREARM
PALM_X = WRIST_X + PALM

BONES = {
    "root": ((0, 0, 0), None),
    "hips": ((0, 0.44, 0), "root"),
    "spine": ((0, 0.62, 0), "hips"),
    "chest": ((0, 0.82, 0), "spine"),
    "head": ((0, 1.09, 0), "chest"),
    "puff": ((0, 1.72, -0.03), "head"),
    "scarf": ((0, 1.02, 0.19), "chest"),
    "apron": ((0, 0.655, 0.0), "hips"),
}

for side, k in (("R", -1), ("L", 1)):
    BONES |= {
        f"arm{side}": ((k * _sx, _sy, _sz), "chest"),
        f"fore{side}": ((k * ELBOW_X, _sy, _sz), f"arm{side}"),
        f"hand{side}": ((k * WRIST_X, _sy, _sz), f"fore{side}"),
        f"leg{side}": ((k * HIP[0], HIP[1], HIP[2]), "hips"),
        f"shin{side}": ((k * HIP[0], KNEE_Y, 0), f"leg{side}"),
        f"foot{side}": ((k * HIP[0], ANKLE_Y, 0), f"shin{side}"),
    }

# The face: one bone per feature. A feature is hidden by a scale of zero.
for side, k in (("R", -1), ("L", 1)):
    at = (k * EYE[0], EYE[1], 0.3)
    BONES |= {
        f"eye{side}": (at, "head"),
        f"arc{side}": (at, "head"),
        f"sleep{side}": (at, "head"),
        f"wince{side}": (at, "head"),
        f"brow{side}": ((k * BROW[0], BROW[1], 0.3), "head"),
    }
for mouth in ("smile", "frown", "grin", "oh", "wobble"):
    BONES[mouth] = ((*MOUTH, 0.31), "head")
BONES["tongue"] = ((0.03, 1.25, 0.31), "head")

# Tools in the right hand, then in the left one.
for tool in ("knife", "ladle", "spoon", "mug", "pan", "sponge", "ticket"):
    BONES[tool] = ((-PALM_X, _sy, _sz), "handR")
for tool in ("tray", "dish"):
    BONES[tool] = ((PALM_X, _sy, _sz), "handL")
#: The middle of the frying pan. What cooks in it can leave it.
PAN_REACH = 0.285
BONES["toss"] = ((-PALM_X - PAN_REACH, _sy - 0.02, _sz), "pan")
# These stand somewhere or are held by both hands: the scene places them.
for thing in ("veg", "pot", "bowl", "dough", "pin", "plate", "card", "tomato", "bell"):
    BONES[thing] = ((0, 0, 0), "root")
BONES["bellTop"] = ((0, 0.105, 0), "bell")
