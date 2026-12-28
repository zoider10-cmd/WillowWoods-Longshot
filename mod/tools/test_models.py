"""The mod's own models and images (models/, skins/): each is one the table in src/models.ts names, the accepted file
(tools/accept_models.py), and within the limits the get scene, the game's memory and Longshot set. A file swapped under
the same name changes the look alone.

  python mod/tools/test_models.py"""

import hashlib
import json
import re
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from accept_models import KEEP, MOD, chunks

TALLEST = 0.625      # metres: a taller one was cut off when Link held it up (seen in the game at 0.65 and 0.83)
TRIANGLES = 10_000   # (Longshot reads 200,000; ours are 5,200 at most)
SIDE = 1024          # pixels (Longshot reads 4,096; ours are 512. Many large sets exhaust the game's memory)
IMAGES = ("basecolor", "normal", "roughness", "metallic", "ao")


def files():
    return {p.relative_to(MOD).as_posix(): p.read_bytes() for d in ("models", "skins") for p in sorted((MOD / d).glob("*"))}


def names():
    text = (MOD / "src" / "models.ts").read_text("utf-8")
    words = dict(re.findall(r'\b(\w+): \["\w+", "(\w+)"\]', text))
    none = re.search(r"NO_BOSS_KEY[^=]*= new Set\(\[(.*?)\]\)", text).group(1)
    return (["ring_" + w for w in words.values()] + ["boss_" + w for d, w in words.items() if d not in none]
            + [re.search(r'PIECE_FILE = "(\w+)"', text).group(1)])


class Models(unittest.TestCase):
    def test_accepted_files_and_no_others(self):
        listed = json.loads((MOD / "tools" / "models.json").read_text("utf-8"))
        self.assertEqual({p: hashlib.sha256(b).hexdigest() for p, b in files().items()}, listed)

    def test_every_model_has_its_own_six_files(self):
        self.assertEqual(len(names()), 15)
        self.assertEqual(set(files()), {"models/%s.lsmesh" % n for n in names()} |
                         {"skins/%s_%s.png" % (n, k) for n in names() for k in IMAGES})

    def test_only_the_table_knows_the_files(self):
        # what a seed, a plan or a save could keep of a file would have to be read or written here
        art = re.compile(r"lsmesh|skins/|models\.json|" + "|".join(map(re.escape, names())))
        for p in [*(MOD / "src").rglob("*.ts*"), *(MOD / "data").rglob("*.json"), MOD / "mod.toml"]:
            if p.name != "models.ts" and p.is_file():
                self.assertIsNone(art.search(p.read_text("utf-8")), p)
        fp = (MOD / "src" / "fp.ts").read_text("utf-8")
        self.assertIn("fnv1a(`${version.gameBuild}|${JSON.stringify(DATA_VERSION)}`)", fp, "a stored seed's files: the game and the tables")

    def test_models_within_the_limits(self):
        for path, b in files().items():
            if not path.endswith(".lsmesh"):
                continue
            self.assertEqual(b[:8], b"LSMESH1\0", path)
            vertices, indices = struct.unpack_from("<II", b, 8)
            self.assertEqual(len(b), 16 + 48 * vertices + 4 * indices, path + ": numbers only, nothing after them")
            self.assertLessEqual(indices // 3, TRIANGLES, path)
            ys = [struct.unpack_from("<f", b, 20 + 48 * i)[0] for i in range(vertices)]
            self.assertAlmostEqual(min(ys), 0, 2, path + ": stands on its base")
            self.assertLessEqual(max(ys), TALLEST, path)

    def test_a_shelfs_box_holds_every_model_of_its_kind(self):
        # (the shop's arrows go by it, and the size on the shelf is reckoned from its height: src/models.ts SHELF_LOOKS)
        text = (MOD / "src" / "models.ts").read_text("utf-8")
        looks = {k: [float(x) for x in box.split(",")] for k, box in
                 re.findall(r"(ring|boss|piece): \{ scale: [\d.]+, box: \[([\d., ]+)\]", text)}
        self.assertEqual(set(looks), {"ring", "boss", "piece"})
        for path, b in files().items():
            if not path.endswith(".lsmesh"):
                continue
            kind = path.split("/")[1].split("_")[0]
            box = looks[kind if kind in looks else "piece"]
            count = struct.unpack_from("<I", b, 8)[0]
            points = [struct.unpack_from("<3f", b, 16 + 48 * i) for i in range(count)]
            for axis in range(3):
                self.assertLessEqual(max(abs(p[axis]) for p in points), box[axis] + 0.001, "%s axis %d" % (path, axis))
            self.assertGreater(max(p[1] for p in points), box[1] - 0.02, path + ": as tall as its box")

    def test_images_hold_pixels_only(self):
        for path, b in files().items():
            if not path.endswith(".png"):
                continue
            self.assertEqual(b[:8], b"\x89PNG\r\n\x1a\n", path)
            kinds = [k for k, _ in chunks(b)]
            self.assertEqual((sum(len(c) for _, c in chunks(b)) + 8, kinds[-1], kinds.count(b"IEND")), (len(b), b"IEND", 1), path)
            self.assertLessEqual(set(kinds), KEEP, path)
            width, height, depth, _, _, _, interlaced = struct.unpack_from(">IIBBBBB", b, 16)
            self.assertLessEqual(max(width, height), SIDE, path)
            self.assertEqual((depth, interlaced), (8, 0), path)


if __name__ == "__main__":
    unittest.main()
