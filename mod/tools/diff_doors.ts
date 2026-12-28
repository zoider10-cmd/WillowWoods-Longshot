// The TypeScript half of tools/diff_doors.py: for each case folder (its options file), makeSeed's doors and bosses from
// the same options with the mod's local data (no giftsOut: Python's seed), and the plan src/doors.ts makes of them from
// the game's facts (`facts` folder: the placements as read.placements gives them, the two flows' bytes), written as
// ts-doors.json. Everything written is made from the game: it stays in the case folder, under %TEMP%.
//
//   node --experimental-transform-types mod/tools/diff_doors.ts <facts folder> <case folder>...
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { doorsSeed } from "../src/pipe.ts";
import { doorStartFlags, doorsPlan, expandDoors } from "../src/doors.ts";
import { readFlow } from "../src/evflread.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const world = JSON.parse(readFileSync(join(HERE, "..", "test", "local", "world.json"), "utf-8"));
const tables = JSON.parse(readFileSync(join(HERE, "..", "data", "tables.json"), "utf-8"));
const [factsDir, ...folders] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(join(factsDir, "facts.json"), "utf-8"));
const flow = (n: string) => { const b = readFileSync(join(factsDir, n)); return readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const bossFlow = flow("boss_from.bfevfl"), jabuFlow = flow("jabu.bfevfl"), warpFlow = flow("warp.bfevfl");

for (const folder of folders) {
  const ini = readFileSync(join(folder, "hookshot_options.ini"), "utf-8");
  const t0 = performance.now();
  try {
    const out = makeSeed(ini, world, tables, { crlf: true });
    if (out.outcome !== "made") throw new Error(`makeSeed: ${out.outcome} ${out.message ?? ""}`);
    const ds = doorsSeed(out, tables.consts);
    const part = doorsPlan(ds, { places: facts.places, bossFlow, warpFlow, jabuFlow, templateHasSubFlows: facts.templateHasSubFlows }, ":RaceOn");
    const dr = part ? expandDoors(part) : null, size = part ? JSON.stringify(part).length : 0;
    writeFileSync(join(folder, "ts-doors.json"), JSON.stringify({ dr, size, start: doorStartFlags(ds) }));
    console.log(`${folder}: ${dr ? `${dr.dm.length} doors, ${dr.bm.length} boss rooms, ${dr.p.length} placements, the plan's part ${size} bytes (made whole ${JSON.stringify(dr).length})` : "nothing moved"} in ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    writeFileSync(join(folder, "ts-doors.json"), JSON.stringify({ error: e instanceof Error ? `${e.message}\n${e.stack}` : String(e) }));
    console.log(`${folder}: ${e}`);
  }
}
