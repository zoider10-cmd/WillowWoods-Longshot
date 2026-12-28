// The Map tab's pictures on first use: whose is made first, what a seed being made waits for, and the one on show kept
// (bug 1216). The pictures are made up.
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { chosenSettings, presetRows, seedIdOf } from "../src/fixed.ts";
import { CAPTURE_FILE, KEEP, MENU_FILE, fieldFile } from "../src/mapload.ts";
import { FREE_FRAMES, seedJob, setFrameWait } from "../src/seedjobs.ts";
import { TRACKER_TITLE } from "../src/tracker.tsx";
import { madeSeed } from "./checks.test.ts";
import { leastOf } from "./least.ts";
import { addLessonFlows, madeFlags, pastCheck, raceFlow, rowsOpen } from "./main.test.ts";
import { bntx, bymlLE, voidBlock } from "./mapfiles.ts";
import { addRefGame, refWorld as world } from "./worldref.ts";
import { keepSeed } from "./seedinforce.ts";

/** A seed in force with a check in each of `areas`, their pictures in the game (`texels` a side), Link where none is, the
 *  tracker open on its Map tab */
async function opened(game: FakeGame, areas: string[], texels: number): Promise<void> {
  pictures(game, areas, texels);
  keepSeed(game, 778, () => {}, { "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "",
    "checks.txt": areas.map((a, i) => `${a}|Chest|${a}|CA|0 0 0|-|${(0xadd0 + i).toString(16).padStart(16, "0")}|TBox_Rupee_Green`).join("\n") });
  await game.start();
  game.enterMap("TestTown_Child", { age: "child" });
  await pastCheck(game);
  game.input.tapKey("F6");
  await game.frames(20);
  game.ui.change(game.ui.find({ kind: "Tabs" }), 1);
  await game.frames(2);
}
function pictures(game: FakeGame, areas: string[], texels: number): void {
  game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: areas.map((a) => ({ BancName: [`${a}_Child`, `${a}_Adult`], TextureName: [`${a}_Child_00`, `${a}_Adult_00`] })) }));
  game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: areas.map(() => ({ CameraPos: { X: 0, Y: 0, Z: 0 }, Height: 200 })) }));
  for (const a of areas) game.romfs.add(fieldFile(`${a}_Child_00`), bntx(texels, texels, (x, y) => ((x + y) % 7 === 0 ? voidBlock(150, 110, 60, 255) : voidBlock(60, 140, 70, 255))));
}
const show = async (game: FakeGame, row: number, frames = 2): Promise<void> => { game.ui.change(game.ui.find({ focusKey: "map:areas" }), row); await game.frames(frames); };
const decoded = (game: FakeGame): string[] => game.logs.flatMap((l) => /^map pictures: (\w+): \S+ decoded/.exec(l.text)?.[1] ?? []);
const open = (game: FakeGame): boolean => game.ui.windows().some((w) => w.open && w.title === TRACKER_TITLE);

export default {
  "map first: the picture of the area on show is made before those of the areas passed on the way (bug 1216)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const areas = ["MadeA", "MadeB", "MadeC", "MadeD", "MadeE"];
      await opened(game, areas, 1000);
      const before = decoded(game);
      assert.ok(open(game) && before.length < 2, `made already: ${before.join(" ")}`);
      for (let k = 0; k < areas.length; k++) await show(game, k);
      const passed = decoded(game);   // (the one being made as he came to rest is made to its end)
      await game.waitFor(() => decoded(game).length === areas.length, 20000);
      const order = decoded(game).slice(passed.length);
      assert.ok(order.includes("MadeE") && order.indexOf("MadeE") <= 1, `at most the one being made before it: ${order.join(" ")}`);
    },
  },
  "map first: the picture of the area on show is not dropped as others are made in the background (bug 1216)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const areas = Array.from({ length: KEEP + 3 }, (_, i) => `Made${"ABCDEFGHIJKLMNOPQRS"[i]}`);
      await opened(game, areas, 64);
      await show(game, 0);
      await game.waitFor(() => decoded(game).length === areas.length, 20000);
      await game.frames(120);
      assert.deepEqual(game.logs.filter((l) => /^map pictures: MadeA: read from this PC's keep/.test(l.text)).map((l) => l.text), [], "never dropped and read again");
      assert.equal(decoded(game).filter((a) => a === "MadeA").length, 1, "nor made again");
    },
  },
  "map first: a seed waits for the job under way alone, then the picture on show, then the others in turn (bug 1216)": {
    fake: true, run: async (game, assert) => {
      setFrameWait(() => game.frames(1));
      await game.frames(1);
      const said: string[] = [];
      let done!: () => void, shown = "b";
      const file = "src/mapworker.ts", job = (name: string) => async (): Promise<void> => { said.push(name); };
      const picture = (name: string): Promise<void> => seedJob(file, job(name), () => (shown === name ? 1 : 0));
      const under = seedJob(file, () => new Promise<void>((resolve) => { said.push("under way"); done = resolve; }), () => 0);
      const rest = [picture("a"), picture("b"), picture("c"), picture("d"), seedJob(file, job("seed")), seedJob(file, job("page"))];
      await game.frames(5);
      assert.deepEqual(said, ["under way"]);
      shown = "c";   // (asked as the turn comes, not as the picture was asked for)
      done();
      await under;
      for (const r of rest) { void r; await game.frames(FREE_FRAMES + 3); }
      await Promise.all(rest);
      assert.deepEqual(said, ["under way", "seed", "page", "c", "a", "b", "d"]);
    },
  },
  "map first: a job whose rank can't be told is the last, and no job after it is kept from the lock (the review of bug 1216)": {
    fake: true, run: async (game, assert) => {
      setFrameWait(() => game.frames(1));
      await game.frames(1);
      const said: string[] = [], file = "src/mapworker.ts", job = (name: string) => async (): Promise<void> => { said.push(name); };
      let done!: () => void;
      const under = seedJob(file, () => new Promise<void>((resolve) => { done = resolve; }));
      const jobs = [seedJob(file, job("failing"), () => { throw new Error("no rank"); }), seedJob(file, job("picture"), () => 0), seedJob(file, job("seed"))];
      await game.frames(5);
      done();
      await under;
      for (let k = 0; k < 4; k++) await game.frames(FREE_FRAMES + 3);
      const late = seedJob(file, job("later seed"));
      await game.frames(FREE_FRAMES + 3);
      assert.deepEqual(said, ["seed", "picture", "failing", "later seed"]);
      await Promise.all([...jobs, late]);
    },
  },
  "map first: a seed asked for while pictures wait is made after the one under way, before the rest (the mod's own jobs; this PC's local data)": {
    fake: true, timeout: 300000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 31);
      const areas = [...new Map((kept.files["checks.txt"] ?? "").split("\n").filter(Boolean).map((l) => l.split("|")).map((c) => [c[0], c[2]])).values()];
      game.fresh();
      rowsOpen(game);
      // (the game's files again, as madeSeed gave them, for the second seed)
      game.romfs.add("GameData/GameDataList.Product.110.byml.zs", madeFlags());
      game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
      addRefGame(game);
      pictures(game, [...new Set(areas)], 1000);
      await game.start();
      game.enterMap("TestTown_Child", { age: "child" });
      await game.frames(120);
      game.input.tapKey("F6");
      await game.frames(20);
      game.ui.change(game.ui.find({ kind: "Tabs" }), 1);
      await game.frames(2);
      for (let k = 0; k < 9; k++) await show(game, k);
      const id = seedIdOf(32, chosenSettings((k) => presetRows(4)[k], false));
      // (read as they come: a session's log keeps its last lines alone)
      const order: string[] = [];
      let last = game.frame, asked = false;
      const jobs = (): string[] => {
        for (const l of game.logs) {
          if (l.frame <= last) continue;
          // (the paste waits a moment for more changes; then the seed is asked for: its settings are said)
          if (l.text.startsWith("settings stamp:")) { asked = true; order.length = 0; }
          const file = /^seed job: src\/(\w+)\.ts's worker stopped/.exec(l.text)?.[1];
          if (file) order.push(file);
        }
        last = game.frame;
        return order;
      };
      assert.ok(decoded(game).length < 4, `pictures wait: ${decoded(game).join(" ")}`);
      game.input.tapKey("F6");   // (no seed is made while the tracker holds the game)
      await game.frames(2);
      game.setSetting("seedIdPaste", id);
      await game.waitFor(() => jobs().some((j) => j !== "mapworker"), 20000);
      log.info(`[measure] the jobs from the seed asked: ${jobs().join(" ")}`);
      const at = jobs().findIndex((j) => j !== "mapworker");
      assert.ok(asked, "the seed is asked for");
      assert.ok(at <= 1, `one picture at most before the seed: ${jobs().join(" ")}`);
      await game.waitFor(() => jobs().filter((j) => j === "mapworker").length >= at + 3, 20000);   // (they were waiting)
    },
  },
  "map first: closed and opened at once, and with the tracker closed: the pictures go on, none is made twice (the review of bug 1216)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const areas = Array.from({ length: KEEP + 3 }, (_, i) => `Made${"ABCDEFGHIJKLMNOPQRS"[i]}`);
      await opened(game, areas, 64);
      await show(game, 0);
      const toggle = async (): Promise<void> => { game.input.tapKey("F6"); await game.frames(2); };
      for (let k = 0; k < 6; k++) await toggle();   // (open again, on the Map tab)
      assert.ok(open(game));
      await toggle();
      assert.ok(!open(game));
      await game.waitFor(() => decoded(game).length === areas.length, 20000);
      await game.frames(60);
      // (closed, the first one is let go like any other: shown again it is read from the keep, not made)
      await toggle();
      await game.waitFor(() => game.logs.some((l) => /^map pictures: MadeA: read from this PC's keep/.test(l.text)), 600);
      assert.deepEqual([...decoded(game)].sort(), areas, "each made once");
      assert.equal(game.logs.filter((l) => l.level === "error").length, 0);
    },
  },
  "map first: a picture of as many rectangles as the game's largest is made without a long frame, and its busiest slice is told once all of it is done (bug 1237)": {
    fake: true, timeout: 240000, run: async (game, assert) => {
      const AREAS = ["MadeB", "MadeC", "MadeD"], ALL = ["MadeA", ...AREAS];
      // (patches of 3 x 4 blocks, 12 colours: thousands of rectangles, as the game's own)
      const TINT = Array.from({ length: 12 }, (_, i) => voidBlock((i * 83) % 256, (i * 149) % 256, (i * 41) % 256, 255));
      game.romfs.add(MENU_FILE, bymlLE({ MapMenuParamArray: ALL.map((a) => ({ BancName: [`${a}_Child`, `${a}_Adult`], TextureName: [`${a}_Child_00`, `${a}_Adult_00`] })) }));
      game.romfs.add(CAPTURE_FILE, bymlLE({ MapCaptureParamArray: ALL.map(() => ({ CameraPos: { X: 0, Y: 0, Z: 0 }, Height: 200 })) }));
      const file = bntx(1400, 1010, (x, y) => TINT[(Math.imul(Math.floor(x / 3) * 73 + Math.floor(y / 4) * 179 + 7, 0x9e3779b1) >>> 20) % 12]);
      for (const a of ALL) game.romfs.add(fieldFile(`${a}_Child_00`), file);
      keepSeed(game, 778, () => {}, { "check_ways.txt": "", "spoiler.txt": "", "rando_hints.txt": "", "checks.txt": "Made|Chest|MadeA|CA|0 0 0|-|000000000000add0|TBox_Rupee_Green" });
      await game.start();
      game.enterMap("MadeA_Child", { age: "child" });
      await pastCheck(game);
      const line = (a: string, what: RegExp) => game.logs.find((l) => l.text.startsWith(`map pictures: ${a}: `) && what.test(l.text));
      const LIMIT = 5;   // (Longshot warns of a mod's frame of 5 ms)
      const scale = game.cpuScale, told: number[][] = [];
      await game.waitFor(() => !!line("MadeA", /: kept on this PC/), 20000);   // (the first is made among the start's own work)
      const { cost } = await leastOf("the longest frame while a large picture is made (ms)", { frame: LIMIT * scale }, async (run) => {
        const from = game.scriptTime.frames.length;
        await game.waitFor(() => !!line(AREAS[run], /: kept on this PC/), 20000);
        const made = line(AREAS[run], / decoded, /)!, near = line(AREAS[run], /: close-up /)!;
        const count = Number(/(\d+) rectangles, in/.exec(made.text)![1]) + Number(/cells, (\d+) rectangles/.exec(near.text)![1]);
        log.info(`[measure] ${count} rectangles: ${made.text}`);
        assert.ok(count > 6000, `${count} rectangles`);
        told.push([made.frame, line(AREAS[run], /: kept on this PC/)!.frame]);
        return { frame: Math.max(...game.scriptTime.frames.slice(from)) };
      });
      log.info(`[clock] the longest frame while a large picture is made: ${cost.frame.toFixed(2)} ms (limit ${(LIMIT * scale).toFixed(2)})`);
      if (game.optimized) assert.ok(cost.frame < LIMIT * scale, `[clock] the longest frame while a large picture is made: ${cost.frame.toFixed(2)} ms (limit ${(LIMIT * scale).toFixed(2)}, cpuScale ${scale.toFixed(2)})`);
      for (const [made, kept] of told) assert.equal(made, kept, "its busiest slice is said once the picture is kept");
    },
  },
} satisfies Tests;
