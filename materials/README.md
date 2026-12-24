# Baked store materials

```
python materials/bake.py
```

Writes each material's albedo, normal and ORM maps to `client/public/textures/materials/<name>/` (name one
to bake only it). They ship with the app but are not in git. `yarn build` (and so `scripts/release.sh`)
bakes them; the dev server does not, so run it once in a fresh checkout or the floor is flat.

## Needs

[Our Material Maker fork](https://github.com/EricWehrly/material-maker) as `MM_PATH`. The runner and the rest
of what it needs are in its `bake/README.md`.

Tests: `python -m unittest discover materials/test`.

## Layout

| File | Holds |
|---|---|
| `src/<name>/<name>.ptex` | the graph: noises, sliders, outputs, wiring |
| `src/<name>/<name>.glsl` | the shader node's code |
| `src/<name>/tile.json` | the tile's world size and stand-in roughness, which the game imports |
| `src/shared/*.glsl` | functions more than one material can use |

A shader node names its files in `glsl_code` and `glsl_global`. Those keys are ours, so the node is empty if
the `.ptex` is opened directly in Material Maker's editor.
