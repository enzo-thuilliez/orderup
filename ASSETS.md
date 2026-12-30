# Assets

Every model and sound shipped with OrderUp. Only CC0 files or files we own
([ADR-018](DECISIONS.md)). CI fails on a file without a row here.

| File                | Source                            | Author         | Licence | Tool                    | Date       |
| ------------------- | --------------------------------- | -------------- | ------- | ----------------------- | ---------- |
| `cook.glb`          | `assets/blender/cook.py`          | Enzo Thuilliez | MIT     | Blender, from a script  | 2026-12-30 |
| `stock-pot.glb`     | `assets/src/stock-pot.glb`        | Enzo Thuilliez | MIT     | three.js, from a script | 2026-12-24 |
| `table-setting.glb` | `assets/blender/table/setting.py` | Enzo Thuilliez | MIT     | Blender, from a script  | 2026-12-30 |

## Fonts

Bundled with the page (ADR-021), in `packages/web/src/fonts/` next to their licence.

| File                     | Source                                                                               | Licence    |
| ------------------------ | ------------------------------------------------------------------------------------ | ---------- |
| `martian-mono.woff2`     | [Martian Mono](https://github.com/evilmartians/mono), Latin                          | OFL 1.1    |
| `permanent-marker.woff2` | [Permanent Marker](https://fontsource.org/fonts/permanent-marker), Font Diner, Latin | Apache 2.0 |
| `onest.woff2`            | [Onest](https://github.com/googlefonts/onest), The Onest Project Authors, Latin      | OFL 1.1    |

## Add a model

1. Export it as `assets/src/<name>.glb`: metres, y up, standing on y = 0, no animation.
2. Name each material after the palette colour it should have, from
   `packages/web/src/scene/atlas.json`. Textures are dropped. Vertex colours are kept: they
   are the baked shade, white where there is none. A colour that isn't
   there yet goes at the end of that list.
3. Add its row above and its name to `PROP_NAMES` in `packages/web/src/scene/props.ts`.
4. Run `npm run assets`, then `npm run test:visual`. Commit the source and the output.
