"""Python's side of probe.ts: place() of the frozen source on a dump's recorded arguments, with random.Random("probe:<n>")
for each n given; prints n and the same digest of gives and the generator's state after (or of the error).

    python -I place/test/probe.py <frozen tools/rando with PLACEMENT 64> <dump.json> n...
"""
import collections
import json
import random
import sys


def main():
    rando, dump, ns = sys.argv[1], sys.argv[2], [int(x) for x in sys.argv[3:]]
    sys.path.insert(0, rando)
    import rando_seed as R
    if R.PLACEMENT != 64:
        raise SystemExit("probe: the source's PLACEMENT is %d, not 64" % R.PLACEMENT)

    def dec(v):
        if v is None or isinstance(v, (bool, str, int, float)):
            return v
        if isinstance(v, list):
            return tuple(dec(x) for x in v)
        if "h" in v:
            return int(v["h"], 16)
        if "s" in v:
            return frozenset(dec(x) for x in v["s"])
        if "e" in v:
            return R.Either(dec(x) for x in v["e"])
        if "m" in v:
            return collections.OrderedDict((dec(k), dec(x)) for k, x in v["m"])
        raise ValueError(v)
    with open(dump, encoding="utf-8") as f:
        d = json.load(f)
    p = d["placeIn"]
    R.PROGRESSION = dec(p["progression"])
    R.MASTER_SHUFFLED = p["masterShuffled"]
    R.KING_ZORA[0] = dec(d["final"]["kingZora"])
    needs = dict(dec(d["final"]["needs"])) if p["logic"] else None
    bound = [tuple(g) for g in dec(p["bound"])] if p["bound"] is not None else None
    only = dict(dec(p["only"])) if p["only"] is not None else None
    holds = dict(dec(p["holds"])) if p["holds"] is not None else None
    fixed_more = [tuple(x) for x in dec(p["fixedMore"])]
    apart = dec(p["apart"])
    apart = frozenset(apart) if isinstance(apart, tuple) else apart
    for n in ns:
        rng = random.Random("probe:%d" % n)
        try:
            gives, _, _ = R.place(rng, dec(p["spots"]), p["which"], p["keysMode"], needs, bound, only, apart, holds,
                                  p["counted"], fixed_more, dec(p["loose"]), dec(p["even"]), p["onlyMisses"])
            body = "\n".join("%016x=%s" % (h, i) for h, i in gives.items())
        except ValueError as e:
            body = "error: %s" % e
        text = body + "\n" + ",".join(str(x) for x in rng.getstate()[1])
        h = 0x811c9dc5
        for ch in text:
            h = ((h ^ ord(ch)) * 0x01000193) & 0xFFFFFFFF
        print("%d %08x" % (n, h), flush=True)


main()
