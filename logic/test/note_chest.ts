// @way2-check suite=rules needs=data seconds=6 why="bug 727: the chest that opens only once an adult has read the note beside it asks what makes Link an adult, in every way"
// Hyrule Field, by Gerudo Valley: the chest's own talk (HrlField_Note_11_Treaurebox) asks HaveReadHrlField_Note11, which
// one place sets: the wall note, in the adult's map alone. A child who had not read it met a lock, an adult who read it and
// went back got the item (test game of 2026-12-19). The rule had a child's way of bombs and the Golden Scale.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const CHEST = "292e3ed6acacbe44", TIME = "Item_Melody_TimeSong", OCARINA = /^Item_Ocarina_/, LETTER = "Item_Bottle_Letter";
const files = (raw.world as any[]).filter((f) => f.actors.some((x: any) => x.h === CHEST)).map((f) => f.rel.split("/").pop());
assert.ok(files.some((f) => /_Child_/.test(f)) && files.some((f) => /_Adult_/.test(f)), "the chest stands in both ages' maps: " + files);
const problems = new Set<string>(); let song = 0, shut = 0;
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 1 }, { rando_ocarinas: 0 }, { rando_entrances: 4 }, { rando_master_sword: 0 }]) {
  const settings = { ...presetSettings(g, false), ...more } as any, run = observe69(1, settings) as any, prog = run.made.progression;
  const f = (run.out.files["checks.txt"] as string).split("\n").map((l) => l.split("|")).find((x) => x[6] === CHEST);
  if (f && f[3] !== "C") problems.add(`preset ${g}: listed for ${f[3]}: a child opens it`);
  if (settings.rando_open_door === 1 || !prog.has(TIME)) continue;   // (the door open, or the song no item: nothing makes an adult but the walk)
  for (const w of waysOf(run.made.needs.get(CHEST)) as any[]) {
    song++;
    if (!w.has(TIME) || (settings.rando_ocarinas !== 0 && !w.a.some((i: string) => OCARINA.test(i)))) problems.add(`preset ${g} ${JSON.stringify(more)}: ${w.a.join(" + ")}`);
    if (settings.rando_open_door === 0 && prog.has(LETTER)) { shut++; if (!w.has(LETTER)) problems.add(`preset ${g}, door closed, no three stones: ${w.a.join(" + ")}`); }
  }
}
assert.deepEqual([...problems].slice(0, 10), [], problems.size + " problems");
assert.ok(song > 40 && shut > 4, JSON.stringify({ song, shut }));
console.log("note_chest: ok", JSON.stringify({ song, shut }));
