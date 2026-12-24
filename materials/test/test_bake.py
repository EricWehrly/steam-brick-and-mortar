"""python -m unittest discover materials/test (no GPU or Material Maker needed)"""
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import bake  # noqa: E402

CARPET_DIR = bake.SOURCE_DIR / 'carpet'


class CarpetGraphTest(unittest.TestCase):
    def setUp(self):
        graph = json.loads((CARPET_DIR / 'carpet.ptex').read_text(encoding='utf-8'))
        self.surface = next(node for node in graph['nodes'] if node['name'] == 'surface')
        self.model = self.surface['shader_model']

    def read(self, name):
        return (CARPET_DIR / name).read_text(encoding='utf-8')

    def test_names_glsl_files_that_exist(self):
        self.assertIn('vec2 cell_noise(', ''.join(map(self.read, self.model['glsl_global'])))
        self.assertIn('cell_noise($(name_uv)_q', self.read(self.model['glsl_code']))

    def test_stand_in_roughness_matches_the_baked_one(self):
        constant = re.search(r'CARPET_ROUGHNESS = ([\d.]+);', self.read('constants.glsl'))
        self.assertEqual(float(constant.group(1)), json.loads(self.read('tile.json'))['roughness'])

    def test_every_dollar_name_in_the_code_is_declared(self):
        code = re.sub(r'//.*', '', self.read(self.model['glsl_code']))
        used = set(re.findall(r'\$(\w+)', code)) - {'uv'}
        declared = {entry['name'] for entry in self.model['inputs'] + self.model['parameters']}
        self.assertEqual(used, declared)
        self.assertEqual(set(self.surface['parameters']), {p['name'] for p in self.model['parameters']})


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
