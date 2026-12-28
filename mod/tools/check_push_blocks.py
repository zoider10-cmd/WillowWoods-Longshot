# @way2-check suite=rules needs=scene seconds=8 why="the premise of bug 1213's other half, from the game's own maps: every push block that kept a strength item in the rules of the Forest, Shadow and Water Temples is of the light kind, and no heavy one stands in those three temples"
"""The rules ask an adult no strength item for the push blocks of the Forest, Shadow and Water Temples (FREE_BLOCKS in
logic/src/needs.ts), because those blocks are the kind Obj_MovableBox_A_05, not the heavy Obj_MovableBox_A_04. The
rules' own tests (logic/test/free_blocks.ts) take that for granted, and so does the second judge. This reads it from
the maps and the actors' packs, and takes nothing from the rules, the judge or the tables but the three names above.

    python -I -B mod/tools/check_push_blocks.py <tools/rando> <the game's romfs>

Without the game's files it says SKIP and checks nothing. Read only; nothing is written. What it cannot say: that a
light block needs no strength. That is Link's own push check, and was seen in the game for each of these five (2026-12-23 and 2026-12-26).
"""
import re
import sys
from pathlib import Path

LIGHT, HEAVY = "Obj_MovableBox_A_05", "Obj_MovableBox_A_04"
# (the blocks the rules once asked the Goron's Bracelet for: map folder, room)
BLOCKS = {
    0x6472a35314d5c463: ("ForestTemple", 7), 0x52d23b35e9da71eb: ("ForestTemple", 8),
    0xf6250e775fee5ed0: ("ShadowTemple", 11),
    0x6bfad1b81dfc7e5a: ("WaterTemple", 8), 0xce77a8f0da18626c: ("WaterTemple", 14),
}
TEMPLES = ("ForestTemple", "ShadowTemple", "WaterTemple")

if len(sys.argv) < 3 or not (Path(sys.argv[2]) / "Banc").is_dir() or not (Path(sys.argv[1]) / "rando_seed.py").is_file():
    print("SKIP check_push_blocks: the game's maps or the seed maker's readers are not on this PC (<tools/rando> <romfs>); nothing was checked")
    raise SystemExit(0)

sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import rando_seed as R
import zstandard as zs

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
read = lambda rel: R.unpack((root / rel).read_bytes(), zs, ds)


def plain(node):
    """a parsed value without its type marks (a number: its bits, whole and without a sign)"""
    kind, value = node
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [plain(v) for v in value]
    return int.from_bytes(value, "little") if isinstance(value, bytes) else value


# the logic's own list still names these three temples and no other (another temple needs its blocks looked at first)
needs = (Path(__file__).resolve().parents[2] / "logic" / "src" / "needs.ts").read_text(encoding="utf-8")
listed = re.search(r"const FREE_BLOCKS\b[^=]*= new Set\(\[(.*?)\]\)", needs).group(1)
assert sorted(re.findall(r'"(\w+)"', listed)) == sorted(TEMPLES), listed

placed, heavy = {}, {}
for folder in sorted(p for p in (root / "Banc").iterdir() if p.is_dir()):
    for path in sorted(folder.glob("*.bcett.byml.zs")):
        raw = read(path.relative_to(root).as_posix())
        if LIGHT.encode() not in raw and HEAVY.encode() not in raw:
            continue
        for actor in plain(R.byml_parse(raw)[0])["Actors"]:
            kind = actor.get("Gyaml")
            if kind in (LIGHT, HEAVY):
                placed[actor["Hash"]] = (kind, folder.name, (actor.get("Dynamic") or {}).get("DefaultDungeonRoomIndex"))
                if kind == HEAVY:
                    heavy[folder.name] = heavy.get(folder.name, 0) + 1

for block, (folder, room) in BLOCKS.items():
    assert placed.get(block) == (LIGHT, folder, room), ("%016x" % block, placed.get(block))
for temple in TEMPLES:
    assert temple not in heavy, (temple, "a heavy block stands here", heavy[temple])
# (the search does see the heavy kind where it stands)
assert heavy == {"SpiritTemple": 3, "GerudoTrainingGround": 1}, heavy


def push_type(actor):
    """the kind the actor's own pack gives Link's push check (its file, else the one that file stands on)"""
    pack = R.sarc_read(read(f"Pack/Actor/{actor}.pack.zs"))
    found = {}
    for name, data in pack.items():
        if "GrabMoveActorParam" in name and name.endswith(".bgyml"):
            value = plain(R.byml_parse(data)[0])
            if "GrabMoveActorType" in value:
                found[name] = value["GrabMoveActorType"]
    return found


light, strong = push_type(LIGHT), push_type(HEAVY)
assert light and strong, (light, strong)
own = {actor: [v for n, v in kinds.items() if actor in n] for actor, kinds in ((LIGHT, light), (HEAVY, strong))}
print("push kinds:", own, "of", light, strong)
assert len(own[LIGHT]) == 1 and len(own[HEAVY]) == 1 and own[LIGHT] != own[HEAVY], "the two kinds are not two to the push check"
print(f"OK push blocks: {len(BLOCKS)} blocks the rules let an adult push are {LIGHT}; no {HEAVY} in {', '.join(TEMPLES)} (they stand in {heavy})")
