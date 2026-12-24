# Baked store materials

```
python materials/bake.py
```

Writes each material's albedo, normal and ORM maps to `client/public/textures/materials/<name>/` (name one
to bake only it). They ship with the app but are not in git: run this once in a fresh checkout, or the
dev server and `yarn build` show a flat floor. `scripts/release.sh` runs it itself.

## Needs

[Our Material Maker fork](https://github.com/EricWehrly/material-maker) as `MM_PATH`. The runner and the rest
of what it needs are in its `bake/README.md`.

Tests: `python -m unittest discover materials/test`.

## Layout

| File | Holds |
|---|---|
| `src/<name>/<name>.ptex` | the graph: noises, sliders, outputs, wiring |
| `src/<name>/<name>.glsl` | the shader node's code |
| `src/shared/*.glsl` | functions more than one material can use |

The baked carpet albedo is grey. The game colours it and draws the diamonds
(`client/src/utils/materials/diamondMotif.ts`).

A shader node names its files in `glsl_code` and `glsl_global`. Those keys are ours, so the node is empty if
the `.ptex` is opened directly in Material Maker's editor.
