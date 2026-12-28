// @way2-check suite=rules needs=none seconds=1 why="the streams (shops, entrances, stamps) give Python's own outputs for every fixture case"
// The check in Node.js 22.7 or newer: node --experimental-transform-types streams/test/node.ts [more fixture.json...]

import { readFileSync } from "node:fs";
import { checkAll } from "./check.ts";

const files = [new URL("./fixture.json", import.meta.url), ...process.argv.slice(2)];
let bad = 0;
for (const file of files) {
  const res = checkAll(JSON.parse(readFileSync(file, "utf8")));
  console.log(`${file}: ${res.compared} compared, ${res.bad.length ? "DIFFERENT" : "all the same"}`, res.by);
  for (const b of res.bad) console.log("  " + b);
  bad += res.bad.length;
}
process.exit(bad ? 1 : 0);
