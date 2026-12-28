// @way2-check suite=rules needs=data seconds=6 why="the two spots deep under water outside the Water Temple ask the Zora Tunic, as every place in the temple does: a walk down there in Iron Boots outlasts Link's breath; a shallow pool does not"
// Depths measured from the map files on 2026-12-24 (water planes and the ground below them): the heart on the floor of
// Zora's Fountain 31 m, the laboratory's pool at Lake Hylia 9 m (bug 761; in the
// game the same day three hearts drowned there without the tunic, in one try with a mistimed roll at the crate: that the tunic
// is needed is not proven, it is asked to the strict side). The chest in the pool of Gerudo Valley's hole lies 2.8 m
// down, 6 m from where a walker's head goes under, on a floor that slopes from dry ground: Link loses a quarter heart in
// each 2 s there, and only after the first 7, so three hearts (24 s more) outlast it. It asks the boots and no tunic.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const DEEP = new Map([["6f736fc80f7b0aca", "the heart on the floor of Zora's Fountain"], ["6689bdebc95368eb", "the Gold Skulltula on the floor of the laboratory's pool"]]), TUNIC = "Obj_Armor_Zora", POOL = "59b30a4094780bae", BOOTS = "Item_HeavyBoot";
const problems: string[] = [], seen = { ways: 0, pool: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_forest: 0 }, { rando_open_door: 1 }, { rando_open_door: 0 }, { rando_songs: 0 }, { rando_quests: 0, rando_entrances: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more } as any) as any;
  for (const w of waysOf(run.made.needs.get(POOL)) as any[]) { seen.pool++; if (w.has(TUNIC) || !w.has(BOOTS)) problems.push(`preset ${g} ${JSON.stringify(more)}: the pool of Gerudo Valley's hole: ${w.a.join(" + ")}`); }
  for (const [h, name] of DEEP) {
    const need = run.made.needs.get(h);
    if (need == null) continue;   // (hearts not shuffled: no check)
    for (const w of waysOf(need) as any[]) { seen.ways++; if (!w.has(TUNIC)) problems.push(`preset ${g} ${JSON.stringify(more)}: ${name}: ${w.a.join(" + ")}`); }
  }
}
assert.ok(seen.pool >= 20, JSON.stringify(seen));
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(seen.ways > 50, JSON.stringify(seen));
{
  // (every other place opened by hand: what is left shut is shut for the one item taken away)
  const without = (item: string, h: string) => {
    const seed = JSON.parse(JSON.stringify(huntOne(1, presetSettings(3, false)).seedInput)), clean = judge(raw, seed);
    assert.ok(clean.places.has(h) && !clean.neverOpen.some((p: any) => p.id === h), "it opens in the seed as made: " + h);
    for (const list of [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops]) for (const row of list ?? []) if (row[1] === item) row[1] = "TBox_Rupee_Blue";
    return !judge(raw, seed, { free: [...clean.places.values()].filter((p: any) => p.id !== h && p.item !== item).map((p: any) => p.id) }).neverOpen.some((p: any) => p.id === h);
  };
  for (const [h, name] of DEEP) assert.ok(!without(TUNIC, h), "the second judge opens without the tunic: " + name);
  assert.ok(without(TUNIC, POOL) && !without(BOOTS, POOL), "the second judge: the pool of Gerudo Valley's hole asks the boots and no tunic");
  assert.ok([...DEEP.keys()].every((h) => without("Item_Hammer", h)), "and what they do not ask they are had without");
  // (the laboratory's crate falls to a roll in the boots, seen in the game (run Pool682, 2026-12-24): no item breaks it, and
  //  under water no sword, bomb, Hammer or arrow can be used at all. The Hookshot can: it kills the Skulltula and brings the token)
  const LAB = "6689bdebc95368eb", OTHER = ["Item_Hammer", "Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large", "Item_Range_Bow", "Item_Quiver_Medium", "Item_Quiver_Large"];
  for (const item of OTHER) assert.ok(without(item, LAB), "the second judge asks nothing for the crate: " + item);
  for (const w of waysOf((observe69(1, presetSettings(3, false)) as any).made.needs.get(LAB)) as any[])
    assert.ok([BOOTS, "Item_Hookshot", TUNIC].every((i) => w.has(i)) && !OTHER.some((i) => w.has(i)), "the laboratory asks boots, Hookshot and tunic, and nothing for the crate: " + w.a.join(" + "));
}
console.log("deep_tunic: ok", JSON.stringify(seen));
