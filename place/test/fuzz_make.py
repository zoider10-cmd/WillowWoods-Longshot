"""Make place/test/fuzz_fixture.json: small made-up worlds, each answered by Python's own place() (the frozen seed maker,
Hookshot ef7532a2, PLACEMENT 64) with random.Random("fuzz:<n>"). No game data: the items, areas and hashes are made up
here (G1-G8 gating items, S songs, R rewards, J junk, areas FA FB DX DY), but for the seed maker's constants place()
treats specially: the dungeon items, the token, the Triforce piece.

The worlds are made to reach what real seeds rarely do: the 400 tries running out, two bound groups, the `even` items'
other spot (sorted by the hash's decimal text: hashes of 10 to 20 digits, and pairs like 10^k and 10^k - 1 whose
decimal order is not their numeric or hex order), the fussy spots' shared fill, only_misses, and both "nothing left"
errors. fuzz.ts runs the TypeScript place() on each and must give the same answer.

    python -I place/test/fuzz_make.py <frozen tools/rando> [--out place/test/fuzz_fixture.json]

The same file on every run (the worlds come from random.Random("world:<n>")).
"""
import argparse
import collections
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "logic", "tools"))
import pyjson  # noqa: E402

MIXED, EVEN, BOUND = 400, 150, 100   # (cases of each kind)
GATING = ["G%d" % k for k in range(1, 9)]   # (place() reads no name but the constants below: short ones keep the file small)
SONGS = ["S%d" % k for k in range(1, 7)]
REWARDS = ["R%d" % k for k in range(1, 5)]
JUNK = ["J%d" % k for k in range(1, 6)]
AREAS = ["FA", "FB", "DX", "DY"]


def bare(v):
    """pyjson's value with each hash as plain text ({"h": x} -> x: logic/src/py.ts's decode() reads both alike)"""
    if isinstance(v, list):
        return [bare(x) for x in v]
    if isinstance(v, dict):
        return v["h"] if set(v) == {"h"} else {k: bare(x) for k, x in v.items()}
    return v


def fnv(text):
    """FNV-1a of an ASCII text, as place/test/check.ts's fnv(): the generator's state after, kept short"""
    h = 0x811c9dc5
    for ch in text:
        h = ((h ^ ord(ch)) * 0x01000193) & 0xFFFFFFFF
    return "%08x" % h


def main():
    p = argparse.ArgumentParser()
    p.add_argument("rando")
    p.add_argument("--out", default=os.path.join(HERE, "fuzz_fixture.json"))
    a = p.parse_args()
    sys.path.insert(0, os.path.abspath(a.rando))
    import rando_seed as R
    # ef7532a2 declares 63. Set the fixture's documented starting point in
    # memory, keeping the archived Python files untouched.
    if R.PLACEMENT == 63:
        R.PLACEMENT = 64
    if R.PLACEMENT != 64:
        raise SystemExit("fuzz_make: the source's PLACEMENT is %d, not 64" % R.PLACEMENT)
    # The frozen oracle predates independent dungeon settings. In current
    # Anywhere pools a movable key is already tagged. Untagged dungeon
    # items therefore stay put as in Off, except explicit loose items.
    original_stays = R.place_stays

    def current_stays(spots, which, keys_mode, loose=frozenset()):
        pool, reasons = original_stays(spots, which, int(keys_mode == 1), loose)
        old = "a dungeon's key, map or compass (Dungeon keys: Off)"
        return pool, collections.Counter({
            ("a dungeon item kept in its original chest" if k == old else k): v
            for k, v in reasons.items()
        })

    R.place_stays = current_stays
    E = lambda v: bare(pyjson.enc(v, R.Either))
    TOKEN, TRI = R.TOKEN, R.TRIFORCE_ITEM
    MAP, COMPASS, SMALL, BOSS = "Item_Dungeon_Map", "Item_Dungeon_Compass", "Item_Dungeon_SmallKey", "Item_Dungeon_BossKey"

    def hashes(w, n):
        out = set()
        while len(out) < n:
            kind = w.random()
            if kind < 0.4:
                h = w.randrange(1 << 31, 1 << 64)
            elif kind < 0.8:   # (10^k and its neighbours: decimal order differs from numeric order across lengths)
                h = 10 ** w.randint(10, 19) + w.randint(-3, 3)
            else:
                e = w.randint(10, 18)
                h = w.randrange(10 ** e, 10 ** (e + 1))
            if (1 << 31) <= h < (1 << 64):
                out.add(h)
        out = list(out)
        w.shuffle(out)
        return out

    def rule(w, gating, most=2):
        def way():
            return frozenset(w.sample(gating, w.randint(0, min(most, len(gating))))) | (
                {"Tokens:10"} if w.random() < 0.05 else frozenset())
        r = w.random()
        if r < 0.1:
            return frozenset()
        if r < 0.35:
            return R.Either([way() for _ in range(w.randint(2, 3))])
        return way()

    def world(n, kind):
        w = random.Random("world:%d" % n)
        gating = GATING[:w.randint(1, 6)]
        songs_gating = SONGS[:w.randint(0, 3)]
        prog = frozenset(gating + songs_gating)
        nspots = w.randint(8, 40) if kind != "even" else w.randint(10, 24)
        hs = hashes(w, nspots)
        items = list(gating)
        if kind == "mixed" and w.random() < 0.3:
            items += SONGS[:w.randint(1, 6)]
        if w.random() < 0.3:
            items += [TOKEN] * w.randint(1, 12)
        if w.random() < 0.15:
            items += [TRI] * w.randint(1, 3)
        dungeon_items = []
        if w.random() < 0.5 or kind == "even":
            dungeon_items = [w.choice([MAP, COMPASS, SMALL, BOSS]) for _ in range(w.randint(1, 5 if kind != "even" else 8))]
        if kind == "even":
            dungeon_items += [MAP, COMPASS] * w.randint(1, 3)
        bound_groups = []
        if kind == "bound" or w.random() < 0.2:
            ng = 2 if kind == "bound" else w.randint(1, 2)
            sg = SONGS[:w.randint(1, 4)]
            items += sg
            bound_groups.append(sg)
            if ng == 2:
                rg = REWARDS[:w.randint(1, 4)]
                items += rg
                bound_groups.append(rg)
        items = items + dungeon_items
        while len(items) < nspots:
            items.append(w.choice(JUNK))
        items = items[:nspots]
        w.shuffle(items)
        spots = collections.OrderedDict()
        for h, item in zip(hs, items):
            area = w.choice(AREAS)
            dungeon = None if w.random() < 0.2 else area.startswith("D")
            why = "made-up stays" if w.random() < 0.05 else None
            spots[h] = (area, item, dungeon, why)
        which = w.choice([3, 3, 3, 1, 2])
        keys_mode = w.choice([0, 1, 2, 2])
        logic = w.random() < 0.9
        needs = {h: rule(w, gating + ([] if kind == "even" else songs_gating), 1 if kind == "even" else 2) for h in spots} if logic else None
        hl = list(spots)
        bound = []
        for g in bound_groups:
            where = frozenset(w.sample(hl, min(len(hl), len(g) + w.randint(0, 2))))   # (fewer spots than items: main never asks)
            bound.append((frozenset(g), where))
        only = {}
        if kind == "mixed" and w.random() < 0.3:
            for h in w.sample(hl, w.randint(1, 3)):
                only[h] = (frozenset(w.sample(gating + JUNK, w.randint(1, 4))), frozenset(SONGS[:w.randint(0, 4)]))
        apart = frozenset(only) if only and w.random() < 0.5 else ()
        every = sorted({s[1] for s in spots.values()})
        loose = frozenset(i for i in (MAP, COMPASS, BOSS, SMALL) if w.random() < (0.8 if kind == "even" else 0.4))
        holds = {}
        if kind == "even" or w.random() < 0.5:
            for h in w.sample(hl, w.randint(1, max(1, len(hl) // 2))):
                pick = w.random()
                if kind == "even" and pick < 0.5:
                    holds[h] = frozenset([MAP, COMPASS][:w.randint(1, 2)]) | (frozenset([w.choice(JUNK)]) if w.random() < 0.3 else frozenset())
                else:
                    holds[h] = frozenset(w.sample(every, w.randint(1, len(every)))) | (prog if kind == "even" else frozenset())
        counted = TOKEN in items and w.random() < 0.6
        fixed_more = [(frozenset(w.sample(gating, 1)), TOKEN)] * w.randint(0, 3) if counted else []
        even = loose - prog
        return dict(spots=spots, which=which, keys_mode=keys_mode, needs=needs, bound=bound or None, only=only or None,
                    apart=apart, holds=holds or None, counted=counted, fixed_more=fixed_more, loose=loose, even=even,
                    only_misses=w.random() < 0.8, progression=prog, master=w.random() < 0.3)

    cases = []
    plan = [("mixed", n) for n in range(MIXED)] + [("even", 10000 + n) for n in range(EVEN)] + [("bound", 20000 + n) for n in range(BOUND)]
    for kind, n in plan:
        c = world(n, kind)
        R.PROGRESSION = c["progression"]
        R.MASTER_SHUFFLED = c["master"]
        R.KING_ZORA[0] = None
        rng = random.Random("fuzz:%d" % n)
        out = {}
        try:
            gives, stays, spheres = R.place(rng, c["spots"], c["which"], c["keys_mode"], c["needs"], c["bound"], c["only"],
                                            c["apart"], c["holds"], c["counted"], c["fixed_more"], c["loose"], c["even"],
                                            c["only_misses"])
            out = {"gives": fnv(json.dumps([["%016x" % h, i] for h, i in gives.items()], separators=(",", ":"))),
                   "placed": len(gives), "stays": E(dict(stays)), "spheres": spheres}
        except ValueError as e:
            out = {"error": str(e)}
        out["state"] = fnv(",".join(str(x) for x in rng.getstate()[1]))
        cases.append({"n": n, "kind": kind, "args": {
            "spots": E(c["spots"]), "which": c["which"], "keysMode": c["keys_mode"], "logic": c["needs"] is not None,
            "needs": E(c["needs"]), "bound": E(c["bound"]), "only": E(c["only"]), "apart": E(c["apart"]),
            "holds": E(c["holds"]), "counted": c["counted"], "fixedMore": E(c["fixed_more"]), "loose": E(c["loose"]),
            "even": E(c["even"]), "onlyMisses": c["only_misses"], "progression": E(c["progression"]),
            "masterShuffled": c["master"]}, "out": out})
    consts = {"TOKEN": TOKEN, "TRIFORCE_ITEM": TRI, "DUNGEON_ITEMS": list(R.DUNGEON_ITEMS), "TOKEN_COUNTS": list(R.TOKEN_COUNTS),
              "TOKEN_WORD": R.TOKEN_WORD, "COUNTS_AS": E(R.COUNTS_AS), "RUTO": R.RUTO}
    with open(a.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"source": "Hookshot ef7532a2 tools/rando/rando_seed.py place(), with independent dungeon item rules", "consts": consts, "cases": cases},
                  f, separators=(",", ":"))
    errs = collections.Counter(c["out"].get("error", "(placed)")[:40] for c in cases)
    print("fuzz_make: %d cases written to %s; %s" % (len(cases), a.out, dict(errs)))


if __name__ == "__main__":
    main()
