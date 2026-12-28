// @way2-check suite=rules needs=data seconds=6 why="bug 747: with the dungeon keys anywhere the Water Temple's dragon chest asks the temple's keys of who comes by the river, past three locks, and since bug 913 of who pushes the block too, as every check of that temple does, its Skulltulas with their own tokens among them"
// The chest is on the list of checks that ask no key, for the block (the Bracelet) leads straight to it. Its other way is
// the river, whose locks (the third floor's west one always) that list let off too.
// The block itself is moved at low water alone, and two keys spent the unlucky way leave the water at the middle for good (bug 913,
// 2026-12-25): so the chest is off the list, and both its ways ask the keys. Until then this check said the block asks none.
// The block itself asks an adult no Bracelet (free_blocks.ts, 2026-12-26): he goes straight, and needs neither the river nor its Bow.
// The river is a way of its own only where the Bracelet still counts: a child's.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw, seedFor } from "../../tools/second_solver_hunt.mjs";

// (bug 913, seen in the game 2026-12-25, YD93: one key spent, the water at the middle, neither tablet is reached, and the level stays after
// Return home and after leaving. The list of the keyless still names four chests of this temple; needs.ts takes all four off it)
const WATER = new Set<string>((raw.world as any[]).filter((f) => f.rel.split("/")[1] === "WaterTemple").flatMap((f) => f.actors.filter((x: any) => x.h).map((x: any) => x.h)));
const all = { checks: 0, lines: 0, kept: 0, judged: 0 };
for (const g of [1, 2, 3]) for (const more of [{}, { rando_pots: 1, rando_keyrings: 0 }, { rando_skulltulas: 0 }, { rando_skulltulas: 2, rando_pots: 1 }, { rando_heart_pieces: 0, rando_maps: 0 }]) {
  const ini = { ...presetSettings(g, false), rando_keys: 2, ...more } as any, run = observe69(4, ini) as any, keys = run.made.progression.a.filter((i: string) => i.startsWith("Item_Dungeon_SmallKey@WaterTemple"));
  assert.ok(keys.length, "the temple's keys are shuffled");
  const locked = (n: any): boolean => (waysOf(n) as any[]).every((w) => keys.every((k: string) => w.has(k))), who = `preset ${g} ${JSON.stringify(more)}`;
  for (const [h, n] of run.made.needs) if (n != null && WATER.has(h)) { all.checks++; assert.ok(locked(n), `${who}: ${h} asks no key`); }
  for (const [h, n] of Object.values(run.tr.rows).flat() as any[]) if (n != null && WATER.has(h)) { all.lines++; assert.ok(locked(n), `${who}: ${h}, its Tracker line, asks no key`); }
  if (ini.rando_skulltulas % 2 === 0) { const kept = run.made.keptTokens.filter(([n]: any[]) => locked(n)).length; all.kept += kept; assert.equal(kept, 5, who + ": the temple's five Skulltulas with their own tokens"); }
  for (const p of judge(raw, seedFor(run, ini)).places.values() as any) if (WATER.has(p.id)) { all.judged++; for (const w of p.ways) assert.ok(w.some((x: any) => x.e === "@keys:WaterTemple" || x.e?.startsWith("@room:WaterTemple:")), `${who}: the second judge has ${p.name} without the keys`); }
}
assert.ok(all.checks > 250 && all.lines > 200 && all.kept === 30 && all.judged > 250, JSON.stringify(all));
const DRAGON = "22bf8064463f9175", BOW = "Item_Range_Bow", KEY = "Item_Dungeon_SmallKey@WaterTemple#";
const problems: string[] = [], seen = { river: 0, block: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_keyrings: 0 }, { rando_keyrings: 1 }, { rando_entrances: 4 }, { rando_magic: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), ...more, rando_keys: 2 } as any) as any, keys = run.made.progression.a.filter((i: string) => i.startsWith(KEY));
  assert.ok(keys.length > 0, "the temple's keys are shuffled");
  for (const w of waysOf(run.made.needs.get(DRAGON)) as any[]) {
    const block = !w.has(BOW); seen[block ? "block" : "river"]++;
    if (!keys.every((k: string) => w.has(k))) problems.push(`preset ${g} ${JSON.stringify(more)}: by the ${block ? "block" : "river"} without the keys: ${w.a.join(" + ")}`);
  }
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(seen.block >= 20, JSON.stringify(seen));   // (one way a seed: the river's asks all of the block's and more)
{
  const ways = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_keys: 2 }).seedInput).places.get(DRAGON).ways, has = (w: any[], word: string) => w.some((x) => x.w === word || x.e === word);
  const child = (w: any[]) => w.some((x) => /^@door:.*:child$/.test(x.e ?? "")), strong = (w: any[]) => has(w, "Progressive Strength Upgrade");
  assert.ok(ways.some((w: any[]) => child(w) && !strong(w) && has(w, "Bow")) && ways.some((w: any[]) => child(w) && strong(w)), "the second judge: a child comes by the river, or by the block with the Bracelet");
  assert.ok(ways.some((w: any[]) => !child(w) && !strong(w) && !has(w, "Bow")), "the second judge: the block is an adult's way without the Bracelet");
  assert.ok(ways.every((w: any[]) => has(w, "@keys:WaterTemple")), "the second judge: by the block without the keys");
}
console.log("dragon_river_keys: ok", JSON.stringify({ ...seen, ...all }));
