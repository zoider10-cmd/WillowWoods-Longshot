// @way2-check suite=rules needs=data seconds=7 why="bugs 773 and 774: two rooms of the adult's Spirit Temple hang on a block of the Song of Time; the checks behind them ask the song and an ocarina, also with the Door of Time open"
// Read in the map files on 2026-12-24. 773: one of the five silver rupees that open the door to the chest 3b5e6ea6 lies
// wholly inside the block 0b5487f7. 774: of the three Anubis in the room before the last halls one can be led into the fire
// only from the block ffccfd92, which the song calls up (that Fire Arrows, Din's Fire or Hover Boots would do too is not
// seen: strict on purpose). The Door of Time asks the song in most settings and hid both.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const RUPEES = ["3b5e6ea69d7d2458"], ANUBIS = ["c2d8d982a99411ce", "7ee3170a9e18d404", "8af25d13333bf6dc", "a71e7700463b4bb5", "096ece7d89027503", "200728be0d2ac33a", "6c31bd62a55eca21"];
const SONG = "Item_Melody_TimeSong", problems: string[] = [];
let looked = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{ rando_open_door: 1 }, { rando_open_door: 1, rando_master_sword: 0 }, { rando_open_door: 1, rando_keys: 0, rando_keyrings: 0 }, { rando_open_door: 1, rando_entrances: 4 }, { rando_open_door: 0 }, { rando_open_door: 2 }]) {
  const run = observe69(1, { ...presetSettings(g, false), rando_pots: 1, ...more } as any) as any;
  if (!run.made.progression.has(SONG)) continue;   // (songs where they are: the song of the moat waits for the stones)
  for (const h of [...RUPEES, ...ANUBIS]) for (const w of waysOf(run.made.needs.get(h)) as any[]) { looked++; if (!w.has(SONG) || (run.made.progression.has("Item_Ocarina_Fairy") && !w.has("Item_Ocarina_Fairy"))) problems.push(`preset ${g} ${JSON.stringify(more)}: ${h}: ${w.a.join(" + ")}`); }
}
assert.deepEqual(problems.slice(0, 8).map((p) => p.slice(0, 300)), [], problems.length + " problems");
assert.ok(looked >= 150, String(looked));
const places = judge(raw, huntOne(1, { ...presetSettings(1, false), rando_pots: 1, rando_open_door: 1 }).seedInput).places;
for (const h of [...RUPEES, ...ANUBIS]) assert.ok(places.get(h).ways.length && places.get(h).ways.every((w: any[]) => ["Song of Time", "Ocarina"].every((i) => w.some((x) => x.w === i))), "the second judge opens it without the song: " + h);
console.log("spirit_time_blocks: ok", looked);
