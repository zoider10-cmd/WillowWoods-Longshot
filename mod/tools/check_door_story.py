# @way2-check suite=rules needs=scene seconds=? why="the staged Door of Time edits against the game's flows"
"""Verify the staged Door edits against local flows, without launching the game.
python -I -B mod/tools/check_door_story.py RANDO ROMFS
"""
import struct
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import make_fixes as maker
import lspatch
import rando_seed as R
import zstandard as zs

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
ev = R.evfl_module()
door, fire = "DoorOfTime", "Get_StoneOfFire"
steps = "NotReady Ready Step01 Step02 Step2_1 Step2_2 Step03 Step04 Step05 Step06 Complete".split()
castle_steps = "NotReady Ready Step01 Step02 Step02_01 Step03 Step03_01 Step03_02 Step04 Complete".split()
lesson = "HavePlayedEvent.Dm_MelodyGet_Zelda"
files = ["Goto_HyruleCastle", door, "DefaultBootEvent", "Dm_SY_BancChangeArrive"]
exit_name = "Dm_SY_BancChange_EscapeDungeon"
files.extend([exit_name, fire])
paths = {name: f"{R.SCENE_FLOWS}/{name}.bfevfl.zs" for name in files}
base = {p: R.unpack((root / p).read_bytes(), zs, ds) for p in paths.values()}
now = base.copy()
cut = dict(maker.cut_settings(), rando_fast_push=0, rando_skulltulas_day=0)
jobs = maker.qol().merge(maker.fixes(R, [], [], cut), maker.qol().entries(R, cut))
for name, inputs, change in jobs:
    if name in ("goron_arrival", "zora_order", "zora_heal", "door_story"):
        for p in inputs:
            if p not in now:
                now[p] = R.unpack((root / p).read_bytes(), zs, ds)
        now.update(change({p: now[p] for p in inputs}))


def chart(raw):
    f = ev.EventFlow()
    f.read(raw)
    return f.flowchart


def walk(event, active):
    requests = []
    for _ in range(80):
        if not event or not event.name.startswith("WWDoor"):
            return requests, event
        d = event.data
        data = d.params.data
        if isinstance(d, ev.SwitchEvent):
            flag = data["GameDataName"]
            arm = d.cases.get(int(flag not in active))
            event = arm.v if arm else None
        else:
            assert d.actor_action.v.v == "EventExecuteProgressChallengeStep"
            requests.append((data["ChallengeName"], data["StepName"]))
            event = d.nxt.v
    raise AssertionError("cycle in recovery")


flag_data = R.unpack(next((root / "GameData").glob("GameDataList.*.byml.zs")).read_bytes(), zs, ds)
checks = 0
exit_guards = 0
for name, path in paths.items():
    fc = chart(now[path])
    patch = lspatch.make(base[path], now[path])
    assert lspatch.apply(base[path], patch) == now[path] and len(patch) <= maker.SIZE_CAP
    print(name, "patch bytes", len(patch))
    for event in fc.events:
        if event.name.startswith("WWDoor") and isinstance(event.data, ev.SwitchEvent):
            data = event.data
            key = data.params.data["GameDataName"]
            if key.endswith("_Exp"):
                assert data.actor_query.v.v == "EventQueryIsGameDataBoolExp"
                assert struct.pack(">I", R.flag_hash(key)) in flag_data, key
            else:
                assert data.actor_query.v.v == "EventQueryIsGameDataBool"
                R.flag_defaults(flag_data, {key: True})  # Reject an unknown or non-boolean flag.
    if name != "DefaultBootEvent":
        for index, original in enumerate(chart(base[path]).events):
            p = getattr(original.data, "params", None)
            if not p:
                continue
            q = p.data.get("ChallengeName")
            step = p.data.get("StepName")
            if (q, step) in [("Goto_HyruleCastle","Step01"),("AllSage","Step01_00")] or (
                    q == fire and step and step != "Complete" and name != door):
                match = [e for e in fc.events if e.name.startswith("WWDoor") and isinstance(e.data, ev.SwitchEvent) and
                         e.data.cases[1].v is fc.events[index]]
                assert len(match) == 1, (name, index, step, "missing guard")
                flag = f"{q}_IsAfter_{step}_Exp"
                assert match[0].data.params.data["GameDataName"] == flag
                assert walk(match[0], set())[1] is fc.events[index]
                assert walk(match[0], {flag})[1] is not fc.events[index]
                exit_guards += 1
        if name == exit_name:
            # Spirit completes first. Follow the path with the completed flag
            # already set, as on the very first successful exit.
            after_scene = fc.events[116].data.nxt.v
            assert walk(after_scene, {"SageOfSpirit_IsCompleted_Exp"})[1] is fc.events[196], "Spirit first exit missed count"
            for index, sage in [(192,"Forest"), (193,"Water")]:
                guard, = [e for e in fc.events if e.name.startswith("WWDoor")
                          and e.data.cases[1].v is fc.events[index]]
                assert guard.data.params.data["GameDataName"] == f"SageOf{sage}_IsCompleted_Exp"
                complete = f"SageOf{sage}_IsCompleted_Exp"
                assert walk(guard, set())[1] is fc.events[index]
                assert walk(guard, {complete})[1] is not fc.events[index]
            for index, quest in [(4, "SageOfForest"), (18, "Get_StoneOfForest"),
                                 (78, "SageOfWater"), (117, "SageOfSpirit")]:
                gate, = [e for e in fc.events if e.name.startswith("WWDoor")
                         and e.data.cases[1].v is fc.events[index]]
                assert walk(gate, {quest + "_IsCompleted_Exp"})[1] is not fc.events[index]
            for index in [74,232]:
                assert set(fc.events[index].data.cases) == {1}
    if name in files[:2]:
        for event in fc.events:
            d = event.data
            if not isinstance(d, ev.ActionEvent) or d.actor_action.v.v != "EventExecuteProgressChallengeStep":
                continue
            q, step = (d.params.data[k] for k in ("ChallengeName", "StepName"))
            if (q, step) not in [(door, s) for s in ("Step01","Step02","Step03","Step2_1","Step2_2")] + [
                    (fire,"KakarikoVillageNpc"), ("Goto_HyruleCastle","Step02_01")]:
                continue
            guards = [g for g in fc.events if g.name.startswith("WWDoor") and 1 in g.data.cases and g.data.cases[1].v is event]
            assert len(guards) == 1, (name, step, "expected one order guard")
            checks += 1
            gate = guards[0]
            for parent in fc.events:
                if parent is gate:
                    continue
                node = parent.data
                links = [getattr(node, k) for k in ("nxt", "join") if hasattr(node, k)]
                links.extend(getattr(node, "forks", []))
                links.extend(getattr(node, "cases", {}).values())
                assert all(link.v is not event for link in links), (name, step, "unguarded edge")
            assert not any(p.main_event.v is event for p in fc.entry_points)
            assert walk(gate, set())[1] is event
            assert walk(gate, {gate.data.params.data["GameDataName"]})[1] is not event
            if step in ("Step03", "Step2_1", "Step2_2"):
                # Follow the actual incoming edge, including any outer lesson guard.
                original = chart(base[path])
                def incoming(graph):
                    for parent in graph.events:
                        if parent.name.startswith("WWDoor"):
                            continue
                        node = parent.data
                        for k in ("nxt", "join"):
                            if hasattr(node, k):
                                yield getattr(node, k).v
                        for edge in getattr(node, "cases", {}).values():
                            yield edge.v
                heads = [current for old, current in zip(incoming(original), incoming(fc))
                         if old and old.name == event.name]
                assert heads and all(h is heads[0] for h in heads), step
                head = heads[0]
                for at in steps:
                    past = {f"DoorOfTime_IsAfter_{s}_Exp" for s in steps[:steps.index(at)]}
                    for played in (False, True):
                        dest = walk(head, past | ({lesson} if played else set()))[1]
                        held = at in ("NotReady", "Ready", "Step01") and not played
                        if step == "Step03" and (held or steps.index(at) > steps.index(step)):
                            assert dest is None, ("held bridge", at, dest.name)
                        assert (dest is event) == (steps.index(at) <= steps.index(step) and not held), (step, at, played)
            if step == "Step02":
                assert walk(gate, {"DoorOfTime_IsAfter_Step01_Exp", "Get_StoneOfFire_IsAfter_KakarikoVillageNpc_Exp"})[1] is None
            if step == "Step02_01":
                # The first walk into the Market may come late (a child who woke Talon first, bug 996): it brings the quest
                # up to this step and never back. What follows the request comes either way.
                market, = [p.main_event.v for p in fc.entry_points if p.name == "Goto_HyruleCastle_EntryMarket"]
                for at in castle_steps:
                    past = {f"{q}_IsAfter_{s}_Exp" for s in castle_steps[:castle_steps.index(at)]}
                    dest = walk(market, past)[1]
                    late = castle_steps.index(at) > castle_steps.index(step)
                    assert dest is (d.nxt.v if late else event), ("Market's first scene", at, dest and dest.name)
        continue
    if name not in files[2:4]:
        continue
    start = next(p.main_event.v for p in fc.entry_points if p.name == dict(R.ZORA_HEAL[0])[name])
    stones = {"Get_StoneOfFire_IsCompleted_Exp", "Get_StoneOfWater_IsCompleted_Exp"}
    escape = "HavePlayedEvent.Dm_HrlField_0060"
    moat = "HavePlayedEvent.Dm_MelodyGet_Time"
    opened = "Market_Child_TimeTempleDoor_Opened"
    altar = "HavePlayedEvent.Dm_TimeTemple_0010"
    drawn = "HavePlayedEvent.Dm_TimeTemple_0040"
    owl = "HavePlayedEvent.Dm_HrlField_0010"
    forest = "Get_StoneOfForest_IsCompleted_Exp"
    stuck = "Goto_HyruleCastle_IsAfter_Ready_Exp"
    past_owl = "Goto_HyruleCastle_IsAfter_Step01_Exp"
    castle = ("Goto_HyruleCastle", "Step02")
    for mask in range(16):
        evidence = {key for bit, key in enumerate((owl, forest, stuck, past_owl)) if mask & (1 << bit)}
        got, resume = walk(start, evidence | stones | {lesson})
        want = ([castle] if mask == 7 else []) + [(door, "Step03")]
        assert got == want, (name, "owl recovery", mask, got, want)
        assert resume.name.startswith("WillowZoraHeal")
    assert walk(start, {owl, forest, stuck})[0] == [castle]
    talon = "HavePlayedEvent.Dm_HrlCastle_0020"
    assert walk(start, {owl, forest, stuck, talon})[0] == [("Goto_HyruleCastle", "Step04")], "Talon already awake"
    for missing in (owl, forest, stuck):
        assert not walk(start, {owl, forest, stuck, talon} - {missing})[0]
    past_cucco = "Goto_HyruleCastle_IsAfter_Step03_02_Exp"
    assert not walk(start, {owl, forest, stuck, talon, past_owl, past_cucco})[0]
    # A save the Market's first scene put back after Talon left (bug 996) gets Step04 again, whatever else it has seen;
    # with Talon still there, or from Step04 on, the castle quest is left alone.
    for at in castle_steps[castle_steps.index("Step02"):]:
        past = {f"Goto_HyruleCastle_IsAfter_{s}_Exp" for s in castle_steps[:castle_steps.index(at)]}
        for seen in (set(), {owl}, {forest}, {owl, forest}):
            for gone in (False, True):
                got, resume = walk(start, past | seen | ({talon} if gone else set()))
                fallen = gone and castle_steps.index(at) < castle_steps.index("Step04")
                want = [("Goto_HyruleCastle", "Step04")] if fallen else []
                assert got == want, (name, "Talon gone" if gone else "Talon there", at, seen, got, want)
                assert resume.name.startswith("WillowZoraHeal")
    for at in steps:
        past = {f"DoorOfTime_IsAfter_{s}_Exp" for s in steps[:steps.index(at)]}
        for flags, want in [(set(), None), (stones, None if at in ("NotReady", "Ready", "Step01") else "Step03"),
                            (stones | {lesson}, "Step03"), ({escape}, "Step04"),
                            ({escape, moat}, "Step05"), ({opened}, None), ({opened, altar}, "Step06"), ({opened, altar, drawn}, None),
                            (stones | {escape, moat, opened, altar}, "Step06")]:
            got, resume = walk(start, flags | past)
            expected = [(door, want)] if want and steps.index(at) < steps.index(want) else []
            assert got == expected, (name, at, flags, got, expected)
            assert resume.name.startswith("WillowZoraHeal")
    for ruby in ("HavePlayedEvent.Get_StoneOfFire_Complete", "HavePlayedEvent.Dm_DeathMtTrail_0025"):
        assert walk(start, {ruby})[0] == [(fire, "Complete")]
        assert walk(start, {ruby, *stones})[0] == []
        assert walk(start, {ruby, lesson, *stones})[0] == [(door, "Step03")]
assert exit_guards == 17
assert checks == 7
print("PASS order guards and both repair entries")

# Check new-save defaults on the same local inputs. Keep the flag list in memory.
node = Path.home() / "AppData/Local/mise/installs/node/22.23.5/node.exe"
game_data = max((root / "GameData").glob("GameDataList.Product.*.byml.zs"))
gate = Path(__file__).resolve().parents[2] / "tools/gate_check.mjs"
subprocess.run([str(node) if node.is_file() else "node", "--experimental-transform-types", str(gate)],
               input=R.unpack(game_data.read_bytes(), zs, ds), check=True)
