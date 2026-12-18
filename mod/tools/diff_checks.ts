// The TypeScript half of tools/diff_checks.py: for each case folder (its options file, and the Python seed's folder
// mods/rando-seed as the frozen seed maker wrote it), makeSeed's small text files made from the same options with the
// mod's local data (no giftsOut: Python's seed), as a way2-dump/1 of maker "ts" holding their sizes and SHA-256s
// (ts-dump.json, for the harness's compare.py --files), and the Checks page's list read by src/checks.ts from Python's
// files (ts-checks.json) and from makeSeed's (ts-own-checks.json). Everything written is made from the game: it stays
// in the case folder, under %TEMP%.
//
//   node --experimental-transform-types mod/tools/diff_checks.ts <case folder>...
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { readChecks } from "../src/checks.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const world = JSON.parse(readFileSync(join(HERE, "..", "test", "local", "world.json"), "utf-8"));
const tables = JSON.parse(readFileSync(join(HERE, "..", "data", "tables.json"), "utf-8"));
// the files read by the page (checks.ts PAGE_FILES) and the other small text files makeSeed writes; pot_looks.txt is
// Python's alone (makeSeed writes none yet): read from Python's side only
const COMPARED = ["checks.txt", "check_after.txt", "check_ways.txt", "rando_hints.txt", "dungeon_items.txt", "dungeon_shelves.txt",
  "tracker.txt", "boss_doors.txt", "entrances.txt", "keyrings.txt", "start_items.txt", "skull_tiers.txt", "shelf_flags.txt",
  "new_game_flag.txt", "triforce.txt", "dungeon_words.txt", "spoiler.txt", "rando_stamp.txt"];
const READ = [...COMPARED, "pot_looks.txt"];

for (const folder of process.argv.slice(2)) {
  const ini = readFileSync(join(folder, "hookshot_options.ini"), "utf-8");
  const seedDir = join(folder, "mods", "rando-seed");
  const py: Record<string, string | null> = {};
  for (const name of READ) py[name] = existsSync(join(seedDir, name)) ? readFileSync(join(seedDir, name), "utf-8") : null;
  writeFileSync(join(folder, "ts-checks.json"), JSON.stringify(readChecks(py)));
  const t0 = performance.now();
  const out = makeSeed(ini, world, tables, { crlf: true });
  const ms = Math.round(performance.now() - t0);
  const files: Record<string, { size: number; sha256: string }> = {};
  for (const name of COMPARED) {
    const text = out.files?.[name];
    if (text === null || text === undefined) continue;
    const bytes = Buffer.from(text, "utf-8");
    files[name] = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  }
  const dump = { format: "way2-dump/1", maker: "ts", source: { placement: 64 }, args: null, exit: out.outcome === "made" ? 0 : out.message ?? out.outcome,
    seconds: ms / 1000, runs: [{ go: "main", seed_try: out.tries ?? 0, exit: 0, stages: [] }], final_run: 0, final: null, files };
  writeFileSync(join(folder, "ts-dump.json"), JSON.stringify(dump));
  // (makeSeed's own files, with Python's pot_looks.txt: it names the pots' own actors, a game file's, not ported)
  writeFileSync(join(folder, "ts-own-checks.json"), JSON.stringify(out.files ? readChecks({ ...out.files, "pot_looks.txt": py["pot_looks.txt"] }) : null));
  console.log(`${folder}: ${out.outcome} in ${ms} ms, ${Object.keys(files).length} files`);
}
