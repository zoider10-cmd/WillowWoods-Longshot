"""Read-only. Pass the frozen rando tools directory and the local RomFS root."""
import sys
from pathlib import Path
import zstandard as zs
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixes as maker

sys.path.insert(0, sys.argv[1])
import rando_seed as R

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
ev = R.evfl_module()


def read(path):
    return R.unpack((root / path).read_bytes(), zs, ds)


def chart(raw):
    f = ev.EventFlow()
    f.read(raw)
    return f.flowchart


def project(fc, arm, flag):
    def resolve(e):
        if e and e.name.startswith("WWChoice"):
            assert e.data.actor_query.v.v == "EventQueryIsGameDataBool"
            assert e.data.params.data["GameDataName"] == flag
            return e.data.cases[arm].v
        return e

    def name(e):
        return resolve(e).name.removeprefix("WWAlt") if e else None

    pending = [p.main_event.v for p in fc.entry_points]
    graph = {("entry", p.name): name(p.main_event.v) for p in fc.entry_points}
    while pending:
        e = resolve(pending.pop())
        if not e or name(e) in graph:
            continue
        d = e.data
        edges = {k: getattr(d, k).v for k in ("nxt", "join") if hasattr(d, k)}
        edges.update({i: v.v for i, v in getattr(d, "cases", {}).items()})
        edges.update({i: v.v for i, v in enumerate(getattr(d, "forks", []))})
        pending.extend(edges.values())
        op = getattr(d, "actor_query", None) or getattr(d, "actor_action", None)
        graph[name(e)] = (type(d), (d.actor.v.identifier.name, op.v.v) if op else None,
                          getattr(getattr(d, "params", None), "data", {}), {k:name(v) for k,v in edges.items()})
    return graph


for path, which, key in [(R.FISH_FLOW, "fish", "AnyFish"), (R.SKULL_KID_FLOW, "skull kid", "FastSkullKid"),
                         (R.GALLERY_FLOW, "gallery", "ArcheryWins"), (R.HORSE_ARCHERY_FLOW, "horse", "ArcheryWins"),
                         (R.BOWLING_FLOW, "bowling", "ArcheryWins"), (R.OPENING, "opening", "SkipOpening"),
                         (R.SWORD_FLOW, "sword", "ReplaceKokiriSword"),
                         (R.GUARDS_FLOW, "guards", "CastleGuards"),
                         (R.SHOP_FLOW, "shops", "ShuffleShops")]:
    raw = read(path)
    if which == "bowling":
        raw = R.bowling_order_flow(raw)
    if which == "sword":
        assert maker.COMFORT_FLOWS.get("kokiri_sword_chest") == key, "sword event always shortened"
    if which == "shops":
        assert maker.COMFORT_FLOWS.get("shop_bottles") == key
    if which == "guards":
        assert maker.COMFORT_FLOWS.get("castle_guards") == key, "castle guards always let Link pass"
    transform = {"shops": lambda data: maker.shop_bottles(R, data), "guards": R.castle_guards_pass, "sword": R.sword_chest_plain,
                 "opening": R.opening_skip, "bowling": R.bowling_out_flow}
    on = transform[which](raw) if which in transform else R.qol_flow(raw, which)
    flag = maker.race_won_flag().split(".")[0] + "." + key
    made = maker.comfort_flow(R, raw, on, key)
    for arm, expected in enumerate((on, raw)):
        assert project(chart(made), arm, flag) == project(chart(expected), arm, flag), (which, arm)
    patch = maker.lspatch().make(read(path), made)
    assert len(patch) <= maker.SIZE_CAP
    print(which, "both graphs match", len(patch))

packs = maker.push_packs(R, str(root))
files = {p:read(p) for p in packs}
patches = maker.push_ops(R, files)
by_target = {p["target"]:p["ops"] for p in patches}
seen = set()
for raw in files.values():
    parts = R.sarc_read(raw)
    for target in by_target.keys() & parts.keys():
        data = parts[target]
        curve = maker.json_of(R.byml_parse(data)[0][1]["MoveSpeed"])
        for op in by_target[target]:
            if op["path"] == "MoveSpeed/MaxX":
                curve["MaxX"] = op["value"]
            else:
                curve["Data"][int(op["path"].split("/")[-1])] = op["value"]
        assert curve == maker.json_of(R.byml_parse(R.fast_push_param(data))[0][1]["MoveSpeed"])
        seen.add(target)
assert seen == by_target.keys()
print(len(files), "packs,", len(seen), "typed curves match")
