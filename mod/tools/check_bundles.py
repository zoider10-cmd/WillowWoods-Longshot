# @way2-check suite=rules needs=scene seconds=2 why="the numbers in our words for a bundle of arrows, nuts or Bombchus are the game's own (bug 1079)"
"""Read-only. Pass the frozen rando tools directory and the local RomFS root.

What a bundle gives is its row in the game's pouch table (PouchActorInfo, BundleActorNum). Every name of ours with a number
that is a bundle's (mod/src/checks.ts ITEM_NAMES: "Arrows (5)") is held to that row."""
import re
import sys
from pathlib import Path

import zstandard as zs

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_fixes as maker

sys.path.insert(0, sys.argv[1])
import rando_seed as R

root = Path(sys.argv[2])
table = next(iter(sorted(root.glob("RSDB/PouchActorInfo.Product.*.rstbl.byml.zs"))))
raw = R.unpack(table.read_bytes(), zs, R.dictionaries(str(root), zs))
pouch = {row["__RowId"].split("/")[-1].split(".")[0]: row for row in maker.json_of(R.byml_parse(raw)[0])}

source = (Path(__file__).resolve().parents[1] / "src/checks.ts").read_text(encoding="utf8")
names = source[source.index("export const ITEM_NAMES"):]
names = dict(re.findall(r'\b(\w+): "([^"]*)"', names[:names.index("\n};")]))
said = {item: int(m[1]) for item, name in names.items() if "Bundle" in item and (m := re.search(r"\((\d+)\)$", name))}
need = {"TBox_ArrowBundle_Small", "TBox_ArrowBundle_Medium", "TBox_ArrowBundle_Large", "TBox_DekuNutBundle",
        "Item_BombchuBundle_Small", "Item_BombchuBundle_Large"}
assert need <= said.keys(), "a bundle's name says no number: %s" % sorted(need - said.keys())
wrong = ["%s: ours says %d, the game gives %s" % (item, n, pouch[item].get("BundleActorNum"))
         for item, n in sorted(said.items()) if pouch[item].get("BundleActorNum") != n]
assert not wrong, "\n  ".join(["wrong numbers:", *wrong])
print("PASS bundles: %d names say what the game gives (%s)" % (len(said), ", ".join("%s %d" % (i.split("_", 1)[1], n) for i, n in sorted(said.items()))))
