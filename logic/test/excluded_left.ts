// @way2-check suite=rules needs=data seconds=5 why="bug 778: more checks excluded than rupees and ammo are left for them stops at once and says so, also where a few chests of the seed's own may hold nothing else"
// Fifty Triforce Pieces leave 18 rupees and ammo. Four chests that may be out of reach for good hold only such things as
// well (the fourth is Kokiri Forest's that is scenery, bug 829), so 14 are left for excluded checks: more of them were tried
// for seconds, with every number, and the advice (another number, or No Logic) helped nobody. The fourth may hold a
// dungeon's map or compass too, as every check nobody can reach: where those lie anywhere (maps 1) 15 are left, not in No
// Logic, whose four hold rupees and ammo alone. The other way round nothing that can be made may be refused.
import assert from "node:assert/strict";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { MIXES } from "../../tools/second_solver_hunt.mjs";

const WORDS = /^\d+ stop Excluded checks: (\d+) checks are excluded, and only (\d+) rupees and ammo take part for them to hold\. Nothing written\. Exclude fewer checks\.$/;
// (Default with Quest Rewards and fifty pieces; every shuffle of it off; key rings, whose spare keys are rupees; and keys in their
//  own dungeons, where a map cannot leave its dungeon either, so none comes to the fourth chest)
const own = (logic: number, maps: number): number => (maps === 2 ? 99 : logic && maps === 1 ? 15 : 14);
const MENUS: [string, Record<string, number>, (logic: number, maps: number) => number][] = [
  ["Default", {}, own],
  ["every shuffle off", { rando_letter: 0, rando_gerudo_card: 0, rando_epona_song: 0, rando_castle_guards: 0, rando_boss_keys: 0, rando_keys: 0 }, own],
  ["key rings", { rando_keyrings: 1 }, () => 99],
  ["keys in their own dungeons, key rings", { rando_keyrings: 1, rando_keys: 1 }, (logic, maps) => (logic ? own(logic, maps) : 99)],
];
const ALL = 2047, seen = { stopped: 0, made: 0, again: 0 }, problems: string[] = [];
for (const logic of [1, 0]) for (const maps of [0, 1, 2]) for (const [rows, excluded] of [[ALL, 17], [ALL - 1024, 16], [ALL - 2, 17], [ALL - 1, 14], [ALL - 4, 15], [ALL - 128, 15]] as [number, number][]) for (const seed of [1, 2]) for (const [menu, more, left] of MENUS) {
  const settings = { ...presetSettings(4, false), rando_quests: 1, rando_triforce_hunt: 5, rando_triforce_need: 0, rando_maps: maps, ...more, rando_exclude: rows, rando_no_logic: logic ? 0 : 1 } as any;
  const who = `${menu}, ${logic ? "logic" : "No Logic"}, maps ${maps}, rows ${rows}, seed ${seed}`, fits = left(logic, maps), made = excluded <= fits;
  let said = "";
  try { observe69(seed, settings); } catch (e) { said = (e as Error).message; }
  if (made) { seen.made++; if (said) problems.push(`${who}: can be made, and stops: ${said.slice(0, 160)}`); continue; }
  seen.stopped++;
  const m = said.match(WORDS);
  if (!m || Number(m[1]) !== excluded || Number(m[2]) !== fits) problems.push(`${who}: ${said.slice(0, 200) || "made"}`);
}
// Doors moved: a dungeon behind a door for the wrong age leaves a check nobody can reach, which holds only junk too, so
// one fewer is left in that arrangement alone. Fourteen excluded: these three numbers are made by their next doors.
const doors = { ...MIXES["either-age-doors-mixed"](), rando_quests: 1, rando_shops: 0, rando_triforce_hunt: 5, rando_triforce_need: 0, rando_maps: 0 } as any;
for (const seed of [8, 13, 66]) {
  try {
    const run = observe69(seed, { ...doors, rando_exclude: ALL - 1 }) as any;
    seen.again++;
    if (run.out.tries !== 1) problems.push(`moved doors, seed ${seed}: made at arrangement ${run.out.tries}, not at the next`);
  } catch (e) { problems.push(`moved doors, seed ${seed}: can be made by other doors, and stops: ${(e as Error).message.slice(0, 160)}`); }
}
// (seventeen are more than any doors leave, and so are fifteen: no doors open the chest that is scenery)
for (const seed of [1, 8]) for (const rows of [ALL, ALL - 4]) {
  let said = "";
  try { observe69(seed, { ...doors, rando_exclude: rows }); } catch (e) { said = (e as Error).message; }
  seen.stopped++;
  if (!WORDS.test(said)) problems.push(`moved doors, rows ${rows}, seed ${seed}: ${said.slice(0, 200) || "made"}`);
}
assert.deepEqual(problems.slice(0, 8), [], problems.length + " problems");
assert.deepEqual(seen, { stopped: 92, made: 200, again: 3 });
console.log("excluded_left: ok", JSON.stringify(seen));
