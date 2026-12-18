// The differential check in Node 22.6+ (type stripping): node --experimental-strip-types rng/test/node.ts
// (Node 23.6+ needs no flag.) Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { checkAll, bench, type Fixture } from "./check.ts";

const fx = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8")) as Fixture;
const res = checkAll(fx);
console.log(`compared ${res.compared} outputs against Python ${fx.python}: ${res.bad.length ? "DIFFERENT" : "all the same"}`);
for (const b of res.bad) console.log("  " + b);
for (const [what, ms] of bench(() => performance.now())) console.log(`${what}: ${ms.toFixed(1)} ms`);
process.exit(res.bad.length ? 1 : 0);
