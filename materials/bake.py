"""Bakes a store material's textures with Material Maker.

    python materials/bake.py           every material
    python materials/bake.py carpet    one

The textures are not in git, so a fresh checkout has none until this runs. Reads materials/src/<name>/<name>.ptex, fills its shader node from the .glsl files it names,
exports the maps and hands them to materials/src/<name>/finish_bake.py, which writes
client/public/textures/materials/<name>/.

Env: MM_PATH    our material-maker checkout (https://github.com/EricWehrly/material-maker)
     GODOT_CMD  Godot 4.6+ binary (default: godot on PATH)
"""
import importlib.util
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageStat

from hidden_desktop import TIMED_OUT, run_hidden

MATERIALS_DIR = Path(__file__).resolve().parent
TEXTURE_DIR = MATERIALS_DIR.parent / 'client' / 'public' / 'textures' / 'materials'
SIZE = 2048
EXPORT_TARGET = 'Godot/Godot 4 Standard'
EXPORTED_MAPS = ('albedo', 'normal', 'orm')
TIMEOUT_S = 600
# A map whose every channel varies less than this came out blank
FLAT_STDDEV = 0.5
# Each is a fix in our fork that the export depends on: without the first Material Maker opens its
# editor and waits forever, without the second every export is 2048.
FORK_MARKERS = ('get_cmdline_user_args', 'image_size = texture_size')


class BakeError(Exception):
    pass


def build_graph(graph_path):
    """The graph with each shader node's `glsl_global` and `glsl_code` files read into it."""
    graph = json.loads(graph_path.read_text(encoding='utf-8'))
    for node in graph['nodes']:
        model = node.get('shader_model', {})
        if 'glsl_code' in model:
            folder = graph_path.parent
            model['global'] = ''.join((folder / name).read_text(encoding='utf-8')
                                      for name in model.pop('glsl_global', []))
            model['code'] = (folder / model.pop('glsl_code')).read_text(encoding='utf-8')
    return graph


def find_tools(env):
    mm_path = env.get('MM_PATH')
    if not mm_path:
        raise BakeError('set MM_PATH to the material-maker checkout')
    parse_args = Path(mm_path) / 'parse_args.gd'
    source = parse_args.read_text(encoding='utf-8') if parse_args.is_file() else ''
    if not all(marker in source for marker in FORK_MARKERS):
        raise BakeError(f'{mm_path} is not our material-maker fork (github.com/EricWehrly/material-maker)')
    godot = shutil.which(env.get('GODOT_CMD') or 'godot')
    if not godot:
        raise BakeError('Godot not found: set GODOT_CMD to the binary')
    return godot, Path(mm_path)


def check_export(bake_dir, name):
    """An export can report success while skipping a map or writing a blank one."""
    for map_name in EXPORTED_MAPS:
        path = bake_dir / f'{name}_{map_name}.png'
        if not path.is_file():
            raise BakeError(f'{path.name} was not exported')
        with Image.open(path) as image:
            if all(deviation < FLAT_STDDEV for deviation in ImageStat.Stat(image.convert('RGB')).stddev):
                raise BakeError(f'{path.name} is blank')


def export(graph_path, bake_dir, godot, mm_path):
    log = bake_dir / 'export.log'
    # No --headless: the export needs a real rendering device and otherwise never finishes
    code = run_hidden([godot, '--path', mm_path.as_posix(), '--', '--export-material', '-t', EXPORT_TARGET,
                       '-o', bake_dir.as_posix(), '--size', str(SIZE), graph_path.as_posix()], log, TIMEOUT_S)
    try:
        if code == TIMED_OUT:
            raise BakeError(f'export still running after {TIMEOUT_S} s')
        # The exit code is not checked: Godot can crash on exit after writing every map
        check_export(bake_dir, graph_path.stem)
    except BakeError as error:
        output = log.read_text(encoding='utf-8', errors='replace')
        raise BakeError(f'{error}\n--- Material Maker output ---\n{output[-4000:]}') from error


def load_finish(source_dir):
    spec = importlib.util.spec_from_file_location('finish_bake', source_dir / 'finish_bake.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.finish


def bake(name, env):
    source_dir = MATERIALS_DIR / 'src' / name
    graph_path = source_dir / f'{name}.ptex'
    if not graph_path.is_file():
        raise BakeError(f'no graph at {graph_path}')
    godot, mm_path = find_tools(env)
    finish = load_finish(source_dir)
    with tempfile.TemporaryDirectory() as work:
        bake_dir = Path(work)
        filled = bake_dir / graph_path.name
        filled.write_text(json.dumps(build_graph(graph_path)), encoding='utf-8')
        export(filled, bake_dir, godot, mm_path)
        out_dir = TEXTURE_DIR / name
        out_dir.mkdir(parents=True, exist_ok=True)
        finish(bake_dir, out_dir)
    return out_dir


def material_names():
    return sorted(graph.parent.name for graph in (MATERIALS_DIR / 'src').glob('*/*.ptex'))


def main(argv):
    if len(argv) > 1:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        for name in argv or material_names():
            print(f'baked to {bake(name, os.environ)}')
    except BakeError as error:
        print(f'bake: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
