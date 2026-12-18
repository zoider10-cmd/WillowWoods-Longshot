"""Real cases from the stage-dump harness's dumps (branch `harness`, harness/dump.py: %TEMP%/way2-harness/dumps): each
dump's final run gives its draw, the shop and fairy shop_price calls (in call order), and main's settings, `behind` and
`fights`. The dumps write a dict's keys sorted (an order only where `<name>@order` is given), so `behind` and `fights`
are compared here as sets of pairs (the case says "unordered"); real_capture.py's cases keep main's order.
The output is made from the game: KEEP IT UNDER %TEMP%, never commit it.
    py -I streams/test/from_harness.py <archived tools/rando> <dumps folder> <real.json of real_capture.py> <out.json>
(real.json gives child_temples() and adult_finished() for placement 63: the dumps do not record them.)"""
import glob
import json
import os
import sys

SRC, DUMPS, REAL, OUT = (os.path.abspath(x) for x in sys.argv[1:5])
if not OUT.lower().startswith(os.path.abspath(os.environ["TEMP"]).lower()):
    sys.exit("the output is made from the game: put it under %TEMP%")
sys.path.insert(0, SRC)
import rando_seed as R  # noqa: E402

real = json.load(open(REAL, encoding="utf-8"))
fin = {(d["settings"]["placement"]): (d["settings"]["childTemples"], d["settings"]["adultFinished"]) for d in real["doors"]}


def enc(n):
    return {"i": str(n)} if abs(n) > 2 ** 53 - 1 else n


fx = {"python": sys.version.split()[0], "seed_drawn": [], "shop_stream": [], "fairies": [], "doors": [], "from": []}
for path in sorted(glob.glob(os.path.join(DUMPS, "dump-*.json"))):
    d = json.load(open(path, encoding="utf-8"))
    run = d["runs"][d["final_run"]] if isinstance(d.get("final_run"), int) else d["runs"][-1]
    st = {s["stage"]: s for s in run["stages"]}
    if "settings" not in st or "draw" not in (st["settings"].get("values") or {}):
        continue
    v = st["settings"]["values"]
    a, draw, placement, seed = v["a"], v["draw"], v["placement"], v["seed"]
    fx["seed_drawn"].append([enc(seed), run.get("seed_try", 0) or 0, enc(draw)])
    gens = {g["id"]: g for g in run.get("generators", [])}
    calls = [c for s in run["stages"] for c in s.get("calls", []) if c["fn"] == "shop_price"]
    shop_id = next((i for i, g in gens.items() if g["seed"].startswith("shop prices:")), None)
    if shop_id is not None:
        prices = [c["result"] for c in calls if c["args"][0].get("$rng") == shop_id]
        count = lambda shield: sum(len(R.shop_slots(s, a["shop_shelves"], shield)) for s in R.shops(placement))
        shields = [sh for sh in (False, True) if count(sh) == len(prices)]
        if len(shields) == 1:
            fx["shop_stream"].append([enc(draw), a["shops"], placement, int(bool(a["shop_shelves"])), shields[0], prices])
    cv = st.get("checks", {}).get("values") or {}
    if cv.get("fairy_cost"):   # (fairy_prices' own shop_price calls are not recorded: its result, keys sorted)
        fx["fairies"].append([enc(draw), cv["fairy_mode"], sorted(cv["fairy_cost"].items()), True])
    ev, bv = st.get("entrances", {}).get("values"), st.get("bosses", {}).get("values")
    ev = ev if ev and "behind" in ev else None
    bv = bv if bv and "fights" in bv else None
    if ev is not None and bv is not None and placement in fin:
        fx["doors"].append({"unordered": True, "from": os.path.basename(path), "settings": {
            "draw": enc(draw), "placement": placement, "entrances": a.get("entrances") or 0, "entranceMix": bool(a.get("entrance_mix")),
            "ageless": a.get("ageless") or 0, "noLogic": bool(a.get("no_logic")), "openForest": bool(a.get("open_forest")),
            "dekuShut": bool(a.get("deku_shut")), "wellShut": bool(a.get("well_shut")), "bossShuffle": bool(a.get("boss_shuffle")),
            "doorRules": bool(ev["door_rules"]), "nocturneFree": bool(ev["nocturne_free"]),
            "childTemples": fin[placement][0], "adultFinished": fin[placement][1]},
            "behind": sorted(ev["behind"].items()), "fights": sorted(bv["fights"].items())})
    fx["from"].append(os.path.basename(path))
json.dump(fx, open(OUT, "w", encoding="utf-8"))
print("wrote", OUT, {k: len(v) for k, v in fx.items() if isinstance(v, list)})
