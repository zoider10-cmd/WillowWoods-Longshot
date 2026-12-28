"""Stage F's differential test: Dungeon entrances and Boss shuffle made by the mod (src/doors.ts, from makeSeed's
decisions) against the frozen Python's files, seed by seed, with the Way 2 harness (harness: dump.py).

For each case (the owner's settings whole, and the cut's settings with the doors and bosses on, on several seed numbers):
  1. dump.py runs the frozen seed maker (tools/rando at Hookshot ef7532a2, a private copy under --work with
     PLACEMENT = 64) on a private game folder: the seed's files in <game>/mods/rando-seed.
  2. tools/diff_doors.ts (Node) makes the same seed with makeSeed and the mod's local data (no giftsOut: Python's seed)
     and the doors' and bosses' plan with src/doors.ts, from the game's own files as the entry reads them in the game
     (the doors' and requests' placements as read.placements gives them, the two flows' bytes: written here once, from
     --romfs, by `facts`).
  3. Here, against Python's own files: each door and boss room request Python changed has the same Dynamic as the plan's
     set gives it, and the plan changes no other; the boss doors' flag is Python's; the two tables' rows are Python's
     (but the row's flow and entry point: the rematches' flow, the room's host); each moved room's events in Python's
     WillowBossDoor flow do what the plan's ops do (the same flags, the same map change's params, the same late event);
     Jabu-Jabu's swallow leads where Python's does.

Everything made is made from the game: it stays under --work (in %TEMP%) and is deleted unless --keep.

  python -I mod/tools/diff_doors.py --hookshot <Way 1> --work <%TEMP% folder> --node <node.exe> [--jobs 4]
      [--only a,b] [--keep] [--ts-only]
"""
import argparse
import concurrent.futures
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time

# Each boss room's own boss's rematch entry in DreamBossStage, written out here (not the mod's HOSTS): each row's
# EntryPointName is checked against it, and that the entry is in the game's flow.
REMATCH = {"InsideTheDekuTree": "Rematch_Gohma", "DodongoCavern": "Rematch_Dodongo", "ForestTemple": "Rematch_PhantomGanon",
           "FireTemple": "Rematch_Volvagia", "WaterTemple": "Rematch_Morpha", "ShadowTemple": "Rematch_Bongobongo",
           "SpiritTemple": "Rematch_Twinrova"}
# The blue warps' flow (src/doors.ts WARP_FLOW, bug 621: the mod's own, Python has none of it): read as a fact.
WARP_FLOW = "Event/EventFlow/Dm_SY_BancChange_EscapeDungeon.bfevfl.zs"
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from diff_checks import FROZEN, archive, options   # noqa: E402

OWNER_SEEDS = list(range(1, 13))
CUT_SEEDS = list(range(101, 111))
DOORS_ON = ["rando_entrances=3", "rando_entrances_mix=1", "rando_boss_shuffle=1"]


def cases(a):
    out = {}
    cut, owner = options(a.node, "cut"), options(a.node, "owner")
    cut = [l for l in cut if not l.split("=")[0] in ("rando_entrances", "rando_entrances_mix", "rando_boss_shuffle")] + DOORS_ON
    for s in OWNER_SEEDS:
        out["owner-%d" % s] = owner + ["rando_seed=%d" % s]
    for s in CUT_SEEDS:
        out["cutdoors-%d" % s] = cut + ["rando_seed=%d" % s]
    return out


def python_side(a, rando, name, lines):
    game = os.path.join(a.work, "games", name)
    if a.ts_only and os.path.isdir(os.path.join(game, "mods", "rando-seed")):
        return game
    shutil.rmtree(game, ignore_errors=True)
    os.makedirs(game)
    with open(os.path.join(game, "hookshot_options.ini"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    t = time.perf_counter()
    done = subprocess.run([sys.executable, "-I", "-B", os.path.join(a.harness, "dump.py"), "--rando", rando, "--out", game,
                           "--name", "py-dump.json", "--", a.romfs, "--game", game],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    with open(os.path.join(game, "py.log"), "w", encoding="utf-8") as f:
        f.write(done.stdout + "\n---- stderr\n" + done.stderr)
    print("python %s: exit %s in %.0f s" % (name, done.returncode, time.perf_counter() - t), flush=True)
    return game


def tools(rando):
    sys.path.insert(0, rando)
    import rando_seed as R
    import zstandard as zs
    return R, zs


def facts(a, R, zs, out):
    """The game's facts the entry reads in the game, as it reads them: every ENTRANCE_ACTOR and BOSS_REQUEST placement of
    the doors' and boss rooms' _Static files ({id, actor, file, name, params}, read.placements' shape), the two flows'
    bytes and whether the analyzed table's template row has a SubFlowList."""
    dicts = R.dictionaries(a.romfs, zs)

    def read(rel):
        return R.unpack(open(os.path.join(a.romfs, *rel.split("/")), "rb").read(), zs, dicts)
    read.romfs = a.romfs

    def js(v):
        if v[0] == "dict":
            return {k: js(x) for k, x in v[1].items()}
        if v[0] == "array":
            return [js(x) for x in v[1]]
        if v[0] == "string":
            return v[1]
        if v[0] == 0xD0:
            return struct.unpack("<I", v[1])[0] != 0
        if v[0] == 0xD1:
            return struct.unpack("<i", v[1])[0]
        if v[0] == 0xD2:
            return struct.unpack("<f", v[1])[0]
        return None
    files = set()
    for d, (stems, _, _) in R.DUNGEON_DOORS.items():
        files.update(R.entrance_file(s) for s in stems)
        files.add(R.entrance_out_file(d))
    for d in R.BOSS_ROOMS:
        files.add(R.entrance_out_file(d))
    places = []
    for rel in sorted(files):
        tree, _ = R.byml_parse(read(rel))
        for x in tree[1]["Actors"][1]:
            g = x[1].get("Gyaml", ("", ""))[1]
            if g not in (R.ENTRANCE_ACTOR, R.BOSS_REQUEST):
                continue
            p = {"id": "%016x" % struct.unpack("<Q", x[1]["Hash"][1])[0], "actor": g, "file": rel,
                 "params": js(x[1]["Dynamic"]) if "Dynamic" in x[1] else {}}
            if "Name" in x[1]:
                p["name"] = x[1]["Name"][1]
            places.append(p)
    os.makedirs(out, exist_ok=True)
    for rel, name in ((R.BOSS_DOOR_FROM, "boss_from.bfevfl"), (R.JABU_FLOW, "jabu.bfevfl"), (WARP_FLOW, "warp.bfevfl")):
        with open(os.path.join(out, name), "wb") as f:
            f.write(read(rel))
    tab, _ = R.byml_parse(read(R.EVENT_TABLES[1]))
    sub = any(r[1].get("__RowId", ("", ""))[1] == R.BOSS_DOOR_TEMPLATE and "SubFlowList" in r[1] for r in tab[1])
    with open(os.path.join(out, "facts.json"), "w", encoding="utf-8") as f:
        json.dump({"places": places, "templateHasSubFlows": sub}, f)
    return read


def compare(a, R, zs, read, name, game):
    """the plan (ts-doors.json) against Python's files: a list of differences, empty when the same"""
    seed = os.path.join(game, "mods", "rando-seed")
    dicts = R.dictionaries(a.romfs, zs)
    pyread = lambda rel: R.unpack(open(os.path.join(seed, "romfs", *rel.split("/")), "rb").read(), zs, dicts)
    has = lambda rel: os.path.isfile(os.path.join(seed, "romfs", *rel.split("/")))
    with open(os.path.join(game, "ts-doors.json"), encoding="utf-8") as f:
        ts = json.load(f)
    log = open(os.path.join(game, "py.log"), encoding="utf-8").read()
    bad = []
    row = {"case": name}
    if "error" in ts:
        return row, ["ts: " + ts["error"]]
    dr = ts.get("dr")
    lines = lambda n: [l.split("|") for l in open(os.path.join(seed, n), encoding="utf-8").read().splitlines() if l.strip()] if os.path.isfile(os.path.join(seed, n)) else []
    py_doors = sorted([l[0], l[1]] for l in lines("entrances.txt") if l[0] != l[1])
    py_bosses = sorted([l[0], l[1]] for l in lines("boss_doors.txt") if l[0] != l[1])
    if not dr:
        if py_doors or py_bosses:
            bad.append("no plan, Python moved %d doors, %d bosses" % (len(py_doors), len(py_bosses)))
        return row, bad
    if sorted(map(list, dr["dm"])) != py_doors:
        bad.append("doors moved %s, Python's %s" % (dr["dm"], py_doors))
    if sorted(map(list, dr["bm"])) != py_bosses:
        bad.append("bosses moved %s, Python's %s" % (dr["bm"], py_bosses))
    m = re.search(r"bosses' rooms led elsewhere \(the flag ([^)]+)\)", log)
    if (m.group(1) if m else None) != dr["bf"]:
        bad.append("boss flag %s, Python's %s" % (dr["bf"], m.group(1) if m else None))
    row.update(doors=len(dr["dm"]), bosses=len(dr["bm"]))
    # the map files: every door and request placement Python changed, as the plan sets it; and no other
    sets = {(f, i): ("dyn", d) for f, i, d, _ in dr["p"]}
    for f, i, ev in dr["r"]:
        sets[(f, i)] = ("req", ev)
    files = sorted({f for f, _ in sets} | {rel for rel in set(R.entrance_file(s) for d in R.DUNGEON_DOORS.values() for s in d[0]) |
                                           set(R.entrance_out_file(d) for d in list(R.DUNGEON_DOORS) + list(R.BOSS_ROOMS))})
    h = lambda x: "%016x" % struct.unpack("<Q", x[1]["Hash"][1])[0]
    placements = 0
    for rel in files:
        was = {h(x): x for x in R.byml_parse(read(rel))[0][1]["Actors"][1]}
        now = {h(x): x for x in R.byml_parse(pyread(rel))[0][1]["Actors"][1]} if has(rel) else was
        for hh, x in was.items():
            if x[1].get("Gyaml", ("", ""))[1] not in (R.ENTRANCE_ACTOR, R.BOSS_REQUEST):
                continue
            want = now[hh][1].get("Dynamic")
            mine = sets.get((rel, hh))
            if mine is None:
                if want != x[1].get("Dynamic"):
                    bad.append("%s %s: Python changed it, the plan does not" % (rel, hh))
                continue
            placements += 1
            if mine[0] == "req":
                got = ("dict", dict(x[1]["Dynamic"][1], RequestEventName=("string", mine[1])))
            else:
                got = ("dict", {k: (("string", v) if isinstance(v, str) else (0xD0, struct.pack("<I", 1 if v else 0))) for k, v in mine[1].items()})
            if norm(got) != norm(want):
                bad.append("%s %s: the plan gives %s, Python %s" % (rel, hh, norm(got), norm(want)))
    row["placements"] = placements
    if len(sets) != placements:
        bad.append("%d placements in the plan, %d of them found" % (len(sets), placements))
    # the bosses: rows, flow
    if dr["bm"]:
        bad += rows_same(R, pyread, read, dr)
        bad += flow_same(R, pyread, read, dr)
    # Jabu-Jabu's swallow
    jabu = dict(map(tuple, dr["dm"])).get(R.JABU)
    ops = dict(map(tuple, dr["o"])).get(R.JABU_FLOW)
    if jabu:
        evfl = R.evfl_module()
        flow = evfl.EventFlow()
        flow.read(pyread(R.JABU_FLOW))
        want = [e for e in flow.flowchart.events if isinstance(e.data, evfl.ActionEvent) and str(e.data.actor_action.v) == "EventReserveBancChange"
                and e.data.params is not None and e.data.params.data.get("NextBanc") != R.JABU and e.name == swallow_name(R, read)]
        mine = [o for o in (ops or []) if o.get("id") == "JabuSwallow"]
        if len(want) != 1 or len(mine) != 1:
            bad.append("Jabu's swallow: %d in Python's flow, %d in the plan" % (len(want), len(mine)))
        else:
            bad += params_same("Jabu's swallow", dict(want[0].data.params.data), mine[0]["params"])
            check = [o for o in ops if o.get("op") == "branch"]
            if [(o.get("before"), o.get("flag"), o.get("then")) for o in check] != [(swallow_name(R, read), ":RaceOn", "JabuSwallow")]:
                bad.append("Jabu's swallow's check: %s" % check)
        row["jabu"] = jabu
        if "Jabu-Jabu's swallow leads to" not in log:
            bad.append("Python says nothing of Jabu's swallow")
    elif ops:
        bad.append("a swallow patch with Jabu-Jabu's own belly behind his door")
    bad += mouth_same(R, zs, read, pyread, ts.get("start") or {})
    row["size"] = ts.get("size")
    return row, bad


def mouth_same(R, zs, read, pyread, start):
    """JABU_MOUTH: the mod's new game starts with a flag of it exactly when Python's flag list starts it so and the game's
    does not (Python sets them only with another dungeon behind Jabu-Jabu's door)"""
    bad = []
    folder = os.path.join(R.FLAG_LIST)
    names = sorted(n for n in os.listdir(os.path.join(read.romfs, folder)) if n.startswith("GameDataList.") and ".byml" in n.lower())
    game, py = read(folder + "/" + names[0]), pyread(folder + "/" + names[0])
    for flag in R.JABU_MOUTH:
        on_py = R.flag_defaults(py, {flag: True}) is None
        on_game = R.flag_defaults(game, {flag: True}) is None
        if (flag in start) != (on_py and not on_game):
            bad.append("start flag %s: the mod's %s, Python's list %s, the game's %s" % (flag, flag in start, on_py, on_game))
    return bad


def swallow_name(R, read):
    evfl = R.evfl_module()
    flow = evfl.EventFlow()
    flow.read(read(R.JABU_FLOW))
    return next(e.name for e in flow.flowchart.events if isinstance(e.data, evfl.ActionEvent) and str(e.data.actor_action.v) == "EventReserveBancChange"
                and e.data.params is not None and e.data.params.data.get("NextBanc") == R.JABU)


def norm(v):
    """a BYML node as plain values (bools by their truth), for comparing"""
    if v is None:
        return None
    if v[0] == "dict":
        return {k: norm(x) for k, x in v[1].items()}
    if v[0] == "array":
        return [norm(x) for x in v[1]]
    if v[0] == 0xD0:
        return struct.unpack("<I", v[1])[0] != 0
    return v[1] if v[0] == "string" else (v[0], v[1].hex() if isinstance(v[1], bytes) else v[1])


def params_same(what, py, mine):
    """Python's event params against the plan's action's: the same, but the arrays a flow patch cannot give, which must
    be all zeros in Python's (the game's own values)"""
    bad = []
    for k, v in py.items():
        if isinstance(v, list):
            if any(x != 0 for x in v):
                bad.append("%s: Python's %s is %s, not zeros (left out of the plan)" % (what, k, v))
            continue
        if k not in mine or (mine[k] != v and not (isinstance(v, float) and abs(mine[k] - v) < 1e-6)):
            bad.append("%s: %s is %r in the plan, %r in Python's" % (what, k, mine.get(k), v))
    for k in mine:
        if k not in py:
            bad.append("%s: the plan's %s is not Python's" % (what, k))
    return bad


def rows_same(R, pyread, read, dr):
    bad = []
    ours = dict((t, ops) for t, ops in dr["w"])
    for rel, analyzed in zip(R.EVENT_TABLES, (False, True)):
        py = {r[1]["__RowId"][1]: r[1] for r in R.byml_parse(pyread(rel))[0][1]}
        game = {r[1]["__RowId"][1]: r[1] for r in R.byml_parse(read(rel))[0][1]}
        for room, _ in dr["bm"]:
            key = "%s_%s" % (R.BOSS_DOOR_NAME, room)
            op = next((o for o in ours.get(rel, []) if o["key"] == key), None)
            if key not in py or op is None:
                bad.append("%s: row %s in Python's %s, in the plan's %s" % (rel, key, key in py, op is not None))
                continue
            row = {k: norm(v) for k, v in game[op["from"]].items()}
            row["__RowId"] = key
            for path, v in (op.get("set") or {}).items():
                row[path] = v
            want = {k: norm(v) for k, v in py[key].items()}
            if not analyzed:   # (the plan's row names the rematches' flow and the room's host entry: Python's its own flow)
                want["FlowchartFileName"] = "Work/Event/EventFlow/DreamBossStage.evfc"
                want["EntryPointName"] = REMATCH.get(room)
            else:   # (bug 621: every moved room's own fight's event is a child event of its row; Python's only a late one)
                want["ChildEventList"] = [R.BOSS_ROOMS[room][0]]
            if row != want:
                diff = sorted(k for k in set(row) | set(want) if row.get(k) != want.get(k))
                bad.append("%s: row %s differs in %s" % (rel, key, diff))
    return bad


def flow_same(R, pyread, read, dr):
    """each moved room's events in Python's WillowBossDoor flow against the plan's ops on the rematches' flow"""
    evfl = R.evfl_module()
    gflow = evfl.EventFlow()
    gflow.read(read(R.BOSS_DOOR_FROM))
    game_first = {e.name: e.main_event.v.name for e in gflow.flowchart.entry_points}
    flow = evfl.EventFlow()
    flow.read(pyread(R.BOSS_DOOR_FLOW))
    ops = dict(map(tuple, dr["o"])).get(R.BOSS_DOOR_FROM) or []
    by = {o["id"]: o for o in ops}
    bad = []
    for n, (room, boss) in enumerate(sorted(map(tuple, dr["bm"]))):
        ep = next((e for e in flow.flowchart.entry_points if e.name == "%s_%s" % (R.BOSS_DOOR_NAME, room)), None)
        if ep is None:
            bad.append("no entry of %s in Python's flow" % room)
            continue
        ask = ep.main_event.v.data
        flag = ask.params.data["GameDataName"]
        walk, here = ask.cases[R.BOSS_FLAG_OUT].v, ask.cases[R.BOSS_FLAG_SET].v
        chain = lambda e: [e] + (chain(e.data.nxt.v) if getattr(e.data, "nxt", None) is not None and e.data.nxt.v is not None else [])
        py_walk, py_here = chain(walk), chain(here)
        mine_walk = []
        e = by.get(by.get("B%dIfWalk" % n, {}).get("then"))
        while e:
            mine_walk.append(e)
            e = by.get(e.get("next"))
        mine_here = []
        e = by.get(by.get("B%dIfHere" % n, {}).get("then"))
        while e:
            mine_here.append(e)
            e = by.get(e.get("next"))
        ids = [o.get("id") for o in ops]
        here_at, walk_at = ids.index("B%dIfHere" % n) if "B%dIfHere" % n in ids else -1, ids.index("B%dIfWalk" % n) if "B%dIfWalk" % n in ids else -1
        if not 0 <= here_at < walk_at:
            bad.append("%s: IfHere at %d, IfWalk at %d (the boss flag must be asked first)" % (room, here_at, walk_at))
        first = game_first.get(REMATCH.get(room))
        for b in ("B%dIfHere" % n, "B%dIfWalk" % n):
            if by.get(b, {}).get("before") != first or first is None:
                bad.append("%s: %s before %s, the game's %s's first event %s" % (room, b, by.get(b, {}).get("before"), REMATCH.get(room), first))
        if by.get("B%dIfWalk" % n, {}).get("flag") != ":BossRooms":
            bad.append("%s: IfWalk asks %s" % (room, by.get("B%dIfWalk" % n, {}).get("flag")))
        if by.get("B%dIfHere" % n, {}).get("flag") != flag:
            bad.append("%s: the plan asks %s, Python %s" % (room, by.get("B%dIfHere" % n, {}).get("flag"), flag))
        for what, py, mine in (("walked in", py_walk, mine_walk), ("sent here", py_here, mine_here)):
            if len(py) != len(mine):
                bad.append("%s %s: %d events in Python's, %d in the plan" % (room, what, len(py), len(mine)))
                continue
            for p, m in zip(py, mine):
                if str(p.data.actor_action.v) != m["action"] or p.data.actor.v.identifier.name != m["actor"]:
                    bad.append("%s %s: %s.%s in Python's, %s.%s in the plan" % (room, what, p.data.actor.v.identifier.name, p.data.actor_action.v, m["actor"], m["action"]))
                    continue
                bad += params_same("%s %s %s" % (room, what, m["id"]), dict(p.data.params.data), m["params"])
    return bad


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--harness", required=True)
    p.add_argument("--hookshot", required=True)
    p.add_argument("--romfs", default=os.environ.get("WAY2_ROMFS"), required=not os.environ.get("WAY2_ROMFS"))
    p.add_argument("--work", required=True)
    p.add_argument("--node", required=True)
    p.add_argument("--jobs", type=int, default=4)
    p.add_argument("--only")
    p.add_argument("--keep", action="store_true")
    p.add_argument("--ts-only", action="store_true", help="the Python seeds of a kept run reused")
    a = p.parse_args()
    a.harness, a.work = os.path.abspath(a.harness), os.path.abspath(a.work)
    os.makedirs(a.work, exist_ok=True)
    rando_root = os.path.join(a.work, "frozen")
    rando = os.path.join(rando_root, "tools", "rando")
    if not (a.ts_only and os.path.isdir(rando)):
        shutil.rmtree(rando_root, ignore_errors=True)
        archive(a.hookshot, FROZEN, "tools/rando", rando_root)
        src_path = os.path.join(rando, "rando_seed.py")
        src = open(src_path, encoding="utf-8").read()
        src, n = re.subn(r"^PLACEMENT = \d+", "PLACEMENT = 64", src, count=1, flags=re.M)
        if n != 1:
            raise SystemExit("no PLACEMENT line in the frozen rando_seed.py")
        open(src_path, "w", encoding="utf-8", newline="").write(src)
    all_cases = cases(a)
    names = a.only.split(",") if a.only else list(all_cases)
    t0 = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, a.jobs)) as pool:
        games = dict(zip(names, pool.map(lambda n: python_side(a, rando, n, all_cases[n]), names)))
    R, zs = tools(rando)
    fdir = os.path.join(a.work, "facts")
    read = facts(a, R, zs, fdir)
    done = subprocess.run([a.node, "--experimental-transform-types", "--no-warnings", os.path.join(HERE, "diff_doors.ts"), fdir] + [games[n] for n in names],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    print(done.stdout[-3000:], flush=True)
    if done.returncode:
        raise SystemExit("diff_doors.ts failed")
    rows = []
    for n in names:
        row, bad = compare(a, R, zs, read, n, games[n])
        row["same"] = not bad
        if bad:
            row["diff"] = bad[:8]
        print(json.dumps(row), flush=True)
        rows.append(row)
    same = [r for r in rows if r["same"]]
    print("diff_doors: %d of %d cases the same; %d doors and %d boss rooms moved, %d placements compared; %.0f s"
          % (len(same), len(rows), sum(r.get("doors", 0) for r in rows), sum(r.get("bosses", 0) for r in rows),
             sum(r.get("placements", 0) for r in rows), time.perf_counter() - t0))
    with open(os.path.join(a.work, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=1)
    if not a.keep:
        shutil.rmtree(os.path.join(a.work, "games"), ignore_errors=True)
        shutil.rmtree(rando_root, ignore_errors=True)
        shutil.rmtree(fdir, ignore_errors=True)
    sys.exit(0 if len(same) == len(rows) else 1)


if __name__ == "__main__":
    main()
