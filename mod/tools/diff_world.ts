// The run-time world against today's (C1), outside the game: the mod's own reader (src/worldread.ts, src/mapfile.ts) run
// in Node on the game's files as tools/decode_game.py decoded them, compared field by field (test/worldcmp.ts) with
//   1. the reference world, test/local/world.json (export_seed.py --world's, slimmed by make_local.ts: what this PC's
//      seeds were made from until now), after the world's trip through its parts (src/worldparts.ts);
//   2. with --export, export_seed.py --world's own file, whole: every actor and every Dynamic entry of every map file,
//      read without the slimming, and pipeline's slimWorld of it against the reference (the reference is this export's);
//   3. with --seeds a,b: the mod's own seed (src/pipe.ts pipelineSeed, the cut's settings, placements 65 and 64) from the
//      two worlds, whole, and its gives' hash (what the entry's "new seed:" line says in the game).
//
//   node --experimental-transform-types mod/tools/diff_world.ts --decoded <folder> [--export <world.json>] [--seeds 31,7] [--out report.json]
//
// The folders are the game's own files: scratch only.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readWorld, mapFiles, type WorldIo, type WorldKeys } from "../src/worldread.ts";
import { readMapFile, runNow } from "../src/mapfile.ts";
import { cutWorld, joinWorld } from "../src/worldparts.ts";
import { compareWorlds, diffText } from "../test/worldcmp.ts";
import { slimWorld, type World } from "../../pipeline/src/front.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const decoded = arg("decoded");
if (!decoded) throw new Error("usage: diff_world.ts --decoded <folder> [--export <world.json>] [--seeds 31,7] [--out report.json]");
const DATA = join(HERE, "..", "data");
const K = JSON.parse(readFileSync(join(DATA, "worldkeys.json"), "utf-8")) as WorldKeys | null;
if (!K) throw new Error("no data/worldkeys.json on this PC (tools/sync_port.py makes it from data/tables.json)");
const ref = JSON.parse(readFileSync(join(HERE, "..", "test", "local", "world.json"), "utf-8")) as World | null;
if (!ref) throw new Error("no reference world on this PC (test/local/world.json)");

const io: WorldIo = {
  size: (p) => (existsSync(join(decoded, p)) ? statSync(join(decoded, p)).size : null),
  load: async (p) => { const b = readFileSync(join(decoded, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; },
  wait: async () => {}, now: () => performance.now(), sliceMs: 1e9,
};

let bad = 0;
const report: Record<string, unknown> = {};
const section = (title: string, lines: string[], same: boolean): void => {
  console.log(`\n== ${title}: ${same ? "SAME" : "DIFFERENT"}`);
  for (const l of lines) console.log("  " + l);
  if (!same) bad++;
  report[title] = { same, lines };
};

// 1. the run-time world, through its parts, against the reference
const { world: read, stats } = await readWorld(io, K);
const { head, parts } = cutWorld(read);
const sizes = parts.map((p) => JSON.stringify(p).length);
const viaJson = JSON.parse(JSON.stringify({ head, parts })) as { head: typeof head; parts: typeof parts };   // (as a store or a message carries it)
const world = joinWorld(viaJson.head, viaJson.parts);
console.log(`read: ${stats.files} map files, ${stats.actors} actors kept, ${(stats.bytes / 1e6).toFixed(1)} MB decoded, ${stats.ms.toFixed(0)} ms in Node; ` +
  `${head.parts} parts (${sizes.join(", ")} bytes), hash ${head.hash}`);
const d1 = compareWorlds(ref, world);
section("run-time world against the reference (test/local/world.json)", diffText(d1), d1.same);

// 2. the whole export
const exportPath = arg("export");
let whole: World | null = null;
if (exportPath) {
  whole = JSON.parse(readFileSync(exportPath, "utf-8")) as World;
  const names = { stone: K.HINT_STONE_ACTOR, anchor: K.HOLE_ANCHOR };
  const files = [];
  for (const rel of await mapFiles(io)) files.push(runNow(readMapFile(rel, await io.load(rel), names)));
  const d2 = compareWorlds(whole, { files, stoneLabels: read.stoneLabels, lessonFlagged: read.lessonFlagged });
  section("every actor of every map file against export_seed.py --world's own file", diffText(d2), d2.same);
  const d3 = compareWorlds(ref, slimWorld(K as unknown as Record<string, unknown>, whole));
  section("the reference is this export's (slimWorld of it)", diffText(d3), d3.same);
}

// 3. the seeds: the mod's own seed (src/pipe.ts pipelineSeed, as a worker makes it: the cut's settings, the gifts kept out)
const seeds = (arg("seeds") ?? "").split(",").map((s) => s.trim()).filter(Boolean).map(Number);
if (seeds.length) {
  const { pipelineSeed } = await import("../src/pipe.ts");
  const { cutSettings, fnv1a } = await import("../src/fixed.ts");
  const { giftsFor } = await import("../src/gifts.ts");
  const { withVariants } = await import("../src/rulefiles.ts");
  const tables = JSON.parse(readFileSync(join(DATA, "tables.json"), "utf-8"));
  const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
  const lines: string[] = [];
  let same = true;
  const strip = (r: unknown): string => JSON.stringify({ ...(r as object), ms: undefined });
  for (const placement of [65, 64]) {
    const rules = withVariants(placement, JSON.parse(readFileSync(join(DATA, `rules${placement}.json`), "utf-8")), (path) => JSON.parse(readFileSync(join(DATA, "..", path), "utf-8")));
    for (const seed of seeds) {
      const req = { seed, settings: cutSettings(), placement, chests: [], gifts };
      const a = pipelineSeed(req, { world: ref, tables, placement, rules } as never), b = pipelineSeed(req, { world, tables, placement, rules } as never);
      const ok = strip(a) === strip(b);
      same &&= ok;
      const g = (a as { gives?: unknown[] }).gives ?? [];
      lines.push(`placement ${placement} seed ${seed}: ${g.length} gives (hash ${fnv1a(JSON.stringify(g))}, the entry's "new seed:" line says it), ` +
        `${(a as { chests?: unknown[] }).chests?.length ?? "?"} chests, page ${JSON.stringify((a as { page?: unknown }).page ?? null).length} bytes: ${ok ? "the same result" : "DIFFERENT"}`);
    }
  }
  section("the mod's seed (pipelineSeed: gives, chests, gifts, words, the page's files) from the two worlds", lines, same);
}
const out = arg("out");
if (out) writeFileSync(out, JSON.stringify({ stats, head: { ...head, stoneLabels: undefined, lessonFlagged: undefined }, report }, null, 1));
console.log(bad ? `\ndiff_world: ${bad} DIFFERENT` : "\ndiff_world: all the same");
process.exit(bad ? 1 : 0);
