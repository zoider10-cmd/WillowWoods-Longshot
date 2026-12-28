// @way2-check suite=manual needs=dumps why="history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65 (dumps: place/tools/export_place.py)"
// Check the fill (src/place.ts) and its preparation (src/prep.ts) against Python's, seed by seed, in Node:
//
//   node --experimental-transform-types place/test/place_diff.ts <consts.json> <frozen tools/rando> <dump.json>...
//
// The dumps are place/tools/export_place.py's; the check itself is check.ts's. Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decode } from "../../logic/src/py.ts";
import type { Tables } from "../../logic/src/needs.ts";
import { checkSeed } from "./check.ts";

const [constsPath, rando, ...dumps] = process.argv.slice(2);
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(JSON.parse(readFileSync(constsPath, "utf-8")) as Record<string, unknown>)) consts[k] = decode(v);
// (the tables hold 64-bit ids as JSON numbers, past a double's exact range: read as text)
const json = (name: string): any =>
  JSON.parse(readFileSync(join(rando, name), "utf-8").replace(/([\[,:]\s*)(\d{16,})(?=\s*[\],}])/g, '$1"$2"'));
const T: Tables = {
  dungeon: json("dungeon_rules_61.json"),
  dungeonNames: json("dungeon_rules_25.json"),
  overworld: json("overworld_rules_61.json"),
  keyless: json("dungeon_keyless.json"),
};
let bad = 0;
for (const path of dumps) {
  const r = checkSeed(consts, T, JSON.parse(readFileSync(path, "utf-8")), () => performance.now());
  console.log(r.line);
  if (!r.ok) {
    bad++;
    for (const p of r.problems.slice(0, 12)) console.log("  " + p);
  }
}
console.log(`${dumps.length - bad} of ${dumps.length} seeds the same`);
process.exit(bad ? 1 : 0);
