// @way2-check suite=rules needs=data seconds=10 why="bug 759: the Well's chest and seven pots under the water that Zelda's Lullaby takes away ask the song and an ocarina, as the other chest in that water does"
// Seen in the game (Pit682, 2026-12-24): with the water standing Link only swims, and neither the chest nor pots #10 and
// #19 can be used; after the song at the crest the chest opens and bombs break the pots. The rest lie in the same water by
// the map (2 to 3.4 m deep). Pots #21, #25 and #37 lie there too and ask the song by the rows they borrow already.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const LULLABY = "Item_Melody_ZeldaLullaby", OCARINA = "Item_Ocarina_Fairy", OTHER = "b441c38683852b40";
const UNDER = ["4b5a948bcf608499", "bb00355c0126b582", "a590733aaf4382b1", "f78df7441c185bf1", "2b9893d43a08c2cd", "de99fdd53142d1e0", "7e46187ddcef892d", "7768e05583b7e6c3",
  "614fc1bfc8f33d1c", "9e83a0ee6f0ea619", "5221796cd9e5c479"];
const floor = new Map<string, number>();
for (const f of raw.world as any[]) if (/BottomOfTheWell/.test(f.rel)) for (const x of f.actors) floor.set(x.h, x.t[1]);
for (const h of [...UNDER, OTHER]) assert.ok(floor.get(h)! < 99.6, h + " lies below the water's face (99.6): " + floor.get(h));
const problems: string[] = [], seen = { chest: 0, pots: 0, song: 0, ocarina: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_pots: 1 }, { rando_pots: 1, rando_entrances: 4, rando_adult_doors: 3 }, { rando_pots: 1, rando_songs: 0 }, { rando_pots: 1, rando_ocarinas: 0 }, { rando_pots: 1, rando_start_items: "ZL" },
  // (all six of the review's menu together: what the first ocarina takes is asked too, ocarina_first.ts)
  { rando_pots: 1, rando_ocarinas: 0, rando_songs: 3, rando_open_forest: 0, rando_open_door: 1, rando_entrances: 4, rando_adult_doors: 3 },
  // (bug 812: songs and ocarinas both in their usual places; nothing is left on a way to say that Saria's comes first, as
  //  the rules hold it: stricter than the game, ocarina_first.ts)
  { rando_pots: 1, rando_ocarinas: 0, rando_songs: 0, rando_open_forest: 0, rando_open_door: 1, rando_entrances: 3, rando_adult_doors: 3, rando_sword_shield: 1 },
  { rando_pots: 1, rando_ocarinas: 0, rando_songs: 0, rando_open_forest: 0, rando_open_door: 1, rando_entrances: 4, rando_adult_doors: 3, rando_sword_shield: 1 }]) {
  const run = observe69((more as any).rando_open_forest === 0 ? 3 : 1, { ...presetSettings(g, false), ...more } as any) as any, who = `preset ${g} ${JSON.stringify(more)}`;
  // (what the seed shuffles and Link does not start with: the other chest in that water, asked by its table row, is the measure)
  const first = (more as any).rando_open_forest === 0 ? ["Item_Range_SlingShot", "Item_Sword_Kokiri"] : [];   // (what the Deku Tree takes, for Saria's ocarina)
  const wants = [LULLABY, OCARINA, ...first].filter((i) => (waysOf(run.made.needs.get(OTHER)) as any[]).every((w) => w.has(i)));
  if (first.length) assert.ok(wants.length > 1, who + ": the other chest asks what the first ocarina takes");
  if (wants.includes(LULLABY)) seen.song++;
  if (wants.includes(OCARINA)) seen.ocarina++;
  for (const h of UNDER) {
    const need = run.made.needs.get(h);
    if (need == null) continue;
    for (const w of waysOf(need) as any[]) {
      seen[h === UNDER[0] ? "chest" : "pots"]++;
      const lacks = wants.filter((i) => !w.has(i));
      if (lacks.length) problems.push(`${who}: ${h} without ${lacks.join(", ")}: ${w.a.join(" + ")}`);
    }
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(seen.chest >= 24 && seen.pots > 200 && seen.song >= 12 && seen.ocarina >= 12, JSON.stringify(seen));
// the second judge's own ways
{
  const places = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_pots: 1 }).seedInput).places;
  for (const h of UNDER) for (const w of places.get(h).ways) assert.ok(["Zeldas Lullaby", "Ocarina"].every((x) => w.some((y: any) => y.w === x)), "the second judge: under water without the song: " + h);
}
console.log("well_water: ok", JSON.stringify(seen));
