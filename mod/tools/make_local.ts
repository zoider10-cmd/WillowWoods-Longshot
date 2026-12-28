// The worker's data: the tool's own tables (read as pipeline/test/node.ts reads them, the pots' tables cut to their
// pots' ids) as mod/data/tables.json, the rules, and data/worldkeys.json (the constants the entry reads the game's map
// files with: src/worldread.ts WorldKeys), read at run time. None of them is made from the game's files.
//
// The world is no longer the mod's data (C1): the entry reads it from the player's own game (src/worldread.ts). With a
// <world.json> (export_seed.py --world's, made from the game), this also writes this PC's reference world, the slim
// world (pipeline's slimWorld) as mod/test/local/world.json (git-ignored, never shipped): what the fake tests give the
// fake game as its files, and what tools/diff_world.ts and test/world.game.test.ts compare the run-time world with.
//
//   node --experimental-transform-types mod/tools/make_local.ts <consts.json> <frozen tools/rando> [<world.json>|-] [options.ini seed]
//
// With a world, an options file and a seed, it also makes that seed in Node and says what the gives look like.
//
// Each placement's rules are written split (tools/split_rules.ts, src/rulefiles.ts): rules65.json hold
// the dungeon table and the overworld's variant names, and each overworld variant is a file of its own,
// rules65/<name>.json, of which a worker reads only the one its seed asks for.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DATA, MAX_FILE, writeRules } from "./split_rules.ts";
import { decode } from "../../logic/src/py.ts";
import { slimWorld, type World } from "../../pipeline/src/front.ts";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { readTables } from "../../pipeline/test/node.ts";
import { ownWords } from "../src/ownwords.ts";

const [constsPath, rando, worldPath, ini, seed] = process.argv.slice(2);
// (readTables goes on without these four, with other tables: seeds would differ from every other PC's, and nothing said)
const lost = ["check_rules.txt", "overworld_rules.json", "dungeon_rules.json", "atlas_ways.json"].filter((n) => !existsSync(join(rando, n)));
if (lost.length) {
  console.error(`make_local: nothing written: ${rando} lacks ${lost.join(", ")}: the tables would be other ones than everybody else's`);
  process.exit(1);
}
const tables = readTables(constsPath, rando);
// (the seed maker's constants that were the game's sentences, in our own words: src/ownwords.ts; placement reads none)
tables.consts = ownWords(tables.consts);
// (each placement's dungeon and overworld tables, rules65.json (the seed maker's tables made with every
// way), each its worker's alone (src/maker.ts workerFile); tables.json the rest, the same at both)
const rules65 = { dungeon: tables.rules.dungeon, overworld: tables.rules.overworld };
const consts: Record<string, unknown> = {};
for (const [k, v] of Object.entries(tables.consts)) consts[k] = decode(v);
const world = worldPath && worldPath !== "-" ? slimWorld(consts, JSON.parse(readFileSync(worldPath, "utf-8")) as World) : null;
tables.potTables = tables.potTables.map((t: any) => {
  if (!t) return t;
  const rows = t.by_actor ?? (Object.values(t.variants ?? {})[0] as any)?.by_actor ?? {};
  return { by_actor: Object.fromEntries(Object.entries(rows).filter(([, e]: [string, any]) => e && e.kind === "pot").map(([h]) => [h, { kind: "pot" }])) };
});
const { dungeon: _d, overworld: _o, ...rest } = tables.rules;
const common = { ...tables, rules: rest };   // (after the pots' tables are cut)
// (each under Longshot's 4 MB a file; read at run time by the worker as JSON modules, a variant by files.textSync: not in
// the scripts, which are at most 2 MB a mod)
const dir = DATA;
mkdirSync(dir, { recursive: true });
const fnv = (t: string): string => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
// (no hash of a world: the world is the player's own game's, read at run time; the game build is in the fingerprint, src/fp.ts)
writeFileSync(join(dir, "version.json"), JSON.stringify({ tables: fnv(JSON.stringify(common)),
  rules65: fnv(JSON.stringify(rules65)) }));
// the constants the world is read with (as tools/sync_port.py writes them from tables.json)
const named = new Map((tables.consts.LESSON_NAMED as { m: [string, string][] }).m);
const lessonItems = [...(tables.consts.LESSON_ITEMS as string[]), ...named.keys(), ...(tables.consts.LESSON_FAMILIES as string[])];
const worldKeys: Record<string, unknown> = {};
for (const k of ["MARKS", "HEART_ACTORS", "KEEP_IF", "SKULLTULA", "CONTAINER", "SUN_ACTOR", "RUTO_ACTOR", "HINT_STONE_ACTOR", "HOLE_ANCHOR", "HINT_TEXT", "HINT_PREFIX",
  "HINT_NOT"]) worldKeys[k] = tables.consts[k];
worldKeys.LESSON_FLAGS = [...new Set(lessonItems.map((i) => named.get(i) ?? i))].sort();
worldKeys.LESSON_WORDS = (tables.consts.SONG_WORDS as string[]).filter(Boolean);
writeFileSync(join(dir, "worldkeys.json"), JSON.stringify(worldKeys) + "\n");
if (world) {
  const ref = join(dir, "..", "test", "local");
  mkdirSync(ref, { recursive: true });
  writeFileSync(join(ref, "world.json"), JSON.stringify(world));
  console.log(`make_local: the reference world (made from the game: this PC's tests alone) into ${ref}`);
}
// (the version's rules hashes are of each placement's whole rules, as before the split: a seed made before it is this data's)
for (const [name, value] of [["tables.json", common]] as const) {
  const text = JSON.stringify(value);
  if (text.length > MAX_FILE) throw new Error(`${name}: ${text.length} bytes, over Longshot's 4 MB a file`);
  writeFileSync(join(dir, name), text);
  console.log(`make_local: ${name} ${(text.length / 1e6).toFixed(2)} MB into ${dir}`);
}
writeRules(65, rules65);
if (ini && world) {
  const t0 = performance.now();
  const r = makeSeed(readFileSync(ini, "utf-8"), world, { ...tables, rules: { ...tables.rules, ...rules65 } }, { seed: Number(seed) });
  const g = r.decisions?.gives ?? [];
  console.log(`seed ${seed}: ${r.outcome} ${r.message ?? ""} in ${Math.round(performance.now() - t0)} ms, ${g.length} gives; notes ${r.notes.length}`);
  console.log(JSON.stringify(g.slice(0, 8)), JSON.stringify(g.filter(([k]) => !/^[0-9a-f]{16}$/.test(k)).slice(0, 40)));
  console.log("files:", Object.keys(r.files ?? {}).join(","));
}
