# @way2-check suite=manual needs=args why="every gift whose flow counts a Piece of Heart is on PIECE_BACK_GIFTS; takes --hookshot, --node and --work, not the scene checks' two folders: run it when a gift joins the shuffle"
"""Stage B's gift hearts: every gift of the shuffle whose game prize is a Piece of Heart and whose give runs the flow's
own heart step (Dm_SY_Get::CheckHeart) must be on src/swaps.ts PIECE_BACK_GIFTS. The reward rule renames only the
add; CheckHeart reads the flow's own item name, so with another seed item there it counts a piece as well (Bombchu
Bowling's second win, the owner's try-out 2026-12-12).

Game-free (no game run): the game's own flows on this PC's romfs, read with the frozen Python's evfl and dictionaries
(tools/rando at Hookshot ef7532a2, git archive'd into --work, read only). For each gift of the frozen GIFTS and SCRUBS tables, each
event of its flow naming one of its prizes is walked (next events, switch cases, forks, sub-flows into their flowcharts)
until CheckHeart. Says, for the cut's gifts (fixed.ts cutSettings, GIFTS_OUT), which run it; fails when one with a
piece is missing from the list. Nothing made from the game is written.

  python -I mod/tools/check_gift_hearts.py --hookshot <Way 1 checkout> --node <node.exe>
      [--romfs <romfs>] --work <scratch>
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import diff_checks as dc   # (archive, FROZEN)

PIECE = "Obj_Heart_Piece"
TARGET = "CheckHeart"


def ts_lists(node):
    """the cut's gift keys and PIECE_BACK_GIFTS, from the mod's own sources"""
    src = lambda f: "file:///" + os.path.join(HERE, "..", "src", f).replace("\\", "/")
    code = ('import { cutSettings } from "%s"; import { giftsFor } from "%s"; import { PIECE_BACK_GIFTS } from "%s";\n'
            'console.log(JSON.stringify({ cut: giftsFor(cutSettings()).map((g) => g.key), back: PIECE_BACK_GIFTS }));'
            % (src("fixed.ts"), src("gifts.ts"), src("drops.ts")))
    out = subprocess.run([node, "--experimental-transform-types", "--no-warnings", "--input-type=module", "-e", code],
                         check=True, stdout=subprocess.PIPE, text=True).stdout
    return json.loads(out.strip().splitlines()[-1])


class Flows:
    def __init__(self, R, evfl, zs, romfs):
        self.R, self.evfl, self.zs, self.romfs = R, evfl, zs, romfs
        self.dicts = R.dictionaries(romfs, zs)
        self.cache = {}

    def get(self, name):
        if name not in self.cache:
            p = os.path.join(self.romfs, "Event", "EventFlow", name + ".bfevfl.zs")
            fc = None
            if os.path.isfile(p):
                f = self.evfl.EventFlow()
                with open(p, "rb") as fh:
                    f.read(self.R.unpack(fh.read(), self.zs, self.dicts))
                fc = f.flowchart
            self.cache[name] = fc
        return self.cache[name]


def strings(c):
    out = []
    for v in (c.data.values() if c is not None else ()):
        if isinstance(v, str):
            out.append(v)
        elif isinstance(v, (list, tuple)):
            out += [x for x in v if isinstance(x, str)]
    return out


def successors(e):
    d = e.data
    for name in ("nxt", "join"):
        x = getattr(d, name, None)
        if x is not None and getattr(x, "v", None) is not None:
            yield x.v
    for c in (getattr(d, "cases", None) or {}).values():
        if c.v is not None:
            yield c.v
    for f in (getattr(d, "forks", None) or []):
        if f.v is not None:
            yield f.v


def reaches(flows, evfl, fc, start, seen, depth=0):
    """the step that runs CheckHeart from `start` (a sub-flow's entry point of that name, or an action), or None"""
    stack = [start]
    while stack:
        e = stack.pop()
        key = (fc.name, e.name)
        if key in seen:
            continue
        seen.add(key)
        d = e.data
        if isinstance(d, evfl.ActionEvent) and d.actor_action.v.v == TARGET:
            return "%s:%s" % (fc.name, e.name)
        if isinstance(d, evfl.SubFlowEvent):
            if d.entry_point_name == TARGET:
                return "%s:%s -> %s::%s" % (fc.name, e.name, d.res_flowchart_name or fc.name, TARGET)
            sub = flows.get(d.res_flowchart_name) if d.res_flowchart_name else fc
            ep = next((p for p in sub.entry_points if p.name == d.entry_point_name), None) if sub else None
            if ep is not None and ep.main_event.v is not None and depth < 8:
                r = reaches(flows, evfl, sub, ep.main_event.v, seen, depth + 1)
                if r:
                    return "%s:%s -> %s" % (fc.name, e.name, r)
        stack.extend(successors(e))
    return None


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--hookshot", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--romfs", default=os.environ.get("WAY2_ROMFS"), required=not os.environ.get("WAY2_ROMFS"))
    p.add_argument("--work", required=True)
    a = p.parse_args()
    lists = ts_lists(a.node)
    root = os.path.join(a.work, "frozen")
    shutil.rmtree(root, ignore_errors=True)
    dc.archive(a.hookshot, dc.FROZEN, "tools/rando", root)
    sys.path.insert(0, os.path.join(root, "tools", "rando"))
    import rando_seed as R
    import evfl
    import zstandard as zs
    flows = Flows(R, evfl, zs, a.romfs)
    missing, rows = [], []
    # (the Business Scrubs' too: their two hearts run CheckHeart as the gifts do; they come back as reward rules)
    for g in tuple(R.GIFTS) + tuple(getattr(R, "SCRUBS", ())):
        fc = flows.get(g.flow)
        if fc is None:
            rows.append((g.key, "no flow %s" % g.flow, None))
            continue
        path = None
        for e in fc.events:
            if isinstance(e.data, (evfl.SubFlowEvent, evfl.ActionEvent)) and set(g.olds) & set(strings(e.data.params)):
                path = reaches(flows, evfl, fc, e, set())
                if path:
                    break
        rows.append((g.key, path, PIECE in g.olds))
        if path and PIECE in g.olds and g.key not in lists["back"]:
            missing.append(g.key)
    for key, path, piece in rows:
        print("%-20s %s %s%s" % (key, "cut " if key in lists["cut"] else "out ", "piece " if piece else "      ",
                                 ("runs CheckHeart: " + path) if path and piece is not None else (path or "no CheckHeart")))
    cut_missing = [k for k in missing if k in lists["cut"]]
    print("check_gift_hearts: %d gifts with a piece run CheckHeart; missing from PIECE_BACK_GIFTS: %s (in the cut: %s)"
          % (sum(1 for k, path, piece in rows if path and piece), missing or "none", cut_missing or "none"))
    shutil.rmtree(root, ignore_errors=True)
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
