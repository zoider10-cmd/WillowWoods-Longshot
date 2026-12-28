// @way2-check suite=rules needs=data seconds=20 why="with the Master Sword shuffled a check whose table row names a sword for an adult asks a weapon the seed has, whatever the Door of Time"
// The overworld tables made for a shuffled Master Sword name it beside Biggoron's Sword where an adult has to fight or
// strike something. Biggoron's Sword is no item of the logic, and its word was left out of the way: such a way asked no
// weapon at all. And that table is there for the Open door alone; with the door Closed or by the Song of Time the rows
// come from the table where every adult has the Master Sword. So here, for every such row of the raw tables: each way of
// the finished rule has what some way of the row asks (the Master Sword, or what the row names in its place).
import assert from "node:assert/strict";
import { presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const ITEM: Record<string, string[]> = { "Master Sword": ["Weapon_Sword_Master"], "Progressive Hookshot": ["Item_Hookshot", "Item_Longshot"], "Megaton Hammer": ["Item_Hammer"], "Bomb Bag": ["Item_BombBag_Small"],
  "Bow": ["Item_Range_Bow"], "Dins Fire": ["Item_DinFire"], "Boomerang": ["Item_Boomerang"], "Kokiri Sword": ["Item_Sword_Kokiri"], "Minuet of Forest": ["Item_Melody_ForestMinuet"] };
// (Din's Fire not shuffled stands at its fountain: the bombs and the Lullaby in its place)
const has = (w: any, word: string) => ITEM[word].some((i) => w.has(i)) || (word === "Dins Fire" && w.has("Item_BombBag_Small") && w.has("Item_Melody_ZeldaLullaby"));
const hex = (h: string) => BigInt(h).toString(16).padStart(16, "0");
const problems: string[] = [], seen: Record<string, number> = {};
for (const door of [0, 1, 2]) for (const [forest, deku] of [[1, 1], [0, 0]]) {
  // (the weapon is the same whatever the forest: the row of the open one has nothing else in it)
  const V = raw.variant("open,open,1,ms"), rows = new Map<string, any[]>();
  for (const [h, e] of Object.entries(V.by_actor) as [string, any][]) if (e.kind !== "key") rows.set(hex(h), e.ways);
  for (const [h, w] of [...Object.entries(V.own ?? {}), ...Object.values(V.own_from ?? {}).flatMap((x: any) => Object.entries(x))] as [string, any[]][]) rows.set(hex(h), w);
  const ini = { ...presetSettings(2, false), rando_open_door: door, rando_open_forest: forest, rando_open_deku: deku, rando_entrances: 0, rando_boss_shuffle: 0 } as any;
  const run = observe69(1, ini) as any;
  for (const [h, all] of rows) {
    if (!all.some((w) => "Biggoron Sword" in w)) continue;
    // (what the row asks beside the weapons is the other checks' matter; a way with none of ITEM's words asks no weapon)
    const asks = all.filter((w) => !("Biggoron Sword" in w)).map((w) => Object.keys(w).filter((x) => x in ITEM));
    const rule = run.made.needs.get(h);
    assert.ok(rule != null, `door ${door}: ${h} has a rule`);
    seen[h] = (seen[h] ?? 0) + 1;
    for (const w of waysOf(rule) as any[]) if (!asks.some((a) => a.every((word) => has(w, word)))) problems.push(`door ${door}, forest ${forest}: ${h}: ${w.a.join(" + ") || "nothing at all"}`);
  }
}
assert.deepEqual(problems.slice(0, 20), [], problems.length + " problems");
assert.ok(Object.keys(seen).length >= 9 && Object.values(seen).every((n) => n === 6), JSON.stringify(seen));
console.log("adult_weapon: ok", JSON.stringify(seen));
