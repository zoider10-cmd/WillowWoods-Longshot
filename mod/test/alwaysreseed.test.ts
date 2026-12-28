// Changed settings always make a new seed (owner 2026-12-23), in the fake game: a seed is its number AND its settings.
// With a typed or pasted number, settings changed in the launcher make that same number's seed with the new settings
// (before: the old seed was kept and the change ignored); a pasted Seed ID of the number in force with other settings is
// made (before: never). And what must never cost a running seed: a start where the player changed nothing, whatever
// else moved (a mod or Longshot update, rows no seed is made of, the mod's own writes, a record lost or unreadable, a
// seed from before this rule, settings the seed maker refuses).

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, launcherPreset, pastCheck, plan, rowsOpen, setUp, texts } from "./main.test.ts";
import { PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import { NEW_PLACEMENT, PASTE_NOTICES, PRESET_NOTICES, chosenSettings, encodeOptions, isLiveRow, presetRowIds, presetRows, savedSettings, seedIdOf, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { settingsMark } from "../src/seedchange.ts";
import { TOO_LONG, newlyLost, noticeLines, noticeLost } from "./noticefit.ts";
import { NOTES_REFUSED, SAVE_OLDER } from "../src/wordswaiting.ts";
import { SAVE_SEED_WORDS } from "../src/saveguard.ts";
import { CHECKING, CHECK_STOPPED, COUNTS_NEXT, FOLDER_REFUSED, FROM_BEFORE, HELD, HOLD_PUT_BACK, HOLD_REFUSED, HOLD_WHAT, KEPT as KEPT_SAID, MAKING, OTHER_SAVES, PUT_BACK, REFUSED_KEPT, REPLACED, REPLACED_SAME, STALE as STALE_SAID } from "../src/titleseed.ts";

const M = 2147483647;
const of = (draw: number) => 1 + Math.floor(draw * M);
const KEPT = "This seed keeps its original settings. To use your new settings, close the game, change one of them again in the launcher and start.";   // (because: wording approved 2026-12-23)
const REFUSED = "Choose Closed or Open for the Door of Time when songs are not shuffled.";
const STALE = "Your settings changed. Restart the game to make a new seed with them, or change them back to keep this seed.";
/** the profile's record of the seed rows as the last start left them (src/seedchange.ts SEEN_KEY) */
const SEEN = "choiceSeen";
const OTHER_MARK = "0badc0de";
const DIFFER = (n: number) => `seed ${n} is kept though its settings differ from the menu's`;

type Assert = { equal: (a: unknown, b: unknown, why?: string) => void; notEqual: (a: unknown, b: unknown, why?: string) => void;
  deepEqual: (a: unknown, b: unknown, why?: string) => void; ok: (v: unknown, why?: string) => void };

const past = new WeakMap<FakeGame, string[]>();
const seen = (game: FakeGame, start: string): string[] =>
  [...(past.get(game) ?? []), ...game.logs.map((l) => l.text)].filter((t) => t.startsWith(start));
const made = (game: FakeGame) => seen(game, "new seed:").length;
const tail = (game: FakeGame) => game.logs.map((l) => l.text.slice(0, 170)).filter((t) => !t.startsWith("map pictures:")).slice(-25).join("\n");
const CARRIED = ["chestSizes", "ammoPickups", "rupeeFill", "infiniteAmmo", "fastCrawl", "shuffleSongs", "doorOfTime", "scrubs", "adultDoors"];
/** fresh(), the lines logged so far kept */
function fresh(game: FakeGame): void {
  past.set(game, [...(past.get(game) ?? []), ...game.logs.map((l) => l.text)]);
  game.fresh();
}
const none = (_game: FakeGame): void => {};
/** frames until the nth seed is made (or none can be): the assertion after it says what happened */
const newSeed = (game: FakeGame, n: number): Promise<unknown> =>
  game.waitFor(() => made(game) >= n || texts(game, "no seed:").length > 0, 3000).catch(() => undefined);

async function firstSeed(game: FakeGame, seed: number, draws = "", before: (game: FakeGame) => void = none): Promise<void> {
  setUp(game, seed);
  before(game);
  game.setSetting("seedPickTest", draws);
  await game.start();
  game.enterMap(MAP_A);
  await newSeed(game, 1);
  if (made(game) !== 1) throw new Error(texts(game, "no seed:").join("; ") + "\n" + tail(game));
}
/**
 * Quit and Play. `launcher`: the rows the player changed in the launcher with the game closed. `also`: what else
 * happened before this start (an update, a lost record), after fresh(). `open`: a Longshot that locks no row.
 */
async function restart(game: FakeGame, launcher: Record<string, boolean | number | string> = {}, also: (game: FakeGame) => void = none,
  open = false): Promise<void> {
  const seed = Number(game.setting("seed")), kept = CARRIED.map((id) => [id, game.setting(id)] as const), draws = String(game.setting("seedPickTest") ?? "");
  fresh(game);
  if (open) rowsOpen(game);
  setUp(game, seed);
  for (const [id, v] of kept) game.setSetting(id, v as never);
  game.setSetting("seedPickTest", draws);
  for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
  also(game);
  await game.frames(1);
  game.enterMap(MAP_A);
  await game.frames(40);
  await pastCheck(game);
}
const checked = (game: FakeGame) => texts(game, "check:").length;
const toldKept = (game: FakeGame) => texts(game, "told the player: This seed keeps").length;
/** a change that moves items (Chest sizes, used here before, moves none: a picked number stays with it, seedchange.ts KEEPS_SEED) */
const flip = (game: FakeGame) => ({ adultDoors: !game.setting("adultDoors") });
/** A seed in force (typed 777, or the mod's pick), played after one restart with nothing changed. */
async function inForce(game: FakeGame, typed: boolean): Promise<{ n: number; first: Plan }> {
  await firstSeed(game, typed ? 777 : 0, "0.5");
  const n = Number(game.setting("seed")), first = plan(game)!;
  await restart(game);
  if (made(game) !== 1 || checked(game) !== 1) throw new Error("the first seed is not played after its restart\n" + tail(game));
  return { n, first };
}
/** This start kept and played the seed `first`: none made, the number and the stored plan as they were, play not held. */
function kept(game: FakeGame, assert: Assert, n: number, first: Plan, why: string, picks = n === 777 ? 0 : 1): void {
  assert.equal(made(game), 1, `${why}: no new seed\n` + tail(game));
  assert.equal(Number(game.setting("seed")), n, `${why}: the Seed number`);
  assert.equal(plan(game)!.st, first.st, `${why}: the stored seed`);
  assert.deepEqual(plan(game)!.c, first.c, `${why}: the stored seed's chests`);
  assert.equal(checked(game), 1, `${why}: the seed in force checked and played\n` + tail(game));
  assert.equal(game.paused, false, `${why}: play not held`);
  assert.equal(seen(game, "seed number picked:").length, picks, `${why}: no number picked: ` + seen(game, "seed number").join(" | "));
}

/** the row that a paste fills with the Seed ID before it */
const BEFORE = "seedIdBefore";
const OLD_ID = "Your old Seed ID is under Previous Seed ID in the settings.";
/** the Seed ID of the seed in force, as the Seed tab and the log have it */
const idShown = (game: FakeGame): string => (texts(game, "Seed ID — ")[0] ?? "").slice("Seed ID — ".length);
const titleCard = (game: FakeGame): string => game.ui.tree().filter((t) => t.surface === "hud" && !t.closed && t.modId !== "engine:notices").map((t) => game.ui.text(t.node)).join(" ");
async function clockPast(game: FakeGame, ms: number): Promise<void> { for (const t0 = Date.now(); Date.now() - t0 < ms;) await game.frames(5); }
/** no seed stored, no saves, no record: as a new profile */
function wipe(game: FakeGame): void {
  fresh(game);
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, "");
  for (const id of ["seedPicked"]) game.setSetting(id, 0);
  game.setSetting(BEFORE, "");
  game.setSetting("chestSizes", true);
  game.seedStorage("profile", {});
}
/** inForce, in a game that made `base` seeds before it (wipe) */
async function inForceFrom(game: FakeGame, typed: boolean, base: number): Promise<{ n: number; first: Plan }> {
  if (!base) return inForce(game, typed);
  setUp(game, typed ? 777 : 0);
  game.setSetting("seedPickTest", "0.5");
  await game.frames(1);
  game.enterMap(MAP_A);
  await newSeed(game, base + 1);
  const n = Number(game.setting("seed")), first = plan(game)!;
  await restart(game);
  if (made(game) !== base + 1 || checked(game) !== 1) throw new Error("the first seed is not played after its restart\n" + tail(game));
  return { n, first };
}

/** The rows a seed is read from, as the game has them now (what the record keeps). */
const SEED_ROWS = presetRowIds().filter((id) => !isLiveRow(id));
const seedRows = (game: FakeGame): Record<string, boolean | number> =>
  Object.fromEntries(SEED_ROWS.map((id) => [id, game.setting(id) as boolean | number]));
/** Every row as main.test.ts setUp leaves it, before the game has started (the fake game reads no setting then):
 *  mod.toml's defaults, then referencePool's. storedSeed checks it against the started game's rows. */
function menuBefore(game: FakeGame): Record<string, boolean | number | string> {
  const rows: Record<string, boolean | number | string> = {};
  for (const r of (game.manifest as unknown as { settings: { id: string; default: boolean | number | string }[] }).settings) rows[r.id] = r.default;
  Object.assign(rows, { scrubs: 0, doorOfTime: 2, shopPrices: 0, goldSkulltulas: 3 });
  for (const id of ["shuffleMasterSword", "openDeku", "skulltulasByDay", "soilWithoutBugs", "shuffleSwordShield", "everyShelf", "shuffleQuests",
    "shuffleLightArrows", "shuffleHearts", "fastCrawl", "houseHints", "startRupees", "freeScarecrow", "shuffleSongs", "shuffleOcarinas"]) rows[id] = true;
  return rows;
}
/**
 * A game whose first start already finds a stored seed 777 that was made with other settings than the menu's (Chest
 * sizes the other way), as a profile from before has it: the plan is built here, with no game. `record`: the profile's
 * record of the rows (undefined: none), given the menu's rows and the mod's mark. `launcher`: rows changed after the
 * record was made. Returns the stored plan's stamp and options.
 */
type Menu = ReturnType<typeof chosenSettings>;
async function storedSeed(game: FakeGame, record: (rows: Record<string, boolean | number>) => unknown,
  launcher: Record<string, boolean | number | string> | ((menu: Menu) => Record<string, boolean | number | string>) = {}, early = false,
  options = true): Promise<{ st: string; options: string }> {
  setUp(game, 777);
  const before = menuBefore(game);
  const menu = chosenSettings((id) => before[id], false);
  const other = { ...menu, rando_chest_size: menu.rando_chest_size ? 0 : 1 };
  const pb = new PlanBuilder(777, settingsStamp(other), "test");
  pb.pl = NEW_PLACEMENT;
  if (options) pb.options = encodeOptions(other);   // (not `options`: a plan that does not say what it was made with)
  pb.fp = FP;
  const parts = toParts(pb.build());
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
  const rowsBefore = Object.fromEntries(SEED_ROWS.map((id) => [id, before[id] as boolean | number]));
  const kept = record(rowsBefore);
  if (kept !== undefined) game.seedStorage("profile", { [SEEN]: kept as never });
  const changed = typeof launcher === "function" ? launcher(menu) : launcher;
  for (const [id, v] of Object.entries(changed)) game.setSetting(id, v);
  await game.start();
  if (!("seedIdPaste" in changed)) {
    const now = seedRows(game), want = { ...rowsBefore, ...changed };
    for (const id of SEED_ROWS) if (now[id] !== want[id]) throw new Error(`the test's menu is not the game's: ${id} ${String(now[id])}, expected ${String(want[id])}`);
  }
  if (early) await game.frames(1);   // (closed at once: a seed may be begun, none is stored)
  else { game.enterMap(MAP_A); await game.frames(40); await pastCheck(game); }
  return { st: pb.build().st, options: pb.options ?? "" };
}
/** that first start kept and played the stored seed */
function storedKept(game: FakeGame, assert: Assert, was: { st: string }, why: string): void {
  assert.equal(made(game), 0, `${why}: no new seed\n` + tail(game));
  assert.equal(plan(game)!.st, was.st, `${why}: the stored seed`);
  assert.equal(game.setting("seed"), 777, why);
  assert.equal(checked(game), 1, `${why}: played\n` + tail(game));
  assert.equal(game.paused, false, `${why}: play not held`);
}
/** a seed row that is not at mod.toml's default now, and one that is (a toggle) */
function someRows(now: Record<string, boolean | number>): { moved: string; atDefault: string } {
  const d = presetRows(4);
  const moved = Object.keys(now).find((id) => typeof now[id] === "boolean" && id !== "chestSizes" && id !== "noLogic" && now[id] !== d[id]);
  const atDefault = Object.keys(now).find((id) => typeof now[id] === "boolean" && id !== "chestSizes" && id !== "noLogic" && now[id] === d[id]);
  if (!moved || !atDefault) throw new Error("the test's menu has no such rows");
  return { moved, atDefault };
}

const both = (name: string, run: (game: FakeGame, assert: Assert, typed: boolean) => Promise<void>): Tests =>
  Object.fromEntries([true, false].map((typed) => [`${name} (${typed ? "a typed" : "a picked"} number)`,
    { fake: true, run: (game: FakeGame, assert: Assert) => run(game, assert, typed) }])) as Tests;

export default {
  // (Longshot shows three lines of a notice and drops the rest: test/noticefit.ts, with the ones known to be too long)
  "Notices: what a hold says to do, and each line this rule tells in play, fits a notice whole": async (_game, assert) => {
    const M = 2147483647;
    for (const what of [HOLD_WHAT, HOLD_REFUSED, HOLD_PUT_BACK]) assert.equal(newlyLost(HELD + what), "", what);
    assert.equal((HELD + HOLD_PUT_BACK).length, 190, "the longest");
    for (const line of [KEPT_SAID, STALE_SAID, PUT_BACK, REPLACED(M, M, false), REPLACED_SAME(M),
      // (the save folders', each a hold's one notice)
      FROM_BEFORE, OTHER_SAVES, FOLDER_REFUSED, SAVE_SEED_WORDS.other, SAVE_SEED_WORDS.unknown.replace("{new}", String(M)),
      REFUSED_KEPT("Choose Closed or Open for the Door of Time when songs are not shuffled."), CHECKING, MAKING, CHECK_STOPPED, COUNTS_NEXT, NOTES_REFUSED, SAVE_OLDER,
      PASTE_NOTICES.unknown, PASTE_NOTICES.notId, PASTE_NOTICES.oldWillowWoods, PRESET_NOTICES.filled("Everything"), PRESET_NOTICES.atStart("Everything", 12)])
      assert.equal(newlyLost(line), "", line);
    // (with the way back to the old seed it is on the title's card alone, whole, and never a notice: main.ts titleWords)
    assert.ok(REPLACED(M, M, true).length <= 199, `${REPLACED(M, M, true).length}`);
    // (as a picture of the game shows it)
    assert.deepEqual(noticeLines(PRESET_NOTICES.atStart("Everything", 1)),
      ["Preset Everything filled in its settings at this start.", "One setting you changed in the launcher kept your", "choice."]);
    // the ones too long today lose what the list says, no more: one made shorter comes off it
    assert.deepEqual(TOO_LONG.map(([text]) => [text, noticeLost(text)]), TOO_LONG.map(([text, lost]) => [text, lost]));
    assert.ok(TOO_LONG.every(([, lost]) => lost), "all of the list are too long");
  },

  "Changed settings: a typed number's seed is made again with the settings changed in the launcher, the number kept": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      await restart(game, flip(game));
      await newSeed(game, 2);
      assert.equal(made(game), 2, "a new seed is made\n" + tail(game));
      const second = plan(game)!;
      assert.equal(second.seed, n, "of the same number");
      assert.equal(game.setting("seed"), n);
      assert.equal(Number(game.setting("seedPicked") ?? 0), 0, "still the player's number");
      assert.equal(seen(game, "seed number picked:").length, 0);
      assert.notEqual(second.st, first.st, "with the new settings");
      assert.notEqual(second.options, first.options);
      assert.equal(toldKept(game), 0, "not said to keep its settings");
      assert.equal(texts(game, `seed ${n} replaces seed ${n} (the settings changed)`).length, 1, "the log names both Seed IDs\n" + tail(game));
      // (the restart plays it; nothing more is made, and a further restart keeps it)
      for (let k = 0; k < 2; k++) {
        await restart(game);
        assert.equal(made(game), 2, tail(game));
        assert.equal(plan(game)!.st, second.st);
        assert.equal(checked(game), 1, "played\n" + tail(game));
        assert.equal(toldKept(game), 0);
      }
      // (changed back: the first seed again, the same chests)
      await restart(game, flip(game));
      await newSeed(game, 3);
      assert.equal(made(game), 3, tail(game));
      assert.equal(plan(game)!.st, first.st);
      assert.deepEqual(plan(game)!.c, first.c, "one number and one choice of settings: one seed");
    },
  },

  "Changed settings: changed back in the launcher before the new seed was ever played makes the first seed again": {
    fake: true, run: async (game, assert) => {
      for (const typed of [true, false]) {
        if (!typed) { fresh(game); for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, ""); setUp(game, 0); game.setSetting("seedPickTest", "0.5"); await game.frames(1); game.enterMap(MAP_A); await newSeed(game, 3); await restart(game); }
        const base = typed ? 0 : 3;
        const { first } = typed ? await inForce(game, true) : { first: plan(game)! };
        game.setSetting("seedPickTest", "0.25,0.75");
        await restart(game, flip(game));
        await newSeed(game, base + 2);
        assert.equal(made(game), base + 2, tail(game));
        assert.notEqual(plan(game)!.st, first.st);
        // (the game closed, the row put back, the game started: the stored seed is the changed one, the menu is not)
        await restart(game, flip(game));
        await newSeed(game, base + 3);
        assert.equal(made(game), base + 3, "the player's change back is a change\n" + tail(game));
        assert.equal(plan(game)!.st, first.st);
        assert.equal(toldKept(game), 0);
      }
    },
  },

  "Changed settings: a typed number's new seed not yet made when the game is closed is made at the next start": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      // (closed at once: one frame on the title, where the stand-in makes nothing)
      const flipped = flip(game);
      fresh(game);
      setUp(game, n);
      for (const [id, v] of Object.entries(flipped)) game.setSetting(id, v);
      await game.frames(1);
      assert.equal(made(game), 1, tail(game));
      await restart(game);
      await newSeed(game, 2);
      assert.equal(made(game), 2, "still wanted at the next start\n" + tail(game));
      assert.equal(plan(game)!.seed, n);
      assert.notEqual(plan(game)!.st, first.st);
    },
  },

  "Changed settings: a Seed ID pasted in the launcher with the number in force and other settings makes that seed": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      const s = savedSettings(NEW_PLACEMENT, false, first.options);
      const id = seedIdOf(n, { ...s, rando_chest_size: s.rando_chest_size ? 0 : 1 }), was = game.setting("chestSizes");
      assert.ok(id.includes(`-${n}-`), id);
      await restart(game, { seedIdPaste: id });
      await newSeed(game, 2);
      assert.equal(made(game), 2, "the pasted seed is made\n" + tail(game));
      const second = plan(game)!;
      assert.equal(second.seed, n);
      assert.equal(game.setting("chestSizes"), !was, "the pasted ID's rows");
      assert.equal(seedIdOf(n, savedSettings(NEW_PLACEMENT, false, second.options)), id, "the seed stored is the pasted Seed ID's");
      assert.equal(toldKept(game), 0);
      // (the same ID pasted again: the seed in force, nothing made)
      await restart(game, { seedIdPaste: id });
      assert.equal(made(game), 2, tail(game));
      assert.equal(checked(game), 1, tail(game));
    },
  },

  "Changed settings: a Seed ID pasted in the Mods tab with the number in force and other settings is made at once": {
    fake: true, run: async (game, assert) => {
      rowsOpen(game);
      await firstSeed(game, 777, "0.5");
      const first = plan(game)!;
      await restart(game, {}, none, true);
      const s = savedSettings(NEW_PLACEMENT, false, first.options);
      const id = seedIdOf(777, { ...s, rando_chest_size: s.rando_chest_size ? 0 : 1 });
      // (read in the stored plan, not the log: a session's log takes no line past its first hundred)
      const storedId = () => { const p = plan(game); return p ? seedIdOf(p.seed, savedSettings(NEW_PLACEMENT, false, p.options)) : ""; };
      const was = storedId();
      assert.notEqual(was, id);
      game.setSetting("seedIdPaste", id);
      await game.waitFor(() => storedId() === id, 3000).catch(() => undefined);
      assert.equal(storedId(), id, "made in this session, as its notice says\n" + tail(game));
      await game.frames(30);
      assert.equal(game.paused, true, "play stopped for the restart");
      // (the Seed ID of the seed in force pasted: nothing is made, play goes on)
      await restart(game, {}, none, true);
      assert.equal(checked(game), 1, "the pasted seed is played\n" + tail(game));
      const parts = Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join("");
      game.setSetting("seedIdPaste", id);
      await game.frames(120);
      assert.equal(game.setting("seedIdPaste"), "", "the paste was read");
      assert.equal(Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join(""), parts, "nothing stored anew");
      assert.equal(game.paused, false, "play goes on");
    },
  },

  ...both("Nothing changed: restarts, the rows no seed is made of and the mod's own rows never make a new seed", async (game, assert, typed) => {
    const { n, first } = await inForce(game, typed);
    await restart(game);
    kept(game, assert, n, first, "a restart");
    // (the settings that work during a game, the Display rows)
    await restart(game, { ammoPickups: 2, rupeeFill: !game.setting("rupeeFill"), infiniteAmmo: !game.setting("infiniteAmmo"),
      fastCrawl: !game.setting("fastCrawl"), health_bars: true, boss_health: 1, damage_numbers: true });
    kept(game, assert, n, first, "live and display rows");
    // (the mod's own rows: the Seed ID kept before a paste, Restore defaults already off)
    await restart(game, { seedIdBefore: "WW88-5-0R0000000000001101110000000001100301120000", resetSeedOptions: false });
    kept(game, assert, n, first, "the mod's own rows");
    assert.equal(toldKept(game), 0, "and nothing to say");
  }),

  ...both("Nothing changed: a preset already filled in is not a change at the next starts", async (game, assert, typed) => {
    await firstSeed(game, typed ? 777 : 0, "0.5", (g) => launcherPreset(g, 2));
    const n = Number(game.setting("seed")), first = plan(game)!;
    for (let k = 0; k < 3; k++) {
      fresh(game);   // (the rows as the disk has them: nothing set again)
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(40);
      await pastCheck(game);
      kept(game, assert, n, first, `start ${k + 2} under Standard`);
      assert.equal(game.setting("preset"), 2);
    }
  }),

  // (review of 9206d9d: Longshot's nightlies come almost daily; an update is no reason to doubt the player's change)
  ...both("Changed settings: a change made in the same launcher visit as an update of Longshot still makes the new seed", async (game, assert, typed) => {
    const { n, first } = await inForce(game, typed);
    game.setSetting("seedPickTest", "0.75");
    await restart(game, flip(game), (g) => { g.setVersion({ longshot: "99.0.0-test" }); g.setSetting("saveFolderTest", "none"); });
    await newSeed(game, 2);
    assert.equal(made(game), 2, "the player's change makes its seed\n" + tail(game));
    assert.equal(plan(game)!.seed, typed ? n : of(0.75));
    assert.notEqual(plan(game)!.st, first.st);
    assert.equal(toldKept(game), 0);
    // (and an update alone, nothing changed, makes none)
    const st = plan(game)!.st;
    await restart(game, {}, (g) => { g.setVersion({ longshot: "99.1.0-test" }); g.setSetting("saveFolderTest", "none"); });
    assert.equal(made(game), 2, tail(game));
    assert.equal(plan(game)!.st, st);
    assert.equal(checked(game), 1, tail(game));
  }),

  // ---- a first start that already finds a stored seed and a record (storedSeed): what the fake game cannot be given later ----

  "Nothing known: no record of the rows (a seed from before this rule) keeps a seed whose settings differ, and the rows are recorded": {
    fake: true, run: async (game, assert) => {
      const was = await storedSeed(game, () => undefined);
      storedKept(game, assert, was, "no record");
      assert.equal(texts(game, DIFFER(777)).length, 1, tail(game));
      assert.deepEqual(texts(game, "told the player: This seed keeps"), ["told the player: " + KEPT]);
      assert.deepEqual(game.storedData("profile")?.[SEEN], { mark: settingsMark(), rows: seedRows(game) }, "recorded for the next start");
      // (from then on the player's change counts; not Chest sizes, which would be the stored seed's own again)
      await restart(game, { scrubs: 2 });
      await newSeed(game, 1);
      assert.equal(made(game), 1, tail(game));
      assert.equal(plan(game)!.seed, 777);
    },
  },

  ...Object.fromEntries(([42, "x", { mark: 1, rows: {} }, { mark: "m" }, []] as unknown[]).map((bad, k) => [`Nothing known: an unreadable record keeps the seed (${k + 1})`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      const was = await storedSeed(game, () => bad, { scrubs: 2 });
      storedKept(game, assert, was, JSON.stringify(bad));
      assert.equal(texts(game, DIFFER(777)).length, 1, tail(game));
    },
  } satisfies Tests[string]])),

  "Nothing the player did: after an update of the mod, rows that are as recorded, or at their default now, in the record or not, keep the seed": {
    fake: true, run: async (game, assert) => {
      let rows: ReturnType<typeof someRows> | null = null;
      const was = await storedSeed(game, (now) => {
        rows = someRows(now);
        const kept: Record<string, unknown> = { ...now };
        kept[rows.atDefault] = !now[rows.atDefault];   // (the update put this row back to its default, or changed the default)
        // (a row the older version did not have, at its default. Until 2026-12-23 this was asked of a row off its
        //  default, and the seed was kept: but an update leaves a new row at its default, so that was the player's)
        delete kept.excludeFishing;
        return { mark: OTHER_MARK, rows: kept };
      });
      storedKept(game, assert, was, "the update's own differences");
      assert.equal(texts(game, DIFFER(777)).length, 1, tail(game));
      const now = game.storedData("profile")?.[SEEN] as { mark: string; rows: Record<string, unknown> };
      assert.equal(now.mark, settingsMark(), "recorded under this version");
      assert.equal(now.rows.excludeFishing, false, "the new row too");
    },
  },

  "Changed settings: after an update of the mod, a switch new with it, turned on before the first start, makes the new seed": {
    fake: true, run: async (game, assert) => {
      const was = await storedSeed(game, (now) => {
        const { excludeFishing: _new, ...kept } = now;
        return { mark: OTHER_MARK, rows: kept };
      }, { excludeFishing: true }, true);   // (at the title: its card says it)
      await game.frames(30, { dt: 1 });
      await newSeed(game, 1);
      assert.equal(made(game), 1, "the player's change\n" + tail(game));
      assert.equal(plan(game)!.seed, 777);
      assert.notEqual(plan(game)!.st, was.st);
      assert.equal(savedSettings(NEW_PLACEMENT, false, plan(game)!.options).rando_exclude, 1 << 2, "Fishing's switch in the new seed");
      assert.equal(texts(game, "the player's change since the last start: excludeFishing").length, 1, tail(game));
      assert.equal(toldKept(game), 0, "nothing said of a kept seed");
      await game.frames(5);   // (the card is drawn again with the seed stored)
      const card = game.ui.tree().filter((t) => t.surface === "hud" && !t.closed).map((t) => game.ui.text(t.node)).join(" ");
      assert.ok(card.includes(REPLACED_SAME(777)), "said in the words there are: " + card);
      // (and only once: the next start plays it)
      await restart(game);
      assert.equal(made(game), 1, tail(game));
      assert.equal(checked(game), 1, tail(game));
    },
  },

  // (a preset chosen before the update: a row new with it stands at mod.toml's default, not at the preset's value, until
  //  the player moves it or chooses the preset again)
  ...Object.fromEntries(([["not touched since: kept", false], ["the preset chosen again: made new", true]] as const).map(([name, again]) =>
    [`After an update of the mod with the preset Everything chosen, a new row (${name})`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        const every = presetRows(3), d = presetRows(4);
        const fresh = Object.keys(every).find((id) => SEED_ROWS.includes(id) && typeof every[id] === "boolean" && id !== "chestSizes" && every[id] !== d[id])!;
        const was = await storedSeed(game, (now) => {
          const kept: Record<string, unknown> = { ...now, ...Object.fromEntries(Object.entries(every).filter(([id]) => SEED_ROWS.includes(id))) };
          delete kept[fresh];
          return { mark: OTHER_MARK, rows: kept };
        }, { ...every, [fresh]: again ? every[fresh] : d[fresh], preset: 3 });
        if (!again) return storedKept(game, assert, was, "the preset's own difference: " + fresh);
        await newSeed(game, 1);
        assert.equal(made(game), 1, tail(game));
        assert.notEqual(plan(game)!.st, was.st);
      },
    } satisfies Tests[string]])),

  "After an update of the mod, a new switch turned on that takes no part in the seed keeps it (the frogs' without their row)": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      const rows = seedRows(game);
      delete rows.excludeFrogs;
      await restart(game, { excludeFrogs: true }, (g) => g.seedStorage("profile", { [SEEN]: { mark: OTHER_MARK, rows } as never }));
      kept(game, assert, n, first, "no other seed would come of it");
      assert.equal(toldKept(game), 0, tail(game));
    },
  },

  "Changed settings: after an update of the mod, a row the player moved off its default still makes the new seed": {
    fake: true, run: async (game, assert) => {
      const was = await storedSeed(game, (now) => {
        const { moved } = someRows(now);
        return { mark: OTHER_MARK, rows: { ...now, [moved]: !now[moved] } };
      });
      await newSeed(game, 1);
      assert.equal(made(game), 1, "the player's change\n" + tail(game));
      assert.equal(plan(game)!.seed, 777);
      assert.notEqual(plan(game)!.st, was.st);
    },
  },

  "Changed settings: the same mod, any seed row other than the record's makes the new seed; none other keeps the seed": {
    fake: true, run: async (game, assert) => {
      // (the menu differs from the stored seed's settings and is as the record has it: kept; then one row changed)
      const was = await storedSeed(game, (now) => ({ mark: settingsMark(), rows: now }));
      storedKept(game, assert, was, "as the last start left them");
      const { atDefault } = someRows(seedRows(game));
      await restart(game, { [atDefault]: !game.setting(atDefault) });
      await newSeed(game, 1);
      assert.equal(made(game), 1, tail(game));
      assert.notEqual(plan(game)!.st, was.st);
    },
  },

  // (review of 9206d9d, 2: a pasted Seed ID is the player's own act; no doubt about the rows may swallow it)
  ...Object.fromEntries(([["no record", () => undefined, false], ["a record of another version of the mod", (now: object) => ({ mark: OTHER_MARK, rows: now }), false],
    ["the rows as recorded, the ID that of the menu's own settings", (now: object) => ({ mark: settingsMark(), rows: now }), true]] as const).map(([name, record, own]) =>
    [`Changed settings: a Seed ID of the number in force pasted in the launcher is made whatever is known of the rows (${name})`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        let id = "";
        const was = await storedSeed(game, record, (menu) => {
          id = seedIdOf(777, own ? menu : { ...menu, rando_boss_shuffle: menu.rando_boss_shuffle ? 0 : 1 });
          return { seedIdPaste: id };
        });
        await newSeed(game, 1);
        assert.equal(made(game), 1, "the pasted seed is made, as the screen says\n" + tail(game));
        const now = plan(game)!;
        assert.equal(now.seed, 777);
        assert.notEqual(now.st, was.st);
        assert.equal(seedIdOf(777, savedSettings(NEW_PLACEMENT, false, now.options)), id, "the pasted Seed ID's seed");
        assert.equal(toldKept(game), 0, tail(game));
      },
    } satisfies Tests[string]])),

  // (the words a kept seed's player reads, KEPT, approved 2026-12-23: "... close the game, change one of them again in
  //  the launcher and start." They must be true of every start that says them: whatever kept the seed, one setting
  //  changed again in the launcher makes the new seed at the next start.)
  ...Object.fromEntries(([["no record of the rows", () => undefined, true],
    ["a record of another version of the mod, the rows as recorded", (now: object) => ({ mark: OTHER_MARK, rows: now }), true],
    ["a seed that does not say what it was made with", (now: object) => ({ mark: settingsMark(), rows: now }), false]] as const).map(([name, record, options]) =>
    [`Kept seeds: what KEPT says is true: a setting changed again in the launcher makes the new seed at the next start (${name})`, {
      fake: true, run: async (game: FakeGame, assert: Assert) => {
        const was = await storedSeed(game, record, {}, false, options);
        storedKept(game, assert, was, name);
        assert.deepEqual(texts(game, "told the player: This seed keeps"), ["told the player: " + KEPT], tail(game));
        // (the same again at the next start, nothing changed)
        await restart(game);
        assert.equal(made(game), 0, tail(game));
        assert.equal(checked(game), 1, tail(game));
        // (one setting changed again in the launcher, as KEPT says: not Chest sizes, which would be the stored seed's own)
        await restart(game, { scrubs: 2 });
        await newSeed(game, 1);
        assert.equal(made(game), 1, "the new seed\n" + tail(game));
        assert.equal(plan(game)!.seed, 777);
        assert.notEqual(plan(game)!.st, was.st);
        assert.equal(toldKept(game), 0, tail(game));
      },
    } satisfies Tests[string]])),

  // (review of 9206d9d, 6: a start with refused settings leaves the record of the last good rows as it is)
  "Refused settings: put back as they were before, they are no change: the seed kept before stays kept": {
    fake: true, run: async (game, assert) => {
      const was = await storedSeed(game, (now) => ({ mark: settingsMark(), rows: now }));
      storedKept(game, assert, was, "kept under the menu's other settings");
      const record = JSON.stringify(game.storedData("profile")?.[SEEN]);
      await restart(game, { shuffleSongs: false });
      assert.equal(made(game), 0, tail(game));
      assert.equal(texts(game, "told the player: " + REFUSED).length, 1, tail(game));
      assert.equal(JSON.stringify(game.storedData("profile")?.[SEEN]), record, "the record of the last good rows is not written over");
      await restart(game, { shuffleSongs: true });
      assert.equal(made(game), 0, "put back: nothing the player changed\n" + tail(game));
      assert.equal(plan(game)!.st, was.st);
      assert.equal(checked(game), 1, tail(game));
    },
  },

  // (review of 9206d9d, 3: a packaged install can be turned off and on in the Mods tab, which unlocks its rows and runs
  //  the entry again with the game in play: no seed is made inside a running game)
  // (second review, A: a cutscene and a map being loaded are a running game too)
  ...Object.fromEntries((["play", "movie", "loading"] as const).map((mode) => [`Changed settings: the mod turned off and on in a running game makes no seed there; the next start of the game does (${mode === "play" ? "in play" : mode === "movie" ? "during a cutscene" : "while a map loads"})`, {
    fake: true, run: async (game: FakeGame, assert: Assert) => {
      const { n, first } = await inForce(game, true);
      const record = JSON.stringify(game.storedData("profile")?.[SEEN]);
      const parts = Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join("");
      await game.turnOff();
      game.setSetting("chestSizes", !game.setting("chestSizes"));
      if (mode !== "play") game.setState({ mode });
      assert.equal(game.state().mode, mode);
      assert.equal(game.state().map, MAP_A, "a map: a game is running");
      await game.turnOn();
      await game.frames(200);
      assert.equal(Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")).join(""), parts, "the stored seed is as it was\n" + tail(game));
      assert.equal(game.setting("seed"), n);
      if (mode === "play") assert.equal(game.paused, false, "play goes on");
      assert.equal(JSON.stringify(game.storedData("profile")?.[SEEN]), record, "the record is left for the next real start");
      assert.equal(game.logs.filter((l) => l.text === "told the player: " + STALE).length, 1, tail(game));
      // (the game closed and started: the change is found, and the seed made)
      await restart(game);
      await newSeed(game, 2);
      assert.equal(made(game), 2, tail(game));
      assert.equal(plan(game)!.seed, n);
      assert.notEqual(plan(game)!.st, first.st);
    },
  } satisfies Tests[string]])),

  // (second review, B: a start that wants another number makes no record of the rows: only a stored seed's rows, or the
  //  rows a start with the seed in force's own number found, are "as the last start left them")
  "Changed settings: rows changed with another number typed, the game closed early and the old number typed back, still make the new seed": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      const flipped = flip(game);
      fresh(game);
      setUp(game, n + 1);
      for (const [id, v] of Object.entries(flipped)) game.setSetting(id, v);
      await game.frames(1);   // (closed before seed 778 was stored)
      assert.equal(made(game), 1, tail(game));
      assert.equal(plan(game)!.seed, n, "seed 777 is still the one stored");
      await restart(game, { seed: n });
      await newSeed(game, 2);
      assert.equal(made(game), 2, "the rows were changed since seed 777 was made and played\n" + tail(game));
      assert.equal(plan(game)!.seed, n);
      assert.notEqual(plan(game)!.st, first.st);
    },
  },

  // (second review, C: a pasted Seed ID is remembered until a seed is stored)
  "Changed settings: a pasted Seed ID whose seed was not made before the game closed is made at the next start": {
    fake: true, run: async (game, assert) => {
      let id = "";
      const was = await storedSeed(game, () => undefined, (menu) => {
        id = seedIdOf(777, { ...menu, rando_boss_shuffle: menu.rando_boss_shuffle ? 0 : 1 });
        return { seedIdPaste: id };
      }, true);
      assert.equal(made(game), 0, tail(game));
      assert.equal(plan(game)!.st, was.st, "the old seed is still the one stored");
      await restart(game);
      await newSeed(game, 1);
      assert.equal(made(game), 1, "the pasted seed, with no record of the rows\n" + tail(game));
      assert.equal(seedIdOf(777, savedSettings(NEW_PLACEMENT, false, plan(game)!.options)), id);
      // (made and stored: the paste is over; the next start plays it and makes nothing)
      await restart(game);
      assert.equal(made(game), 1, tail(game));
      assert.equal(checked(game), 1, tail(game));
    },
  },

  // (review of 9206d9d, 4: the mod's own number goes back to Random when its seed is to be replaced; the settings put
  //  back before any new seed was stored must give the old number and seed back)
  "Changed settings: a picked number's seed comes back when the settings are put back before the new seed was made": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, false);
      const flipped = flip(game), back = { adultDoors: game.setting("adultDoors") as boolean };
      fresh(game);
      setUp(game, n);
      for (const [id, v] of Object.entries(flipped)) game.setSetting(id, v);
      await game.frames(1);   // (closed at once: the new number is picked and in the row, its seed never stored)
      assert.equal(made(game), 1, tail(game));
      assert.notEqual(game.setting("seed"), n, "the row left the old number");
      assert.equal(seen(game, "seed number picked:").length, 2, "a number picked for the seed that was never made");
      await restart(game, back);
      kept(game, assert, n, first, "the settings put back", 2);
      assert.equal(game.setting("seedPicked"), n, "still the mod's pick");
      assert.equal(seen(game, `seed number ${n} is put back`).length, 1, tail(game));
      await restart(game);
      kept(game, assert, n, first, "and the start after", 2);
      // (and the settings changed again still make a new seed, with a new number)
      game.setSetting("seedPickTest", "0.125");
      await restart(game, flipped);
      await newSeed(game, 2);
      assert.equal(made(game), 2, tail(game));
      assert.equal(plan(game)!.seed, of(0.125));
    },
  },

  // ---- settings that move no item (owner 2026-12-24, seedchange.ts KEEPS_SEED): a picked number stays, with its seed and saves ----

  "Comfort settings: a picked number, its items and its saves stay when only they change; any other change makes a new seed": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const { n, first } = await inForce(game, false);
      game.saveGame(0);
      await game.frames(5);
      const was = "WW83-5-0R0000000000001101110000000001100301120000", sizes = game.setting("chestSizes") as boolean;
      const other = { chestSizes: !sizes, fastPush: !game.setting("fastPush"), houseHints: !game.setting("houseHints") };
      const push = game.setting("fastPush") as boolean, hints = game.setting("houseHints") as boolean;
      await restart(game, { ...other, [BEFORE]: was });
      await newSeed(game, 2);
      const second = plan(game)!;
      assert.equal(made(game), 2, "made again with the settings now\n" + tail(game));
      assert.equal(second.seed, n, "the number stays");
      assert.equal(game.setting("seed"), n);
      assert.equal(game.setting("seedPicked"), n, "still the mod's pick");
      assert.equal(seen(game, "seed number picked:").length, 1, "no other number drawn");
      assert.notEqual(second.st, first.st, "the new settings are in it");
      assert.deepEqual(second.c, first.c, "the same items");
      assert.equal(second.ph, first.ph, "the same save folder");
      assert.equal(game.setting(BEFORE), was, "no seed was left: the row of an earlier one's Seed ID is not written over");
      await game.frames(30);
      assert.equal(game.paused, false, "the seed is played on, no restart asked (bug 1282)\n" + tail(game));
      game.toTitle();
      await game.frames(10);
      assert.ok(!titleCard(game).includes(REPLACED_SAME(n)) && !titleCard(game).includes("A new seed is ready"), titleCard(game));
      assert.ok(!titleCard(game).includes(OLD_ID), "no old seed's ID was kept: " + titleCard(game));
      // (played on after the restart; nothing more is made)
      await restart(game, { fastPush: !push, houseHints: !hints });
      assert.equal(made(game), 2, tail(game));
      assert.equal(checked(game), 1, "played\n" + tail(game));
      assert.equal(game.paused, false);
      // (put back: the first seed as it was, of the same number)
      await restart(game, { chestSizes: sizes, fastPush: push, houseHints: hints });
      await newSeed(game, 3);
      assert.equal(made(game), 3, tail(game));
      assert.equal(plan(game)!.seed, n);
      assert.equal(plan(game)!.st, first.st);
      // (one of them and another setting at once: a new seed; the seed left has saves, though not played since it was made again)
      const id = seedIdOf(n, savedSettings(NEW_PLACEMENT, false, plan(game)!.options));
      game.setSetting("seedPickTest", "0.25");
      await restart(game, { chestSizes: !sizes, ...flip(game) });
      await newSeed(game, 4);
      assert.equal(plan(game)!.seed, of(0.25), tail(game));
      assert.equal(game.setting(BEFORE), id);
      game.toTitle();
      await game.frames(10);
      assert.ok(titleCard(game).includes(`Seed ${n}'s saves are kept`), titleCard(game));
    },
  },

  "Comfort settings: changed, and the game closed before the seed was made again: made at the next start, or a new seed if more is changed by then": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const { n } = await inForce(game, false);
      const early = async (rows: Record<string, boolean | number | string>): Promise<void> => {
        const draws = String(game.setting("seedPickTest") ?? "");
        fresh(game);
        setUp(game, Number(game.setting("seed")));
        game.setSetting("seedPickTest", draws);
        for (const [id, v] of Object.entries(rows)) game.setSetting(id, v);
        await game.frames(1);
      };
      const sizes = { chestSizes: !game.setting("chestSizes") }, more = flip(game);
      await early(sizes);
      assert.equal(game.setting("seed"), n, "the number is not given up");
      await restart(game, sizes);
      await newSeed(game, 2);
      assert.equal(plan(game)!.seed, n, tail(game));
      await restart(game);
      // (another setting, closed early, then put back with one of these changed: the seed's own number comes back)
      game.setSetting("seedPickTest", "0.25");
      await early({ ...sizes, ...more });
      assert.notEqual(game.setting("seed"), n);
      await restart(game, { ...Object.fromEntries(Object.entries(more).map(([id, v]) => [id, !v])), chestSizes: !sizes.chestSizes });
      await newSeed(game, 3);
      assert.equal(made(game), 3, tail(game));
      assert.equal(plan(game)!.seed, n, "the picked number, made again");
      assert.equal(game.setting("seedPicked"), n);
      // (one of these, closed early, then another setting too: a new seed)
      await restart(game);
      game.setSetting("seedPickTest", "0.125");
      await early(sizes);
      await restart(game, { ...sizes, ...more });
      await newSeed(game, 4);
      assert.equal(plan(game)!.seed, of(0.125), tail(game));
    },
  },

  // (its saves are in a folder of the old name, or with the player's own: made again it would be in another, its saves gone
  //  without a word, so a new seed is made and said, as before)
  "Comfort settings: a picked seed from before the save folders is replaced as before": {
    fake: true, run: async (game, assert) => {
      const was = await storedSeed(game, (now) => ({ mark: settingsMark(), rows: { ...now, chestSizes: !now.chestSizes } }), { seedPicked: 777, seedPickTest: "0.25" });
      await newSeed(game, 1);
      assert.equal(made(game), 1, tail(game));
      assert.equal(plan(game)!.seed, of(0.25));
      assert.notEqual(plan(game)!.st, was.st);
    },
  },

  // ---- bug 880: settings put back to those of the last seed played: its number, not a third one ----

  "Settings put back: the last seed played, its number the mod's pick, comes back with its number; a third is not drawn": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const { n, first } = await inForce(game, false), back = { adultDoors: game.setting("adultDoors") as boolean };
      game.saveGame(0);
      await game.frames(5);
      game.setSetting("seedPickTest", "0.25");
      await restart(game, flip(game));
      await newSeed(game, 2);
      const b = plan(game)!.seed;
      assert.equal(b, of(0.25), tail(game));
      assert.notEqual(plan(game)!.ph, first.ph, "another seed, another save folder");
      await restart(game);   // (the second seed started, never saved in)
      assert.equal(checked(game), 1, tail(game));
      game.setSetting("seedPickTest", "0.75");
      await restart(game, back);
      await newSeed(game, 3);
      assert.equal(made(game), 3, tail(game));
      assert.equal(plan(game)!.seed, n, "the number of the seed played\n" + tail(game));
      assert.equal(game.setting("seed"), n);
      assert.equal(game.setting("seedPicked"), n, "the mod's pick as before");
      assert.equal(seen(game, "seed number picked:").length, 2, "no third number drawn");
      assert.equal(plan(game)!.st, first.st);
      assert.deepEqual(plan(game)!.c, first.c);
      assert.equal(plan(game)!.ph, first.ph, "its save folder");
      game.toTitle();
      await game.frames(10);
      assert.ok(titleCard(game).includes(REPLACED(n, b, false)), titleCard(game));
      await restart(game);
      assert.equal(checked(game), 1, "played\n" + tail(game));
      assert.equal(made(game), 3);
      // (a third seed played and saved in: it is the last one now, and the first one's settings draw a new number)
      game.setSetting("seedPickTest", "0.125");
      await restart(game, flip(game));
      await newSeed(game, 4);
      assert.equal(plan(game)!.seed, of(0.125));
      await restart(game);
      game.saveGame(1);
      await game.frames(5);
      game.setSetting("seedPickTest", "0.875");
      await restart(game, back);
      await newSeed(game, 5);
      assert.equal(plan(game)!.seed, of(0.875), tail(game));
    },
  },

  "Settings put back: not for a number the player typed, nor when the player asks for Random": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      for (const typed of [true, false]) {
        if (!typed) wipe(game);
        const base = made(game);
        const { n } = await inForceFrom(game, typed, base), back = { adultDoors: game.setting("adultDoors") as boolean };
        game.saveGame(0);
        await game.frames(5);
        const again = async (rows: Record<string, boolean | number | string>, draw: string, more: number): Promise<void> => {
          game.setSetting("seedPickTest", draw);
          await restart(game, rows);
          await newSeed(game, base + more);
          assert.equal(plan(game)!.seed, of(Number(draw)), `${typed ? "typed" : "picked"} ${n}, ${more}\n` + tail(game));
        };
        await again(typed ? { ...flip(game), seed: 0 } : flip(game), "0.25", 2);
        await restart(game);
        await again(typed ? back : { ...back, seed: 0 }, "0.75", 3);
      }
    },
  },

  // ---- bug 817: "paste its Seed ID to go back to them": the ID stands in the row a paste fills ----

  "Old Seed ID: a changed setting that replaces the seed played puts its Seed ID in the row a paste fills, and pasted it brings that seed back": {
    fake: true, timeout: 400000, run: async (game, assert) => {
      for (const typed of [false, true]) {
        if (typed) wipe(game);
        const base = made(game);
        const { n, first } = await inForceFrom(game, typed, base), id = idShown(game);
        assert.ok(id.includes(`-${n}-`), id);
        game.saveGame(0);
        await game.frames(5);
        // (nothing changed: nothing written)
        await restart(game);
        assert.equal(game.setting(BEFORE), "", "the same settings: no seed replaced");
        game.setSetting("seedPickTest", "0.25");
        await restart(game, flip(game));
        await newSeed(game, base + 2);
        assert.equal(made(game), base + 2, tail(game));
        assert.equal(game.setting(BEFORE), id, `the old seed's ID, typed ${typed}`);
        game.toTitle();
        await game.frames(10);
        assert.equal(titleCard(game).includes("paste its Seed ID to go back to them"), !typed, titleCard(game));
        assert.ok(titleCard(game).includes(OLD_ID), `where the old ID stands (approved 2026-12-26), typed ${typed}: ` + titleCard(game));
        // (the row written is no changed setting: no other seed is made, the one made stays stored, on the title or after)
        const second = plan(game)!, stored = JSON.stringify(second);
        await clockPast(game, 3500);
        assert.equal(made(game), base + 2, "no seed made of the row\n" + tail(game));
        assert.equal(JSON.stringify(plan(game)), stored);
        await restart(game);
        assert.equal(made(game), base + 2, "nor at the next start\n" + tail(game));
        assert.equal(plan(game)!.seed, second.seed);
        assert.equal(checked(game), 1, tail(game));
        assert.equal(game.setting(BEFORE), id, "it stays while the new seed is played");
        game.toTitle();
        await game.frames(10);
        assert.ok(!titleCard(game).includes(OLD_ID), "said once, when the seed is replaced: " + titleCard(game));
        // (the title's sentence: true)
        await restart(game, { seedIdPaste: String(game.setting(BEFORE)) });
        await newSeed(game, base + 3);
        assert.equal(plan(game)!.seed, n, tail(game));
        assert.equal(plan(game)!.ph, first.ph, "the same save folder: its saves");
        assert.deepEqual(plan(game)!.c, first.c);
      }
    },
  },

  "Old Seed ID: settings changed again before the new seed was played: the ID kept is the last seed's that has saves": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      for (const typed of [false, true]) {
        if (typed) wipe(game);
        const base = made(game);
        await inForceFrom(game, typed, base);
        const id = idShown(game);
        game.saveGame(0);
        await game.frames(5);
        game.setSetting("seedPickTest", "0.25");
        await restart(game, flip(game));
        await newSeed(game, base + 2);
        assert.equal(game.setting(BEFORE), id);
        // (changed once more, the second seed never started; then once more, the third started and not saved in)
        game.setSetting("seedPickTest", "0.125");
        await restart(game, { scrubs: 1 });
        await newSeed(game, base + 3);
        assert.equal(made(game), base + 3, tail(game));
        assert.equal(game.setting(BEFORE), id, "not the second seed's, which has no saves");
        game.toTitle();
        await game.frames(10);
        assert.ok(!titleCard(game).includes("saves are kept"), "nor does the title speak of its saves: " + titleCard(game));
        await restart(game);
        assert.equal(checked(game), 1, tail(game));
        game.setSetting("seedPickTest", "0.75");
        await restart(game, flip(game));
        await newSeed(game, base + 4);
        assert.equal(made(game), base + 4, tail(game));
        assert.equal(game.setting(BEFORE), id, "nor the third's");
        // (the fourth played and saved in: from now on it is the one)
        await restart(game);
        const fourth = idShown(game);
        assert.notEqual(fourth, id);
        game.saveGame(1);
        await game.frames(5);
        game.setSetting("seedPickTest", "0.875");
        await restart(game, { scrubs: 0 });
        await newSeed(game, base + 5);
        assert.equal(made(game), base + 5, tail(game));
        assert.equal(game.setting(BEFORE), fourth);
      }
    },
  },

  "Old Seed ID: a change taken back while the game runs puts the row back too; made again, it is written again": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      // (a setting that moves items: one that moves none leaves no seed behind, bug 1282)
      const { n, first } = await inForce(game, true), id = idShown(game), old = game.setting("adultDoors") as boolean;
      game.saveGame(0);
      await game.frames(5);
      const was = "WW83-5-0R0000000000001101110000000001100301120000";
      await restart(game, { adultDoors: !old, [BEFORE]: was }, none, true);
      await newSeed(game, 2);
      assert.equal(game.setting(BEFORE), id, tail(game));
      game.setSetting("adultDoors", old);
      await game.frames(10);
      assert.equal(plan(game)!.st, first.st, "the seed played before is stored again");
      assert.equal(game.setting("seed"), n);
      assert.equal(game.setting(BEFORE), was, "it is not replaced: the row as it was");
      game.setSetting("adultDoors", !old);
      await game.frames(10);
      assert.notEqual(plan(game)!.st, first.st);
      assert.equal(game.setting(BEFORE), id);
      assert.equal(made(game), 2, "the one made is stored again\n" + tail(game));
    },
  },

  "Old Seed ID: a seed whose first save was made in the pause menu, and the game closed from there, has saves": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inForce(game, false);
      game.saveGame(0);
      await game.frames(5);
      game.setSetting("seedPickTest", "0.25");
      await restart(game, flip(game));
      await newSeed(game, 2);
      await restart(game);
      const second = idShown(game);
      assert.ok(second.includes(`-${of(0.25)}-`), second);
      game.setGamePaused(true);
      game.setState({ mode: "paused" });
      await game.frames(30);
      game.saveGame(1);
      await game.frames(5);
      game.setSetting("seedPickTest", "0.125");
      await restart(game, flip(game));
      await newSeed(game, 3);
      assert.equal(made(game), 3, tail(game));
      assert.equal(game.setting(BEFORE), second, "the seed just played, not the one before it");
      game.toTitle();
      await game.frames(10);
      assert.ok(titleCard(game).includes(`Seed ${of(0.25)}'s saves are kept`), titleCard(game));
    },
  },

  "Old Seed ID: a Seed ID pasted in the game, with the old seed's settings or others, keeps the ID it put in the row": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      // (a setting that moves items: one that moves none leaves no seed behind, bug 1282)
      await inForce(game, true);
      const id = idShown(game), old = game.setting("adultDoors") as boolean;
      game.saveGame(0);
      await game.frames(5);
      await restart(game, { adultDoors: !old }, none, true);
      await newSeed(game, 2);
      assert.equal(game.setting(BEFORE), id);
      const second = seedIdOf(777, chosenSettings((k) => game.setting(k), false));
      game.setSetting("seedIdPaste", id);
      await game.frames(10);
      assert.equal(game.setting("adultDoors"), old, "pasted");
      assert.equal(game.setting(BEFORE), second, "the paste's own: the ID its rows made before");
      // (and the settings changed again: the made seed stored again, the row still the paste's)
      game.setSetting("adultDoors", !old);
      await game.frames(10);
      assert.equal(game.setting(BEFORE), second, tail(game));
    },
  },

  "Old Seed ID: a pasted Seed ID keeps the row's old meaning, the ID its rows made before": {
    fake: true, run: async (game, assert) => {
      await inForce(game, true);
      const id = idShown(game), other = seedIdOf(777, { ...chosenSettings((k) => game.setting(k), false), rando_chest_size: game.setting("chestSizes") ? 0 : 1 });
      assert.notEqual(other, id);
      game.saveGame(0);
      await game.frames(5);
      // (a row changed and an ID pasted before the same start: the changed rows' own ID, as the notice says)
      const rows = { scrubs: 1 }, changed = seedIdOf(777, chosenSettings((k) => (k === "scrubs" ? 1 : game.setting(k)), false));
      await restart(game, { ...rows, seedIdPaste: other });
      await newSeed(game, 2);
      assert.equal(made(game), 2, tail(game));
      assert.equal(game.setting(BEFORE), changed);
    },
  },

  // (second review, D: Restore defaults asks for a fresh number; the number to put back is forgotten with it)
  "Changed settings: Restore defaults after a picked seed was to be replaced gives a fresh number, not the old one back": {
    fake: true, run: async (game, assert) => {
      // (the seed is made of Default's own settings, so Restore defaults makes the menu the seed's own again)
      const again = async (launcher: Record<string, boolean | number | string>, frames: number): Promise<void> => {
        const seed = Number(game.setting("seed")), draws = String(game.setting("seedPickTest") ?? "");
        fresh(game);
        setUp(game, seed, false);
        game.setSetting("seedPickTest", draws);
        for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
        await game.frames(1);
        if (frames > 1) { game.enterMap(MAP_A); await game.frames(frames); }
      };
      setUp(game, 0, false);
      game.setSetting("seedPickTest", "0.5");
      await game.start();
      game.enterMap(MAP_A);
      await newSeed(game, 1);
      const n = of(0.5), first = plan(game)!;
      assert.equal(first.seed, n, tail(game));
      await again({}, 40);
      assert.equal(made(game), 1, tail(game));
      assert.equal(checked(game), 1, "played\n" + tail(game));
      await again(flip(game), 1);   // (to be replaced; closed before a seed was stored)
      assert.notEqual(game.setting("seed"), n);
      game.setSetting("seedPickTest", "0.125");
      await again({ resetSeedOptions: true }, 40);
      await newSeed(game, 2);
      assert.equal(made(game), 2, "a new seed, as Restore defaults asks\n" + tail(game));
      assert.equal(plan(game)!.seed, of(0.125), "a fresh number");
      assert.equal(game.setting("seed"), of(0.125));
      assert.equal(seen(game, `seed number ${n} is put back`).length, 0);
    },
  },

  // (review of 9206d9d, 5: when the new seed cannot be made, the way back to the seed in force is said. PUT_BACK approved 2026-12-23; the hold's line is the coordinator's joining of two approved ones.)
  "Changed settings: a new seed that cannot be made says the settings can be put back, and putting them back keeps the seed": {
    fake: true, run: async (game, assert) => {
      const { n, first } = await inForce(game, true);
      const back = { adultDoors: game.setting("adultDoors") as boolean };
      game.setSetting("makeFault", "throw");
      await restart(game, flip(game), (g) => { g.setSetting("makeFault", "throw"); });
      await game.waitFor(() => texts(game, "no seed:").length > 0, 3000).catch(() => undefined);
      await game.frames(10);
      // (Longshot shows three lines of a notice, test/noticefit.ts: the reason and what to do are two notices, so that a
      //  long reason does not cut what to do off. The fake game shows no notice to a test: each is logged as it is given.)
      assert.deepEqual(texts(game, "told the player: No seed was made"), ["told the player: No seed was made: a fault in the make step (the test setting makeFault)"], tail(game));
      const how = texts(game, "told the player: This mod changes some of the game's files");
      assert.deepEqual(how, ["told the player: This mod changes some of the game's files even without a seed, so play is held: " + HOLD_PUT_BACK], tail(game));
      assert.equal(newlyLost(how[0].slice("told the player: ".length)), "", "cut on screen");
      assert.equal(HOLD_PUT_BACK, "close the game, change it in the launcher and start again, or put your settings back to keep the seed you had.");
      await restart(game, back, (g) => { g.setSetting("makeFault", ""); });
      kept(game, assert, n, first, "the settings put back");
    },
  },

  ...both("Refused settings: the seed in force is kept and played, and the player reads the real reason", async (game, assert, typed) => {
    const { n, first } = await inForce(game, typed);
    // (Standard's Door of Time, Song of Time, then Shuffle songs off: the seed maker refuses the pair)
    await restart(game, { shuffleSongs: false });
    kept(game, assert, n, first, "refused settings");
    assert.equal(toldKept(game), 0, "not 'keeps its original settings'\n" + tail(game));
    assert.equal(texts(game, "told the player: " + REFUSED).length, 1, "the reason, with the seed's keeping\n" + tail(game));
    // (and again at the next start, the rows still refused)
    await restart(game);
    kept(game, assert, n, first, "still refused");
    assert.equal(texts(game, "told the player: " + REFUSED).length, 1);
    // (put right, back to the seed's own settings: nothing made, nothing said)
    await restart(game, { shuffleSongs: true });
    kept(game, assert, n, first, "put back");
    assert.equal(texts(game, "told the player: " + REFUSED).length + toldKept(game), 0, tail(game));
    // (refused again, then put right another way: the player's new settings make a seed)
    await restart(game, { shuffleSongs: false });
    kept(game, assert, n, first, "refused again");
    game.setSetting("seedPickTest", "0.75");
    await restart(game, { doorOfTime: 0 });
    await newSeed(game, 2);
    assert.equal(made(game), 2, "settings the maker takes, other than the seed's\n" + tail(game));
    assert.equal(plan(game)!.seed, typed ? n : of(0.75));
  }),
} satisfies Tests;
