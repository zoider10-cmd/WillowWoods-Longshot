// The split rule tables (src/rulefiles.ts, tools/split_rules.ts) make the same seeds as the whole ones, in Node:
//
// 1. Python's: the records of pipeline/tools/run_check.py --keep (its --work folder's consts.json, world.json and
//    <case>.json), each checked by pipeline/test/check.ts with the placement's rules written split into a scratch data
//    folder and read back as a worker reads them (only the variant the seed asks for), and made again with the whole
//    rules: makeSeed's whole result the same both ways.
// 2. The mod's own: with --mod <whole data folder> (mod/data as it was before the split: rules64.json and rules65.json
//    whole) and --seeds, each seed made by src/pipe.ts pipelineSeed as the worker makes it (the cut's settings,
//    giftsOut) from that data and from mod/data split: the SeedResult the same (but its times).
//
//   node --experimental-transform-types mod/tools/diff_split.ts --rando <frozen tools/rando> --work <run_check's --work>
//        --scratch <a scratch folder> [--mod <whole data folder> --seeds 31,7,11 [--placements 64,65]]
//
// Everything read and written is made from the game: keep --work and --scratch under a scratch folder, deleted after.
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTables } from "../../pipeline/test/node.ts";
import { checkRecord } from "../../pipeline/test/check.ts";
import { makeSeed, type Tables } from "../../pipeline/src/seed.ts";
import { withVariants, type SplitRules } from "../src/rulefiles.ts";
import { writeRules } from "./split_rules.ts";
import { pipelineSeed, type LocalData, type PlacementRules } from "../src/pipe.ts";
import { cutSettings } from "../src/fixed.ts";
import { giftsFor } from "../src/gifts.ts";

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const rando = arg("--rando"), work = arg("--work"), scratch = arg("--scratch"), modData = arg("--mod");
if (!scratch) throw new Error("--scratch <folder> is needed");
const MOD_DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
let bad = 0;
const seen = new Map<number, Set<string>>();   // placement -> variants read

/** The placement's rules split into `dir` and read back as a worker reads them; `read` told each variant read. */
function splitRules(dir: string, placement: number, whole: Pick<Tables["rules"], "dungeon" | "overworld">, read: string[]): PlacementRules {
  mkdirSync(dir, { recursive: true });
  writeRules(placement, whole as never, dir);
  return readSplit(dir, placement, read);
}
function readSplit(dir: string, placement: number, read: string[]): PlacementRules {
  const head = JSON.parse(readFileSync(join(dir, `rules${placement}.json`), "utf-8")) as SplitRules;
  if ((head.overworld as { variants?: unknown }).variants) throw new Error(`${dir}/rules${placement}.json is not split`);
  return withVariants(placement, head, (path) => JSON.parse(readFileSync(join(dir, "..", path), "utf-8")), (key) => read.push(key));
}
/** makeSeed's result without its times */
const same = (x: unknown): string => JSON.stringify(x, (k, v) => (k === "ms" || k === "wall" || k === "clock" ? undefined : v));

if (work && rando) {
  const consts = join(work, "consts.json");
  const world = JSON.parse(readFileSync(join(work, "world.json"), "utf-8"));
  const recs = readdirSync(work).filter((n) => n.endsWith(".json") && !["consts.json", "world.json"].includes(n));
  const whole = new Map<number, Tables>();
  for (const name of recs) {
    const rec = JSON.parse(readFileSync(join(work, name), "utf-8"));
    if (!rec.tries) continue;
    const placement = rec.placement ?? 64;
    if (!whole.has(placement)) whole.set(placement, readTables(consts, rando, placement));
    const T = whole.get(placement)!;
    const read: string[] = [];
    const split: Tables = { ...T, rules: { ...T.rules, ...splitRules(join(scratch, "data"), placement, T.rules, read) } };
    const r = checkRecord(rec, world, split, () => 0);
    const opts = { seed: Number(rec.seedText ?? rec.seed), crlf: true, firstTry: rec.firstTry ?? 0, placement };   // (these cases' seeds are under 2^53)
    const a = makeSeed(rec.options, world, T, opts as never), b = makeSeed(rec.options, world, { ...T, rules: { ...T.rules, ...readSplit(join(scratch, "data"), placement, []) } }, opts as never);
    const both = same(a) === same(b);
    if (!r.ok || !both || read.length !== 1) bad++;
    for (const k of read) (seen.get(placement) ?? seen.set(placement, new Set()).get(placement)!).add(k);
    console.log(`${r.ok ? "PYTHON SAME" : "PYTHON DIFFERS"}, ${both ? "WHOLE SAME" : "WHOLE DIFFERS"}: ${rec.name} at ${placement}, variant read ${read.join(" + ") || "none"}; ${r.line}`);
    if (!r.ok) for (const p of r.problems.slice(0, 6)) console.log("  " + p);
  }
}

if (modData) {
  const seeds = (arg("--seeds") ?? "31").split(",").map(Number);
  const placements = (arg("--placements") ?? "64,65").split(",").map(Number);
  // (the world is no longer the mod's data: both sides read this PC's reference world, test/local/world.json)
  const world = JSON.parse(readFileSync(join(MOD_DATA, "..", "test", "local", "world.json"), "utf-8"));
  const tables = JSON.parse(readFileSync(join(modData, "tables.json"), "utf-8"));
  const newTables = readFileSync(join(MOD_DATA, "tables.json"), "utf-8");
  if (newTables !== JSON.stringify(tables)) throw new Error("mod/data's tables.json is not --mod's");
  if (readFileSync(join(MOD_DATA, "version.json"), "utf-8") !== readFileSync(join(modData, "version.json"), "utf-8")) throw new Error("mod/data/version.json is not --mod's");
  const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
  for (const placement of placements) {
    const rules = JSON.parse(readFileSync(join(modData, `rules${placement}.json`), "utf-8"));
    for (const seed of seeds) {
      const read: string[] = [];
      const req = { seed, settings: cutSettings(), placement, chests: [], gifts };
      const was = pipelineSeed(req, { world, tables, placement, rules } as LocalData);
      const now = pipelineSeed(req, { world, tables, placement, rules: readSplit(MOD_DATA, placement, read) } as LocalData);
      const ok = same(was) === same(now) && read.length === 1;
      if (!ok) bad++;
      console.log(`${ok ? "MOD SAME" : "MOD DIFFERS"}: seed ${seed} at ${placement}, the cut's settings, variant read ${read.join(" + ") || "none"}; ` +
        `${(was as { gives?: unknown[] }).gives?.length ?? "?"} gives, ${(was as { chests?: unknown[] }).chests?.length ?? "?"} chests, page ${JSON.stringify((was as { page?: unknown }).page ?? null).length} bytes`);
    }
  }
}

for (const [p, keys] of seen) console.log(`placement ${p}: ${keys.size} variants read over the cases: ${[...keys].sort().join(" | ")}`);
console.log(bad ? `${bad} DIFFER` : "all the same");
process.exit(bad ? 1 : 0);
