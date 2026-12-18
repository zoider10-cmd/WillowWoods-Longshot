// The check in Node 22.6+ (type stripping): node --experimental-strip-types streams/test/node.ts [more fixture.json...]
// Not run on this PC (no Node); QuickJS is the check that counts (run_quickjs.py).

import { readFileSync } from "node:fs";
import { checkAll } from "./check.ts";

const files = [new URL("./fixture.json", import.meta.url).pathname, ...process.argv.slice(2)];
let bad = 0;
for (const file of files) {
  const res = checkAll(JSON.parse(readFileSync(file, "utf8")));
  console.log(`${file}: ${res.compared} compared, ${res.bad.length ? "DIFFERENT" : "all the same"}`, res.by);
  for (const b of res.bad) console.log("  " + b);
  bad += res.bad.length;
}
process.exit(bad ? 1 : 0);
