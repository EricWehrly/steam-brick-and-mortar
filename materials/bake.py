"""Bakes the store materials with our Material Maker fork's runner (its bake/README.md).

    python materials/bake.py           every material
    python materials/bake.py carpet    one

The textures are not in git, so a fresh checkout has none until this runs.

Env: MM_PATH    our material-maker checkout (https://github.com/EricWehrly/material-maker)
     GODOT_CMD  Godot 4.6+ binary (default: godot on PATH)
"""
import os
import subprocess
import sys
from pathlib import Path

MATERIALS_DIR = Path(__file__).resolve().parent
SOURCE_DIR = MATERIALS_DIR / 'src'
TEXTURE_DIR = MATERIALS_DIR.parent / 'client' / 'public' / 'textures' / 'materials'


def runner_command(env, names):
    mm_path = env.get('MM_PATH')
    if not mm_path:
        raise SystemExit('bake: set MM_PATH to the material-maker checkout')
    runner = Path(mm_path) / 'bake' / 'bake.py'
    if not runner.is_file():
        raise SystemExit(f'bake: no {runner}. MM_PATH needs an up to date copy of our fork '
                         '(github.com/EricWehrly/material-maker)')
    return [sys.executable, str(runner), str(SOURCE_DIR), str(TEXTURE_DIR), *names]


if __name__ == '__main__':
    sys.exit(subprocess.call(runner_command(os.environ, sys.argv[1:])))
