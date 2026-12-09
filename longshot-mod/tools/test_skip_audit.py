"""Checks of tools/skip_audit.py on tiny made-up flows, with no game: python -I -B tools/test_skip_audit.py
"""
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import skip_audit as sa  # noqa: E402


def act(what, nxt=None, **p):
    return {"kind": "action", "what": what, "p": p, "next": nxt}


# A story flow: its "Bridge" entry plays a scene, sets a flag, moves a quest, and calls "Sub" (which marks an area
# visited); at its skip question the skipped answer (case 0) leads to Skip_Only, the other to Played_Only. "Other" sets Shared, which Bridge's
# sub-call goes on to as well. A timeline scene Dm_Cut, passed over by the seed, and one the Bridge plays, Dm_Gift.
CHARTS = {
    "Story": {"entries": {"Bridge": 0, "Other": 5, "Sub": 6}, "steps": [
        act("EventTransition", 1, EventName="Dm_Gift"),                                       # 0
        act("EventTriggerSetGameDataBool", 2, GameDataName="Bridge_Done", Value=True),        # 1
        act("EventExecuteProgressChallengeStep", 3, ChallengeName="Quest", StepName="Step02"),  # 2
        {"kind": "sub", "sub": ("", "Sub"), "next": 4, "p": {}},                              # 3
        {"kind": "switch", "what": sa.SKIP_QUERY, "p": {}, "cases": [(0, 7), (1, 8)]},        # 4
        act("EventTriggerSetGameDataBool", None, GameDataName="Shared", Value=True),          # 5
        act("EventTriggerOpenLocationUI", 5, LocationName="Forest"),                          # 6
        act("EventTriggerSetGameDataBool", None, GameDataName="Skip_Only", Value=True),       # 7
        act("EventTriggerSetGameDataBool", None, GameDataName="Played_Only", Value=True),     # 8
    ]},
    "Asker": {"entries": {"Talk": 0}, "steps": [
        {"kind": "switch", "what": "EventQueryIsGameDataBool", "p": {"GameDataName": "Bridge_Done"}, "cases": [(0, None)]},
        {"kind": "switch", "what": "EventQueryHavePlayedEvent", "p": {"EventName": "Dm_Cut"}, "cases": [(0, None)]},
    ]},
    "Dm_Cut": {"timeline": []},
    "Dm_Gift": {"timeline": [("EventStartVoice", {"MessageId": "x"})]},
}
TABLE = {"Story_Bridge": ("Story", "Bridge"), "Story_Other": ("Story", "Other"), "Dm_Cut": ("Dm_Cut", None),
         "Dm_Gift": ("Dm_Gift", None)}


def test_reach_follows_calls_and_the_skipped_answer():
    full = sa.reach(CHARTS, "Story", "Bridge")
    assert {i for _f, i in full} == {0, 1, 2, 3, 4, 5, 6, 7, 8}, full
    assert {i for _f, i in sa.reach(CHARTS, "Story", "Other")} == {5}
    plain = {"Story": {"entries": {"E": 0}, "steps": [
        {"kind": "switch", "what": sa.SKIP_QUERY, "p": {}, "cases": [(0, 1), (1, 2)]}, act("A"), act("B")]}}
    assert {i for _f, i in sa.reach(plain, "Story", "E", skipped=True)} == {0, 1}
    assert {i for _f, i in sa.reach(plain, "Story", "E")} == {0, 1, 2}
    # (an index past the steps, as in the seed's own flows, ends the branch)
    assert sa.reach({"X": {"entries": {"E": 0}, "steps": [act("A", 9)]}}, "X", "E") == [("X", 0)]


def test_a_skipped_event_loses_its_flags_its_quest_step_its_visit_and_the_scene_it_plays():
    got = sa.event_flags("Story_Bridge", TABLE, CHARTS)
    flags = {s[0]: s for s in got["sets"]}
    assert {"Bridge_Done", "Step_Quest", "IsVisitLocation.Forest", "Skip_Only", "HavePlayedEvent.Dm_Gift"} <= set(flags)
    assert flags["Step_Quest"][1] == "Step02" and flags["Step_Quest"][2] == "quest"
    assert "HavePlayedEvent.Story_Bridge" not in flags, "taken as marked played by the skip"
    assert "HavePlayedEvent.Story_Bridge" in {s[0] for s in sa.event_flags("Story_Bridge", TABLE, CHARTS, False)["sets"]}
    # (what a skipped script still runs: the steps before its question and its skipped answer, not the other answer)
    assert flags["Skip_Only"][4] and flags["Bridge_Done"][4] and not flags["Played_Only"][4]
    assert ("Story", "Sub") in got["entries"] and got["events"] == ["Dm_Gift"]
    # (a scene passed over loses its played mark only)
    assert [s[0] for s in sa.event_flags("Dm_Cut", TABLE, CHARTS, False)["sets"]] == ["HavePlayedEvent.Dm_Cut"]


def test_readers_by_whole_name():
    flows = sa.flow_readers(CHARTS)
    assert flows["Bridge_Done"] == {"Asker"} and flows["HavePlayedEvent.Dm_Cut"] == {"Asker"}
    files = [("Logic/a.ainb", b"x\0Bridge_Done\0y"), ("Logic/b.ainb", b"\0Bridge_Done_2\0"), ("Logic/c.ainb", b"\0Quest\0"),
             ("Logic/d.ainb", b"\0HoldGameDataHavePlayedEvent\0Dm_Cut\0")]
    got = sa.file_readers(files, {"Bridge_Done", "Step_Quest", "HavePlayedEvent.Dm_Cut"})
    assert got["Bridge_Done"] == ["Logic/a.ainb"], "a longer name holding it is not it"
    assert got["Step_Quest"] == ["Logic/c.ainb"], "a quest is looked for by its own name"
    assert got["HavePlayedEvent.Dm_Cut"] == ["Logic/d.ainb"], "a played mark by the event's name (bug 253's logic)"


def test_the_mods_own_marks():
    with tempfile.TemporaryDirectory() as d:
        with open(os.path.join(d, "played.ts"), "w", encoding="utf-8") as f:
            f.write('export const MARKS = [\n  { cut: "Dm_Cut", after: "HavePlayedEvent.Dm_Next" },\n];\n')
        with open(os.path.join(d, "visited.ts"), "w", encoding="utf-8") as f:
            f.write('export const LOCATIONS: readonly string[] = [\n  "Forest", "Lake"];\n')
        with open(os.path.join(d, "other.ts"), "w", encoding="utf-8") as f:
            f.write('flags.set("Shared_Too", 1);\n')
        got = sa.mod_sets(d, ["Start_Flag"])
    assert got["HavePlayedEvent.Dm_Cut"] == "src/played.ts MARKS"
    assert got["IsVisitLocation.Lake"].startswith("src/visited.ts")
    assert got["Shared_Too"] == "named in src/other.ts" and got["Start_Flag"] == "seed.json flags"


def test_audit_names_a_flag_a_map_waits_on_that_nothing_sets():
    readers = {"Bridge_Done": ["Logic/a.ainb", "flow Asker"], "Shared": ["Logic/b.ainb"],
               "HavePlayedEvent.Dm_Cut": ["Logic/c.ainb"], "Step_Quest": ["flow Asker"],
               "IsVisitLocation.Forest": ["seed:Logic/d.ainb"]}
    elsewhere = sa.setters(CHARTS, TABLE)
    assert ("Story", "Other") in elsewhere["Shared"]
    rows, bad = sa.audit(["Story_Bridge"], ["Dm_Cut"], TABLE, CHARTS, readers, elsewhere, {})
    flags = {r["flag"] for r in bad}
    # Bridge_Done: a map reads it, nothing sets it. Shared: Other sets it too. Step_Quest: a flow asks, no map.
    # The visit: read only by logic the seed rewrote. Dm_Cut: passed over, its parent's play of it is gone.
    assert flags == {"Bridge_Done", "HavePlayedEvent.Dm_Cut"}, flags
    assert [r for r in rows if r["flag"] == "Shared"][0]["set_by"].startswith("also set by Story:Other")
    assert [r for r in rows if r["flag"] == "IsVisitLocation.Forest"][0]["seed_only"]
    # the mod's marks clear them
    _rows, bad = sa.audit(["Story_Bridge"], ["Dm_Cut"], TABLE, CHARTS, readers, elsewhere,
                          {"Bridge_Done": "named in src/x.ts", "HavePlayedEvent.Dm_Cut": "src/played.ts MARKS"})
    assert not bad, bad
    # a scene the mod skips itself, read by a map, is taken as marked played by the skip; --strict-played says not
    _rows, bad = sa.audit(["Dm_Cut"], [], TABLE, CHARTS, readers, elsewhere, {})
    assert not bad
    _rows, bad = sa.audit(["Dm_Cut"], [], TABLE, CHARTS, readers, elsewhere, {}, played_by_skip=False)
    assert [r["flag"] for r in bad] == ["HavePlayedEvent.Dm_Cut"]
    # (on a skip list and passed over: passed over, never asked for, so never marked by the skip: bug 253)
    _rows, bad = sa.audit(["Dm_Cut"], ["Dm_Cut"], TABLE, CHARTS, readers, elsewhere, {})
    assert [(r["flag"], r["how"]) for r in bad] == [("HavePlayedEvent.Dm_Cut", "passed over")], bad


def test_raw_reader_knows_a_timeline_and_a_stranger():
    head = bytearray(b"BFEVFL\0\0" + bytes(0x40))
    assert sa.raw_chart(bytes(head)) is None, "no flowchart: a timeline's file"
    try:
        sa.raw_chart(b"NOTAFLOW" + bytes(0x40))
    except ValueError:
        pass
    else:
        raise AssertionError("a file that is no event flow was read")


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
