// The check list is read in steps, one a frame, which were each a one-shot timer's call (checkspage.tsx preparePage). Longshot cuts a
// step that passes the 50 ms of its frame, and a timer whose call was cut or skipped never comes again: the list stayed
// empty for the whole session, so the Tracker was empty and no character's dungeon key or Triforce Piece was counted
// (four of the five cuts in the logs of 854 starts).
// Here a step is lost as such a call is: the timer says it was called, and nothing ran. The page is this test's own copy.

import type { FakeGame, Tests } from "longshot/testing";
import { preparePage, setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import type { PageFiles } from "../src/checks.ts";

const id = (n: number): string => n.toString(16).padStart(16, "0");
/** A made-up seed's page of `n` checks, long enough to be read in steps. */
function page(area: string, n = 700): PageFiles {
  const rows = Array.from({ length: n }, (_, i) => `${area}|Pot #${i + 1}|TestForest|C|${i}.0 2.0 3.0|-|${id(0xa000 + i)}|TBox_Rupee_Red`);
  return { "checks.txt": `${rows.join("\n")}\n#${"x".repeat(60000)}`, "check_after.txt": "", "check_ways.txt": "", "dungeon_items.txt": "",
    "dungeon_shelves.txt": null, "shelf_flags.txt": "", "spoiler.txt": "Seed 1\n\nTest\n  a: b\n", "rando_stamp.txt": "", "start_items.txt": "",
    "rando_hints.txt": null } as unknown as PageFiles;
}
/** One step a frame, those `lost` says left out (by the step's number from 1); what was asked, and when. */
function timers(lost: (n: number) => boolean) {
  const queue: (() => void)[] = [], lostAt: number[] = [];
  let asked = 0, frame = 0;
  return {
    defer: (step: () => void): void => { asked++; queue.push(step); },
    asked: () => asked, lostAt,
    async run(game: FakeGame, frames: number): Promise<void> {
      for (let k = 0; k < frames; k++, frame++) {
        for (const step of queue.splice(0)) { if (lost(asked)) lostAt.push(frame); else step(); }
        await game.frames(1);
      }
    },
  };
}
const begin = async (game: FakeGame): Promise<void> => { await game.start(); setFiles({} as PageFiles); startChecks(null, "", "", null, null); };

export default {
  "the check list: a step cut by Longshot is asked again, whichever it is, and the list comes whole": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await begin(game);
      const whole = timers(() => false);
      preparePage(page("Whole"), undefined, whole.defer);
      await whole.run(game, 60);
      const want = tracked.all().length, steps = whole.asked();
      assert.equal(want, 700);
      assert.ok(steps > 10, `${steps} steps`);
      for (let k = 1; k <= steps; k++) {
        setFiles({} as PageFiles);
        assert.equal(tracked.all().length, 0);
        let told = 0;
        const t = timers((n) => n === k);
        preparePage(page(`Cut ${k}`), () => { told++; }, t.defer);
        await t.run(game, 120);
        assert.equal(t.lostAt.length, 1, `step ${k} lost once`);
        assert.equal(tracked.all().length, want, `step ${k} of ${steps} cut: the list is there two seconds later`);
        assert.equal(tracked.all()[0].area, `Cut ${k}`);
        assert.equal(new Set(tracked.all().map((c) => c.id)).size, want, `step ${k}: no check twice`);
        assert.equal(told, 1, `step ${k}: told once that the list is there`);
      }
    },
  },
  "the check list: a step that throws once is asked again, and no throw reaches Longshot": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game);
      const files = page("Thrown"), text = files["check_ways.txt"];
      let reads = 0;
      Object.defineProperty(files, "check_ways.txt", { get: () => { if (++reads === 1) throw new Error("cut here"); return text; } });
      const t = timers(() => false), faults = game.faults.length;
      preparePage(files, undefined, t.defer);
      await t.run(game, 120);
      assert.equal(tracked.all().length, 700);
      assert.equal(game.faults.length, faults);
    },
  },
  "the check list: a step cut each time is asked a few times only, never three in a minute (Longshot stops the mod for that), and the log says plainly that there is none": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      await begin(game);
      const lines: string[] = [];
      const t = timers(() => true);
      preparePage(page("Never"), undefined, t.defer, (line) => lines.push(line));
      await t.run(game, 12000);
      assert.equal(tracked.all().length, 0);
      assert.ok(t.lostAt.length >= 3 && t.lostAt.length <= 5, `asked ${t.lostAt.length} times`);
      for (let k = 2; k < t.lostAt.length; k++)
        assert.ok(t.lostAt[k] - t.lostAt[k - 2] > 3600, `three cuts in ${t.lostAt[k] - t.lostAt[k - 2]} frames: ${t.lostAt.join(", ")}`);
      assert.equal(lines.filter((l) => /asked again/.test(l)).length, t.lostAt.length - 1, lines.join("\n"));
      assert.equal(lines.filter((l) => /NO CHECK LIST THIS SESSION/.test(l)).length, 1, lines.join("\n"));
    },
  },
  "the check list: a list given up or cut never comes back over a newer seed's": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game);
      const t = timers((n) => n === 4);
      preparePage(page("Old"), undefined, t.defer);
      await t.run(game, 6);
      setFiles(page("New", 20));
      await t.run(game, 200);
      assert.equal(tracked.all()[0].area, "New");
      assert.equal(tracked.all().length, 20);
    },
  },
  "the check list: read by the page's own frames, one step each, with no timer": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game);
      let told = 0;
      preparePage(page("Frames"), () => { told++; });
      await game.frames(10);
      assert.equal(tracked.all().length, 0, "no list in part");
      await game.frames(6);
      assert.equal(tracked.all().length, 700);
      assert.equal(told, 1);
    },
  },
  "the check list: with no step cut nothing is asked twice and nothing more is said": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game);
      const lines: string[] = [];
      const t = timers(() => false);
      preparePage(page("Plain"), undefined, t.defer, (line) => lines.push(line));
      await t.run(game, 300);
      assert.equal(t.asked(), 14, "the steps it always was");
      assert.equal(tracked.all().length, 700);
      assert.deepEqual(lines, []);
    },
  },
} satisfies Tests;
