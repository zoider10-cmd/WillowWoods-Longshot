// @way2-check suite=rules needs=data seconds=8 why="bug 735: the two pots of the child's map in the cow's hole by Gerudo Valley are not reached with Fire Arrows, which only an adult shoots, nor with a hole his Hammer alone opens"
// The hole in Hyrule Field with the cow: a web shuts it off, and Din's Fire burns it for either age. Fire Arrows are an adult's,
// and two of its four pots stand in the child's map file alone. The cover over the hole breaks by a bomb or the Hammer,
// and no file says that one the adult broke is gone for the child too: his two ask the Bomb Bag on every way.
// Seen in the game (Web682, 2026-12-24): the web an adult burnt stands again for the child; sticks do nothing, his bomb opens it. (Din's Fire is always the
// Great Fairy's gift at the castle: the finished rules name the way to it.)
// The same (bug 795) in five more pots of the child's map alone: three at Lake Hylia have the cow's hole's row, arrows and all,
// and with the Door of Time open the two by the upper door of the Crater let the Hammer do for the bombs a child has.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const UPPER = ["321318b868504737", "46b493c7983360a6"];
const CHILDS = ["13f954c9aa419f2a", "70dc60229f60e970", "134445827e817204", "e39960251dae1d1d", "7c979577fb0858e9", ...UPPER], ADULTS = ["ac8c1ec52e04d53c", "f78e9b131b64bef2"]; const FIRE = "Item_Arrow_Fire";
const files = new Map<string, Set<string>>();
for (const f of raw.world as any[]) for (const x of f.actors) if ([...CHILDS, ...ADULTS].includes(x.h)) files.set(x.h, (files.get(x.h) ?? new Set()).add(f.rel));
for (const h of CHILDS) assert.ok([...files.get(h)!].every((r) => /_Child_/.test(r)), h + " is in the child's map alone: " + [...files.get(h)!]);
for (const h of ADULTS) assert.ok([...files.get(h)!].every((r) => /_Adult_/.test(r)), h + " is in the adult's map alone: " + [...files.get(h)!]);
const problems: string[] = [], seen = { child: 0, adult: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_forest: 0 }, { rando_open_door: 1 }, { rando_open_door: 0 }, { rando_songs: 0 }, { rando_magic: 1 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_pots: 1, ...more }) as any, who = `preset ${g} ${JSON.stringify(more)}`;
  for (const h of CHILDS) for (const w of waysOf(run.made.needs.get(h)) as any[]) { seen.child++; if (w.has(FIRE) || !w.has("Item_BombBag_Small")) problems.push(`${who}: ${h}: ${w.a.join(" + ")}`); }
  // (the adult's own two keep their arrows)
  for (const h of ADULTS) if ((waysOf(run.made.needs.get(h)) as any[]).some((w) => w.has(FIRE))) seen.adult++;
}
assert.deepEqual(problems.slice(0, 6), [], problems.length + " problems");
assert.ok(seen.child > 60 && seen.adult > 10, JSON.stringify(seen));
// the second judge's own ways
{
  const places = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_pots: 1 }).seedInput).places, fire = (h: string) => places.get(h).ways.filter((w: any[]) => w.some((x) => x.w === "Fire Arrows")).length;
  for (const h of CHILDS) assert.ok(places.get(h).ways.length > 0 && fire(h) === 0, "the second judge: a child's pot by Fire Arrows: " + h);
  for (const open of [0, 1]) {
    const at = open ? judge(raw, huntOne(1, { ...presetSettings(3, false), rando_pots: 1, rando_open_door: 1 }).seedInput).places : places;
    for (const h of CHILDS) assert.ok(at.get(h).ways.length > 0 && at.get(h).ways.every((w: any[]) => w.some((x) => x.w === "Bomb Bag")), `the second judge, Door of Time ${open ? "open" : "as the preset has it"}: a child's pot by what the adult's Hammer opened: ${h}`);
  }
  for (const h of ADULTS) assert.ok(fire(h) > 0, "the second judge: the adult's own pot keeps his arrows: " + h);
}
console.log("cow_hole_pots: ok", JSON.stringify(seen));
