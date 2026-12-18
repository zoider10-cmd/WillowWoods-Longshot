"""Copy the port's sources (rng, logic, streams, place, hints, pipeline: their src only) into mod/src/port/, keeping
their folders, so the mod's worker can import pipeline's makeSeed (a mod imports only files of its own folder).
src/port/ is generated and git-ignored: run this after a merge that changes the port.

Rule tables made before the split (data/rules64.json and rules65.json holding every overworld variant) are split here
as tools/split_rules.ts splits them: the dungeon table and the variants' names stay, each variant goes to
data/rules<p>/<name>.json (src/rulefiles.ts), of which a worker reads only the one its seed asks for.

    python -I mod/tools/sync_port.py
"""
import json
import os
import shutil

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(os.path.dirname(HERE), "src", "port")
PARTS = ["mod/src/families.ts", "rng/random.ts", "logic/src", "streams", "place/src", "hints/src", "pipeline/src"]


def variant_path(data, placement, key):
    """src/rulefiles.ts variantPath: data/rules65/open_zelda_s.json for the variant open,zelda,s"""
    return os.path.join(data, "rules%d" % placement, key.replace(",", "_") + ".json")


def split_rules(data):
    """Each placement's rules held whole split into the dungeon table and the variants' names, and a file a variant."""
    for placement in (64, 65):
        path = os.path.join(data, "rules%d.json" % placement)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as f:
            rules = json.load(f)
        over = (rules or {}).get("overworld") or {}
        if "variants" not in over:
            continue
        variants = over.pop("variants")
        over["keys"] = list(variants)
        sub = os.path.join(data, "rules%d" % placement)
        shutil.rmtree(sub, ignore_errors=True)
        os.makedirs(sub)
        dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        for key, value in variants.items():
            with open(variant_path(data, placement, key), "w", encoding="utf-8", newline="\n") as f:
                f.write(dump(value))
        if len(os.listdir(sub)) != len(variants):
            raise SystemExit("sync_port: rules%d: two variants in one file" % placement)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(dump({"dungeon": rules["dungeon"], "overworld": over}))
        print("sync_port: split %s: %d overworld variants into %s" % (path, len(variants), sub))


WORLD_KEYS = ("MARKS", "HEART_ACTORS", "KEEP_IF", "SKULLTULA", "CONTAINER", "SUN_ACTOR", "RUTO_ACTOR", "HINT_STONE_ACTOR",
              "HOLE_ANCHOR", "HINT_TEXT", "HINT_PREFIX", "HINT_NOT")


def world_keys(data):
    """data/worldkeys.json: the seed maker's constants the entry reads the game's map files with (src/worldread.ts
    WorldKeys: names of actors, parameters and files from data/tables.json's consts, none of the game's ids), as
    tools/make_local.ts writes it. `null` where this PC has no tables."""
    path = os.path.join(data, "tables.json")
    keys = None
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            tables = json.load(f)
        consts = (tables or {}).get("consts")
        if consts:
            keys = {k: consts[k] for k in WORLD_KEYS}
            named = dict(consts["LESSON_NAMED"]["m"])
            items = list(consts["LESSON_ITEMS"]) + list(named) + list(consts["LESSON_FAMILIES"])
            keys["LESSON_FLAGS"] = sorted({named.get(i, i) for i in items})
            keys["LESSON_WORDS"] = [w for w in consts["SONG_WORDS"] if w]
    with open(os.path.join(data, "worldkeys.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(keys, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("sync_port: data/worldkeys.json: %s" % ("%d constants" % len(keys) if keys else "null (no tables on this PC)"))


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    n = 0
    for part in PARTS:
        src = os.path.join(ROOT, part)
        if os.path.isfile(src):
            files = [src]
        else:
            files = [os.path.join(d, f) for d, _, fs in os.walk(src) if "test" not in os.path.relpath(d, src).split(os.sep)
                     for f in fs if f.endswith(".ts")]
        for f in files:
            dst = os.path.join(OUT, os.path.relpath(f, ROOT))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(f, dst)
            n += 1
    print("sync_port: %d files into %s" % (n, OUT))
    for name in ("tables.json", "rules64.json", "rules65.json", "version.json", "fixes_typed.json", "fixes.json"):   # (none on this PC: `null`, the worker says so; tools/make_local.ts makes them)
        path = os.path.join(os.path.dirname(HERE), "data", name)
        if not os.path.exists(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8", newline="\n") as f:
                f.write("null\n")
            print("sync_port: no local data: wrote null into", path)
    split_rules(os.path.join(os.path.dirname(HERE), "data"))
    world_keys(os.path.join(os.path.dirname(HERE), "data"))
    # (the tests' reference world, test/local/world.json: export_seed.py --world's, slimmed by tools/make_local.ts; made
    #  from the game, for this PC's tests and tools/diff_world.ts alone, never shipped: `null` where there is none)
    ref = os.path.join(os.path.dirname(HERE), "test", "local", "world.json")
    if not os.path.exists(ref):
        os.makedirs(os.path.dirname(ref), exist_ok=True)
        with open(ref, "w", encoding="utf-8", newline="\n") as f:
            f.write("null\n")
        print("sync_port: no reference world: wrote null into", ref)
    stale = os.path.join(os.path.dirname(HERE), "local", "data.ts")   # (the old form, in the scripts: over their 2 MB)
    if os.path.exists(stale):
        os.remove(stale)
        print("sync_port: removed the old", stale)


if __name__ == "__main__":
    main()
