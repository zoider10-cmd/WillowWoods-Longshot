// The check at the start of a session with a stored seed (src/main.ts check): until it has ended the seed is not in
// force, so it must not end without a word (bug 641), and nothing may be played beside it (bug 642). In the fake game,
// with `trust` (it applies no content, so the check's own verdict is passed over): only how the check ends is read here.
// The faults are the tests-only setting makeFault's: a map read refused, a read that is never answered, a step cut at
// Longshot's 50 ms (it waits for nothing and never goes on), a read that is late.

import { HELD_BY } from "./seedinforce.ts";
import type { Assert, FakeGame, Tests } from "longshot/testing";
import PREPARED from "../data/fixes.json" with { type: "json" };
import KEYS from "../data/worldkeys.json" with { type: "json" };
import { Ahead, BIG } from "../src/ahead.ts";
import { actorIndex } from "../src/drops.ts";
import { Byml, PLACED_STEP } from "../src/fixcheck.ts";
import { verifyCopies } from "../src/pouchcopies.ts";
import { rowsHeld, type RowOp } from "../src/rowcheck.ts";
import { SHIELD_FLOW } from "../src/scrubshield.ts";
import { toParts } from "../src/plan.ts";
import { slicer } from "../src/shops.ts";
import { DEAD_FRAMES, FAULT_WINDOW_MS, StartCheck, type Once } from "../src/startcheck.ts";
import log from "longshot/log";
import { FLAG_FILE, MAP_A, launcherPreset, madeFlags, plan, rowsOpen, setUp, texts } from "./main.test.ts";
import { addPreparedPouch, canServe, restartServed } from "./servedgame.ts";
import { arr, dict, leByml, str, u64 } from "./lebyml.ts";
import { mapBytes } from "./madegame.ts";
import { refWorld } from "./worldref.ts";
import type { WorldKeys } from "../src/worldread.ts";

const tail = (game: FakeGame): string => game.logs.map((l) => l.text.slice(0, 170)).filter((t) => !t.startsWith("map pictures:")).slice(-30).join("\n");
/** Play held for the check, and the hold of a check that could not end (the owner's words, 2026-12-23; written out here:
 *  the second says itself what to do). A seed that is really not whole keeps the words it had. */
const CHECKING = "Checking your seed. Play starts in a moment.";
const STOPPED = "The mod could not finish checking the seed at this start. Close the game and start it again.";
const NOT_WHOLE = "told the player: The seed is not in the game as it was made (chests ";
/** what the title's card and the notices say */
const shown = (game: FakeGame): string => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed).map((t) => game.ui.text(t.node)).join(" ");
/** In force: said by the first of the seed's modules started then. */
const inForce = (game: FakeGame): boolean => texts(game, "holders: ").length > 0;
const heldFor = (game: FakeGame): boolean => texts(game, "told the player: " + STOPPED).length + texts(game, NOT_WHOLE).length > 0;

/** The four that read the scenes back once the seed is in force, by the start of what each says, in main.ts's order. */
const SAID = ["scrub shields: ", "forest: ", "videos: ", "lessons: "];

/** the games whose seed is made: another start of one finds it stored */
const begun = new WeakSet<FakeGame>();
/** A seed made, then the second start with a fault in its check; in play at once, or left on the title. */
async function secondStart(game: FakeGame, assert: Assert, seed: number, fault: string, play = true, trust = true, open = false): Promise<void> {
  if (!begun.has(game)) {
    begun.add(game);
    setUp(game, seed);
    await game.start();
    game.enterMap(MAP_A);
    await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
  }
  assert.equal(plan(game)?.seed, seed, tail(game));
  game.fresh();
  if (open) { rowsOpen(game); game.romfs.add(FLAG_FILE, madeFlags()); }   // (the number changed in the game, and a seed made there)
  game.setSetting("makeFault", fault);
  game.setSetting("trust", trust);
  await game.frames(1);
  if (play) game.enterMap(MAP_A);
}
/** Frames until `done` says so, for `ms` of the clock at most (a read's time limit is the clock's; the frames run faster). */
async function until(game: FakeGame, done: () => boolean, ms = 20000): Promise<boolean> {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (done()) return true; await game.frames(2); }
  return done();
}
async function endsHeld(game: FakeGame, assert: Assert): Promise<void> {
  assert.ok(await until(game, () => heldFor(game), 8000), "the check's end is told\n" + tail(game));
  await game.frames(HELD_BY);
  assert.equal(texts(game, "told the player: " + STOPPED).length, 1, "in its words, which say what to do\n" + tail(game));
  assert.equal(texts(game, "told the player: ").filter((t) => /so play is held|as it was made/.test(t)).length, 0, "and no other's\n" + tail(game));
  assert.equal(inForce(game), false, "the seed is not in force");
  assert.equal(game.paused, true, "play is held\n" + tail(game));
}

/** The steps' runner with a made-up game: `cut(name)` ends the job that runs that step, as Longshot's 50 ms do (it never
 *  goes on and nothing is waited for); `frames` steps it, each frame's waits ended as main.ts ends them. */
function madeUp(run: (once: Once, g: ReturnType<typeof madeUp>) => Promise<void>) {
  const waits: (() => void)[] = [];
  const g = { now: 0, logs: [] as string[], gone: [] as string[], ran: [] as string[], faultAt: [] as number[],
    nextFrame: () => new Promise<void>((r) => { waits.push(r); }),
    cut: () => { g.faultAt.push(g.now); return new Promise<never>(() => {}); },
    check: null as unknown as StartCheck,
    frames: async (n: number, ms = 16) => {
      for (let k = 0; k < n; k++) { g.now += ms; g.check.frame(); for (const w of waits.splice(0)) w(); for (let j = 0; j < 20; j++) await Promise.resolve(); }
    } };
  g.check = new StartCheck({ now: () => g.now, waits: () => waits.length > 0, log: (t) => g.logs.push(t), later: () => g.nextFrame(), gaveUp: (w) => g.gone.push(w) });
  g.check.start((once) => run(once, g));
  return g;
}

/** Placements more than a file has, and the frames they take at least where each PLACED_STEP of them end in a look at the
 *  clock and each look waits a frame (makeFault "crawl"): the pieces counted, not timed, so a busy PC changes nothing.
 *  In one go they take none. (Hyrule Field's Adult has 4,184 moving things and 2,052 still ones in the game.) */
const CROWD = 8000, PIECES = Math.floor(CROWD / PLACED_STEP);
const FIELD = "Banc/HyruleField/HyruleField_Adult";
/** the script's longest frame since frame `from`, for the log alone */
const longest = (game: FakeGame, from: number): string => `the longest frame ${Math.max(...game.scriptTime.frames.slice(from)).toFixed(1)} ms`;

/** A Default seed made on the fake game with this PC's data, to be served at each start (servedgame.ts). */
async function servedSeed(game: FakeGame): Promise<void> {
  if (!canServe()) game.skip("no local data on this PC");
  setUp(game, 6150, false);
  launcherPreset(game, 4);
  for (const id of ["standIn", "trust"]) game.setSetting(id, false);
  addPreparedPouch(game);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 9000);
}
/** A start with that seed served: the check's verdict on it, and the frames it took. */
async function served(game: FakeGame, assert: Assert, fault: string, crowd: Record<string, number> = {}): Promise<{ verdict: string; frames: number }> {
  await restartServed(game, () => game.setSetting("makeFault", fault), crowd);
  const from = game.scriptTime.frames.length;
  game.enterMap(MAP_A);
  assert.ok(await until(game, () => texts(game, "seed 6150 not in force: ").length > 0, 30000), "the check ends\n" + tail(game));
  const frames = game.scriptTime.frames.length - from;
  log.info(`[measure] ${fault || "as it is"} ${JSON.stringify(crowd)}: ${frames} frames, ${longest(game, from)}`);
  // (each line once: a check that goes on after a cut says some again)
  return { frames, verdict: [...new Set([...texts(game, "seed 6150 not in force: "), ...texts(game, "check fixes: ").filter((t) => / of \d+ map placements| on all 18 maps$/.test(t))])].join("\n") };
}

export default {
  "Start check: a crowded map's placements are gone through a few at a time wherever the check reads them: the map's own, a fix's file and a night map; its verdict is the same (bug 791)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await servedSeed(game);
      const plain = await served(game, assert, "");
      // (the fake game is not given seven of the files, servedgame.ts: the verdict is that and nothing else)
      assert.match(plain.verdict, /flags as it says, map fixes (\d+) of \1, patched files \d+ of \d+\n/);
      assert.match(plain.verdict, /night Skulltula AI and original logic verified/);
      const lost: string[] = [];
      // (the ends of the three steps' names: the map's, the file's a fix changes, the night map's)
      for (const [step, file] of [["HyruleField_Adult", `${FIELD}_Dynamic.bcett.byml.zs`], ["HyruleField_Adult_Dynamic.bcett.byml.zs", `${FIELD}_Dynamic.bcett.byml.zs`],
        ["HyruleField_Adult_Static.bcett.byml.zs", `${FIELD}_Static.bcett.byml.zs`]]) {
        const few = await served(game, assert, `crawl ${step}`), many = await served(game, assert, `crawl ${step}`, { [file]: CROWD });
        assert.deepEqual([few.verdict, many.verdict], [plain.verdict, plain.verdict], `${step}: the crowd changes nothing of it`);
        // (some frames fewer allowed: the other steps' are the clock's)
        if (many.frames - few.frames < PIECES * 0.8) lost.push(`${step}: ${many.frames - few.frames} frames more for ${CROWD} placements more, ${PIECES} pieces`);
      }
      assert.deepEqual(lost, []);
    },
  },
  "Start check: each night map is a step of its own: one cut there is gone on with at that map, and the verdict is the same (bug 791)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await servedSeed(game);
      const plain = await served(game, assert, "");
      const cut = await served(game, assert, "stall night:HyruleField_Adult_Static 1");
      const said = texts(game, "start check: stopped at ");
      assert.equal(said.length, 1, tail(game));
      assert.ok(said[0].includes(`${FIELD}_Static.bcett.byml.zs (`), `the step cut: ${said[0]}`);
      assert.equal(cut.verdict, plain.verdict);
    },
  },
  "Start check steps: a step cut once is done again in half the share of a frame, the steps after it in the whole": {
    run: async (_game, assert) => {
      const shares: [string, number][] = [];
      let cut = 0;
      const g = madeUp(async (once, g) => { for (const name of ["a", "b", "c"]) await once(name, async () => { shares.push([name, g.check.share]); if (name === "b" && !cut++) await g.cut(); }); });
      await g.frames(DEAD_FRAMES * 3);
      assert.deepEqual(shares, [["a", 1], ["b", 1], ["b", 0.5], ["c", 1]]);
      assert.deepEqual([g.gone, g.check.running, g.check.share], [[], false, 1]);
    },
  },
  "The pouch table's rows are read in a frame of their own, after what the frame held already (bug 791)": {
    run: async (_game, assert) => {
      const order: string[] = [];
      const row = (key: string) => ({ key, value: () => "[]" });
      const got = await verifyCopies(() => { order.push("rows"); return [row("A"), row("B")]; }, [], 2, undefined, [], false, async () => { order.push("frame"); });
      assert.deepEqual([order, got], [["frame", "rows"], null]);
    },
  },
  "A crowded map file read over frames: the placements, their order and their positions are those of a read in one go, with a wait each few of them (a counting clock)": {
    run: async (_game, assert) => {
      const file = leByml(dict({ Actors: arr(...Array.from({ length: 1000 }, (_, i) => dict({ Gyaml: str(`Obj_${i % 7}`), ...(i % 50 === 9 ? {} : { Hash: u64((0xc0000000 + (i % 400 === 8 ? 8 : i)).toString(16).padStart(16, "0")) }) }))) }));
      const read = (): Byml => new Byml(file.slice().buffer);
      const whole = [...read().placements()], order = whole.map(([h]) => h);
      assert.equal(order.length, 978, "20 with no hash, 2 with a hash that was there");
      // (a clock that goes on by one each time it is looked at: the slicer waits every 8th look)
      let clock = 0, looks = 0, waits = 0;
      const work = slicer({ wait: async () => { waits++; }, now: () => clock++ }, 8);
      const step = async (): Promise<void> => { looks++; await work.step(); };
      assert.deepEqual([...await read().placementsSliced(step)], whole);
      assert.deepEqual([looks, waits > 2], [Math.floor(1000 / PLACED_STEP), true], `${waits} waits`);
      const b = read(), nodes = b.array(b.dict(b.root).get("Actors")!), at = await actorIndex(b as never, step);
      assert.deepEqual([...at.keys()], order);
      for (const [h, i] of at) assert.equal(b.value(b.dict(nodes[i]).get("Hash")!), h);
      assert.equal(at.get("00000000c0000008"), 808, "the last of a hash named again, as the read in one go kept it");
      assert.equal(looks, 2 * Math.floor(1000 / PLACED_STEP));
    },
  },
  "The seed's make: the Gold Skulltulas' places found in a crowded map file, a few of its placements at a time, are the same (bug 791)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      // (the Haunted Wasteland's file: of those with Gold Skulltulas, the fake game knows only this map's items' pouches)
      const file = "Banc/HountedWasteland/HountedWasteland_Adult_Static.bcett.byml.zs", field = refWorld?.files.find((f) => f.rel === file);
      if (!field || !KEYS || !canServe()) return game.skip("no local data on this PC");
      setUp(game, 6150, false);
      launcherPreset(game, 1);
      // (its one Gold Skulltula, pinned to the one pick-up this fake game can make: where a seed puts it moves with every new rule)
      game.setSetting("pins", "ceed596f17934971=Item_Sword_Master");
      game.setSetting("standIn", false);
      for (const id of ["noDoors", "noShops"]) game.setSetting(id, true);
      addPreparedPouch(game);
      game.romfs.add(file, mapBytes(field, KEYS as unknown as WorldKeys, { crowd: CROWD * 4 }));
      game.setSetting("makeFault", "crawl drops");
      await game.start();
      game.enterMap(MAP_A);
      await until(game, () => texts(game, "new seed:").length + texts(game, "no seed:").length > 0, 60000);
      assert.equal(texts(game, "new seed:").length, 1, tail(game));
      const made = plan(game)!, at = (made.dp?.s ?? []).filter((s) => made.F[s[0]] === file);
      assert.ok(at.length > 0, "Skulltulas of this file in the seed");
      for (const [, i, , , h] of at) assert.deepEqual([field.actors[i]?.g, field.actors[i]?.h], ["Enemy_Skulltula_Gold", h], `Actors/${i}`);
      // (the whole make is some 500 frames; the crowd's pieces alone are 1,000)
      const frames = game.scriptTime.frames.length;
      log.info(`[measure] the make, ${at.length} Skulltulas in the file: ${frames} frames, ${longest(game, 0)}`);
      assert.ok(frames > PIECES * 4, `${frames} frames for ${PIECES * 4} pieces`);
    },
  },
  "Start check steps: two steps cut once each both pass; no third cut could fall in one minute, and each step is done once": {
    run: async (_game, assert) => {
      const cuts = new Map([["b", 1], ["c", 1]]);
      const g = madeUp(async (once, g) => {
        for (const name of ["a", "b", "c", "d"]) assert.equal(await once(name, async () => {
          g.ran.push(name);
          await g.nextFrame();
          if (cuts.get(name)) { cuts.set(name, 0); await g.cut(); }
          return name + "!";
        }), name + "!");
      });
      await g.frames(DEAD_FRAMES * 4);
      assert.deepEqual(g.ran, ["a", "b", "b", "c"], "goes on at b at once; after c's cut it waits");
      await g.frames(Math.ceil(FAULT_WINDOW_MS / 16));
      assert.deepEqual(g.ran, ["a", "b", "b", "c", "c", "d"]);
      assert.deepEqual([g.gone, g.check.running, g.faultAt.length], [[], false, 2]);
    },
  },
  "Start check steps: a check cut a third time gives up, told, and its cuts are never three in a minute": {
    run: async (_game, assert) => {
      const cut = new Set<string>();
      const g = madeUp(async (once, g) => {
        for (const name of ["a", "b", "c", "d"]) await once(name, async () => { if (!cut.has(name)) { cut.add(name); await g.cut(); } });
      });
      await g.frames(6 * Math.ceil(FAULT_WINDOW_MS / 16));
      assert.deepEqual([g.gone.length, g.check.running, g.faultAt.length], [1, false, 3]);
      assert.match(g.gone[0], /^c stopped, the check's third time /);
      for (let k = 2; k < g.faultAt.length; k++) assert.ok(g.faultAt[k] - g.faultAt[k - 2] > 60000, `cuts at ${g.faultAt.join(", ")}`);
    },
  },
  "Start check steps: a step cut twice, and a cut in the last act, give up once, told": {
    run: async (_game, assert) => {
      const twice = madeUp(async (once, g) => { await once("a", () => 1); await once("b", () => g.cut()); });
      await twice.frames(DEAD_FRAMES * 10);
      assert.equal(twice.gone.length, 1);
      assert.match(twice.gone[0], /^b stopped twice /);
      assert.equal(twice.check.running, false);
      let acts = 0;
      const last = madeUp(async (once, g) => { await once("a", () => 1); g.check.end(); acts++; await g.cut(); });
      await last.frames(DEAD_FRAMES * 10);
      assert.deepEqual([last.gone.length, acts, last.check.running], [1, 1, false], "the last act is not done again");
    },
  },
  "Start check steps: a slow PC, one that slept and a late read are waited for, however long": {
    run: async (_game, assert) => {
      let answer = (): void => {};
      let asked = false;
      const g = madeUp(async (once, g) => {
        for (let k = 0; k < 20; k++) await once(`f${k}`, () => g.nextFrame());
        await once("read", async () => { let got = false; asked = true; answer = () => { got = true; }; while (!got) await g.nextFrame(); });
      });
      await g.frames(10, 2000);      // (half a picture a second)
      await g.frames(1, 3600000);    // (an hour's sleep)
      await g.frames(500, 2000);
      assert.ok(asked && g.check.running);
      answer();
      await g.frames(3, 2000);
      assert.deepEqual([g.gone, g.logs, g.check.running], [[], [], false]);
    },
  },
  "Start check steps: one left behind is not heard when it wakes, and an error is asked once more": {
    run: async (_game, assert) => {
      let wake = (): void => {}, n = 0;
      const ended: number[] = [];
      const g = madeUp(async (once) => {
        const me = ++n;
        await once("a", () => (me === 1 ? new Promise<void>((r) => { wake = r; }) : undefined));
        await once("b", () => { ended.push(me); });
      });
      await g.frames(DEAD_FRAMES + 3);
      wake();
      await g.frames(DEAD_FRAMES * 3);
      assert.deepEqual([ended, g.gone, g.check.running], [[2], [], false]);
      let tries = 0;
      const bad = madeUp(async (once) => { await once("x", () => { tries++; throw new Error("refused"); }); });
      await bad.frames(3);
      assert.deepEqual([tries, bad.gone], [2, ["x: refused"]]);
      tries = 0;
      const mute = madeUp(async (once) => { await once("x", () => { tries++; throw new Error("read.placements M: no answer in 20000 ms"); }); });
      await mute.frames(3);
      assert.deepEqual([tries, mute.gone.length], [1, 1]);
    },
  },
  "Start check steps: reads begun ahead: each once and in order, no more than asked for under way, one refused begun again": {
    run: async (_game, assert) => {
      const begun: number[] = [], ends: (() => void)[] = [];
      let under = 0, most = 0, refuse = true;
      const reads = new Ahead(6, async (k) => {
        begun.push(k);
        most = Math.max(most, ++under);
        await new Promise<void>((r) => { ends.push(r); });
        under--;
        if (k === 2 && refuse) { refuse = false; throw new Error("refused"); }
        return k * 10;
      }, 3, () => 0);
      const got: number[] = [];
      let bad = 0;
      const run = (async () => { for (let k = 1; k < 6; k++) { try { got.push(await reads.get(k)); } catch { bad++; k--; } } })();
      for (let n = 0; n < 60; n++) { ends.shift()?.(); for (let j = 0; j < 20; j++) await Promise.resolve(); }
      await run;
      assert.deepEqual([got, bad, most], [[10, 20, 30, 40, 50], 1, 3]);
      assert.deepEqual(begun.slice().sort(), [1, 2, 2, 3, 4, 5], "0 was never asked for, 2 was refused once");
    },
  },
  "Start check steps: a refused step is asked again in a later frame, not in the one that refused it": {
    run: async (_game, assert) => {
      const at: number[] = [];
      const g = madeUp(async (once, g) => { await once("x", () => { at.push(g.now); if (at.length < 2) throw new Error("8 reads wait already"); }); });
      await g.frames(4);
      assert.deepEqual([at.length, g.gone, g.check.running], [2, [], false]);
      assert.ok(at[1] > at[0], `asked at ${at.join(" and ")} ms`);
    },
  },
  "Start check steps: a big file is read alone, with nothing begun beside it, and this PC's files stay far from Longshot's 64 MB a mod": {
    run: async (_game, assert) => {
      /** the reads as the check does them, each used for a while: the most bytes at once, begun or in use */
      const most = async (sizes: readonly number[]): Promise<{ bytes: number; besideBig: number; count: number }> => {
        const open = new Set<number>(), ends: (() => void)[] = [], out = { bytes: 0, besideBig: 0, count: 0 };
        const reads = new Ahead(sizes.length, async (k) => {
          open.add(k);
          const now = [...open].map((x) => sizes[x]);
          out.bytes = Math.max(out.bytes, now.reduce((a, b) => a + b, 0));
          out.count = Math.max(out.count, open.size);
          if (now.length > 1 && now.some((x) => x > BIG)) out.besideBig++;
          await new Promise<void>((r) => { ends.push(r); });
          return k;
        }, 3, (k) => sizes[k]);
        let ended = false;
        const run = (async () => { for (let k = 0; k < sizes.length; k++) { assert.equal(await reads.get(k), k); open.delete(k); } ended = true; })();
        while (!ended) { ends.shift()?.(); for (let j = 0; j < 20; j++) await Promise.resolve(); }
        await run;
        return out;
      };
      const M = 1 << 20;
      assert.deepEqual(await most([M, M, 8 * M, 8 * M, 7 * M, M, M, M]), { bytes: 8 * M, besideBig: 0, count: 3 });
      const made = (PREPARED as unknown as { assets?: Record<string, [number, number]> } | null)?.assets;
      if (!made) return;   // (none on this PC)
      const sizes = Object.values(made).map(([len]) => len), biggest = Math.max(...sizes);
      const got = await most(sizes);
      assert.deepEqual([got.besideBig, got.count], [0, 3]);
      assert.ok(got.bytes <= Math.max(biggest, 3 * BIG), `${got.bytes} bytes at once, the biggest file ${biggest}`);
    },
  },
  "Start check: a table's row that could not be read says nothing of the seed: thrown on, for a row put in, set or taken out; a row that is not there is an answer": {
    run: async (_game, assert) => {
      const ops: RowOp[] = [{ op: "remove", key: "A" }, { op: "set", key: "A", path: "N", value: 1 }, { op: "add", key: "A", set: { N: 1 } }];
      for (const op of ops) {
        let said = "";
        try { await rowsHeld(async () => { throw new Error("refused"); }, [op]); } catch (e) { said = String(e); }
        assert.equal(said, "Error: refused", op.op);
        const none = await rowsHeld(async () => null, [op]);
        assert.equal(none.held, op.op === "remove" ? 1 : 0, op.op);
      }
    },
  },
  "Start check: a table's row never answered ends in the hold that asks for another start, not in the words of a seed not whole": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "stall EventSetting", true, false);
      await endsHeld(game, assert);
    },
  },
  "Start check: a map read refused each time ends in the hold, told": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "refuse chests");
      await endsHeld(game, assert);
    },
  },
  "Start check: a map read refused once is asked again, and the seed is played": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "refuse chests 1");
      assert.ok(await until(game, () => inForce(game)), tail(game));
      await game.frames(5);
      assert.equal(heldFor(game), false, tail(game));
      assert.equal(game.paused, false, tail(game));
    },
  },
  "Start check: a read that is never answered ends in the hold, told": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "stall chests");
      await endsHeld(game, assert);
    },
  },
  "Start check: a file's read refused once is asked again, whichever part of the check it is; refused each time, the hold": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      // (an asset patch's file and the flag list: each part had its own "not good" for it. More parts: the next test)
      for (const [file, step] of [["AS/Player_A", "the file AS/Player_Adult.root.asb.zs"], ["GameData/", "the starting flags"], ["EventSetting", "the rows 0 of RSDB/EventSetting.Product.111.rstbl.byml.zs"]]) {
        await secondStart(game, assert, 641, `refuse ${file} 1`);
        assert.ok(await until(game, () => inForce(game) || heldFor(game)), `${file}\n` + tail(game));
        // (the log's own word of it, but for the asset's, which comes in a burst: this game serves none of them, and Longshot
        //  drops a mod's lines past 100 a second. Refused each time it is no "not as made" but the end, below, so a start
        //  that plays after one refusal has asked again)
        if (!file.startsWith("AS/")) assert.equal(texts(game, "start check: ").filter((t) => t.startsWith(`start check: ${step}: `) && t.endsWith(": asked again")).length, 1, `${file}: asked again\n` + tail(game));
        assert.ok(inForce(game), `${file}: and the seed is played\n` + tail(game));
        await secondStart(game, assert, 641, `refuse ${file}`);
        if (file.startsWith("AS/")) {
          assert.ok(await until(game, () => texts(game, "said again: " + STOPPED).length > 0), "held, in its words\n" + tail(game));
          assert.deepEqual([inForce(game), game.paused], [false, true]);
          continue;
        }
        await endsHeld(game, assert);
        assert.ok(texts(game, "seed 641 not in force: its check stopped: ").some((t) => t.includes(`${step}: ${file}`)), tail(game));
      }
    },
  },
  "Start check: with a real seed's files served: a patched flow, a boss's flow or a map file refused each time are the check's end, not a seed not whole; refused once, asked again": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      setUp(game, 6150, false);
      launcherPreset(game, 4);
      for (const id of ["standIn", "trust"]) game.setSetting(id, false);
      for (const id of ["noDoors", "noShops"]) game.setSetting(id, true);
      addPreparedPouch(game);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 9000);
      if (!texts(game, "new seed:").length) game.skip("no local data on this PC");
      const start = async (fault: string): Promise<void> => {
        await restartServed(game, () => game.setSetting("makeFault", fault));
        game.enterMap(MAP_A);
        assert.ok(await until(game, () => texts(game, "seed 6150 not in force: ").length > 0, 30000), fault + "\n" + tail(game));
      };
      const seen: string[] = [];
      for (const file of ["Event/EventFlow/DisplayShop", "Event/EventFlow/Dm_", "Banc/"]) {
        await start(`refuse ${file}`);
        const why = texts(game, "seed 6150 not in force: its check stopped: ")[0] ?? "";
        assert.ok(why.includes(`${file}`) && why.includes("is refused"), `${file}\n` + tail(game));
        seen.push(why.slice("seed 6150 not in force: its check stopped: ".length).slice(0, 80));
        assert.equal(texts(game, "told the player: " + STOPPED).length, 1, tail(game));
        await start(`refuse ${file} 1`);
        assert.equal(texts(game, "start check: ").filter((t) => t.endsWith(": asked again")).length, 1, `${file}\n` + tail(game));
        assert.equal(texts(game, "told the player: " + STOPPED).length, 0, "(this game shows not all of the seed: its own verdict)\n" + tail(game));
      }
      log.info(`[measure] ${seen.join(" | ")}`);
    },
  },
  "Start check: a seed that is really not whole is held at once, in the words it had, and nothing is asked again": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "", true, false);   // (no trust: this game serves none of the seed's files)
      assert.ok(await until(game, () => heldFor(game)), tail(game));
      assert.equal(texts(game, NOT_WHOLE).length, 1, tail(game));
      assert.equal(texts(game, "told the player: " + STOPPED).length, 0, tail(game));
      assert.equal(texts(game, "start check: ").length, 0, tail(game));
      await game.frames(5);
      assert.equal(game.paused, true);
    },
  },
  "Start check: play held for it says so, and no more once play goes on; on the title the card says it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "slow chests", false);
      await game.frames(20);
      assert.equal(game.state().mode, "title");
      assert.ok(shown(game).includes(CHECKING), "the title's card: " + shown(game));
      assert.equal(texts(game, "told the player: " + CHECKING).length, 0, "no notice over the title");
      game.enterMap(MAP_A);
      await game.frames(10);
      assert.equal(game.paused, true, tail(game));
      assert.equal(texts(game, "told the player: " + CHECKING).length, 1, "the notice, told once in the log\n" + tail(game));
      assert.ok(await until(game, () => texts(game, "play goes on: the seed is checked").length > 0), tail(game));
      await game.frames(90);
      assert.ok(!shown(game).includes(CHECKING), "gone: " + shown(game));
      assert.equal(texts(game, "told the player: " + CHECKING).length, 1);
    },
  },
  "Start check: the seed is put in force in a frame of its own, after the check's last read": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "");
      for (let n = 0; n < 3000 && !texts(game, "check flags: ").length; n++) await game.frames(1);
      assert.equal(texts(game, "check flags: ").length, 1, tail(game));
      assert.equal(inForce(game), false, "not with the last read's work\n" + tail(game));
      await game.frames(10);
      assert.ok(inForce(game), tail(game));
    },
  },
  "Start check: a step cut each time ends in the hold, told": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "stall flags");
      await endsHeld(game, assert);
    },
  },
  "Start check: a step cut once goes on from that step, not from the start, and the seed is played": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "stall flags 1");
      assert.ok(await until(game, () => inForce(game)), tail(game));
      await game.frames(5);
      assert.equal(texts(game, "check: seed 641 ").length, 1, "the chests are read once\n" + tail(game));
      assert.equal(texts(game, "check flags: ").length, 1, tail(game));
      assert.equal(texts(game, "holders: ").length, 1, "put in force once");
      assert.equal(heldFor(game), false, tail(game));
      assert.equal(game.paused, false, tail(game));
    },
  },
  "Start check: it ended so on the title: told there, and a save loaded then is held": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "refuse chests", false);
      assert.ok(await until(game, () => heldFor(game), 8000), tail(game));
      game.enterMap(MAP_A);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "and a save loaded then is held\n" + tail(game));
    },
  },
  "Start check: another seed number chosen while play is held for it: play stays held, also when the check ends and the number is changed again; the stored seed wanted again is played": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "slow chests", true, true, true);
      await game.frames(5);
      assert.equal(game.paused, true, tail(game));
      const made = (n: number): boolean => texts(game, `new seed: ${n} `).length > 0;
      const heldUntil = async (done: () => boolean, what: string): Promise<void> => {
        for (let n = 0; n < 9000 && !done(); n++) {
          await game.frames(1);
          assert.equal(game.paused, true, `${what}: play let go\n` + tail(game));
        }
        assert.ok(done(), what + "\n" + tail(game));
      };
      game.setSetting("seed", 642);
      await heldUntil(() => made(642), "642 made");
      assert.equal(inForce(game), false, "the check still runs then\n" + tail(game));
      await heldUntil(() => inForce(game), "the check ended");
      await heldUntil(((n) => () => n-- <= 0)(20), "after it");
      game.setSetting("seed", 643);
      await heldUntil(() => made(643), "643 made");
      game.setSetting("seed", 641);
      await game.frames(5);
      assert.equal(game.paused, false, "the seed in force wanted again\n" + tail(game));
    },
  },
  "Start check: a save loaded, or the title entered, while it runs: held again in play, told once, let go when it has ended": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "slow chests");
      await game.frames(10);
      assert.equal(game.paused, true, tail(game));
      game.saveGame(0);
      await game.frames(5);
      game.loadSlot(0);
      game.enterMap(MAP_A);
      await game.frames(10);
      assert.ok(!inForce(game), "the check still runs\n" + tail(game));
      assert.equal(game.paused, true, "after a load\n" + tail(game));
      game.toTitle();
      await game.frames(10);
      assert.ok(!inForce(game), "the check still runs\n" + tail(game));
      assert.equal(game.paused, false, "the title is not held\n" + tail(game));
      game.enterMap(MAP_A);
      await game.frames(10);
      assert.ok(!inForce(game), "the check still runs\n" + tail(game));
      assert.equal(game.paused, true, "a save loaded from the title\n" + tail(game));
      game.toTitle();
      assert.ok(await until(game, () => inForce(game)), "it ends on the title too\n" + tail(game));
      await game.frames(5);
      game.enterMap(MAP_A);
      await game.frames(10);
      assert.equal(game.paused, false, "and the seed is played\n" + tail(game));
      assert.deepEqual([heldFor(game), texts(game, "check: seed 641 ").length, texts(game, "holders: ").length], [false, 1, 1], tail(game));
    },
  },
  "Start check: slow and whole, it is waited for: play is held until it has ended, then goes on, and no hold is told": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 641, "slow chests");
      await game.frames(3);
      let n = 0;
      for (; n < 5000 && !inForce(game); n++) {
        assert.equal(game.paused, true, `frame ${n}: played beside the check, where a gift gives the game's own item\n` + tail(game));
        await game.frames(1);
      }
      assert.ok(inForce(game), tail(game));
      assert.ok(n > 300, `the check was slow (${n} frames)`);
      await game.frames(5);
      assert.equal(game.paused, false, tail(game));
      assert.equal(heldFor(game), false, tail(game));
      assert.equal(texts(game, "start check: ").length, 0, "nothing was asked again\n" + tail(game));
    },
  },
  // (each works up to SLICE_MS of a frame: four in the same frames were 32 ms of Longshot's 50, bug 797 b. The first one's
  //  read is 150 frames late here: the others wait for its end, and the seed is played meanwhile)
  "Start check: what is read back of the scenes once the seed is in force goes one after the other, and play waits for none of it": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await secondStart(game, assert, 6161, "", false);
      // (its scenes skipped, as every player's are: the fake game has no flows to find them in as the seed is made)
      const parts = toParts({ ...plan(game)!, forestSkip: true, videos: 31, practice: 4095 });
      game.fresh();
      parts.forEach((part, k) => game.setSetting(`plan${k}`, part));
      game.setSetting("makeFault", `slow ${SHIELD_FLOW}`);
      game.setSetting("trust", true);
      await game.frames(1);
      game.enterMap(MAP_A);
      assert.ok(await until(game, () => inForce(game) && !game.paused), tail(game));
      assert.equal(texts(game, SAID[0]!).length, 0, "the first is still at it");
      assert.ok(await until(game, () => SAID.every((w) => texts(game, w).length > 0)), "all four are said\n" + tail(game));
      const said = game.logs.map((l) => SAID.findIndex((w) => l.text.startsWith(w))).filter((k) => k >= 0);
      assert.deepEqual(said, [...said].sort((a, b) => a - b), "each begins when the one before it has ended\n" + tail(game));
    },
  },
} satisfies Tests;
