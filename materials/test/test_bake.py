"""python -m unittest discover materials/test (no GPU or Material Maker needed)"""
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import bake  # noqa: E402

MATERIALS = sorted(graph.parent.name for graph in bake.SOURCE_DIR.glob('*/*.ptex'))


def read(material, name):
    return (bake.SOURCE_DIR / material / name).read_text(encoding='utf-8')


def surface_node(material):
    graph = json.loads(read(material, f'{material}.ptex'))
    return next(node for node in graph['nodes'] if node['name'] == 'surface')


def constant(material, name):
    pattern = rf'const float \w+_{name} = ([\d.]+);'
    return float(re.search(pattern, read(material, 'constants.glsl')).group(1))


class MaterialGraphTest(unittest.TestCase):
    def test_finds_the_materials(self):
        self.assertEqual(MATERIALS, ['carpet', 'shelf-paint', 'shelf-veneer', 'wall-planks'])

    def test_names_glsl_files_that_exist(self):
        for material in MATERIALS:
            with self.subTest(material):
                model = surface_node(material)['shader_model']
                for name in [model['glsl_code'], *model['glsl_global']]:
                    self.assertTrue(read(material, name))

    def test_stand_in_roughness_matches_the_baked_one(self):
        for material in MATERIALS:
            with self.subTest(material):
                tile = json.loads(read(material, 'tile.json'))
                self.assertEqual(constant(material, 'ROUGHNESS'), tile['roughness'])

    def test_every_dollar_name_in_the_code_is_declared(self):
        for material in MATERIALS:
            with self.subTest(material):
                surface = surface_node(material)
                model = surface['shader_model']
                code = re.sub(r'//.*', '', read(material, model['glsl_code']))
                used = set(re.findall(r'\$(\w+)', code)) - {'uv'}
                declared = {entry['name'] for entry in model['inputs'] + model['parameters']}
                self.assertEqual(used, declared)
                self.assertEqual(set(surface['parameters']), {p['name'] for p in model['parameters']})

    def test_carpet_uses_the_shared_cell_noise(self):
        model = surface_node('carpet')['shader_model']
        self.assertIn('vec2 cell_noise(', ''.join(read('carpet', name) for name in model['glsl_global']))
        self.assertIn('cell_noise($(name_uv)_q', read('carpet', model['glsl_code']))

    def test_wall_tile_facts_match_the_shader(self):
        tile = json.loads(read('wall-planks', 'tile.json'))
        self.assertEqual(constant('wall-planks', 'TILE_METRES'), tile['tileMetres'])
        self.assertEqual(constant('wall-planks', 'PLANKS'), tile['planksPerTile'])
        self.assertEqual(constant('wall-planks', 'ALBEDO_GREY'), tile['albedoGrey'])

    def test_shelf_tile_facts_match_the_shaders(self):
        for material in ('shelf-paint', 'shelf-veneer'):
            with self.subTest(material):
                tile = json.loads(read(material, 'tile.json'))
                self.assertEqual(constant(material, 'TILE_METRES'), tile['tileMetres'])
                self.assertEqual(constant(material, 'ALBEDO_GREY'), tile['albedoGrey'])


class RunnerCommandTest(unittest.TestCase):
    def test_hands_the_runner_the_store_folders(self):
        with tempfile.TemporaryDirectory() as mm_path:
            runner = Path(mm_path) / 'bake' / 'bake.py'
            runner.parent.mkdir()
            runner.write_text('')
            command = bake.runner_command({'MM_PATH': mm_path}, ['carpet'])
        self.assertEqual(command[1:], [str(runner), str(bake.SOURCE_DIR), str(bake.TEXTURE_DIR), 'carpet'])

    def test_says_what_to_set_when_missing(self):
        with self.assertRaisesRegex(SystemExit, 'set MM_PATH'):
            bake.runner_command({}, [])

    def test_refuses_a_checkout_without_the_runner(self):
        with tempfile.TemporaryDirectory() as mm_path:
            with self.assertRaisesRegex(SystemExit, 'our fork'):
                bake.runner_command({'MM_PATH': mm_path}, [])


if __name__ == '__main__':
    unittest.main()
