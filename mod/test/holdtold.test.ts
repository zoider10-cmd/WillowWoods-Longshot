// A player whose play is held is told what is true, and told it where they can read it (review of the merged line,
// 2026-12-23). In the fake game, as test/alwaysreseed.test.ts: a start is fresh() and the rows the launcher left.

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, pastCheck, plan, setUp, texts } from "./main.test.ts";
import { PARTS, toParts, type Plan } from "../src/plan.ts";
import { older } from "../src/fixcheck.ts";
import { HELD, HOLD_PUT_BACK, HOLD_REFUSED, HOLD_WHAT, REPLACED_SAME, besideHold, failedHoldWhat } from "../src/titleseed.ts";
import { newlyLost } from "./noticefit.ts";
import { MENU_MS, PlayHold } from "../src/playhold.ts";
import { HELD_BY, SETTLE_MS } from "./seedinforce.ts";
import { unreadAtStart } from "../src/seedchange.ts";
import { RETRY_MS, RETRY_TIMES, SeedRules } from "../src/seedrules.ts";
import { NEW_PLACEMENT, PASTE_NOTICES, PRESET_NOTICES, PRESET_VALUES_FEATURE, savedSettings, seedIdOf } from "../src/fixed.ts";

type Assert = { equal: (a: unknown, b: unknown, why?: string) => void; notEqual: (a: unknown, b: unknown, why?: string) => void;
  deepEqual: (a: unknown, b: unknown, why?: string) => void; ok: (v: unknown, why?: string) => void };

const OTHER_VERSION = "told the player: This seed was made by another version of the mod and can't be read.";
const HOW = "told the player: This mod changes some of the game's files even without a seed, so play is held: " +
  "close the game, change it in the launcher and start again, or turn the mod off to play without it.";
const tail = (game: FakeGame) => game.logs.map((l) => l.text.slice(0, 170)).filter((t) => !t.startsWith("map pictures:")).slice(-25).join("\n");
const made = (game: FakeGame) => texts(game, "new seed:").length;
/** frames until a seed is made (or none can be) */
const newSeed = (game: FakeGame): Promise<unknown> =>
  game.waitFor(() => made(game) > 0 || texts(game, "no seed:").length > 0, 3000).catch(() => undefined);
/** (rows main.test.ts setUp writes again: carried over a restart as the player left them) */
const CARRIED = ["chestSizes", "ammoPickups", "rupeeFill", "infiniteAmmo", "fastCrawl", "shuffleSongs", "doorOfTime", "scrubs"];

/** what the title's card says (src/titlepanel.tsx) */
const card = (game: FakeGame): string => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed).map((t) => game.ui.text(t.node)).join(" ");
/** the hold's lines said again (the log's copy of each notice) */
const again = (game: FakeGame, start: string) => texts(game, "said again: " + start).length;
const WHY = "This seed was made by another version of the mod and can't be read.";
const WHAT = HELD + HOLD_WHAT;

/** The mod's one hold with a made-up game. */
function fakeHold() {
  const g = { now: 0, mode: "play", loading: false, start: false, select: false, gameMenu: false, refuse: false, atOnce: false, pauses: 0, live: 0, logs: [] as string[],
    hold: null as unknown as PlayHold, frame: (ms = 16) => { g.now += ms; g.hold.step(); },
    /** some time in a mode, `each` asked at each frame */
    be: (mode: string, ms: number, each: () => void = () => {}) => { g.mode = mode; g.loading = mode === "loading"; for (let t = 0; t < ms; t += 16) { g.frame(); each(); } } };
  g.hold = new PlayHold({
    pause: () => { if (g.refuse) throw new Error("a map is loading"); g.pauses++; g.live++; return { release: () => { g.live--; } }; },
    state: () => ({ mode: g.mode, loading: g.loading }), menuButton: () => g.start, gameMenu: () => g.gameMenu, atOnce: () => g.atOnce, now: () => g.now, log: (t) => g.logs.push(t) });
  return g;
}

/** Quit and Play: `launcher` the rows changed in the launcher with the game closed, `stored` the plan the profile holds.
 *  `title`: seconds spent on the title before the save is loaded (none: loaded at once); `also`: before the start. */
async function restart(game: FakeGame, launcher: Record<string, boolean | number | string> = {}, stored?: string[], title = 0,
  also: (game: FakeGame) => void = () => {}): Promise<void> {
  const seed = Number(game.setting("seed")), kept = CARRIED.map((id) => [id, game.setting(id)] as const), draws = String(game.setting("seedPickTest") ?? "");
  game.fresh();
  setUp(game, seed);
  for (const [id, v] of kept) game.setSetting(id, v as never);
  game.setSetting("seedPickTest", draws);
  if (stored) for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, stored[k] ?? "");
  for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
  also(game);
  await game.frames(1);
  if (title) { await game.frames(title, { dt: 1 }); return; }
  game.enterMap(MAP_A);
  await game.frames(HELD_BY);
}
/** A seed made (typed 777, or the mod's pick), then a start that finds it kept by another version of the mod: its plan
 *  cannot be read. Returns the number and the parts as that version left them. */
async function unreadable(game: FakeGame, typed: boolean): Promise<{ n: number; parts: string[] }> {
  setUp(game, typed ? 777 : 0);
  game.setSetting("seedPickTest", "0.5");
  await game.start();
  game.enterMap(MAP_A);
  await newSeed(game);
  if (made(game) !== 1) throw new Error("no first seed\n" + tail(game));
  const n = Number(game.setting("seed"));
  const parts = toParts({ ...plan(game)!, v: 999 } as unknown as Plan);
  await restart(game, {}, parts);
  return { n, parts };
}
function held(game: FakeGame, assert: Assert, n: number, why: string): void {
  assert.equal(made(game), 0, `${why}: no seed made\n` + tail(game));
  assert.equal(plan(game), null, `${why}: the stored plan is as it was`);
  assert.equal(Number(game.setting("seed")), n, `${why}: the Seed number`);
  assert.equal(texts(game, OTHER_VERSION).length, 1, `${why}: the reason said\n` + tail(game));
  assert.equal(texts(game, HOW).length, 1, `${why}: what to do said`);
  assert.equal(game.paused, true, `${why}: play held`);
}
const both = (name: string, run: (game: FakeGame, assert: Assert, typed: boolean) => Promise<void>): Tests =>
  Object.fromEntries([true, false].map((typed) => [`${name} (${typed ? "a typed" : "a picked"} number)`,
    { fake: true, run: (game: FakeGame, assert: Assert) => run(game, assert, typed) }])) as Tests;

export default {
  // The hold of a seed another version kept says "close the game, change it in the launcher and start again": a seed
  // setting changed there must be a way out, as another number is (before: only the number was; the settings did nothing).
  ...both("A seed kept by another version: held with nothing changed, start after start, nothing made", async (game, assert, typed) => {
    const { n } = await unreadable(game, typed);
    held(game, assert, n, "the first start");
    for (const k of [2, 3]) { await restart(game); held(game, assert, n, `start ${k}, nothing changed`); }
    // (a row no seed is made of is no change)
    await restart(game, { rupeeFill: !game.setting("rupeeFill") });
    held(game, assert, n, "a row that works during a game changed");
  }),
  ...both("A seed kept by another version: a seed setting changed in the launcher makes the new seed", async (game, assert, typed) => {
    const { n } = await unreadable(game, typed);
    held(game, assert, n, "the first start");
    await restart(game);
    held(game, assert, n, "the second start, nothing changed");
    await restart(game, { chestSizes: !game.setting("chestSizes") });
    await newSeed(game);
    assert.equal(made(game), 1, "a new seed is made\n" + tail(game));
    assert.equal(texts(game, OTHER_VERSION).length, 0, "and the hold is not said again");
    const now = plan(game);
    assert.ok(now, "the stored plan can be read");
    if (typed) assert.equal(now!.seed, n, "the player's number is kept");
    else assert.notEqual(now!.seed, n, "a number the mod picked: a new one is picked");
    assert.equal(Number(game.setting("seed")), now!.seed);
    // (the restart plays it)
    await restart(game);
    assert.equal(made(game), 0, tail(game));
    assert.equal(texts(game, "check:").length, 1, "played\n" + tail(game));
    await pastCheck(game);   // (play waits for the start's check of the seed kept)
    assert.equal(game.paused, false, "play goes on once the check has ended\n" + tail(game));
  }),
  ...both("A seed kept by another version: the game closed before the new seed is stored, the next start finds the change again", async (game, assert, typed) => {
    const { n, parts } = await unreadable(game, typed);
    held(game, assert, n, "the first start");
    game.fresh();
    setUp(game, n);
    for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
    game.setSetting("chestSizes", !game.setting("chestSizes"));
    await game.frames(1);
    assert.equal(made(game), 0);
    await restart(game, {}, parts);
    await newSeed(game);
    assert.equal(made(game), 1, "the change is found again at the next start\n" + tail(game));
  }),
  ...both("A seed kept by another version: another Seed number makes that number's seed", async (game, assert, typed) => {
    const { n } = await unreadable(game, typed);
    held(game, assert, n, "the first start");
    await restart(game, { seed: 4242, seedPicked: 0 });
    await newSeed(game);
    assert.equal(made(game), 1, "a new seed is made\n" + tail(game));
    assert.equal(plan(game)!.seed, 4242);
    assert.equal(texts(game, OTHER_VERSION).length, 0);
  }),
  // (a pasted Seed ID is the player's own choice of a seed: made, whatever is known of the rows, as for any seed)
  "A seed kept by another version: a Seed ID pasted in the launcher with that seed's own number is made": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const first = plan(game)!;
      const id = seedIdOf(777, savedSettings(NEW_PLACEMENT, false, first.options));
      const parts = toParts({ ...first, v: 999 } as unknown as Plan);
      await restart(game, {}, parts);
      held(game, assert, 777, "the first start");
      await restart(game, { seedIdPaste: id });
      await newSeed(game);
      assert.equal(made(game), 1, "the pasted seed is made\n" + tail(game));
      assert.equal(plan(game)?.seed, 777);
      assert.equal(texts(game, OTHER_VERSION).length, 0, "not held");
      // (the game closed before it was stored: the paste is still made at the next start)
      game.fresh();
      setUp(game, 777);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
      game.setSetting("seedIdPaste", id);
      await game.frames(1);
      await restart(game, {}, parts);
      await newSeed(game);
      assert.equal(made(game), 1, "made at the start after the one closed early\n" + tail(game));
    },
  },
  // (a number the mod picked goes back to Random for the new seed: with the game closed before that seed is stored and
  //  the setting put back, the old number comes back, as for any seed, and the seed is held as it was)
  "A seed kept by another version (a picked number): the game closed before the new seed is stored, the setting put back: the number is back": {
    fake: true, run: async (game, assert) => {
      const { n, parts } = await unreadable(game, false);
      held(game, assert, n, "the first start");
      const was = game.setting("chestSizes");
      game.fresh();
      setUp(game, n);
      game.setSetting("seedPicked", n);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
      game.setSetting("chestSizes", !was);
      await game.frames(1);   // (closed at once: a new number is picked, no seed stored)
      const next = Number(game.setting("seed"));
      assert.notEqual(next, n, "another number for the new seed\n" + tail(game));
      assert.equal(made(game), 0);
      game.fresh();
      setUp(game, next);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
      game.setSetting("chestSizes", was as never);
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(HELD_BY);   // (play is held once the picture is there: bug 987)
      assert.equal(Number(game.setting("seed")), n, "the old number is put back\n" + tail(game));
      held(game, assert, n, "the settings as they were: held as before");
    },
  },
  ...both("A seed kept by another version: the new seed made of a changed setting says what it replaces", async (game, assert, typed) => {
    const { n } = await unreadable(game, typed);
    await restart(game, { chestSizes: !game.setting("chestSizes") }, undefined, 8);   // (made on the title)
    await game.waitFor(() => made(game) > 0, 3000).catch(() => undefined);
    await game.frames(5);
    assert.equal(made(game), 1, tail(game));
    const now = plan(game)!.seed;
    const line = typed ? REPLACED_SAME(n) : `Your settings changed, so a new seed was made: seed ${now} replaces seed ${n}.`;
    assert.ok(card(game).includes(line), "the title's card: " + card(game));
    assert.ok(!/paste its Seed ID|saves are kept/.test(card(game)), "its Seed ID is not known, and another version's would be refused: " + card(game));
  }),
  "A seed kept by another version: unreadAtStart, case by case": (_game, assert) => {
    const rows = { a: 1, b: true, c: 0 }, held = { mark: "m1", rows, plan: "p" };
    const at = (o: Partial<Parameters<typeof unreadAtStart>[0]>) =>
      unreadAtStart({ plan: "p", held, rows, mark: "m1", settingsError: false, inPlay: false, pasted: false, ...o });
    assert.deepEqual([at({}).replace, at({}).record], [false, true], "nothing changed: held, recorded again");
    assert.deepEqual([at({ held: null }).replace, at({ held: null }).record], [false, true], "the first held start records");
    assert.deepEqual([at({ plan: "q", rows: { ...rows, a: 2 } }).replace, at({ plan: "q" }).record], [false, true], "a record of another unreadable plan is not compared with");
    assert.deepEqual(at({ rows: { ...rows, a: 2 } }), { replace: true, record: false, rows: ["a"], why: "" });
    // (another mark: the mod was updated between two held starts. Every row other than the record's counts, one put
    //  back to its default too: the seed cannot be played, so a wrong yes costs nothing a no would keep)
    assert.deepEqual(at({ mark: "m2", rows: { ...rows, a: 2 } }).rows, ["a"], "another mark, a row at its default now");
    assert.equal(at({ mark: "m2", rows: { ...rows, a: 2 } }).replace, true);
    assert.deepEqual([at({ mark: "m2" }).replace, at({ mark: "m2" }).record], [false, true], "another mark, nothing changed");
    // (a row the record lacks: new with the update. Off its default the player moved it; at its default, and under the
    //  same mark, it proves nothing)
    const defaults = { a: 0, b: true, c: 0, d: 0 };
    assert.deepEqual(at({ mark: "m2", rows: { ...rows, d: 5 }, defaults }), { replace: true, record: false, rows: ["d"], why: "" }, "a row new with the update, moved");
    assert.deepEqual([at({ mark: "m2", rows: { ...rows, d: 0 }, defaults }).replace, at({ mark: "m2", rows: { ...rows, d: 0 }, defaults }).record], [false, true], "at its default");
    assert.equal(at({ rows: { ...rows, d: 5 }, defaults }).replace, false, "the same mark: cannot be compared");
    // refused settings and a game already in play: nothing made, and nothing recorded (the next start finds the change)
    for (const o of [{ settingsError: true }, { inPlay: true }]) {
      const r = at({ ...o, rows: { ...rows, a: 2 } });
      assert.deepEqual([r.replace, r.record], [false, false], JSON.stringify(o));
      const p = at({ ...o, pasted: true });
      assert.deepEqual([p.replace, p.record], [false, false], "a paste too: " + JSON.stringify(o));
    }
    // a pasted Seed ID: made, whatever the rows and the record
    for (const o of [{}, { held: null }, { mark: "m2" }, { plan: "q" }]) assert.equal(at({ ...o, pasted: true }).replace, true, "pasted: " + JSON.stringify(o));
    assert.equal(at({ pasted: true }).record, false);
  },

  // (no seed is played then: nothing is written for one. Dampe's race's RaceWon followed the Hookshot's flag there, in
  //  the frames the game reads "play": here a pause the game refuses)
  "A seed kept by another version, and one of other game files: RaceWon is not written": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const first = plan(game)!;
      for (const parts of [toParts({ ...first, v: 999 } as unknown as Plan), toParts({ ...first, fp: "ffffffff" })]) {
        await restart(game, {}, parts, 0, (g) => { g.allowPause(false); g.setFlag("IsGet.Item_Hookshot", 1, { kind: "bool" }); g.setFlag(":RaceWon", 0, { kind: "bool" }); });
        await game.frames(60);
        assert.equal(game.flag(":RaceWon"), 0, "no seed is played: nothing written\n" + tail(game));
      }
    },
  },

  // A hold found at the start was said once, at the start, while the picture may still be loading and long before a
  // save is loaded: the player then saw a game that stands still, with no words. Every hold is said as the too-old
  // Longshot's always was: on the title's card, again when play is held, and every 15 s while it is.
  "A hold found at the start (a seed of another version): on the title's card, said again when play is held and every 10 s while it is": {
    fake: true, run: async (game, assert) => {
      const { parts } = await unreadable(game, true);
      await restart(game, {}, parts, 30);   // (30 s on the title: the start's notices are long gone)
      assert.equal(texts(game, "told the player: " + WHY).length, 1, "said at the start");
      assert.ok(card(game).includes(WHY), "the title's card says why: " + card(game));
      assert.ok(card(game).includes(WHAT), "and what to do: " + card(game));
      assert.equal(again(game, WHY), 0, "nothing is said again on the title: the card has it");
      game.enterMap(MAP_A);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "play is held");
      assert.equal(again(game, WHY), 1, "the reason is said again when play is held\n" + tail(game));
      assert.equal(again(game, WHAT), 1, "and what to do");
      // (every 10 s: Longshot shows a notice for 10 s at most, so at any longer pace there are seconds with no words)
      await game.frames(8, { dt: 1 });
      assert.equal(again(game, WHY), 1, "not before 10 s");
      await game.frames(3, { dt: 1 });
      assert.equal(again(game, WHY), 2, "again after 10 s held\n" + tail(game));
      assert.equal(again(game, WHAT), 2);
      await game.frames(11, { dt: 1 });
      assert.equal(again(game, WHY), 3);
      assert.deepEqual(game.faults, []);
    },
  },
  "A hold found at the start (the game's files changed): on the title's card, said again when play is held": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const why = "The game's files changed since this seed was made, so it may not fit: it is not played.";
      await restart(game, {}, toParts({ ...plan(game)!, fp: "ffffffff" }), 30);
      assert.equal(texts(game, "told the player: " + why).length, 1);
      assert.ok(card(game).includes(why) && card(game).includes(WHAT), card(game));
      game.enterMap(MAP_A);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true);
      assert.deepEqual([again(game, why), again(game, WHAT)], [1, 1], tail(game));
    },
  },
  "A hold: each line it says is an approved one and fits a notice whole": (_game, assert) => {
    for (const what of [HOLD_WHAT, HOLD_REFUSED, HOLD_PUT_BACK]) assert.equal(newlyLost(HELD + what), "", what);
    for (const why of [WHY, "The game's files changed since this seed was made, so it may not fit: it is not played.",
      "The seed's chest rewards could not be set up."]) assert.equal(newlyLost(why), "", why);
  },

  // One owner of the game's pause (src/playhold.ts): the hold lets the game's own menu open at Start, as the save
  // guard's always did, and the title is not held.
  "A hold lets go at Start for the game's menu, is taken again when none opens, and is not kept on the title": {
    fake: true, run: async (game, assert) => {
      const { n } = await unreadable(game, true);
      held(game, assert, n, "the start");
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      assert.equal(game.paused, false, "let go: the game's own menu can open");
      game.input.setPad({ buttons: { plus: false } });
      await game.frames(130);
      assert.equal(game.paused, false, "two seconds on it is still let go: room for the second press, which opens the menu");
      await game.frames(70);
      assert.equal(game.paused, true, "no menu in three seconds: held again");
      game.input.setPad({ buttons: { minus: true } });
      await game.frames(3);
      game.input.setPad({ buttons: { minus: false } });
      assert.equal(game.paused, true, "Select lets nothing go");
      game.input.setPad({ buttons: { plus: true } });
      await game.frames(3);
      game.input.setPad({ buttons: { plus: false } });
      assert.equal(game.paused, false, "Start lets go again at once: no dead time after a let-go that opened no menu");
      game.toTitle();
      await game.frames(30);
      assert.equal(game.paused, false, "the title is not held");
      assert.ok(card(game).includes(WHY), "its card says why: " + card(game));
      game.enterMap(MAP_A);
      await game.frames(HELD_BY);
      assert.equal(game.paused, true, "held again in play");
      assert.deepEqual(game.faults, []);
    },
  },

  "The mod's one hold of play: one pause for all who want it, let go only when no one does": (_game, assert) => {
    const g = fakeHold();
    g.frame();
    assert.equal(g.hold.holding, false, "no one wants it");
    g.hold.keep("seed");
    const save = g.hold.hold("save");
    assert.deepEqual([g.hold.holding, g.pauses, g.live], [true, 1, 1], "two want it: one pause");
    save.release();
    assert.equal(g.live, 1, "one still wants it");
    g.hold.drop("seed");
    assert.deepEqual([g.hold.holding, g.hold.wanted, g.live], [false, false, 0], "no one wants it: let go");
    // a refused pause: asked again each frame, said once; hold() throws and keeps no want
    g.refuse = true;
    let threw = false;
    try { g.hold.hold("save"); } catch { threw = true; }
    assert.deepEqual([threw, g.hold.wanted], [true, false], "hold(): the refusal is the caller's");
    g.hold.keep("seed");
    g.frame(); g.frame();
    assert.deepEqual([g.hold.holding, g.hold.wanted], [false, true]);
    assert.equal(g.logs.filter((t) => t.startsWith("play hold: not held yet")).length, 1, "said once");
    g.refuse = false; g.frame();
    assert.equal(g.live, 1, "taken as soon as the game allows it");
  },
  // The let-go for the game's menu is the one way play runs under a hold, so it is as small as the menu needs: Start
  // alone, MENU_MS (three seconds); it ends in any mode (a chest's scene, a talk or a door begun in it does not run on),
  // but not into the game's menu, a load or the title.
  "The mod's one hold of play: Start alone lets go, for three seconds by the clock, and again at once when no menu opened (bug 985)": (_game, assert) => {
    // (the game reads the buttons of a frame before the mod's script runs, so the press that ends the pause opens
    //  nothing, and the player presses again: seen in the game, 0 of 19 single presses and 9 of 9 second ones. A second
    //  was too short for one 1.5 s later, and for 10 s after it Start did nothing at all. Counted in time, not frames: a
    //  slow frame rate must not make it longer.)
    assert.equal(MENU_MS, 3000);
    const g = fakeHold();
    g.hold.keep("seed");
    assert.equal(g.live, 1);
    g.select = true; g.frame(); g.frame(); g.select = false;
    assert.equal(g.live, 1, "Select lets nothing go");
    g.start = true; g.frame(); g.start = false;
    assert.deepEqual([g.live, g.hold.forMenu], [0, true], "Start: let go");
    g.hold.drop("seed"); g.hold.keep("seed");   // (one who wants it asks again meanwhile)
    assert.equal(g.live, 0, "not taken again while the menu may open");
    // (by the clock: 29 frames of 100 ms are within the three seconds, and 9 frames at 3 a second are past them)
    for (let k = 0; k < 29; k++) g.frame(100);
    assert.equal(g.live, 0, "within them");
    g.mode = "movie";   // (a scene begun in the let-go: held all the same when it ends)
    g.frame(100); g.frame(100);
    assert.equal(g.live, 1, "no menu in MENU_MS: held again, in a scene too");
    {
      const slow = fakeHold();
      slow.hold.keep("seed");
      slow.start = true; slow.frame(334); slow.start = false;
      for (let k = 0; k < 8; k++) slow.frame(334);
      assert.equal(slow.live, 0, "at 3 frames a second: still within them");
      slow.frame(334);
      assert.equal(slow.live, 1, "and over after it, not after 30 frames");
    }
    g.mode = "paused";
    g.start = true; g.frame(); g.start = false;
    assert.equal(g.live, 0, "Start lets go again at once");
    // the game's menu opens: nothing held while it is up, however long; closed: held, and Start works at once again
    g.gameMenu = true; g.mode = "paused"; g.frame(); g.frame(60000);
    assert.equal(g.live, 0, "nothing held while the game's own menu is up");
    g.gameMenu = false; g.be("play", SETTLE_MS + 50);
    assert.equal(g.live, 1, "the menu closed, and play gone on: held again");
    g.start = true; g.frame(); g.start = false;
    assert.equal(g.live, 0, "a let-go that opened the menu does not shut the next out");
  },
  "The mod's one hold of play: a load, a new game or the title is not held, and a reading of title under the hold is no title": (_game, assert) => {
    const g = fakeHold();
    g.hold.keep("seed");
    // (Longshot reads "title" after 90 s without a player update, a mod's pause included: the hold stays)
    g.mode = "title"; g.frame(); g.frame();
    assert.equal(g.live, 1, "a reading of title while held is no title");
    g.hold.loaded();
    assert.equal(g.live, 0, "save.loaded: let go");
    g.frame(); g.frame();
    assert.equal(g.live, 0, "the title is not held");
    g.mode = "loading"; g.loading = true; g.frame();
    assert.equal(g.live, 0, "nor a load");
    g.be("play", SETTLE_MS + 50);
    assert.equal(g.live, 1, "in play again: held, the want was kept");
    // (a let-go is the save's that was played: a load ends it)
    g.start = true; g.frame(); g.start = false;
    assert.equal(g.live, 0);
    g.hold.loaded();
    g.be("play", SETTLE_MS + 50);
    assert.equal(g.live, 1, "held in the save loaded");
    g.start = true; g.frame(); g.start = false;
    assert.equal(g.live, 0, "and Start lets go there at once");
  },
  // Bug 987: the picture fades in after a load, in play; a hold taken at its first frame left it black for good (25
  // pictures of 25, in two rooms). In the play kit's pictures after a load the last black one is 1.1 s into play.
  "The mod's one hold of play (bug 987): wanted at a load it counts at once, and the pause is taken once the picture is there": (_game, assert) => {
    assert.ok(SETTLE_MS >= 2000, "well past the 1.1 s at which the picture was still black");
    const g = fakeHold();
    g.hold.loaded();
    g.hold.keep("seed");
    const open = (why: string) => () => { assert.deepEqual([g.live, g.hold.wanted], [0, true], why); };
    g.be("title", 5000, open("the title")); g.be("loading", 3000, open("a load"));
    g.be("play", SETTLE_MS - 200, open("the picture fades in"));
    g.be("loading", 500, open("loaded once more, by a door")); g.be("movie", 5000, open("a scene as he arrives"));
    g.be("play", SETTLE_MS - 200, open("counted anew"));
    g.be("play", 250);
    assert.equal(g.live, 1, "held");
    // (let go for the menu and none opened: no fade to wait for)
    g.start = true; g.frame(); g.start = false;
    g.be("play", MENU_MS - 50, () => assert.equal(g.live, 0));
    g.be("play", 80);
    assert.equal(g.live, 1, "taken again at once");
    // (three frames a second: the fade is the game's, by its frames)
    g.hold.loaded(); g.be("loading", 100);
    g.mode = "play"; g.loading = false;
    for (let k = 0; k < 10; k++) g.frame(334);
    assert.equal(g.live, 0, "3.3 s by the clock, ten frames of the game's");
    for (let k = 0; k < 20; k++) g.frame(334);
    assert.equal(g.live, 1);
    // (wanted in the middle of play: at once, as ever)
    const h = fakeHold();
    h.hold.loaded(); h.be("loading", 500); h.be("play", 10000);
    h.hold.keep("seed");
    assert.equal(h.live, 1);
  },
  // (while the seed is made or its check runs a pot gives the game's own item, bug 642: not a frame of play is let through)
  "The mod's one hold of play: what may not wait for the picture holds in the first frame of play, and not on the title or in a load": (_game, assert) => {
    const g = fakeHold();
    g.atOnce = true; g.mode = "title";
    g.hold.loaded();
    g.hold.keep("seed");
    for (const mode of ["title", "movie", "loading"]) g.be(mode, 500, () => assert.equal(g.live, 0, mode));
    g.be("play", 10);
    assert.equal(g.live, 1, "the first frame of play");
    g.atOnce = false;
    g.be("paused", 500);
    assert.equal(g.live, 1, "another reason goes on with it: no play in between");
  },
  // (each press on Start is play on a save whose seed is half made: a pot broken in it gives the game's own item)
  "The mod's one hold of play: while the seed is made or checked Start lets go for a second, and after one that opened no menu not again for ten": (_game, assert) => {
    const g = fakeHold();
    const press = (): void => { g.start = true; g.frame(); g.start = false; g.frame(); };
    g.atOnce = true;
    g.hold.loaded(); g.hold.keep("seed"); g.be("loading", 100); g.be("play", 50);   // (a save loaded, or a New Game, in the middle of it)
    assert.equal(g.live, 1);
    let free = 0;
    for (let k = 0; k < 40; k++) { press(); g.be("play", 200, () => { if (!g.live) free += 16; }); }
    assert.ok(free <= 1100, `tapped for 9 s: ${free} ms of play`);
    g.be("play", 3000); press();
    assert.equal(g.live, 0, "after ten seconds once more");
    // (the menu opened in that second: no wait after it, for the way out stands in it)
    g.gameMenu = true; g.be("paused", 3000); g.gameMenu = false; g.be("play", SETTLE_MS + 100);
    assert.equal(g.live, 1);
    press();
    assert.equal(g.live, 0);
    g.be("play", 1100);
    assert.equal(g.live, 1, "held again after a second");
    press();
    assert.equal(g.live, 1);
    // (made and checked, another reason goes on: Start is as at every hold; and a load ends the wait)
    g.atOnce = false; press();
    assert.equal(g.live, 0);
    g.be("play", 2500, () => assert.equal(g.live, 0));
    g.be("play", 600);
    assert.equal(g.live, 1);
    g.atOnce = true; press(); g.be("play", 1100); press();
    assert.equal(g.live, 1);
    g.hold.loaded(); g.be("loading", 100); g.be("play", 50); press();
    assert.equal(g.live, 0, "another save: at once");
  },
  // Bug 995: 'Title Screen' chosen in the menu the card sends the player to, and the hold, taken as the menu closed, stopped
  // the game on its way: black for 47 s and 72 s, until Start was pressed once more.
  "The mod's one hold of play (bug 995): once the game's menu was open it stops no way out of the save, and is taken again when play has gone on": (_game, assert) => {
    for (const steps of [0, 400, 1000]) for (const by of ["Start", "a death"]) for (const way of ["title", "slot", "new game", "try again"]) {
      const g = fakeHold(), why = `${way}, by ${by}, ${steps} ms of play before the way out`;
      const free = (): void => assert.equal(g.live, 0, `${why}: ${g.mode}`);
      g.hold.keep("save"); g.frame();
      if (by === "Start") { g.start = true; g.frame(); g.start = false; } else g.hold.loaded();   // (he dies before the hold is taken)
      g.be("play", 500, free);
      g.gameMenu = true; g.be("play", 250, free); g.be("paused", 8000, free);   // (told at once, the mode a quarter of a second later)
      g.gameMenu = false; g.be("play", steps, free); g.be("paused", 2000, free);   // (chosen: it closes, the picture goes black)
      g.be("loading", 1500, free);
      if (way === "title") { g.be("title", 20000, free); g.be("movie", 30000, free); g.be("title", 500, free); }
      if (way === "new game") { g.hold.loaded(); g.be("loading", 500, free); g.be("movie", 20000, free); } else g.hold.loaded();
      if (way === "title") { g.be("title", 5000, free); continue; }
      g.be("play", SETTLE_MS - 100, free);
      g.be("play", 200);
      assert.equal(g.live, 1, `${why}: still wanted in the save loaded: held`);
    }
    // (the menu closed again, and nothing chosen)
    const g = fakeHold();
    g.hold.keep("save"); g.start = true; g.frame(); g.start = false;
    g.gameMenu = true; g.be("paused", 5000);
    g.gameMenu = false; g.be("play", SETTLE_MS - 100, () => assert.equal(g.live, 0));
    g.be("play", 200);
    assert.equal(g.live, 1);
  },
  // Longshot's state.rs: "back at the title from the game over screen, its pause stays set". Read as the game's own menu,
  // it kept the next save loaded from ever being held.
  "The mod's one hold of play: the game's pause told as up since a Game Over keeps no save loaded after it from being held": (_game, assert) => {
    const g = fakeHold();
    g.gameMenu = true; g.be("paused", 5000);   // (he dies; "Quit" chosen)
    g.be("title", 5000); g.be("loading", 1000);
    g.hold.loaded(); g.hold.keep("save");
    g.be("play", SETTLE_MS - 100, () => assert.equal(g.live, 0, "the picture first"));
    g.be("play", 200);
    assert.deepEqual([g.live, g.hold.menuUp], [1, false], "held: Link steps, so no menu is up");
    // (and the way out stands open under the same telling)
    g.start = true; g.frame(); g.start = false;
    g.be("paused", 100); g.be("play", 2000, () => assert.equal(g.live, 0, "room for the second press"));
    g.be("paused", 8000, () => assert.equal(g.live, 0, "the menu opened"));
    g.be("play", SETTLE_MS + 100);
    assert.equal(g.live, 1);
  },
  // What the card promises: "Press Start twice to open the pause menu and leave this save." The game as it was seen: a
  // press opens its menu when it is not paused at the frame's start, and it reads the button before the mod does.
  "The mod's one hold of play (bug 985): two presses of Start open the game's menu, with up to 2.5 s between them, first try and every try after": (_game, assert) => {
    for (const gap of [170, 300, 580, 800, 1500, 2000, 2500]) {
      const g = fakeHold();
      let was = false;
      const frame = (): void => { if (g.start && !was && g.live === 0) { g.gameMenu = true; g.mode = "paused"; } was = g.start; g.frame(); };
      const press = (): void => { g.start = true; frame(); frame(); g.start = false; frame(); };
      const wait = (ms: number): void => { for (let k = 0; k < ms / 16; k++) frame(); };
      g.hold.keep("seed");
      wait(100);
      for (const time of ["the first time", "after a press left alone", "again"]) {
        press();
        assert.deepEqual([g.gameMenu, g.live], [false, 0], `${gap} ms, ${time}: the first press lets go, and opens nothing`);
        if (time === "after a press left alone") { wait(MENU_MS); assert.equal(g.live, 1, `${gap} ms: held again after it`); press(); }
        wait(gap - 48);
        press();
        assert.deepEqual([g.gameMenu, g.live], [true, 0], `${gap} ms, ${time}: the second opens the menu`);
        wait(10000);
        assert.equal(g.live, 0, `${gap} ms, ${time}: nothing held under the menu`);
        g.gameMenu = false; g.mode = "play";
        wait(5000);
        assert.equal(g.live, 1, `${gap} ms, ${time}: the menu closed: held again`);
      }
    }
  },

  // The seed's reward rules (src/seedrules.ts): all out and all back in one call, however many; a rule that fails to go
  // back is tried again each second, RETRY_TIMES times, and said once.
  "The seed's reward rules: several hundred are taken out and put back in one call each; one that fails to go back is tried again each second": (_game, assert) => {
    const inGame = new Set<number>(), logs: string[] = [];
    let now = 0, refuse = new Set<number>(), puts = 0;
    const rules = new SeedRules<number>((n) => { puts++; if (refuse.has(n)) throw new Error("LimitError"); inGame.add(n); return { remove: () => inGame.delete(n) }; },
      () => now, (text) => logs.push(text));
    const handles = Array.from({ length: 600 }, (_, n) => rules.add(n));
    assert.equal(inGame.size, 600);
    rules.stand(true);
    assert.equal(puts, 600, "standing already: nothing done");
    rules.stand(false);
    assert.equal(inGame.size, 0, "all out in the one call");
    const late = rules.add(600);   // (a rule added while they are out: not in the game yet)
    assert.equal(inGame.size, 0);
    handles[5]!.remove();           // (and one taken away meanwhile: not put back)
    rules.stand(true);
    assert.equal(inGame.size, 600, "all back in the one call: 599 and the one added since");
    assert.ok(inGame.has(600) && !inGame.has(5));
    assert.deepEqual(logs, ["seed rules: 600 reward rules taken out: the save is another seed's", "seed rules: 600 reward rules put back: the save is not another seed's"]);
    assert.equal(late.remove(), true);
    assert.equal(inGame.size, 599);
    // two rules the game refuses when they go back: tried again each second, said once, back when it takes them
    rules.stand(false);
    refuse = new Set([7, 8]);
    logs.length = 0;
    rules.stand(true);
    assert.equal(inGame.size, 597);
    assert.equal(logs.filter((t) => t.includes("not put back")).length, 1, logs.join(" | "));
    now += RETRY_MS - 1; rules.stand(true);
    assert.equal(inGame.size, 597, "not before a second");
    now += 1; rules.stand(true);
    assert.equal(inGame.size, 597, "tried, refused again");
    refuse = new Set([8]);
    now += RETRY_MS; rules.stand(true);
    assert.equal(inGame.size, 598, "one taken at the next try");
    refuse = new Set();
    now += RETRY_MS; rules.stand(true);
    assert.equal(inGame.size, 599, "the other at the one after");
    assert.equal(logs.filter((t) => t.includes("not put back")).length, 1, "said once");
    assert.equal(logs.filter((t) => t.includes("are back")).length, 1);
    // never taken: given up after RETRY_TIMES tries, and tried afresh at the next load
    rules.stand(false);
    refuse = new Set([9]);
    rules.stand(true);
    const before = puts;
    for (let k = 0; k < RETRY_TIMES + 5; k++) { now += RETRY_MS; rules.stand(true); }
    assert.equal(puts - before, RETRY_TIMES, "tried RETRY_TIMES times, no more");
  },

  // Longshot shows three notices of a mod and drops the OLDEST for a fourth: at a start the hold's reason is the
  // oldest, so with the preset's and the paste's notices after the pair the player read what to do and not why.
  "Notices beside a hold: one of the start's own at most (the paste's first), so the hold's pair stays; without a hold both": (_game, assert) => {
    assert.deepEqual(besideHold(false, "paste", "preset"), ["preset", "paste"], "no hold: as before");
    assert.deepEqual(besideHold(false, null, "preset"), ["preset"]);
    assert.deepEqual(besideHold(false, null, null), []);
    assert.deepEqual(besideHold(true, "paste", "preset"), ["paste"], "the pair and one more are three");
    assert.deepEqual(besideHold(true, null, "preset"), ["preset"]);
    assert.deepEqual(besideHold(true, "paste", null), ["paste"]);
  },
  "Notices beside a hold: a start with a hold, a preset filled in and a refused paste says the hold's pair and the paste's": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const parts = toParts({ ...plan(game)!, v: 999 } as unknown as Plan);
      // (the first start that finds the seed unreadable; an older Longshot, where the mod's own start fills a
      //  launcher's preset in and says so)
      await restart(game, { preset: 4, seedIdPaste: "hello" }, parts, 0, (g) => g.removeFeature(PRESET_VALUES_FEATURE as never));
      const said = texts(game, "told the player: ");
      assert.equal(texts(game, "told the player: " + WHY).length, 1, said.join(" | "));
      assert.equal(texts(game, "told the player: " + WHAT).length, 1);
      assert.equal(texts(game, "told the player: " + PASTE_NOTICES.notId).length, 1, "the paste's refusal is the player's own act: said");
      assert.equal(texts(game, "told the player: Preset").length, 0, "the preset's notice is left out: " + said.join(" | "));
      assert.ok(said.length <= 3, "three notices at most: " + said.join(" | "));
      assert.equal(game.paused, true);
      assert.equal(texts(game, "not said beside the hold: " + PRESET_NOTICES.atStart("Default", 0)).length, 1, "the log has it\n" + tail(game));
    },
  },

  // KEPT ("This seed keeps its original settings. To use your new settings ... change one of them again") is for a
  // seed whose settings differ from the menu's. The plan's stamp holds the mod's build version too (fixed.ts
  // settingsStamp), so by the stamp the first update of the mod said it to every player who had changed nothing, and
  // following it costs them the seed they are playing.
  "KEPT: a seed whose stamp alone differs (the mod was updated, no setting changed) is played with nothing said": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const first = plan(game)!;
      assert.ok(first.options !== undefined, "the plan says what it was made with");
      await restart(game);
      assert.equal(texts(game, "check:").length, 1, "played\n" + tail(game));
      assert.equal(texts(game, "told the player: This seed keeps").length, 0);
      // (the same seed as an older build of the mod stamped it)
      await restart(game, {}, toParts({ ...first, st: "00000000" }));
      assert.equal(made(game), 0, tail(game));
      assert.equal(texts(game, "check:").length, 1, "played\n" + tail(game));
      await pastCheck(game);
      assert.equal(game.paused, false);
      assert.deepEqual(texts(game, "told the player: This seed keeps"), [], "no setting differs from the seed's own: nothing to say");
      assert.equal(texts(game, "seed 777 was made with other settings (00000000").length, 1, "the log still says the stamps differ");
    },
  },

  // The other half of KEPT above. That one holds only while NEW_PLACEMENT stays the number the seed was made with: a
  // stored plan is read back only if its number is this build's own (src/plan.ts fromParts). So raising NEW_PLACEMENT
  // stops EVERY seed in play at the player's next update (bug 1229): play is held and the seed can't be gone on with.
  // This is what the mod does today, said here so that nobody raises the number believing that old seeds play on.
  "Raising the placement number stops every seed in play: a stored plan of another placement number is held, not played": {
    fake: true, run: async (game, assert) => {
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game);
      const mine = plan(game)!;
      assert.equal(mine.pl, NEW_PLACEMENT, "the plan names the number it was made with");
      // (nothing else of it differs: with this build's own number the same parts are played)
      await restart(game, {}, toParts({ ...mine }));
      assert.equal(texts(game, "check:").length, 1, "played\n" + tail(game));
      assert.equal(texts(game, OTHER_VERSION).length, 0);
      for (const [pl, why] of [[NEW_PLACEMENT - 1, "a seed from before the number was raised"], [NEW_PLACEMENT + 1, "a seed of a later number"]] as const) {
        const parts = toParts({ ...mine, pl });
        await restart(game, {}, parts);
        held(game, assert, 777, why);
        assert.equal(texts(game, "check:").length, 0, `${why}: not played`);
        await restart(game);
        held(game, assert, 777, `${why}, the next start`);
        assert.deepEqual(parts.map((_, k) => game.setting(`plan${k}`)), parts, `${why}: what is stored stays`);
      }
    },
  },

  // Prepared files left by another version of the mod: the reason says to install the mod again, and that is the only
  // thing that helps. The hold's second notice said to change it in the launcher, which does nothing for it.
  "A seed that cannot be made of stale prepared files: the reason alone, which says to install again; any other failure says what to do": (_game, assert) => {
    const stale = older("it has no original shop event");
    assert.ok(/Install this version of Willow Woods again\.$/.test(stale));
    assert.equal(failedHoldWhat(stale, false), null, "no 'change it in the launcher'");
    assert.equal(failedHoldWhat(stale, true), null, "nor 'put your settings back': the files are stale for every seed");
    assert.equal(failedHoldWhat("no placement found", false), HOLD_WHAT);
    assert.equal(failedHoldWhat("no placement found", true), HOLD_PUT_BACK);
  },
} satisfies Tests;
