// The "Paste a Seed ID" row (fixed.ts readPastedSeedId, main.ts pasteSeedId). No game needed: the menu's rows as
// pins.test.ts has them; the seeds themselves made from both sides are compared by tools/seed_paste_check.mjs.

import type { FakeGame, Tests } from "longshot/testing";
import { NEW_PLACEMENT, PASTE_NOTICES, PRESET_VALUES_FEATURE, SEED_MAX, chosenSettings, encodeOptions, presetRows, presetSettings, readPastedSeedId, rowsFromSettings, seedIdOf, seedSummary,
  settingsStamp } from "../src/fixed.ts";
import log from "longshot/log";
import { rowsOpen } from "./main.test.ts";

type Value = boolean | number;
const B = [false, true] as const;
/** Every seed row of mod.toml a player can change, with every value it offers (as pins.test.ts's CHOICES). */
const CHOICES: Record<string, readonly Value[]> = {
  preset: [0, 1, 2, 3, 4], noLogic: B, resetSeedOptions: B,
  excludeSkulltulaHouse: B, excludeFrogs: B, excludeFishing: B, excludeBowling: B, excludeArchery: B, excludeGalleries: B, excludeSkullKid: B,
  excludeForestStage: B, excludeDiving: B, excludeCuccos: B, excludeDog: B,
  ammoPickups: [0, 1, 2], rupeeFill: B, infiniteAmmo: B, seedHints: B, chestSizes: B,
  dungeonKeys: [0, 1, 2], bossKeys: [0, 1], mapsCompasses: [0, 1, 2], dungeonEntrances: [0, 1, 2, 3, 4], shuffleBosses: B,
  shopPrices: [0, 1, 2, 3], everyShelf: B, eitherAgeSwords: B, shuffleQuests: B, shuffleLightArrows: B,
  requireLetter: B, castleGuards: B, gerudoGuards: B, openDeku: B, shuffleSwordShield: B, soilWithoutBugs: B, skulltulasByDay: B,
  goldSkulltulas: [0, 1, 2, 3], shuffleHearts: B, shuffleSongs: B, shuffleMagic: B, shuffleOcarinas: B, shuffleMasterSword: B,
  doorOfTime: [0, 1, 2], openForest: B, fastCrawl: B, houseHints: B, startRupees: B, freeScarecrow: B, scrubs: [0, 1, 2],
  fairyPrices: [0, 1, 2], frogChecks: B, ganonBridge: [0, 1, 2, 3, 4, 5, 6, 7], shuffleRewards: B, adultDoors: B, startingAge: [0, 1, 2], potShuffle: [0, 1],
  triforceHunt: [0, 1, 2, 3, 4, 5], triforceNeed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  skipOpening: B, fastPush: B, fastSkullKid: B, anyFish: B, archeryWins: B,
};
/** mod.toml's defaults for those rows. */
const DEFAULTS: Record<string, Value> = {
  preset: 0, noLogic: false, resetSeedOptions: false,
  excludeSkulltulaHouse: false, excludeFrogs: false, excludeFishing: false, excludeBowling: false, excludeArchery: false, excludeGalleries: false, excludeSkullKid: false,
  excludeForestStage: false, excludeDiving: false, excludeCuccos: false, excludeDog: false,
  ammoPickups: 0, rupeeFill: false, infiniteAmmo: false, seedHints: false, chestSizes: false,
  dungeonKeys: 0, bossKeys: 1, mapsCompasses: 2, dungeonEntrances: 0, shuffleBosses: false,
  shopPrices: 3, everyShelf: false, eitherAgeSwords: true, shuffleQuests: false, shuffleLightArrows: false,
  requireLetter: true, castleGuards: true, gerudoGuards: false, openDeku: false, shuffleSwordShield: false, soilWithoutBugs: false, skulltulasByDay: false,
  goldSkulltulas: 0, shuffleHearts: false, shuffleSongs: false, shuffleMagic: false, shuffleOcarinas: false, shuffleMasterSword: false,
  doorOfTime: 0, openForest: false, fastCrawl: false, houseHints: false, startRupees: false, freeScarecrow: false, scrubs: 0,
  fairyPrices: 0, frogChecks: false, ganonBridge: 0, shuffleRewards: false, adultDoors: false, startingAge: 0, potShuffle: 0, triforceHunt: 0, triforceNeed: 0,
  skipOpening: true, fastPush: true, fastSkullKid: true, anyFish: true, archeryWins: true,
};
const INVALID = /^Choose Closed or Open for the Door of Time when songs are not shuffled\.$/;
/** The rows a paste writes: every seed row but Preset and Restore defaults (set to Custom and off beside them). */
const SEED_ROWS = Object.keys(CHOICES).filter(k => k !== "preset" && k !== "resetSeedOptions");

/** main.ts nextSettings, after the start's fills: Restore defaults fills in Default's rows; the Preset row itself changes
 *  no setting (owner 2026-12-20: a named preset fills in its rows when chosen; random rows under one are a changed one). */
function settingsOf(menu: Readonly<Record<string, unknown>>) {
  const m: Readonly<Record<string, unknown>> = menu.resetSeedOptions === true ? { ...menu, ...presetRows(4), preset: 4 } : menu;
  return chosenSettings(id => m[id], m.noLogic === true);
}
const sorted = (s: Record<string, unknown>) => Object.fromEntries(Object.keys(s).sort().map(k => [k, s[k]]));
function lcg(seed: number) {
  let x = seed >>> 0;
  return (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x >>> 8) % n; };   // (high bits: the low ones repeat)
}

/** One menu's round trip: its seed's ID pasted gives rows (with Preset Custom) that make exactly the same settings and
 *  seed. Returns false for a pair the seed maker refuses, else a reason or null. */
function roundTrip(menu: Readonly<Record<string, unknown>>, seed: number): string | false | null {
  let s: Record<string, number | string>;
  try { s = settingsOf(menu); }
  catch (e) { const m = e instanceof Error ? e.message : String(e); return INVALID.test(m) ? false : "refused: " + m; }
  const id = seedIdOf(seed, s);
  if (!seedSummary(seed, settingsStamp(s), s).includes("Seed ID — " + id)) return "the tracker prints another ID than " + id;
  const got = readPastedSeedId(id);
  if (!got.ok) return `${id} refused (${got.why})`;
  if (got.seed !== seed) return `${id} gave seed ${got.seed}`;
  if (Object.keys(got.rows).sort().join() !== [...SEED_ROWS].sort().join()) return "rows " + Object.keys(got.rows).sort().join();
  for (const [k, v] of Object.entries(got.rows)) if (!CHOICES[k].includes(v)) return `${k} = ${v} is not one of its values`;
  const back = settingsOf({ ...got.rows, preset: 0, resetSeedOptions: false });
  if (JSON.stringify(sorted(back)) !== JSON.stringify(sorted(s))) return id + " gives other settings";
  if (settingsStamp(back) !== settingsStamp(s)) return id + " gives another stamp";
  if (seedIdOf(got.seed, back) !== id) return id + " prints back as " + seedIdOf(got.seed, back);
  // (the rows written: the same rows read from mod.toml's Custom; a named preset's rows are the preset's settings)
  if (menu.preset === 0 && menu.resetSeedOptions !== true)
    for (const k of SEED_ROWS) if (k !== "fairyPrices" && got.rows[k] !== menu[k] && !sameSettings(menu, k, got.rows[k])) return `${k}: ${menu[k]} -> ${got.rows[k]}`;
  return null;
}
/** A row a paste wrote otherwise than the menu held, but to the same settings (a row the settings ignore: Light Arrows,
 *  Magic with Quest Rewards off; Ocarinas off with songs off). */
function sameSettings(menu: Readonly<Record<string, unknown>>, k: string, v: Value): boolean {
  try { return settingsStamp(settingsOf({ ...menu, [k]: v })) === settingsStamp(settingsOf(menu)); } catch { return false; }
}

const ok = (text: string) => readPastedSeedId(text);
const offId = () => seedIdOf(81, settingsOf(DEFAULTS));

/** A player's rows (Standard chosen in the launcher, seed 4242), a friend's Seed ID pasted in the launcher, the game started. */
async function launcherPaste(game: FakeGame, assert: { notEqual: (a: unknown, b: unknown, why?: string) => void }) {
  const mine = { ...DEFAULTS, preset: 2, seed: 4242 };
  for (const [k, v] of Object.entries(mine)) game.setSetting(k, v);
  // (Standard chosen in the launcher too. Its rows are filled in before the paste, so the old ID is Standard's seed:
  //  by Longshot when the preset is chosen (written here as its launcher writes them: the fake game fills nothing in
  //  before the start), or on an older Longshot by the mod's start, before it reads the paste)
  if (game.hasFeature(PRESET_VALUES_FEATURE as never)) for (const [k, v] of Object.entries(presetRows(2))) game.setSetting(k, v);
  const oldId = seedIdOf(4242, settingsOf({ ...mine, ...presetRows(2) }));
  assert.notEqual(oldId, seedIdOf(4242, settingsOf(mine)), "Standard's ID is not the unfilled rows'");
  const friend = { ...DEFAULTS, noLogic: true, dungeonEntrances: 3, goldSkulltulas: 2, shopPrices: 1, shuffleSongs: true,
    shuffleOcarinas: true, doorOfTime: 2, fairyPrices: 1, startRupees: true, gerudoGuards: true, requireLetter: false };
  const friendId = seedIdOf(777, settingsOf(friend));
  game.setSetting("seedIdPaste", "Seed ID — " + friendId);
  await game.start();
  await game.frames(5);
  return { friend, friendId, oldId };
}

export default {
  "Seed ID paste: every row's every value, every preset with and without No Logic, round trips to the same rows and seed": (_game, assert) => {
    let checked = 0;
    for (const [k, values] of Object.entries(CHOICES)) for (const v of values) for (const noLogic of B) {
      const why = roundTrip({ ...DEFAULTS, noLogic, [k]: v }, 1 + checked);
      if (why === false) continue;
      assert.equal(why, null, `${k}=${v} noLogic=${noLogic}`);
      checked++;
    }
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) for (const reset of B)
      assert.equal(roundTrip({ ...DEFAULTS, preset, noLogic, resetSeedOptions: reset }, 1000 + preset), null, `preset ${preset} noLogic ${noLogic} reset ${reset}`);
    // (the seed numbers' ends: 1, the row's max; 0 is the row's Random, never a seed's, and its Seed ID is refused:
    //  test/seedrandom.test.ts)
    for (const seed of [1, SEED_MAX]) assert.equal(roundTrip(DEFAULTS, seed), null, "seed " + seed);
    assert.ok(checked > 150, "rows checked " + checked);
  },

  "Seed ID paste: 4000 random menus, and random menus under each preset, round trip to the same rows and seed": (_game, assert) => {
    const rnd = lcg(20261220);
    let made = 0;
    for (let i = 0; i < 4000; i++) {
      const menu: Record<string, Value> = {};
      for (const [k, values] of Object.entries(CHOICES)) menu[k] = values[rnd(values.length)];
      if (i % 5) { menu.preset = 0; menu.resetSeedOptions = false; }   // (mostly Custom: a named preset is one of five sets)
      const why = roundTrip(menu, rnd(SEED_MAX) + 1);
      if (why === false) continue;
      assert.equal(why, null, JSON.stringify(menu));
      made++;
    }
    assert.ok(made > 3000, "menus checked " + made);
  },

  "Seed ID paste: refuse No Logic with shuffled dungeon rewards instead of dropping them": (_game, assert) => {
    const settings = presetSettings(2, false);
    settings.rando_dungeon_rewards = 1;
    const id = seedIdOf(806011, settings);
    assert.ok(id.includes("-0V"));
    assert.ok(readPastedSeedId(id).ok);
    assert.ok(!readPastedSeedId(id.replace("-0V", "-1V")).ok);
  },

  "Seed ID paste: spaces, lower case and the tracker's \"Seed ID — \" before it are taken": (_game, assert) => {
    const id = offId();
    for (const text of [id, " " + id + " ", id.toLowerCase(), "Seed ID — " + id, "Seed ID - " + id, id.slice(0, 10) + " " + id.slice(10)]) {
      const got = ok(text);
      assert.ok(got.ok, JSON.stringify(text));
      if (got.ok) assert.equal(seedIdOf(got.seed, got.settings), id, JSON.stringify(text));
    }
  },

  "Seed ID paste: another placement, a newer or mistyped code, junk and an old Willow Woods ID are refused, each in its words": (_game, assert) => {
    const id = offId(), code = encodeOptions(settingsOf(DEFAULTS));
    const refused = (text: string, why: string) => {
      const got = ok(text);
      assert.equal(got.ok, false, JSON.stringify(text));
      if (!got.ok) { assert.equal(got.why, why, JSON.stringify(text)); assert.ok(got.notice.endsWith("Nothing was changed."), got.notice); }
    };
    for (const p of [NEW_PLACEMENT - 1, NEW_PLACEMENT + 1, 64, 1]) {
      refused(id.replace("WW" + NEW_PLACEMENT, "WW" + p), "placement");
      const got = ok(id.replace("WW" + NEW_PLACEMENT, "WW" + p));
      if (!got.ok) assert.equal(got.notice, PASTE_NOTICES.placement(p));
    }
    assert.match(PASTE_NOTICES.placement(87), /\(placement 87; yours is 88\)/);
    // (newer: a row past ZN, a digit at ZB or ZC, whose rows this version does not have, a ZD to ZN digit that is no choice or is its default at the end, a W, X, Y or Z digit that is no choice, X's need with no hunt, an S to ZA code ending in its
    //  default, a bridge digit past 7; mistyped: a character changed, one left out or added, a digit out of range, the seed
    //  past the row's max)
    const v = code.slice(1) + "00" + "2" + "1";   // (S, T, U and V, then W, X, Y, Z and ZA)
    assert.ok(ok(`WW${NEW_PLACEMENT}-81-0W${v}1`).ok, "a hunt's own code is read");
    for (const bad of ["ZO" + v + "00000" + "0000000000000" + "1", "ZB" + v + "000001", "ZB" + v + "000003", "ZC" + v + "0000003", "ZC" + v + "0000000", "ZC" + v + "0000002", "ZD" + v + "00000002", "ZN" + v + "00000" + "00" + "0000000000" + "2",
      "ZN" + v + "00000" + "00" + "0000000000" + "0", "W" + v + "6", "W" + v + "0", "X" + v + "01", "X" + v + "10", "Y" + v + "002", "Y" + v + "000",
      "Z" + v + "0002", "Z" + v + "0000", "ZA" + v + "00003", "ZA" + v + "00000", "S" + code.slice(1) + "0", "T" + code.slice(1) + "00", "T" + code.slice(1) + "08", "U" + code.slice(1) + "001",
      "V" + code.slice(1) + "0010"])
      refused(`WW${NEW_PLACEMENT}-81-0${bad}`, "unknown");
    refused(id.slice(0, -1), "unknown");
    refused(`WW${NEW_PLACEMENT}-81-0 R00 then more words`, "unknown");
    refused(id + "0", "unknown");
    refused(id.slice(0, -3) + "9" + id.slice(-2), "unknown");
    refused(`WW${NEW_PLACEMENT}-${SEED_MAX + 1}-0${code}`, "unknown");
    refused(`WW${NEW_PLACEMENT}-99999999999-0${code}`, "notId");   // (11 digits: no seed number at all)
    refused(`WW${NEW_PLACEMENT}-81-2${code}`, "notId");
    for (const junk of ["junk" + id, "WW80-10-" + id, "https://example.invalid/" + id, "", " ", "hello", "81", "WW80", "WW80-81", "WW80-81-0", code, "https://example.invalid/WW79-81-0"])
      refused(junk, "notId");
    for (const old of ["ABCDE-FGHJK-MNPQR", "0A1B2-C3D4E-F5G6H-J7K8M", "abcde fghjk mnpqr stvwx yz012 34567 89abc"]) refused(old, "oldWillowWoods");
    assert.equal(PASTE_NOTICES.notId, "That is not a Seed ID. Copy the part that starts with WW from the tracker's Seed tab. Nothing was changed.");
  },

  "Seed ID paste: an empty box changes no row and no seed": {
    fake: true, run: async (game: FakeGame, assert) => {
      const custom = { ...DEFAULTS, ammoPickups: 2, dungeonKeys: 1, shuffleHearts: true, fairyPrices: 2, seed: 4242 };
      for (const [k, v] of Object.entries(custom)) game.setSetting(k, v);
      game.setSetting("seedIdPaste", "");
      const ids = [...Object.keys(custom), "seedIdBefore"];
      const before = ids.map(k => k === "seedIdBefore" ? "" : custom[k as keyof typeof custom]);   // (the fake game reads none before the start)
      await game.start();
      await game.frames(5);
      assert.deepEqual(ids.map(k => game.setting(k)), before, "an empty box changes nothing");
      assert.equal(game.logs.filter(l => l.text.includes("Seed ID paste")).length, 0);
      assert.equal(game.setting("seedIdPaste"), "");
    },
  },

  "Seed ID paste: a refused ID at the start changes no row, empties the box and says why": {
    fake: true, run: async (game: FakeGame, assert) => {
      game.setSetting("seed", 4242);
      game.setSetting("ammoPickups", 2);
      game.setSetting("seedIdPaste", "WW78-81-0" + encodeOptions(settingsOf(DEFAULTS)));
      const set: Record<string, unknown> = { ...DEFAULTS, seed: 4242, ammoPickups: 2, seedIdBefore: "" };
      const ids = Object.keys(set);
      const before = ids.map(k => set[k]);
      await game.start();
      await game.frames(5);
      assert.deepEqual(ids.map(k => game.setting(k)), before, "nothing changed");
      assert.equal(game.setting("seedIdPaste"), "", "the box emptied, so it is not read again");
      assert.ok(game.logs.some(l => l.text === "told the player: " + PASTE_NOTICES.placement(78)), game.logs.map(l => l.text).join("\n"));
    },
  },

  // (the launcher's paste is read at a start, with the rows that make a seed locked as a player's Longshot locks them:
  //  the mod's own writes of every row must be taken under the locks)
  "Seed ID paste: an ID pasted in the launcher sets every row, the seed number and Custom at the next start, and keeps the old ID": {
    fake: true, run: async (game: FakeGame, assert) => {
      assert.ok(game.hasFeature("settings.setLocked"), "this Longshot locks the seed rows in the game: the paste is tested under the locks");
      const { friend, friendId, oldId } = await launcherPaste(game, assert);
      assert.throws(() => game.setSetting("seed", 5), undefined, "the rows are locked for the player, and the paste's writes were taken all the same");
      assert.equal(game.setting("preset"), 0);
      assert.equal(game.setting("seed"), 777);
      assert.equal(game.setting("seedIdPaste"), "");
      assert.equal(game.setting("seedIdBefore"), oldId);
      for (const k of SEED_ROWS) assert.equal(game.setting(k), (friend as Record<string, unknown>)[k], k);
      const now = settingsOf(Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, game.setting(k)])));
      assert.equal(seedIdOf(Number(game.setting("seed")), now), friendId);
      // (the log cuts a long line: the notice's start is read there, the old ID in its row)
      assert.ok(game.logs.some(l => ("told the player: " + PASTE_NOTICES.loaded + PASTE_NOTICES.before(oldId)).startsWith(l.text)
        && l.text.startsWith("told the player: " + PASTE_NOTICES.loaded)), game.logs.map(l => l.text).join("\n"));
    },
  },

  // (only this tail needs the rows open: Preset is changed in the Mods tab, which a Longshot that locks rows refuses)
  "Seed ID paste: the rows of an ID pasted in the launcher are Custom's from then on (a Longshot that locks no row)": {
    fake: true, run: async (game: FakeGame, assert) => {
      rowsOpen(game);
      const { friend } = await launcherPaste(game, assert);
      for (const k of SEED_ROWS) assert.equal(game.setting(k), (friend as Record<string, unknown>)[k], k);
      // (after another preset, Custom brings the pasted rows back, not the rows Longshot remembered as Custom's when
      //  Standard was chosen; fixed.ts pasteWrites. An older Longshot puts nothing back.)
      if (!game.hasFeature(PRESET_VALUES_FEATURE as never)) { log.info("[skip] this Longshot fills no preset in itself: Custom puts nothing back"); return; }
      game.setSetting("preset", 3);
      await game.frames(3);
      assert.equal(game.setting("dungeonEntrances"), presetRows(3).dungeonEntrances);
      game.setSetting("preset", 0);
      await game.frames(3);
      for (const k of SEED_ROWS) assert.equal(game.setting(k), (friend as Record<string, unknown>)[k], "Custom again: " + k);
    },
  },

  // (an ID with the last row on and a ten-digit seed number is 81 bytes, 93 with the
  //  Seed tab's label; Longshot refuses a text longer than the row's maxLength, in the menu and from the mod alike)
  "Seed ID paste: the longest Seed ID, with the Seed tab's label, goes through the paste row, and the longest old ID into its row": {
    fake: true, run: async (game: FakeGame, assert) => {
      rowsOpen(game);   // (the paste row's own limit is asked, not the lock)
      // (the last row on, so every digit is written; the largest seed number)
      const longest = { ...DEFAULTS, shuffleQuests: true, excludeDog: true };
      const mine = { ...longest, seed: SEED_MAX };
      for (const [k, v] of Object.entries(mine)) game.setSetting(k, v);
      const oldId = seedIdOf(SEED_MAX, settingsOf(mine));
      const friend = { ...longest, excludeCuccos: true };
      const friendId = seedIdOf(SEED_MAX - 1, settingsOf(friend));
      assert.ok(oldId.length >= 81 && friendId.length === oldId.length, `the longest ID of today's rows: ${oldId.length} characters`);
      await game.start();
      await game.frames(5);
      // (set by the player after the start: the row's own limit is asked, as the menu and the launcher ask it)
      game.setSetting("seedIdPaste", "Seed ID \u2014 " + friendId);
      await game.frames(3);
      assert.equal(game.setting("seed"), SEED_MAX - 1);
      assert.equal(game.setting("seedIdPaste"), "");
      assert.equal(game.setting("seedIdBefore"), oldId, "the old ID is kept whole");
      const now = settingsOf(Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, game.setting(k)])));
      assert.equal(seedIdOf(Number(game.setting("seed")), now), friendId);
    },
  },

  "Seed ID paste: in the Mods tab, a good ID is used at once; a refused text is left to mend and said when it rests": {
    fake: true, run: async (game: FakeGame, assert) => {
      rowsOpen(game);
      game.setSetting("seed", 5);
      await game.start();
      await game.frames(5);
      const friend = { ...DEFAULTS, ammoPickups: 1, scrubs: 2, shuffleMasterSword: true, doorOfTime: 1 };
      const friendId = seedIdOf(31337, settingsOf(friend));
      // (typed a character at a time: a part is refused only once it rests, and never emptied)
      game.setSetting("seedIdPaste", friendId.slice(0, 7));
      await game.frames(3);
      assert.equal(game.setting("seedIdPaste"), friendId.slice(0, 7), "a text being typed is left");
      assert.equal(game.setting("seed"), 5);
      game.setSetting("seedIdPaste", friendId);
      await game.frames(3);
      assert.equal(game.setting("seed"), 31337);
      assert.equal(game.setting("preset"), 0);
      assert.equal(game.setting("seedIdPaste"), "");
      for (const k of SEED_ROWS) assert.equal(game.setting(k), (friend as Record<string, unknown>)[k], k);
      assert.equal(game.setting("seedIdBefore"), seedIdOf(5, settingsOf(DEFAULTS)));
      assert.ok(game.logs.some(l => l.text.startsWith("told the player: " + PASTE_NOTICES.loaded)));
      assert.equal(game.logs.filter(l => l.text.startsWith("told the player: " + PASTE_NOTICES.notId)).length, 0, "the part typed was never refused");
      // (a junk text, resting: said, the rows kept)
      game.setSetting("seedIdPaste", "hello");
      for (const t0 = Date.now(); Date.now() - t0 < 6000 && !game.logs.some(l => l.text === "told the player: " + PASTE_NOTICES.notId);) await game.frames(5);
      assert.ok(game.logs.some(l => l.text === "told the player: " + PASTE_NOTICES.notId));
      assert.equal(game.setting("seed"), 31337);
      assert.equal(game.setting("seedIdPaste"), "hello");
      assert.ok(!game.logs.some(l => l.text.includes("Seed ID paste refused") && l.text.includes("hello")),
        "refusals must not log clipboard text");
    },
  },
} satisfies Tests;
