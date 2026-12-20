"""Writes fixture.json: the real functions of rando_seed.py (the frozen source, ef7532a2) called on MADE-UP inputs,
with their outputs, for check.ts. Nothing here is read from the game, so the file may be committed.
    py -I streams/test/make_fixture.py <the archived tools/rando folder>
(the source: git -C <a Hookshot checkout> archive ef7532a2 tools/rando | tar -x -C <a %TEMP% folder>)
The same file on every run (seeded generators only; str hashes play no part: see check_hashseed below)."""
import json
import os
import random
import re
import sys

SRC = os.path.abspath(sys.argv[1])
sys.path.insert(0, SRC)
import rando_seed as R  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
G = random.Random("way2 streams fixture")   # (the made-up inputs' own generator)
H = lambda h: str(h)


def seeds():
    out = [0, 1, 2, 7, 11, 22, 33, 99, 1200901882, 654209111, 2 ** 31 - 1, 2 ** 31, 2 ** 32, 2 ** 32 + 1, 2 ** 53 - 1,
           2 ** 53, 2 ** 53 + 1, 2 ** 64 + 12345, 10 ** 30 + 7, -1, -5, -(2 ** 40)]
    out += [G.randrange(0, 2 ** 31) for _ in range(60)]
    return out


def enc(n):   # (a Python int for JSON: past 2^53 as {"i": text})
    return {"i": str(n)} if abs(n) > 2 ** 53 - 1 else n


def seed_drawn():
    return [[enc(s), k, enc(R.seed_drawn(s, k))] for s in seeds() for k in range(0, R.SEED_TRIES + 1)]


def crc():
    texts = ["", "a", "arrangement:1:1", "The quick brown fox jumps over the lazy dog", "\x00\x01\x7f" * 30]
    texts += ["".join(chr(G.randrange(32, 127)) for _ in range(G.randrange(1, 80))) for _ in range(40)]
    import zlib
    return [[t, zlib.crc32(t.encode("ascii"))] for t in texts]


def rounds():
    xs = [0.5, 1.5, 2.5, 3.5, -0.5, -1.5, -2.5, 0.49999999999999994, 2.5000000000000004, 149.5, 150.5, 12.5, 37.5, 74.9, 75.0]
    xs += [p / 5 for p in range(0, 800)] + [p / 10 for p in range(0, 800)] + [G.uniform(-1000, 1000) for _ in range(200)]
    return [[x, round(x)] for x in xs]


# Retired placement versions are no longer supported. Exercise the current
# algorithm on different draws instead of repeating each draw at four versions.
CURRENT = 79


def shop_price():
    out = []
    for text in ["shop prices:%d:%d" % (s, m) for s in seeds() for m in (1, 2, 3)] + ["made up %d" % i for i in range(194)]:
        for mode in (0, 1, 2, 3):
            rng = random.Random(text)
            out.append([text, mode, CURRENT, [R.shop_price(rng, mode, CURRENT) for _ in range(25)]])
    return out


def shop_stream():
    """main()'s loop (rando_seed.py 14226-14229) on the real shops() and shop_slots()"""
    out = []
    for draw in seeds() + list(range(300, 314)):
        for mode in (1, 2, 3):
            for every in (0, 1):
                for shield in (False, True):
                    roll = random.Random("shop prices:%d:%d" % (draw, mode))
                    got = []
                    for shop in R.shops(CURRENT):
                        for k, (index, actor) in enumerate(R.shop_slots(shop, every, shield)):
                            got.append(R.shop_price(roll, mode, CURRENT))
                    out.append([enc(draw), mode, CURRENT, every, shield, got])
    return out


def fairies():
    return [[enc(s), mode, list(R.fairy_prices(s, mode).items())] for s in seeds() for mode in (0, 1, 2, 3)]


def fairy_modes():
    return [[st, sh, R.fairy_price_mode(st, sh)] for st in range(0, 6) for sh in range(0, 4)]


def shops_table():
    return [[p, [[s.key, [list(x) for x in R.shop_slots(s, e, sh)]] for s in R.shops(p) for e in (0, 1) for sh in (False, True)]]
            for p in (CURRENT,)]


ALL_DOORS = list(R.ENTRANCE_ADULT) + list(R.ENTRANCE_CHILD) + [R.JABU, R.SPIRIT]
ADULT_DOORS = [True, False, ("InsideTheDekuTree",), ("BottomOfTheWell",), ("InsideTheDekuTree", "BottomOfTheWell", "ForestTemple")]
FINISHED = [None, frozenset(), frozenset({"ForestTemple", "ShadowTemple", "DodongoCavern"})]


def ad(x):   # (adult_doors for JSON: true / false / a list)
    return x if isinstance(x, bool) else list(x)


def fin(x):
    return None if x is None else sorted(x)


def fits_rules():
    out = {"fits": [], "child_fits": [], "spirit_fits": [], "pool": [], "pass": []}
    for door in ALL_DOORS:
        for dungeon in ALL_DOORS:
            for tun in (False, True):
                for adt in ADULT_DOORS:
                    for f in FINISHED:
                        out["fits"].append([door, dungeon, tun, ad(adt), fin(f), R.entrance_fits(door, dungeon, tun, adt, f)])
            for adt in ADULT_DOORS:
                out["child_fits"].append([door, dungeon, ad(adt), R.entrance_child_fits(door, dungeon, adt)])
                out["spirit_fits"].append([door, dungeon, ad(adt), R.entrance_spirit_fits(door, dungeon, adt)])
    for bits in range(64):
        args = [bool(bits & (1 << i)) for i in range(4)]
        for adt in ADULT_DOORS:
            for spirit in (False, True):
                out["pool"].append(args + [ad(adt), spirit, list(R.entrance_child_pool(args[0], args[1], args[2], args[3], adt, spirit))])
    for adt in ADULT_DOORS + [None]:
        out["pass"].append([ad(adt) if adt is not None else None, list(R.adult_pass(adt))])
    return out


def entrance_shuffles():
    out = []
    pools = [list(R.ENTRANCE_ADULT), list(R.ENTRANCE_CHILD), ["InsideTheDekuTree", "DodongoCavern", R.JABU, R.SPIRIT],
             ["DodongoCavern", "BottomOfTheWell"], ALL_DOORS[:], ["ShadowTemple", "ForestTemple", "FireTemple", "WaterTemple"]]
    for s in seeds()[:12]:
        for pool in pools:
            for noct in (True, False):
                for stream in ("", "-child"):
                    for fits_kind in ("none", "table"):
                        table = None
                        if fits_kind == "table":   # (a made-up rule: each pair fits with 85%, its own door always)
                            table = {(a, b): a == b or G.random() < 0.85 for a in pool for b in pool}
                        try:
                            got = list(R.entrance_shuffle(s, pool, noct, stream, (lambda a, b, t=table: t[(a, b)]) if table else None).items())
                        except ValueError as e:
                            got = "ValueError: %s" % e
                        out.append([enc(s), pool, noct, stream, "".join("1" if v else "0" for v in table.values()) if table else None, got])
    return out


def entrance_mixes():
    out = []
    door_sets = [list(R.ENTRANCE_ADULT) + ["InsideTheDekuTree", "DodongoCavern", "BottomOfTheWell"],
                 list(R.ENTRANCE_ADULT) + ["InsideTheDekuTree", "DodongoCavern", "BottomOfTheWell", R.JABU, R.SPIRIT],
                 list(R.ENTRANCE_ADULT) + ["DodongoCavern", R.JABU]]
    for s in seeds()[:4]:
        for doors in door_sets:
            for tun in (False, True):
                for noct in (True, False):
                    for free in (False, True):
                        for adt in (True, (), ("InsideTheDekuTree",)):
                            for f in (None, frozenset({"DodongoCavern", "ForestTemple", "WaterTemple"}), frozenset(ALL_DOORS)):
                                try:
                                    got = list(R.entrance_mixed(s, doors, tun, noct, free, adt, f).items())
                                except ValueError as e:
                                    got = "ValueError: %s" % e
                                out.append([enc(s), doors, tun, noct, free, ad(adt), fin(f), got])
    return out


def boss_shuffles():
    out = []
    behinds = [None, {"ShadowTemple": "ShadowTemple"}, {"ShadowTemple": "InsideTheDekuTree"}, {"ShadowTemple": "FireTemple"},
               {"ShadowTemple": "SpiritTemple", "ForestTemple": "ShadowTemple"}]
    rooms = [tuple(R.BOSS_CHILD), ("InsideTheDekuTree",), ()]
    for s in seeds()[:6]:
        for child in (True, False):
            for noct in (True, False):
                for behind in behinds:
                    for spirit in (False, True):
                        for mixed in (False, True):
                            for tunics in (False, True):
                                for cr in rooms if mixed else rooms[:1]:
                                    try:
                                        got = list(R.boss_shuffle(s, child, noct, behind, spirit, mixed, tunics, cr).items())
                                    except ValueError as e:
                                        got = "ValueError: %s" % e
                                    out.append([enc(s), child, noct, list(behind.items()) if behind is not None else None, spirit, mixed, tunics, list(cr), got])
    return out


def doors_code():
    """main()'s Dungeon entrances (from door_rules to who_does) and Boss shuffle, cut from the source"""
    return (cut("    door_rules = a.open_door or (a.door_song and _TIME in PROGRESSION)", "    def own_rule(h, area, otherwise):") + "\n" +
            cut("    try:\n        boss_mix = placement >= BOSS_MIX_FROM", "    boss_room = {boss: room"))


def doors():
    """main()'s own lines run on made-up settings (no rules: the doors' and bosses' part needs none), so the order
    of `behind` and `fights` as main builds them is in the committed fixture"""
    # Current Closed seeds must leave the cavern available before adulthood.
    code = doors_code().replace("child_pool(True)", "child_pool(True, not door_rules and not a.no_logic)")
    code = compile(code, "doors", "exec")
    out = []
    for case in range(400):
        a = A()
        a.entrances = G.choice([0, 1, 2, 3, 3])
        a.entrance_mix, a.no_logic, a.open_forest, a.open_door, a.door_song, a.deku_shut, a.well_shut, a.boss_shuffle = (
            G.random() < p for p in (0.5, 0.15, 0.7, 0.6, 0.2, 0.4, 0.4, 0.6))
        a.ageless = G.choice([None, 0, 1, 2, 3, 4, 6, 7])
        placement = CURRENT
        prog = set(R.THIRTEEN) | ({R.NOCTURNE} if G.random() < 0.7 else set()) | ({R._TIME} if G.random() < 0.6 else set())
        ct = frozenset(G.sample(list(R.ENTRANCE_ADULT), G.randrange(0, 7)))
        af = frozenset(G.sample(["DodongoCavern", "InsideTheDekuTree", "BottomOfTheWell"], G.randrange(0, 4)))
        draw = G.randrange(2 ** 31)
        ns = dict(vars(R))
        # The mixed pool cannot count an adult cavern clear if the stones
        # themselves are needed to open the Door of Time.
        shut = not (a.open_door or (a.door_song and R._TIME in prog) or a.no_logic)
        eligible = (ct | af) - ({"DodongoCavern"} if shut else set())
        ns.update({"a": a, "placement": placement, "draw": draw, "PROGRESSION": frozenset(prog), "print": lambda *x: None,
                   "child_temples": lambda: ct & eligible, "adult_finished": lambda: af & eligible})
        try:
            exec(code, ns)
            want = [list(ns["behind"].items()), list(ns["fights"].items())]
        except SystemExit:
            want = "error"
        out.append({"settings": {"draw": draw, "placement": placement, "entrances": a.entrances, "entranceMix": a.entrance_mix,
                                 "ageless": a.ageless or 0, "noLogic": a.no_logic, "openForest": a.open_forest, "dekuShut": a.deku_shut,
                                 "wellShut": a.well_shut, "bossShuffle": a.boss_shuffle,
                                 "doorRules": bool(a.open_door or (a.door_song and R._TIME in prog)),
                                 "nocturneFree": bool(R.NOCTURNE in prog or a.no_logic), "childTemples": sorted(ct), "adultFinished": sorted(af)},
                    "behind": want if want == "error" else want[0], "fights": want if want == "error" else want[1]})
    return out


AREAS = ["DodongoCavern", "ForestTemple", "InsideTheDekuTree", "WaterTemple", "ShadowTemple", "Zeta", "alpha", "Éclair"]


def made_hashes(n):
    out = set()
    while len(out) < n:
        kind = G.randrange(4)
        out.add(G.randrange(1, 100) if kind == 0 else G.randrange(2 ** 63, 2 ** 64) if kind == 1 else
                0xF1F7000000000000 | G.randrange(2 ** 32) if kind == 2 else G.randrange(2 ** 40, 2 ** 63))
    out = list(out)
    G.shuffle(out)
    return out


def owners():
    out = []
    for case in range(120):
        items = ["Item_Map", "Item_Compass", "Item_Junk", "Item_Key"][:G.randrange(2, 5)]
        hashes = made_hashes(G.randrange(0, 40))
        spots = {h: [G.choice(AREAS), G.choice(items), None, "x"] for h in hashes}
        olds = [spots[h][1] for h in hashes]
        G.shuffle(olds)
        gives = dict(zip(hashes, olds))   # (a permutation: the counts match)
        loose = set(G.sample(items, G.randrange(0, len(items) + 1)))
        if case % 15 == 14 and gives:   # (a count that does not match: ValueError)
            gives[hashes[0]] = "Item_Map" if spots[hashes[0]][1] != "Item_Map" else "Item_Compass"
            loose |= {"Item_Map", "Item_Compass"}
        draw = G.randrange(2 ** 31)
        try:
            got = [[H(h), d] for h, d in R.dungeon_owners(random.Random("dungeon items:%d" % draw), spots, gives, loose).items()]
        except ValueError as e:
            got = "ValueError: %s" % e
        out.append([draw, [[H(h), s[:2]] for h, s in spots.items()], [[H(h), i] for h, i in gives.items()], sorted(loose), got])
    return out


def mixes():
    out = []
    items = list(R.SKULLTULA_ITEMS) + ["Item_Other_A", "Item_Other_B", "TBox_Rupee_Green"]
    for case in range(120):
        hashes = made_hashes(G.randrange(0, 50))
        nchest = G.randrange(0, len(hashes) + 1)
        gives = {h: G.choice(items) for h in hashes[:nchest]}
        skulls = hashes[nchest:]
        seed = "skulltulas:%d:%d:%d" % (G.randrange(2 ** 31), G.randrange(1, 4), len(skulls))
        token = R.TOKEN if case % 3 else R.HEART
        new, drops = R.mix_skulltulas(random.Random(seed), gives, skulls, token)
        out.append([seed, [[H(h), i] for h, i in gives.items()], [H(h) for h in skulls], token,
                    [[H(h), i] for h, i in new.items()], [[H(h), i] for h, i in drops.items()]])
    return out


def gates():
    """gate_skulltulas on made-up chests, with the REAL collect (the logic) recorded: each placed() it is asked about and
    the spheres it gave, so check.ts can answer the same without the logic"""
    out = []
    prog = sorted(R.PROGRESSION)
    real_collect = R.collect
    for case in range(80):
        n_items = G.randrange(1, len(prog) + 1)
        gating = G.sample(prog, n_items)
        hashes = made_hashes(G.randrange(n_items, n_items + 40))
        chests = hashes[:G.randrange(n_items, len(hashes) + 1)]
        skulls = hashes[len(chests):]
        gives = {h: G.choice(["TBox_Rupee_Green", "Item_Junk"]) for h in chests}
        for i, h in zip(gating, G.sample(chests, n_items)):
            gives[h] = i
        if case % 4 == 0 and len(chests) > n_items:   # (an item in two chests: the last in gives' order is where's)
            dup = [h for h in chests if gives[h] not in prog]
            if dup:
                gives[dup[0]] = gating[0]
        made_needs = [frozenset(), frozenset(G.sample(prog, 1)), frozenset(G.sample(prog, 2)), R.Either([G.sample(prog, 1), G.sample(prog, 2)])]
        needs = {h: G.choice(made_needs) for h in chests}
        skull_needs = {h: G.choice(made_needs) for h in skulls}
        drops = {h: "Item_Junk" for h in skulls if G.random() < 0.2}
        fixed = [(G.choice(made_needs), i) for i in G.sample([p for p in prog if p not in gating], min(3, len(prog) - n_items))]
        never = tuple(G.sample(gating, G.randrange(0, min(3, len(gating)) + 1)))
        keep = frozenset(G.sample(chests, min(len(chests), G.randrange(0, 3))))
        share = G.choice([R.SKULLTULA_GATING_SHARE, 0.9, 0.0, 1.0])
        token = R.TOKEN if case % 2 else R.HEART
        ids = {}
        for nd in made_needs:
            ids.setdefault(nd, len(ids))
        calls = {}

        def recording(placed):
            spheres = real_collect(placed)
            calls[json.dumps([[ids[nd], i] for nd, i in placed], separators=(",", ":"))] = [list(s) for s in spheres]
            return spheres
        R.collect = recording
        try:
            seed = "skulltulas gated:%d:%d:%d" % (G.randrange(2 ** 31), 3, len(skulls))
            g2, d2, spheres, moved = R.gate_skulltulas(random.Random(seed), gives, drops, skulls, needs, skull_needs, fixed, share,
                                                       never, token, keep)
        finally:
            R.collect = real_collect
        out.append({"seed": seed, "gives": [[H(h), i] for h, i in gives.items()], "drops": [[H(h), i] for h, i in drops.items()],
                    "skulls": [H(h) for h in skulls], "needs": [[H(h), ids[n]] for h, n in needs.items()],
                    "skull_needs": [[H(h), ids[n]] for h, n in skull_needs.items()], "fixed": [[ids[n], i] for n, i in fixed],
                    "share": share, "never": list(never), "token": token, "keep": sorted(H(h) for h in keep), "progression": prog,
                    "collect": calls, "out": [[[H(h), i] for h, i in g2.items()], [[H(h), i] for h, i in d2.items()],
                                              [list(s) for s in spheres], moved]})
    return out


def more_code():
    """main()'s second-line words after the QOL ones (13946-13963), cut from the source"""
    text = open(os.path.join(SRC, "rando_seed.py"), encoding="utf-8").read()
    start = text.index("    if a.hints:   # (the hints move no item")
    end = text.index("    if read_pins():", start)
    return "\n".join(line[4:] for line in text[start:end].rstrip("\n").split("\n"))


def cut(start_text, end_text):
    """main()'s lines from the one starting start_text up to (not with) the one starting end_text, unindented"""
    text = open(os.path.join(SRC, "rando_seed.py"), encoding="utf-8").read()
    start = text.index(start_text)
    end = text.index(end_text, start)
    return "\n".join(line[4:] for line in text[start:end].rstrip("\n").split("\n"))


def rewrite_code():
    """main()'s rewrite of `rest` for a new seed at MAJOR_ALWAYS_FROM and FIXED_SETTINGS_FROM (13861-13870)"""
    return cut("    if placement >= MAJOR_ALWAYS_FROM and not a.event_chests:", "    # (the seed number's arrangement, seed_drawn")


def rest_code():
    """main()'s `rest = ...` statement, cut from the source as it is (so the real expression is what is run)"""
    text = open(os.path.join(SRC, "rando_seed.py"), encoding="utf-8").read()
    start = text.index('    rest = " seed %d chests %d keys %d major %d logic %d')
    end = text.index("\n", text.index('(" triforce %d of %d" % (a.triforce_need, a.triforce) if a.triforce else ""))', start))
    return "\n".join(line[4:] for line in text[start:end].split("\n"))


class A:
    pass


MORE_KEYS = ["hints", "chest_size", "epona_song", "castle_guards", "any_fish", "skull_kid_fast", "skip_tower", "archery_wins",
             "fast_push", "soil_bottle", "gerudo_guards", "house_hints", "low_health", "jabu_adult", "free_scarecrow"]


def stamps():
    # Ocarinas can now be shuffled with songs off.
    code = rest_code().replace('if a.songs else "") + (" rewards 1"', 'if a.songs else " ocarina 1" if a.ocarina else "") + (" rewards 1"')
    code = compile(code, "rest", "exec")
    more = compile(more_code(), "more", "exec")
    rewrite = compile(rewrite_code(), "rewrite", "exec")
    out = []
    keys = ["event_chests", "no_logic", "open_deku", "open_forest", "open_door", "door_song", "skip_intro", "skip_cutscenes",
            "start_rupees", "quests", "frogs", "light_arrows", "scrubs", "scrubs_cheap", "shop_shelves", "sword_shield", "progressive",
            "ocarina", "dungeon_rewards", "heart_pieces", "skulltulas_day", "letter", "gate_open", "master_sword", "dampe_hookshot",
            "magic", "boss_keys", "keyrings", "boss_shuffle", "entrance_mix", "pots", "gerudo_card", "deku_shut", "well_shut"]
    for case in range(150):
        a = A()
        for k in keys:
            setattr(a, k, G.choice([False, True, 0, 1]) if G.random() < 0.5 else False)
        a.skulltulas, a.shops, a.fairy_prices, a.songs = (G.randrange(4) for _ in range(4))
        a.maps, a.entrances = G.randrange(3), G.randrange(4)
        a.ageless = G.choice([None, 0, 1, 2, 3, 4, 6, 7])
        a.start = G.choice([[], [], ["KS"], ["KS", "SL", "BB"]])
        a.triforce, a.triforce_need = (0, 0) if G.random() < 0.6 else (G.randrange(20, 41), G.randrange(10, 21))
        seed = G.choice([G.randrange(2 ** 31), 0, 2 ** 40 + 3])
        which, keys_mode = G.choice([0, 1, 1, 2, 3]), G.randrange(3)
        logic_now = G.choice([False, True])
        flags = {}
        for name, opened in (("deku", a.open_deku), ("forest", a.open_forest)):
            if opened:
                flags.update(R.OPEN[name])
        ns = {"a": a, "seed": seed, "which": which, "keys_mode": keys_mode, "logic_now": logic_now, "flags": flags,
              "drops": {}, "pickups": [], "test_chests": {}, "test_gifts": [], "START_RUPEES": R.START_RUPEES, "zlib": None}
        exec(code, ns)
        rest = ns["rest"]
        qol = "".join(word for word in R.QOL_STAMP if word + " " in rest or word + "\n" in rest)
        placement = CURRENT
        given = {k: getattr(a, k) for k in keys}   # (the settings as given: main's rewrite changes a)
        ns3 = {"a": a, "placement": placement, "which": which, "logic_now": logic_now, "rest": R.stamp_settings(rest),
               "MAJOR_ALWAYS_FROM": R.MAJOR_ALWAYS_FROM, "FIXED_SETTINGS_FROM": R.FIXED_SETTINGS_FROM,
               "major_always_words": R.major_always_words, "fixed_settings_words": R.fixed_settings_words, "print": lambda *x: None}
        exec(rewrite, ns3)
        stamp = "placement %d%sfixes %d\n" % (placement, ns3["rest"], R.FIXES_VERSION)
        if qol:
            stamp = stamp[:-1] + qol + "\n"
        for k in MORE_KEYS:
            setattr(a, k, G.choice([False, True, 0, 1]) if G.random() < 0.4 else False)
        ns2 = {"a": a, "stamp": stamp, "HINTS_VERSION": R.HINTS_VERSION}
        exec(more, ns2)
        stamp = ns2["stamp"]
        out.append({"a": {**{k: getattr(a, k) for k in keys + ["skulltulas", "shops", "fairy_prices", "songs", "maps", "entrances",
                                                            "ageless", "start", "triforce", "triforce_need"] + MORE_KEYS}, **given},
                    "seed": enc(seed), "which": which, "keys_mode": keys_mode, "logic_now": logic_now, "placement": placement,
                    "rest": rest, "stamp": stamp, "shut": list(R.adult_shut_words(stamp.split("\n")[0] + "\n"))})
    return out


def main():
    fixture = {
        "python": sys.version.split()[0], "placement": R.PLACEMENT, "fixes": R.FIXES_VERSION,
        "seed_drawn": seed_drawn(), "crc32": crc(), "round": rounds(),
        "shop_price": shop_price(), "shop_stream": shop_stream(), "shops": shops_table(), "fairies": fairies(), "fairy_modes": fairy_modes(),
        "fits": fits_rules(), "entrance_shuffle": entrance_shuffles(), "entrance_mixed": entrance_mixes(), "boss_shuffle": boss_shuffles(),
        "owners": owners(), "mix": mixes(), "gate": gates(), "stamps": stamps(), "doors": doors(),
    }
    with open(os.path.join(HERE, "fixture.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(fixture, f, separators=(",", ":"), ensure_ascii=False)
    print("fixture.json:", {k: len(v) if isinstance(v, (list, dict)) else v for k, v in fixture.items()})


if __name__ == "__main__":
    main()
