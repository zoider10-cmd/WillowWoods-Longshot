// The rule tables for a test's own seeds (made in the test's runner, beside its game): data/rules65.json with the
// overworld variants the tests' settings read (src/rulefiles.ts). A runner may not read the mod's files itself
// (longshot/files: ContextError), so readTestVariants() has a worker read them (test/read.worker.ts, a seed job:
// src/seedjobs.ts) before a test makes its seeds. A seed whose settings read another variant stops at it, naming it:
// add it to TEST_VARIANTS.

import { variantPath, withVariants, type SplitRules } from "../src/rulefiles.ts";
import { ask, seedJob } from "../src/seedjobs.ts";
import type { PlacementRules } from "../src/pipe.ts";
import split65 from "../data/rules65.json" with { type: "json" };

/** The variants read: the cut's settings' (cutSettings(): the forest and the Deku Tree open, Zelda's gate, the door by
 *  the Song of Time), and the table of an adult with the Master Sword found, which the adult's own rules are joined with
 *  (logic/src/needs.ts). */
export const TEST_VARIANTS = ["open,zelda,s", "open,zelda,1,ms"];

const read = new Map<string, unknown>();

/** Reads TEST_VARIANTS of placement 65 (once). */
export async function readTestVariants(): Promise<void> {
  const paths = TEST_VARIANTS.map((key) => variantPath(65, key)).filter((p) => !read.has(p));
  if (!split65 || !paths.length) return;
  await seedJob("test/read.worker.ts", async (w) => {
    for (const path of paths) {
      const r = await ask(w, { path });
      if (r.error) throw new Error(String(r.error));
      read.set(path, JSON.parse(String(r.text)));
    }
  });
}

/** Placement 65's rules (null: none on this PC, tools/make_local.ts), as worker.ts has them. */
export const rules65: PlacementRules | null = split65 && withVariants(65, split65 as unknown as SplitRules, (path) => {
  if (!read.has(path)) throw new Error(`test/rules.ts: ${path} is not read for the tests (TEST_VARIANTS, readTestVariants())`);
  return read.get(path);
});
