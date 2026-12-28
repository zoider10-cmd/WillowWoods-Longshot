// When a start replaces the seed in force (src/seedchange.ts atStart), with no game: changed settings always make a new
// seed (owner 2026-12-23), a typed or pasted number keeping its number; and every case where the difference may not be
// the player's keeps the seed, with a reason for the log. In the game's flow: test/alwaysreseed.test.ts.

import type { Tests } from "longshot/testing";
import { DEFAULT_CODE, PRESET_CODES, fnv1a, chosenSettings, presetRows, savedSettings, seedOptions, startsAdult, NEW_PLACEMENT } from "../src/fixed.ts";
import { choiceOf } from "../src/seedpick.ts";
import { KEEPS_SEED, ROWS_SHAPE, SEEN_KEY, atStart, changedRows, onlyKeeps, playsOn, putBackPick, readSeen, seedRowIds, seedRowsOf, settingsMark, type StartChoice } from "../src/seedchange.ts";

const A = choiceOf(false, "7111"), B = choiceOf(false, "7112");
const MARK = "aaaa0001", OTHER = "0badc0de";
const D = { sizes: false, songs: true, door: 0 };   // (the rows' defaults)
/** a typed number's seed in force (made with A), the menu at B: the player moved `sizes` since the record */
const typed = { wanted: 900, picked: 0, appliedSeed: 900 as number | null, madeChoice: A as string | undefined, madeStamp: "s1",
  choice: B as string | null, stamp: "s2", settingsError: false,
  seen: { mark: MARK, rows: { sizes: false, songs: true, door: 0 } } as { mark: string; rows: Record<string, unknown> } | null,
  rows: { sizes: true, songs: true, door: 0 } as Record<string, unknown>, mark: MARK, blindFill: false, pasted: false, inPlay: false, defaults: D };
const picked = { ...typed, picked: 900 };

export default {
  "Seed change: the player's changed rows replace the seed in force, typed and picked": async (_game, assert) => {
    assert.deepEqual(atStart(typed), { replace: "typed", kept: "", rows: ["sizes"] }, "a typed or pasted number: the same number, the new settings");
    assert.deepEqual(atStart(picked), { replace: "picked", kept: "", rows: ["sizes"] }, "the mod's pick: a new number");
    // (after an update of the mod: a row the player moved off its default still counts, and so does a row the record does
    //  not have, new with the update, that is off its default now: an update leaves a new row at its default)
    assert.equal(atStart({ ...typed, mark: OTHER }).replace, "typed");
    const without = { mark: MARK, rows: { songs: true, door: 0 } };
    assert.deepEqual(atStart({ ...typed, mark: OTHER, seen: without }), { replace: "typed", kept: "", rows: ["sizes"] }, "a row new with the update, turned on");
    assert.deepEqual(atStart({ ...picked, mark: OTHER, seen: without }), { replace: "picked", kept: "", rows: ["sizes"] });
    // (a Seed ID pasted for this start: with no record, after an update, a preset filled in blind, the rows as recorded)
    for (const more of [{ seen: null }, { mark: OTHER, rows: typed.seen!.rows }, { blindFill: true }, { rows: typed.seen!.rows }])
      assert.equal(atStart({ ...typed, ...more, pasted: true }).replace, "typed", JSON.stringify(more));
    assert.deepEqual(atStart({ ...typed, pasted: true, choice: A, stamp: "s1" }), { replace: null, kept: "" }, "the Seed ID of the seed in force");
  },

  "Seed change: nothing the player changed replaces nothing": async (_game, assert) => {
    for (const base of [typed, picked]) {
      const who = base.picked ? "picked" : "typed";
      assert.deepEqual(atStart({ ...base, choice: A, stamp: "s1" }), { replace: null, kept: "" }, who + ": the seed's own settings");
      assert.deepEqual(atStart({ ...base, choice: A, stamp: "s9" }), { replace: null, kept: "" }, who + ": the stamp alone (a mod update's fixed settings)");
      // (not the seed in force's number: that seed is made anyway, nothing is decided here)
      assert.deepEqual(atStart({ ...base, wanted: 5 }), { replace: null, kept: "" }, who);
      assert.deepEqual(atStart({ ...base, wanted: 0 }), { replace: null, kept: "" }, who + ": Random");
      assert.deepEqual(atStart({ ...base, appliedSeed: null }), { replace: null, kept: "" }, who + ": no seed in force");
      // (the difference may not be the player's: kept, each with its reason)
      const keeps: [string, Partial<typeof typed>, RegExp][] = [
        ["no record (a seed from before this rule)", { seen: null }, /no record/],
        ["an unreadable record", { seen: readSeen("x") }, /no record/],
        ["the rows as the record has them (a difference already there at the last start)", { rows: typed.seen!.rows }, /as the last start left them/],
        ["the mod updated, the rows as recorded (it reads a row differently)", { mark: OTHER, rows: typed.seen!.rows }, /no row differs/],
        ["the mod updated, the changed row at its default now", { mark: OTHER, seen: { mark: MARK, rows: { ...D, sizes: true } }, rows: { ...D } }, /no row differs/],
        ["the mod updated, a row the record does not have at its default now", { mark: OTHER, seen: { mark: MARK, rows: { songs: true, door: 0 } }, rows: { ...D } }, /no row differs/],
        ["the mod updated, a row the record has renamed or removed", { mark: OTHER, seen: { mark: MARK, rows: { ...D, old: true } }, rows: { ...D } }, /no row differs/],
        ["the mod updated, a row new with it turned on, no record", { mark: OTHER, seen: null }, /no record/],
        ["a row the record does not have", { seen: { mark: MARK, rows: { songs: true, door: 0 } } }, /as the last start left them/],
        ["a preset filled in blind", { blindFill: true }, /filled a preset in/],
        ["refused settings", { settingsError: true, choice: null, stamp: "" }, /refuses/],
        ["a choice that cannot be had", { choice: null }, /refuses/],
      ];
      for (const [name, change, why] of keeps) {
        const got = atStart({ ...base, ...change });
        assert.equal(got.replace, null, `${who}: ${name}`);
        assert.ok(why.test(got.kept), `${who}: ${name}: ${got.kept}`);
        assert.equal(got.later, undefined, `${who}: ${name}`);
      }
      // (the entry started with a game in play: not now, at the next start of the game; and only what would be replaced)
      const later = atStart({ ...base, inPlay: true });
      assert.equal(later.replace, null, who);
      assert.equal(later.later, true, who);
      assert.ok(/already in play/.test(later.kept), later.kept);
      assert.equal(atStart({ ...base, inPlay: true, pasted: true }).later, true, who + ": a paste too");
      assert.equal(atStart({ ...base, inPlay: true, seen: null }).later, undefined, who + ": kept for its own reason");
      assert.deepEqual(atStart({ ...base, inPlay: true, choice: A, stamp: "s1" }), { replace: null, kept: "" }, who);
    }
    // (a plan that does not say its choice goes by its stamp, a picked number's as before, and a typed one's too: it is
    //  replaced when the player changed a row since the record, as KEPT tells the player, and for nothing else; a
    //  paste is no proof for it, its stamp differing after a mod update alone)
    for (const base of [picked, typed]) {
      const old = { ...base, madeChoice: undefined };
      assert.equal(atStart(old).replace, base.picked ? "picked" : "typed");
      assert.deepEqual(atStart({ ...old, stamp: "s1" }), { replace: null, kept: "" });
      assert.equal(atStart({ ...old, seen: null }).replace, null, "never without the record");
      assert.equal(atStart({ ...old, rows: typed.seen!.rows }).replace, null, "nor with the rows as recorded");
    }
    assert.equal(atStart({ ...typed, madeChoice: undefined, pasted: true, seen: null }).replace, null, "a paste alone does not replace it");
    assert.equal(atStart({ ...typed, madeChoice: undefined, pasted: true, rows: typed.seen!.rows }).replace, null);
    assert.equal(atStart({ ...typed, madeChoice: undefined, pasted: true }).replace, "typed", "its rows changed do");
  },

  // (owner 2026-12-24: "Yes, keep the seed". Which rows they are is held to the seed maker by tools/comfort_keeps_check.mjs)
  "Seed change: only settings that move no item changed: a picked number is made again, not drawn anew": async (_game, assert) => {
    const rows = { ...presetRows(2), noLogic: false } as Record<string, boolean | number>;
    const of = (change: Record<string, boolean | number>): string => {
      const now = { ...rows, ...change }, s = chosenSettings((id) => now[id], now.noLogic === true);
      return choiceOf(s.rando_no_logic === 1, seedOptions(s));
    };
    const start = (base: typeof typed, change: Record<string, boolean | number>, more: object = {}) =>
      atStart({ ...base, madeChoice: of({}), choice: of(change), seen: { mark: MARK, rows }, rows: { ...rows, ...change }, sameAgain: true, ...more });
    const on = (change: StartChoice, rows: Record<string, boolean | number>, more: object = {}): boolean =>
      playsOn({ change, seed: 900, madeChoice: of({}), choice: of(rows), sameAgain: true, pasted: false, ...more });
    const all = Object.fromEntries(Object.keys(KEEPS_SEED).map((id) => [id, !rows[id]]));
    for (const [id, v] of Object.entries(all)) {
      assert.equal(start(picked, { [id]: v }).replace, "again", id);
      assert.equal(start(typed, { [id]: v }).replace, "typed", `${id}: the player's own number, as before`);
      for (const base of [picked, typed]) assert.equal(on(start(base, { [id]: v }), { [id]: v }), true, `${id}: the seed in force is played on (bug 1282)`);
    }
    assert.deepEqual(start(picked, all).rows, Object.keys(rows).filter((id) => id in all), "all of them at once");
    // (one that moves items, alone or beside them: a new seed; so is one of a seed that this version does not make the same)
    const others: Record<string, boolean | number>[] = [{ shuffleBosses: !rows.shuffleBosses }, { gerudoGuards: true }, { freeScarecrow: !rows.freeScarecrow }, { noLogic: true }];
    for (const more of others) {
      assert.equal(start(picked, more).replace, "picked", JSON.stringify(more));
      assert.equal(start(picked, { ...all, ...more }).replace, "picked", JSON.stringify(more) + " beside them");
      for (const base of [picked, typed]) for (const rows of [more, { ...all, ...more }])
        assert.equal(on(start(base, rows), rows), false, JSON.stringify(rows) + ": another seed: never played on");
    }
    for (const more of [{ pasted: true }, { sameAgain: false }, { madeChoice: undefined }, { choice: null }]) assert.equal(on(start(typed, all), all, more), false, JSON.stringify(more));
    assert.equal(on(start(typed, {}), {}), false, "nothing changed: nothing to make");
    assert.equal(start(picked, all, { sameAgain: false }).replace, "picked");
    assert.equal(start(picked, all, { madeChoice: undefined }).replace, "picked", "a plan that does not say its settings");
    // (Starting age Random: the age is drawn from the settings too, so for some numbers a change turns it: not the same seed)
    const random = { startingAge: 2, openForest: true, doorOfTime: 1 }, sizes = { chestSizes: !rows.chestSizes };
    const ages = Array.from({ length: 40 }, (_, k) => {
      const n = 900 + k, s = (change: object) => chosenSettings((id) => ({ ...rows, ...random, ...change } as Record<string, unknown>)[id], false);
      const kept = onlyKeeps(n, of(random), of({ ...random, ...sizes }));
      assert.equal(kept, startsAdult(n, s({})) === startsAdult(n, s(sizes)), `${n}`);
      return kept;
    });
    assert.ok(ages.includes(true) && ages.includes(false), "both are met");
    // (what keeps a seed for other reasons keeps it here too)
    assert.equal(start(picked, all, { seen: null }).replace, null);
    assert.equal(start(picked, all, { inPlay: true }).later, true);
    assert.deepEqual(start(picked, {}), { replace: null, kept: "" });
    for (const [a, b] of [["", of({})], [of({}), "0"], ["x", "y"], [A, B]]) assert.equal(onlyKeeps(900, a!, b!), false, `${a} ${b}: not to be read, so not the same`);
  },

  "Seed change: which rows the player changed": async (_game, assert) => {
    const seen = { mark: MARK, rows: { sizes: false, songs: true, door: 0 } };
    assert.deepEqual(changedRows(seen, { sizes: false, songs: true, door: 0 }, MARK, D), []);
    assert.deepEqual(changedRows(seen, { sizes: true, songs: false, door: 2 }, MARK, D), ["sizes", "songs", "door"]);
    assert.deepEqual(changedRows(seen, { sizes: true, songs: true, door: 0, added: 5 }, MARK, D), ["sizes"], "the same mark: a row the record lacks cannot be compared");
    // (another mark: a row at its default now may be the update's doing)
    assert.deepEqual(changedRows({ mark: MARK, rows: { sizes: true, songs: false, door: 0 } }, { sizes: false, songs: true, door: 2 }, OTHER, D), ["door"]);
    assert.deepEqual(changedRows({ mark: MARK, rows: { sizes: true, songs: false, door: 0 } }, { sizes: false, songs: true, door: 2 }, MARK, D), ["sizes", "songs", "door"]);
    // (another mark, rows the record lacks: new with the update. Off its default the player moved it; at its default, not;
    //  a record's row the mod has no more is none of them)
    const old = { mark: MARK, rows: { songs: true, gone: true } };
    assert.deepEqual(changedRows(old, { sizes: false, songs: true, door: 0 }, OTHER, D), []);
    assert.deepEqual(changedRows(old, { sizes: true, songs: true, door: 2 }, OTHER, D), ["sizes", "door"]);
    assert.deepEqual(changedRows({ mark: MARK, rows: {} }, { sizes: false, songs: true, door: 1 }, OTHER, D), ["door"], "a very old record, with none of them");
    // (the rows read are the seed's: none of the ones that work during a game, nor the number, Preset or the paste)
    const ids = seedRowIds();
    for (const id of ["ammoPickups", "rupeeFill", "infiniteAmmo", "fastCrawl", "seed", "preset", "seedIdPaste", "seedIdBefore", "resetSeedOptions", "seedPicked"])
      assert.ok(!ids.includes(id), id);
    for (const id of ["noLogic", "chestSizes", "shuffleSongs", "doorOfTime", "scrubs"]) assert.ok(ids.includes(id), id);
    assert.deepEqual(Object.keys(seedRowsOf(() => 1)), ids);
  },

  "Seed change: the profile's record is read only in its own shape": async (_game, assert) => {
    assert.equal(SEEN_KEY, "choiceSeen");
    for (const bad of [null, undefined, 42, "x", [], {}, { mark: 1, rows: {} }, { mark: "a" }, { mark: "a", rows: [] }, { mark: "a", rows: "x" },
      { env: "4.3.0|aaaa0001", choice: "0R" }])   // (the last: the record of this branch's first shape)
      assert.equal(readSeen(bad), null, JSON.stringify(bad));
    assert.deepEqual(readSeen({ mark: "a", rows: { x: 1 } }), { mark: "a", rows: { x: 1 } });
  },

  "Seed change: the mark names this mod's settings, and nothing of Longshot": async (_game, assert) => {
    assert.ok(/^[0-9a-f]{8}$/.test(settingsMark()), settingsMark());
    assert.equal(settingsMark(), settingsMark());
  },

  // After an update of the mod, a row of the profile that is no value of its setting any more reads as the default
  // (Longshot's settings.get). Under the same mark that would look like the player's change and cost a running seed;
  // under another mark a row at its default is not counted. So whoever changes what a seed row can hold must change
  // the mark, and this test holds them to it: mod.toml's seed rows (type, options' names, range) are pinned as
  // ROWS_SHAPE, which is part of the mark. The names, not their number: the profile keeps a choice by its option's name
  // (lower case, a "-" for each run of other characters; by its number where one of the names is a number), so a renamed option is no value any more either.
  // WHEN THIS FAILS: a seed row was added, removed, or given other options or another range in mod.toml. Set
  // ROWS_SHAPE in src/seedchange.ts to the value the message names (and nothing else): the mark changes with it, so the
  // first start after the update takes no row the update put back to its default for the player's change.
  // THREE CHANGES NEED MORE, a rule of their own in changedRows, or that start replaces running seeds the player did not
  // touch: a row that moves from "during the game" (LIVE_ROWS) to the seed's settings, and a removed row brought back
  // (no record has either, and it may be off its default already); and an option put in before others (the choice kept by
  // name reads as another number than the record's).
  "Seed change: mod.toml's seed rows are as the mod's mark was made for": { fake: true, run: async (game, assert) => {
    type Row = { id: string; type: string; options?: string[]; min?: number; max?: number; step?: number };
    const all = (game.manifest as unknown as { settings: Row[] }).settings;
    const kept = (label: string): string => label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
    const shape = fnv1a(seedRowIds().map((id) => {
      const r = all.find((x) => x.id === id);
      if (!r) throw new Error("no row " + id + " in mod.toml");
      return [r.id, r.type, r.options?.map(kept).join(",") ?? "", r.min ?? "", r.max ?? "", r.step ?? ""].join(":");
    }).join("|"));
    assert.equal(ROWS_SHAPE, shape, `mod.toml's seed rows changed: set ROWS_SHAPE in src/seedchange.ts to "${shape}". ` +
      "First read the note above this test: a row that was live or removed before, and an option put in before others, need a rule of their own");
  } },

  // A row new with an update stands at mod.toml's default until the player moves it, whatever preset is chosen (Longshot
  // fills a preset in only when the player chooses one). changedRows asks Default's rows for that value, so the two must
  // be the same for every seed row, or an update alone would look like the player's change.
  "Seed change: Default's rows are mod.toml's defaults, row by row": { fake: true, run: async (game, assert) => {
    const all = (game.manifest as unknown as { settings: { id: string; default: unknown }[] }).settings, d = presetRows(4);
    for (const id of seedRowIds()) assert.equal(d[id], all.find((x) => x.id === id)!.default, id);
  } },

  "Seed change: a picked number whose seed was never replaced goes back into the row with its settings": async (_game, assert) => {
    const base = { marker: 900 as number | null, appliedSeed: 900 as number | null, wanted: 0, picked: 0, sameChoice: true };
    assert.equal(putBackPick(base), "restore", "the row at Random, the settings the seed's own again");
    assert.equal(putBackPick({ ...base, wanted: 77, picked: 77 }), "restore", "a number the mod picked for a make that failed");
    assert.equal(putBackPick({ ...base, sameChoice: false }), "wait", "the new seed is still to be made");
    assert.equal(putBackPick({ ...base, wanted: 77 }), "clear", "a number the player typed since");
    assert.equal(putBackPick({ ...base, appliedSeed: 901 }), "clear", "another seed is in force");
    assert.equal(putBackPick({ ...base, appliedSeed: null }), "clear");
    assert.equal(putBackPick({ ...base, wanted: 900, picked: 900 }), "clear", "already back");
    assert.equal(putBackPick({ ...base, marker: null }), "none");
  },

  // The compare is between the choice a seed was made with, read back from its plan (savedSettings of its options code),
  // and the choice the rows give now. If reading back and reading the rows ever disagreed for the same rows, every start
  // would look like a change. Held for each preset's rows, and for 3000 random menus the seed maker takes.
  "Seed change: the same rows give the same choice as the seed made from them says (presets and 3000 random menus)": async (_game, assert) => {
    const choiceOfRows = (rows: Readonly<Record<string, unknown>>): string => {
      const s = chosenSettings((id) => rows[id], rows.noLogic === true);
      return choiceOf(s.rando_no_logic === 1, seedOptions(s));
    };
    /** what a plan made from these rows stores (main.ts: pb.options, pb.nl), read back as a start reads it */
    const choiceOfPlan = (rows: Readonly<Record<string, unknown>>): string => {
      const s = chosenSettings((id) => rows[id], rows.noLogic === true);
      const nl = s.rando_no_logic === 1;
      return choiceOf(nl, seedOptions(savedSettings(NEW_PLACEMENT, nl, seedOptions(s))));
    };
    for (const p of [1, 2, 3, 4] as const) {
      const rows = presetRows(p);
      assert.equal(choiceOfPlan(rows), choiceOfRows(rows), "preset " + p);
      assert.ok(PRESET_CODES[p].length > 0 && DEFAULT_CODE.length > 0);
    }
    let x = 12345;
    const rnd = (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 2 ** 32) * n); };
    const base = presetRows(4), ids = Object.keys(base);
    let taken = 0;
    for (let k = 0; k < 3000; k++) {
      const rows: Record<string, unknown> = { ...presetRows(([1, 2, 3, 4] as const)[rnd(4)]) };
      for (let j = rnd(12); j > 0; j--) {
        const id = ids[rnd(ids.length)];
        rows[id] = typeof base[id] === "boolean" ? rnd(2) === 1 : rnd(5);
      }
      let now: string;
      try { now = choiceOfRows(rows); } catch { continue; }   // (a menu the seed maker refuses, or a value no row has)
      taken++;
      assert.equal(choiceOfPlan(rows), now, JSON.stringify(rows));
    }
    assert.ok(taken > 500, `only ${taken} menus taken`);
  },
} satisfies Tests;
