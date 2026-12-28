// What makes a new seed is chosen in the launcher only (owner 2026-12-23: "Anything that would cause a new seed to be
// made should only be done from the launcher"): while the game runs, every player row of mod.toml is locked in the
// game's menus but the short list below, on the title and in play. The rows come from mod.toml as the fake game read it
// (game.manifest), so a new row fails here until it is locked or put on the list.

import type { Assert, FakeGame, Tests } from "longshot/testing";
import { chosenSettings, settingsStamp } from "../src/fixed.ts";
import { LAUNCHER_ONLY, launcherRowIds, lockLauncherRows } from "../src/launcheronly.ts";
import { toParts } from "../src/plan.ts";
import { KEEPS_SEED } from "../src/seedchange.ts";
import { MAP_A, pastCheck, plan, setUp, texts } from "./main.test.ts";

/** The rows a player may change while playing: they act at once and are no part of any seed. */
const LIVE = ["ammoPickups", "rupeeFill", "infiniteAmmo", "fastCrawl",
  "trackerPopOut", "potsBack", "health_bars", "boss_health", "damage_numbers", "readMaps", "tracker_open"];
/** The rows of the launcher's test settings that are locked too: the mod's own notes of the seed it made. */
const LOCKED_TEST_ROWS = [...Array.from({ length: 20 }, (_, k) => "plan" + k), "seedPicked"];
const KEEPS = "Change this in the launcher, with the game closed. Your seed and its saves stay.";
const CAN_LOCK = "this Longshot cannot lock a settings row (settings.setLocked): the rows that make a new seed would be open in the game";
/** The rows no player can change anywhere (mod.toml readOnly: the mod fills them in): refused with or without a lock,
 *  so a refusal says nothing of a lock. Each is named here with why it needs none. seedIdBefore: the Seed ID before the
 *  last paste, shown to copy; no seed is made of it (test/alwaysreseed.test.ts sets it and keeps the seed). */
const READ_ONLY = ["seedIdBefore"];
/** How many rows' notes said that the seed stays, by the mod's own line of each start since the game was made new (the
 *  fake game tells no lock's reason; the line counts the reasons that were handed to the locks). */
const saidKept = (game: FakeGame): (number | null)[] => texts(game, "Seed parts requested locks for ")
  .map((t) => { const m = /(\d+) launcher rows say the seed stays/.exec(t); return m && Number(m[1]); });
type Setting = { id: string; type: string; group?: string; developer?: boolean; readOnly?: boolean; options?: unknown[]; step?: number; max?: number };
type Value = boolean | number | string;
const M = 2147483647, of = (draw: number) => 1 + Math.floor(draw * M);

const rows = (game: FakeGame): Setting[] => (game.manifest as unknown as { settings: Setting[] }).settings;
/** A value of the row's other than the one it has: what a player would choose. */
function other(game: FakeGame, s: Setting): Value {
  const now = game.setting(s.id);
  if (s.type === "toggle") return !now;
  if (s.type === "choice") return (Number(now) + 1) % s.options!.length;
  if (s.type === "number") return Number(now) + (s.step ?? 1) <= (s.max ?? Infinity) ? Number(now) + (s.step ?? 1) : Number(now) - (s.step ?? 1);
  if (s.type === "text") return now === "x" ? "y" : "x";
  if (s.type === "keybind") return { key: JSON.stringify(now).includes("F7") ? "F8" : "F7", pad: null } as unknown as Value;
  throw new Error("a new type of row: " + s.type);
}
/**
 * What became of the player's change of the row: "taken"; "locked", refused only because of the lock (the same change
 * is taken by `open`, the same game's rows with no lock: so a value the row does not have, or a row no player may
 * write, is never counted as locked); "refused" whatever locks it. A refused change must have left the value. The
 * value is put back.
 */
type Took = "taken" | "locked" | "refused";
async function takes(game: FakeGame, assert: Assert, s: Setting, open: ReadonlySet<string>): Promise<Took> {
  const before = game.setting(s.id), to = other(game, s);
  assert.notDeepEqual(to, before, s.id + ": the try is another value");
  try { game.setSetting(s.id, to); }
  catch {
    await game.frames(1);
    assert.deepEqual(game.setting(s.id), before, s.id + ": refused, so unchanged");
    return open.has(s.id) ? "locked" : "refused";
  }
  assert.notDeepEqual(game.setting(s.id), before, s.id + ": taken");
  game.setSetting(s.id, before as Value);
  await game.frames(1);
  return "taken";
}
const stampNow = (game: FakeGame): string => settingsStamp(chosenSettings((id) => game.setting(id), game.setting("noLogic") === true));

/** `open`: the rows whose change this game took with no lock (openRows). */
async function everyRow(game: FakeGame, assert: Assert, where: string, open: ReadonlySet<string>): Promise<void> {
  const got: Record<Took, string[]> = { taken: [], locked: [], refused: [] };
  for (const s of rows(game)) got[await takes(game, assert, s, open)].push(s.id);
  const player = rows(game).filter((s) => !s.developer).map((s) => s.id);
  assert.ok(player.length >= 61, `${where}: ${player.length} player rows read`);
  assert.equal(player.filter((id) => got.taken.includes(id)).sort().join(" "), [...LIVE].sort().join(" "), where + ": the player rows that can be changed");
  // (refused with no lock too: only the read-only rows, each named; a new one, or a row whose try is no value of it, fails here)
  assert.equal(got.refused.sort().join(" "), [...READ_ONLY].sort().join(" "), where + ": the rows refused whatever locks them");
  assert.equal(rows(game).filter((s) => s.readOnly).map((s) => s.id).sort().join(" "), [...READ_ONLY].sort().join(" "), where + ": mod.toml's readOnly rows");
  assert.equal(player.filter((id) => !LIVE.includes(id) && !READ_ONLY.includes(id) && !got.locked.includes(id)).join(" "), "", where + ": every other player row is refused because of its lock");
  const tests = rows(game).filter((s) => s.developer).map((s) => s.id);
  assert.equal(tests.filter((id) => got.locked.includes(id)).sort().join(" "), [...LOCKED_TEST_ROWS].sort().join(" "), where + ": the locked test rows");
}
/** The rows whose change is taken when nothing is locked: this game started on a Longshot that cannot lock (the title). */
async function openRows(game: FakeGame, assert: Assert): Promise<Set<string>> {
  game.removeFeature("settings.setLocked");
  setUp(game, 81);
  await game.start();
  await game.frames(3);
  const open = new Set<string>();
  for (const s of rows(game)) if (await takes(game, assert, s, new Set()) === "taken") open.add(s.id);
  assert.ok(open.size >= 61, `${open.size} rows open with no lock`);
  for (const id of READ_ONLY) assert.ok(!open.has(id), id + ": read-only, refused with no lock");
  return open;
}

/** A first seed made, then the game started again with it: in force. */
async function seedInForce(game: FakeGame, seed: number, draws: string): Promise<void> {
  setUp(game, seed);
  game.setSetting("seedPickTest", draws);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
  await restart(game);
}
/** The game closed and started again, Link in the map; `launcher`: rows changed in the launcher between the two. */
async function restart(game: FakeGame, launcher: Record<string, Value> = {}): Promise<void> {
  const kept = ["seed", "chestSizes", "adultDoors", "ammoPickups", "seedPickTest"].map((id) => [id, game.setting(id)] as const);
  game.fresh();
  setUp(game, Number(kept[0][1]));
  for (const [id, v] of kept) game.setSetting(id, v as Value);
  for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
  await game.frames(1);
  game.enterMap(MAP_A);
  await game.frames(30);
  await pastCheck(game);
}

export default {
  "Launcher only: on the title and in play, every player row but the live ones is locked": {
    fake: true, run: async (game, assert) => {
      // (mod.toml asks for nightly 1992, which locks rows: a test tool that cannot is a failure, not a pass unseen)
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK);
      // (first with no lock: which rows take a change at all; then the same game started again, its locks on)
      const open = await openRows(game, assert);
      game.fresh();
      for (let k = 0; k < 20; k++) game.setSetting("plan" + k, "");
      setUp(game, 81);
      await game.frames(3);
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK + " (after the start with its locks)");
      assert.equal(game.state().mode, "title");
      await everyRow(game, assert, "title", open);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || (game.enterMap(MAP_A), false), 3000);
      await restart(game);
      assert.equal(game.state().mode, "play");
      assert.equal(texts(game, "check:").length, 1, "a seed in force");
      await everyRow(game, assert, "play", open);
    },
  },

  "Launcher only: each locked row says why, and one that cannot be locked leaves the others locked": (_game, assert) => {
    // (the fake game shows no reason of a row with no place in the Insert menu: the lock's own call is read here)
    const said = new Map<string, string>();
    assert.deepEqual(lockLauncherRows((id, why) => { said.set(id, why); }), []);
    assert.deepEqual([...said.keys()], launcherRowIds());
    assert.equal(new Set(launcherRowIds()).size, launcherRowIds().length, "none twice");
    // (the twelve that keep the seed say so, but with Starting age on Random, where a change can make another: owner approved 2026-12-26)
    assert.equal(LAUNCHER_ONLY, "Change this in the launcher, with the game closed. It makes a new seed.");
    const keeps = [...said].filter(([, why]) => why !== LAUNCHER_ONLY);
    assert.equal(keeps.map(([id]) => id).sort().join(" "), Object.keys(KEEPS_SEED).sort().join(" "));
    assert.equal(keeps.length, 12);
    assert.deepEqual([...new Set(keeps.map(([, why]) => why))], [KEEPS]);
    said.clear();
    assert.deepEqual(lockLauncherRows((id, why) => { said.set(id, why); }, true), []);
    assert.deepEqual([...said.keys()], launcherRowIds());
    assert.deepEqual([...new Set(said.values())], [LAUNCHER_ONLY], "Starting age Random");
    said.clear();
    const failed = lockLauncherRows((id, why) => { if (id === "seed") throw new Error("NotAvailableError"); said.set(id, why); });
    assert.equal(failed.length, 1);
    assert.ok(failed[0].startsWith("seed: ") && failed[0].includes("NotAvailableError"), failed[0]);
    assert.equal(said.size, launcherRowIds().length - 1);
  },

  "Launcher only: the mod gives those notes by the Starting age chosen": {
    fake: true, run: async (game, assert) => {
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK);
      for (const [age, kept] of [[0, 12], [1, 12], [2, 0]] as const) {
        game.fresh();
        setUp(game, 81);
        game.setSetting("startingAge", age);
        await game.start();
        await game.frames(3);
        assert.deepEqual(saidKept(game), [kept], `Starting age ${age}`);
      }
    },
  },

  // (made by this very mod, then the game itself updated: the seed is held, and a changed setting makes another one,
  //  picked number or typed. seedchange.ts atStart's sameAgain)
  "Launcher only: a seed this start could not make again is not said to stay": {
    fake: true, run: async (game, assert) => {
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK);
      await seedInForce(game, 0, "0.25");
      assert.ok(plan(game), "a seed in force");
      assert.deepEqual(saidKept(game), [12], "its own game files: the notes that it stays");
      const seed = Number(game.setting("seed")), parts = Array.from({ length: 20 }, (_, k) => game.setting("plan" + k));
      // (made from the game as it was before the update: its mark of the game's files is another, fp.ts)
      const before = toParts({ ...plan(game)!, fp: "0000beef" });
      const again = async (): Promise<void> => {
        setUp(game, seed);
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.frames(30);
      };
      game.fresh();
      before.forEach((p, k) => game.setSetting("plan" + k, p));
      await again();
      assert.deepEqual(saidKept(game), [0], "the game updated since");
      game.fresh();
      parts.forEach((p, k) => game.setSetting("plan" + k, k ? p : String(p).replace(/.$/, "") + "~"));
      await again();
      assert.equal(plan(game), null, "a stored seed that cannot be read");
      assert.deepEqual(saidKept(game), [0], "nor one that cannot be read");
    },
  },

  // (nothing a player has is known to throw there, so the stored seed is given a mark that cannot be made a text)
  "Launcher only: a stored seed that throws where it is looked at does not end the start: the rows are locked, and play is held": {
    fake: true, run: async (game, assert) => {
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK);
      await seedInForce(game, 0, "0.25");
      const odd = toParts({ ...plan(game)!, ph: { toString: 0, valueOf: 0 } as unknown as string });
      game.fresh();
      setUp(game, Number(game.setting("seed")));
      odd.forEach((p, k) => game.setSetting("plan" + k, p));
      await game.frames(3);
      // (Longshot unlocks the rows of a mod whose start failed, wherever it locked them: so the start must go on)
      assert.equal(texts(game, "the stored seed ").filter((t) => t.includes("can't be read: TypeError")).length > 0, true, "thrown, and caught");
      assert.deepEqual(saidKept(game), [0], "a seed that can't be read: today's note on every row");
      for (const id of ["chestSizes", "noLogic", "seed", "plan0"])
        assert.throws(() => game.setSetting(id, other(game, rows(game).find((s) => s.id === id)!)), undefined, id + ": locked");
      game.enterMap(MAP_A);
      await game.waitFor(() => game.paused, 600);
      assert.deepEqual(texts(game, "new seed:"), [], "not made again by itself");
    },
  },

  "Launcher only: a Longshot that cannot lock a row starts as before, and its rows take the player's change": {
    fake: true, run: async (game, assert) => {
      game.removeFeature("settings.setLocked");
      setUp(game, 81);
      await game.start();
      await game.frames(3);
      assert.deepEqual(game.faults, []);
      game.setSetting("chestSizes", !game.setting("chestSizes"));
      game.setSetting("seed", 82);
      await game.frames(2);
      assert.equal(game.setting("seed"), 82);
    },
  },

  "Launcher only: no row on the live list is part of a seed": {
    fake: true, run: async (game, assert) => {
      setUp(game, 81);
      await game.start();
      await game.frames(3);
      const stamp = stampNow(game), seed = game.setting("seed");
      for (const s of rows(game).filter((r) => LIVE.includes(r.id))) {
        game.setSetting(s.id, other(game, s));
        await game.frames(2);
        assert.equal(stampNow(game), stamp, s.id);
        assert.equal(game.setting("seed"), seed, s.id);
      }
    },
  },

  "Launcher only: a player's try in play leaves the seed being played, over the next start too": {
    fake: true, run: async (game, assert) => {
      // (mod.toml asks for nightly 1992, which locks rows: a test tool that cannot is a failure, not a pass unseen)
      assert.ok(game.hasFeature("settings.setLocked"), CAN_LOCK);
      await seedInForce(game, 0, "0.25");
      const n = of(0.25), st = plan(game)!.st;
      assert.equal(game.setting("seed"), n);
      for (const [id, v] of [["chestSizes", !game.setting("chestSizes")], ["resetSeedOptions", true], ["preset", 1], ["seed", 0], ["seedIdPaste", "WW"]] as const)
        try { game.setSetting(id, v); } catch { /* locked */ }
      game.setSetting("seedPickTest", "0.75");
      await game.frames(10);
      await restart(game);
      await game.frames(30);
      assert.equal(game.setting("seed"), n);
      assert.equal(plan(game)!.seed, n);
      assert.equal(plan(game)!.st, st);
      assert.equal(game.state().mode, "play");
    },
  },

  "Launcher only: a change made in the launcher still makes the next seed, and the mod still writes the locked rows": {
    fake: true, run: async (game, assert) => {
      await seedInForce(game, 0, "0.25");
      assert.equal(game.setting("seed"), of(0.25), "the number picked, written into its locked row");
      assert.equal(game.setting("seedPicked"), of(0.25));
      await restart(game, { adultDoors: !game.setting("adultDoors"), seedPickTest: "0.75" });
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(game.setting("seed"), of(0.75), "back to Random and picked again");
      assert.equal(plan(game)!.seed, of(0.75));
      await restart(game, { resetSeedOptions: true, seedPickTest: "0.5" });
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(game.setting("resetSeedOptions"), false, "Restore defaults turned itself off");
      assert.equal(game.setting("preset"), 4);
      assert.equal(plan(game)!.seed, of(0.5));
      assert.deepEqual(game.faults, []);
    },
  },
} satisfies Tests;
