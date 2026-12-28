// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: hints/test/run_quickjs.py; history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65"
// The differential check in Longshot's own engine (QuickJS), as `mod test` runs it. run_quickjs.py puts this file in a
// throwaway mod beside rng/, streams/, logic/ and hints/, with one dump of export_hints.py as a module, and runs it.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { checkDump } from "../hints/test/check.ts";
import fixture from "../hints/test/fixture.ts";

export default {
  "the after-place decisions give Python's for this seed": {
    fake: true, run: async (_game, assert) => {
      const [name, consts, dump] = fixture as [string, Record<string, unknown>, any];
      const res = checkDump(consts, dump);
      log.info(`[hints] ${name}: compared ${res.compared}: ${res.bad.length ? "DIFFERENT" : "all the same"} ${JSON.stringify(res.by)} ms ${JSON.stringify(Object.fromEntries(Object.entries(res.ms).map(([k, v]) => [k, Math.round(v * 10) / 10])))}`);
      for (const b of res.bad.slice(0, 20)) log.info(`[hints] ${b}`);
      assert.deepEqual(res.bad, []);
      assert.ok(res.compared > 0);
    },
  },
} satisfies Tests;
