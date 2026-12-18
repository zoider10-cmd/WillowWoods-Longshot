"""Python values as JSON the TypeScript side reads back (logic/src/pyvalue.ts), kinds kept:

  None, bool, str, float, small int   as themselves
  int of 32 bits or more              {"h": "%016x"}     (the game's 64-bit hashes: text in TS, never a JS number)
  set, frozenset                      {"s": [...]}       (sorted by the items' JSON)
  rando_seed.Either                   {"e": [...]}       (its ways, in order)
  namedtuple                          {"t": name, "f": {field: value}}
  tuple, list                         [...]
  dict (any kind)                     {"m": [[key, value], ...]}   (in order)
"""
import json


def enc(v, either=None):
    if v is None or isinstance(v, (bool, str, float)):
        return v
    if isinstance(v, int):
        return v if -(1 << 31) < v < (1 << 31) else {"h": "%016x" % (v & 0xFFFFFFFFFFFFFFFF)}
    if either is not None and isinstance(v, either):
        return {"e": [enc(w, either) for w in v]}
    if isinstance(v, (set, frozenset)):
        items = [enc(x, either) for x in v]
        return {"s": sorted(items, key=lambda x: json.dumps(x, sort_keys=True))}
    if isinstance(v, tuple) and hasattr(v, "_fields"):
        return {"t": type(v).__name__, "f": {k: enc(getattr(v, k), either) for k in v._fields}}
    if isinstance(v, (list, tuple)):
        return [enc(x, either) for x in v]
    if isinstance(v, dict) or hasattr(v, "items") and hasattr(v, "keys"):
        return {"m": [[enc(k, either), enc(x, either)] for k, x in v.items()]}
    raise TypeError("pyjson: a value of a kind it does not write: %s" % type(v).__name__)


def try_enc(v, either=None):
    try:
        return True, enc(v, either)
    except (TypeError, RecursionError):
        return False, None
