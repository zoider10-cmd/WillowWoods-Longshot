// @way2-check suite=manual needs=longshot why="runs in Longshot's own engine: hints/test/run_quickjs.py --files; history: the port's proof against the frozen Python seed maker, which stopped being the reference at placement 65"
// The text files' differential check in Longshot's QuickJS, as `mod test` runs it (run_quickjs.py --files puts it in a
// throwaway mod with one dump of export_files.py as a module).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { checkFiles } from "../hints/test/files_check.ts";
import fixture from "../hints/test/fixture.ts";

export default {
  "the text files are Python's, byte for byte, for this seed": {
    fake: true, run: async (_game, assert) => {
      const [name, consts, dump] = fixture as [string, Record<string, unknown>, any];
      const res = checkFiles(consts, dump);
      log.info(`[files] ${name}: ${res.compared} files the same (${res.bytes} bytes)${res.bad.length ? ", DIFFERENT: " + res.bad.length : ""} in ${Math.round(res.ms)} ms`);
      for (const b of res.bad.slice(0, 30)) log.info(`[files] ${b.slice(0, 600)}`);
      assert.deepEqual(res.bad, []);
      assert.ok(res.compared > 10);
    },
  },
} satisfies Tests;
