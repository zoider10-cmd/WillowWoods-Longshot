// @way2-check suite=manual needs=args why="a seed made over several calls is the seed of one call; takes a data folder, an options file and seeds: run it after a change to the worker's deadline or resume"
// makeSeed cut over calls (Way 2's worker: 10 s a message) gives the seed of one call: each seed made once whole, then
// again with place()'s deadline a few ms after each call starts, going on from each "slow" outcome's resume until made.
//
//   node --experimental-transform-types pipeline/test/resume.ts <mod/local (world.json, tables.json: mod/tools/make_local.ts)> <options.ini> <seed[:firstTry[:failed tries of arrangement 0[,of 1...]]]>...
//
// The data holds the game's ids: it stays on this PC.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { makeSeed, type Resume } from "../src/seed.ts";

const [dataPath, ini, ...cases] = process.argv.slice(2);
const data = { world: JSON.parse(readFileSync(join(dataPath, "world.json"), "utf-8")), tables: JSON.parse(readFileSync(join(dataPath, "tables.json"), "utf-8")) } as any;
const text = readFileSync(ini, "utf-8");
let bad = 0;
for (const c of cases) {
  const [seedText, firstText, failText] = c.split(":");
  const seed = Number(seedText), first = Number(firstText || 0);
  const failTries = Object.fromEntries((failText ?? "").split(",").filter(Boolean).map((n, k) => [first + k, Number(n)]));
  const opts = { seed, crlf: false, failTries, ...(first ? { firstTry: first } : {}) };
  const whole = makeSeed(text, data.world, data.tables, opts);
  let resume: Resume | undefined, calls = 0, out;
  for (;;) {
    calls++;
    out = makeSeed(text, data.world, data.tables, { ...opts, deadline: Date.now() + 5, resume });
    if (out.outcome !== "slow") break;
    resume = out.resume;
  }
  const same = JSON.stringify(out.decisions) === JSON.stringify(whole.decisions) && JSON.stringify(out.files) === JSON.stringify(whole.files) &&
    out.tries === whole.tries && JSON.stringify(out.retries) === JSON.stringify(whole.retries);
  if (!same) bad++;
  console.log(`seed ${c}: ${whole.outcome} arrangement ${whole.tries} (${whole.retries.length} retried); cut into ${calls} calls: ${out.outcome}, ${same ? "SAME" : "DIFFERENT"}`);
}
process.exit(bad ? 1 : 0);
