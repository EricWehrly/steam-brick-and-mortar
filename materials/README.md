# Baked store materials

```
python materials/bake.py
```

Writes each material's albedo, normal and ORM maps to `client/public/textures/materials/<name>/` (name one
to bake only it). They ship with the app but are not in git: run this once in a fresh checkout, or the
dev server and `yarn build` show a flat floor. `scripts/release.sh` runs it itself.

## Needs

- Python 3 with Pillow and numpy.
- Godot 4.6 or newer, as `GODOT_CMD` or `godot` on PATH.
- [Our Material Maker fork](https://github.com/EricWehrly/material-maker) as `MM_PATH`, opened once in
  Godot so its import cache exists.

Tests: `python -m unittest discover materials/test`.

## Layout

| File | Holds |
|---|---|
| `src/<name>/<name>.ptex` | the graph: noises, sliders, outputs, wiring |
| `src/<name>/<name>.glsl` | the shader node's code |
| `src/shared/*.glsl` | functions more than one material can use |
| `src/<name>/finish_bake.py` | colour and pattern applied after the bake |

A shader node names its files in `glsl_code` and `glsl_global`; `bake.py` reads them in. Those keys are
ours, so the node is empty if the `.ptex` is opened directly in Material Maker's editor.

The carpet tile is 0.75 m across, so its 192 tufts are about 4 mm each. `CARPET_MAPS.tileMetres` in the
client has to match.
