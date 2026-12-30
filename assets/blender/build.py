"""Rebuilds the kitchen's models: python assets/blender/build.py, then npm run assets.

Writes assets/src/*.glb and packages/web/src/scene/kitchenParts.json (where the moving parts
stand and where the cooks put their hands).
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy  # noqa: E402
from kit.model import bake_shade, export, mesh_of, to_object  # noqa: E402
from kit.stage import ROOT, Stage  # noqa: E402

SETS = ("moving", "hot_line", "islands")


def build_stage():
    stage = Stage()
    for name in SETS:
        getattr(__import__(f"sets.{name}"), name).build(stage)
    return stage
