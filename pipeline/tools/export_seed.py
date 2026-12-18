"""The Python side of the whole-seed check (pipeline/test/): the world the map files give, and one seed's decisions.

  --world OUT   the neutral world (pipeline/README.md, "The world input"): every map file of romfs/Banc in the order main()
                reads them, each actor's hash, Gyaml, place, turn, scale and Dynamic entries; the Gossip Stones' labels;
                the lesson names the game's flag list has. The same for every seed. GAME-MADE: keep it under %TEMP%.
  --seed N      one seed's front values and decisions, made by the frozen seed maker (tools/rando at Hookshot ef7532a2)
                in a private copy under %TEMP% with PLACEMENT 64 (--placement) and recording calls before lines of main() (they read
                its locals, change nothing), run on a private game folder whose hookshot_options.ini is
                --ini (main() runs whole: the seed's files are written there, and the small text files read back).
                --try k: the seed's arrangement k (make()'s more_tries). Exit 75 when main() raises SeedRetry
                (written to --out as {"retry": ...}), as a go does.

Both hold the game's ids and the player's game's facts: keep them under %TEMP%, never commit them.

  python -I export_seed.py --rando <frozen tools/rando> --romfs <romfs> --world world.json [--consts consts.json]
  python -I export_seed.py --rando <frozen tools/rando> --romfs <romfs> --ini <options.ini> --seed N [--try k] --out f.json
"""
import argparse
import contextlib
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import textwrap
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "logic", "tools"))
import pyjson  # noqa: E402

HOOKS = [
    ("chests", "    # ---- Quest rewards: the gifts that take part, as spots among the chests' ----"),
    ("user", "    user_rule = lambda h, need: user_need(need, user_found[h]"),
    ("after", "    unknown = sorted({s[0] for h, s in spots.items() if s[0] not in RULES and h not in gifts"),
    ("end", "    if a.dry_run:\n        print(\"\\n\".join(spoiler[:50]))"),
]
TNEEDS_FROM = "    moved_boss = {d for d in set(owners.values())"
TNEEDS_TO = "    tneeds = {h: tracked(h, tracked_soil(h, n), ending_of.get(h)) for h, n in needs.items()}"
INPUTS = ["spots", "maps", "skulls", "pieces", "bosses", "boss_seen", "suns", "rutos", "pots", "placed", "every_skull",
          "which", "keys_mode", "placement", "draw", "logic_now", "shield_shelf", "seed", "stamp"]
RETRY_CODE = 75
FILES = ["checks.txt", "check_after.txt", "check_ways.txt", "rando_hints.txt", "dungeon_items.txt", "dungeon_shelves.txt",
         "tracker.txt", "boss_doors.txt", "entrances.txt", "keyrings.txt", "start_items.txt", "skull_tiers.txt",
         "shelf_flags.txt", "new_game_flag.txt", "triforce.txt", "dungeon_words.txt", "spoiler.txt", "rando_stamp.txt",
         "rando_stamp.first.txt"]


class Stop(Exception):
    pass


class Tee(io.StringIO):
    """what main() prints, kept, and shown as well"""
    def __init__(self, out):
        super().__init__()
        self.out = out

    def write(self, s):
        self.out.write(s)
        return super().write(s)


def private_copy(rando, placement=64):
    work = tempfile.mkdtemp(prefix="way2-pipeline-src-")
    dst = os.path.join(work, "rando")
    shutil.copytree(rando, dst, ignore=shutil.ignore_patterns("__pycache__", "test_pins.txt", "test_placement.txt"))
    path = os.path.join(dst, "rando_seed.py")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    text = "\n".join(("PLACEMENT = %d  # (set by pipeline/tools/export_seed.py)" % placement if l.startswith("PLACEMENT = ") else l)
                     for l in text.split("\n"))
    for name, anchor in HOOKS:
        if text.count(anchor) != 1:
            raise SystemExit("export: the hook %s's line is not once in the source" % name)
        text = text.replace(anchor, "    _HOOK(%r, locals())\n" % name + anchor)
    start, end = text.index(TNEEDS_FROM), text.index(TNEEDS_TO) + len(TNEEDS_TO)
    tneeds_src = textwrap.dedent(text[start:end])
    text += "\n_HOOK = lambda name, where: None\n"
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return work, dst, tneeds_src


def hx(h):
    return "%016x" % (h & 0xFFFFFFFFFFFFFFFF) if isinstance(h, int) else h


def rule_text(R, r):
    """a rule as the canonical text both sides write: None, {a,b}, or E[a,b/c] (an Either's ways in order)"""
    if r is None:
        return "None"
    if isinstance(r, R.Either):
        return "E[" + "/".join(",".join(sorted(w)) for w in r) + "]"
    return "{" + ",".join(sorted(r)) + "}"


# ---- the world ----

def world(R, romfs):
    import zstandard as zs
    dicts = R.dictionaries(romfs, zs)
    paths = []
    for top, dirs, names in os.walk(os.path.join(romfs, "Banc")):
        dirs.sort()
        paths += [os.path.join(top, n) for n in sorted(names) if ".bcett.byml" in n.lower()]
    files = []
    three = lambda d, v: list(struct.unpack_from("<3f", d, v + 8)) if int.from_bytes(d[v + 1:v + 4], "little") == 3 else None
    for path in sorted(paths, key=lambda q: os.path.relpath(q, romfs).replace("\\", "/")):
        rel = os.path.relpath(path, romfs).replace("\\", "/")
        f = {"rel": rel, "actors": []}
        try:
            d = R.unpack(open(path, "rb").read(), zs, dicts)
            R.chests(d)
        except Exception as e:   # (main skips such a file whole)
            f["skipped"] = str(e)
            files.append(f)
            continue
        key_at, str_at, root = struct.unpack_from("<III", d, 4)
        keys, strings = R.table(d, key_at), R.table(d, str_at)
        f["dropKey"] = "Drop__DropActor" in keys
        try:
            R.byml_parse(d)
            f["parses"] = True
        except (ValueError, struct.error, IndexError):
            f["parses"] = False
        for name, kind, value, _ in R.entries(d, root, keys):
            if name != "Actors" or kind != 0xC0:
                continue
            n = int.from_bytes(d[value + 1:value + 4], "little")
            vals = value + 4 + (n + 3 & ~3)
            for i in range(n):
                if d[value + 4 + i] != 0xC1:
                    continue
                a = {}
                for k, t, v, where in R.entries(d, struct.unpack_from("<I", d, vals + 4 * i)[0], keys):
                    if k == "Hash" and t == 0xD5:
                        a["h"] = "%016x" % struct.unpack_from("<Q", d, v)[0]
                    elif k == "Hash" and t == 0xD3:
                        a["h"], a["h32"] = "%016x" % v, True
                    elif k == "Gyaml" and t == 0xA0:
                        a["g"] = strings[v] if v < len(strings) else ""
                    elif k == "Name" and t == 0xA0:
                        a["n"] = strings[v] if v < len(strings) else ""
                    elif k in ("Translate", "Rotate", "Scale") and t == 0xC0:
                        x = three(d, v)
                        if x is not None:
                            a[k[0].lower()] = x
                    elif k == "Dynamic" and t == 0xC1:
                        dyn = []
                        for dk, dt, dv, _ in R.entries(d, v, keys):
                            dyn.append([dk, dt, (strings[dv] if dv < len(strings) else None) if dt == 0xA0 else dv])
                        a["d"] = dyn
                if "n" in a and not (a.get("g", "").startswith(R.HINT_STONE_ACTOR) or a.get("g") == R.HOLE_ANCHOR):
                    del a["n"]   # (the names read: the Gossip Stones' (stone_places) and the grottos' anchors (hole_anchors))
                f["actors"].append(a)
        # the Gossip Stones as stone_places (11068) finds them: anywhere in the file's tree, in its walk's order
        parts = rel.split("/")
        if len(parts) == 3 and parts[2].endswith(".bcett.byml.zs") and R.HINT_STONE_ACTOR.encode() in d:
            f["stones"] = []

            def walk(node):
                kind, value = node if isinstance(node, tuple) and len(node) == 2 else (None, None)
                if kind == "dict":
                    gy, name, at = value.get("Gyaml"), value.get("Name"), value.get("Translate")
                    if gy and gy[0] == "string" and gy[1].startswith(R.HINT_STONE_ACTOR) and name and name[0] == "string" and at and at[0] == "array":
                        f["stones"].append([name[1], [struct.unpack("<f", v[1][:4])[0] if isinstance(v[1], (bytes, bytearray)) else float(v[1])
                                                      for v in at[1][:3]]])
                    for v in value.values():
                        walk(v)
                elif kind == "array":
                    for v in value:
                        walk(v)
            walk(R.byml_parse(d)[0])
        files.append(f)
    # the Gossip Stones' labels (main 15822: the first Mals archive with the stones' text, msbt_labels' order)
    labels = None
    folder = os.path.join(romfs, "Mals")
    for n in sorted(n for n in (os.listdir(folder) if os.path.isdir(folder) else []) if n.endswith(".sarc.zs")):
        parts = R.sarc_read(R.unpack(open(os.path.join(folder, n), "rb").read(), zs, dicts))
        text = parts.get(R.HINT_TEXT)
        if text is not None:
            labels = [l for l in R.msbt_labels(text) if l.startswith(R.HINT_PREFIX) and not l.startswith(R.HINT_NOT)]
            break
    # the lesson names the flag list has the flags of (main 14616-14628, flagged())
    flagged = None
    try:
        folder = os.path.join(romfs, R.FLAG_LIST)
        n = sorted(n for n in os.listdir(folder) if n.startswith("GameDataList.") and ".byml" in n.lower())[0]
        flag_list = R.unpack(open(os.path.join(folder, n), "rb").read(), zs, dicts)
        flagged = []
        for name in sorted({R.lesson_flag(i) for i in R.LESSON_ITEMS + tuple(R.LESSON_NAMED) + R.LESSON_FAMILIES}):
            try:
                R.flag_defaults(flag_list, {word + name: False for word in R.SONG_WORDS if word})
                flagged.append(name)
            except ValueError:
                pass
    except (OSError, IndexError, ValueError):
        pass
    return {"files": files, "stoneLabels": labels, "lessonFlagged": flagged}


# ---- one seed ----

def seed_record(R, a, tneeds_src):
    E = lambda v: pyjson.enc(v, R.Either)
    rt = lambda r: rule_text(R, r)
    rec = {"seed": a.seed, "seedText": str(a.seed), "try": a.try_}

    def hook(name, w):
        s = w["a"]
        if name == "chests":
            rec["front"] = {k: E(w[k]) for k in INPUTS if k in w}
            rec["front"]["settings"] = E({k: v for k, v in vars(s).items() if k not in ("romfs", "game")})
            rec["front"]["soil"] = E(sorted(h for h, x in w["about"].items() if x.get("soil")))
            rec["front"]["about"] = E(w["about"])
            rec["front"]["exits"] = E({k: sorted(v) for k, v in w["exits"].items()})
            rec["front"]["subAreas"] = E({k: sorted(v) for k, v in w["sub_areas"].items()})
            rec["front"]["files"] = list(w["files"])
            rec["front"]["progression"] = E(R.PROGRESSION)
        elif name == "user":
            rec["user"] = [[hx(h), [r.line for r in rs]] for h, rs in (w["user_found"] or {}).items()]
        elif name == "after":
            rec["placed"] = {"gives": [[hx(h), x] for h, x in w["gives"].items()], "stays": E(dict(w["stays"])),
                             "spheres": w["spheres"]}
        elif name == "end":
            ns = dict(vars(R))
            ns.update(w)
            exec(tneeds_src, ns)
            tneeds, needs = ns["tneeds"], w["needs"]
            gives, gifts = w["gives"], w["gifts"]
            took = list(w["able"]) if s.skulltulas else []
            tracked, tracked_soil, fit_rule = ns["tracked"], ns["tracked_soil"], R.fit_rule
            skull_asks, heart_asks, bosses = w["skull_asks"], w["heart_asks"], w["bosses"]
            rows = {"chest": [], "skull": [], "pot": [], "piece": [], "gift": [], "shelf": []}
            for h in gives:
                if h not in gifts and R.check_listed(h, w["placement"]):
                    rows["chest"].append([hx(h), rt(tneeds[h])])
            for h in took:
                rows["skull"].append([hx(h), rt(tneeds.get(h) or fit_rule(tracked_soil(h, skull_asks(h))))])
            for h in w["pots"]:
                rows["pot"].append([hx(h), rt(tneeds.get(h) or heart_asks(h))])
            for h in w["pieces"]:
                rows["piece"].append([hx(h), rt(tracked(h, needs.get(h) or heart_asks(h), bosses.get(h)))])
            for h, g in gifts.items():
                if h in gives and g.key in R.GIFT_PLACES:
                    rows["gift"].append([hx(h), rt(tneeds[h])])
            for h in w["shelves"]:
                if h in gives:
                    rows["shelf"].append([hx(h), rt(needs[h])])
            spoiler = w["spoiler"]
            pairs = lambda m: [[hx(k), hx(v)] for k, v in m.items()]
            rec["decisions"] = {
                "stamp": w["stamp"], "draw": w["draw"], "drawText": str(w["draw"]), "logic": bool(w["logic"]),
                "gives": [[hx(h), x] for h, x in gives.items()],
                "shelfPrices": [[hx(h), p] for h, p in w["shelf_prices"].items()],
                "fairyPrices": [[k, p] for k, p in w["fairy_cost"].items()],
                "behind": pairs(w["behind"]), "fights": pairs(w["fights"]),
                "owners": pairs(w["owners"]), "skullDrops": pairs(w["skull_drops"]), "heartDrops": pairs(w["heart_drops"]),
                "potDrops": pairs(w["pot_drops"]),
                "hints": [[l, t] for l, t in w["hints"]],
                "spheres": w["spheres"],
                "sphereLines": spoiler[:2 + len(w["spheres"])] if w["logic"] and w["spheres"] is not None else None,
                "tneeds": [[hx(h), rt(n)] for h, n in tneeds.items()],
                "tracker": rows,
            }
    return rec, hook


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--rando", required=True)
    p.add_argument("--romfs", required=True)
    p.add_argument("--world")
    p.add_argument("--consts")
    p.add_argument("--ini")
    p.add_argument("--seed", type=int)
    p.add_argument("--try", dest="try_", type=int, default=0)
    p.add_argument("--out")
    p.add_argument("--placement", type=int, default=64, help="PLACEMENT in the private copy (64; 65 for a source that has it)")
    p.add_argument("--my-rules", help="a player's my_check_rules.txt, put in the private game folder's rando/")
    p.add_argument("--second-game", help="(internal) make.py's second go (USER_AGAIN) on this game folder, the first go's")
    a = p.parse_args()
    work, src, tneeds_src = private_copy(os.path.abspath(a.rando), a.placement)
    game = a.second_game or os.path.join(work, "game")
    if not a.second_game:
        os.makedirs(game)
        if a.my_rules:
            os.makedirs(os.path.join(game, "rando"))
            shutil.copy2(a.my_rules, os.path.join(game, "rando", "my_check_rules.txt"))
    try:
        sys.path.insert(0, src)
        import rando_seed as R   # noqa: E402
        if a.consts:
            consts = {}
            for k, v in sorted(vars(R).items()):
                if k[:1].isupper() or k.startswith("_") and k[1:2].isupper():
                    ok, val = pyjson.try_enc(v, R.Either)
                    if ok:
                        consts[k] = val
            with open(a.consts, "w", encoding="utf-8") as f:
                json.dump(consts, f, separators=(",", ":"))
        if a.world:
            t0 = time.perf_counter()
            w = world(R, os.path.abspath(a.romfs))
            with open(a.world, "w", encoding="utf-8") as f:
                json.dump(w, f, separators=(",", ":"))
            print("export: world: %d map files, %d actors, %d stone labels, %.1f s" % (
                len(w["files"]), sum(len(x["actors"]) for x in w["files"]), len(w["stoneLabels"] or []), time.perf_counter() - t0))
        if a.seed is None:
            return 0
        if not a.second_game:
            shutil.copy2(a.ini, os.path.join(game, "hookshot_options.ini"))
        R.SEED_TRY = a.try_
        if a.second_game:   # (go_run("second"): SECOND_GO, in a run of its own as make()'s go())
            R.SECOND_GO, R.RULES_NONE, R.RULES_SURE = R.GOES["second"]
            R.GO_RUN = True
        rec, hook = seed_record(R, a, tneeds_src)
        R._HOOK = hook
        sys.argv = ["rando_seed.py", os.path.abspath(a.romfs), "--game", game, "--seed", str(a.seed)]
        code = 0
        t0 = time.perf_counter()
        said = Tee(sys.stdout)
        try:
            with contextlib.redirect_stdout(said):
                R.main()
        except Stop:
            pass
        except R.SeedRetry as e:
            rec["retry"] = str(e.code)
            code = RETRY_CODE
        except SystemExit as e:
            rec["stop"] = str(e.code)
            code = 1
        rec["ms"] = (time.perf_counter() - t0) * 1000
        nothing = [l for l in said.getvalue().splitlines() if l.startswith("nothing to shuffle: ")]
        if not code and "decisions" not in rec and nothing:   # (main's early end, 13996: its line)
            rec["nothing"] = nothing[0]
        if not code and "decisions" not in rec:
            rec["stop"] = "main() ended before its spoiler"
            code = 1
        if not code:   # (the small text files as written, byte for byte: latin-1 text of the raw bytes, CRLF kept)
            mod = os.path.join(game, "mods", "rando-seed")
            rec["files"] = {}
            for name in FILES:
                path = os.path.join(mod, name)
                if os.path.isfile(path):
                    with open(path, "rb") as f:
                        rec["files"][name] = f.read().decode("latin-1")
            rec["userAgain"] = bool(R.USER_AGAIN)
            rec["namesTied"] = bool(R.NAMES_TIED)
            if R.USER_AGAIN and not a.second_game:   # (make()'s last("second"): the seed made once more, by the list written)
                out2 = a.out + ".second"
                r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "--rando", a.rando, "--romfs", a.romfs, "--ini", a.ini,
                                    "--seed", str(a.seed), "--try", str(a.try_), "--out", out2, "--second-game", game, "--placement", str(a.placement)],
                                   capture_output=True, text=True, encoding="utf-8", errors="replace")
                if os.path.isfile(out2):
                    with open(out2, encoding="utf-8") as f:
                        rec["second"] = json.load(f)
                    os.remove(out2)
                else:
                    rec["second"] = {"stop": "the second go: " + (r.stderr.strip().splitlines() or ["?"])[-1]}
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rec, f, separators=(",", ":"))
        print("export: seed %d try %d: %s" % (a.seed, a.try_, rec.get("retry") or rec.get("stop") or "%d given" % len(rec["decisions"]["gives"])))
        return code
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
