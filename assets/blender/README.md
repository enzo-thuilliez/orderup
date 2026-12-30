# The kitchen, in Blender

Python scripts that model the kitchen: no .blend file, no downloaded model.

```sh
pip install bpy                    # Blender as a Python module, needs Python 3.13
python assets/blender/build.py     # writes assets/src/*.glb and kitchenParts.json, about 2 minutes
npm run assets                     # compresses them for the page
```

`build.py --dry` only counts the triangles of each group. The same scripts always give the same
files.

To look at a group or a moving part up close, rendered with Cycles:

```sh
python assets/blender/look.py grill --out grill.png --views hero,front,top
python assets/blender/look.py all --out all.png --views overview
```

- `kit/`: shapes (rounded boxes, turned profiles, pipes), food, furniture, baked shade.
- `sets/`: one script per part of the kitchen. Each fills a `Stage` (`kit/stage.py`).
- Metres, y up, z towards the viewer, like in the page. Positions come from
  `packages/web/src/logic/layout.ts` and colours from `packages/web/src/palette.ts`: change them
  there and build again.
- Each shape is named after a colour of `packages/web/src/scene/atlas.json`.
- What moves is a model of its own around its hinge (`sets/moving.py`), put in place with
  `stage.place`. `packages/web/src/logic/moves.ts` moves it.
