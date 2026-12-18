"""Synthetic map inputs. Run python -I -B mod/tools/test_make_fixes.py -v"""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixes


class MapTests(unittest.TestCase):
    market = "Banc/Market/Test_1_Static.bcett.byml"
    forest = "Banc/ForestTemple/Test_Dynamic.bcett.byml.zs"
    other = "Banc/Extra/Layer/Test_Static.bcett.byml.zs"

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "maps.txt"
        self.enterContext(patch.object(make_fixes, "MOD", str(self.root)))

    def test_matches_reference_without_requiring_it(self):
        names = [self.market, self.forest, self.other]
        self.source.write_bytes(("\r\n".join(names + [self.market + ".zs", ""])).encode("utf-8-sig"))
        result = make_fixes.map_paths(self.source)
        self.assertEqual(result, sorted([self.market + ".zs", self.forest, self.other]))
        reference = self.root / "test/local/world.json"
        reference.parent.mkdir(parents=True)
        reference.write_text(json.dumps({"files": [{"rel": name} for name in names]}), encoding="utf-8")
        self.assertEqual(result, make_fixes.map_paths(None))

    def test_invalid_paths_never_reach_extraction(self):
        for bad in ("../", "Banc/../Test_Static.bcett.byml", "Banc/C:/Test_Dynamic.bcett.byml",
                    self.market + ".zip", self.forest.replace("/", "\\"), self.other.replace("_Static", "")):
            with self.subTest(bad=bad):
                self.source.write_text("\n".join([self.market, self.forest, bad]), encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, ":3: expected"):
                    make_fixes.map_paths(self.source)

    def test_stock_catalogue_rejects_unverified_maps(self):
        for extra in ("", "\nBanc/Extra", "../outside"):
            row = {"files": [self.market, self.forest, extra]}
            self.source.write_text(json.dumps({"lists": {"actors": [], "maps": [row]}}), encoding="utf8")
            with self.assertRaisesRegex(SystemExit, "unrecognized stock maps"):
                make_fixes.stock_paths(self.source)

    def test_incomplete_lists_do_not_fall_back(self):
        for paths in ("", self.market, self.forest):
            with self.subTest(paths=paths):
                self.source.write_text(paths, encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, "missing Banc/"):
                    make_fixes.map_paths(self.source)


if __name__ == "__main__":
    unittest.main()
