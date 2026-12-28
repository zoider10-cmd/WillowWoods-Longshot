// @way2-check suite=rules needs=data seconds=6 why="bug 736: Hyrule Field's Business Scrub with a secret is listed for the child he sells to, and still asks the adult who reads the note"
// Enemy_Scrub_Business_Common asks whether Link is a child (step 395): the child's side goes on to the sale (380, 427, 386),
// the adult's (384, 385, 390) is talk. The password is in note 07 (HaveReadHrlField_Note07), on the adult's map alone. So
// an adult first, then a child: the mark is a child's, and what makes Link an adult stays asked, bombs for the hole with it.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { giftId, judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const SCRUB = giftId("scrub_heart_secret"), TIME = "Item_Melody_TimeSong", OCARINA = /^Item_Ocarina_/, LETTER = "Item_Bottle_Letter", BOMBS = "Item_BombBag_Small";
const problems = new Set<string>(); let ways = 0, song = 0, shut = 0, listed = 0;
for (const g of [2, 3]) for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 1 }, { rando_songs: 0 }, { rando_songs: 0, rando_open_door: 0 },
  { rando_songs: 0, rando_open_door: 1 }, { rando_ocarinas: 0 }, { rando_entrances: 4 }, { rando_master_sword: 0 }, { rando_scrubs: 2 }]) {
  const settings = { ...presetSettings(g, false), ...more } as any, run = observe69(1, settings) as any, prog = run.made.progression, who = `preset ${g} ${JSON.stringify(more)}`;
  // (by his name: the id in the list belongs to the seed)
  const line = (run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|")).find((f) => /^The Business Scrub with a secret/.test(f[1] ?? ""));
  if (line) { listed++; if (line[3] !== "C") problems.add(`${who}: listed for ${line[3]}: he sells to a child alone`); }
  for (const w of waysOf(run.made.needs.get(SCRUB)) as any[]) {
    ways++;
    if (!w.has(BOMBS)) problems.add(`${who}: no bombs: ${w.a.join(" + ")}`);
    if (settings.rando_open_door !== 1 && prog.has(TIME)) {
      song++;
      if (!w.has(TIME) || (settings.rando_ocarinas !== 0 && !w.a.some((i: string) => OCARINA.test(i)))) problems.add(`${who}: a way for one who is never an adult: ${w.a.join(" + ")}`);
    }
    if (settings.rando_open_door === 0 && prog.has(LETTER)) { shut++; if (!w.has(LETTER)) problems.add(`${who}, no three stones: ${w.a.join(" + ")}`); }
  }
}
assert.deepEqual([...problems].slice(0, 6), [], problems.size + " problems");
assert.ok(listed >= 16 && ways >= 20 && song >= 10 && shut >= 4, JSON.stringify({ listed, ways, song, shut }));
// the second judge: shut without bombs, whatever else is open
{
  const seed = JSON.parse(JSON.stringify(huntOne(7, presetSettings(3, false)).seedInput)), clean = judge(raw, seed);
  const lists = [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops].filter(Array.isArray);
  const bagless = (id: string) => { for (const row of lists.flat()) if (/^Item_BombBag_/.test(row[1])) row[1] = "TBox_Rupee_Blue"; seed.settings.start = []; return judge(raw, seed, { free: [...clean.places.keys()].filter((x) => x !== id) }).neverOpen.some((p: any) => p.id === id); };
  assert.ok(bagless(SCRUB), "the second judge opens his hole without bombs");
}
console.log("scrub_secret: ok", JSON.stringify({ listed, ways, song, shut }));
