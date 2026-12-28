"""Exercise both inputs with synthetic flows, without importing any real game data."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOL = Path(__file__).with_name("make_song_events.py")

RANDO = """
from types import SimpleNamespace as N
def gift(key, flow, area="place"):
    return N(key=key, item=key, area=area, flow=flow, entry=None, olds=[key])
SONGS = [gift("song", "lesson")]
OCARINA_GIFT, OCARINA_TIME_GIFT = gift("first", "items"), gift("second", "items")
SONG_FLOWS, SONG_PLAY_FLOW, SONG_PLAY_ENTRIES = ["lesson"], "play", ["entry"]
SONG_WORDS, SONG_ASKED, LESSON_NAMED = ["ask"], ["song"], {}
OCARINA_KINDS, OCARINA_HELD = ["items"], ["first", "second"]
FAIRY_GIFTS = ["fairy1", "fairy2", "fairy3"]
FROG_STORMS_ENTRY = "storm"
GIFTS = [gift("award", "gift"), gift("dog_lady", "dog"), gift("far", "gift", "Elsewhere")] + [gift(k, "fountain", "Fountain") for k in FAIRY_GIFTS] + [
    N(key="frogs", item="heart", area="River", flow="frogs", entry=None, olds=["heart"]),
    N(key="frogs_game", item="heart", area="River", flow="frogs", entry=("game1", "game2"), olds=["heart"])]
MAGIC_GIFTS = [gift(k, "fountain", "Fountain") for k in ("magic1", "magic2", "magic3")]
SCRUB_FLOW, FLOW_TWIN = "scrub", "_twin"
def scrubs_swapped(): return [N(key="scrub", item="scrub", area="place", entry="sale", olds=["oldsale"])]
LETTER_GIFT = gift("letter", "gift")
REWARDS = [gift("reward%d" % i, "Dm_End_%d" % i) for i in range(3)] + [gift("reward%d" % i, "Dm_Awake_%d" % i) for i in range(3, 8)]
GIFT_FLOWS = "Event/EventFlow"
def flow_reach(data, entry):
    # "=x" starts entry x's events (not an event itself); a flow without one: the first event
    words = data.decode().split()
    if not any(w[0] == "=" for w in words):
        return [0]
    seen, at, i = set(), None, -1
    for w in words:
        if w[0] == "=":
            at = w[1:]
            continue
        i += 1
        if at == entry:
            seen.add(i)
    return seen
def dictionaries(root, zs): return 1
def unpack(data, zs, dictionaries):
    assert data.startswith(b"packed:") and dictionaries == 1
    return data[7:]
"""

EVFL = """
from types import SimpleNamespace as N
class ActionEvent(N): pass
class SubFlowEvent(N): pass
class SwitchEvent(N): pass
class EventFlow:
    # "+x" an action, "?x" a game-data question on x, "!x" the get scene handing over x, "$x" a sale of x, "%n" a fairy's
    # rupee question of n, "&n" a call of Pay with n (minus the price), else a call
    def read(self, data):
        events = []
        for v in data.decode().split():
            if v[0] == "=":
                continue
            if v[0] == "%":
                e = SwitchEvent(actor_query=N(v=N(v="EventQueryHasRuppe")), params=N(data={"Value": int(v[1:])}))
            elif v[0] == "&":
                e = SubFlowEvent(res_flowchart_name="", entry_point_name="Pay", params=N(data={"Value": int(v[1:])}))
            elif v[0] == "?":
                e = SwitchEvent(actor_query=N(v=N(v="EventQueryIsGameDataBool")), params=N(data={"GameDataName": v[1:]}))
            elif v[0] == "!":
                e = SubFlowEvent(res_flowchart_name="Dm_SY_GetInEvent", params=N(data={"ActorName": v[1:]}))
            elif v[0] == "$":
                e = SubFlowEvent(res_flowchart_name="sale", params=N(data={"ActorName": v[1:], "Price": 10}))
            else:
                kind = ActionEvent if v[0] == "+" else SubFlowEvent
                e = kind(res_flowchart_name="", params=N(data={"parameter": v.lstrip("+")}))
            events.append(N(name=v, data=e))
        self.flowchart = N(events=events)
"""


FOUNTAIN = " ".join("?IsGet.%s !%s" % (k, k) for k in ("fairy1", "fairy2", "fairy3", "magic1", "magic2", "magic3"))


FROGS = "=storm !heart =game1 $heart $rupee =game2 $heart $rupee =other $heart"


def ending_flows():
    # the eight endings: one handover each (a question and Ruto's display beside it are not handovers); the five
    # awakenings' twins too
    flows = {}
    for i in range(8):
        flows["Dm_End_%d" % i if i < 3 else "Dm_Awake_%d" % i] = "?IsGet.reward%d +reward%d !reward%d" % (i, i, i)
        if i >= 3:
            flows["Dm_Awake_%d_twin" % i] = "!reward%d" % i
    return flows


def run_tool(tmp, fountain, frogs=FROGS, dog="!dog_lady ?dog_lady"):
    root = Path(tmp)
    for name, text in [("rando_seed", RANDO), ("evfl", EVFL), ("zstandard", "")]:
        (root / (name + ".py")).write_text(text, encoding="utf-8")
    flows = {"gift": "award letter far", "items": "+first +second", "lesson": "song +asksong", "play": "+song",
             "scrub": "$oldsale", "fountain": fountain, "frogs": frogs, "dog": dog, **ending_flows()}
    for flow, data in flows.items():
        (root / "Event/EventFlow").mkdir(parents=True, exist_ok=True)
        (root / "Event/EventFlow" / (flow + ".bfevfl")).write_bytes(data.encode())
    return subprocess.run([sys.executable, "-I", "-B", str(TOOL), "--rando", tmp, "--extracted", tmp,
                           "--out", str(root / "out.ts")], capture_output=True, text=True)


class SongEvents(unittest.TestCase):
    def test_every_gift_but_the_ones_kept_out(self):
        # Gift scenes (owner 2026-12-20): a gift in no song's area is handed over by its own scene too ("far"); the gifts
        # kept out of the shuffle and the fountains (their own rows) are not shared gifts. The frogs (Stage D,
        # opt-in) keep their one row each, only their own entries' handovers, never a second row naming every heart
        with tempfile.TemporaryDirectory() as tmp:
            done = run_tool(tmp, FOUNTAIN + " %25 &-25")
            self.assertEqual(done.returncode, 0, done.stderr)
            text = (Path(tmp) / "out.ts").read_text(encoding="utf-8")
            shared = text.split("export const SHARED_GIFTS = ")[1].split(" as const;")[0]
            self.assertIn('{"key": "far", "item": "far", "area": "Elsewhere", "targets": [["gift", "far", "parameter", "", "give"]]}', shared)
            for key in ("award", "letter", "dog_lady"):
                self.assertIn('"key": "%s"' % key, shared)
            for key in ("fairy1", "magic1"):
                self.assertNotIn('"key": "%s"' % key, shared)
            for key in ("frogs", "frogs_game"):
                self.assertEqual(shared.count('"key": "%s"' % key), 1, key)
            self.assertIn('{"key": "frogs", "item": "heart", "area": "River", "targets": [["frogs", "!heart", "ActorName", "", "give"]]}', shared)
            self.assertIn("15 shared-map gifts", done.stdout)

    def test_fairy_prices(self):
        # Stage D, Great Fairy prices: each fountain's row names its one rupee question and its one Pay call.
        with tempfile.TemporaryDirectory() as tmp:
            done = run_tool(tmp, FOUNTAIN + " %25 +x &-25")
            self.assertEqual(done.returncode, 0, done.stderr)
            text = (Path(tmp) / "out.ts").read_text(encoding="utf-8")
            self.assertEqual(text.count('"prices": [["fountain", "%25", "Value", 25, "ask"], ["fountain", "&-25", "Value", -25, "pay"]]'), 6)
        for bad in (FOUNTAIN + " %25", FOUNTAIN + " %25 &-25 &-25", FOUNTAIN + " %25 &-30", FOUNTAIN + " %25 %25 &-25"):
            with tempfile.TemporaryDirectory() as tmp:
                done = run_tool(tmp, bad)
                self.assertNotEqual(done.returncode, 0, bad)
                self.assertIn("Expected one price question and one payment of it", done.stderr)

    def test_asset_list_and_extracted_match_romfs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name, text in [("rando_seed", RANDO), ("evfl", EVFL), ("zstandard", "")]:
                (root / (name + ".py")).write_text(text, encoding="utf-8")
            cmd = [sys.executable, "-I", "-B", str(TOOL), "--rando", tmp]
            paths = subprocess.check_output(cmd + ["--list-assets"], text=True).splitlines()
            flows = {"gift": "award letter far", "items": "+first +second",
                     "lesson": "song +asksong", "play": "+song", "scrub": "$oldsale",
                     "frogs": FROGS, "dog": "!dog_lady ?dog_lady", "fountain": FOUNTAIN + " %25 &-25", **ending_flows()}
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
            for role in ["give", "ocarina", "play", "ask", "award", "letter", "scrub", "fairy1", "magic3"]:
                self.assertIn('"' + role + '"', text)
            self.assertIn('["scrub", "$oldsale", "ActorName", "", "give"]', text)
            self.assertIn('{"key": "dog_lady", "item": "dog_lady", "area": "place", "targets": [["dog", "!dog_lady", "ActorName", "", "give"]]}', text)
            self.assertEqual(text.count('"GameDataName", "IsGet.", "ask"'), 6)
            self.assertEqual(text.count('"Fountain"'), 6)
            self.assertIn('{"key": "frogs", "item": "heart", "area": "River", "targets": [["frogs", "!heart", "ActorName", "", "give"]]}', text)
            self.assertIn('{"key": "frogs_game", "item": "heart", "area": "River", "targets": [["frogs", "$heart", "ActorName", "", "give"], '
                          '["frogs", "$heart", "ActorName", "", "give"]]}', text)
            self.assertIn('"targets": [["Dm_End_0", "!reward0", "ActorName", "", "give"]]', text)
            self.assertIn('"targets": [["Dm_Awake_7", "!reward7", "ActorName", "", "give"], ["Dm_Awake_7_twin", "!reward7", "ActorName", "", "give"]]', text)
            self.assertEqual(text.count('"reward'), 8 * 2)   # (each row's key and item)
            # refused: an ending with two handovers, and an awakening without its twin
            bad = root / "Event/EventFlow/Dm_End_1.bfevfl"
            bad.write_bytes(b"!reward1 !reward1")
            run = subprocess.run(cmd + ["--extracted", tmp, "--out", str(actual)], capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn("Expected one handover in Dm_End_1 for reward1, found 2", run.stderr)
            bad.write_bytes(b"!reward1")
            (root / "Event/EventFlow/Dm_Awake_4_twin.bfevfl").unlink()
            run = subprocess.run(cmd + ["--extracted", tmp, "--out", str(actual)], capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)


    def test_frogs_refused_unless_one_and_two(self):
        # (another handover of the heart reached by the Song of Storms: not told apart, so nothing is written)
        self.assertIn("Expected 1 handover(s) for frogs, found 2", self.run_frogs("=storm !heart !heart =game1 $heart =game2 $heart"))
        self.assertIn("Expected 2 handover(s) for frogs_game, found 1", self.run_frogs("=storm !heart =game1 $heart =game2 $rupee"))

    def test_a_lone_heart_with_two_handovers_is_refused(self):
        # (dog_lady, roof_man, lab_dive, skull_kid_game: a second handover is a gift this was not checked for)
        for dog, said in (("!dog_lady !dog_lady", "Expected one handover for dog_lady, found 2"), ("+dog_lady", "Missing gift for dog_lady")):
            with tempfile.TemporaryDirectory() as tmp:
                done = run_tool(tmp, FOUNTAIN + " %25 &-25", dog=dog)
                self.assertNotEqual(done.returncode, 0, dog)
                self.assertIn(said, done.stderr)

    def run_frogs(self, flow):
        with tempfile.TemporaryDirectory() as tmp:
            done = run_tool(tmp, FOUNTAIN + " %25 &-25", frogs=flow)
            self.assertNotEqual(done.returncode, 0)
            self.assertFalse((Path(tmp) / "out.ts").exists())
            return done.stderr


if __name__ == "__main__":
    unittest.main()
