r"""The rolling Goron's gift is not held back for the Bomb Bag (bug 255: stopped with a Bombchu, "you don't have a bomb
bag"): both questions of IsGet.Item_BombBag_Small in his flow (GORON_BAG_FLOWS) go on to the gift's talk either way.
Reads the game's flow from GAME's romfs (default F:\Games\OOT Remake Rando); skipped where it is not."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tools", "rando"))
import rando_seed as R  # noqa: E402

romfs = os.path.join(os.environ.get("GAME", r"F:\Games\OOT Remake Rando"), "romfs")
path = os.path.join(romfs, *R.GORON_BAG_FLOW.split("/"))
if not os.path.exists(path):
    print("skip: no game romfs (%s)" % path)
    sys.exit(0)
import zstandard as zs  # noqa: E402
data = R.unpack(open(path, "rb").read(), zs, R.dictionaries(romfs, zs))
for rel, event in R.GORON_BAG_FLOWS:
    data = R.flow_switch_yes(data, event, "EventQueryIsGameDataBool", R.GORON_BAG_FLAG, R.GORON_BAG_USES)
evfl = R.evfl_module()
f = evfl.EventFlow()
f.read(data)
bad = []
for e in f.flowchart.events:
    if e.name in ("Event12", "Event21"):
        cases = {k: v.v.name for k, v in e.data.cases.items()}
        if cases[0] != cases[1] or cases[0] == "Event22":
            bad.append("%s: %s" % (e.name, cases))
print("\n".join(bad) if bad else "ok: the rolling Goron gives his gift with or without the Bomb Bag")
sys.exit(1 if bad else 0)
