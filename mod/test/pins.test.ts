// The first version's settings (prep plan step 1b, owner 2026-12-19): the fixed keys are the same for every choice, and
// every value a player can choose from the menu, every preset and every older Seed ID is served by the one shipped set
// of prepared files (data/fixes.json and data/fixes_typed.json, made with fixed.ts's PINNED and BUILT). No game needed;
// the prepared files are this PC's own. tools/test_settings_pins.py checks CHOICES and DEFAULTS against mod.toml.

import { patrolPatches } from "../src/patrols.ts";
import type { Tests } from "longshot/testing";
import { BRIDGE_CHOICES, BUILT, FAIRY_PRICE_CHOICES, NEED_CHOICES, NEW_PLACEMENT, PINNED, TRIFORCE_CHOICES, bridgeChoice, chosenSettings, cutSettings, encodeOptions, excludedGifts, fairyPriceChoice, presetRows, savedSettings, seedSummary, settingsStamp, validOptions } from "../src/fixed.ts";
import { COUNTS, NEED_STEP } from "../src/triforce.ts";
import { doorMaps, fixesMadeFor, flowDefaults, nightFiles } from "../src/fixcheck.ts";
import { startBools } from "../src/flags.ts";
import MADE from "../data/fixes.json" with { type: "json" };
import TYPED from "../data/fixes_typed.json" with { type: "json" };

type Value = boolean | number;
const B = [false, true] as const;
/** Every seed row of mod.toml a player can change, with every value it offers (the menu, as main.ts nextSettings reads it). */
const CHOICES: Record<string, readonly Value[]> = {
  preset: [0, 1, 2, 3, 4], noLogic: B, resetSeedOptions: B,
  excludeSkulltulaHouse: B, excludeFrogs: B, excludeFishing: B, excludeBowling: B, excludeArchery: B, excludeGalleries: B, excludeSkullKid: B,
  excludeForestStage: B, excludeDiving: B, excludeCuccos: B, excludeDog: B,
  ammoPickups: [0, 1, 2], rupeeFill: B, infiniteAmmo: B, seedHints: B, chestSizes: B,
  dungeonKeys: [0, 1, 2], bossKeys: [0, 1], mapsCompasses: [0, 1, 2], dungeonEntrances: [0, 1, 2, 3, 4], shuffleBosses: B,
  shopPrices: [0, 1, 2, 3], everyShelf: B, eitherAgeSwords: B, shuffleQuests: B, shuffleLightArrows: B, frogChecks: B, shuffleRewards: B, adultDoors: B,
  requireLetter: B, castleGuards: B, gerudoGuards: B, openDeku: B, shuffleSwordShield: B, soilWithoutBugs: B, skulltulasByDay: B,
  goldSkulltulas: [0, 1, 2, 3], shuffleHearts: B, shuffleSongs: B, shuffleMagic: B, shuffleOcarinas: B, shuffleMasterSword: B,
  doorOfTime: [0, 1, 2], openForest: B, fastCrawl: B, houseHints: B, startRupees: B, freeScarecrow: B, scrubs: [0, 1, 2],
  fairyPrices: [0, 1, 2],
  ganonBridge: [0, 1, 2, 3, 4, 5, 6, 7],
  startingAge: [0, 1, 2],
  potShuffle: [0, 1],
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
  shopPrices: 3, everyShelf: false, eitherAgeSwords: true, shuffleQuests: false, shuffleLightArrows: false, frogChecks: false, shuffleRewards: false, adultDoors: false,
  requireLetter: true, castleGuards: true, gerudoGuards: false, openDeku: false, shuffleSwordShield: false, soilWithoutBugs: false, skulltulasByDay: false,
  goldSkulltulas: 0, shuffleHearts: false, shuffleSongs: false, shuffleMagic: false, shuffleOcarinas: false, shuffleMasterSword: false,
  doorOfTime: 0, openForest: false, fastCrawl: false, houseHints: false, startRupees: false, freeScarecrow: false, scrubs: 0,
  fairyPrices: 0,
  ganonBridge: 0,
  startingAge: 0,
  potShuffle: 0,
  triforceHunt: 0, triforceNeed: 0,
  skipOpening: true, fastPush: true, fastSkullKid: true, anyFish: true, archeryWins: true,
};
/** The comfort rows that start On, in Custom and every preset, with the setting each moves and its event flag (flowDefaults;
 *  none for fast pushing, which is the typed push curves). */
const ON_ROWS: Record<string, readonly [string, string | null]> = {
  skipOpening: ["rando_skip_intro", "SkipOpening"], fastPush: ["rando_fast_push", null],
  fastSkullKid: ["rando_skull_kid_fast", "FastSkullKid"], anyFish: ["rando_any_fish", "AnyFish"], archeryWins: ["rando_archery_wins", "ArcheryWins"],
};
/** The one refusal a menu choice may give: a pair the seed maker cannot make (not a files problem). */
const INVALID = /^Choose Closed or Open for the Door of Time when songs are not shuffled\.$/;

/** The settings main.ts makes from the menu's stored values (its nextSettings, after the start's fills): Restore defaults
 *  fills in Default's rows; the Preset row itself changes no setting (owner 2026-12-20: a preset fills in its rows when
 *  chosen, fill below, and the seed is the rows'). */
function settingsOf(menu: Readonly<Record<string, unknown>>) {
  const m: Readonly<Record<string, unknown>> = menu.resetSeedOptions === true ? { ...menu, ...presetRows(4), preset: 4 } : menu;
  return chosenSettings(id => m[id], m.noLogic === true);
}
/** A menu with a preset chosen: its rows filled in over the menu's (Custom, 0: the menu as it is). */
function fill(menu: Readonly<Record<string, Value>>, preset: number): Record<string, Value> {
  return preset === 1 || preset === 2 || preset === 3 || preset === 4 ? { ...menu, ...presetRows(preset), preset } : { ...menu, preset };
}

/** A menu's settings, checked: the pinned values, the Seed ID read back to the same settings, and the shipped files
 *  serving both. Returns false for a pair the seed maker refuses (INVALID), and a reason for anything else. */
function check(menu: Readonly<Record<string, unknown>>): string | false | null {
  let s: Record<string, number | string>;
  try { s = settingsOf(menu); }
  catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return INVALID.test(message) ? false : "refused: " + message;
  }
  for (const [k, v] of Object.entries(PINNED)) if (s[k] !== v) return `${k} is ${s[k]}, pinned ${v}`;
  const code = encodeOptions(s);
  const back = savedSettings(NEW_PLACEMENT, s.rando_no_logic === 1, code);
  if (JSON.stringify(sorted(back)) !== JSON.stringify(sorted(s))) return "Seed ID " + code + " reads back otherwise";
  const why = fixesMadeFor(MADE, TYPED, s) ?? fixesMadeFor(MADE, TYPED, back);
  if (why) return why;
  doorMaps(MADE, TYPED, s);   // (throws on a shape it cannot serve)
  return null;
}
const sorted = (s: Record<string, unknown>) => Object.fromEntries(Object.keys(s).sort().map(k => [k, s[k]]));
const named = (menu: Record<string, unknown>) => Object.entries(menu).filter(([k, v]) => DEFAULTS[k] !== v).map(([k, v]) => k + "=" + v).join(" ") || "defaults";

/** A small fixed random source (the same mixes each run). */
function lcg(seed: number) {
  let x = seed >>> 0;
  return (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; };
}

export default {
  "Stage D Great Fairy prices: the game's own changes nothing; presets never move it; each choice reads back from its Seed ID": (_game, assert) => {
    const plain = { ...DEFAULTS };
    delete (plain as Record<string, Value>).fairyPrices;
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) {
      const off = settingsOf({ ...fill(plain, preset), noLogic });
      assert.deepEqual(settingsOf({ ...fill(plain, preset), noLogic, fairyPrices: 0 }), off, "row at 0, preset " + preset);
      assert.equal(off.rando_fairy_prices, 1, "the game's own, as today");
      // (a preset fills in the game's own; the row stays changeable under it, owner 2026-12-20)
      if (preset) assert.equal(presetRows(preset as 1).fairyPrices, 0, `preset ${preset} fills in the game's own`);
      if (preset) for (const f of [1, 2]) assert.equal(fairyPriceChoice(settingsOf({ ...fill(plain, preset), noLogic, fairyPrices: f })), f, `preset ${preset}, changed`);
    }
    const off = settingsOf(plain), offCode = encodeOptions(off);
    assert.equal(offCode[0], "R", "the menu's defaults end on R's digit (Gerudo guards off), as today");
    assert.equal(off.rando_fairy_prices, cutSettings().rando_fairy_prices);
    assert.ok(!seedSummary(1, "x", off).some(l => l.startsWith("Great Fairy")), "no summary line for the game's own");
    for (let choice = 1; choice < FAIRY_PRICE_CHOICES.length; choice++) {
      const s = settingsOf({ ...plain, fairyPrices: choice });
      assert.equal(s.rando_fairy_prices, choice + 1, "setting " + choice);
      assert.equal(fairyPriceChoice(s), choice);
      const code = encodeOptions(s);
      assert.equal(code[0], "U"); assert.equal(code.length, 44);
      assert.equal(code, "U" + offCode.slice(1) + "00" + (choice + 1), "the code as today's with S and T at 0 and U's digit");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, false, code)), sorted(s), "reads back " + choice);
      assert.notEqual(settingsStamp(s), settingsStamp(off));
      assert.ok(seedSummary(1, "x", s).includes("Great Fairy prices — " + FAIRY_PRICE_CHOICES[choice]));
      assert.ok(!validOptions(code.slice(0, 43) + "1"), "a U code ending in the default is refused");
      assert.ok(!validOptions(code.slice(0, 43) + "0"), "As the shops is not offered");
      assert.ok(!validOptions(code.slice(0, 43) + "4"), "no fourth choice");
      assert.equal(validOptions(code.slice(0, 41) + "1" + code.slice(42)), code[33] === "1", "S's digit is the frogs' row (needs Quest Rewards)");
      assert.ok(validOptions(code.slice(0, 42) + "7" + code.slice(43)) && !validOptions(code.slice(0, 42) + "8" + code.slice(43)), "T's digit is the bridge's row (0-7)");
    }
    assert.ok(!validOptions("S" + offCode.slice(1) + "0"), "an S code ending in the default is refused");
    assert.ok(!validOptions("T" + offCode.slice(1) + "00"), "a T code ending in the default is refused");
    assert.throws(() => settingsOf({ ...plain, fairyPrices: 3 }));
    assert.throws(() => settingsOf({ ...plain, fairyPrices: true }));
    },
  "Stage D frogs: off adds no key and no Seed ID digit; on needs Quest Rewards and reads back": (_game, assert) => {
    for (const preset of [1, 2, 3, 4]) {
      assert.equal(settingsOf(fill(DEFAULTS, preset)).rando_frog_checks, undefined, "preset " + preset);
      assert.equal(presetRows(preset as 1).frogChecks, false, "preset " + preset + " fills it in off");
    }
    const off = settingsOf({ ...DEFAULTS, shuffleQuests: true });
    assert.ok(!("rando_frog_checks" in off));
    assert.deepEqual(settingsOf({ ...DEFAULTS, shuffleQuests: true, frogChecks: false }), off);
    assert.ok(!("rando_frog_checks" in settingsOf({ ...DEFAULTS, shuffleQuests: false, frogChecks: true })), "needs Quest Rewards");
    const on = settingsOf({ ...DEFAULTS, shuffleQuests: true, frogChecks: true });
    assert.equal(on.rando_frog_checks, 1);
    const code = encodeOptions(on);
    assert.equal(code, "S" + encodeOptions(off).slice(1) + "1");
    assert.equal(savedSettings(NEW_PLACEMENT, false, code).rando_frog_checks, 1);
    assert.ok(excludedGifts(on).every(k => k !== "frogs" && k !== "frogs_game"));
    assert.ok(excludedGifts(off).includes("frogs") && excludedGifts(off).includes("frogs_game"));
    assert.ok(!validOptions(code.slice(0, 33) + "0" + code.slice(34)), "an S code without Quest Rewards is refused");
    },
  "Stage D bridge: the game's own changes nothing; presets never move it; each choice reads back from its Seed ID": (_game, assert) => {
    const plain = { ...DEFAULTS };
    delete (plain as Record<string, Value>).ganonBridge;
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) {
      const off = settingsOf({ ...fill(plain, preset), noLogic });
      assert.deepEqual(settingsOf({ ...fill(plain, preset), noLogic, ganonBridge: 0 }), off, "row at 0, preset " + preset);
      assert.equal(off.rando_ganon_bridge, 0); assert.equal(off.rando_bridge_medallions, 0);
      if (preset) assert.equal(presetRows(preset as 1).ganonBridge, 0, `preset ${preset} fills in 0`);
      if (preset) for (const b of [1, 7]) assert.equal(bridgeChoice(settingsOf({ ...fill(plain, preset), noLogic, ganonBridge: b })), b, `preset ${preset}, changed`);
    }
    const off = settingsOf(plain), offCode = encodeOptions(off);
    assert.equal(offCode[0], "R", "the menu's defaults end on R's digit (Gerudo guards off)");
    assert.equal(off.rando_ganon_bridge, cutSettings().rando_ganon_bridge, "the OWNER value, as today");
    assert.ok(!seedSummary(1, "x", off).some(l => l.startsWith("Castle bridge")), "no summary line when as the game has it");
    for (let choice = 1; choice < BRIDGE_CHOICES.length; choice++) {
      const s = settingsOf({ ...plain, ganonBridge: choice });
      assert.equal(s.rando_ganon_bridge, choice === 1 ? 1 : 2, "mode " + choice);
      assert.equal(s.rando_bridge_medallions, choice === 1 ? 0 : 7 - choice, "count " + choice);
      assert.equal(bridgeChoice(s), choice);
      const code = encodeOptions(s);
      assert.equal(code[0], "T"); assert.equal(code.length, 43); assert.equal(code[42], String(choice));
      assert.equal(code, "T" + offCode.slice(1) + "0" + choice, "the code as today's with S at 0 and T's digit (release line: the bridge is T)");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, false, code)), sorted(s), "reads back " + choice);
      assert.notEqual(settingsStamp(s), settingsStamp(off));
      assert.ok(seedSummary(1, "x", s).includes("Castle bridge — " + BRIDGE_CHOICES[choice]));
      assert.ok(!validOptions(code.slice(0, 42) + "0"), "a T code ending in the default is refused");
      assert.ok(!validOptions(code.slice(0, 42) + "8"), "no ninth choice");
    }
    assert.throws(() => settingsOf({ ...plain, ganonBridge: 8 }));
    assert.throws(() => settingsOf({ ...plain, ganonBridge: true }));
    },
  "Stage D rewards: off changes nothing; presets never turn it on; on reads back from a V code": (_game, assert) => {
    const plain = { ...DEFAULTS };
    delete (plain as Record<string, Value>).shuffleRewards;
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) for (const quests of B) {
      const off = settingsOf({ ...fill(plain, preset), noLogic, shuffleQuests: quests });
      assert.deepEqual(settingsOf({ ...fill(plain, preset), noLogic, shuffleQuests: quests, shuffleRewards: false }), off, "row off, preset " + preset);
      assert.equal(off.rando_dungeon_rewards, 0);
      if (preset) assert.equal(presetRows(preset as 1).shuffleRewards, false, `preset ${preset} fills it in off`);
      if (preset) assert.equal(settingsOf({ ...fill(plain, preset), noLogic, shuffleQuests: quests, shuffleRewards: true }).rando_dungeon_rewards, Number(!noLogic), `preset ${preset}, changed`);
    }
    const off = settingsOf(plain), offCode = encodeOptions(off);
    assert.equal(offCode[0], "R", "the menu's defaults end on R's digit (Gerudo guards off)");
    assert.equal(off.rando_dungeon_rewards, cutSettings().rando_dungeon_rewards, "the cut's value, as today");
    assert.ok(!seedSummary(1, "x", off).some(l => l.startsWith("Dungeon rewards")), "no summary line when off");
    for (const quests of B) assert.deepEqual(settingsOf({ ...plain, noLogic: true, shuffleQuests: quests, shuffleRewards: true }),
      settingsOf({ ...plain, noLogic: true, shuffleQuests: quests }), "No Logic keeps it off");
    for (const quests of B) for (const noLogic of [false]) {
      const base = settingsOf({ ...plain, noLogic, shuffleQuests: quests });
      const s = settingsOf({ ...plain, noLogic, shuffleQuests: quests, shuffleRewards: true });
      assert.equal(s.rando_dungeon_rewards, 1, "independent of Quest Rewards");
      assert.deepEqual(sorted({ ...s, rando_dungeon_rewards: 0 }), sorted(base), "only the one key moves");
      const code = encodeOptions(s);
      assert.equal(code[0], "V"); assert.equal(code.length, 45);
      assert.equal(encodeOptions(base)[0], "R");
      assert.equal(code, "V" + encodeOptions(base).slice(1) + "001" + "1", "the code as today's R code, then S, T and U at their defaults, then V's 1");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, noLogic, code)), sorted(s), "reads back");
      assert.equal(savedSettings(NEW_PLACEMENT, true, code).rando_dungeon_rewards, 0, "a V code read with No Logic: off");
      assert.notEqual(settingsStamp(s), settingsStamp(base));
      assert.ok(seedSummary(1, "x", s).includes("Dungeon rewards — Shuffled"));
      assert.ok(!validOptions(code.slice(0, 44) + "0"), "a V code ending in the default is refused");
      // S, T and U are the frogs', the bridge's and the Great Fairies' rows beside V (release line)
      assert.equal(validOptions(code.slice(0, 41) + "1" + code.slice(42)), quests, "S (frogs) needs Quest Rewards");
      assert.ok(validOptions(code.slice(0, 42) + "4" + code.slice(43)), "T (bridge) 4 medallions");
      assert.ok(validOptions(code.slice(0, 43) + "3" + code.slice(44)) && !validOptions(code.slice(0, 43) + "0" + code.slice(44)), "U (fairy) 1-3 only");
      for (const n of [42, 43, 44]) assert.ok(!validOptions("STU"[n - 42] + code.slice(1, n)), "an S, T or U code ending in its default is refused");
    }
    assert.throws(() => settingsOf({ ...plain, shuffleRewards: 1 }));
  },
  "Adult doors: off changes nothing; presets never turn it on; on reads back from a Z code; On needs the open doors' fixes": (_game, assert) => {
    const plain = { ...DEFAULTS };
    delete (plain as Record<string, Value>).adultDoors;
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) {
      const off = settingsOf({ ...fill(plain, preset), noLogic });
      assert.deepEqual(settingsOf({ ...fill(plain, preset), noLogic, adultDoors: false }), off, "row off, preset " + preset);
      assert.equal(off.rando_adult_doors, 0, "both doors shut in the logic, as every older seed");
      if (preset) assert.equal(presetRows(preset as 1).adultDoors, false, `preset ${preset} fills it in off`);
      if (preset) assert.deepEqual(settingsOf({ ...fill(plain, preset), noLogic, adultDoors: true }), { ...off, rando_adult_doors: 3 }, `preset ${preset}, changed`);
    }
    const off = settingsOf(plain), offCode = encodeOptions(off);
    assert.equal(offCode[0], "R", "the menu's defaults end on R's digit, as today");
    assert.equal(off.rando_adult_doors, cutSettings().rando_adult_doors);
    assert.ok(!seedSummary(1, "x", off).some(l => l.startsWith("Adult Deku")), "no summary line when off");
    for (const noLogic of B) {
      const base = settingsOf({ ...plain, noLogic });
      const s = settingsOf({ ...plain, noLogic, adultDoors: true });
      assert.equal(s.rando_adult_doors, 3, "On is the seed maker's 3, both doors open");
      assert.deepEqual(sorted({ ...s, rando_adult_doors: 0 }), sorted(base), "only the one key moves");
      const code = encodeOptions(s);
      assert.equal(code[0], "Z"); assert.equal(code.length, 49);
      assert.equal(code, "Z" + encodeOptions(base).slice(1) + "0010" + "000" + "1",
        "today's R code, then S, T, U and V at their defaults, W, X and Y (the hunt, its need, the pots) at theirs, then Z's 1");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, noLogic, code)), sorted(s), "reads back");
      assert.notEqual(settingsStamp(s), settingsStamp(base));
      assert.ok(seedSummary(1, "x", s).includes("Adult Deku and Well — On"));
      assert.ok(!validOptions(code.slice(0, 48) + "0"), "a Z code ending in the default is refused");
      assert.ok(!validOptions(code.slice(0, 48) + "2"), "no third choice");
      // W, X and Y: the hunt, its need (only with a hunt) and the pots, beside Z and by themselves
      for (const [letter, n] of [["W", 46], ["X", 47], ["Y", 48]] as const) {
        assert.equal(validOptions(code.slice(0, n - 1) + "1" + code.slice(n)), letter !== "X", letter + "'s digit in a Z code");
        assert.equal(validOptions(letter + code.slice(1, n - 1) + "1"), letter !== "X", letter + "'s own code");
      }
      assert.ok(!validOptions("V" + code.slice(1, 45)), "a V code ending in its default is refused");
      assert.throws(() => encodeOptions({ ...s, rando_adult_doors: 1 }), undefined, "one door alone is not offered");
      assert.equal(fixesMadeFor(MADE, TYPED, s), null, "the shipped set opens both doors");
      const made = MADE as Record<string, unknown> & { fixes: string[] };
      for (const gone of ["deku_mouth", "well_door"]) {
        const older = { ...made, fixes: made.fixes.filter(f => f !== gone) };
        assert.match(fixesMadeFor(older, TYPED, s) ?? "", /Deku Tree and Well doors are shut/, "On refused without " + gone);
        assert.equal(fixesMadeFor(older, TYPED, base), null, "Off needs neither");
      }
    }
    assert.throws(() => settingsOf({ ...plain, adultDoors: 1 }));
  },
  "Triforce Hunt: Off changes nothing; presets fill in Off; each choice reads back from its Seed ID (W, X)": (_game, assert) => {
    assert.equal(TRIFORCE_CHOICES.length, COUNTS.length); assert.equal(NEED_CHOICES.length, 10);
    const plain: Record<string, unknown> = { ...DEFAULTS };
    delete plain.triforceHunt; delete plain.triforceNeed;
    for (const preset of [0, 1, 2, 3, 4]) for (const noLogic of B) {
      const off = settingsOf({ ...fill(plain as Record<string, Value>, preset), noLogic });
      assert.deepEqual(settingsOf({ ...fill(plain as Record<string, Value>, preset), noLogic, triforceHunt: 0, triforceNeed: 0 }), off, "rows at 0, preset " + preset);
      assert.deepEqual(settingsOf({ ...fill(plain as Record<string, Value>, preset), noLogic, triforceHunt: 0, triforceNeed: 4 }), off, "a need without the hunt, preset " + preset);
      assert.equal(off.rando_triforce_hunt, 0); assert.equal(off.rando_triforce_need, 0);
      if (preset) { assert.equal(presetRows(preset as 1).triforceHunt, 0); assert.equal(presetRows(preset as 1).triforceNeed, 0); }
      if (preset) for (const h of [2, 5]) assert.deepEqual(settingsOf({ ...fill(plain as Record<string, Value>, preset), noLogic, triforceHunt: h, triforceNeed: 1 }),
        { ...off, rando_triforce_hunt: h, rando_triforce_need: 1 }, `preset ${preset}, changed`);
    }
    const off = settingsOf(plain), offCode = encodeOptions(off);
    assert.equal(offCode[0], "R", "the menu's defaults end on R's digit, as today");
    assert.ok(!seedSummary(1, "x", off).some(l => l.startsWith("Triforce")), "no summary line when off");
    let codes = 0;
    for (let hunt = 1; hunt < COUNTS.length; hunt++) for (let need = 0; need < NEED_CHOICES.length; need++) {
      const s = settingsOf({ ...plain, triforceHunt: hunt, triforceNeed: need });
      const all = need === 0 || need * NEED_STEP >= COUNTS[hunt];
      assert.equal(s.rando_triforce_hunt, hunt);
      assert.equal(s.rando_triforce_need, all ? 0 : need, `${hunt}/${need}: one meaning, one code`);
      const code = encodeOptions(s);
      assert.equal(code[0], all ? "W" : "X");
      assert.equal(code, (all ? "W" : "X") + offCode.slice(1) + "0010" + hunt + (all ? "" : need), "today's code with the hunt's digits after S-V's defaults");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, false, code)), sorted(s), "reads back " + code);
      assert.notEqual(settingsStamp(s), settingsStamp(off));
      const req = all ? COUNTS[hunt] : need * NEED_STEP;
      assert.ok(seedSummary(1, "x", s).includes(`Triforce Hunt — ${req} of ${COUNTS[hunt]} pieces`));
      codes++;
    }
    assert.equal(codes, 50);
    const w = encodeOptions(settingsOf({ ...plain, triforceHunt: 2 }));
    assert.ok(validOptions(w));
    assert.ok(!validOptions(w.slice(0, 45) + "0"), "W's digit 0 is the default: refused");
    assert.ok(!validOptions(w.slice(0, 45) + "6"), "no sixth count");
    assert.ok(!validOptions("X" + w.slice(1) + "0"), "X's digit 0 is the default: refused");
    assert.ok(!validOptions("X" + w.slice(1) + "4"), "20 required of 20 is saved as all (W)");
    assert.ok(validOptions("X" + w.slice(1, 41) + "0731" + "2" + "3"), "beside the bridge's, the fairies' and the rewards' choices");
    assert.ok(!validOptions("X" + w.slice(1, 41) + "0831" + "2" + "3"), "but not beside one that is no choice");
    assert.throws(() => settingsOf({ ...plain, triforceHunt: 6 }));
    assert.throws(() => settingsOf({ ...plain, triforceNeed: 10 }));
    assert.throws(() => settingsOf({ ...plain, triforceHunt: true }));
  },
  "Patrols follow each saved guard choice independently": (_game, assert) => {
    for (const castle of [false, true]) for (const gerudo of [false, true]) {
      const seed = settingsOf({ ...DEFAULTS, preset: 0, castleGuards: castle, gerudoGuards: gerudo });
      const saved = savedSettings(NEW_PLACEMENT, false, encodeOptions(seed));
      assert.equal(saved.rando_castle_guards, Number(castle));
      assert.equal(saved.rando_gerudo_guards, Number(gerudo));
      const patches = patrolPatches(saved);
      assert.equal(patches.length, (castle ? 5 : 0) + (gerudo ? 14 : 0));
      assert.equal(new Set(patches.map(p => p.target)).size, patches.length);
      for (const {target, ops} of patches) {
        assert.ok(castle && target.includes("Npc_Hylia_Soldier_") || gerudo && target.includes("Npc_Gerudo_"));
        for (const op of ops) {
          if (target.startsWith("Component/")) {
            assert.equal(op.path, "IsEnabledByDefault");
            assert.equal(op.value, false);
          } else {
            assert.ok(op.path.endsWith("/HorizontalDistance"));
            assert.equal(op.value, 0.001);
          }
        }
      }
    }
  },
  "Pins: the shipped files were made with PINNED and BUILT, the 19 settings they keep": (_game, assert) => {
    const cut = (MADE as { cut?: Record<string, number> }).cut ?? {};
    const want = { ...PINNED, ...BUILT };
    assert.deepEqual(Object.keys(cut).sort(), Object.keys(want).sort(), "data/fixes.json's cut keys are PINNED's and BUILT's");
    for (const k of Object.keys(want))
      assert.equal(cut[k], want[k], `data/fixes.json was made with ${k} ${cut[k]}, the first version builds ${want[k]}: make it again with tools/make_fixes.py`);
    for (const [k, v] of Object.entries(PINNED)) assert.equal(cutSettings()[k], v, "cutSettings pins " + k);
  },

  "Pins: every preset, with or without No Logic, keeps the pinned values; every named preset fills the five comfort rows in On, whatever they held": (_game, assert) => {
    const off = Object.fromEntries(Object.keys(ON_ROWS).map(id => [id, false]));
    for (const preset of CHOICES.preset) for (const noLogic of B) for (const extra of [{}, off]) {
      const menu = { ...fill({ ...DEFAULTS, ...extra }, Number(preset)), noLogic };
      assert.equal(check(menu), null, named(menu));
      const s = settingsOf(menu);
      for (const [key] of Object.values(ON_ROWS)) assert.equal(s[key], preset || extra !== off ? 1 : 0, `${key}: ${named(menu)}`);
    }
  },

  "Pins: each of the five comfort rows switches alone from the one shipped set, and moves nothing else": (_game, assert) => {
    const on = settingsOf(DEFAULTS), served = (s: Record<string, number | string>) => doorMaps(MADE, TYPED, s) as { target: string; rows?: { key: string }[] }[];
    const flags = (s: Record<string, number | string>) => Object.fromEntries(flowDefaults(s, []).map(f => [f.id, f.default]));
    const made = MADE as unknown as { comfort: { bowling: string; push: { target: string }[] } };
    const push = new Set(made.comfort.push.map(p => p.target)), bowling = (s: Record<string, number | string>) =>
      served(s).flatMap(t => t.rows ?? []).filter(op => op.key === made.comfort.bowling).length;
    // (each row's list of flow files: the flows keep both ways behind their flags, so a list stays whole when its setting is
    //  Off, or the game refuses the event; the rest of the bowling row, the prize's music, comes with the setting alone)
    const lists = (s: Record<string, number | string>) => Object.fromEntries((served(s).flatMap(t => t.rows ?? []) as
      { op: string; key: string; path?: string; value?: unknown; set?: { SubFlowList?: unknown } }[])
      .flatMap(op => op.set?.SubFlowList ? [[op.key, op.set.SubFlowList]] : op.path === "SubFlowList" ? [[op.key, op.value]] : []));
    const all = settingsOf(DEFAULTS) as Record<string, number | string>;
    for (const key of Object.keys(all)) assert.deepEqual(lists({ ...all, [key]: 0 }), lists(all), key + " at 0: every row's list of flow files");
    const pushes = (s: Record<string, number | string>) => served(s).filter(t => push.has(t.target)).length;
    assert.ok(push.size > 0 && pushes(on) === push.size && bowling(on) > 0, "the shipped set holds the push curves and the bowling row");
    for (const [id, [key, flag]] of Object.entries(ON_ROWS)) {
      const off = settingsOf({ ...DEFAULTS, [id]: false });
      assert.deepEqual(off, { ...on, [key]: 0 }, id + ": the one setting");
      assert.equal(fixesMadeFor(MADE, TYPED, off), null, id);
      const want = { ...flags(on) }; if (flag) want[flag] = false;
      assert.deepEqual(flags(off), want, id + ": the one event flag");
      assert.equal(pushes(off), id === "fastPush" ? 0 : push.size, id + ": the push curves");
      assert.equal(bowling(off), id === "archeryWins" ? 1 : bowling(on), id + ": the bowling row");
      assert.deepEqual(lists(off), lists(on), id + ": every row's list of flow files");
      if (id === "archeryWins") assert.deepEqual(served(off).flatMap(t => t.rows ?? []).filter(op => op.key === made.comfort.bowling),
        [{ op: "set", key: made.comfort.bowling, path: "SubFlowList", value: lists(on)[made.comfort.bowling] }], id + ": the game's own row, its list alone set");
      assert.equal(!!startBools(off).KokiriForest_LinkHouseDoor_Open, id !== "skipOpening", id + ": Link's door");
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, false, encodeOptions(off))), sorted(off), id + ": the Seed ID");
      assert.ok(seedSummary(1, "x", off).filter(l => l.endsWith(" — Off")).length === seedSummary(1, "x", on).filter(l => l.endsWith(" — Off")).length + 1, id + ": the summary");
      const { [id]: _, ...without } = DEFAULTS;
      assert.deepEqual(settingsOf(without), on, id + ": a menu without the row keeps it On");
      assert.throws(() => settingsOf({ ...DEFAULTS, [id]: 1 }), undefined, id + " takes On or Off only");
    }
  },

  "Pins: every value of every menu row passes the shipped files, alone and in every pair": (_game, assert) => {
    const ids = Object.keys(CHOICES);
    let made = 0, invalid = 0;
    const one = (menu: Record<string, unknown>) => {
      const r = check(menu);
      if (r === false) invalid++; else { made++; assert.equal(r, null, named(menu)); }
    };
    for (const id of ids) for (const v of CHOICES[id]) one({ ...DEFAULTS, [id]: v });
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++)
      for (const a of CHOICES[ids[i]]) for (const b of CHOICES[ids[j]]) one({ ...DEFAULTS, [ids[i]]: a, [ids[j]]: b });
    assert.ok(made > 3000 && invalid > 0 && invalid < made / 10, `${made} made, ${invalid} refused as invalid pairs`);
  },

  "Pins: extremes and 1,500 random mixes pass the shipped files": (_game, assert) => {
    const ids = Object.keys(CHOICES);
    const low = Object.fromEntries(ids.map(id => [id, CHOICES[id][0]]));
    const high = Object.fromEntries(ids.map(id => [id, CHOICES[id][CHOICES[id].length - 1]]));
    for (const menu of [low, high, { ...high, shuffleSongs: false, doorOfTime: 1 }, { ...low, preset: 0 }, { ...high, preset: 0, resetSeedOptions: false }]) {
      const r = check(menu);
      assert.ok(r === null || r === false && menu.shuffleSongs === false && menu.doorOfTime === 2 && menu.preset === 0, named(menu) + ": " + r);
    }
    const pick = lcg(20261219);
    let made = 0;
    for (let n = 0; n < 1500; n++) {
      const menu = Object.fromEntries(ids.map(id => [id, CHOICES[id][pick(CHOICES[id].length)]]));
      const r = check(menu);
      if (r !== false) { made++; assert.equal(r, null, named(menu)); }
    }
    assert.ok(made > 1000, made + " mixes made");
  },

  "Pins: older Seed IDs read without a crash, the pinned values overruled, and the shipped files serve them": (_game, assert) => {
    // (every schema's code the tests have kept, the presets' own, and codes whose comfort and castle guard digits are off)
    const codes = ["111011", "2110111", "311011131", "4201000201", "52100000010", "51000000011", "61001114111", "7000000000000",
      "K000000000000000000000000000100030", "O0000000000000000000000000001000301120", "8000000000020000000000",
      "K000000001121011010111001100100030"];
    for (const code of codes) for (const noLogic of B) {
      let s: Record<string, number | string>;
      try { s = savedSettings(NEW_PLACEMENT, noLogic, code); }
      catch (e) { assert.ok(false, code + " threw: " + (e instanceof Error ? e.message : e)); continue; }
      for (const [k, v] of Object.entries(PINNED)) assert.equal(s[k], v, code + " " + k);
      assert.equal(fixesMadeFor(MADE, TYPED, s), null, code);
    }
    let said = "";
    try { savedSettings(NEW_PLACEMENT, false, "not a code"); } catch (e) { said = e instanceof Error ? e.message : String(e); }
    assert.match(said, /unsupported settings/, "an unreadable code is refused in plain words");
  },

  "Pins: Skulltulas by day and soil without bugs switch in the game from the one shipped set": (_game, assert) => {
    const base = settingsOf(fill(DEFAULTS, 2));
    assert.equal(base.rando_skulltulas_day, 1);
    assert.equal(base.rando_soil_bottle, 1);
    const soilOps = (typed: unknown) => (typed as { placements?: { path: string; value: unknown }[] }[])
      .flatMap(t => t.placements ?? []).filter(op => op.path === "Presence/FlagName" && op.value === "IsGet.Item_Bottle").length;
    const on = doorMaps(MADE, TYPED, base);
    for (const [day, soil] of [[1, 1], [0, 1], [1, 0], [0, 0]]) {
      const s = { ...base, rando_skulltulas_day: day, rando_soil_bottle: soil };
      assert.equal(fixesMadeFor(MADE, TYPED, s), null, `day ${day} soil ${soil}`);
      const typed = doorMaps(MADE, TYPED, s);
      assert.equal(!!nightFiles(MADE, s), day === 0, "the night files are served for day " + day);
      assert.equal(soilOps(typed), soil ? soilOps(on) : 0, "the soil shortcuts for soil " + soil);
      if (soil) assert.ok(soilOps(on) >= 10, "the shipped set has the soil shortcuts");
    }
  },

  "Pins: files made before the late gifts' talks had their rows are refused": (_game, assert) => {
    const made = MADE as Record<string, unknown> & { ops: number }, s = settingsOf(DEFAULTS);
    const typed = TYPED as unknown as { rows?: { key: string }[] }[];
    assert.equal(fixesMadeFor(made, typed, s), null);
    for (const key of ["Npc_Goron_DaruniaJr_Adult_DC0_TT", "Npc_Goron_DaruniaJr_Adult_C1C2C3C4C5_TTTTT", "Npc_Zora_KingZora_adult_D_T"]) {
      const old = typed.map(t => t.rows ? { ...t, rows: t.rows.filter(op => op.key !== key) } : t);
      assert.match(fixesMadeFor({ ...made, ops: made.ops - 1 }, old, s) ?? "", /another version of the mod/, key);
    }
  },

  "Pins: a refusal names its cause and never asks the player to prepare again": (_game, assert) => {
    const made = MADE as Record<string, unknown> & { cut: Record<string, number> };
    const s = settingsOf(DEFAULTS);
    const refusals = [
      fixesMadeFor({ ...made, cut: undefined }, TYPED, s),
      fixesMadeFor({ ...made, cut: { ...made.cut, rando_open_door: 1 }, doors: undefined }, TYPED, s),
      fixesMadeFor({ ...made, ops: -1 }, TYPED, s),
      fixesMadeFor({ ...made, fixes: [] }, TYPED, { ...s, rando_letter: 2 }),
      fixesMadeFor({ ...made, shopFlow: false }, TYPED, { ...s, rando_shops: 0 }),
      fixesMadeFor({ ...made, night: { ...(made.night as object), maps: [] } }, TYPED, { ...s, rando_skulltulas_day: 0 }),
    ];
    for (const why of refusals) {
      assert.match(why ?? "", /^Willow Woods' prepared files on this PC are from another version of the mod \(.+\)\. Install this version of Willow Woods again\.$/);
      assert.ok(!/prepar(e|ation) again|fresh prep/i.test(why ?? ""), why ?? "");
    }
  },
} satisfies Tests;
