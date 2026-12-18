"""Exercise both inputs with synthetic flows, without importing any real game data."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOL = Path(__file__).with_name("make_song_events.py")

RANDO = """
from types import SimpleNamespace as N
def gift(key, flow):
    return N(key=key, item=key, area="place", flow=flow, entry=None, olds=[key])
SONGS = [gift("song", "lesson")]
OCARINA_GIFT, OCARINA_TIME_GIFT = gift("first", "items"), gift("second", "items")
SONG_FLOWS, SONG_PLAY_FLOW, SONG_PLAY_ENTRIES = ["lesson"], "play", ["entry"]
SONG_WORDS, SONG_ASKED, LESSON_NAMED = ["ask"], ["song"], {}
OCARINA_KINDS, OCARINA_HELD = ["items"], ["first", "second"]
GIFTS = [gift("award", "gift"), gift("dog_lady", "excluded")]
LETTER_GIFT = gift("letter", "gift")
GIFT_FLOWS = "Event/EventFlow"
def flow_reach(data, entry): return [0]
def dictionaries(root, zs): return 1
def unpack(data, zs, dictionaries):
    assert data.startswith(b"packed:") and dictionaries == 1
    return data[7:]
"""

EVFL = """
from types import SimpleNamespace as N
class ActionEvent(N): pass
class SubFlowEvent(N): pass
class EventFlow:
    def read(self, data):
        events = []
        for v in data.decode().split():
            kind = ActionEvent if v.startswith("+") else SubFlowEvent
            events.append(N(name=v, data=kind(params=N(data={"parameter": v.lstrip("+")}))))
        self.flowchart = N(events=events)
"""


class SongEvents(unittest.TestCase):
    def test_asset_list_and_extracted_match_romfs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name, text in [("rando_seed", RANDO), ("evfl", EVFL), ("zstandard", "")]:
                (root / (name + ".py")).write_text(text, encoding="utf-8")
            cmd = [sys.executable, "-I", "-B", str(TOOL), "--rando", tmp]
            paths = subprocess.check_output(cmd + ["--list-assets"], text=True).splitlines()
            flows = {"gift": "award letter", "items": "+first +second",
                     "lesson": "song +asksong", "play": "+song"}
            self.assertEqual(paths, ["Event/EventFlow/" + f + ".bfevfl.zs" for f in sorted(flows)])
            for path in paths:
                packed = root / path
                packed.parent.mkdir(parents=True, exist_ok=True)
                data = flows[packed.with_suffix("").stem].encode()
                packed.write_bytes(b"packed:" + data)
                packed.with_suffix("").write_bytes(data)
            expected, actual = root / "packed.ts", root / "plain.ts"
            subprocess.run(cmd + ["--romfs", tmp, "--out", str(expected)], check=True)
            (root / "zstandard.py").write_text("raise AssertionError('unexpected zstandard import')")
            subprocess.run(cmd + ["--extracted", tmp, "--out", str(actual)], check=True)
            self.assertEqual(expected.read_bytes(), actual.read_bytes())
            text = actual.read_text(encoding="utf-8")
            for role in ["give", "ocarina", "play", "ask", "award", "letter"]:
                self.assertIn('"' + role + '"', text)


if __name__ == "__main__":
    unittest.main()
