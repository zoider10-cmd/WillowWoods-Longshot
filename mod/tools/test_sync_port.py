"""sync_port's word about seed data that was never built. Run with python -I -B mod/tools/test_sync_port.py."""
import contextlib
import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_port


class SeedDataTest(unittest.TestCase):
    def data(self, **files):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for name, text in files.items():
            with open(os.path.join(tmp.name, name + ".json"), "w", encoding="utf-8") as f:
                f.write(text)
        return tmp.name

    def test_data_never_built_is_named(self):
        # (a file that is not there, and one an earlier run of sync_port wrote `null` into: both are no data)
        d = self.data(tables="null\n", version='{"tables":"00000000","rules65":"00000000"}')
        self.assertEqual(sync_port.seed_data_missing(d), ["tables.json", "rules65.json"])

    def test_built_data_is_not(self):
        d = self.data(tables='{"consts":{}}', rules65='{"dungeon":{}}', version='{"tables":"00000000","rules65":"00000000"}')
        self.assertEqual(sync_port.seed_data_missing(d), [])

    def test_warning_names_the_files_and_the_steps(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            sync_port.warn_seed_data(["tables.json", "version.json"], need=False)
        text = out.getvalue()
        self.assertIn("WARNING", text)
        self.assertIn("tables.json, version.json", text)
        self.assertIn("pipeline/tools/export_seed.py", text)
        self.assertIn("mod/tools/make_local.ts", text)
        self.assertIn("can make no seed", text)

    def test_need_data_refuses(self):
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as stop:
            sync_port.warn_seed_data(["tables.json"], need=True)
        self.assertNotIn(stop.exception.code, (0, None))

    def test_nothing_said_with_the_data(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            sync_port.warn_seed_data([], need=True)
        self.assertEqual(out.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
