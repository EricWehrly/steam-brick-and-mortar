# Baked store materials

```
python materials/bake.py
```

Writes each material's albedo, normal and ORM maps to `client/public/textures/materials/<name>/` (name one
to bake only it). They ship with the app but are not in git. `yarn build` bakes what is missing or changed;
where it cannot (no fork, no Godot, no Python) it says so and builds anyway, with flat-coloured floor, walls and shelves.
`scripts/release.sh` stops instead. The dev server does not bake, so run this once in a fresh checkout,
and restart a server that was already running when a map appears for the first time.

## Needs

[Our Material Maker fork](https://github.com/EricWehrly/material-maker) as `MM_PATH`. The runner and the rest
of what it needs are in its `bake/README.md`.

Tests: `python -m unittest discover materials/test`.

## Layout

| File | Holds |
|---|---|
| `src/<name>/<name>.ptex` | the graph: noises, sliders, outputs, wiring |
| `src/<name>/<name>.glsl` | the shader node's code |
| `src/<name>/tile.json` | facts about the tile the game needs, such as its world size and stand-in roughness |
| `src/shared/*.glsl` | functions more than one material can use |

A shader node names its files in `glsl_code` and `glsl_global`. Those keys are ours, so the node is empty if
the `.ptex` is opened directly in Material Maker's editor.
