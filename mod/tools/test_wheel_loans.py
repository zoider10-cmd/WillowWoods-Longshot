"""src/wheel.ts's LOANS (bugs 303 and 856) against THIS PC's game files, read only: what test/wheel.test.ts rests on.

  - the game's scenes lend Link an item in four flows, no other of them all; each is the flow of one quest of LOANS, and
    the place it puts him at stands in exactly the maps LOANS names for it;
  - the words wheel.ts takes for a round are the four quests' steps the game marks as a minigame, each and no other;
  - the item and the step go together: the four flows are played through, every branch, from every scene in them that no
    other scene calls, once out of a round and once in one. Whatever the player does, a scene ends with the item lent and
    the step a round's, or with the item taken back and the step at Ready. ENDS names the scenes a round ends in (won, out of time or things to
    throw, given up at the door, the owner angered): each can end it. ODD is the one end that is neither. (Outside the
    scenes the game's own logic sets a step in two of them: the gallery's Retry, a round's too, and Ready for the gallery
    and the bowling once Link stands outside the shop: he leaves by the door, whose scene has taken the item back.)
  - Try Again, and any load: the game puts the step back to NotReady, no round either, before it takes the save's own.
    (The save's own is no round's: the game lets nobody save at a step it marks as a minigame. Read, not seen here.)

    WAY2_ROMFS=<the game's romfs> WAY2_RANDO=<tools/rando> python -I -B mod/tools/test_wheel_loans.py -v

Without both every test is skipped (said in the run's last line: skipped=N). Needs the zstandard module.
"""
import os
from pathlib import Path
import re
import sys
import unittest

HERE = Path(__file__).resolve().parent
ROMFS, RANDO = os.environ.get("WAY2_ROMFS"), os.environ.get("WAY2_RANDO")
WHEEL = (HERE.parent / "src" / "wheel.ts").read_text(encoding="utf-8")
LEND, BACK = "EventPlayerSetItemForMiniGame", "EventPlayerResetItemBeforeMiniGame"
STEPS = ("EventExecuteProgressChallengeStep", "EventExecuteRollbackChallengeStep")

# Each game: a place its flow puts Link at, and the scenes a round ends in, by their names in the flow(s).
GAMES = {
    "MiniGame_BombchuBowling": ("BombchuBowlingStartPos", {
        "MiniGame_BombchuBowling": {"MiniGame_BombchuBowling_Hit3rdTarget", "MiniGame_BombchuBowling_GiveupTalk_TryOpenDoor",
                                    "Playing_Npc_Hylia_067_Shop_Child_Talk", "MiniGame_BombchuBowling_BulletsNoneFinish",
                                    "MiniGame_BombchuBowling_GameOver"}}),
    "MiniGame_HitTarget": ("HitTargetStartPos", {
        "MiniGame_HitTarget": {"Finish_Npc_Hylia_019_Shop_Child_StepStart", "Retry_Npc_Hylia_019_Shop_Child_StepStart",
                               "MiniGame_HitTarget_GiveupTalk_TryOpenDoor", "MiniGame_HitTarget_ZeroRemainBullet",
                               "HitTarget_MasterAngryEvent", "MiniGame_HitTarget_GameOver"}}),
    "MiniGame_Fishing": ("MiniGame_Fishing_PlayerStart", {
        "MiniGame_Fishing": {"Step01_Adult_Talk", "Step01_Child_Talk"}, "MiniGame_Fishing_Sub": {"GameOver"}}),
    "Minigame_HorsebackArchery": ("HorsebackArcheryPlayerPos", {
        "Minigame_HorsebackArchery": {"MiniGame_HorsebackArchery_ArrowIsNoneFinish"}}),
}

# Hitting the gallery's owner three times: the game takes the item back while the step is Playing alone. Finish has its own scene
# the moment it is set, so no arrow flies then. Not seen in the game.
ODD = {("MiniGame_HitTarget", "HitTarget_MasterAngryEvent", "Finish"): {(True, "Ready")}}


def loans():
    """{map: [quest, ...]} of wheel.ts"""
    body = re.search(r"const LOANS\b.*?= \{\n(.*?)\n\};", WHEEL, re.S).group(1)
    return {m.group(1): [q[len("Step_"):] for q in re.findall(r'"(\w+)"', m.group(2))] for m in re.finditer(r"(\w+): \[(.*?)\]", body)}


class Played:
    """The flows played through: a state is (the item lent, the quest's step). `ends(flow, scene, state)`: every state
    the scene can end in, with the value it returns. A scene that calls itself is asked again until nothing is added."""

    def __init__(self, flows, order):
        self.flows, self.order, self.known = flows, order, {}

    def solve(self, *roots):
        asked = set(roots)
        while True:
            self.asked, more = set(), False
            for key in sorted(asked, key=str):
                now = self.play(*key) | self.known.get(key, set())
                if key not in self.known or now != self.known[key]:
                    self.known[key], more = now, True
            if not more and self.asked <= asked:
                return
            asked |= self.asked

    def ends(self, flow, scene, state):
        self.solve((flow, scene, state))
        return {end[:2] for end in self.known[(flow, scene, state)]}

    def after(self, row, state):
        do, params = row.get("do"), row.get("params", {})
        if do == LEND:
            return (True, state[1])
        if do == BACK:
            return (False, state[1])
        if do in STEPS and params["ChallengeName"] in GAMES:
            return (state[0], params.get("StepName") or params["ChallengeStep"])
        return state

    def answer(self, row, state):
        """the case of a question about the step itself (0: yes, 1: no, as in every flow of the game), else None"""
        name = str(row.get("params", {}).get("GameDataName", ""))
        if name[len("Step_"):] in GAMES and name.startswith("Step_"):
            return 0 if row["params"]["Value"] == state[1] else 1
        later = re.fullmatch(r"(\w+?)_IsAfter_(\w+)_Exp", name)
        if later and later.group(1) in GAMES:
            order = self.order[later.group(1)]
            return 0 if order.index(state[1]) > order.index(later.group(2)) else 1
        return None

    def call(self, flow, row, state):
        called, scene = row["sub"][0] or flow, row["sub"][1]
        if called not in self.flows:
            return {(*state, None)}   # (checked: no flow but the games' own touches the item or a game's step)
        key = (called, scene, state)
        self.asked.add(key)
        return self.known.get(key, set())

    def play(self, flow, scene, state):
        return self.walk(flow, self.flows[flow]["entries"][scene], state)

    def walk(self, flow, first, state):
        rows, out, seen, todo = self.flows[flow]["events"], set(), set(), [(first, state)]
        while todo:
            at, state = here = todo.pop()
            if here in seen:
                continue
            seen.add(here)
            row = rows[at] if at is not None else {"t": "End"}
            kind = row["t"]
            if kind in ("End", "Join", "Return"):
                out.add((*state, row.get("value")))
            elif kind == "Action":
                todo.append((row["next"], self.after(row, state)))
            elif kind == "Switch":
                case = self.answer(row, state)
                if case is not None:
                    todo.append((row["cases"].get(case), state))
                else:
                    todo += [(to, state) for to in row["cases"].values()]
                    if len(row["cases"]) < 2:
                        todo.append((None, state))   # (an answer with no way on ends the scene)
            elif kind == "SubFlow":
                todo += [(row["next"], end[:2]) for end in self.call(flow, row, state)]
            elif kind == "SubFlowSwitch":
                todo += [(row["cases"].get(end[2]), end[:2]) for end in self.call(flow, row, state)]
            elif kind == "Fork":
                now = {state}
                for branch in row["forks"]:
                    now = {end[:2] for one in now for end in self.walk(flow, branch, one)}
                on = rows[row["join"]]["next"] if row["join"] else None
                todo += [(on, one) for one in now]
            else:
                raise ValueError("%s, %s: a kind not known: %s" % (flow, at, kind))
        return out


@unittest.skipIf(not (ROMFS and RANDO), "WAY2_ROMFS and WAY2_RANDO (the game's romfs and the seed maker's readers on this PC) not set")
class WheelLoans(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path[:0] = [os.path.abspath(RANDO), str(HERE)]
        import evfl
        import rando_locations as loc
        import typed_flows
        import zstandard as zs
        cls.loc, cls.zs, cls.dicts = loc, zs, loc.dictionaries(ROMFS, zs)
        cls.raw = {p.name[:-len(".bfevfl.zs")]: cls.unpack(p) for p in Path(ROMFS, "Event", "EventFlow").glob("*.bfevfl.zs")}
        cls.flows = {}
        for name in {f for _, ends in GAMES.values() for f in ends}:
            flow = typed_flows.read(evfl, cls.raw[name])
            cls.flows[name] = typed_flows.model(flow)
            for e in flow.flowchart.events:
                if type(e.data).__name__ == "ReturnEvent":
                    cls.flows[name]["events"][e.name]["value"] = e.data.value
        path, = Path(ROMFS, "RSDB").glob("Challenge.Product.*.byml.zs")
        cls.quests = {re.search(r"/(\w+)\.game", q["__RowId"]).group(1): q["Steps"] for q in loc.Byml(cls.unpack(path)).root}

    @classmethod
    def unpack(cls, path):
        return cls.loc.unpack(Path(path).read_bytes(), cls.zs, cls.dicts)

    def test_who_lends_and_where(self):
        self.assertGreater(len(self.raw), 900)
        lenders = {n for n, raw in self.raw.items() if LEND.encode() + b"\0" in raw}
        self.assertEqual(lenders, set(GAMES), "another scene lends an item")
        for name in lenders:
            self.assertEqual({r["params"]["ChallengeName"] for r in self.flows[name]["events"].values() if r.get("do") in STEPS}, {name})
        held = {quest: set() for quest in GAMES}
        for path in Path(ROMFS, "Banc").glob("*/*.bcett.byml.zs"):
            raw = self.unpack(path)
            for quest, (place, _) in GAMES.items():
                if place.encode() + b"\0" in raw:
                    held[quest].add(re.sub(r"_(Static|Dynamic)$", "", path.name.split(".")[0]))
        for quest, (place, ends) in GAMES.items():
            self.assertTrue(any(place.encode() + b"\0" in self.raw[flow] for flow in ends), quest)
            self.assertEqual(held[quest], {m for m, quests in loans().items() if quest in quests}, quest)

    def test_the_words_of_a_round(self):
        words = set(re.findall(r'step === "(\w+)"', re.search(r"^const busy = .*$", WHEEL, re.M).group(0)))
        marked = {s["Name"] for quest in GAMES for s in self.quests[quest] if s.get("IsMiniGame")}
        self.assertEqual(words, marked)
        for quest in GAMES:
            self.assertEqual([s["Name"] for s in self.quests[quest] if not s.get("IsMiniGame")], ["Ready"], quest)
        self.assertEqual({q for quests in loans().values() for q in quests}, set(GAMES))
        wide = {q[len("Step_"):] for q in re.findall(r'"(\w+)"', re.search(r"^const WIDE\b.*$", WHEEL, re.M).group(0))}
        self.assertLessEqual(wide, set(GAMES))

    def test_the_item_and_the_step_go_together(self):
        # (no other flow takes an item back or sets one of the steps: what they call elsewhere cannot matter)
        own = set(self.flows)
        for name, raw in self.raw.items():
            if name not in own:
                self.assertNotIn(BACK.encode() + b"\0", raw, name)
                if any(s.encode() + b"\0" in raw for s in STEPS):
                    self.assertEqual([q for q in GAMES if q.encode() + b"\0" in raw], [], name)
        called = {(row["sub"][0] or name, row["sub"][1]) for name, flow in self.flows.items() for row in flow["events"].values() if "sub" in row}
        order = {q: [s["Name"] for s in self.quests[q]] for q in GAMES}
        played = Played(self.flows, order)
        for quest, (_, ends) in GAMES.items():
            rounds = [s for s in order[quest] if s != "Ready"]
            begun = {r["params"]["StepName"] for f in ends for r in self.flows[f]["events"].values() if r.get("do") == STEPS[0]}
            self.assertEqual(len(begun), 1, quest)
            on, off, may_begin = (True, *begun), (False, "Ready"), False
            for flow, ending in ends.items():
                found = set()
                for scene in self.flows[flow]["entries"]:
                    if (flow, scene) in called:
                        continue
                    for step in rounds:
                        got = played.ends(flow, scene, (True, step))
                        if (flow, scene, step) in ODD:
                            self.assertEqual(got, ODD[(flow, scene, step)], (flow, scene, step))
                            continue
                        self.assertLessEqual(got, {on, off, (True, step)}, (flow, scene, step))
                        if step == on[1] and off in got:
                            found.add(scene)
                    got = played.ends(flow, scene, off)
                    self.assertLessEqual(got, {on, off}, (flow, scene))
                    may_begin |= on in got
                self.assertEqual(found, ending, flow)
            self.assertTrue(may_begin, quest)

    def test_a_load_puts_the_step_back(self):
        import ainb_read
        import flag_list
        path, = Path(ROMFS, "GameData").glob("GameDataList.Product.*.byml.zs")
        data = self.unpack(path)
        load = Path(ROMFS, "Sequence", "OnLoadGameSaveData.module.ainb").read_bytes()
        types = {n["in"]["ResetType"]["value"] for n in ainb_read.graph(load) if n["kind"] == "SeqExecuteResetGameData"}
        for quest in GAMES:
            row = flag_list.row(data, "Enum", "Step_" + quest)
            self.assertEqual(row["DefaultValue"], flag_list.murmur3(b"NotReady"), quest)
            self.assertTrue(any(flag_list.resets(row, t) for t in types), quest)


if __name__ == "__main__":
    unittest.main()
