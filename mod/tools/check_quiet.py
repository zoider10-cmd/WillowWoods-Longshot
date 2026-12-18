"""Offline presentation checks. Pass the frozen rando folder and the local romfs."""
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
sys.path.insert(1, sys.argv[1])
import make_fixes as maker
import lspatch
import rando_seed as R
import zstandard as zs


def effects(data, quiet=False):
    """Reachable non-presentation operations, separately for each entry."""
    steps, starts, _ = R.scene_steps(data)
    index = lambda pos: struct.unpack_from("<H", data, pos)[0]
    result = []
    for pos in starts:
        todo, seen, keep = [index(pos)], set(), set()
        while todo:
            i = todo.pop()
            if i == 65535 or i in seen:
                continue
            seen.add(i)
            step = steps[i]
            for k in ("join", "next"):
                if k in step:
                    todo.append(index(step[k]))
            for k in ("forks", "cases"):
                todo.extend(index(p) for p in step.get(k, []))
            action = step["what"]
            if quiet and (action, step.get("life")) == R.SCENE_MUSIC:
                raise AssertionError(("event music still reachable", path, i))
            if step["kind"] == 0 and action != "EventPlayASWithClothWarp" and any(part in action for part in (
                    "GameData", "Pouch", "Challenge", "Banc", "Transition", "Warp", "GetIn", "SetTime",
                    "DayTime", "PlayerMove", "Door", "HaveTalked", "Offstage")):
                keep.add((i, action))
            if action == "EventPlayerPlayOcarinaFree" or (
                    step["kind"] == 4 and action == "Dm_SY_Ocarina" and step["entry"].startswith("LearningOcarina")):
                following = index(step["next"])
                keep.add((i, action, step.get("entry"), following))
                if following != 65535:
                    successor = steps[following]
                    keep.add(("resume", following, successor["kind"], successor["what"]))
            if step["kind"] == 0 and (action not in R.SCENE_SHOWS and action not in R.SCENE_NOTHING
                    and (action, step.get("life")) != R.SCENE_MUSIC or step.get("as") in R.SCENE_MOVES):
                keep.add((i, action))
            # Only the audited camera subflow is presentation. Independent
            # of the transform's allowlist, including its lesson shortcuts.
            if step["kind"] == 4 and action != "Common_Camera_Pln":
                keep.add((i, action, step["entry"]))
        result.append(keep)
    return result


def independent_guard():
    """Even a mistaken presentation classification must not hide a lost effect."""
    important = ["EventTriggerSetDayTimeStruct", "EventPlayerMove", "EventDoorClose",
                 "EventTriggerSetHaveTalked", "EventGoOffstageForUser"]
    names = ["GetPouchContent", *important]
    steps = [{"what":name, "kind":4 if i == 0 else 0, "entry":"test"} for i,name in enumerate(names)]
    starts = list(range(0,len(steps)*2,2))
    original = R.scene_steps, R.SCENE_SHOWS, R.SCENE_SHOWS_SUB
    try:
        R.SCENE_SHOWS = R.SCENE_SHOWS.union(important)
        R.SCENE_SHOWS_SUB = (*R.SCENE_SHOWS_SUB, names[0])
        R.scene_steps = lambda _: (steps, starts, None)
        live = effects(struct.pack("<6H", *range(6)))
        cut = effects(bytes([255,255]) * len(steps))
        missed = [name for name,a,b in zip(names,live,cut) if a == b]
        assert not missed, ("missed state changes", missed)
    finally:
        R.scene_steps, R.SCENE_SHOWS, R.SCENE_SHOWS_SUB = original


independent_guard()
root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
cut = maker.cut_settings()
jobs = maker.qol().entries(R, cut)
quiet = [j for _, j in jobs if j[0] == "quiet_scenes"]
assert len(quiet) == 1, "missing presentation edits"
assert not any(j[0] == "quiet_scenes" for _, j in maker.qol().entries(R, dict(cut, rando_skip_cutscenes=0)))
_, paths, change = quiet[0]
assert R.SCENE_FLOWS + "/Dm_Graveyard_0010.bfevfl.zs" in paths
assert len([p for p in paths if "/Dm_MelodyGet_" in p and not p.endswith("_03.bfevfl.zs")]) == 12, "missing lesson talks"
assert len(paths) == 75 and len(set(paths)) == 75, ("missing scenes or twins", len(paths))
assert sum(p.endswith(".110.bfevfl.zs") for p in paths) == 7
files = {p: R.unpack((root / p).read_bytes(), zs, ds) for p in paths}
for p in paths:
    twin = p.replace(".bfevfl.zs", ".110.bfevfl.zs")
    if ".110." not in p and (root / twin).exists():
        assert twin in files and files[p] == files[twin], p
for job, inputs, apply in maker.fixes(R, [], [], dict(cut, rando_fast_push=0)):
    if job == "darunia_late":
        files.update({p: b for p, b in apply({p: R.unpack((root/p).read_bytes(), zs, ds) for p in inputs}).items()
                      if p in files})
out = change(files)
assert set(out) == set(paths)
for path, after in out.items():
    before = files[path]
    assert before != after and len(before) == len(after), path
    a, b = effects(before), effects(after, "/Dm_MelodyGet_" in path or "/Dm_HrlCastle_0050." in path)
    assert a == b, (path, [x ^ y for x, y in zip(a, b)])
    patch = lspatch.make(before, after)
    assert len(patch) <= maker.SIZE_CAP and lspatch.apply(before, patch) == after, path
print("PASS", len(paths), "presentation edits, per-entry effects and local patch round trips")
