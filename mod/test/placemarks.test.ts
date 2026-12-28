// The done marks' sweep (checkspage.tsx step) asks the game for many places in one call (flags.placements), never one
// at a time: Longshot remembers where it found a place for the last 64 only, and the sweep goes round more, so each
// question alone walked the game's whole list of 11,657 places (share/code-handbook 07, fault 1). The answers are the
// ones flags.placement gives, each check's still read once a round, at its turn or before it.
//
// The page is this test's own copy of the module (as logicpass.test.ts runs it), given a made seed's files. The places
// are checked before the page has its checks, so no `checked` event marks them: only the sweep can.

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { madeSeed } from "./checks.test.ts";
import { refWorld as world } from "./worldref.ts";
import { chestFlag, isGift, readChecks, type Check, type PageFiles } from "../src/checks.ts";
import { isPotCheck } from "../src/pots.ts";
import { isDone, setFiles, startChecks, tracked } from "../src/checkspage.tsx";

/** The checks no flag of their own tells: the save's mark of their place does. */
const byPlace = (cs: readonly Check[]): Check[] =>
  cs.filter((c) => !c.pedestal && !isPotCheck(c) && !c.shelf && !(isGift(c) && c.gift) && chestFlag(c) === null);
const round = (cs: readonly Check[]): number => Math.ceil(cs.length / 8) + 2;
/** The page's files with some checks' ids changed. */
const withIds = (files: PageFiles, ids: ReadonlyMap<string, string>): PageFiles => ({ ...files,
  "checks.txt": files["checks.txt"]!.split("\n").map((row) => { const f = row.split("|"); if (ids.has(f[6])) f[6] = ids.get(f[6])!; return f.join("|"); }).join("\n") });

/** A seed made, every third of its places checked in the save, and the page's frame work on with no checks yet. */
async function page(game: FakeGame): Promise<{ files: PageFiles; places: Check[]; checked: Set<string> }> {
  const { files } = await madeSeed(game, 11);
  const places = byPlace(readChecks(files));
  const checked = new Set(places.filter((_, i) => i % 3 === 0).map((c) => c.id));
  for (const id of checked) game.checkPlace(id);
  await game.frames(3);
  startChecks(null, "", "", null, null);
  return { files, places, checked };
}
const marked = (places: readonly Check[]): string[] => places.filter((c) => tracked.isDone(c.id)).map((c) => c.id).sort();

export default {
  "done marks: the sweep never asks for one place at a time (a Longshot without that question still marks every place)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const { files, places, checked } = await page(game);
      assert.ok(places.length > 64, `${places.length} places: more than Longshot remembers`);
      game.removeFeature("game.flags.placement");
      setFiles(files);
      assert.deepEqual(marked(places), [], "no mark before the sweep");
      await game.frames(round(tracked.all()));
      assert.deepEqual(marked(places), [...checked].sort(), "one round of the sweep marks the places the save has");
    },
  },
  "done marks: a round of the sweep gives every check the answer it has asked alone, a place the game does not know with them": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const { files, places, checked } = await page(game);
      const plain = places.filter((c) => !checked.has(c.id));
      // (a row whose id is no place's 16 digits never becomes a check, checks.ts checkSteps: none can spoil the question)
      setFiles(withIds(files, new Map([[plain[1].id, "00000000deadbeef"], [plain[2].id, "no id of a place"]])));
      assert.ok(tracked.all().some((c) => c.id === "00000000deadbeef"), "the page has the check the game does not know");
      assert.ok(tracked.all().every((c) => c.id !== "no id of a place"), "a row with no id is no check");
      const faults = game.faults.length;
      for (let r = 1; r <= 2; r++) {
        await game.frames(round(tracked.all()));
        for (const c of tracked.all()) assert.equal(tracked.isDone(c.id), isDone(c), `round ${r}: ${c.area}: ${c.name} (${c.id})`);
        assert.deepEqual(marked(places), [...checked].sort(), `round ${r}: the places the save has`);
      }
      assert.equal(game.faults.length, faults, "no fault");
      // (another page of fewer checks in the middle of a round: its own are read from the first)
      await game.frames(7);
      const few = { ...files, "checks.txt": files["checks.txt"]!.split("\n").filter((row, i) => row.startsWith("#") || i % 5 === 0).join("\n") };
      setFiles(few);
      const left = byPlace(tracked.all());
      assert.ok(left.length > 0 && left.length < places.length, `the smaller page: ${left.length} places`);
      await game.frames(round(tracked.all()));
      assert.deepEqual(marked(left), left.filter((c) => checked.has(c.id)).map((c) => c.id).sort(), "the smaller page's places");
    },
  },
  "done marks: a game that answers neither question leaves every place unmarked, and nothing breaks": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const { files, places, checked } = await page(game);
      const faults = game.faults.length;
      game.removeFeature("game.flags.placements");
      setFiles(files);
      await game.frames(round(tracked.all()));
      assert.deepEqual(marked(places), [...checked].sort(), "without the question for many, each is asked alone");
      game.removeFeature("game.flags.placement");
      setFiles(files);
      await game.frames(2 * round(tracked.all()));
      assert.deepEqual(marked(places), [], "nothing known: nothing marked");
      assert.equal(game.faults.length, faults, "no fault");
    },
  },
} satisfies Tests;
