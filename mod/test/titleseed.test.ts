// The seed made on the title screen (main.ts, src/titleseed.ts), in the fake game with the real seed maker: no New Game
// is needed first, nothing is made twice or when nothing changed, what the player does meanwhile breaks nothing, and a
// failed make is made again in play as before. The fake game starts on its title (mode "title", no map).

import { HELD_BY } from "./seedinforce.ts";
import type { Assert, FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { cutSettings } from "../src/fixed.ts";
import { ALWAYS_EXP, ALWAYS_FLAG, MASK_EXPS, MASK_TRADE, flagHash, murmur3, startBools, startInts } from "../src/flags.ts";
import { PARTS, toParts, type Plan } from "../src/plan.ts";
import { flagList } from "./byml.ts";
import { addLessonFlows, plan, raceFlow, referencePool, rowsOpen, texts } from "./main.test.ts";
import { addRefGame, refLessonFlags, refWorld } from "./worldref.ts";
import { countedAsDeclared } from "./served.ts";

const MAP = "KokiriForest_Child";
const READY = "A new seed is ready. Close the game and start it again to play it.";
const MAKING = "Making your seed. This can take a little while. Please wait before you choose New Game.";
const FAILED_THEN = "It is tried again when you choose New Game.";
const STALE = "Your settings changed. Restart the game to make a new seed with them, or change them back to keep this seed.";
// (bug 1282: not the owner's words yet, titleseed.ts)
const COUNTS = "Your changed settings count from the next start of the game. You can play on now.";
const PAUSED = "Willow Woods has paused the game.";
const KEPT = "This seed keeps its original settings. To use your new settings, close the game, change one of them again in the launcher and start.";   // (because: wording approved 2026-12-23)
const M = 2147483647, of = (draw: number) => 1 + Math.floor(draw * M);

function files(game: FakeGame): void {
  const S = cutSettings();
  const bools = Object.keys(startBools(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const ints = Object.keys(startInts(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const exps = [{ hash: murmur3(ALWAYS_EXP), steps: [[12, 99], [2, murmur3("Ready")]] },
    ...MASK_EXPS.map((m, k) => ({ hash: murmur3(m), steps: [[10, k], [0, 1], [5], [3], [0, 100 + k]] }))];
  const enums = [{ hash: MASK_TRADE, value: murmur3("NotReady"), values: [murmur3("NotReady"), murmur3("Ready"), murmur3("Complete")] }];
  game.romfs.add("GameData/GameDataList.Product.110.byml.zs",
    flagList([{ hash: murmur3(ALWAYS_FLAG), value: 0 }, ...bools, ...refLessonFlags()], ints, exps, enums));
  game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
  addRefGame(game);
}

/** The game's files and a player's settings (no `maps`, no stand-in: as a player has them), on the title. */
function setUp(game: FakeGame, seed: number): void {
  files(game);
  referencePool(game);
  game.setSetting("seed", seed);
  game.setSetting("noShops", true);
  game.setSetting("noDoors", true);
  game.setSetting("trust", true);
}
const count = (game: FakeGame, start: string): number => texts(game, start).length;
const tail = (game: FakeGame): string => game.logs.map((l) => l.text.slice(0, 200)).slice(-14).join("\n");
/** Frames until `done`, by the clock (the fake game's frames run faster than it). */
async function until(game: FakeGame, done: () => boolean, ms = 40000): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < ms && !done();) await game.frames(5);
  if (!done()) throw new Error("not in " + ms + " ms:\n" + tail(game));
}
async function clock(game: FakeGame, ms: number): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) await game.frames(5);
}
const made = (game: FakeGame) => count(game, "new seed:");
const gaveUp = (game: FakeGame) => count(game, "no seed:") + count(game, "no seed on the title:") > 0;
const stored = (game: FakeGame) => Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join("");
const shown = (game: FakeGame): string => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed).map((t) => game.ui.text(t.node)).join(" ");
async function onTitle(game: FakeGame, seed: number, draws = ""): Promise<void> {
  setUp(game, seed);
  game.setSetting("seedPickTest", draws);
  await game.start();
  await until(game, () => made(game) > 0 || gaveUp(game));
  if (made(game) !== 1) throw new Error(tail(game));
}
/** Quit and Play: the stored seed declared, the title again. `open`: on a Longshot that locks no row (rowsOpen). */
async function again(game: FakeGame, open = false): Promise<void> {
  game.fresh();
  if (open) rowsOpen(game);
  files(game);
  await game.frames(20);
}
const otherSizes = (game: FakeGame) => !game.setting("chestSizes");

const real = (run: (game: FakeGame, assert: Assert) => Promise<void>): Tests[string] => ({ fake: true, timeout: 5000000, run: async (game, assert) => {
  if (!refWorld) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
  await run(game, assert);
} });
/** As `real`, and told as skipped where this PC has no local data. */
const realOrSkipped = (run: (game: FakeGame, assert: Assert) => Promise<void>): Tests[string] => ({ fake: true, timeout: 5000000, run: async (game, assert) => {
  if (!refWorld) game.skip("no local data on this PC (tools/make_local.ts)");
  await run(game, assert);
} });

export default {
  "Title seed: a seed that got stuck in the making after the maps were read: the next one's card does not start with the old 'Reading the game's maps' (bug 742)": real(async (game, assert) => {
    setUp(game, 7);
    rowsOpen(game);
    game.setSetting("makeFault", "stall");
    await game.start();
    await until(game, () => gaveUp(game));
    assert.equal(count(game, "world: read from the game"), 1, "the maps were read: " + tail(game));
    assert.match(texts(game, "no seed on the title:")[0] ?? "", /nothing moved for 2 s/, tail(game));
    game.setSetting("makeFault", "");
    game.setSetting("seed", 8);
    await until(game, () => shown(game).includes(MAKING), 4000);
    assert.ok(shown(game).includes(MAKING), shown(game));
    assert.ok(!shown(game).includes("Reading the game's maps"), shown(game));
  }),
  "Title seed: made on the title with no New Game, once; after one restart it is in force": real(async (game, assert) => {
    setUp(game, 7);
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    await game.frames(2);
    assert.ok(shown(game).includes(MAKING), "says it is being made: " + shown(game));
    let frames = 0, slow = 0, most = 0;   // (the worker's own time is in the fake game's frame before its answer: not counted)
    for (const t0 = Date.now(); Date.now() - t0 < 40000 && !made(game) && !gaveUp(game);) {
      const answered = texts(game, "seed job: ").some((t) => t.includes("stopped")), f0 = Date.now();
      await game.frames(1);
      frames++;
      if (answered) { most = Math.max(most, Date.now() - f0); if (Date.now() - f0 > 20) slow++; }
    }
    assert.equal(made(game), 1, tail(game));
    const world = texts(game, "world: read from the game")[0] ?? "";
    log.info(`[measure] title make: ${frames} frames, after the worker's answer the longest ${most} ms, ${slow} over 20 ms; ${world.slice(world.indexOf("ms over") - 6)}`);
    assert.ok(frames > 100, `spread over frames: ${frames}`);
    assert.equal(plan(game)!.seed, 7);
    assert.equal(game.state().mode, "title");
    assert.equal(count(game, "play held"), 0, "nothing held on the title");
    assert.deepEqual(game.faults, []);
    await game.frames(5);
    assert.ok(shown(game).includes(READY), shown(game));
    assert.ok(!shown(game).includes(MAKING), "no longer being made");
    const kept = stored(game);
    await clock(game, 4000);
    assert.equal(made(game), 1, "made once");
    assert.equal(stored(game), kept);
    // (one restart: in force, nothing made on the title or in play)
    await again(game);
    assert.equal(game.content?.error ?? null, null);
    countedAsDeclared(game, assert);
    assert.equal(shown(game).includes(READY) || shown(game).includes(MAKING), false, shown(game));
    await clock(game, 1000);
    game.enterMap(MAP);
    await game.frames(60);
    assert.equal(made(game), 0, tail(game));
    assert.equal(count(game, "settings stamp:"), 0, "the making step not started");
    assert.equal(count(game, "play held"), 0, tail(game));
    assert.equal(count(game, "check:"), 1, tail(game));
  }),

  // (bug 884: Link stood still, with the title's card gone and no word why)
  "Title seed: New Game while the seed is still being made: play is held and the title's words for it are shown, until it is made": real(async (game, assert) => {
    setUp(game, 8);
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    assert.equal(count(game, "told the player: " + MAKING), 0, "no notice over the title, whose card says it");
    game.enterMap(MAP);
    let held = 0, silent = 0;   // (frames with play held for the making, and those of them with no word)
    for (const t0 = Date.now(); Date.now() - t0 < 40000 && !made(game) && !gaveUp(game);) {
      await game.frames(1);
      if (made(game) || count(game, "play held: the seed is being made") === 0) continue;
      held++;
      if (!shown(game).includes(MAKING)) silent++;
    }
    assert.equal(made(game), 1, tail(game));
    assert.ok(held > 20, `${held} frames held`);
    assert.ok(silent <= 2, `${silent} of ${held} frames held without a word\n` + tail(game));
    assert.equal(count(game, "told the player: " + MAKING), 1, "told once in the log\n" + tail(game));
    await game.frames(90);
    assert.ok(!shown(game).includes(MAKING), "gone once it is made: " + shown(game));
    assert.ok(shown(game).includes(READY), shown(game));
  }),

  "Title seed: a make that stops while New Game waits for it: its reason takes the words' place": real(async (game, assert) => {
    setUp(game, 9);
    game.setSetting("makeFault", "stall");
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    game.enterMap(MAP);
    await until(game, () => count(game, "told the player: No seed was made") > 0);
    await game.frames(90);
    assert.equal(count(game, "told the player: " + MAKING), count(game, "settings stamp:"), "once each make: the title's, and the one tried again in play\n" + tail(game));
    assert.ok(!shown(game).includes(MAKING), shown(game));
    assert.ok(shown(game).includes("No seed was made"), shown(game));
  }),

  "Title seed: New Game (or a save) while it is made: held, made once, a restart asked": real(async (game, assert) => {
    setUp(game, 8);
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    game.enterMap(MAP);
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(30);
    assert.equal(count(game, "settings stamp:"), 1, "not started again in play\n" + tail(game));
    assert.equal(made(game), 1);
    assert.equal(count(game, "play held: the seed is being made"), 1);
    assert.equal(count(game, "play stopped: restart needed"), 1);
    assert.equal(game.state().mode, "paused", "play held until the restart");
    assert.equal(shown(game).includes(MAKING), false, "the title's words are gone in play");
  }),

  "Title seed: a save made ready on the title and played without the restart is held": real(async (game, assert) => {
    await onTitle(game, 9);
    game.enterMap(MAP);
    await game.frames(HELD_BY);
    assert.equal(count(game, "play stopped: restart needed"), 1);
    assert.equal(game.state().mode, "paused");
    assert.equal(made(game), 1);
  }),

  "Title seed: a save being loaded on the title starts nothing": real(async (game, assert) => {
    rowsOpen(game);
    // (a load: the game's flag seen off on this title, then on. A seed made, its settings changed, and a save chosen
    // before the quiet time is over: the make again waits for the load to end)
    await onTitle(game, 10);
    game.setSetting("chestSizes", otherSizes(game));
    await game.frames(2);
    game.setState({ mode: "title", loading: true });
    await clock(game, 4500);
    assert.equal(count(game, "settings stamp:"), 1, tail(game));
    game.setState({ mode: "title", loading: false });
    await until(game, () => count(game, "settings stamp:") > 1, 6000);
  }),

  "Title seed: Longshot 4.2's title says loading the whole time: made there all the same": real(async (game, assert) => {
    // (4.2's title, New Game showing: mode title, loading true at every frame, the flag never seen off, as seen in a game run)
    setUp(game, 0);
    game.setSetting("seedPickTest", "0.5");
    game.setState({ mode: "title", loading: true });
    await game.start();
    game.setState({ mode: "title", loading: true });
    await until(game, () => count(game, "settings stamp:") > 0, 8000);
    await game.frames(2);
    assert.ok(shown(game).includes(MAKING) || made(game) > 0, "says it is being made: " + shown(game));
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(made(game), 1, tail(game));
    assert.equal(game.state().mode, "title");
  }),

  "Title seed: a make that fails on the title is made again in play": real(async (game, assert) => {
    for (const fault of ["throw", "stall"]) {
      if (fault === "stall") { game.fresh(); for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, ""); }
      setUp(game, 12);
      game.setSetting("makeFault", fault);
      if (fault === "throw") await game.start(); else await game.frames(1);
      await until(game, () => count(game, "no seed on the title:") > 0);
      await game.frames(30);
      assert.equal(count(game, "settings stamp:"), 1, fault + ": not tried again and again");
      assert.equal(stored(game), "", "nothing stored");
      assert.equal(count(game, "told the player: No seed was made"), 0, "play is not held for it yet");
      assert.ok(shown(game).includes(FAILED_THEN), shown(game));
      game.setSetting("makeFault", "");
      game.enterMap(MAP);
      await until(game, () => made(game) > 0 || count(game, "no seed:") > 0);
      await game.frames(10);
      assert.equal(made(game), 1, fault + "\n" + tail(game));
      assert.equal(count(game, "play stopped: restart needed"), 1);
    }
  }),

  "Title seed: settings changed while the made seed waits: made again with the same number, never left stale": real(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 0, "0.5,0.25");
    const n = of(0.5), first = plan(game)!, old = game.setting("chestSizes"), kept = stored(game);
    assert.equal(first.seed, n);
    // (changed: the old one is put away at once; changed back before the quiet time is over: the made one is back, not made again)
    game.setSetting("chestSizes", otherSizes(game));
    await game.frames(3);
    assert.equal(stored(game), "", "a seed of other settings is not left for the next start");
    assert.ok(!shown(game).includes(READY), shown(game));
    game.setSetting("chestSizes", old as never);
    await game.frames(3);
    assert.equal(stored(game), kept);
    assert.ok(shown(game).includes(READY), shown(game));
    await clock(game, 4000);
    assert.equal(made(game), 1);
    // (changed for good)
    game.setSetting("chestSizes", otherSizes(game));
    await until(game, () => made(game) > 1 || gaveUp(game));
    const second = plan(game)!;
    assert.equal(second.seed, n, "the number is picked once");
    assert.equal(count(game, "seed number picked:"), 1);
    assert.notEqual(second.st, first.st);
    // (Reset: Random again gives a new number, not the waiting seed's)
    game.setSetting("seed", 0);
    await until(game, () => made(game) > 2 || gaveUp(game));
    assert.equal(plan(game)!.seed, of(0.25));
    await again(game);
    assert.equal(made(game), 0);
    assert.equal(game.setting("seed"), of(0.25));
  }),

  "Title seed: settings changed while it is made: that one is not stored, the wanted one is": real(async (game, assert) => {
    rowsOpen(game);
    setUp(game, 13);
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    game.setSetting("chestSizes", otherSizes(game));
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(made(game), 1, tail(game));
    assert.equal(count(game, "seed 13 not stored: the settings changed"), 1, tail(game));
    assert.ok(texts(game, "new seed:")[0].startsWith("new seed: 13 "));
    const stamps = texts(game, "settings stamp:");
    assert.equal(stamps.length, 2);
    assert.equal(stamps[1], "settings stamp: " + plan(game)!.st);
    assert.notEqual(stamps[0], stamps[1]);
  }),

  "Title seed: a seed in force keeps, its settings changed on the title are said to wait": real(async (game, assert) => {
    rowsOpen(game);
    for (const typed of [false, true]) {
      if (typed) { game.fresh(); rowsOpen(game); for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, ""); setUp(game, 777); await game.frames(1); await until(game, () => made(game) > 0); }
      else await onTitle(game, 0, "0.5");
      await again(game, true);
      const n = game.setting("seed"), kept = stored(game), old = game.setting("chestSizes");
      const words = STALE;   // (typed or picked: the next start makes a new seed of them, owner 2026-12-23; before, KEPT for a typed number)
      game.setSetting("chestSizes", otherSizes(game));
      await clock(game, 4000);
      assert.equal(count(game, "settings stamp:"), 0, "nothing made: a save may be of this seed");
      assert.equal(stored(game), kept);
      assert.equal(game.setting("seed"), n);
      assert.ok(shown(game).includes(words), shown(game));
      game.setSetting("chestSizes", old as never);
      await game.frames(3);
      assert.ok(!shown(game).includes(words), "changed back: nothing said");
      game.enterMap(MAP);
      await game.frames(30);
      assert.equal(count(game, "play held"), 0, tail(game));
    }
  }),

  "Title seed: settings changed in the launcher: the title says which seed the new one replaces, as long as it asks for the restart": real(async (game, assert) => {
    // (owner 2026-12-23: the previous seed is overwritten, with a warning)
    await onTitle(game, 0, "0.5");
    const old = of(0.5), n = of(0.25);
    const words = `Your settings changed, so a new seed was made: seed ${n} replaces seed ${old}. Seed ${old}'s saves are kept: paste its Seed ID to go back to them.`;
    assert.ok(!shown(game).includes("replaces seed"), "a first seed replaces none: " + shown(game));
    // (nothing changed: the same seed, nothing said)
    await again(game);
    const oldId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
    assert.ok(oldId.includes(`-${old}-`), oldId);
    await clock(game, 500);
    await until(game, () => !shown(game).includes("Checking your seed."), 4000);   // (the start's check of the seed kept, said while it runs)
    assert.equal(shown(game), "");
    // (one row changed with the game closed: one that moves items, or the seed would stay, seedchange.ts KEEPS_SEED)
    const doors = !game.setting("adultDoors");
    game.fresh();
    files(game);
    game.setSetting("adultDoors", doors);
    game.setSetting("seedPickTest", "0.25");
    await game.frames(2);
    assert.ok(!shown(game).includes("replaces seed"), "not said before it is made: " + shown(game));
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.equal(plan(game)!.seed, n, tail(game));
    assert.ok(shown(game).includes(READY), shown(game));
    assert.ok(shown(game).includes(words), shown(game));
    await clock(game, 1000);
    assert.ok(shown(game).includes(words), "as long as the restart is asked");
    // (the log: both numbers and both Seed IDs)
    const line = texts(game, `seed ${n} replaces seed ${old}`);
    assert.equal(line.length, 1, tail(game));
    // (after the restart: played, nothing said)
    await again(game);
    await until(game, () => !shown(game).includes("Checking your seed."), 4000);
    assert.equal(shown(game), "");
    const newId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
    assert.ok(newId.includes(`-${n}-`), newId);
    assert.ok(line[0].includes(oldId) && line[0].includes(newId), line[0]);
  }),

  // (its saves are with the normal saves, or in a folder named the old way: the ID pasted opens another, empty one)
  "Title seed: a seed stored before the save folders is replaced: the title does not send the player back to it by its Seed ID": real(async (game, assert) => {
    await onTitle(game, 0, "0.5");
    const old = of(0.5), n = of(0.25), { ph, ...before } = plan(game)!;
    assert.match(String(ph), /^[0-9a-f]{8}$/);
    const parts = toParts(before as Plan), sizes = otherSizes(game);
    game.fresh();
    files(game);
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
    game.setSetting("chestSizes", sizes);
    game.setSetting("seedPickTest", "0.25");
    await game.frames(2);
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.equal(plan(game)!.seed, n, tail(game));
    assert.ok(shown(game).includes(`Your settings changed, so a new seed was made: seed ${n} replaces seed ${old}.`), shown(game));
    assert.ok(!/paste its Seed ID|saves are kept/.test(shown(game)), shown(game));
  }),

  "Title seed: a typed number, settings changed in the launcher: the title says the number's seed was made again, as long as it asks for the restart": real(async (game, assert) => {
    // (owner 2026-12-23: changed settings always make a new seed; a typed or pasted number keeps the number)
    await onTitle(game, 41);
    const words = "Your settings changed, so seed 41 was made again.";
    await again(game);
    const oldId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "", first = stored(game);
    await clock(game, 500);
    await until(game, () => !shown(game).includes("Checking your seed."), 4000);   // (the start's check of the seed kept, said while it runs)
    assert.equal(shown(game), "");
    const doors = !game.setting("adultDoors");   // (a setting that moves items: one that moves none asks for no restart, bug 1282)
    game.fresh();
    files(game);
    game.setSetting("adultDoors", doors);
    await game.frames(2);
    assert.ok(!shown(game).includes("made again") && !shown(game).includes(KEPT), "not said before it is made: " + shown(game));
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.equal(plan(game)!.seed, 41, tail(game));
    assert.notEqual(stored(game), first, "another seed is stored");
    assert.ok(shown(game).includes(READY), shown(game));
    assert.ok(shown(game).includes(words), shown(game));
    assert.ok(!shown(game).includes("replaces seed") && !shown(game).includes("no longer match"), shown(game));
    await clock(game, 1000);
    assert.ok(shown(game).includes(words), "as long as the restart is asked");
    const line = texts(game, "seed 41 replaces seed 41 (the settings changed)");
    assert.equal(line.length, 1, tail(game));
    await again(game);
    await until(game, () => !shown(game).includes("Checking your seed."), 4000);
    assert.equal(shown(game), "");
    const newId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
    assert.ok(newId.includes("-41-") && newId !== oldId, newId);
    assert.ok(line[0].includes(oldId) && line[0].includes(newId), line[0]);
  }),

  // (bug 1282: the seed made again was the same one, and the player had to start twice; a save loaded meanwhile stood still)
  ...Object.fromEntries([41, 0].map((typed) => [`Title seed: bug 1282: only a setting changed that moves no item (a ${typed ? "typed" : "picked"} number): the seed is played on at once, the change counts from the next start`,
    real(async (game, assert) => {
      await onTitle(game, typed, "0.5");
      await again(game);
      const first = plan(game)!, was = String(game.setting("seedIdBefore") ?? ""), hints = !game.setting("houseHints");
      game.fresh();
      files(game);
      game.setSetting("houseHints", hints);
      await game.frames(2);
      await until(game, () => made(game) > 0 || gaveUp(game));
      await game.frames(5);
      const second = plan(game)!;
      assert.equal(made(game), 1, tail(game));
      assert.equal(second.seed, first.seed);
      assert.notEqual(second.st, first.st, "stored with the setting as it is now, for the next start");
      assert.deepEqual([second.c, second.g, second.ph], [first.c, first.g, first.ph], "the same items and save folder");
      assert.ok(!shown(game).includes(READY) && !shown(game).includes("was made again"), "no restart asked: " + shown(game));
      assert.ok(shown(game).includes(COUNTS), shown(game));
      assert.equal(String(game.setting("seedIdBefore") ?? ""), was, "no seed was left");
      game.enterMap(MAP);
      await game.frames(HELD_BY);
      assert.equal(count(game, "play stopped"), 0, tail(game));
      assert.equal(game.paused, false, "played on\n" + tail(game));
      assert.equal(count(game, "check:"), 1, "the seed in force was checked");
      assert.equal(count(game, "told the player: This seed keeps"), 0);
      // (the start after: the seed with the setting, nothing made, nothing said)
      const kept = stored(game);
      await again(game);
      await until(game, () => count(game, "check:") > 0, 9000);
      await clock(game, 3500);
      assert.equal(made(game), 0, tail(game));
      assert.equal(stored(game), kept);
      assert.equal(shown(game), "");
      assert.deepEqual(game.faults, []);
    })])),

  "Title seed: bug 1282: a save loaded while the seed is made again for such a setting: held only till it is made": real(async (game, assert) => {
    await onTitle(game, 41);
    await again(game);
    const hints = !game.setting("houseHints");
    game.fresh();
    files(game);
    game.setSetting("houseHints", hints);
    await until(game, () => count(game, "settings stamp:") > 0, 9000);
    game.enterMap(MAP);
    await until(game, () => game.paused, 4000);
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(HELD_BY);
    assert.equal(made(game), 1, tail(game));
    assert.equal(game.paused, false, "play goes on\n" + tail(game));
    assert.equal(count(game, "play stopped"), 0, tail(game));
  }),

  "Title seed: bug 1282: such a seed cannot be made again: the seed in force is played as it is, and tried again at the next start": real(async (game, assert) => {
    await onTitle(game, 41);
    await again(game);
    const first = stored(game), hints = !game.setting("houseHints");
    game.fresh();
    files(game);
    game.setSetting("houseHints", hints);
    game.setSetting("makeFault", "throw");
    await until(game, () => gaveUp(game) || made(game) > 0 || count(game, "seed 41 not made again") > 0);
    await game.frames(5);
    assert.ok(shown(game).includes(KEPT), shown(game));
    game.enterMap(MAP);
    await game.frames(HELD_BY);
    assert.equal(game.paused, false, tail(game));
    assert.equal(stored(game), first);
    assert.equal(count(game, "settings stamp:"), 1, "tried once: " + tail(game));
    game.setSetting("makeFault", "");
    await again(game);
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(made(game), 1, tail(game));
    assert.notEqual(stored(game), first);
  }),

  "Title seed: bug 1282: the seed in force is not whole at that start: made again, it is played after a restart, as ever": real(async (game, assert) => {
    await onTitle(game, 41);
    await again(game);
    const first = stored(game), hints = !game.setting("houseHints");
    game.fresh();
    files(game);
    game.setSetting("houseHints", hints);
    game.setSetting("makeFault", "refuse flags");
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.notEqual(stored(game), first);
    assert.ok(shown(game).includes(READY) && !shown(game).includes(COUNTS), shown(game));
    game.enterMap(MAP);
    await game.frames(HELD_BY);
    assert.equal(game.paused, true, tail(game));
  }),

  // (as after an update of the mod whose seed maker lays something elsewhere: the number is the same, the seed is not)
  "Title seed: bug 1282: such a seed made again comes out as another one: play is held for the restart, as ever": real(async (game, assert) => {
    await onTitle(game, 41);
    const other = { ...plan(game)!, ph: "0badc0de" }, parts = toParts(other);
    game.fresh();   // (closed: the parts are locked while the mod runs)
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
    files(game);
    await game.frames(20);   // (in the folder of the seed as it was; the next start is in this one's)
    await again(game);
    await until(game, () => count(game, "check:") > 0, 9000);
    assert.equal(shown(game).includes(READY), false, shown(game));
    const hints = !game.setting("houseHints");
    game.fresh();
    files(game);
    game.setSetting("houseHints", hints);
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.notEqual(plan(game)!.ph, "0badc0de");
    assert.ok(shown(game).includes(READY) && !shown(game).includes(COUNTS), shown(game));
    game.enterMap(MAP);
    await game.frames(HELD_BY);
    assert.equal(count(game, "play stopped: restart needed"), 1, tail(game));
    assert.equal(game.paused, true);
  }),

  "Title seed: bug 1282: held for another seed: the picture is dark, and a panel in its middle says that the mod paused the game and what to do": real(async (game, assert) => {
    await onTitle(game, 9);
    assert.ok(!shown(game).includes(PAUSED), "not on the title");
    game.enterMap(MAP);
    await game.frames(HELD_BY);
    assert.equal(game.paused, true);
    const roots = () => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed && t.modId !== "engine:notices" && game.ui.text(t.node).includes(PAUSED));
    assert.equal(roots().length, 1, shown(game));
    const words = game.ui.findAll({ kind: "Text" }).find((n) => game.ui.text(n) === PAUSED)!, at = game.ui.layout(words)!;
    assert.ok(Math.abs(at.x + at.width / 2 - 960) < 3 && at.y > 300 && at.y < 700, "in the middle: " + JSON.stringify(at));
    assert.ok(game.ui.text(roots()[0].node).includes(READY), game.ui.text(roots()[0].node));
    assert.ok(game.ui.findAll({ kind: "Box" }).some((n) => { try { const b = game.ui.layout(n)!; return b.x <= 0 && b.y <= 0 && b.width >= 1920 && b.height >= 1080; } catch { return false; } }), "the whole picture is covered");
    // (Longshot says "title" of a game that stands still for 90 s: the panel stays, and the title's card is not put over it)
    game.setState({ mode: "title" });
    await game.frames(3);
    assert.equal(game.ui.tree().filter((t) => t.surface === "hud" && !t.closed && t.modId !== "engine:notices" && game.ui.text(t.node).includes(READY)).length, 1, shown(game));
    game.toTitle();
    await game.frames(5);
    assert.equal(roots().length, 0, "gone on the title");
    assert.ok(shown(game).includes(READY));
  }),

  "Title seed: settings the seed maker refuses, a seed in force: the title gives the reason and says the seed is kept": real(async (game, assert) => {
    const why = "Choose Closed or Open for the Door of Time when songs are not shuffled. The seed you are playing is kept as it was made.";
    for (const typed of [true, false]) {
      if (typed) await onTitle(game, 43);
      else { game.fresh(); for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, ""); files(game); game.setSetting("seed", 0); game.setSetting("shuffleSongs", true); game.setSetting("seedPickTest", "0.5"); await game.frames(1); await until(game, () => made(game) > 0 || gaveUp(game)); }
      await again(game);
      const n = game.setting("seed"), kept = stored(game);
      game.fresh();
      files(game);
      game.setSetting("shuffleSongs", false);
      await clock(game, 4000);
      assert.equal(count(game, "settings stamp:"), 0, "nothing made\n" + tail(game));
      assert.equal(stored(game), kept, "the seed in force is stored as it was");
      assert.equal(game.setting("seed"), n);
      assert.ok(shown(game).includes(why), shown(game));
      assert.ok(!shown(game).includes(KEPT), shown(game));
      game.enterMap(MAP);
      await game.frames(30);
      assert.equal(count(game, "play held"), 0, "played\n" + tail(game));
      assert.equal(count(game, "check:"), 1, tail(game));
    }
    // (review of 9206d9d, 7: the game's files changed too, so the seed is not played: the title must not say it is kept)
    const parts = toParts({ ...plan(game)!, fp: "ffffffff" });
    game.fresh();
    files(game);
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
    await clock(game, 1000);
    assert.ok(shown(game).includes("Choose Closed or Open for the Door of Time"), shown(game));
    assert.ok(!shown(game).includes("kept as it was made"), "not played, so not said to be kept: " + shown(game));
  }),

  "Title seed: a new seed for changed settings that cannot be made says the settings can be put back": real(async (game, assert) => {
    // (review of 9206d9d, 5; titleseed.ts PUT_BACK, wording approved 2026-12-23)
    await onTitle(game, 45);
    await again(game);
    const kept = stored(game), doors = !game.setting("adultDoors");   // (it moves items: bug 1282)
    game.fresh();
    files(game);
    game.setSetting("adultDoors", doors);
    game.setSetting("makeFault", "throw");
    await until(game, () => count(game, "no seed on the title:") > 0);
    await game.frames(30);
    assert.equal(stored(game), kept, "the seed in force is still the one stored");
    assert.ok(shown(game).includes(FAILED_THEN), shown(game));
    assert.ok(shown(game).includes("Or put your settings back to keep the seed you had."), shown(game));
    game.setSetting("makeFault", "");
    // (a first seed that fails has nothing to go back to: not said)
    game.fresh();
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, "");
    files(game);
    game.setSetting("makeFault", "throw");
    await until(game, () => count(game, "no seed on the title:") > 0);
    await game.frames(30);
    assert.ok(shown(game).includes(FAILED_THEN) && !shown(game).includes("put your settings back"), shown(game));
    game.setSetting("makeFault", "");
  }),

  "Title seed: a number typed in the launcher, changed settings or not, is no change the mod made: no seed said to be replaced": real(async (game, assert) => {
    await onTitle(game, 0, "0.5");
    for (const [seed, change] of [[31, false], [32, true]] as const) {
      const sizes = change ? otherSizes(game) : game.setting("chestSizes");
      game.fresh();
      files(game);
      game.setSetting("seed", seed);
      game.setSetting("chestSizes", sizes as boolean);
      await game.frames(1);
      await until(game, () => made(game) > 0 || gaveUp(game));
      await game.frames(5);
      assert.equal(plan(game)!.seed, seed, tail(game));
      assert.ok(shown(game).includes(READY), shown(game));
      assert.ok(!shown(game).includes("replaces seed"), shown(game));
      assert.equal(count(game, `seed ${seed} replaces`), 0);
    }
  }),

  "Title seed: another seed number typed on the title is made; the old number typed back keeps the old seed": real(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 21);
    const first = stored(game);
    await again(game, true);
    game.setSetting("seed", 2);
    await game.frames(5);
    game.setSetting("seed", 22);
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    assert.equal(count(game, "settings stamp:"), 1, "a number still being typed is not made");
    assert.equal(plan(game)!.seed, 22);
    assert.ok(shown(game).includes(READY));
    game.setSetting("seed", 21);
    await clock(game, 4000);
    assert.equal(made(game), 1, "not made again");
    assert.equal(stored(game), first, "the seed in force is stored again as it was");
    assert.ok(!shown(game).includes(READY), shown(game));
    game.enterMap(MAP);
    await game.frames(30);
    assert.equal(count(game, "play stopped"), 0, tail(game));
    assert.equal(game.state().mode, "play");
  }),

  "Title seed: settings the seed maker refuses are said on the title, and made once mended": real(async (game, assert) => {
    rowsOpen(game);
    setUp(game, 14);
    game.setSetting("shuffleSongs", false);
    const error = "Choose Closed or Open for the Door of Time when songs are not shuffled.";
    await game.start();
    await clock(game, 500);
    assert.equal(count(game, "settings stamp:"), 0);
    assert.ok(shown(game).includes(error), shown(game));
    game.setSetting("shuffleSongs", true);
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(plan(game)!.seed, 14);
    assert.ok(!shown(game).includes(error));
  }),

  "Title seed: turned on (allowed) on the title, off and on again while it is made: made once it is on, no fault": real(async (game, assert) => {
    setUp(game, 0);
    game.setSetting("seedPickTest", "0.5");
    await game.start();
    await until(game, () => count(game, "settings stamp:") > 0, 4000);
    await game.frames(20);
    game.turnOff();
    await game.frames(60);
    assert.equal(made(game), 0);
    assert.equal(stored(game), "", "no part of a seed stored");
    game.setSetting("seedPickTest", "0.25");
    game.turnOn();
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(made(game), 1, tail(game));
    assert.equal(plan(game)!.seed, of(0.5), "the number picked before is the one made");
    assert.deepEqual(game.faults, []);
  }),

  "Title seed: the game's save is not touched on the title": real(async (game, assert) => {
    const before = JSON.stringify(game.storedData("save") ?? null);
    await onTitle(game, 15);
    await game.frames(60);
    assert.equal(JSON.stringify(game.storedData("save") ?? null), before);
    assert.deepEqual(game.writes ?? [], []);
  }),

  "Title seed: the maps to be read again: the seed is put away and a restart asked, then made on the title; the old number typed back undoes it": real(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 16);
    const first = stored(game);
    await again(game, true);
    game.setSetting("readMaps", true);
    game.setSetting("seed", 17);
    await until(game, () => count(game, "world: to be read again") > 0, 9000);
    await game.frames(5);
    assert.equal(stored(game), "");
    assert.ok(shown(game).includes("Before a new seed can be made, the game's maps must be read"), shown(game));
    game.setSetting("seed", 16);
    await game.frames(5);
    assert.equal(stored(game), first, "the seed in force is stored again");
    assert.ok(!shown(game).includes("Before a new seed"), shown(game));
    game.setSetting("seed", 17);
    await until(game, () => count(game, "world: to be read again") > 1, 9000);
    await again(game, true);
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(plan(game)!.seed, 17, tail(game));
  }),

  "Title seed: bugs 986 and 1061: the maps to be read again and a setting changed: the seed's ID stands under Previous Seed ID, through the restarts; put back, the row is as it was": realOrSkipped(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 0, "0.5");
    const first = stored(game), old = of(0.5);
    await again(game, true);
    const oldId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
    assert.ok(oldId.includes(`-${old}-`), oldId);
    const EARLIER = String(game.setting("seedIdBefore") ?? "");
    const doors = !game.setting("adultDoors");
    game.fresh(); rowsOpen(game); files(game);
    game.setSetting("adultDoors", doors);
    game.setSetting("readMaps", true);
    game.setSetting("seedPickTest", "0.25");
    await until(game, () => count(game, "world: to be read again") > 0, 9000);
    await game.frames(5);
    assert.equal(stored(game), "", "put away");
    assert.equal(game.setting("seedIdBefore"), oldId, "the way back to it is kept");
    // the settings and the number put back: that seed again, and the row
    game.setSetting("adultDoors", !doors);
    game.setSetting("seed", old);
    await until(game, () => stored(game) !== "" || made(game) > 0 || gaveUp(game), 9000);
    assert.equal(stored(game), first, "the seed in force is stored again");
    assert.equal(game.setting("seedIdBefore"), EARLIER, "nothing replaced it");
    // changed once more, and the restarts
    game.setSetting("adultDoors", doors);
    game.setSetting("seed", 77);
    await until(game, () => count(game, "world: to be read again") > 1, 9000);
    await game.frames(5);
    assert.equal(game.setting("seedIdBefore"), oldId);
    await again(game, true);
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(plan(game)!.seed, 77, tail(game));
    assert.equal(game.setting("seedIdBefore"), oldId, "after the new seed is made");
    await again(game, true);
    assert.equal(game.setting("seedIdBefore"), oldId, "and at its start");
    assert.deepEqual(game.faults, []);
  }),

  "Title seed: bug 986: a seed made, put away for the maps' reading, and wanted again: put back to the seed in force, the row is as it was before all of it": realOrSkipped(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 0, "0.5");
    const first = stored(game), old = of(0.5);
    await again(game, true);
    const oldId = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
    const EARLIER = String(game.setting("seedIdBefore") ?? "");
    assert.ok(oldId.includes(`-${old}-`) && EARLIER !== oldId, oldId);
    const doors = !game.setting("adultDoors"), row = (): unknown => game.setting("seedIdBefore");
    game.fresh(); rowsOpen(game); files(game);
    game.setSetting("adultDoors", doors);
    game.setSetting("seedPickTest", "0.25");
    await until(game, () => made(game) > 0 || gaveUp(game));
    await game.frames(5);
    const second = stored(game), its = plan(game)!.seed;
    assert.notEqual(second, first);
    assert.equal(row(), oldId, "a seed made instead");
    game.setSetting("readMaps", true);
    game.setSetting("seed", its === 78 ? 79 : 78);
    await until(game, () => count(game, "world: to be read again") > 0, 9000);
    await game.frames(5);
    assert.deepEqual([stored(game), row()], ["", oldId], "put away for the maps");
    // (the seed made before is wanted again: kept a second time, with nothing put back between)
    game.setSetting("seed", its);
    await until(game, () => stored(game) !== "", 9000);
    assert.deepEqual([stored(game), row()], [second, oldId], "the one made, again");
    game.setSetting("adultDoors", !doors);
    game.setSetting("seed", old);
    await until(game, () => stored(game) === first || gaveUp(game), 9000);
    assert.equal(stored(game), first, "the seed in force is stored again");
    assert.equal(String(row() ?? ""), EARLIER, "nothing replaced it");
    assert.deepEqual(game.faults, []);
  }),

  "Title seed: bug 986: the maps to be read again and only a setting changed that moves no item: the saves stay the seed's, no Previous Seed ID": realOrSkipped(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 0, "0.5");
    await again(game, true);
    const was = String(game.setting("seedIdBefore") ?? "");
    game.fresh(); rowsOpen(game); files(game);
    game.setSetting("chestSizes", otherSizes(game));
    game.setSetting("readMaps", true);
    await until(game, () => count(game, "world: to be read again") > 0, 9000);
    await game.frames(5);
    assert.equal(String(game.setting("seedIdBefore") ?? ""), was);
  }),

  // (the maps' restart plays no seed. In the old seed's folder its saves would open with none in force, and no watch over them)
  "Title seed: the maps to be read again: the restart is not in the old seed's save folder; the old number typed back is": real(async (game, assert) => {
    const next = (): unknown => game.storedData("profile")?.saveFolderNext;
    rowsOpen(game);
    game.setSetting("saveFolderTest", "base");
    await onTitle(game, 16);
    const old = `seed-16-${plan(game)!.ph}`;
    assert.equal(next(), old);
    game.setSetting("saveFolderTest", old);
    await again(game, true);
    game.setSetting("readMaps", true);
    game.setSetting("seed", 17);
    await until(game, () => count(game, "world: to be read again") > 0, 9000);
    await game.frames(5);
    assert.deepEqual([stored(game), next()], ["", "base"], "no seed stored, the mod's base folder");
    game.setSetting("seed", 16);
    await game.frames(5);
    assert.equal(next(), old, "the seed in force stored again, its folder with it");
    game.setSetting("seed", 17);
    await until(game, () => count(game, "world: to be read again") > 1, 9000);
    assert.equal(next(), "base");
    game.setSetting("saveFolderTest", "base");
    await again(game, true);
    await until(game, () => made(game) > 0 || gaveUp(game));
    assert.equal(next(), `seed-17-${plan(game)!.ph}`, tail(game));
  }),

  "Title seed: in play, settings changed while the made seed waits: made again; the seed in force wanted again: play goes on": real(async (game, assert) => {
    rowsOpen(game);
    await onTitle(game, 18);
    game.enterMap(MAP);
    await game.frames(10);
    const first = plan(game)!;
    game.setSetting("chestSizes", otherSizes(game));
    await until(game, () => made(game) > 1 || gaveUp(game));
    assert.notEqual(plan(game)!.st, first.st);
    await game.frames(5);
    assert.equal(game.state().mode, "paused", "held until the restart");
    const kept = stored(game);
    await again(game, true);
    game.enterMap(MAP);
    await game.frames(60);
    await until(game, () => texts(game, "seed 18: ").some((t) => t.includes("played anyway")));   // (check() is over)
    assert.equal(game.state().mode, "play", tail(game));
    game.setSetting("seed", 19);
    await until(game, () => count(game, "play stopped: restart needed") > 0);
    assert.equal(plan(game)!.seed, 19);
    game.setSetting("seed", 18);
    await game.frames(10);
    assert.equal(stored(game), kept);
    assert.equal(game.state().mode, "play", tail(game));
  }),

  "Title seed: in play, settings that can't be made hold play until they are changed": real(async (game, assert) => {
    rowsOpen(game);
    setUp(game, 23);
    game.setSetting("doorOfTime", 2);
    game.setSetting("shuffleSongs", false);
    await game.start();
    game.enterMap(MAP);
    await game.frames(30);
    assert.equal(count(game, "settings stamp:"), 0);
    assert.equal(count(game, "play held: Choose Closed or Open"), 1, tail(game));
    game.setSetting("doorOfTime", 1);
    game.setSetting("makeFault", "throw");
    await until(game, () => gaveUp(game));
    await game.frames(10);
    assert.equal(game.state().mode, "paused");
    const tried = count(game, "settings stamp:");
    await clock(game, 4000);
    assert.equal(count(game, "settings stamp:"), tried, "not tried again and again");
    game.setSetting("makeFault", "");
    game.setSetting("doorOfTime", 0);
    await until(game, () => made(game) > 0);
    await game.frames(10);
    assert.equal(count(game, "play stopped: restart needed"), 1, tail(game));
    assert.equal(game.state().mode, "paused");
  }),
} satisfies Tests;
