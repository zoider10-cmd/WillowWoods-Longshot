// @way2-check suite=rules needs=none seconds=1 why="the random generator gives CPython's own values for every fixture case"
// The differential check in Node.js 22.7 or newer: node --experimental-transform-types rng/test/node.ts
// Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { checkAll, bench, type Fixture } from "./check.ts";

const fx = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8")) as Fixture;
const res = checkAll(fx);
console.log(`compared ${res.compared} outputs against Python ${fx.python}: ${res.bad.length ? "DIFFERENT" : "all the same"}`);
for (const b of res.bad) console.log("  " + b);
for (const [what, ms] of bench(() => performance.now())) console.log(`${what}: ${ms.toFixed(1)} ms`);
process.exit(res.bad.length ? 1 : 0);
