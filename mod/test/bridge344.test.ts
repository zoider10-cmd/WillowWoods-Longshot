import type { Tests } from "longshot/testing";
import { readChecks } from "../src/checks.ts";
import { inLogic } from "../src/rules.ts";

export default {
  "Bug 344: Open Forest frees only Saria's bridge gift on saved seeds": (_game, assert) => {
    const bridge = "07db33e50254c859";
    const empty = { count: () => 0, keys: () => ({ got: 0, all: 1 }) };
    for (const flags of ["11", "01", "10", ""]) {
      const checks = readChecks({
        "rando_stamp.txt": "placement 66 seed 9" + (flags ? " open " + flags + " flags" : ""),
        "checks.txt": [
          "Kokiri Forest|Saria's gift, on the bridge|KokiriForest|C|-115 114 -38|SL,BB,GB,SO,FO|" + bridge,
          "Sacred Forest Meadow|Saria's lesson|SacredForestMeadow|C|1 2 3|SL,FO|" + "0123456789abcdef",
        ].join("\n"),
      });
      const states = checks.map(c => inLogic(c.rule, c.after, empty, new Set()).state);
      assert.deepEqual(states, [flags.endsWith("1") ? "in" : "out", "out"], "forest flags " + flags);
    }
  },
} satisfies Tests;
