// @way2-check suite=manual needs=dumps why="makes the fixture seed.test.ts reads; history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65"
import { NEW_PLACEMENT } from "../../mod/src/placement.ts";
// Make a QuickJS fixture of one seed (pipeline/test/run_quickjs.py): a mod's heap is 64 MB, so the fixture keeps the
// world's actors the seed maker reads (slimWorld), of the overworld table the variants this seed's settings read, of
// the pots' tables their pots' ids, and the record. The seed is checked here first, in Node, from the same fixture.
//
//   node --experimental-transform-types pipeline/test/slim.ts <consts.json> <frozen tools/rando> <world.json> <record.json> <out.json>
//
// The fixture holds the game's ids: it stays under %TEMP% and is deleted after the run.

import { readFileSync, writeFileSync } from "node:fs";
import { decode } from "../../logic/src/py.ts";
import { slimWorld, type World } from "../src/front.ts";
import { readTables } from "./node.ts";
import { checkRecord } from "./check.ts";

const [constsPath, rando, worldPath, recPath, outPath] = process.argv.slice(2);
const tables = readTables(constsPath, rando, JSON.parse(readFileSync(recPath, "utf-8")).placement ?? NEW_PLACEMENT);
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(tables.consts)) consts[k] = decode(v);
const world = slimWorld(consts, JSON.parse(readFileSync(worldPath, "utf-8")) as World);
tables.potTables = tables.potTables.map((t: any) => {
  if (!t) return t;
  const rows = t.by_actor ?? (Object.values(t.variants ?? {})[0] as any)?.by_actor ?? {};
  return { by_actor: Object.fromEntries(Object.entries(rows).filter(([, e]: [string, any]) => e && e.kind === "pot").map(([h]) => [h, { kind: "pot" }])) };
});
const read = new Set<string>();
const all = tables.rules.overworld.variants;
tables.rules.overworld = { variants: new Proxy(all, { get: (o, k) => { if (typeof k === "string") read.add(k); return (o as any)[k]; } }) };
const rec = JSON.parse(readFileSync(recPath, "utf-8"));
const r = checkRecord(rec, world, tables, () => performance.now());
if (!r.ok) throw new Error("slim: the seed is not the same in Node: " + r.line + "\n" + r.problems.join("\n"));
const variants: Record<string, unknown> = {};
for (const k of read) if (k in all) variants[k] = all[k];
tables.rules.overworld = { variants } as never;
const text = JSON.stringify({ tables, world, rec });
writeFileSync(outPath, text);
console.log(`slim: ${rec.name}: ${(text.length / 1e6).toFixed(1)} MB, variants ${[...read].filter((k) => k in all).join(",")}; ${r.line}`);
