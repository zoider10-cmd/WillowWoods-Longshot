// The run-time world in the real game, against this PC's reference (C1; `mod test --game`, a start with no seed stored).
// The reference is test/local/world.json: export_seed.py --world's file slimmed by make_local.ts, what this PC's seeds
// were made from until now (made from the game: git-ignored, never shipped). Three checks, each said in the log:
//   1. the entry read the game's maps and kept a world whose hash is the reference world's (every field of every map
//      file, the stones' labels, the lesson names: src/worldparts.ts);
//   2. this runner reads the game's maps itself, by the same reader, and compares the world field by field with the
//      reference (test/worldcmp.ts): each difference is named;
//   3. the seed the entry made from the run-time world has the gives a worker of the runner's own makes from the
//      reference world, for the same seed number and settings.
// At a start with a seed in force the maps are served with the seed's changes, and nothing is compared.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import KEYS from "../data/worldkeys.json" with { type: "json" };
import { cutSettings, fnv1a } from "../src/fixed.ts";
import { giftsFor } from "../src/gifts.ts";
import { NEW_PLACEMENT, workerFile } from "../src/maker.ts";
import { ask, seedJob, setFrameWait } from "../src/seedjobs.ts";
import type { WorldKeys } from "../src/worldread.ts";
import { cutOverFrames, readAndCompare } from "./worldgame.ts";
import { refWorld } from "./worldref.ts";

const said = (s: string): void => log.info(`[world] ${s}`);

export default {
  "real game: the world read at run time is this PC's reference world, field by field, and makes the same seed": {
    game: true, timeout: 36000, run: async (game, assert) => {
      if (!refWorld || !KEYS) game.skip("no reference world on this PC (test/local/world.json: tools/make_local.ts)");
      const texts = (start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
      await game.waitFor(() => texts("new seed:").length > 0 || texts("no seed:").length > 0 || texts("check:").length > 0 || texts("world: to be read again").length > 0, 18000);
      if (texts("check:").length) game.skip("a seed is in force at this start: the maps are served with its changes (the world is read at a start with none)");
      if (texts("world: to be read again").length) game.skip("the stored seed was put away: the maps are read at the next start");
      assert.deepEqual(texts("no seed:"), []);
      for (const l of [...texts("world:"), ...texts("new seed:")]) said(`the entry: ${l}`);
      // 1. the entry's kept world, by its hash
      const ref = await cutOverFrames(game, refWorld!);   // (over frames: cut whole in one, it ran past the runner's 50 ms)
      const want = ref.head;
      const read = texts("world: read from the game")[0] ?? "";
      const kept = texts("world: kept for this game")[0] ?? "";
      const entryHash = /hash ([0-9a-f]{8})/.exec(read || kept)?.[1] ?? "";
      said(`1. the entry's world: hash ${entryHash || "(none)"}${read ? " (read at this start)" : " (kept from an earlier start)"}; the reference world's: ${want.hash} (${want.files} map files, ${want.actors} actors)`);
      // 2. the runner's own read, field by field
      const t0 = Date.now();
      const here = await readAndCompare(game, refWorld!, KEYS as WorldKeys);
      const stats = here.stats;
      said(`2. read here: ${stats.files} map files, ${stats.actors} actors kept, ${(stats.bytes / 1e6).toFixed(1)} MB decoded, ${Date.now() - t0} ms over ${stats.waits} frames ` +
        `(busiest slice ${stats.maxSliceMs.toFixed(1)} ms, ${stats.maxAt}); hash ${here.head.hash}`);
      for (const line of here.lines) said(`2. ${line}`);
      // 3. the seed: the entry's (from the run-time world) and a worker's from the reference world
      const seedLine = texts("new seed:")[0] ?? "";
      const seed = Number(/^new seed: (\d+)/.exec(seedLine)?.[1] ?? NaN);
      const entryGives = /gives ([0-9a-f]{8})/.exec(seedLine)?.[1] ?? "";
      let refGives = "";
      // (the real maker's seed, by the entry's own line: a runner may not read the settings, ContextError in the game, rw2)
      if (/^new seed: \d+ \(makeSeed/.test(seedLine) && Number.isFinite(seed)) {
        setFrameWait(() => game.frames(1));
        const gifts = giftsFor(cutSettings()).map((g) => ({ key: g.key, item: g.item }));
        const r = await seedJob(workerFile(NEW_PLACEMENT), async (w) => {
          const part = async (m: unknown): Promise<void> => { const a = await ask(w, m); if (a.error) throw new Error(String(a.error)); };
          const { head, parts } = ref;
          await part({ world: { head } });
          for (let i = 0; i < parts.length; i++) await part({ world: { i, files: parts[i] } });
          let answer = await ask(w, { seed, settings: cutSettings(), placement: NEW_PLACEMENT, standIn: false, chests: [], gifts });
          for (let calls = 1; answer.slow && calls < 40; calls++) answer = await ask(w, { seed, settings: cutSettings(), placement: NEW_PLACEMENT, standIn: false, chests: [], gifts, resume: answer.slow });
          return answer;
        });
        if (r.error) throw new Error(`the reference world's seed: ${String(r.error)}`);
        refGives = fnv1a(JSON.stringify(r.gives));
        said(`3. seed ${seed}: the entry's gives ${entryGives || "(none)"} (${(/, (\d+) chest changes/.exec(seedLine) ?? [])[1] ?? "?"} chest changes); from the reference world ${refGives} (${(r.gives as unknown[]).length} gives)`);
      } else said("3. not compared (the stand-in maker, or no seed made)");
      assert.equal(entryHash, want.hash, "the entry's world is the reference world");
      assert.ok(here.same, here.lines.slice(0, 6).join("; "));
      assert.equal(here.head.hash, want.hash);
      if (refGives) assert.equal(entryGives, refGives, "the same seed from both worlds");
      said("SAME: the run-time world is the reference world, and the seed is the same");
    },
  },
} satisfies Tests;
