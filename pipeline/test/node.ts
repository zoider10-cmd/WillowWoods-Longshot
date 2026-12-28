// @way2-check suite=manual needs=dumps why="history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65 (records: pipeline/tools/run_check.py)"
import { NEW_PLACEMENT } from "../../mod/src/placement.ts";
// The whole-seed check in Node:
//
//   node --experimental-transform-types pipeline/test/node.ts <consts.json> <frozen tools/rando> <world.json> <record.json>...
//
// The records are pipeline/tools/export_seed.py's (run_check.py makes them); the tool's own tables are read from the
// frozen tools/rando. Exit 1 on any difference.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Tables } from "../src/seed.ts";
import type { World } from "../src/front.ts";
import { checkRecord } from "./check.ts";
import { ruleTableFiles } from "../../logic/src/needs.ts";

/** the tool's own files, as main reads them (the tables' 64-bit ids kept as text) */
export function readTables(constsPath: string, rando: string, placement = NEW_PLACEMENT): Tables {
  const json = (name: string): any =>
    JSON.parse(readFileSync(join(rando, name), "utf-8").replace(/([\[,:]\s*)(\d{16,})(?=\s*[\],}])/g, '$1"$2"'));
  const text = (name: string): string => readFileSync(join(rando, name), "utf-8").replace(/\r\n?/g, "\n");
  return {
    consts: JSON.parse(readFileSync(constsPath, "utf-8")),
    rules: { dungeon: json(ruleTableFiles().dungeon), dungeonNames: json("dungeon_rules_25.json"), overworld: json(ruleTableFiles().overworld),
      keyless: json("dungeon_keyless.json") },
    potTables: ["overworld_rules.json", "dungeon_rules.json"].map((n) => (existsSync(join(rando, n)) ? json(n) : null)),
    checkRules: ["check_rules.txt", "my_check_rules.txt"].filter((n) => existsSync(join(rando, n))).map((n) => [n, text(n)]),
    atlas: existsSync(join(rando, "atlas_ways.json")) ? JSON.parse(text("atlas_ways.json")).ways : {},
  };
}

if (process.argv[1] && process.argv[1].endsWith("node.ts")) {
  const [constsPath, rando, worldPath, ...records] = process.argv.slice(2);
  const tablesAt = new Map<number, Tables>();   // (by the records' placement, current when left out)
  const world = JSON.parse(readFileSync(worldPath, "utf-8")) as World;
  let bad = 0;
  const times: number[] = [];
  for (const path of records) {
    const rec = JSON.parse(readFileSync(path, "utf-8"));
    const at = rec.placement ?? NEW_PLACEMENT;
    if (!tablesAt.has(at)) tablesAt.set(at, readTables(constsPath, rando, at));
    const r = checkRecord(rec, world, tablesAt.get(at)!, () => performance.now());
    console.log(r.line);
    times.push(r.ms.all);
    if (!r.ok) {
      bad++;
      for (const p of r.problems.slice(0, 8)) console.log("  " + p);
    }
  }
  times.sort((x, y) => x - y);
  console.log(`${records.length - bad} of ${records.length} seeds the same; ts per seed: median ${times[times.length >> 1]?.toFixed(0)} ms, ` +
    `max ${times[times.length - 1]?.toFixed(0)} ms`);
  process.exit(bad ? 1 : 0);
}
