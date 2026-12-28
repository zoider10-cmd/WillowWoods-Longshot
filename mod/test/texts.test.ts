// Stage C's fake tests: the hints' texts (src/texts.ts, src/words.ts, src/stones.ts). Made-up lines only: no game text.
// The texts against Python's bytes, seed by seed, are tools/texts_diff.py's (it needs the game's files: not a fake test).

import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { ALWAYS_EXP, ALWAYS_FLAG, MASK_EXPS, MASK_TRADE, flagHash, murmur3, startBools, startInts } from "../src/flags.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, declarations, partsOfText, fromParts, toParts, type Plan } from "../src/plan.ts";
import { HEARD_FLAG, HOUSE_FILE, HOUSE_LABELS, LANGUAGES, PAGE_TAG, STONE_FILE, STONE_FLOW, STONE_HEARD_ID, STONE_TALK_BEFORE, STONE_TALK_ID, STONE_TALK_THEN,
  decodeTexts, encodeTexts, textDeclarations, hintWrap, houseLine, openingTags, packTexts, stoneLine, unpackTexts, type PackedTexts, type ReadTexts,
  type SeedWords } from "../src/texts.ts";
import { housePages, seedWords, wordsConsts } from "../src/words.ts";
import { giftHash } from "../src/gifts.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";
import { encodeTagged, taggedText, toHex } from "./tagcodec.ts";
import { addLessonFlows, raceFlow, referencePool, rowsOpen } from "./main.test.ts";
import { POOL_FRAME_READS, POOL_SLICE_MS, pool, withTexts } from "../src/stones.ts";
import { addRefGame, refLessonFlags, refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };

const S = cutSettings();
const FLAG_FILE = "GameData/GameDataList.Product.110.byml.zs";
const MAP_A = "TestMapA_Child";
const fileOf = (map: string): string => `Banc/${map.split("_")[0]}/${map}_Dynamic.bcett.byml.zs`;
const CHESTS = [
  { id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, file: fileOf(MAP_A) },
  { id: "00000000000000a2", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestTwo" }, file: fileOf(MAP_A) },
];
const texts = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

// (main.test.ts's made-up flag list, smaller: the cut's start flags and the formulas' shapes)
import { flagList } from "./byml.ts";
import { countedAsDeclared } from "./served.ts";
import { leastOf } from "./least.ts";
function madeFlags(): Uint8Array {
  const bools = Object.keys(startBools(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const ints = Object.keys(startInts(S)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const exps = [{ hash: murmur3(ALWAYS_EXP), steps: [[12, 99], [2, murmur3("Ready")]] },
    ...MASK_EXPS.map((m, k) => ({ hash: murmur3(m), steps: [[10, k], [0, 1], [5], [3], [0, 100 + k]] }))];
  const enums = [{ hash: MASK_TRADE, value: murmur3("NotReady"), values: [murmur3("NotReady"), murmur3("Ready"), murmur3("Complete")] }];
  return flagList([{ hash: murmur3(ALWAYS_FLAG), value: 0 }, ...bools, ...refLessonFlags()], ints, exps, enums);
}

/** Made-up lines of the two files, as read.text gives them with { tags: true }, in two languages (one not Latin). */
const STONE_LABELS = ["GOSSIP_TestA_01", "GOSSIP_TestA_02", "GOSSIP_TestB_01"];
const madeLine = (lang: string, label: string): string =>
  lang === "JPja" ? `{tag:1.0:0300}{tag:0.0:02000400}テスト${label}の行` : `{tag:1.0:0300}{color:highlight}Made-up{/color} line of ${label}`;
const madeHouse = (lang: string, label: string): string =>
  lang === "JPja" ? `{tag:1.0:0300}テストの男 ${label} 一{page}二` : `{tag:1.0:0300}A made-up man's line, ${label}, for the test.{page}Its second page.`;
const LANGS = ["USen", "JPja"];
/** The make's frames: none may take this long here (Longshot's limit is 50 ms of CPU in the game). */
const MAKE_SLICE_MS = 20;
/** w2b6's seed and pins (it faulted in the game), and a handful of others. */
const MAKE_SEEDS = [6161, 5151, 4242, 31, 11, 20261212];
const MAKE_PINS = "a6a4e87da18fa678=Item_Boomerang;781e0de8eed42373=Item_Wallet_Medium;88358af5b5300aa9=Item_Longshot";
function read(make: (lang: string, label: string) => string, labels: readonly string[]): ReadTexts {
  return new Map(LANGS.map((l) => [l, new Map(labels.map((x) => [x, make(l, x)] as const))] as const));
}
const WORDS: SeedWords = {
  stones: [["GOSSIP_TestA_01", "They say {that} the\nmade-up place has a made-up item."], ["GOSSIP_TestA_02", "They say {that} the\nmade-up place has a made-up item."],
    ["GOSSIP_TestB_01", "They say Ünïcödé words fit."]],
  house: ["My children will reward you so:\n10 tokens: a made-up item", "20 tokens: another"],
};

export default {
  "pure: wrapping, opening tags, the plan's packing (ASCII, made up lines of two languages) and its texts": {
    fake: true, run: async (_game, assert) => {
      assert.equal(hintWrap("aa bb  cc\tdd", 5), "aa bb\ncc dd");
      assert.equal(hintWrap("toolongword x", 4), "toolongword\nx");
      assert.equal(hintWrap("é é é", 3), "é é\né");   // (characters, not bytes)
      assert.equal(openingTags("{tag:1.0:0300}{color:highlight}Hi{/color}"), "{tag:1.0:0300}{color:highlight}");
      assert.equal(openingTags("{{not a tag}}"), "");
      assert.equal(openingTags("{tag:1.0}{/color}x"), "{tag:1.0}");
      assert.equal(stoneLine("{tag:1.0}", "a {b}\nc"), "{tag:1.0}a {{b}}\nc");
      assert.equal(houseLine("{tag:1.0}Hi", ["p1", "p2"]), `{tag:1.0}Hi${PAGE_TAG}p1${PAGE_TAG}p2`);
      // the plan's form: every string ASCII; back the same
      const packed = packTexts(WORDS, read(madeLine, STONE_LABELS), read(madeHouse, HOUSE_LABELS));
      const tx = encodeTexts(packed);
      const flat = JSON.stringify(tx);
      assert.ok(/^[\x20-\x7e]*$/.test(flat), "the plan's texts are ASCII");
      assert.deepEqual(decodeTexts(tx), JSON.parse(JSON.stringify(packed)) as PackedTexts);
      assert.deepEqual(packed.L, LANGS);
      assert.equal(packed.W.length, 2);   // (the two stones of one hint share their words)
      assert.equal(packed.F, 1);
      const all = unpackTexts(decodeTexts(tx));
      assert.equal(all.length, STONE_LABELS.length + HOUSE_LABELS.length);
      for (const [file, label, by] of all) {
        assert.deepEqual(Object.keys(by), LANGS, label);
        for (const lang of LANGS) {
          const made = file === STONE_FILE ? madeLine(lang, label) : madeHouse(lang, label);
          const want = file === STONE_FILE ? stoneLine(openingTags(made), WORDS.stones.find(([l]) => l === label)![1]) : houseLine(made, WORDS.house!);
          assert.equal(by[lang], want, `${lang} ${label}`);
          encodeTagged(by[lang]);   // (Longshot takes it: tags well formed)
        }
      }
      // the house's lines kept as a difference from an earlier one where most is the same
      assert.ok(packed.O.some((o) => typeof o !== "string"), "a house line kept as a difference");
      // a language not read: left out of that label alone
      const partial = new Map([...read(madeLine, STONE_LABELS)].map(([l, m]) => [l, new Map([...m].filter(([x]) => l === "USen" || x !== "GOSSIP_TestB_01"))]));
      const p2 = unpackTexts(decodeTexts(encodeTexts(packTexts({ ...WORDS, house: null }, partial, new Map()))));
      assert.deepEqual(p2.map(([, l, by]) => [l, Object.keys(by)]), [["GOSSIP_TestA_01", LANGS], ["GOSSIP_TestA_02", LANGS], ["GOSSIP_TestB_01", ["USen"]]]);
      // tagcodec: a text with tags to bytes and back
      const line = "{tag:1.0:0300}{color:highlight}x{/color}{{y}}{page}";
      assert.equal(taggedText(encodeTagged(line)), line);
      assert.equal(toHex(encodeTagged("{page}")), "0e00000400000000");   // (HOUSE_HINT_PAGE and the terminator)
    },
  },

  "pure: the house's pages from the rule tables (this PC's local data)": {
    fake: true, run: async (_game, assert) => {
      if (!tables) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const C = wordsConsts((tables as { consts: Record<string, unknown> }).consts);
      const pages = housePages(C, [[10, "Item_Bottle"], [20, "TBox_Rupee_Red"], [30, "Obj_Heart_Piece"], [40, "Item_Bottle"], [50, "Item_Bottle"]], true);
      log.info(`[measure] house pages: ${JSON.stringify(pages)}`);
      assert.ok(pages.length >= 2);
      assert.ok(pages.every((p) => p.split("\n").length <= 3));
      assert.match(pages.join("\n"), /20 tokens: a .*[Rr]upee/);
      // (numbers 7 and 8 of the words approved 2026-12-26: a dungeon's item names its dungeon, as the hints do; bugs 1201, 1253)
      const lines = (gives: [string, string][], owners: [string, string][], a: Record<string, unknown> = {}): string[] =>
        seedWords(C, [], new Map(gives.map(([k, i]) => [giftHash(k), i])), { house_hints: 1, ...a }, new Map(owners.map(([k, d]) => [giftHash(k), d]))).house!.join("\n").split("\n");
      const TEN = "skulltula_house_10", ten = (item: string, dungeon: string, a = {}): string[] => lines([[TEN, item]], [[TEN, dungeon]], a);
      assert.ok(ten("Item_Dungeon_SmallKey", "FireTemple").includes("10 tokens: the Fire Temple's Small Key"), String(ten("Item_Dungeon_SmallKey", "FireTemple")));
      assert.ok(ten("Item_Dungeon_SmallKey", "FireTemple", { keyrings: 1 }).includes("10 tokens: the Fire Temple's Key Ring"));
      assert.ok(ten("Item_Dungeon_BossKey", "FireTemple", { keyrings: 1 }).includes("10 tokens: the Fire Temple's Boss Key"), "a ring is of small keys alone");
      assert.ok(ten("Item_Dungeon_Map", "InsideTheDekuTree").includes("10 tokens: the Deku Tree's Map"));
      assert.ok(ten("Item_Dungeon_Compass", "DodongoCavern").includes("10 tokens: the Compass for Dodongo's Cavern"));
      assert.ok(lines([[TEN, "Item_Dungeon_SmallKey"]], []).includes("10 tokens: small key"), "no dungeon known: as before");
      assert.ok(lines([[TEN, TRIFORCE_ITEM]], []).includes("10 tokens: a Triforce Piece"), String(lines([[TEN, TRIFORCE_ITEM]], [])));
      // every dungeon's line fits the house's three lines a page, Ganon's Castle's on two
      for (const d of ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple", "BottomOfTheWell", "IceCavern", "GerudoTrainingGround", "GerudoFortress", "InsideGanonCastle"])
        for (const item of ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"]) for (const keyrings of [0, 1]) {
          const got = ten(item, d, { keyrings }), from = got.findIndex((l) => l.startsWith("10 tokens: ")), to = got.findIndex((l) => l.startsWith("20 tokens: "));
          assert.ok(got.every((l) => l.length <= 50), got.join("|"));
          assert.ok(to - from === 1 || (d === "InsideGanonCastle" && to - from === 2), `${d}: ${got.slice(from, to).join("|")}`);
        }
      const w = seedWords(C, [["GOSSIP_X", "a b c"]], new Map(), { hints: 0, house_hints: 1 });
      assert.deepEqual(w.stones, []);
      assert.ok(w.house && w.house.length > 0);
    },
  },

  "withTexts: report unmatched active house lines and keep changes in just their language": {
    fake: true, run: async (_game, assert) => {
      const steps: string[] = [];
      const make = (page: string, live: boolean, active?: PackedTexts) =>
        withTexts({}, { stones: [], house: [page] }, {
          mark: (step) => steps.push(step), wait: async () => {}, fits: () => true, tell: () => {}, active: { tx: active },
          read: async (lang, _file, label) => {
            if (lang !== "USen" && lang !== "EUfr") return null;
            if (lang === "EUfr" && page === "next") return "changed " + label;
            const line = madeHouse(lang, label);
            return live ? houseLine(line, ["first"]) : line;
          },
        });
      const first = await make("first", false);
      const next = await make("next", true, first.tx);
      assert.deepEqual(next.tx, (await make("next", false)).tx);
      const count = HOUSE_LABELS.length;
      assert.deepEqual(steps.filter((s) => s.startsWith("active house")), [
        `active house: ${count} of ${2 * count} lines replaced, ${count} unmatched`,
      ]);
    },
  },

  "withTexts: changing seeds must replace the applied house list without losing the original pages": {
    fake: true, run: async (_game, assert) => {
      const own = (label: string) => houseLine(madeHouse("USen", label), ["original page"]);
      const make = (page: string, line: (label: string) => string, active?: PackedTexts) => {
        const way = { wait: async () => {}, fits: () => true, tell: () => {}, active: { tx: active },
          read: async (l: string, _file: string, label: string) => l === "USen" ? line(label) : null };
        return withTexts({}, { stones: [], house: [page] }, way);
      };
      const a = await make("first", own);
      const b = await make("second", own);
      const live = (label: string) => houseLine(own(label), ["first"]);
      assert.deepEqual((await make("second", live, a.tx)).tx, b.tx);
      assert.deepEqual((await make("first", (label) => houseLine(own(label), ["second"]), b.tx)).tx, a.tx);
      const named = (label: string) => live(label).split(PAGE_TAG).join("{page}");
      assert.deepEqual((await make("second", named, a.tx)).tx, b.tx);
      const changed = (label: string) => "changed " + live(label);
      assert.deepEqual((await make("second", changed, a.tx)).tx, (await make("second", changed)).tx);
    },
  },

  "withTexts: reads past the deadline, or texts the plan can't hold: the seed made without them, the player told": {
    fake: true, run: async (_game, assert) => {
      const told: string[] = [];
      let frames = 0;
      const wait = async (): Promise<void> => { frames++; };
      const base = { seed: 1 };
      // a read that never answers: given up after the deadline's frames
      const never = () => new Promise<string | null>(() => {});
      const late = await withTexts(base, WORDS, { wait, fits: () => true, tell: (t) => told.push(t), read: never });
      assert.equal((late as { tx?: unknown }).tx, undefined);
      assert.ok(frames >= 60 && frames < 100000, `${frames} frames waited`);
      assert.equal(told.length, 1);
      assert.match(told[0], /no hints/i);
      // read, but the plan can't hold them
      const quick = async (lang: string, file: string, label: string) => lang === "USen" ? (file === STONE_FILE ? madeLine(lang, label) : madeHouse(lang, label)) : null;
      // a slow disk: each language's first read answers 100 frames after it is asked (its archive is read then), the
      // others at once: far past the deadline's frames in all, but the reads never stand still that long: with hints
      told.length = 0;
      frames = 0;
      const opened = new Map<string, Promise<void>>();
      const slow = async (lang: string, file: string, label: string): Promise<string | null> => {
        const key = lang + file;
        if (!opened.has(key)) opened.set(key, (async () => { for (let k = 0; k < 100; k++) await wait(); })());
        await opened.get(key);
        return quick(lang, file, label);
      };
      const patient = await withTexts(base, WORDS, { wait, fits: () => true, tell: (t) => told.push(t), read: slow });
      assert.ok(frames > 480, `${frames} frames: longer than the deadline in all`);
      assert.deepEqual(told, [], "reads that keep answering are waited for: the seed keeps its hints on a slow PC");
      assert.ok((patient as { tx?: unknown }).tx, "the texts are in the plan");
      told.length = 0;
      const big = await withTexts(base, WORDS, { wait, fits: () => false, tell: (t) => told.push(t), read: quick });
      assert.equal((big as { tx?: unknown }).tx, undefined);
      assert.equal(told.length, 1);
      assert.match(told[0], /no hints/i);
      // A constrained plan can retain every stone after dropping the house.
      told.length = 0;
      // Fill nearly twenty real restart rows with deterministic ASCII.
      let state = 77;
      const padding = (length: number) => Array.from({length}, () => {
        state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
        return String.fromCharCode(48 + ((state >>> 0) % 43));
      }).join("");
      const full = { ...new PlanBuilder(1, "test", "test").build(), padding: padding(79000) };
      const decisions: string[] = [];
      const reduced = await withTexts(full, { ...WORDS, house: [padding(4500)] }, {
        wait, tell: t => told.push(t), read: quick,
        fits: p => {
          try {
            const parts = partsOfText(JSON.stringify(p));
            decisions.push(String(parts.filter(Boolean).length));
            return true;
          } catch (e) { decisions.push(String(e)); return false; }
        } });
      assert.equal(decisions.length, 2);
      assert.match(decisions[0], /more than 20 settings hold/);
      assert.equal(decisions[1], "20");
      assert.ok(reduced.tx, "lost the stone hints with the house list");
      assert.deepEqual(reduced.tx!.B, []);
      assert.deepEqual(reduced.tx!.O, []);
      assert.equal(reduced.tx!.H, null);
      assert.equal(reduced.tx!.F, 1);
      assert.equal(told.length, 1);
      assert.match(told[0], /house/i);
      // and when it fits: the texts, nothing told
      told.length = 0;
      const ok = await withTexts(base, WORDS, { wait, fits: () => true, tell: (t) => told.push(t), read: quick });
      assert.deepEqual(unpackTexts(decodeTexts(reduced.tx!)),
        unpackTexts(decodeTexts(ok.tx!)).filter(([file]) => file === STONE_FILE));
      assert.ok((ok as { tx?: unknown }).tx);
      assert.deepEqual(told, []);
    },
  },

  // The wait was 480 frames: 8 s at 60 a second, 2 s with the game's frame rate cap at 240, and a seed made without its
  // hints stays so. A frame counts as the time it took, a sixtieth of a second at most: a slow PC waits no less than it
  // did, and one long stall of the game is not the reads' silence.
  "withTexts: the reads' deadline is 8 s by the clock at a raised frame rate cap, and never fewer than 480 frames": {
    fake: true, run: async (_game, assert) => {
      const never = () => new Promise<string | null>(() => { /* never answers */ });
      const waited = async (ms: (frame: number) => number): Promise<[number, number]> => {
        let clock = 5000, frames = 0;
        const told: string[] = [], base = { seed: 1 };
        const out = await withTexts(base, WORDS, { wait: async () => { clock += ms(frames++); }, now: () => clock,
          fits: () => true, tell: (t) => told.push(t), read: never });
        assert.equal(out, base);
        assert.equal(told.length, 1);
        return [frames, (clock - 5000) / 1000];
      };
      for (const rate of [60, 90, 120, 144, 240, 1000]) {
        const [frames, s] = await waited(() => 1000 / rate);
        log.info(`[measure] ${rate} frames a second: ${frames} frames, ${s.toFixed(2)} s`);
        assert.ok(s >= 7.95 && s <= 8.1, `${rate} frames a second: the hints given up after ${s.toFixed(2)} s`);
      }
      for (const rate of [15, 30, 59]) {
        const [frames] = await waited(() => 1000 / rate);
        assert.ok(frames >= 480 && frames <= 482, `${rate} frames a second: ${frames} frames, as before`);
      }
      const [frames] = await waited((k) => k === 10 ? 20000 : 1000 / 60);   // (the PC slept)
      assert.ok(frames >= 480 && frames <= 482, `a stall of 20 s: ${frames} frames`);
    },
  },

  // w2b8, seed 6161: the make faulted (Longshot's 50 ms of CPU in one frame) after the reads, where the texts were packed,
  // encoded and fitted in a few frames; the fake game's clock had found every frame short. Counted by work, not by clock:
  // each frame after the reads does at most one step, a step being one language's stone tags, one house line of one
  // language, one part of the encoding, or one step of `fits`; every language's pack is a step of its own.
  "withTexts: one step of the packing a frame, counted by work, every language's pack a step of its own": {
    fake: true, run: async (_game, assert) => {
      const labels = Array.from({ length: 40 }, (_, k) => `GOSSIP_Test${k}`);
      const words: SeedWords = { stones: labels.map((l, k) => [l, `They say made-up place ${k % 20} has a made-up item.`] as const),
        house: ["My children will reward you so:\n10 tokens: a made-up item", "20 tokens: another"] };
      const quick = async (lang: string, file: string, label: string): Promise<string> =>
        file === STONE_FILE ? madeLine(lang, label) : madeHouse(lang, label) + ` ${lang} ${"and more of the man's words ".repeat(6)}`;
      let frame = 0;
      const byFrame = new Map<number, string[]>();
      const mark = (step: string): void => { byFrame.set(frame, [...(byFrame.get(frame) ?? []), step]); };
      const wait = async (): Promise<void> => { frame++; };
      const fits = async (): Promise<boolean> => { mark("fits declarations"); await wait(); mark("fits parts"); await wait(); return true; };
      const out = await withTexts({ seed: 1 }, words, { wait, fits, tell: () => {}, read: quick, mark });
      assert.ok((out as { tx?: unknown }).tx, "the texts in the plan");
      const most = Math.max(...[...byFrame.values()].map((v) => v.length));
      const all = [...byFrame.values()].flat();
      log.info(`[measure] the packing: ${all.length} steps in ${byFrame.size} frames, at most ${most} in one`);
      assert.equal(most, 1, `a frame with ${most} steps: ${JSON.stringify([...byFrame.values()].find((v) => v.length === most))}`);
      for (const l of LANGUAGES) {
        assert.ok(all.includes(`stones ${l}`), `${l}'s stones a step`);
        for (const h of HOUSE_LABELS) assert.ok(all.includes(`house ${h} ${l}`), `${l}'s ${h} a step`);
      }
      assert.ok(all.some((x) => x.startsWith("encode ")) && all.includes("fits declarations") && all.includes("fits parts"));
      // (the same texts as packTexts all at once)
      const readAll = async (file: string, ls: readonly string[]): Promise<ReadTexts> => new Map(await Promise.all(LANGUAGES.map(async (l) =>
        [l, new Map(await Promise.all(ls.map(async (x) => [x, await quick(l, file, x)] as const)))] as const)));
      const whole = encodeTexts(packTexts(words, await readAll(STONE_FILE, labels), await readAll(HOUSE_FILE, HOUSE_LABELS)));
      assert.deepEqual((out as { tx?: unknown }).tx, whole);
    },
  },

  "a stored seed's texts: declared in each language read, the stones' flow patched, read back after the restart": {
    fake: true, run: async (game, assert) => {
      game.contentData({ placements: { [MAP_A]: CHESTS }, maps: { [MAP_A]: "TestMapA" },
        texts: Object.fromEntries(LANGS.map((l) => [l, {
          [STONE_FILE]: Object.fromEntries(STONE_LABELS.map((x) => [x, madeLine(l, x)])),
          [HOUSE_FILE]: Object.fromEntries(HOUSE_LABELS.map((x) => [x, madeHouse(l, x)])) }])) });
      game.romfs.add(FLAG_FILE, madeFlags());
      game.setSetting("maps", MAP_A);
      game.setSetting("seed", 5);
      referencePool(game);
      game.setSetting("standIn", true);
      game.setSetting("trust", true);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      const parts0: string[] = [];
      for (let k = 0; k < PARTS; k++) parts0.push(String(game.setting(`plan${k}`) ?? ""));
      const made = fromParts(parts0);
      assert.ok(made, "a stand-in seed made");
      // the stand-in seed has no words: the texts packed here, as the entry packs what read.text gives
      const tx = encodeTexts(packTexts(WORDS, read(madeLine, STONE_LABELS), read(madeHouse, HOUSE_LABELS)));
      const parts = toParts({ ...made!, tx } as Plan);
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const outs = Object.entries(game.content?.outputs ?? {}).filter(([, o]) => typeof o !== "string") as [string, { file?: string; texts?: { label: string; text?: string }[]; target?: string; flow?: unknown[] }][];
      const textOuts = outs.filter(([, o]) => o.texts);
      log.info(`[measure] outputs: ${outs.map(([p]) => p).join(", ")}`);
      // (the fake game's content stage writes the archives its RomFS has: USen alone; the game writes each it has)
      const written = LANGS.filter((l) => textOuts.some(([p]) => p.includes(`-${l}-`)));
      log.info(`[measure] archives written: ${written.join(", ")}`);
      assert.ok(written.includes("USen"), `USen written (outputs: ${outs.map(([p]) => p).join(", ")})`);
      for (const lang of written) {
        const stone = textOuts.find(([p, o]) => p.includes(lang) && o.file === STONE_FILE);
        assert.ok(stone, `${lang}: the stones' texts (outputs: ${outs.map(([p]) => p).join(", ")})`);
        assert.deepEqual(stone![1].texts!.map((t) => t.label).sort(), [...STONE_LABELS].sort());
        assert.equal(stone![1].texts!.find((t) => t.label === "GOSSIP_TestB_01")!.text, stoneLine(openingTags(madeLine(lang, "x")), WORDS.stones[2][1]));
        const house = textOuts.find(([p, o]) => p.includes(lang) && o.file === HOUSE_FILE);
        assert.ok(house, `${lang}: the house's texts`);
        assert.equal(house![1].texts!.find((t) => t.label === "Talk_24")!.text, houseLine(madeHouse(lang, "Talk_24"), WORDS.house!));
      }
      assert.equal(textOuts.filter(([p]) => !LANGS.some((l) => p.includes(l))).length, 0, "no other language's archive");
      const flow = outs.find(([, o]) => o.target === STONE_FLOW && o.flow);
      assert.ok(flow, "the stones' flow patched");
      // (a stone talked to: the heard flag set (heard.ts), then the line, without the Mask of Truth)
      assert.deepEqual(flow![1].flow, [{ op: "action", id: STONE_HEARD_ID, actor: "GameDataActor", action: "EventTriggerSetGameDataBool",
        params: { GameDataName: HEARD_FLAG, Value: true, Index: -1 }, next: STONE_TALK_THEN },
      { op: "branch", id: STONE_TALK_ID, before: STONE_TALK_BEFORE, flag: ":StonesTalk", then: STONE_HEARD_ID }]);
      assert.ok(game.content!.results.some((r) => r.kind === "flag" && r.id === "StonesTalk"), "the mod's flag declared");
      assert.equal(texts(game, "content: 8 hint texts declared (3 stone lines), 2 languages; the stones talk without the Mask of Truth").length, 1,
        texts(game, "content:").join(" | "));
      // the entry, the seed in force: reads each back
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "check texts:").length > 0, 600);
      for (const l of texts(game, "check texts:")) log.info(`[measure] ${l}`);
      // (the fake game wrote USen's archive alone, so JPja's 8 read back as the made-up lines: 8 of 16; the game, 16)
      const said = game.logs.map((l) => l.text).filter((t) => /check|content|texts/.test(t)).join(" | ");
      assert.equal(texts(game, `check texts: ${8 * written.length} of 16 as the seed says (3 stone lines, 5 house lines)`).length, 1, said);
      assert.equal(texts(game, "check texts: JPja").length, written.includes("JPja") ? 0 : 4, said);
      // the served flow: the fake RomFS has none (no game file here), so the check says it has not the mod's event
      await game.waitFor(() => texts(game, "check texts: the stones' flow").length > 0, 600);
      log.info(`[measure] ${texts(game, "check texts: the stones' flow").join(" | ")}`);
      assert.equal(texts(game, "check texts: the stones' flow has not the mod's check (StoneTalk)").length, 1, said);
    },
  },

  "the real seed maker: the plan holds the texts of each language the game has (made-up lines)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const labels = (world as { stoneLabels?: string[] }).stoneLabels ?? [];
      game.contentData({ placements: { [MAP_A]: CHESTS }, maps: { [MAP_A]: "TestMapA" },
        texts: Object.fromEntries(LANGS.map((l) => [l, {
          [STONE_FILE]: Object.fromEntries(labels.map((x) => [x, madeLine(l, x)])),
          [HOUSE_FILE]: Object.fromEntries(HOUSE_LABELS.map((x) => [x, madeHouse(l, x)])) }])) });
      game.romfs.add(FLAG_FILE, madeFlags());
      game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);   // (the real maker's Dampe's race reads it)
      addRefGame(game);   // (the real maker's world: read by the entry from the game's files, here the reference world's)
      game.setSetting("maps", MAP_A);
      game.setSetting("seed", 11);
      game.setSetting("seedHints", true);
      game.setSetting("standIn", false);
      referencePool(game);
      game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
      game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
      game.setSetting("trust", true);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 50000);
      for (const l of game.logs) if (/^(new seed:|no seed:|texts:)/.test(l.text)) log.info(`[measure] ${l.text}`);
      assert.deepEqual(texts(game, "no seed:"), []);
      const parts: string[] = [];
      for (let k = 0; k < PARTS; k++) parts.push(String(game.setting(`plan${k}`) ?? ""));
      const p = fromParts(parts) as (Plan & { tx?: PackedTexts }) | null;
      assert.ok(p?.tx, "the plan has texts");
      assert.ok(texts(game, "plan: hints fit ").some(line => line.includes(parts.join("").length + " stored bytes") &&
        line.includes("declarations")), "missing compressed size and declaration count");
      const t = decodeTexts(p!.tx!);
      assert.deepEqual(t.L, LANGS.filter((l) => (LANGUAGES as readonly string[]).includes(l)));
      assert.equal(t.S.length, 40);
      assert.equal(t.B.length, HOUSE_LABELS.length);
      log.info(`[measure] the plan: ${parts.join("").length} bytes in ${parts.filter(Boolean).length} settings, the texts ${JSON.stringify(p!.tx).length}`);
      // (the entry's count of this seed, which decides whether it fits Longshot's 1,024 at all)
      const entry = Number(/ (\d+)\/\d+ declarations/.exec(texts(game, "plan: hints fit ").at(-1) ?? "")?.[1] ?? -1);
      const most = Number(/ \d+\/(\d+) declarations/.exec(texts(game, "plan: hints fit ").at(-1) ?? "")?.[1] ?? -1);
      game.fresh();
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      // The entry and the content module count one seed alike: the plan's own declarations (on any Longshot), the
      // hints' and the map fixes', as the content module names them at this start. A count of the entry's above it
      // refuses a seed the game would take; one below lets a seed through that the game then refuses whole.
      const counted = texts(game, "content: ").findLast((t) => /^content: \d+ declarations counted/.test(t)) ?? "";
      const part = (name: string) => Number(new RegExp(`[:,] ${name} (\\d+)`).exec(counted)?.[1] ?? 0);
      assert.ok(part("hints") > 0 && part("map fixes") > 0, counted);
      assert.equal(part("hints"), textDeclarations(p!), "the hints declared are the ones counted for the plan");
      assert.equal(entry, declarations(p!) + part("hints") + part("map fixes"), `the entry counted ${entry}; the content module: ${counted}`);
      // (and against one limit: the running Longshot's)
      assert.ok(counted.includes(`of Longshot's ${most}:`), `the entry's limit ${most}; the content module: ${counted}`);
      assert.equal(texts(game, "content: 45 hint texts declared (40 stone lines), 2 languages; the stones talk without the Mask of Truth").length, 1,
        texts(game, "content:").join(" | "));
    },
  },

  // The texts' reads (stones.ts pool): read.text of a file read once already answers at once, so in the game all 720 reads'
  // continuations ran in one frame (w2b6, seed 6161: 50.2 ms, over Longshot's limit of 50). Each job here answers at once and takes
  // 1 ms of a made clock: no frame's share may pass POOL_SLICE_MS by more than one job, and every job is done.
  "the texts' reads: no frame's share of them over POOL_SLICE_MS, however many answer at once": {
    fake: true, run: async (_game, assert) => {
      let clock = 0, slice = 0, most = 0, frames = 0;
      const wait = async (): Promise<void> => { frames++; most = Math.max(most, slice); slice = 0; };
      const jobs = Array.from({ length: 720 }, (_, k) => async () => { clock += 1; slice += 1; return k; });
      const out = await pool(jobs, wait, { now: false }, () => clock);
      most = Math.max(most, slice);
      assert.deepEqual(out, jobs.map((_, k) => k));
      assert.ok(most <= POOL_SLICE_MS + 1, `a frame's share ${most} ms`);   // (+ the job that crossed it)
      assert.ok(frames >= Math.floor(720 / (POOL_SLICE_MS + 1)), `${frames} frames`);
      log.info(`[measure] 720 reads at 1 ms each: ${frames} frames, the most in one ${most} ms`);
      // The game's clock as w2b7 found it: still within a frame (it moves only when the frame ends), so a slice by time
      // never ends there (w2b7, seed 6161: 50.2 ms in one frame with the 8 ms time slice). Each frame may start at
      // most 32 reads, whatever the clock says.
      {
        let still = 0, inFrame = 0, mostReads = 0, stillFrames = 0;
        const frameEnd = async (): Promise<void> => { stillFrames++; still += 16; mostReads = Math.max(mostReads, inFrame); inFrame = 0; };
        const reads = Array.from({ length: 720 }, (_, k) => async () => { inFrame++; return k; });
        const got = await pool(reads, frameEnd, { now: false }, () => still);
        mostReads = Math.max(mostReads, inFrame);
        assert.deepEqual(got, reads.map((_, k) => k));
        log.info(`[measure] 720 reads, the clock still within a frame: ${stillFrames} frames, at most ${mostReads} reads in one`);
        assert.ok(mostReads <= POOL_FRAME_READS, `${mostReads} reads in one frame with the clock still`);
        assert.ok(stillFrames >= Math.floor(720 / POOL_FRAME_READS), `${stillFrames} frames with the clock still`);
      }
      // (nothing is waited for when the quick jobs are no more than a frame's reads)
      let quick = 0;
      await pool(Array.from({ length: POOL_FRAME_READS }, () => async () => 0), async () => { quick++; }, { now: false }, () => 0);
      assert.equal(quick, 0);
    },
  },

  // A seed's make is the entry's own work over many frames: Longshot faults a mod whose script runs over 50 ms of CPU in
  // one frame, and play stays held (w2b6, seed 6161 with stage B's pins: a 50.2 ms continuation before "texts:"). Each
  // frame of the make by the mod's own script time in it (game.scriptTime: the processor time Longshot's budget counts,
  // the collector's too; not the wall time, which has the fake game's own work and whatever else the PC does in it), for
  // the seed that faulted and others, with lines in every language the game has; none may take MAKE_SLICE_MS.
  "the seed's make: no frame of it takes MAKE_SLICE_MS (seed 6161 with stage B's pins, and others), every language's lines": {
    fake: true, timeout: 600000, run: async (game, assert) => {
      rowsOpen(game);
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const labels = (world as { stoneLabels?: string[] }).stoneLabels ?? [];
      // (a line as long as the game's: some 150 characters with its tags)
      const long = (l: string, x: string): string => `${madeLine(l, x)} ${"and more of the stone's words ".repeat(4)}`;
      const longHouse = (l: string, x: string): string => `${madeHouse(l, x)} ${"and more of the man's words ".repeat(4)}`;
      game.contentData({ placements: { [MAP_A]: CHESTS }, maps: { [MAP_A]: "TestMapA" },
        texts: Object.fromEntries(LANGUAGES.map((l) => [l, {
          [STONE_FILE]: Object.fromEntries(labels.map((x) => [x, long(l, x)])),
          [HOUSE_FILE]: Object.fromEntries(HOUSE_LABELS.map((x) => [x, longHouse(l, x)])) }])) });
      game.romfs.add(FLAG_FILE, madeFlags());
      game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
      addRefGame(game);   // (the real maker's world: read by the entry from the game's files, here the reference world's)
      game.setSetting("maps", MAP_A);
      referencePool(game);
      game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
      game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
      game.setSetting("standIn", false);
      game.setSetting("trust", true);
      game.setSetting("pins", MAKE_PINS);
      // (a making of every seed: each one's busiest frame. The one before a seed is always another seed's, the last run's
      //  last before the first: each is made anew in every run)
      let started = false;
      const at: Record<string, string> = {};
      const makeAll = async (): Promise<Record<string, number>> => {
        const busiest: Record<string, number> = {};
        for (const seed of MAKE_SEEDS) {
          game.setSetting("seed", seed);
          if (started) { game.fresh(); rowsOpen(game); } else { await game.start(); started = true; }
          game.romfs.add(FLAG_FILE, madeFlags());
          game.romfs.add("Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", raceFlow()); addLessonFlows(game);
          addRefGame(game);
          game.enterMap(MAP_A);
          const n0 = game.logs.length;
          let last = "(the start)", most = 0, frames = 0, answered = false;
          for (; frames < 6000; frames++) {
            const from = game.scriptTime.frames.length;
            await game.frames(1);
            const own = game.scriptTime.frames.slice(from), ms = own[0];
            assert.equal(own.length, 1, `seed ${seed}: frame ${frames}: ${own.length} script times for one frame`);
            const lines = game.logs.slice(n0), said = lines.map((l) => l.text);
            // (this frame's own lines: a new game's frames count from 1, and its log keeps the lines of the frames before)
            const now = lines.filter((l) => l.frame === game.frame).map((l) => l.text);
            // (the frames measured are the entry's after the seed maker's answer, the texts' and the plan's steps: the
            //  worker runs in the fake game's frame, on a thread of its own in the game; and since runtime-world the
            //  world is read and sent to it first, frames before the answer, the start's and the worker's, are not these)
            const counted = answered;
            answered ||= said.some((t) => /^seed job: .*stopped/.test(t));
            const step = `after "${last.slice(0, 60)}", in it ${now.length ? `"${now.map((t) => t.slice(0, 60)).join('", "')}"` : "no line"}`;
            if (counted && ms > most) { most = ms; at[seed] = `${ms.toFixed(2)} ms: ${step}`; }
            if (counted && ms >= MAKE_SLICE_MS) log.info(`[measure] seed ${seed}: frame ${frames} took ${ms.toFixed(2)} ms of script, ${step}`);
            last = now[now.length - 1] ?? last;
            if (said.some((t) => /^(new seed:|no seed:)/.test(t))) break;
          }
          const done = game.logs.slice(n0).map((l) => l.text).find((t) => /^(new seed:|no seed:)/.test(t)) ?? "none";
          log.info(`[measure] seed ${seed}: ${frames} frames, the longest ${at[seed]}; ${done.slice(0, 120)}`);
          assert.ok(done.startsWith("new seed:"), `seed ${seed}: ${done}`);
          assert.ok(answered && most > 0, `seed ${seed}: no "seed job: ... stopped" line, or no script time after it: no frame was measured`);
          busiest[seed] = most;
        }
        return busiest;
      };
      // (a busy PC adds to a thread's processor time too, by its shared caches and cores: the limit is asked of the least
      //  of up to three makings of the same seed, test/least.ts)
      const { cost } = await leastOf("the seeds' busiest frames (ms of script)", Object.fromEntries(MAKE_SEEDS.map((x) => [x, MAKE_SLICE_MS])), makeAll);
      // ("[clock] " starts the message of an assertion on this PC's clock: tools/clock_tests.json, the gate's one rerun)
      for (const seed of MAKE_SEEDS) log.info(`[clock] seed ${seed}: the longest frame ${cost[seed].toFixed(2)} ms of script (limit ${MAKE_SLICE_MS})`);
      for (const seed of MAKE_SEEDS) assert.ok(cost[seed] < MAKE_SLICE_MS, `[clock] seed ${seed}: a frame of ${cost[seed].toFixed(2)} ms of script in every making, the last's ${at[seed]}`);
    },
  },

  // The real game, with main.test.ts's game test (one start a run): start 1 reads every language's lines into the plan
  // ("texts:"); start 2, the seed in force, reads each declared label back and the served stones' flow ("check texts").
  "real game: the hints' texts read (start 1) or each as the seed says, and the stones' flow patched (start 2)": {
    game: true, timeout: 3600, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      if (game.logs.some((l) => l.text.startsWith("check:"))) {
        await game.waitFor(() => texts(game, "check texts: the stones' flow").length > 0, 1800);
        for (const l of game.logs) if (/^(content: \d+ hint|check texts)/.test(l.text)) log.info(`[game] ${l.text}`);
        assert.match(texts(game, "check texts: ")[0] ?? "", /^check texts: (\d+) of \1 as the seed says/);
        assert.equal(texts(game, "check texts: the stones' flow has the mod's check").length, 1);
      } else {
        for (const l of game.logs) if (/^(texts:|new seed:|no seed:)/.test(l.text)) log.info(`[game] ${l.text}`);
        // (the packing's own lines come before it: w2b9)
        assert.match(texts(game, "texts: ").find((l) => /^texts: \d+ stone lines/.test(l)) ?? "", /^texts: 40 stone lines and 5 house lines in 16 languages .* 0 not read/);
      }
    },
  },
} satisfies Tests;
