"""Writes fixture.json: what CPython's random gives for many seeds and every method rng/random.ts ports, for the
differential tests (check.ts). Pure random outputs, nothing from the game. Run with the Python the seed maker runs on:
    py -I rng/test/make_fixture.py
The file records the Python version it was made with; check.ts compares every output."""
import hashlib
import json
import math
import os
import random
import sys

SAFE = 2 ** 53 - 1


def enc(v):
    """a value as JSON: an int beyond a double's safe range as {"i": text}, bytes as {"b": hex}, lists inside"""
    if isinstance(v, bool):
        raise TypeError(v)
    if isinstance(v, int):
        return v if -SAFE <= v <= SAFE else {"i": str(v)}
    if isinstance(v, float):
        if not math.isfinite(v):
            raise ValueError(v)
        return v
    if isinstance(v, (bytes, bytearray)):
        return {"b": v.hex()}
    if isinstance(v, (list, tuple)):
        return [enc(x) for x in v]
    if v is None or isinstance(v, str):
        return v
    raise TypeError(type(v))


def dec(v):
    return int(v["i"]) if isinstance(v, dict) and "i" in v else v


def run(r, op):
    """one op of a script on generator r: its result, as Python gives it"""
    name, args = op[0], [dec(a) for a in op[1:]]
    if name == "random":
        return r.random()
    if name == "getrandbits":
        return r.getrandbits(*args)
    if name == "randrange":
        return r.randrange(*args)
    if name == "randint":
        return r.randint(*args)
    if name == "choice":
        return r.choice(list(range(args[0])))
    if name == "choice_str":
        return r.choice(args[0])
    if name == "shuffle":
        x = list(range(args[0]))
        r.shuffle(x)
        return x
    if name == "shuffle_str":
        x = list(args[0])
        r.shuffle(x)
        return x
    if name == "sample":
        return r.sample(list(range(args[0])), args[1])
    if name == "sample_str":
        return r.sample(args[0], args[1])
    if name == "sample_counts":
        return r.sample(args[0], counts=args[1], k=args[2])
    if name == "choices":
        return r.choices(list(range(args[0])), k=args[1])
    if name == "choices_w":
        return r.choices(list(range(len(args[0]))), weights=args[0], k=args[1])
    if name == "choices_cw":
        return r.choices(list(range(len(args[0]))), cum_weights=args[0], k=args[1])
    if name == "uniform":
        return r.uniform(*args)
    if name == "randbytes":
        return r.randbytes(*args)
    if name == "getstate":
        v, internal, g = r.getstate()
        return [v, list(internal), g]
    if name == "seed":
        r.seed(args[0])
        return None
    raise ValueError(name)


def script_full():
    ops = [["random"]] * 20
    ops += [["getrandbits", k] for k in (0, 1, 2, 7, 8, 31, 32, 33, 52, 53, 54, 63, 64, 65, 96, 127, 128, 129, 1000)]
    for n in (1, 2, 3, 5, 7, 10, 100, 1000, 2**31 - 1, 2**31, 2**31 + 1, 2**32 - 1, 2**32, 2**32 + 1, 2**52, SAFE,
              2**53, 2**64, 10**30, 3**100):
        ops.append(["randrange", enc(n)])
    for a, b in ((-10, 10), (0, 1), (5, 6), (-2**40, 2**40), (-SAFE, SAFE), (2**60, 2**61)):
        ops.append(["randrange", enc(a), enc(b)])
    for a, b, s in ((0, 100, 7), (100, 0, -7), (-5, 50, 3), (10, -10, -1), (0, 10**20, 3), (7, 8, 5), (0, 2**33, 2**31)):
        ops.append(["randrange", enc(a), enc(b), enc(s)])
    for a, b in ((1, 6), (0, 0), (-100, 100), (1, 2**32), (0, SAFE), (-2**62, 2**62), (-SAFE, 0)):
        ops.append(["randint", enc(a), enc(b)])
    ops += [["choice", n] for n in (1, 2, 3, 10, 255, 256, 257, 1000)]
    ops.append(["choice_str", ["Item_Hookshot", "Item_Bow", "Item_Bomb", "Rupee_Red"]])
    ops += [["shuffle", n] for n in (0, 1, 2, 3, 10, 52, 100, 1000)]
    ops.append(["shuffle_str", ["ForestTemple", "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "GerudoTrainingGround"]])
    for n, k in ((0, 0), (1, 1), (5, 5), (10, 0), (21, 5), (22, 5), (21, 6), (84, 6), (85, 6), (86, 6), (85, 21), (86, 21),
                 (276, 22), (277, 22), (278, 22), (1000, 10), (1000, 500), (1000, 1000), (5000, 3)):
        ops.append(["sample", n, k])
    ops.append(["sample_str", ["a", "b", "c", "d", "e", "f", "g"], 4])
    ops.append(["sample_counts", ["a", "b", "c"], [4, 2, 0], 5])
    ops.append(["sample_counts", list("abcdefghij"), list(range(1, 11)), 20])
    ops.append(["choices", 10, 20])
    ops.append(["choices", 1, 3])
    ops.append(["choices_w", [1, 2, 3, 4], 20])
    ops.append(["choices_w", [0.1, 0.2, 0.7], 20])
    ops.append(["choices_cw", [1, 1, 5, 10], 20])
    ops += [["uniform", a, b] for a, b in ((0, 1), (-5, 5), (10, 2.5))]
    ops += [["randbytes", n] for n in (0, 1, 3, 4, 5, 8, 33)]
    ops.append(["getstate"])
    ops.append(["seed", "reseeded in place"])
    ops += [["random"]] * 3
    ops.append(["seed", enc(-12345678901234567890)])
    ops += [["random"]] * 3
    return ops


def script_short():
    return ([["random"]] * 5 + [["randrange", 1000]] * 5 + [["shuffle", 20], ["sample", 100, 10], ["choice", 50],
            ["randint", 1, 6], ["getrandbits", 70]])


def seeds_full():
    ints = [0, 1, 2, 42, 2**31 - 1, 2**31, 2**32 - 1, 2**32, 2**32 + 1, SAFE, 2**53 + 1, 2**64 - 1, 2**64, 10**40, -1,
            -42, -2**32, -(10**30), 123456789, 2147483647]
    texts = ["", "a", "\x00abc", "\x00\x00", "é", "日本語", "\U0001F600 seed", "x" * 1000,
             "stage2:123456789:3:1:events:logic:songs", "stage2:5:3:1", "entrances:123456789", "entrances-child:123456789",
             "entrances-mixed:123456789", "bosses:123456789", "shop prices:123456789:1", "fairy price:123456789:Dm_FairyFountain_Din",
             "dungeon items:123456789", "skulltulas:123456789:3:100", "skulltulas gated:123456789:3:100",
             "hearts gated:123456789:36", "hints:123456789"]
    return [{"int": enc(n)} for n in ints] + [{"str": t} for t in texts] + [{"bytes": b.hex()} for b in (b"", b"\x00\xff", b"seed")]


def seeds_short():
    pick = random.Random("fixture seeds")
    out = []
    for _ in range(120):
        out.append({"int": enc(pick.randrange(-2**80, 2**80))})
    for _ in range(80):
        out.append({"int": pick.randrange(0, 2**31)})
    # the real streams' texts for random seed numbers (the seed maker's 11 kinds)
    kinds = ["stage2:%d:3:1:events:logic:songs", "stage2:%d:1:0", "entrances:%d", "entrances-child:%d", "entrances-mixed:%d",
             "bosses:%d", "shop prices:%d:2", "fairy price:%d:Dm_FairyFountain_Nayru", "dungeon items:%d",
             "skulltulas:%d:3:100", "skulltulas gated:%d:3:100", "hearts gated:%d:36", "hints:%d"]
    for _ in range(150):
        out.append({"str": pick.choice(kinds) % pick.randrange(0, 2**31)})
    alphabet = "abcXYZ019:_-é日\U0001F600"
    for _ in range(50):
        out.append({"str": "".join(pick.choice(alphabet) for _ in range(pick.randrange(0, 40)))})
    return out


def make(seed):
    if "int" in seed:
        return random.Random(dec(seed["int"]))
    if "str" in seed:
        return random.Random(seed["str"])
    return random.Random(bytes.fromhex(seed["bytes"]))


def main():
    # sample()'s small-set size, by Python's own float formula, against the integer one check.ts uses
    for k in range(0, 200000):
        size = 21 + (4 ** math.ceil(math.log(k * 3, 4)) if k > 5 else 0)
        p = 1
        while p < k * 3:
            p *= 4
        assert size == 21 + (p if k > 5 else 0), k
    full, short = script_full(), script_short()
    cases = []
    for s in seeds_full():
        r = make(s)
        cases.append({"seed": s, "script": "full", "out": [enc(run(r, op)) for op in full]})
    for s in seeds_short():
        r = make(s)
        cases.append({"seed": s, "script": "short", "out": [enc(run(r, op)) for op in short]})
    # setstate: a state from Python, then what follows it (version 3, and version 2's signed words)
    r = random.Random("setstate test")
    for _ in range(700):
        r.random()
    v, internal, g = r.getstate()
    after = [r.random() for _ in range(10)]
    x = list(range(30))
    r.shuffle(x)
    signed = [w - 2**32 if w >= 2**31 else w for w in internal]
    r2 = random.Random(0)
    r2.setstate((2, tuple(signed), None))
    assert [r2.random() for _ in range(10)] == after
    states = {"state": [v, list(internal), g], "signed": [2, signed, None], "random": after, "shuffle": x}
    texts = ["", "abc", "a" * 111, "a" * 112, "a" * 127, "a" * 128, "a" * 129, "b" * 239, "b" * 240, "é日本\U0001F600",
             "stage2:123456789:3:1:events:logic:songs", "x" * 5000]
    sha = [{"text": t, "utf8": t.encode().hex(), "sha512": hashlib.sha512(t.encode()).hexdigest()} for t in texts]
    out = {"python": sys.version.split()[0], "scripts": {"full": full, "short": short}, "cases": cases,
           "setstate": states, "sha512": sha}
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixture.json")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=True, separators=(",", ":"))
    n = sum(len(c["out"]) for c in cases)
    print("wrote %s: %d seeds, %d op results, Python %s, %d bytes" % (path, len(cases), n, out["python"], os.path.getsize(path)))


if __name__ == "__main__":
    main()
