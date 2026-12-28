# @way2-check suite=rules needs=scene seconds=? why="the two night-behaviour paths against the game's files"
"""Compare the two night behavior paths to stock and frozen Willow Woods."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(1, sys.argv[1])
import make_fixes as maker
import rando_seed as R
import zstandard as zs

root = Path(sys.argv[2])
ds = R.dictionaries(str(root), zs)
maps = sorted(p.relative_to(root).as_posix() for p in (root/"Banc").rglob("*_Static.bcett.byml.zs"))
_, paths, apply = next(job for _, job in maker.qol().entries(R, maker.cut_settings(), maps)
                       if job[0] == "skulltulas_day")
before = {p:R.unpack((root/p).read_bytes(), zs, ds) for p in paths}
after = apply(before)
night = maker.night_variant(R, before, after)
assert len(night["maps"]) == 18
assert sum(len(p["ops"]) for p in night["maps"]) == 30
assert night["from"] == R.NIGHT_SKULLTULA_LOGIC and not (root/night["to"]).exists()
assert R.night_skulltula_logic_day(before[night["from"]]) == after[night["from"]]
for patch in night["maps"]:
    data = before[patch["target"]]
    groups = R.byml_parse(data)[0][1]["AiGroups"][1]
    for op in patch["ops"]:
        old = groups[int(op["path"].split("/")[1])][1]["Logic"][1]
        assert "Logic/" + old.split("/")[-1] + "b" == night["from"]
        assert "Logic/" + op["value"].split("/")[-1] + "b" == night["to"]
    assert R.skulltulas_by_day(data)[0] == after[patch["target"]]
pack = night["pack"]
orig = R.sarc_read(before[pack])
both = R.sarc_read(after[pack])
assert both[night["ai"]] == orig[R.SKULLTULA_AI]
assert both[R.SKULLTULA_AI] == R.skulltula_ai_day(orig[R.SKULLTULA_AI])
assert "AI/" + night["select"]["ops"][0]["value"].split("/")[-1] + "b" == night["ai"]
assert len(maker.lspatch().make(before[pack], after[pack])) <= maker.SIZE_CAP
print("PASS 18 maps, 30 group paths, original night AI, original logic source and daytime edits")
