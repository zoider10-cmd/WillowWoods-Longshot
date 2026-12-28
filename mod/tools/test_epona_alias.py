import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lspatch
from epona_alias import build_alias, TARGET
from make_fixes import fnv, TOTAL_CAP


class Alias(unittest.TestCase):
    source = bytes(range(256)) * 8
    result = source[:1200] + b"synthetic event"

    song = lspatch.make(source, source + b"song")

    def plan(self):
        return {"assets": {TARGET: [len(self.result), fnv(self.result)]},
                "cut": {"rando_epona_song": 1}, "bytes": 25}

    def test_alias_round_trip(self):
        plan = self.plan()
        updated, patch = build_alias(plan, self.source, self.result, self.song)
        self.assertEqual(lspatch.apply(self.source, patch), self.result)
        self.assertEqual(updated["bytes"], 25 + len(patch))
        self.assertIs(updated["eponaAlias"], True)
        self.assertEqual(plan, self.plan())
        with self.assertRaises(ValueError):
            lspatch.apply(self.source[::-1], patch)

    def test_refuse_bad_inputs(self):
        for change in ({"assets": {}}, {"cut": {}}, {"eponaAlias": True}, {"bytes": TOTAL_CAP}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                build_alias(self.plan() | change, self.source, self.result, self.song)
        with self.assertRaises(ValueError):
            build_alias(self.plan(), self.source, self.result[::-1], self.song)
        with self.assertRaises(ValueError):
            build_alias(self.plan(), self.source[::-1], self.result, self.song)


if __name__ == "__main__":
    unittest.main()
