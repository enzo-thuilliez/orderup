"""The whole kitchen while it is built: still parts, moving parts, and where they go."""

import json
import math
import subprocess
from pathlib import Path

import numpy as np

from .shapes import Kit

ROOT = Path(__file__).resolve().parents[3]


def app_values(module, *names):
    """Constants of a TypeScript module without imports: positions and colours have one source."""
    code = (
        f"const m = await import({json.dumps(str(ROOT / 'packages/web/src' / module))});"
        f"console.log(JSON.stringify(Object.fromEntries({json.dumps(names)}.map((n) => [n, m[n]]))))"
    )
    out = subprocess.run(
        ["node", "--no-warnings", "--input-type=module", "-e", code], capture_output=True, text=True, check=True
    )
    return json.loads(out.stdout)


class Stage:
    def __init__(self):
        self.layout = app_values(
            "logic/layout.ts",
            "ROOM", "WALL_HEIGHT", "DOOR", "PATIO", "COFFEE_TABLE", "COFFEE_TABLE_RADIUS", "ISLAND_XS",
            "ISLAND", "BACK_COUNTER", "PASS", "PASS_XS", "STATIONS", "TABLES", "STOOL_XS", "STOOL_Z",
        )  # fmt: skip
        # Everything that never moves, by file.
        self.still = {}
        # Moving parts, built around their pivot.
        self.moving = {}
        self.places = []
        self.stations = [None] * len(self.layout["STATIONS"])

    def kit(self, name):
        return self.still.setdefault(name, Kit())

    def model(self, name, build):
        """The moving part `name`, built once."""
        if name not in self.moving:
            self.moving[name] = Kit()
            build(self.moving[name])

    def place(self, kit, model, x=0.0, y=0.0, z=0.0, ry=0.0, station=None, role=None):
        """Put a copy of a moving part in the current frame of `kit`."""
        with kit.at(x, y, z, ry=ry):
            f = kit.frame
        place = {
            "model": model,
            "at": [round(float(v), 4) for v in f[:3, 3]],
            "turn": round(math.atan2(f[0, 2], f[0, 0]), 4),
        }
        if abs(f[1, 1] - 1) > 1e-6:
            # Lying or leaning: a turn around y is not enough.
            place["quat"] = [round(v, 4) for v in quaternion(f[:3, :3])]
        if kit.name:
            place["group"] = kit.name
        if station is not None:
            place["station"] = station
        if role is not None:
            place["role"] = role
        self.places.append(place)

    def station(self, index, kind, kit, points):
        """`points`: what the cook works on that doesn't move, by name, in the frame of `kit`."""
        world = {
            name: [round(float(v), 4) for v in (kit.frame @ np.array([*p, 1.0]))[:3]]
            for name, p in points.items()
        }
        self.stations[index] = {"kind": kind, "points": world}


def quaternion(m):
    """x, y, z, w of a rotation matrix."""
    w = math.sqrt(max(0.0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    if w > 1e-3:
        return [float(v) / (4 * w) for v in (m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1])] + [float(w)]
    # Half a turn: the axis is the longest column of m + 1.
    axes = m + np.eye(3)
    axis = axes[:, int(np.argmax(np.linalg.norm(axes, axis=0)))]
    return [float(v) for v in axis / np.linalg.norm(axis)] + [0.0]
