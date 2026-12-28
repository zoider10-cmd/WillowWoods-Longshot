// Bug 717 in the entry itself: seeds made one after another with Great Fairy prices, each while the one before is in force.
// The game's lines are read "as they are played", so the maker is given the lines the seed before wrote. The real seed
// maker and the real entry on the fake game (this PC's reference world); the fake game applies no content, so the test
// serves each stored plan's own lines at the next start, as Longshot does. Made-up lines: no game text here.
// Bug 858 beside it: the number she says in every other language is a start value of the game's flag list
// (GreatFairy_Price1 to 6), so the seed sets it with its other starting numbers, and the restart's check asks for it.

import type { Assert, FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { FAIRY_PRICE_TEXT, FAIRY_TAG, fairyLabels, fairyWordWants } from "../src/fairyprices.ts";
import { flagHash } from "../src/flags.ts";
import { FOUNTAINS } from "../src/lessonEvents.ts";
import { planPrices, pricesOf } from "../src/songs.ts";
import { flagList } from "./byml.ts";
import { PARTS, toParts, type Plan } from "../src/plan.ts";
import { FAIRY_NUMBERS, FLAG_FILE, MAP_A, baseContent, launcherPreset, plan, restartFlagParts, setUp, texts } from "./main.test.ts";
import { addPreparedPouch, canServe, restartServed } from "./servedgame.ts";
import { refWorld } from "./worldref.ts";

const LANGS = ["USen", "EUen"] as const;
const hex = (s: string): string => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
const line = (language: string, price: string): string => `{tag:0.3:0010}${language}, {{ok}} made up: ${price} coins{/tag:0.3}`;
const tag = (n: number): string => `{tag:2.1:1100${hex("GreatFairy_Price" + n)}ffff00}`;
const FOUNTAIN = Object.entries(FAIRY_TAG).flatMap(([key, n]) => fairyLabels(n).map((label) => [label, key, n] as const));

/** The two English files as played with `force` in the game: its lines over the game's own. */
function serve(game: FakeGame, force: object | null): void {
  const wants = fairyWordWants(force ?? {});
  game.contentData({ ...baseContent(), texts: Object.fromEntries(LANGS.map((language) => [language, { [FAIRY_PRICE_TEXT]:
    Object.fromEntries(FOUNTAIN.map(([label, , n]) => [label, wants.find(([l, k]) => l === language && k === label)?.[2] ?? line(language, tag(n))])) }])) } as never);
}

const songsOf = (made: object) => (made as { songs?: Parameters<typeof planPrices>[0] }).songs;
type Numbers = readonly (readonly [number, number])[];
const numbersOf = (force: object | null): Numbers => (force as { fl?: { n: Numbers } | null } | null)?.fl?.n ?? [];
/** The made-up flag list, and where its six numbers are; with `numbers` (a plan's) set, as it is served. */
function priceFlags(numbers: Numbers): { bytes: Uint8Array; at: Map<number, number> } {
  const p = restartFlagParts();
  const at = new Map(Object.keys(FAIRY_NUMBERS).map((n) => [Number(n), p.ints.findIndex((x) => x.hash === flagHash("GreatFairy_Price" + n))]));
  for (const [i, value] of numbers) p.ints[i] = { ...p.ints[i], value };
  return { bytes: flagList(p.bools, p.ints, p.exps, p.enums), at };
}

/** The seed made at this start with the row at `row`, over the plan in force. `flags`: the flag list, when not as served. */
async function make(game: FakeGame, assert: Assert, seed: number, row: number, force: object | null, flags?: Uint8Array): Promise<object> {
  if (force) game.fresh();
  setUp(game, seed);
  serve(game, force);
  game.romfs.add(FLAG_FILE, flags ?? priceFlags(numbersOf(force)).bytes);
  for (const language of LANGS) game.romfs.add(`Mals/${language}.Product.110.sarc.zs`, new Uint8Array(4));
  game.setSetting("standIn", false);
  game.setSetting("noShops", true);   // (no shops' files and no doors' maps here: as main.test.ts's own real seed)
  game.setSetting("noDoors", true);
  game.setSetting("fairyPrices", row);
  if (!force) await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
  assert.deepEqual(texts(game, "no seed:"), []);
  const made = plan(game)!;
  assert.equal(made.seed, seed);
  const prices = planPrices(made.songs), wants = fairyWordWants(made);
  const said = `seed ${seed}, row ${row}: ${prices.size} prices, ${wants.length} lines`;
  log.info(`[measure] ${said}; ${texts(game, "fairy prices: ").join("; ")}`);
  if (row === 0) assert.equal(prices.size, 0, said);
  else assert.ok(prices.size > 0, said);
  assert.equal(wants.length, prices.size * 10, said + ": five lines a changed fountain in each file");
  for (const [label, key] of FOUNTAIN) for (const language of LANGS)
    assert.deepEqual(wants.filter(([l, k]) => l === language && k === label).map((w) => w[2]),
      prices.has(key) ? [line(language, String(prices.get(key)))] : [], `${said}: ${language} ${label}`);
  return made;
}

export default {
  "Great Fairy prices: three seeds in a row with each setting, then the game's own and back: she names each seed's price in both English files (bug 717)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!refWorld || !FOUNTAINS.every((f) => pricesOf(f))) { log.info("[skip] no reference world or price events on this PC"); return; }
      let force: object | null = null, seed = 7170;
      for (const row of [2, 2, 2, 1, 1, 1, 0, 2]) force = await make(game, assert, ++seed, row, force);
    },
  },
  "Great Fairy prices: the number she says in every language is set to the seed's price where a new game starts, a fountain left alone keeps the game's (bug 858)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!refWorld || !FOUNTAINS.every((f) => pricesOf(f))) { log.info("[skip] no reference world or price events on this PC"); return; }
      const { at } = priceFlags([]), six = new Set(at.values());
      let force: object | null = null, seed = 8580;
      for (const row of [2, 1, 1, 0, 2]) {
        force = await make(game, assert, ++seed, row, force);
        const prices = planPrices(songsOf(force));
        const want = [...prices].map(([key, price]) => [at.get(FAIRY_TAG[key])!, price]).sort((a, b) => a[0] - b[0]);
        const got = numbersOf(force).filter(([i]) => six.has(i)).map(([i, v]) => [i, v]).sort((a, b) => a[0] - b[0]);
        assert.deepEqual(got, want, `seed ${seed}, row ${row}`);
      }
    },
  },
  "Great Fairy prices: the check after the restart asks for her numbers as the plan has them, and finds one that is not there (bug 858)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!refWorld || !FOUNTAINS.every((f) => pricesOf(f))) { log.info("[skip] no reference world or price events on this PC"); return; }
      const made = await make(game, assert, 8590, 1, null), count = planPrices(songsOf(made)).size;
      const again = async (numbers: Numbers): Promise<string> => {
        game.fresh();
        setUp(game, 8590);
        serve(game, made);
        game.romfs.add(FLAG_FILE, priceFlags(numbers).bytes);
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.waitFor(() => texts(game, "check flags: ").length > 0, 3000);
        return texts(game, "check flags: ")[0];
      };
      const all = numbersOf(made).length;
      const served = await again(numbersOf(made));
      assert.ok(served.includes(` and ${all} of ${all} numbers as the seed says `), served);
      assert.ok(served.includes(` and ${all} of ${all} at the plan's positions`), served);
      // (the rupees set, her numbers still the game's: each changed one is missed)
      const { at } = priceFlags([]), six = new Set(at.values());
      const bare = await again(numbersOf(made).filter(([i]) => !six.has(i)));
      assert.ok(bare.includes(` and ${all - count} of ${all} numbers as the seed says `), bare);
      assert.ok(bare.includes(` and ${all - count} of ${all} at the plan's positions`), bare);
    },
  },
  "Great Fairy prices: a flag list without her numbers still gets its seed, said in the log (bug 858)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!refWorld || !FOUNTAINS.every((f) => pricesOf(f))) { log.info("[skip] no reference world or price events on this PC"); return; }
      const p = restartFlagParts(), hers = Object.keys(FAIRY_NUMBERS).map((n) => flagHash("GreatFairy_Price" + n));
      const ints = p.ints.filter((x) => !hers.includes(x.hash));
      const made = await make(game, assert, 8595, 2, null, flagList(p.bools, ints, p.exps, p.enums));
      assert.ok(numbersOf(made).every(([i]) => i < ints.length));
      assert.equal(texts(game, "fairy prices: the flag list has no GreatFairy_Price").length, 1, texts(game, "fairy prices: ").join("; "));
    },
  },
  "Great Fairy prices: a seed stored by the build before, whose plan has none of her numbers, is checked as clean as this build's own (bug 858)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      if (!canServe() || !FOUNTAINS.every((f) => pricesOf(f))) { log.info("[skip] no prepared data, reference world or price events on this PC"); return; }
      // (no `trust`, which plays a seed whatever the check says: the seed served as Longshot does, defaultrestart.test.ts.
      //  The fake game cannot hold the seven biggest prepared files, so no seed is in force here: the verdict is asked for
      //  with those files its one fault, and the same, word for word, for both plans)
      setUp(game, 8599, false);
      launcherPreset(game, 4);
      game.setSetting("fairyPrices", 1);
      game.setSetting("standIn", false);
      game.setSetting("trust", false);
      addPreparedPouch(game);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const made = plan(game)!, { at } = priceFlags([]), six = new Set(at.values());
      const own = numbersOf(made).length, hers = numbersOf(made).filter(([i]) => six.has(i)).length;
      assert.ok(hers > 0 && hers === planPrices(songsOf(made)).size, "this build's plan has her numbers");
      const before = { ...made, fl: { ...made.fl!, n: numbersOf(made).filter(([i]) => !six.has(i)) } } as Plan;
      const restart = async (stored: Plan): Promise<{ flags: string[]; verdict: string; bad: string[] }> => {
        const parts = toParts(stored);
        const served = await restartServed(game, () => { for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]); });
        game.enterMap(MAP_A);
        await game.waitFor(() => texts(game, "seed 8599 not in force: ").length > 0, 3000);
        await game.frames(10);
        assert.deepEqual(numbersOf(plan(game)), stored.fl!.n, "the plan checked is the one given, and is kept");
        const verdict = texts(game, "seed 8599 not in force: ")[0] ?? "";
        const m = /: (\d+) of \1 chests as it says, flags as it says, map fixes (\d+) of \2, patched files (\d+) of (\d+)$/.exec(verdict);
        assert.ok(m, "whole but for files: " + verdict);
        assert.equal(Number(m![4]) - Number(m![3]), served.notGiven.length, "and those are the files the fake game was not given: " + verdict);
        return { flags: texts(game, "check flags: "), verdict, bad: game.logs.filter((l) => l.level === "warn" || l.level === "error").map((l) => l.text).sort() };
      };
      const now = await restart(made), old = await restart(before);
      const numbers = (r: { flags: string[] }): string[] => r.flags.map((t) => / and (\d+ of \d+) numbers as the seed says \(.* and (\d+ of \d+) at the plan's positions\)/.exec(t)?.slice(1).join(", ") ?? t);
      assert.deepEqual(numbers(now), [`${own} of ${own}, ${own} of ${own}`]);
      assert.deepEqual(numbers(old), [`${own - hers} of ${own - hers}, ${own - hers} of ${own - hers}`], "none of her numbers asked of the plan before");
      assert.equal(old.verdict, now.verdict);
      assert.deepEqual(old.bad, now.bad, "no warning or error more");
    },
  },
} satisfies Tests;
