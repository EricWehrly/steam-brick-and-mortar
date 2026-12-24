"""python -m unittest discover materials/test (no GPU or Material Maker needed)"""
import re
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import bake  # noqa: E402
from hidden_desktop import TIMED_OUT, run_hidden  # noqa: E402

CARPET_DIR = bake.MATERIALS_DIR / 'src' / 'carpet'


def noisy_map(path):
    Image.effect_noise((16, 16), 64).convert('RGB').save(path)


class BuildGraphTest(unittest.TestCase):
    def setUp(self):
        graph = bake.build_graph(CARPET_DIR / 'carpet.ptex')
        self.surface = next(node for node in graph['nodes'] if node['name'] == 'surface')
        self.model = self.surface['shader_model']

    def test_reads_the_glsl_files_into_the_shader_node(self):
        self.assertIn('vec2 cell_noise(', self.model['global'])
        self.assertIn('cell_noise($(name_uv)_q', self.model['code'])
        self.assertNotIn('glsl_code', self.model)
        self.assertNotIn('glsl_global', self.model)

    def test_every_dollar_name_in_the_code_is_declared(self):
        code = re.sub(r'//.*', '', self.model['code'])
        used = set(re.findall(r'\$(\w+)', code)) - {'uv'}
        declared = {entry['name'] for entry in self.model['inputs'] + self.model['parameters']}
        self.assertEqual(used, declared)
        self.assertEqual(set(self.surface['parameters']), {p['name'] for p in self.model['parameters']})


class CheckExportTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.dir = Path(work.name)
        for name in bake.EXPORTED_MAPS:
            noisy_map(self.dir / f'carpet_{name}.png')

    def test_accepts_a_full_set(self):
        bake.check_export(self.dir, 'carpet')

    def test_rejects_a_skipped_map(self):
        (self.dir / 'carpet_orm.png').unlink()
        with self.assertRaisesRegex(bake.BakeError, 'carpet_orm.png was not exported'):
            bake.check_export(self.dir, 'carpet')

    def test_rejects_a_blank_map(self):
        Image.new('RGB', (16, 16)).save(self.dir / 'carpet_normal.png')
        with self.assertRaisesRegex(bake.BakeError, 'carpet_normal.png is blank'):
            bake.check_export(self.dir, 'carpet')


class FindToolsTest(unittest.TestCase):
    def test_rejects_a_checkout_without_the_fork_fixes(self):
        with tempfile.TemporaryDirectory() as work:
            (Path(work) / 'parse_args.gd').write_text('extends Node', encoding='utf-8')
            with self.assertRaisesRegex(bake.BakeError, 'not our material-maker fork'):
                bake.find_tools({'MM_PATH': work, 'GODOT_CMD': sys.executable})

    def test_names_the_missing_variable(self):
        with self.assertRaisesRegex(bake.BakeError, 'MM_PATH'):
            bake.find_tools({})


class MaterialNamesTest(unittest.TestCase):
    def test_lists_the_materials_and_not_the_shared_code(self):
        self.assertEqual(bake.material_names(), ['carpet'])


class FinishCarpetTest(unittest.TestCase):
    def test_writes_the_three_store_textures(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            for name in bake.EXPORTED_MAPS:
                noisy_map(folder / f'carpet_{name}.png')
            bake.load_finish(CARPET_DIR)(folder, folder)
            for name in bake.EXPORTED_MAPS:
                self.assertTrue((folder / f'{name}.webp').is_file(), name)


class RunHiddenTest(unittest.TestCase):
    def run_python(self, code, timeout_s=30):
        with tempfile.TemporaryDirectory() as work:
            log = Path(work) / 'run.log'
            result = run_hidden([sys.executable, '-c', code], log, timeout_s)
            return result, log.read_text()

    def test_returns_the_exit_code_and_captures_output(self):
        result, output = self.run_python('import sys; print("baking"); sys.exit(3)')
        self.assertEqual(result, 3)
        self.assertIn('baking', output)

    def test_stops_a_program_that_outlives_the_timeout(self):
        result, _ = self.run_python('import time; time.sleep(60)', timeout_s=1)
        self.assertEqual(result, TIMED_OUT)


if __name__ == '__main__':
    unittest.main()
