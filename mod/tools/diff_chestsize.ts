import { NEW_PLACEMENT } from "../src/placement.ts";
// The TypeScript half of tools/diff_chestsize.py: for each case folder (its options file), makeSeed's decisions made
// from the same options on the current placement with the mod's local data (no giftsOut: Python's seed), and src/chestsize.ts
// kindsOf on them: ts-sizes.json ([file, hash, the actor it becomes]). Made from the game: it stays in the case folder.
//
//   node --experimental-transform-types mod/tools/diff_chestsize.ts <case folder>...
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { kindsOf } from "../src/chestsize.ts";
import { withVariants, type SplitRules } from "../src/rulefiles.ts";
import { tablesAt, type LocalData } from "../src/pipe.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const world = JSON.parse(readFileSync(join(HERE, "..", "test", "local", "world.json"), "utf-8"));
// Table format and seed placement are independent.
const data = { world, tables: JSON.parse(readFileSync(join(HERE, "..", "data", "tables.json"), "utf-8")), placement: 65,
  rules: withVariants(65, JSON.parse(readFileSync(join(HERE, "..", "data", "rules65.json"), "utf-8")) as SplitRules,
    (path) => JSON.parse(readFileSync(join(HERE, "..", path), "utf-8"))) } as LocalData;
const tables = tablesAt(data, NEW_PLACEMENT);

for (const folder of process.argv.slice(2)) {
  const ini = readFileSync(join(folder, "hookshot_options.ini"), "utf-8");
  const out = makeSeed(ini, world, tables, { crlf: true, placement: NEW_PLACEMENT });
  if (out.outcome !== "made" || !out.decisions || !out.progression) {
    writeFileSync(join(folder, "ts-sizes.json"), JSON.stringify({ sizes: [], notes: [`makeSeed: ${out.outcome} ${out.message ?? ""}`] }));
    console.log(`${folder}: ${out.outcome}`);
    continue;
  }
  const kinds = kindsOf(world, out.decisions.gives, new Set(out.progression), { placement: NEW_PLACEMENT, keyrings: !!out.front?.a.keyrings });
  const sizes = [...kinds].map(([k, kind]) => [...k.split("|"), kind]);
  writeFileSync(join(folder, "ts-sizes.json"), JSON.stringify({ sizes, notes: [] }));
  console.log(`${folder}: ${sizes.length} chest placements resized`);
}
