# @way2-check suite=rules needs=scene seconds=? why="the shortened scenes lose no effect of the game's own"
"""Offline presentation checks. Pass the frozen rando folder and the local romfs."""
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
sys.path.insert(1, sys.argv[1])
import make_fixes as maker
import lspatch
import scene_views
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

# Bugs 1233 and 1186: as a shortened scene's gift is told, Link's face is in the picture. The step that moves him stays, so
# the scene's last camera on him must stay too, as a still picture: one that moves or plays would bring its wait back.
# {flow: (entry point, the gift, what the camera is placed by, where Link stands from it, the height of his face, or that
# for each camera step where a child and an adult have their own)}
ADULT = 1.5
SHOWN = {
    "Dm_MelodyGet_Water": [("EntryPoint0", "Item_Melody_WaterSerenade", "Player_Event", (0, 0), ADULT)],
    "Dm_Awake_Shadow_Get": [("EntryPoint0", "Item_Medal_Shadow", "Player_Event", (0, 0), ADULT)],
    # (the same step in the same place, found in the files alone: nobody has reported these)
    **{f"Dm_Awake_{sage}_Get": [("EntryPoint0", f"Item_Medal_{sage}", "Player_Event", (0, 0), ADULT)]
       for sage in ("Fire", "Forest", "Spirit", "Water")},
    "Dm_MelodyGet_Shadow": [("EntryPoint0", "Item_Melody_ShadowNocturne", "Player_Event", (0, 0), ADULT)],
    # (his place is 0.6 from the marker: steps 3 and 10. Step 25 is a child's camera, 24 an adult's)
    # (Darunia's Spiritual Stone: a child)
    "Dm_DeathMtTrail_0025": [("EntryPoint0", "Item_Stone_Fire", "Player_Event", (0, 0), 1.0)],
    # (bug 1279, the Kokiri Emerald before the Deku Tree: a child)
    "Dm_Kokiri_0130": [("EntryPoint0", "Item_Stone_Forest", "Player_Event", (0, 0), 1.0)],
    "Dm_MelodyGet_Sun_03": [("EntryPoint0", "Item_Melody_SunSong", "Dm_Locator", (-0.6, 0), {25: 1.0, 24: ADULT})],
}
unseen = []
for name, looks in SHOWN.items():
    path = f"{R.SCENE_FLOWS}/{name}.bfevfl.zs"
    camera = root / "CameraAnimation" / (name + ".camera.bfres.zs")
    film_of = scene_views.films(R.unpack(camera.read_bytes(), zs, ds)) if camera.exists() else {}
    for entry, item, by, (x, z), face in looks:
        # (the check itself: the whole scene has a camera there, and it is one)
        whole, _ = scene_views.cameras_at_gift(R, files[path], entry, item)
        assert whole and None not in whole, (name, "the game's own scene has no camera before its gift", whole)
        cams, events = scene_views.cameras_at_gift(R, out[path], entry, item)
        assert cams, (name, "its gift is not reached")
        for cam in cams:
            if cam is None:
                unseen.append(f"{name}: no camera step is left before the gift's words, and Link was moved")
                continue
            look, why = scene_views.held_look(events[cam], film_of, by)
            at = look and scene_views.on_screen(look, (x, face[cam] if isinstance(face, dict) else face, z))
            if why or at is None or max(map(abs, at)) > 0.8:
                unseen.append(f"{name}: camera step {cam} does not show Link's face at the gift's words: {why or at}")
assert not unseen, "\n  ".join(["Link is out of the picture as his gift is told:", *unseen])

# Bug 1279. Showing Link alone is insufficient. Restore the stone's own final pose alongside the
# camera without bringing back the earlier timed shots or making the gift wait on the animation.
emerald = out[f"{R.SCENE_FLOWS}/Dm_Kokiri_0130.bfevfl.zs"]
steps, _, _ = R.scene_steps(emerald)
branches = [struct.unpack_from("<H", emerald, p)[0] for p in steps[23]["forks"]]
assert 81 in branches and 80 in branches, ("Emerald missing from the gift shot", branches)
assert steps[80]["as"] == ("Item_Stone_Forest", "C08")
assert scene_views.events_of(R, emerald)[0][80].data.params.data["IsWaitEnd"] is False

# ... and nothing else of any scene changes for it: without the views the scenes are as they were (every wait, press, gift
# and flag), and with them only the still camera and the Emerald's simultaneous pose return.
views = dict(getattr(maker.qol(), "GIFT_VIEWS", {}))
if views:
    assert set(views) == set(SHOWN), "a view kept that is not looked at above, or the other way round"
    try:
        maker.qol().GIFT_VIEWS = {}
        bare = change(files)
    finally:
        maker.qol().GIFT_VIEWS = views
    known = {f"{R.SCENE_FLOWS}/{n}{v}.bfevfl.zs" for n in views for v in ("", ".110")} & set(paths)
    assert {p for p in paths if bare[p] != out[p]} == known, "a scene without a view of its own changed"
    for path in sorted(known):
        name = path.rsplit("/", 1)[1].split(".")[0]
        kept = views[name]
        (was, starts, _), (now, starts_now, _) = R.scene_steps(bare[path]), R.scene_steps(out[path])
        index = lambda data, pos: struct.unpack_from("<H", data, pos)[0]
        ways = lambda data, s: [index(data, p) for k in ("next", "join") if k in s for p in [s[k]]] + [index(data, p) for p in s.get("cases", [])]
        assert [index(bare[path], p) for p in starts] == [index(out[path], p) for p in starts_now], path
        used = []
        for i, (a, b) in enumerate(zip(was, now)):
            assert ways(bare[path], a) == ways(out[path], b), (path, i, "a way on changed")
            before = [index(bare[path], p) for p in a.get("forks", [])]
            after = [index(out[path], p) for p in b.get("forks", [])]
            if before != after:
                pose = [80] if name == "Dm_Kokiri_0130" and i == 23 else []
                assert after[0] in kept and after[1:] == pose + before, (path, i, before, after)
                used.append(after[0])
        assert sorted(used) == sorted(kept), (path, "each view is in one fork, once", used)
        params = lambda data: [(type(e.data).__name__, dict(e.data.params.data) if getattr(e.data, "params", None) else {})
                               for e in scene_views.events_of(R, data)[0]]
        for i, (a, b) in enumerate(zip(params(bare[path]), params(out[path]))):
            own = {k: v for k, (_, v) in kept.get(i, {}).items()}
            assert (a[0], {**a[1], **own}) == b, (path, i, "a step's values changed")
print("PASS", sum(map(len, SHOWN.values())), "gifts told with Link in the picture, nothing else of their scenes changed")
