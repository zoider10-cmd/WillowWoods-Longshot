// The TypeScript half of tools/diff_drops.py: for each case folder (its options file), makeSeed's decisions made from the
// same options with the mod's local data (no giftsOut: Python's seed) and src/drops.ts dropsOf on them, written as
// ts-drops.json ({ skulls, looks, swaps: [id, own, gives], notes }). Made from the game: it stays in the case folder.
//
//   node --experimental-transform-types mod/tools/diff_drops.ts <case folder>...
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { OWNS, dropsOf } from "../src/drops.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const world = JSON.parse(readFileSync(join(HERE, "..", "data", "world.json"), "utf-8"));
const tables = JSON.parse(readFileSync(join(HERE, "..", "data", "tables.json"), "utf-8"));

for (const folder of process.argv.slice(2)) {
  const ini = readFileSync(join(folder, "hookshot_options.ini"), "utf-8");
  const out = makeSeed(ini, world, tables, { crlf: true });
  if (out.outcome !== "made" || !out.decisions) {
    writeFileSync(join(folder, "ts-drops.json"), JSON.stringify({ skulls: [], looks: [], swaps: [], notes: [`makeSeed: ${out.outcome}`] }));
    console.log(`${folder}: ${out.outcome}`);
    continue;
  }
  const f = dropsOf(tables.consts, world, out.decisions);
  writeFileSync(join(folder, "ts-drops.json"), JSON.stringify({ skulls: f.skulls, looks: f.looks,
    swaps: f.swaps.map(([h, own, item]) => [h, OWNS[own], item]), notes: f.notes }));
  console.log(`${folder}: ${f.skulls.length} skull placements, ${f.looks.length} looks, ${f.swaps.length} swaps, ${f.kinds.length} pick-ups`);
}
