// The eleven Excluded checks switches (mod.toml, heading "Excluded checks"): their settings key (rando_exclude), Seed ID
// digits (ZD to ZN) and Seed tab line, and that a switch changed in the launcher makes a new seed. The seeds themselves:
// tools/exclude_rows_check.mjs and exclude_checks_check.mjs.
// The values under BEFORE and OLD_CODES were taken at d3d97ec, before fixed.ts knew any of these rows, on placement 81. The version
// and the number in the stamps and Seed IDs are today's; what follows it (the settings' digest, the code) is as it was taken.

import type { FakeGame, Tests } from "longshot/testing";
import { MAP_A, plan, setUp, texts } from "./main.test.ts";
import { EXCLUDE_ROWS, NEW_PLACEMENT, PASTE_NOTICES, chosenSettings, encodeOptions, excludeMask, excludeTakesPart, excludedCheckKeys, fnv1a, isLiveRow, normOptions,
  presetRowIds, presetRows, readPastedSeedId, rowsFromSettings, savedSettings, seedIdOf, seedSummary, settingsStamp, validOptions } from "../src/fixed.ts";
import { GIFT_BY_KEY } from "../src/gifts.ts";
type Value = boolean | number;
type Settings = Record<string, number | string>;
const B = [false, true] as const;
const sorted = (s: Record<string, unknown>) => Object.fromEntries(Object.keys(s).sort().map(k => [k, s[k]]));
const digest = (s: Settings) => fnv1a(JSON.stringify(sorted(s)));
const of = (rows: Readonly<Record<string, unknown>>, noLogic = false): Settings => chosenSettings(id => id === "noLogic" ? noLogic : rows[id], noLogic);
const EXCLUDE_IDS = EXCLUDE_ROWS.map(r => r.id);
/** the rows without the new ones: a menu of before */
function old(rows: Readonly<Record<string, Value>>): Record<string, Value> {
  const out = { ...rows };
  for (const id of EXCLUDE_IDS) delete out[id];
  return out;
}

/** [Seed ID's code, stamp, the settings' digest, the summary's digest] of each named preset's rows, No Logic off and on
 *  (the summary's: taken again on 2026-12-25 for the shorter names of its lines, bug 1033; with the old names put back they were the old ones) */
const BEFORE: Record<string, readonly [string, string, string, string]> = {
  "1 false": ["R2100000010211111111111311111111011121000","0.0.5-p88-266f4667","f25a0d95","50b47836"],
  "1 true": ["R2100000010211111111111311111111011121000","0.0.5-p88-c73eef38","b9148774","3353ae93"],
  "2 false": ["R1000000011211111111111311111111011121000","0.0.5-p88-68673324","47c99094","1d42def8"],
  "2 true": ["R1000000011211111111111311111111011121000","0.0.5-p88-2dd605bb","c61567a1","ddcb8b1d"],
  "3 false": ["R1001114111211111111111311111111011121000","0.0.5-p88-188175e2","5a1b84fe","27c50ad1"],
  "3 true": ["R1001114111211111111111311111111011121000","0.0.5-p88-3184c9a9","dd3b55ab","3e3a2558"],
  "4 false": ["R0000000000001101110000000001100301120000","0.0.5-p88-2d3eb1bd","4428a32f","77bf7ffa"],
  "4 true": ["R0000000000001101110000000001100301120000","0.0.5-p88-88059b9e","2bc201fa","ce286843"],
};
/** Codes of before: [code, No Logic, the settings' digest, the stamp, the code they print back as] */
const OLD_CODES: readonly (readonly [string, boolean, string, string, string])[] = [
  ["Y20011041112111110010013111110111111111001021501",false,"d1f110c4","0.0.5-p88-5db83544","Y20011041112111110010013111110111111111001021501"],
  ["Y20011041112111110010013111110111111111001021501",true,"f2c2056a","0.0.5-p88-7c044ba6","Y20011041112111110010013111110111111111001020501"],
  ["50000000000",false,"d9d5b1c8","0.0.5-p88-b8fa09cb","50000000000"],
  ["50000000000",true,"52056d55","0.0.5-p88-15a4650c","50000000000"],
  ["52100000010",false,"3d0852d8","0.0.5-p88-b2ce1404","52100000010"],
  ["61001114111",false,"61b0bf77","0.0.5-p88-205d9b2d","61001114111"],
  ["61001114111",true,"2f96fbea","0.0.5-p88-4c63c756","61001114111"],
  ["8200110411121111100100",false,"bc4f0ec1","0.0.5-p88-73272982","8200110411121111100100"],
  ["ZA1001114111211111111111311111111011121000001000002",false,"75bd096f","0.0.5-p88-bc79553a","ZA1001114111211111111111311111111011121000001000002"],
];
/** Seed IDs the update line prints (claude/update1-1222 at 88daf17): [No Logic, the switches' mask, its Seed ID of number
 *  777, its settings stamp]; the menu is Default's rows with Quest Rewards and the frogs' row on */
const UPDATE_LINE: readonly (readonly [boolean, number, string, string])[] = [
  [false,1,"WW88-777-0ZD0000000000001101110000000001100311120000101000000001","0.0.5-p88-2e90ce25"],
  [false,2,"WW88-777-0ZE00000000000011011100000000011003111200001010000000001","0.0.5-p88-d3ec17e0"],
  [false,4,"WW88-777-0ZF000000000000110111000000000110031112000010100000000001","0.0.5-p88-b091da36"],
  [false,1024,"WW88-777-0ZN00000000000011011100000000011003111200001010000000000000000001","0.0.5-p88-0be69ae1"],
  [false,2047,"WW88-777-0ZN00000000000011011100000000011003111200001010000000011111111111","0.0.5-p88-a6faace9"],
  [true,1365,"WW88-777-1ZN00000000000011011100000000011003111200001010000000010101010101","0.0.5-p88-d7b75798"],
  [true,2047,"WW88-777-1ZN00000000000011011100000000011003111200001010000000011111111111","0.0.5-p88-0d5f555a"],
];

export default {
  "Excluded checks pins: the default rows' and every preset's Seed ID, stamp, settings and summary are byte for byte what they were before": (_game, assert) => {
    for (const preset of [1, 2, 3, 4] as const) for (const noLogic of B) {
      const [code, stamp, settings, summary] = BEFORE[`${preset} ${noLogic}`], tag = `preset ${preset} No Logic ${noLogic}`;
      // (as the preset fills them in, the new rows among them; and as a menu of before had them, with no such row)
      for (const rows of [presetRows(preset), old(presetRows(preset))]) {
        const s = of(rows, noLogic);
        assert.equal(encodeOptions(s), code, tag + ": the Seed ID's code");
        assert.equal(settingsStamp(s), stamp, tag + ": the stamp");
        assert.equal(digest(s), settings, tag + ": the settings");
        assert.equal(fnv1a(seedSummary(7, "x", s, 81).join("\n")), summary, tag + ": the Seed tab's lines");
        assert.ok(!("rando_exclude" in s), tag + ": rando_exclude is in the settings");
      }
      for (const id of EXCLUDE_IDS) assert.equal(presetRows(preset)[id], false, `${tag}: ${id} filled in at its default`);
    }
    // each switch off, one by one, over a menu of before: the same settings
    const quests = { ...presetRows(4), shuffleQuests: true, frogChecks: true };
    for (const id of EXCLUDE_IDS) assert.deepEqual(of({ ...old(quests), [id]: false }), of(old(quests)), id);
  },

  "Excluded checks pins: a code made before the rows came reads to the same settings, stamp and code": (_game, assert) => {
    for (const [code, noLogic, settings, stamp, back] of OLD_CODES) {
      assert.ok(validOptions(code), code);
      const s = savedSettings(NEW_PLACEMENT, noLogic, code), tag = `${code} No Logic ${noLogic}`;
      assert.equal(digest(s), settings, tag + ": the settings");
      assert.equal(settingsStamp(s), stamp, tag + ": the stamp");
      assert.equal(encodeOptions(s), back, tag + ": printed back");
      const rows = rowsFromSettings(s);
      for (const id of EXCLUDE_IDS) assert.equal(rows[id], false, `${tag}: ${id}`);
    }
  },

  "Excluded checks Seed ID: the eleven Excluded checks switches are one key, rando_exclude, a bit each; ZD to ZN; each round-trips": (_game, assert) => {
    assert.equal(EXCLUDE_ROWS.length, 11);
    assert.equal(new Set(EXCLUDE_IDS).size, 11);
    // (Quest Rewards and the frogs' row on: only then do the rows' checks take part, and a switch counts)
    const rows = { ...presetRows(4), shuffleQuests: true, frogChecks: true };
    // (the code's digits before the switches', ZB and ZC always 0)
    const full = normOptions(encodeOptions(of({ ...rows, excludeDog: true }))).norm.slice(1, 52);
    assert.equal(full.length, 51);
    EXCLUDE_ROWS.forEach((row, i) => {
      for (const noLogic of B) {
        const s = of({ ...rows, [row.id]: true }, noLogic), tag = row.id + " No Logic " + noLogic;
        assert.equal(s.rando_exclude, 1 << i, tag + ": its bit alone");
        assert.equal(excludeMask(s), 1 << i);
        assert.deepEqual(excludedCheckKeys(s), [...row.gifts], tag + ": its gifts");
        const code = encodeOptions(s);
        assert.equal(code.slice(0, 2), "Z" + "DEFGHIJKLMN"[i], tag + ": its letter");
        assert.equal(normOptions(code).norm.slice(52), "0".repeat(i) + "1", tag + ": its digit");
        const back = savedSettings(NEW_PLACEMENT, noLogic, code);
        assert.deepEqual(sorted(back), sorted(s), tag + ": reads back");
        const read = rowsFromSettings(back);
        for (const other of EXCLUDE_IDS) assert.equal(read[other], other === row.id, `${tag}: the row ${other}`);
        assert.deepEqual(sorted(of(read, noLogic)), sorted(s), tag);
        assert.notEqual(settingsStamp(s), settingsStamp(of(rows, noLogic)), tag);
        assert.ok(seedSummary(1, "x", s).includes("Excluded checks — " + row.name), tag + ": the Seed tab's line");
        assert.ok(readPastedSeedId(seedIdOf(81, s)).ok, tag + ": pasted");
        assert.throws(() => of({ ...rows, [row.id]: 1 }), /Excluded checks/, tag + ": a toggle");
      }
      // its digit: 0 or 1 alone, and not 0 as the last
      const at = "Z" + "DEFGHIJKLMN"[i] + full + "0".repeat(i);
      assert.ok(validOptions(at + "1"), at + "1");
      for (const bad of ["2", "0", "A"]) assert.ok(!validOptions(at + bad), `${row.id}'s digit ${bad}`);
    });
    assert.ok(!validOptions("ZO" + full + "0".repeat(11) + "1"), "a row past ZN is not known");
    // every mask and its rows, both ways
    for (let mask = 0; mask < 1 << 11; mask++) {
      const menu: Record<string, Value> = { ...rows };
      EXCLUDE_IDS.forEach((id, i) => { menu[id] = !!(mask >> i & 1); });
      const s = of(menu);
      assert.equal(s.rando_exclude, mask || undefined, "mask " + mask);
      const back = savedSettings(NEW_PLACEMENT, false, encodeOptions(s));
      assert.equal(excludeMask(back), mask, "mask " + mask + " from its code");
      assert.deepEqual(EXCLUDE_IDS.map(id => rowsFromSettings(back)[id]), EXCLUDE_IDS.map(id => menu[id]), "mask " + mask + ": the rows");
      assert.deepEqual(excludedCheckKeys(s), EXCLUDE_ROWS.filter((_, i) => mask >> i & 1).flatMap(r => r.gifts), "mask " + mask + ": the gifts");
    }
    assert.ok(!seedSummary(1, "x", of(rows)).some(l => l.startsWith("Excluded checks")), "none: no line");
    for (const bad of [-1, 2048, 1.5, "3"]) assert.equal(excludeMask({ rando_exclude: bad }), 0, "a mask that is none: " + bad);
  },

  // (every gift of the eleven rows is a quest reward. With Quest Rewards off it keeps the
  //  game's own item and the seed maker leaves the id out (pipeline/src/exclude.ts), yet the Seed tab said "Excluded")
  "Excluded checks: a switch whose checks take no part (Quest Rewards off; the frogs without their row) is in no settings, Seed ID or Seed tab line": (_game, assert) => {
    const base = { ...presetRows(4), shuffleQuests: false, frogChecks: false };
    const plain = of(base);
    EXCLUDE_ROWS.forEach((row) => {
      const s = of({ ...base, [row.id]: true }), tag = row.id + " with Quest Rewards off";
      assert.equal(excludeMask(s), 0, tag + ": no bit");
      assert.deepEqual(excludedCheckKeys(s), [], tag + ": no check named to the seed maker");
      assert.ok(!seedSummary(1, "x", s).some(l => l.startsWith("Excluded checks")), tag + ": no line in the Seed tab");
      assert.equal(seedIdOf(81, s), seedIdOf(81, plain), tag + ": the same seed, the same Seed ID");
      assert.equal(settingsStamp(s), settingsStamp(plain), tag + ": the same Check words");
    });
    // the frogs' two checks take part only with their own row
    const quests = { ...base, shuffleQuests: true }, frogs = EXCLUDE_ROWS.findIndex(r => r.id === "excludeFrogs");
    assert.equal(excludeMask(of({ ...quests, excludeFrogs: true })), 0, "the frogs without their row");
    assert.equal(excludeMask(of({ ...quests, frogChecks: true, excludeFrogs: true })), 1 << frogs, "the frogs with their row");
    // every switch on: the Seed tab names exactly the rows that take effect
    const all = Object.fromEntries(EXCLUDE_IDS.map(id => [id, true]));
    const line = (rows: Record<string, unknown>) => seedSummary(1, "x", of(rows)).find(l => l.startsWith("Excluded checks"));
    assert.equal(line({ ...base, ...all }), undefined);
    assert.equal(line({ ...quests, ...all }), "Excluded checks \u2014 " + EXCLUDE_ROWS.filter(r => r.id !== "excludeFrogs").map(r => r.name).join(", "));
    assert.equal(line({ ...quests, frogChecks: true, ...all }), "Excluded checks \u2014 " + EXCLUDE_ROWS.map(r => r.name).join(", "));
  },

  "Excluded checks: every gift key of the exclude table is a real gift, named once": (_game, assert) => {
    const keys = EXCLUDE_ROWS.flatMap(r => r.gifts);
    assert.equal(keys.length, 19);
    assert.equal(new Set(keys).size, keys.length, "no gift twice");
    for (const key of keys) assert.ok(GIFT_BY_KEY.has(key), key + " is no gift of src/gifts.ts");
    assert.deepEqual(EXCLUDE_ROWS.map(r => r.gifts.length), [3, 2, 2, 2, 2, 2, 1, 2, 1, 1, 1]);
  },

  "Excluded checks Seed ID: the switches with other late rows round-trip through the code, the rows and a paste": (_game, assert) => {
    let x = 20261222 >>> 0, made = 0;
    const rnd = (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x >>> 8) % n; };
    for (let k = 0; k < 600; k++) {
      const menu: Record<string, Value> = { ...presetRows(([1, 2, 3, 4] as const)[rnd(4)]), seedHints: !!rnd(2),
        startingAge: rnd(3), potShuffle: rnd(2), frogChecks: !!rnd(2), adultDoors: !!rnd(2) };
      for (const id of EXCLUDE_IDS) menu[id] = !rnd(3);
      const noLogic = !rnd(4), s = of(menu, noLogic), code = encodeOptions(s);
      assert.ok(validOptions(code), code);
      const back = savedSettings(NEW_PLACEMENT, noLogic, code);
      assert.deepEqual(sorted(back), sorted(s), code);
      assert.equal(encodeOptions(back), code);
      assert.equal(settingsStamp(back), settingsStamp(s));
      const pasted = readPastedSeedId(seedIdOf(1 + k, s));
      assert.ok(pasted.ok, code + " pasted");
      if (pasted.ok) { assert.equal(settingsStamp(pasted.settings), settingsStamp(s)); for (const id of EXCLUDE_IDS) assert.equal(pasted.rows[id], menu[id] && excludeTakesPart(id, s), id); }
      made++;
    }
    assert.equal(made, 600);
  },

  "Excluded checks Seed ID: the update line's Seed IDs with switches on read here as the same settings, and this line prints the same": (_game, assert) => {
    for (const [noLogic, mask, id, stamp] of UPDATE_LINE) {
      const menu: Record<string, Value> = { ...presetRows(4), shuffleQuests: true, frogChecks: true };
      EXCLUDE_IDS.forEach((row, i) => { menu[row] = !!(mask >> i & 1); });
      const s = of(menu, noLogic), got = readPastedSeedId(id);
      assert.equal(seedIdOf(777, s), id, "printed here");
      assert.equal(settingsStamp(s), stamp, id + ": the Check words' settings");
      assert.ok(got.ok, id + " is read");
      if (got.ok) { assert.equal(settingsStamp(got.settings), stamp, id); assert.equal(excludeMask(got.settings), mask, id); }
    }
  },

  // (ZB and ZC are the update line's Hint strength and Item pool. This version has neither row: when it gets them, this
  //  test goes and theirs come)
  "Excluded checks Seed ID: ZB and ZC are kept for the two rows this version does not have: a code with either is refused, never read as another": (_game, assert) => {
    const rows = { ...presetRows(4), shuffleQuests: true, seedHints: true, excludeDog: true };
    const code = encodeOptions(of(rows)), at = (n: number, digit: string) => code.slice(0, n + 1) + digit + code.slice(n + 2);   // (a two-letter code: normOptions' place + 1)
    assert.equal(normOptions(code).norm.slice(50, 52), "00");
    assert.ok(validOptions(code), code);
    for (const place of [50, 51]) for (const digit of ["1", "2"]) {
      const other = at(place, digit);
      assert.equal(normOptions(other).norm[place], digit);
      assert.ok(!validOptions(other), other);
      const got = readPastedSeedId(`WW${NEW_PLACEMENT}-81-0${other}`);
      assert.ok(!got.ok && got.why === "unknown" && got.notice === PASTE_NOTICES.unknown, other + " is said to be of a version this one does not know");
    }
    // (their own codes too: ZB and ZC as the last digit)
    const full = normOptions(code).norm.slice(1, 50);
    for (const digit of ["0", "1", "2"]) assert.ok(!validOptions("ZB" + full + digit) && !validOptions("ZC" + full + "0" + digit), "ZB and ZC ending in " + digit);
  },

  "Excluded checks: a switch turned on in the launcher makes the number's seed again with it, its Seed ID and Seed tab line saying so; off again, the first seed": {
    fake: true, run: async (game: FakeGame, assert) => {
      let lines: string[] = [];
      const made = () => [...lines, ...game.logs.map((l) => l.text)].filter((t) => t.startsWith("new seed:")).length;
      const tail = () => game.logs.map((l) => l.text.slice(0, 160)).slice(-25).join("\n");
      const start = async (rows: Record<string, boolean>, wanted: number) => {
        lines = [...lines, ...game.logs.map((l) => l.text)];
        game.fresh();
        setUp(game, 777);
        for (const [id, v] of Object.entries(rows)) game.setSetting(id, v);
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.waitFor(() => made() >= wanted || texts(game, "no seed:").length > 0, 600).catch(() => undefined);
        await game.frames(40);
        assert.equal(made(), wanted, tail());
      };
      setUp(game, 777);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => made() >= 1, 3000);
      const first = plan(game)!;
      assert.equal(first.options, encodeOptions(of(Object.fromEntries(presetRowIds().map((id) => [id, game.setting(id)])))));
      await start({}, 1);   // (nothing changed: none made)
      await start({ excludeFishing: true, excludeDog: true }, 2);
      const second = plan(game)!, s = savedSettings(NEW_PLACEMENT, false, second.options);
      assert.equal(second.seed, 777, "the player's number");
      assert.notEqual(second.st, first.st);
      assert.deepEqual(excludedCheckKeys(s), ["fishing_child", "fishing_adult", "dog_lady"], "the stored seed's own settings");
      assert.ok(seedSummary(777, second.st, s).includes("Excluded checks \u2014 Fishing, Dog lady"));
      await start({}, 2);
      await start({ excludeFishing: false, excludeDog: false }, 3);
      assert.equal(plan(game)!.st, first.st, "off again: the first seed's settings");
      assert.deepEqual(plan(game)!.c, first.c);
    },
  },

  "Excluded checks: the eleven rows are seed rows as any other, none of them live": (_game, assert) => {
    for (const id of EXCLUDE_IDS) assert.ok(presetRowIds().includes(id) && !isLiveRow(id), id);
  },
} satisfies Tests;
