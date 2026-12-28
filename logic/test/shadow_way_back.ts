// @way2-check suite=rules needs=data seconds=6 why="bug 775: the floor before Dead Hand falls for good; who goes to the Shadow Temple's chest there without the Hover Boots must be able to sing himself out. Bug 789: nor is there a way back up the drop before the guillotines but the Hookshot"
// Read in the map files on 2026-12-24: the floor 1b0636c6 falls a second after it is stood on and stays gone; the hole's
// one wall to climb is on Dead Hand's side, and no Hookshot target stands near. Not seen in the game: strict on purpose.
// The song: the Minuet or the Nocturne, as on the way home from the desert (a child's crater is no way home, nor the Colossus).
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const CHEST = "c9b6fa7844300a71", HOVER = "Item_HoverBoot", SONGS = ["Item_Melody_ForestMinuet", "Item_Melody_ShadowNocturne"], OCARINA = "Item_Ocarina_Fairy";
const problems: string[] = [], seen = { boots: 0, song: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_entrances: 4 }, { rando_entrances: 4, rando_adult_doors: 3 }, { rando_entrances: 2 }]) for (const seed of [1, 2, 3]) {
  const run = observe69(seed, { ...presetSettings(g, false), ...more } as any) as any, prog = run.made.progression;
  for (const w of waysOf(run.made.needs.get(CHEST)) as any[]) {
    if (w.has(HOVER)) { seen.boots++; continue; }
    if (SONGS.some((i) => w.has(i)) && (w.has(OCARINA) || !prog.has(OCARINA))) { seen.song++; continue; }
    problems.push(`preset ${g} ${JSON.stringify(more)} seed ${seed}: ${w.a.join(" + ")}`);
  }
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.ok(seen.boots >= 20 && seen.song >= 20, JSON.stringify(seen));
const back = (x: any) => x.w === "Hover Boots", song = (x: any) => ["Minuet of Forest", "Nocturne of Shadow", "Serenade of Water", "Prelude of Light"].includes(x.w);
const ways = judge(raw, huntOne(1, { ...presetSettings(3, false), rando_entrances: 4 }).seedInput).places.get(CHEST).ways;
assert.ok(ways.length && ways.every((w: any[]) => w.some(back) || (w.some(song) && w.some((x) => x.w === "Ocarina"))), "the second judge lets him in with no way back");
// Bug 789. The drop before the guillotines, measured in the map on 2026-12-24: the ledge ends at height 79.4 (z 11.1), the
// passage lies at 75.4, the wall between carries no mark to climb by and is 4 m high (an adult pulls himself up 2.8 m); the
// Hookshot's target 9fd99d16 hangs over the ledge. Everything further in lies past that passage, and these seven asked for no
// Hookshot: four chests, the Skulltula of the last side room and the two pots beside the third chest.
const PAST = ["7aeee5ed95a7b2f8", "503da0706624f6da", "8f8e98673c407743", "339bcc54345541e7", "eafe60e592e9a3fb", "d345a9654e727da2", "db11c0d157240723"];
const SPIDER = "eafe60e592e9a3fb", HOOKS = ["Item_Hookshot", "Item_Longshot"], ALL = raw.world.filter((f: any) => f.rel.includes("ShadowTemple")).flatMap((f: any) => f.actors);
const drop: string[] = [], met = { hook: 0, song: 0, lines: 0, kept: 0, judged: 0, others: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_pots: 1 }, { rando_pots: 1, rando_entrances: 4 }, { rando_pots: 1, rando_entrances: 2, rando_progressive: 0 }, { rando_entrances: 4, rando_skulltulas: 0 }, { rando_entrances: 4, rando_start_items: "NC,BB" }]) for (const seed of [1, 2]) {
  const ini = { ...presetSettings(g, false), ...more } as any, run = observe69(seed, ini) as any, prog = run.made.progression, who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`;
  const sung = (ini.rando_start_items ?? "").includes("NC"), free = (w: any): "hook" | "song" | null => HOOKS.some((i) => w.has(i)) ? "hook"
    : (sung || SONGS.some((i) => w.has(i))) && (w.has(OCARINA) || !prog.has(OCARINA)) ? "song" : null;
  const lines = new Map<string, any>(Object.values(run.tr?.rows ?? {}).flat() as any[]);
  for (const h of PAST) for (const [what, rule] of [["its rule", run.made.needs.get(h)], ["its Tracker line", lines.get(h)]] as [string, any][]) for (const w of rule == null ? [] : waysOf(rule) as any[]) {
    const by = free(w);
    if (!by) { drop.push(`${who}: ${h}, ${what}: ${w.a.join(" + ")}`); break; }
    met[by]++; if (what !== "its rule") met.lines++;
  }
  if (ini.rando_skulltulas === 0) for (const w of waysOf(run.made.skullAsks(SPIDER, "ShadowTemple")) as any[]) { met.kept++; if (!free(w)) { drop.push(`${who}: the Skulltula that is not shuffled: ${w.a.join(" + ")}`); break; } }
  // (and no other check past the drop, or it is an eighth: past z 11 and under the ledge, the rooms 9 to 24 and 31)
  for (const x of ALL as any[]) if (x.t?.length === 3 && !PAST.includes(x.h) && run.made.needs.get(x.h) != null) {
    const room = (x.d ?? []).find(([p]: [string]) => p === "DefaultDungeonRoomIndex")?.[2];
    if (!((room >= 9 && room <= 24) || room === 31)) continue;
    met.others++;
    if (!(waysOf(run.made.needs.get(x.h)) as any[]).every(free)) drop.push(`${who}: ${x.h} in room ${room} lies past the drop too`);
  }
}
for (const seed of [1, 2, 3]) {
  const places = judge(raw, huntOne(seed, { ...presetSettings(3, false), rando_entrances: 4, rando_pots: 1 }).seedInput).places;
  for (const h of PAST) {
    const all = places.get(h)?.ways as any[][];
    if (!all?.length) { drop.push(`the second judge has no way for ${h}`); continue; }
    met.judged++;
    if (!all.every((w) => w.some((x) => x.w === "Progressive Hookshot") || (w.some(song) && w.some((x) => x.w === "Ocarina")))) drop.push(`the second judge lets him down to ${h} with no way back`);
  }
}
assert.deepEqual(drop.slice(0, 12), [], drop.length + " problems at the drop");
assert.ok(met.hook > 100 && met.song > 20 && met.lines > 50 && met.kept > 0 && met.judged === 21 && met.others > 100, JSON.stringify(met));
console.log("shadow_way_back: ok", JSON.stringify(seen), JSON.stringify(met));
