// @way2-check suite=rules needs=data seconds=2 why="bug 295: no Songs-not-shuffled seed is stuck behind the Well's or Jabu-Jabu's door (the pinned seeds)"
// Bug 295: Songs not shuffled with shuffled child dungeon doors (and the Bottom of the Well itself) can make a seed
// nobody can finish. tools/songs_off_doors_sweep.mjs re-checks the maker's accepted seeds with the game's own gates for
// the Well's door (the Song of Storms is adult Link's lesson, after the three stones) and Jabu-Jabu's door (a child
// reaches Zora's Fountain by the Silver Scale, or by the Lullaby, after the Deku Tree). Seeds that were stuck at ac5daa2:
//   5001, 5002 the Deku Tree behind the Well's door; 5003, 5004, 5006 Jabu-Jabu behind the Well's door (5003 and 5004
//   are seed 70412's loop); 5005 (child doors, and no doors moved) and 5019 (no doors moved): the Goron's Bracelet,
//   which Dodongo's Cavern needs, placed in the Well. Door of Time Open, child doors: 17 and 20, the Deku Tree behind
//   Jabu-Jabu's door with the Silver Scale not reachable before it.
import assert from "node:assert/strict";
import { stuckReason } from "../../tools/songs_off_doors_sweep.mjs";
import { nextSeedDefaults } from "../../mod/src/fixed.ts";

const base = { ...nextSeedDefaults(), rando_songs: 0, rando_ocarinas: 0, rando_open_door: 0, rando_open_forest: 1 };
const cases: Array<[string, Record<string, number | string>, number[]]> = [
  ["Child doors", { ...base, rando_entrances: 2 }, [5001, 5002, 5003, 5004, 5005, 5006]],
  ["Original doors", { ...base, rando_entrances: 0 }, [5005, 5019]],
  ["Door Open, child doors", { ...base, rando_open_door: 1, rando_entrances: 2 }, [17, 20]],
];
const stuck: string[] = [];
for (const [name, settings, seeds] of cases) for (const seed of seeds) {
  const r = stuckReason(seed, settings);
  if (r) stuck.push(`${name} ${seed}: ${r.loop} | ${r.doors || "no doors moved"} | stones not got: ${r.stones.join(" ") || "-"}`);
}
assert.deepEqual(stuck, [], "Songs not shuffled seeds that cannot be finished:\n" + stuck.join("\n"));
console.log("PASS bug 295: no Songs-not-shuffled seed is stuck behind the Well's or Jabu-Jabu's door");
