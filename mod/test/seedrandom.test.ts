// The Seed number row's Random (owner 2026-12-20, launcher-pr-f.md section 2), in the fake
// game: the row at 0 (Random) gets a number picked when a seed is made, written back before it is made; a picked number
// is kept over restarts and picked again when the player's settings change; a typed one never is; a Seed ID with seed
// number 0 is refused; a picked seed's Seed ID makes the same seed elsewhere. The draws come from the tests-only row
// seedPickTest (0 to 1, comma between), so each number is known.

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, plan, rowsOpen, setUp, texts } from "./main.test.ts";
import { PARTS } from "../src/plan.ts";
import { SEED_MAX, cutSettings, readPastedSeedId, seedIdOf } from "../src/fixed.ts";

const M = 2147483647;
const of = (draw: number) => 1 + Math.floor(draw * M);
const PICKED = (n: number) => `Seed number ${n} picked. Share it with the Seed ID in the tracker's Seed tab.`;
const KEPT = "This seed keeps its original settings. To use your new settings, close the game, change one of them again in the launcher and start.";   // (because: wording approved 2026-12-23)
/** The log lines of every start of this test's game so far (the fake game's log starts again at each fresh()). */
const past = new WeakMap<FakeGame, string[]>();
const seen = (game: FakeGame, start: string): string[] =>
  [...(past.get(game) ?? []), ...game.logs.map((l) => l.text)].filter((t) => t.startsWith(start));
const made = (game: FakeGame) => seen(game, "new seed:").length;
/** fresh(), the lines logged so far kept */
function fresh(game: FakeGame): void {
  past.set(game, [...(past.get(game) ?? []), ...game.logs.map((l) => l.text)]);
  game.fresh();
}

async function firstSeed(game: FakeGame, seed: number, draws = ""): Promise<void> {
  setUp(game, seed);
  game.setSetting("seedPickTest", draws);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => made(game) > 0 || texts(game, "no seed:").length > 0, 3000);
  assert1(made(game) === 1, texts(game, "no seed:").join("; "));
}
function assert1(ok: boolean, why: string): void { if (!ok) throw new Error(why); }

const tail = (game: FakeGame) => game.logs.map((l) => l.text.slice(0, 160)).slice(-25).join("\n");

const CARRIED = ["chestSizes", "ammoPickups", "rupeeFill", "infiniteAmmo", "fastCrawl", "adultDoors"];
/** The game started again (the restart: the stored seed applied; the fake game's files given again), Link in the map,
 *  frames run. `launcher`: the rows the player changed in the launcher, the game closed. `open`: on a Longshot that
 *  locks no row (main.test.ts rowsOpen). */
async function restart(game: FakeGame, launcher: Record<string, boolean | number | string> = {}, open = false): Promise<void> {
  const seed = Number(game.setting("seed")), kept = CARRIED.map((id) => [id, game.setting(id)] as const), draws = String(game.setting("seedPickTest") ?? "");
  fresh(game);
  if (open) rowsOpen(game);
  setUp(game, seed);
  for (const [id, v] of kept) game.setSetting(id, v as never);
  game.setSetting("seedPickTest", draws);
  for (const [id, v] of Object.entries(launcher)) game.setSetting(id, v);
  await game.frames(1);
  game.enterMap(MAP_A);
  await game.frames(30);
}

/** Restore defaults for next seed (owner 2026-12-21): the Seed number goes back to Random and the mod's pick is forgotten,
 *  typed or picked before, toggled in the Mods tab or by the launcher before a start; the next seed gets a fresh number. */
function restoreCase(first: number, draws: string, atStart: boolean): Tests[string] {
  return { fake: true, run: async (game: FakeGame, assert) => {
    if (!atStart) rowsOpen(game);
    await firstSeed(game, first, draws);
    await restart(game, {}, !atStart);
    const old = Number(game.setting("seed")), next = of(0.75), why = `${first} ${atStart ? "at the start" : "Mods tab"}`;
    assert.equal(old, first || of(0.25), why);
    assert.equal(Number(game.setting("seedPicked") ?? 0), first ? 0 : old, why);
    game.setSetting("seedPickTest", "0.75");
    if (atStart) {
      // (the launcher's toggle: read at the next start)
      const fakeBefore = made(game);
      fresh(game);
      setUp(game, old);
      game.setSetting("seedPickTest", "0.75");
      game.setSetting("resetSeedOptions", true);
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.waitFor(() => made(game) > fakeBefore || texts(game, "no seed:").length > 0, 3000);
      assert.equal(game.setting("resetSeedOptions"), false, why);
      assert.equal(game.setting("preset"), 4, why);
      assert.equal(made(game), fakeBefore + 1, "a new seed made at the next start: " + why + "\n" + tail(game));
    } else {
      game.setSetting("resetSeedOptions", true);
      await game.frames(8);
      assert.equal(game.setting("resetSeedOptions"), false, why);
      assert.equal(game.setting("preset"), 4, why);
      const now = Number(game.setting("seed"));
      assert.ok(now === 0 || now === next, `back to Random (or a new pick made of it): ${now}, ${why}`);
      assert.equal(Number(game.setting("seedPicked") ?? 0), now, "the old pick forgotten: " + why);
      await restart(game);
      await game.waitFor(() => Number(game.setting("seed")) === next && plan(game)?.seed === next || texts(game, "no seed:").length > 0, 3000);
    }
    assert.equal(Number(game.setting("seed")), next, "a fresh number for the next seed: " + why + "\n" + tail(game));
    assert.equal(Number(game.setting("seedPicked")), next, why);
    assert.equal(plan(game)!.seed, next, why);
  } };
}

export default {
  "Random: the Seed number row's max is SEED_MAX": async (_game, assert) => {
    assert.equal(SEED_MAX, M);
  },

  "Random: a Seed ID with seed number 0 is refused; 1 and the max are taken": async (_game, assert) => {
    const s = cutSettings();
    for (const id of [seedIdOf(0, s), seedIdOf(0, s).replace("-0-", "-00-")]) {
      const got = readPastedSeedId(id);
      assert.equal(got.ok, false, id);
      if (!got.ok) assert.equal(got.why, "unknown", id);
    }
    for (const n of [1, M]) {
      const got = readPastedSeedId(seedIdOf(n, s));
      assert.ok(got.ok, String(n));
      if (got.ok) assert.equal(got.seed, n);
    }
  },

  "Random: a number is picked and written back before the seed is made; the seed is made of it; never 0": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.5");
      const n = of(0.5);
      assert.equal(game.setting("seed"), n, "written back into the row");
      assert.equal(game.setting("seedPicked"), n, "remembered as the mod's pick");
      assert.equal(plan(game)!.seed, n, "the seed made is the picked number's");
      assert.deepEqual(seen(game, "seed number picked:"), [`seed number picked: ${n}`]);
      assert.equal(texts(game, "new seed: 0 ").length, 0);
      // (said with the restart's notice; logged)
      await game.waitFor(() => texts(game, "play stopped: restart needed").length > 0, 600);
      assert.ok(game.logs.some((l) => l.text.includes(PICKED(n))), game.logs.map((l) => l.text).slice(-12).join("\n"));
      // (made and waiting for the restart: never picked again)
      await game.frames(60);
      assert.equal(seen(game, "seed number picked:").length, 1);
      assert.equal(made(game), 1);
      assert.equal(game.setting("seed"), n);
    },
  },

  "Random: the lowest draw makes seed 1, not 0": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0");
      assert.equal(game.setting("seed"), 1);
      assert.equal(plan(game)!.seed, 1);
    },
  },

  "Random: restart + New Game keeps the picked number, and the seed is played": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.25");
      const n = of(0.25);
      await restart(game);
      assert.equal(game.setting("seed"), n);
      assert.equal(made(game), 1, "not made again\n" + tail(game));
      assert.equal(seen(game, "seed number picked:").length, 1, "not picked again");
      assert.equal(texts(game, "check:").length, 1, "the seed in force checked and played");
      assert.equal(seen(game, "told the player: This seed keeps its original settings").length, 0);
      // (and again: a save keeps its seed)
      await restart(game);
      assert.equal(game.setting("seed"), n);
      assert.equal(made(game), 1);
    },
  },

  "Random: a picked number is picked again for the next seed when the settings change": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.25");
      const n = of(0.25), n2 = of(0.75);
      await restart(game);
      assert.equal(made(game), 1);
      // (the player changes a seed setting in the launcher, then starts again)
      game.setSetting("seedPickTest", "0.75");
      await restart(game, { adultDoors: !game.setting("adultDoors") });
      await game.waitFor(() => made(game) > 1 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(made(game), 2, tail(game));
      assert.equal(seen(game, `seed number ${n} was picked by the mod and the settings changed`).length, 1);
      assert.equal(game.setting("seed"), n2, "a new number");
      assert.equal(game.setting("seedPicked"), n2);
      assert.equal(plan(game)!.seed, n2);
      assert.equal(seen(game, "told the player: This seed keeps its original settings").length, 0, "not kept");
      // (then kept over the restart)
      await restart(game);
      assert.equal(game.setting("seed"), n2);
      assert.equal(made(game), 2);
    },
  },

  // (owner 2026-12-23: changed settings always make a new seed; before, a typed number's seed was kept and KEPT said)
  "Random: a typed number is never picked again; a settings change makes that number's seed with the new settings": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 777, "0.5");
      assert.equal(game.setting("seed"), 777);
      assert.equal(seen(game, "seed number picked:").length, 0, "typed: no pick");
      assert.equal(Number(game.setting("seedPicked") ?? 0), 0);
      const st = plan(game)!.st;
      await restart(game);
      assert.equal(made(game), 1, "nothing changed: not made again\n" + tail(game));
      await restart(game, { adultDoors: !game.setting("adultDoors") });
      await game.waitFor(() => made(game) > 1 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(game.setting("seed"), 777);
      assert.equal(made(game), 2, "made again, with the new settings\n" + tail(game));
      assert.equal(plan(game)!.seed, 777);
      assert.notEqual(plan(game)!.st, st);
      assert.equal(seen(game, "seed number picked:").length, 0);
      assert.deepEqual(seen(game, "told the player: This seed keeps"), [], KEPT);
    },
  },

  "Random: a pasted Seed ID's number is the player's, never picked again": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.5");
      const n = of(0.5);
      await restart(game);
      const id = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
      assert.ok(id.startsWith("WW") && id.includes(`-${n}-`), id);
      // (the same Seed ID pasted back: the number is now the paste's; a settings change then makes that number's seed
      //  with the new settings, owner 2026-12-23, and no number is picked)
      await restart(game, { seedIdPaste: id });
      assert.equal(Number(game.setting("seedPicked") ?? 0), 0, "a pasted number is not the mod's pick");
      assert.equal(made(game), 1, "the Seed ID of the seed in force: nothing made\n" + tail(game));
      const st = plan(game)!.st;
      await restart(game, { adultDoors: !game.setting("adultDoors") });
      await game.waitFor(() => made(game) > 1 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(made(game), 2, "the pasted number's seed made with the new settings\n" + tail(game));
      assert.equal(plan(game)!.seed, n);
      assert.notEqual(plan(game)!.st, st);
      assert.equal(game.setting("seed"), n);
      assert.equal(seen(game, "seed number picked:").length, 1);
    },
  },

  "Random: Restore defaults sets a typed Seed number back to Random (in the Mods tab)": restoreCase(777, "0.5", false),
  "Random: Restore defaults sets a typed Seed number back to Random (the launcher's, at the start)": restoreCase(777, "0.5", true),
  "Random: Restore defaults sets a picked Seed number back to Random and forgets the pick (in the Mods tab)": restoreCase(0, "0.25", false),
  "Random: Restore defaults sets a picked Seed number back to Random and forgets the pick (the launcher's, at the start)": restoreCase(0, "0.25", true),

  "Random: the round trip: a picked seed's Seed ID, pasted elsewhere, makes the same seed": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.375");
      const n = of(0.375);
      const first = plan(game)!;
      await restart(game);
      const id = texts(game, "Seed ID — ")[0]?.slice("Seed ID — ".length) ?? "";
      assert.ok(id.includes(`-${n}-`), id);
      // (another player: no seed stored, another number typed and other settings; the Seed ID pasted in the launcher)
      const before = made(game);
      fresh(game);
      setUp(game, 5);
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, "");
      game.setSetting("chestSizes", !game.setting("chestSizes"));
      game.setSetting("seedIdPaste", id);
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.waitFor(() => made(game) > before || texts(game, "no seed:").length > 0, 3000);
      assert.equal(made(game), before + 1, tail(game));
      const again = plan(game)!;
      assert.equal(game.setting("seed"), n);
      assert.equal(again.seed, n);
      assert.equal(again.st, first.st, "the same settings");
      assert.deepEqual(again.c, first.c, "the same chests");
      assert.deepEqual(again.g, first.g, "the same gifts");
      assert.equal(seen(game, "seed number picked:").length, 1, "the paste's number is not picked again");
    },
  },
  "Random: retyping a past pick after another seed keeps the typed number": {
    fake: true, run: async (game, assert) => {
      await firstSeed(game, 0, "0.25");
      const first = Number(game.setting("seed"));
      await restart(game, { seed: 777 });
      await game.waitFor(() => made(game) === 2, 3000);
      assert.equal(game.setting("seed"), 777);
      await restart(game, { seed: first });
      await game.waitFor(() => made(game) === 3, 3000);
      game.setSetting("seedPickTest", "0.75");
      await restart(game, { adultDoors: !game.setting("adultDoors") });
      assert.equal(game.setting("seed"), first, "retyped number was replaced");
    },
  },

  ...Object.fromEntries([0, 777].map((typed) => [`Random: the four settings that work during a game never cost the save its seed (${typed ? "a typed" : "a picked"} number)`, {
    fake: true, run: async (game: FakeGame, assert) => {
      await firstSeed(game, typed, "0.5");
      const n = game.setting("seed"), st = plan(game)!.st;
      game.setSetting("ammoPickups", Number(game.setting("ammoPickups")) === 1 ? 2 : 1);
      for (const id of ["rupeeFill", "infiniteAmmo", "fastCrawl"]) game.setSetting(id, !game.setting(id));
      await restart(game);
      await game.frames(60);
      assert.equal(game.setting("seed"), n, "the number kept\n" + tail(game));
      assert.equal(made(game), 1, "not made again");
      assert.equal(plan(game)!.st, st);
      assert.equal(seen(game, "told the player: This seed keeps").length, 0, "nothing to say");
      // (another setting still counts)
      await restart(game, { adultDoors: !game.setting("adultDoors") });
      await game.waitFor(() => made(game) > 1 || texts(game, "no seed:").length > 0, 3000);
      assert.equal(made(game), 2, "a new seed, typed or picked (owner 2026-12-23)\n" + tail(game));
      assert.equal(seen(game, "told the player: This seed keeps").length, 0, tail(game));
      if (typed) assert.equal(plan(game)!.seed, n, "the typed number's");
      else assert.equal(seen(game, `seed number ${n} was picked by the mod and the settings changed`).length, 1, tail(game));
    },
  } satisfies Tests[string]])),
} satisfies Tests;
