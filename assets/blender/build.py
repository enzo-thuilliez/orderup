"""Rebuilds the kitchen's models: python assets/blender/build.py, then npm run assets.

Writes assets/src/*.glb and packages/web/src/scene/kitchenParts.json (where the moving parts
stand and where the cooks put their hands).
"""

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy  # noqa: E402
from kit.model import bake_shade, export, mesh_of, to_object  # noqa: E402
from kit.stage import ROOT, Stage  # noqa: E402

SETS = ("moving", "hot_line", "islands", "service", "room", "patio")


def build_stage():
    stage = Stage()
    for name in SETS:
        getattr(__import__(f"sets.{name}"), name).build(stage)
    return stage


def report(stage):
    """Triangles by group, most first: what to simplify when the kitchen gets heavy."""
    counts = {}
    for kit in stage.still.values():
        for p in kit.parts:
            counts[p.group] = counts.get(p.group, 0) + sum(len(f) - 2 for f in p.faces)
    for name, n in sorted(counts.items(), key=lambda c: -c[1]):
        print(f"{n:7} {name}")
    print(f"{sum(counts.values()):7} in all")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stage = build_stage()
    report(stage)
    if "--dry" in sys.argv:
        return
    out = ROOT / "assets/src"
    still = {name: mesh_of(kit.parts) for name, kit in stage.still.items()}
    # Moving parts get no shade from the kitchen, nor give any: they would leave a stain behind.
    bake_shade(list(still.values()), [])
    for name, mesh in still.items():
        export([to_object(name, mesh)], out / f"{name}.glb")
    parts = {name: mesh_of(kit.parts) for name, kit in stage.moving.items()}
    for mesh in parts.values():
        bake_shade([mesh], [])
    export([to_object(name, mesh) for name, mesh in parts.items()], out / "parts.glb")
    where = {"stations": stage.stations, "places": stage.places}
    lines = [f"  {json.dumps(k)}: [\n" + ",\n".join(f"    {json.dumps(v)}" for v in vs) + "\n  ]" for k, vs in where.items()]
    target = ROOT / "packages/web/src/scene/kitchenParts.json"
    target.write_text("{\n" + ",\n".join(lines) + "\n}\n")
    # Format it like the rest of the page.
    subprocess.run(["npx", "prettier", "--write", str(target)], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
