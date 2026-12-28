// @way2-check suite=manual needs=dumps why="makes the fixture place.test.ts reads; history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65"
// Make a QuickJS fixture of one seed (place/test/run_quickjs.py): a mod's heap is 64 MB, so the fixture keeps only what
// checkSeed reads: the dump without its rule points (but for points.keys' holds and lesson_only), the holds as digests
// (so QuickJS checks `whole` only; Node's run here checks `alone` too), and of the overworld table the one variant this
// seed's settings read (found by running makeNeeds once here, in Node).
//
//   node --experimental-transform-types place/test/slim.ts <consts.json> <frozen tools/rando> <dump.json> <out.json>
//
// The fixture holds the game's ids (the dump's): it stays under %TEMP% and is deleted after the run.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decode } from "../../logic/src/py.ts";
import type { Tables } from "../../logic/src/needs.ts";
import { checkSeed, holdsDigest } from "./check.ts";

const [constsPath, rando, dumpPath, outPath] = process.argv.slice(2);
const constsRaw = JSON.parse(readFileSync(constsPath, "utf-8")) as Record<string, unknown>;
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(constsRaw)) consts[k] = decode(v);
const json = (name: string): any =>
  JSON.parse(readFileSync(join(rando, name), "utf-8").replace(/([\[,:]\s*)(\d{16,})(?=\s*[\],}])/g, '$1"$2"'));
const T: Tables = {
  dungeon: json("dungeon_rules_61.json"),
  dungeonNames: json("dungeon_rules_25.json"),
  overworld: json("overworld_rules_61.json"),
  keyless: json("dungeon_keyless.json"),
};
const read = new Set<string>();
const all = T.overworld.variants;
T.overworld = { variants: new Proxy(all, { get: (o, k) => { if (typeof k === "string") read.add(k); return (o as any)[k]; } }) };
const d = JSON.parse(readFileSync(dumpPath, "utf-8"));
const r = checkSeed(consts, T, d, () => performance.now());
if (!r.ok) throw new Error("slim: the seed is not the same in Node: " + r.line);
const keys = d.points.keys;
d.points = { keys: { holds: { digest: holdsDigest(keys.holds) }, lessonOnly: keys.lessonOnly } };
d.placeIn.holds = { digest: holdsDigest(d.placeIn.holds) };   // (the holds are most of a seed's dump: their digests)
const variants: Record<string, unknown> = {};
for (const k of read) if (k in all) variants[k] = all[k];
const tables = { ...T, overworld: { variants } };
writeFileSync(outPath, JSON.stringify({ consts: constsRaw, tables, dump: d }));
console.log(`slim: ${d.label}: variants ${[...read].join(",")}`);
