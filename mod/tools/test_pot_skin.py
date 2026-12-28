"""look/pot_blue.png is what tools/pot_skin.py draws from nothing, the only file of look/, and ships by its hash.

  python mod/tools/test_pot_skin.py"""

import hashlib
import re
import struct
import sys
import unittest
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pot_skin
import release_build

MOD = Path(__file__).resolve().parents[1]
FILE = MOD / "look" / "pot_blue.png"


def pixels(b):
    """a PNG's size and its unpacked rows (the packing itself may differ from one zlib to the next)"""
    at, data, size = 8, b"", None
    while at < len(b):
        n, kind = struct.unpack(">I4s", b[at:at + 8])
        if kind == b"IHDR":
            size = b[at + 8:at + 8 + n]
        elif kind == b"IDAT":
            data += b[at + 8:at + 8 + n]
        elif kind != b"IEND":
            raise ValueError("a part %r: nothing but the picture belongs in it" % kind)
        at += 12 + n
    return size, zlib.decompress(data)


class Skin(unittest.TestCase):
    def test_the_file_is_what_the_tool_draws(self):
        self.assertEqual(pixels(FILE.read_bytes()), pixels(pot_skin.png()))

    def test_it_ships_and_nothing_else_beside_it(self):
        self.assertIn(hashlib.sha256(FILE.read_bytes()).hexdigest(), release_build.PICTURES)
        self.assertTrue(release_build.full_match("look/pot_blue.png", release_build.ALLOW))
        self.assertFalse(release_build.full_match("look/other.png", release_build.ALLOW))
        self.assertEqual([p.name for p in FILE.parent.iterdir()], [FILE.name])
        self.assertTrue(re.search(r'"look/pot_blue\.png"', (MOD / "src" / "potpairs.ts").read_text("utf-8")))


if __name__ == "__main__":
    unittest.main()
