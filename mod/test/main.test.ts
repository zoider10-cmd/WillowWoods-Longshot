// Way 2 first cut's tests. Fake game: made-up maps, chests, components and a made-up flag list (no game data); the
// content module's half needs Longshot's modtool with fix/fake-game-content-settings (9be66639: the content module
// reads settings and runs again at game.fresh()). Real game (`mod test --game`): one start a run, which either makes
// the seed (and stops play) or finds it in force; two runs in a row are the restart loop.

import type { Assert, FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import { MOD_ID, chosenSettings, numericOption, cutSettings, settingsStamp, savedSettings, nextSeedDefaults, encodeOptions, seedSummary } from "../src/fixed.ts";
import { LESSONS } from "../src/lessonEvents.ts";
import { ALWAYS_EXP, ALWAYS_FLAG, MASK_EXPS, MASK_TRADE, findFlags, flagHash, formulaOps, formulaSets, murmur3, startBools, startInts } from "../src/flags.ts";
import { GIFTS, giftHash, giftRules, giftsFor } from "../src/gifts.ts";
import { lessonAt } from "../src/songs.ts";
import { giveFor } from "../src/families.ts";
import { NEW_PLACEMENT, standIn, workerFile } from "../src/maker.ts";
import { ask, seedJob, setFrameWait } from "../src/seedjobs.ts";
import { addTestPouch, addRefGame, keepRefWorld, refLessonFlags, refWorld as world } from "./worldref.ts";
import { WORLD_KEY, sendWorld, worldPartKey } from "../src/worldstore.ts";
import { joinWorld, type WorldHead } from "../src/worldparts.ts";
import type { WorldFile } from "../src/port/pipeline/src/front.ts";
import { compareWorlds, diffText } from "./worldcmp.ts";
import { fixLine, fixProblems } from "./fixlines.ts";
import tables from "../data/tables.json" with { type: "json" };
import { GIFTS_OUT, fnv1a } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, lockSeedParts, chestsOf, copyComponents, copyOptions, declarations, fromParts, giftsOf, toParts, type Plan } from "../src/plan.ts";
import { flagList } from "./byml.ts";
import PREPARED from "../data/fixes.json" with { type: "json" };
import FIXES_TYPED from "../data/fixes_typed.json" with { type: "json" };
import type { RowOp } from "../src/rowcheck.ts";
import { HOOK_PRIZE, RACE_ON, modWord, raceOps, racePrize, raceQuestions, type RaceInfo } from "../src/race.ts";
import { raceInfo } from "../src/pipe.ts";

export const MAP_A = "TestMapA_Child";
export const MAP_B = "TestMapB_Adult";
const GIFT_MAP = "KakarikoVillage_Child";   // (a gift folder of the seed maker's table; its placement made up)
const FLAG_FILE = "GameData/GameDataList.Product.110.byml.zs";
const SWORD = "Weapon_Sword_Master";

const fileOf = (map: string): string => `Banc/${map.split("_")[0]}/${map}_Dynamic.bcett.byml.zs`;
const A = [
  { id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" } },
  { id: "00000000000000a2", actor: "Obj_TBox_Test", params: { Drop__DropActor: SWORD } },
  { id: "00000000000000a3", actor: "Obj_TestPot", params: { Drop__DropActor: "Item_TestPotItem" } },   // not a chest
  { id: "00000000000000a4", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestTwo" } },
  { id: "00000000000000a5", actor: "Obj_TestSign", params: { Text: "hello" } },
];
const B = [
  { id: "00000000000000b1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestThree" } },
  { id: "00000000000000b2", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestFour" } },
];
const G = [{ id: "00000000000000c1", actor: "Obj_TestPot", params: { Drop__DropActor: "Item_TestPotItem" } }];

const S = cutSettings();
/** (the fake game's placements carry the file only when the test gives it) */
const withFile = <T extends object>(map: string, ps: readonly T[]) => ps.map((p) => ({ ...p, file: fileOf(map) }));

/** A made-up flag list holding every flag the cut starts a new game with (all false, rupees 0), and some others. */
const restartFlags = () => madeFlags({ ...S, rando_open_door: 1 });
function madeFlags(settings = S): Uint8Array {
  const bools = Object.keys(startBools(settings)).map((n) => ({ hash: flagHash(n), value: 0 }));
  const extra = [1, 2, 3].map((k) => ({ hash: murmur3(`Test_Flag_${k}`), value: 1 }));
  const ints = Object.keys(startInts(settings)).map((n) => ({ hash: flagHash(n), value: 0 }));
  // (the formulas and the enum Python's flag block changes, made up in their shapes: the game's own steps not known here)
  const always = { hash: murmur3(ALWAYS_FLAG), value: 0 };
  const exps = [{ hash: murmur3("Test_Exp"), steps: [[0, 7]] }, { hash: murmur3(ALWAYS_EXP), steps: [[12, 99], [2, murmur3("Ready")]] },
    ...MASK_EXPS.map((m, k) => ({ hash: murmur3(m), steps: [[10, k], [0, 1], [5], [3], [0, 100 + k]] }))];
  const enums = [{ hash: murmur3("Test_Enum"), value: 1, values: [1, 2] },
    { hash: MASK_TRADE, value: murmur3("NotReady"), values: [murmur3("NotReady"), murmur3("Ready"), murmur3("Complete")] }];
  if (settings.rando_letter === 2) enums.push({ hash: flagHash("Step_Get_StoneOfFire"),
    value: flagHash("Ready"), values: [flagHash("Ready"), flagHash("DeathMtTrailIn")] });
  // (and the lesson names' flags of this PC's reference world: the entry reads them from the list, src/worldread.ts)
  return flagList([...extra, always, ...bools, ...refLessonFlags()], [{ hash: murmur3("Test_Int"), value: 3 }, ...ints], exps, enums);
}

export const texts = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

/** A made-up event flow (not the game's): one flowchart of five events, question 0 asking for the Hookshot (cases 0
 *  and 1), question 1 for the Longshot (case 0 alone), two actions, and question 4 for the Longshot whose "no" is
 *  question 0 (a question's case going to an earlier question, as the race's own flow has); the layout src/race.ts
 *  and Longshot's evfl.rs read. */
export function raceFlow(questions: string[] = []): Uint8Array {
  const b = new Uint8Array(0x400), v = new DataView(b.buffer);
  let top = 0x88 + 0x28 * 5;
  const put = (n: number): number => { const at = top; top = (top + n + 7) & ~7; return at; };
  const str = (t: string): number => { const at = put(2 + t.length + 1); v.setUint16(at, t.length, true); for (let i = 0; i < t.length; i++) b[at + 2 + i] = t.charCodeAt(i); return at; };
  const p64 = (at: number, x: number): void => v.setBigUint64(at, BigInt(x), true);
  b.set([..."BFEVFL"].map((c) => c.charCodeAt(0)));
  v.setUint16(0x08, 0x300, true);
  v.setUint16(0x20, 1, true);
  p64(0x28, 0x40); p64(0x40, 0x48);
  b.set([..."EVFL"].map((c) => c.charCodeAt(0)), 0x48);
  v.setUint16(0x48 + 0x10, 1, true); v.setUint16(0x48 + 0x16, 5, true); p64(0x48 + 0x30, 0x88);
  const ev = (i: number, name: string, kind: number, asks: string | null, cases: [number, number][]): void => {
    const e = 0x88 + 0x28 * i;
    p64(e, str(name)); b[e + 8] = kind; v.setUint16(e + 0x0a, cases.length, true);
    if (asks) {
      const item = put(0x18); b[item] = 5; v.setUint16(item + 2, 1, true); p64(item + 0x10, str(asks));
      const params = put(0x18); b[params] = 1; v.setUint16(params + 2, 1, true); p64(params + 0x10, item);
      p64(e + 0x10, params);
    }
    if (cases.length) {
      const c = put(8 * cases.length);
      cases.forEach(([value, to], k) => { v.setUint32(c + 8 * k, value, true); v.setUint16(c + 8 * k + 4, to, true); });
      p64(e + 0x18, c);
    }
  };
  ev(0, questions[0] ?? "Event0", 1, "Item_Hookshot", [[0, 2], [1, 3]]);
  ev(1, questions[1] ?? "Event1", 1, "Item_Longshot", [[0, 2]]);
  ev(2, "Event2", 0, null, []);
  ev(3, "Event3", 0, null, []);
  ev(4, questions[2] ?? "Event4", 1, "Item_Longshot", [[0, 2], [1, 0]]);
  return b.slice(0, top);
}
const RACE_FLOW = "Event/EventFlow/MiniGame_DampeRace.bfevfl.zs";

/** The tables' rows the typed fixes set (data/fixes_typed.json's `rows`), as the game serves them with the patch: so
 *  that read.row answers the read-back (the fake game holds no table of its own) */
function fixedRows(): Record<string, { __RowId: string; [field: string]: unknown }[]> {
  const out: Record<string, { __RowId: string; [field: string]: unknown }[]> = {};
  for (const t of ((FIXES_TYPED ?? []) as { target: string; rows?: RowOp[] }[]).filter((x) => x.rows)) {
    const table = /^RSDB\/(\w+)\./.exec(t.target)![1];
    const rows = new Map<string, { __RowId: string; [field: string]: unknown }>();
    for (const op of t.rows!) {
      if (op.op === "remove") continue;   // (a row put back whole: its add follows)
      if (op.op === "add" && op.from && !rows.has(op.from)) rows.set(op.from, { __RowId: op.from });   // (the row copied: read back too)
      const fields = op.op === "set" ? { [op.path]: op.value } : (op.set ?? op.value ?? {});   // (an add's set paths are its fields, top level)
      rows.set(op.key, { ...(rows.get(op.key) ?? { __RowId: op.key }), ...fields });
    }
    out[table] = [...rows.values()];
  }
  return out;
}

export function referencePool(game: FakeGame): void {
  // These tests use the reference pool S, independent of fresh Custom choices.
  game.setSetting("scrubs", 0);
  game.setSetting("doorOfTime", 2);
  game.setSetting("shopPrices", 0);
  game.setSetting("goldSkulltulas", 3);
  for (const id of ["shuffleMasterSword", "openDeku", "castleGuards", "skulltulasByDay", "soilWithoutBugs",
    "shuffleSwordShield", "everyShelf", "shuffleQuests", "shuffleLightArrows", "shuffleHearts", "skipOpening",
    "fastPush", "fastCrawl", "fastSkullKid", "anyFish", "archeryWins", "houseHints", "startRupees", "freeScarecrow"])
    game.setSetting(id, true);
}

export function setUp(game: FakeGame, seed: number, reference = true): void {
  game.contentData({
    placements: { [MAP_A]: withFile(MAP_A, A), [MAP_B]: withFile(MAP_B, B), [GIFT_MAP]: withFile(GIFT_MAP, G) },
    maps: { [MAP_A]: "TestMapA", [MAP_B]: "TestMapB", [GIFT_MAP]: "KakarikoVillage" },
    components: { Item_Sword_Biggoron: { PouchContent: { ActorName: "Weapon_Sword_Biggoron", Count: 1 },
      ActorName: { Name: "Weapon_Sword_Biggoron_Name" } },
      Item_Melody_SunSong: { PouchContent: { ActorName: "Item_Melody_SunSong" }, AS: { Name: "Item" } },
      Obj_Token_Gold: { AS: { Name: "Token" }, ASInfo: { Name: "Token" }, Animation: { Name: "Token" } } },
    tables: fixedRows(),
  });
  game.romfs.add(FLAG_FILE, restartFlags());
  game.romfs.add(RACE_FLOW, raceFlow());
  addRefGame(game);   // (the real maker's world: read by the entry from the game's files, here the reference world's)
  game.setSetting("maps", `${MAP_A},${MAP_B}`);
  game.setSetting("seed", seed);
  game.setSetting("standIn", true);
  if (reference) referencePool(game);
  game.setSetting("trust", true);
}

export function plan(game: FakeGame) {
  const parts: string[] = [];
  for (let k = 0; k < PARTS; k++) parts.push(String(game.setting(`plan${k}`) ?? ""));
  return fromParts(parts);
}

/** A seed number whose stand-in seed moves the sword into another chest (so a copy is made). */
function swordSeed(): number {
  const chests = [...A, ...B].filter((p) => p.actor.startsWith("Obj_TBox")).map((p) => ({ id: p.id, actor: p.actor, item: p.params.Drop__DropActor! }));
  for (let s = 1; s < 500; s++) {
    const r = new Map(standIn({ seed: s, settings: S, chests, gifts: giftsFor(S).map((g) => ({ key: g.key, item: g.item })) }).gives);
    if (chests.some((c) => c.item !== SWORD && r.get(c.id) === SWORD)) return s;
  }
  throw new Error("no seed puts the sword in a chest");
}

/** makeSeed's own gives for the cut's settings, asked of a worker of the test's own (placement 65's tables are the worker's
 *  alone: beside them in the test's context, a mod's 64 MB would not hold the Checks page's remake test) */
async function workerGives(seed: number, placement: number): Promise<[string, string][]> {
  // (a seed job, src/seedjobs.ts: after any other of the test's, its worker stopped once answered)
  keepRefWorld();
  return seedJob(workerFile(placement), async (w) => {
    await sendWorld(w);
    const r = await ask(w, { seed, settings: cutSettings(), placement, standIn: false, chests: [], gifts: [], budgetMs: 9000 });
    if (r.error || r.slow) throw new Error(`the worker: ${String(r.error ?? "slow")}`);
    return r.gives as [string, string][];
  });
}

async function makeSeed(game: FakeGame, seed: number): Promise<void> {
  setUp(game, seed);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
  for (const l of texts(game, "new seed:")) log.info(`[measure] ${l}`);
}

/** A fault in the make step (the tests-only setting makeFault): thrown, or a job cut (it never settles: the watch's
 *  quiet time, 2 s of the clock, ends it). Either way no seed, "no seed:" logged and the player told; then the make step
 *  is over: another seed number is made. */
async function makeFaultTest(game: FakeGame, assert: Assert, fault: "throw" | "stall"): Promise<void> {
  setUp(game, fault === "throw" ? 41 : 42);
  game.setSetting("makeFault", fault);
  await game.start();
  game.enterMap(MAP_A);
  // (held while it is made, as always)
  await game.waitFor(() => texts(game, "play held: the seed is being made").length > 0, 600);
  // (frames of the fake game run faster than the clock: stepped until the clock says)
  for (const t0 = Date.now(); Date.now() - t0 < 20000 && !texts(game, "no seed:").length;) await game.frames(5);
  const why = texts(game, "no seed:");
  log.info(`[measure] ${fault}: ${why.join("; ")}`);
  assert.equal(why.length, 1, why.join("; "));
  assert.match(why[0], fault === "throw" ? /a fault in the make step/ : /the seed maker stopped: nothing moved for 2 s/);
  assert.equal(texts(game, "told the player: No seed was made:").length, 1, "the player told");
  assert.equal(texts(game, "new seed:").length, 0);
  assert.notEqual(plan(game)?.seed, fault === "throw" ? 41 : 42, "nothing stored");
  // (the make step ended, not still busy: another seed number is made, and asks for the restart)
  game.setSetting("makeFault", "");
  game.setSetting("seed", 50);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 1, 3000);
  assert.equal(texts(game, "new seed:").length, 1, texts(game, "no seed:").join("; "));
  assert.equal(plan(game)!.seed, 50);
  await game.waitFor(() => texts(game, "play stopped: restart needed").length > 0, 600);
}

export default {
  "Saved event flags stay off without a seed even with the menu enabled": {
    fake: true, run: async (game, assert) => {
      game.setSetting("castleGuards", true);
      await game.start();
      assert.equal(game.content?.error ?? null, null);
      type Decl = { kind: string; def: { id: string; kind: string; default?: boolean } };
      const content = game.content?.plan as { decls: Decl[] };
      for (const id of ["CastleGuards", "ReplaceKokiriSword", "ShuffleShops", "SkipOpening",
        "AnyFish", "FastSkullKid", "ArcheryWins"]) {
        const flags = content.decls.filter(d => d.kind === "flag" && d.def.id === id);
        assert.equal(flags.length, 1, id);
        assert.equal(flags[0].def.kind, "bool");
        assert.equal(flags[0].def.default, false, id + " without a seed");
      }
    },
  },
  "Saved event flags follow the seed and the sword chest on restart": {
    fake: true, run: async (game, assert) => {
      for (const on of [0, 1]) {
        const rules = { ...nextSeedDefaults(), rando_castle_guards: on, rando_sword_shield: 1,
          rando_shops: 1 - on, rando_skip_intro: on, rando_any_fish: 1 - on,
          rando_skull_kid_fast: on, rando_archery_wins: 1 - on };
        const pb = new PlanBuilder(7036, settingsStamp(rules), "saved events");
        pb.pl = NEW_PLACEMENT;
        pb.options = encodeOptions(rules);
        pb.chest("Banc/Test/Test_Child_Dynamic.bcett.byml.zs", "0000000000000001",
          on ? "Item_Rupee_Green" : "Item_Sword_Kokiri", "Item_Sword_Kokiri");
        const parts = toParts(pb.build());
        if (on) game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
        game.setSetting("castleGuards", !on);
        if (on) await game.frames(1);
        else await game.start();
        game.enterMap(MAP_A);
        assert.equal(game.content?.error ?? null, null);
        // Read the content declaration itself. The fake save does not populate these defaults.
        type Decl = { kind: string; def: { id: string; kind: string; default?: boolean } };
        const plan = game.content?.plan as { decls: Decl[] };
        for (const [id, expected] of Object.entries({ CastleGuards: on, ReplaceKokiriSword: on,
          ShuffleShops: 1 - on, SkipOpening: on, AnyFish: 1 - on, FastSkullKid: on, ArcheryWins: 1 - on })) {
          const flags = plan.decls.filter(d => d.kind === "flag" && d.def.id === id);
          assert.equal(flags.length, 1, id);
          assert.equal(flags[0].def.kind, "bool");
          assert.equal(flags[0].def.default, !!expected, id + " saved default");
        }
      }
    },
  },
  "pure: hashes as Python's, flag positions, the hand-over's parts, gift rules": {
    fake: true, run: async (_game, assert) => {
      // the cut's gifts: no two of one old item in one folder (GIFTS_OUT keeps the second of each pair out)
      const every = new Map(giftsFor(S).map((g) => [g.key, "Item_X"] as const));
      for (const folder of new Set(GIFTS.map((g) => g.area))) assert.deepEqual(giftRules(folder, every).conflicts, [], folder);
      assert.ok(giftRules("KakarikoVillage", new Map(GIFTS.map((g) => [g.key, "Item_X"] as const))).conflicts.length > 0);   // (without GIFTS_OUT: a clash)
      assert.equal(murmur3("hello"), 0x248bfa47);
      assert.equal(murmur3(""), 0);
      assert.equal(murmur3("abc"), 0xb3dd93fa);
      assert.equal(murmur3("HyruleField_ArriveEntrance"), 0x804aec99);
      assert.equal(murmur3("KokiriForest_Npc_Kokiri_007_Child_Blocker_00"), 0xe5dc5674);
      assert.equal(giftHash("darunia"), "f1f70000320def7c");
      assert.equal(giftHash("roof_man"), "f1f700001cf41bd4");
      const list = madeFlags().buffer as ArrayBuffer;
      const at = findFlags(list, "Bool", ["HyruleField_ArriveEntrance", "#7be57cb0"]);
      assert.ok(at.every((f) => f.index >= 3 && f.now === 0));
      assert.deepEqual(findFlags(list, "Int", ["PlayerStatus.CurrentRupee"]).map((f) => [f.index, f.now]), [[1, 0]]);
      assert.throws(() => findFlags(list, "Bool", ["No_Such_Flag"]));
      // positions, exactly: the made-up list has 3 others and ALWAYS_FLAG before the cut's flags, in startBools' order
      assert.deepEqual(findFlags(list, "Bool", Object.keys(startBools(S))).map((f) => f.index), Object.keys(startBools(S)).map((_, k) => 4 + k));
      // the formulas and the enum (always_exp, masks_open, enum_default): made as Python makes them
      const always = [[0, murmur3(ALWAYS_FLAG)], [0, murmur3(ALWAYS_FLAG)], [5], [4]];
      const fx = formulaSets(list);
      assert.deepEqual(fx.f, [[1, always], ...MASK_EXPS.map((_, k) => [2 + k, [...always, [0, 1], [5], [3], [0, 100 + k]]])]);
      assert.deepEqual(fx.e, [[1, murmur3("Complete")]]);
      const ops = formulaOps(fx.f, fx.e) as { op: string; path: string; value: unknown; type?: string }[];
      assert.deepEqual(ops.slice(0, 4), [{ op: "set", path: "Data/BoolExp/1/Values", value: [] }, { op: "add", path: "Data/BoolExp/1/Values/-", value: [] },
        { op: "add", path: "Data/BoolExp/1/Values/0/-", value: 0, type: "uint64" }, { op: "add", path: "Data/BoolExp/1/Values/0/-", value: murmur3(ALWAYS_FLAG), type: "uint64" }]);
      assert.deepEqual(ops[ops.length - 1], { op: "set", path: "Data/Enum/1/DefaultValue", value: murmur3("Complete") });
      // the hand-over: a plan of ~300 chests in parts, joined back; a part of another plan is never joined
      const pb = new PlanBuilder(7, settingsStamp(S), "test");
      for (let i = 0; i < 300; i++) pb.chest(`Banc/M${i % 30}/M${i % 30}_Child_Dynamic.bcett.byml.zs`, i.toString(16).padStart(16, "0"), `Item_T${i % 40}`, `Item_T${(i + 1) % 40}`);
      for (const g of GIFTS) pb.gift(g.key, "Item_T1");
      const p = pb.build();
      const parts = toParts(p);
      log.info(`[measure] a plan of 300 chests and ${GIFTS.length} gifts: ${JSON.stringify(p).length} bytes, ${parts.filter(Boolean).length} parts`);
      assert.deepEqual(fromParts(parts), p);
      const other = toParts({ ...p, seed: 8 });
      assert.equal(fromParts([parts[0], other[1], ...parts.slice(2)]), null);
      assert.equal(fromParts(parts.map(() => "")), null);
      assert.equal(chestsOf(p).length, 300);
      // two gifts of one item in one folder: the first wins, the other is named
      const items = new Map([["roof_man", "Item_X"], ["skulltula_house_50", "Item_Y"], ["cucco_lady", "Item_Bottle"]]);
      const r = giftRules("KakarikoVillage", items);
      assert.deepEqual(r.rules.map((x) => [x.key, x.gives, x.item]), [["skulltula_house_50", "Obj_Heart_Piece", "Item_Y"]]);
      assert.equal(r.conflicts.length, 1);
      // the stand-in: same seed, same seed; every item kept once
      const chests = [{ id: "a", actor: "Obj_TBox_T", item: "I1" }, { id: "b", actor: "Obj_TBox_T", item: "I2" }, { id: "c", actor: "Obj_Pot", item: "I9" }];
      const req = { seed: 3, settings: S, chests, gifts: [{ key: "darunia", item: "I3" }] };
      assert.deepEqual(standIn(req), standIn(req));
      assert.deepEqual(standIn(req).gives.map((g) => g[1]).sort(), ["I1", "I2", "I3"]);
    },
  },

  "pure: Free Scarecrow's Song: Pierre at each of his 16 spots in a new game (the logic counts on him with an ocarina and a Hookshot)": {
    fake: true, run: async (_game, assert) => {
      // (the spots' flags, as Longshot's flag-names.tsv names them: each the Presence of a spot's Npc_Pierre_CallOcarina)
      const spots = ["DEATH_MOUNTAIN_CRATER_01", "DEATH_MOUNTAIN_CRATER_02", "DODONGO_CAVERN_01", "FIRE_TEMPLE_01",
        "FOREST_TEMPLE_01", "GERUDO_FORTRESS_01", "GERUDO_TRAINING_GROUND_01", "LAKE_HYLIA_01", "LAKE_HYLIA_02",
        "LAKE_HYLIA_03", "SACRED_FOREST_MEADOW_01", "SHADOW_TEMPLE_01", "SHADOW_TEMPLE_02", "SPIRIT_TEMPLE_01",
        "WATER_TEMPLE_01", "ZORA_FOUNTAIN_01"].map((s) => `Appear_SCARECROW_${s}`);
      assert.equal(S.rando_free_scarecrow, 1);
      const on = startBools(S);
      assert.deepEqual(spots.filter((f) => on[f] !== true), [], "a spot without Pierre");
      const off = startBools({ ...S, rando_free_scarecrow: 0 });
      assert.deepEqual(Object.keys(off).filter((f) => f.startsWith("Appear_SCARECROW_")), [], "Pierre placed with the setting off");
      // (found in the list and set by the content module's patch, as every starting flag is)
      const list = madeFlags().buffer as ArrayBuffer;
      assert.deepEqual(findFlags(list, "Bool", spots).map((f) => f.name), spots);
    },
  },
  "pure: Closed frees the clock without pre-completing the meeting, lesson, escape or moat (bug 58)": {
    fake: true, run: async (_game, assert) => {
      // (the game holds the clock at 15:00 until HavePlayedEvent.Dm_HrlField_0020; Willow Woods lifted it with a code
      // patch, willow-woods-clock; OotrR's time_always_passes sets the flag. What else reads it: flags.ts CLOCK_FREE)
      const on = startBools(S);
      assert.equal(on["HavePlayedEvent.Dm_HrlField_0020"], true);
      assert.equal(on["HyruleField_ArriveEntrance"], true, "FIELD_CLOCK kept");
      assert.equal(murmur3("HavePlayedEvent.Dm_HrlField_0020"), 0x53efe6f6);   // (as the game's flag list names it)
      // (every seed's settings: not tied to one)
      for (const rando_skip_cutscenes of [0, 1]) {
        const closed = startBools({ ...S, rando_open_door: 0, rando_skip_cutscenes });
        assert.equal(closed["HavePlayedEvent.Dm_HrlField_0020"], true, "Closed must allow night before Impa");
        for (const scene of ["HrlCastle_0000", "HrlCastle_0020", "HrlCastle_0050", "TimeTemple_0000", "TimeTemple_0065",
          "HrlField_0060", "MelodyGet_Zelda", "MelodyGet_Time", "TimeTemple_0010"])
          assert.ok(!closed["HavePlayedEvent.Dm_" + scene], scene);
        for (const rando_open_door of [1, 2])
          assert.equal(startBools({ ...S, rando_open_door, rando_skip_cutscenes })["HavePlayedEvent.Dm_HrlField_0020"], true);
      }
      const list = madeFlags().buffer as ArrayBuffer;
      assert.deepEqual(findFlags(list, "Bool", ["HavePlayedEvent.Dm_HrlField_0020"]).map((f) => f.name), ["HavePlayedEvent.Dm_HrlField_0020"]);
    },
  },
  "Dampe's race: the prize's flag as Python's race_words, and the flow patch's checks before each question": {
    fake: true, run: async (_game, assert) => {
      const race: RaceInfo = { chest: "de9e", flow: "Event/EventFlow/F.bfevfl.zs", asks: ["Item_Hookshot", "Item_Longshot"], hook: "Item_Hookshot",
        named: [["Item_HeavyBoot", "Armor_Adult_HeavyBoot"]] };
      assert.deepEqual(racePrize(race, new Map()), { flag: HOOK_PRIZE, changed: false });
      assert.deepEqual(racePrize(race, new Map([["de9e", "Item_Hookshot"]])), { flag: "IsGet.Item_Hookshot", changed: false });
      assert.deepEqual(racePrize(race, new Map([["de9e", "Item_HeavyBoot"]])), { flag: "IsGet.Armor_Adult_HeavyBoot", changed: true });
      assert.deepEqual(racePrize(race, new Map([["de9e", "Item_Bomb"]])), { flag: "IsGet.Item_Bomb", changed: true });
      assert.equal(modWord("wollie/willow-woods").length, 9);
      const ops = raceOps({ f: "IsGet.Item_Bomb", flow: race.flow, q: [["Event39", "Event40", "Event41"], ["Event108", "Event109", null]] }, "Mx.RaceOn") as Record<string, unknown>[];
      // a question with a "no": the prize's check (yes), then RaceOn's (no); with none: RaceOn's goes to an action that ends there
      assert.deepEqual(ops.map((o) => `${o.op} ${o.id} ${o.before ?? ""} ${o.flag ?? ""} ${o.then ?? ""}`.trim()), [
        "branch QEvent39 Event39 IsGet.Item_Bomb Event40", `branch NEvent39 Event39 :${RACE_ON} Event41`,
        "branch QEvent108 Event108 IsGet.Item_Bomb Event109", "action DEvent108", `branch NEvent108 Event108 :${RACE_ON} DEvent108`]);
      assert.deepEqual((ops[3] as { params: unknown }).params, { GameDataName: "Mx.RaceOn", Index: -1, Value: true });
      assert.equal((ops[3] as { next?: unknown }).next, undefined);
      // the questions found in a flow (a made-up one): yes and no by their cases; one with no "no"; this mod's own
      // checks before a question read back as the question's own targets
      const found = raceQuestions(raceFlow().buffer as ArrayBuffer, race.asks, "wollie/willow-woods");
      assert.deepEqual(found.q, [["Event0", "Event2", "Event3"], ["Event1", "Event2", null], ["Event4", "Event2", "Event0"]]);
      // a "no" at an earlier question goes to that question's own check, never the bare question (round 2's
      // Event18 -> Event0): else the prize's check would be skipped
      const routedOps = raceOps({ f: "IsGet.Item_Bomb", flow: race.flow, q: found.q }, "Mx.RaceOn") as Record<string, unknown>[];
      assert.equal(routedOps.find((o) => o.id === "NEvent4")?.then, "QEvent0");
      for (const o of routedOps) if (o.op === "branch") assert.ok(!(o.then === "Event0" || o.then === "Event1" || o.then === "Event4"), `${o.id} goes to a bare question`);
      assert.deepEqual([...found.found].sort(), ["Item_Hookshot", "Item_Longshot"]);
      assert.deepEqual(found.odd, []);
      // the seed maker's consts, as exported (this PC's local data)
      if (tables) {
        const r = raceInfo((tables as { consts: Record<string, unknown> }).consts);
        assert.deepEqual(r.asks, ["Item_Hookshot", "Item_Longshot"]);
        assert.match(r.chest, /^[0-9a-f]{16}$/);
        assert.match(r.flow, /DampeRace\.bfevfl\.zs$/);
      }
    },
  },

  "start 1: no seed; the entry makes one, keeps it in the parts and stops play": {
    fake: true, run: async (game, assert) => {
      const seed = swordSeed();
      await makeSeed(game, seed);
      assert.equal(texts(game, "no seed:").length, 0, texts(game, "no seed:").join("; "));
      assert.equal(game.content?.error, null);
      const p = plan(game);
      assert.ok(p);
      assert.equal(p!.seed, seed);
      assert.equal(p!.mk, "stand-in");
      assert.ok(p!.c.length > 0);
      assert.ok(p!.c.every(([, id]) => !["00000000000000a3", "00000000000000a5"].includes(id)));   // only chests
      assert.equal(p!.g.length, giftsFor(S).length);
      const sword = p!.cp.find((c) => c.item === SWORD);
      assert.ok(sword, "the sword's copy");
      assert.deepEqual(sword!.components, { PouchContent: { ActorName: SWORD }, ActorName: { Name: `${SWORD}_Name` } });
      assert.equal(p!.fl?.t, FLAG_FILE);
      // every starting flag, whatever the list says now (it is the served list: a seed in force has set them)
      assert.equal(p!.fl!.b.length, Object.keys(startBools({ ...S, rando_open_forest: 0 })).length);
      assert.deepEqual(p!.fl!.n.map((x) => x[1]), [200]);
      // (held from the making on: "play held: the seed is being made", then the restart's word)
      await game.waitFor(() => game.paused && texts(game, "play stopped").length > 0, 30);
      assert.deepEqual(texts(game, "play stopped"), ["play stopped: restart needed"]);
      assert.deepEqual(texts(game, "play held: the seed is being made"), ["play held: the seed is being made"]);
    },
  },

  "start 2: the content module declares the seed; the entry keeps it, checks the chests and gives the gifts": {
    fake: true, run: async (game, assert) => {
      await makeSeed(game, swordSeed());
      const stored = plan(game)!;
      game.fresh();
      await game.frames(1);
      const declared = texts(game, "content: seed");
      if (!declared.length) {
        log.info(`[gap] this modtool's fake game did not run the content module again at fresh(): ${texts(game, "content:").join("; ")}`);
        return;
      }
      log.info(`[measure] ${declared[0]}`);
      assert.equal(game.content?.error, null);
      const outs = game.content?.outputs ?? {};
      log.info(`[measure] outputs: ${Object.keys(outs).join(", ")}; problems: ${(game.content?.problems ?? []).join("; ")}`);
      assert.ok(Object.values(game.content?.names ?? {}).some((n) => n.endsWith("_MasterSwordGet")));
      const flagPatch = Object.values(outs).find((o) => typeof o === "object" && o.target === FLAG_FILE);
      assert.ok(flagPatch, "the flag list's patch");
      // its ops: each starting flag's value at its own position in the made-up list, then the formulas and the enum
      const list = restartFlags().buffer as ArrayBuffer;
      const bools = startBools({ ...S, rando_open_forest: 0 }), ints = startInts(S);
      const fx = formulaSets(list);
      const wantOps = [
        ...findFlags(list, "Bool", Object.keys(bools)).map((f) => ({ op: "set", path: `Data/Bool/${f.index}/DefaultValue`, value: bools[f.name] })),
        ...findFlags(list, "Int", Object.keys(ints)).map((f) => ({ op: "set", path: `Data/Int/${f.index}/DefaultValue`, value: ints[f.name] })),
        ...formulaOps(fx.f, fx.e),
      ];
      assert.deepEqual(JSON.parse(JSON.stringify((flagPatch as { ops: unknown[] }).ops)), JSON.parse(JSON.stringify(wantOps)));
      // each chest's change, to its item or its copy (this fake game's read.placements gives the fixture as it is, not
      // with the changes: the entry's check below says so; the real game's run checks it there)
      const sets = new Map<string, unknown>();
      for (const o of Object.values(outs)) {
        if (typeof o !== "object" || !o.target?.startsWith("Banc/")) continue;
        for (const op of (o as { placements?: { hash: string; path?: string; value?: unknown }[] }).placements ?? []) {
          if (op.path === "Dynamic/Drop__DropActor") sets.set(`${o.target}|${op.hash.replace(/^0x/, "")}`, op.value);
        }
      }
      const copyName = Object.values(game.content?.names ?? {}).find((n) => n.endsWith("_MasterSwordGet"));
      for (const c of chestsOf(stored)) assert.equal(sets.get(`${c.file}|${c.id}`), c.item === SWORD ? copyName : c.item);
      // step 6's typed map fixes (data/fixes_typed.json, made on this PC): each op declared with the seed, as made
      const typed = FIXES_TYPED as { target: string; placements: { op: string; hash: string; path?: string; value?: unknown }[] }[] | null;
      if (!typed) log.info("[skip] no data/fixes_typed.json on this PC (tools/make_fixes.py)");
      else {
        const key = (o: { op: string; hash: string; path?: string; value?: unknown }): string =>
          JSON.stringify([o.op, BigInt(o.hash).toString(16), o.path ?? "", o.op === "add" ? (o.value as { Gyaml?: string }).Gyaml : o.value ?? null]);
        const declared = new Map<string, Set<string>>();
        for (const o of Object.values(outs)) {
          if (typeof o !== "object" || !o.target) continue;
          const set = declared.get(o.target) ?? new Set<string>();
          for (const op of (o as { placements?: { op: string; hash: string; path?: string; value?: unknown }[] }).placements ?? []) set.add(key(op));
          declared.set(o.target, set);
        }
        let n = 0;
        for (const t of typed) for (const op of t.placements ?? []) { n++; assert.ok(declared.get(t.target)?.has(key(op)), `${t.target}: ${key(op)} declared`); }
        // (a table's rows, TYPED_ROWS: declared whole, as made)
        for (const t of typed.filter((x) => (x as { rows?: unknown[] }).rows)) {
          const o = Object.values(outs).find((x) => typeof x === "object" && (x as { target?: string }).target === t.target && (x as { rows?: unknown }).rows);
          assert.deepEqual((o as { rows?: unknown } | undefined)?.rows, (t as { rows?: unknown }).rows, `${t.target}: its rows declared`);
        }
        assert.ok(n > 0, "the typed fixes have ops");
        log.info(`[measure] step 6: ${n} typed map fix ops in ${typed.length} files declared with the seed`);
      }
      await game.waitFor(() => texts(game, "check:").length > 0, 300);
      log.info(`[gap] ${texts(game, "check:")[0]}`);
      // the gifts: rules for the map Link is in only
      game.enterMap(GIFT_MAP);
      // (gifts are set once the seed is in force, after the check's read-back of every patched file, spread over frames:
      //  with stage E's fixes and --whole-files, 86 files, past the 120 frames this waited before)
      await game.waitFor(() => texts(game, "gifts:").length > 0, 1200);
      await game.frames(2);
      log.info(`[measure] ${texts(game, "gifts:")[0]}`);
      // (this fake game keeps no table of a gift's rewards, game.giftFor is newer: the entry's line says what it set)
      // The 50-token scene hands over its replacement itself. It must not get a second map rule.
      const gifts = giftsOf(stored);
      const prize = gifts.get("skulltula_house_50");
      if (prize && prize !== "Obj_Heart_Piece") assert.equal(stored.songs?.skulltula_house_50, prize);
      const { rules: want, conflicts } = giftRules("KakarikoVillage", gifts, stored.songs);
      assert.equal(texts(game, "gifts:")[0], `gifts: ${GIFT_MAP} (KakarikoVillage): ${want.length} rules${conflicts.length ? `, ${conflicts.length} not told apart` : ""}`);
      // (Progressive items, on in the cut: a gift's upgrade gives its family's next, here for nothing held)
      const next = (item: string): string => giveFor(item, () => 0, !!S.rando_progressive);
      assert.deepEqual(texts(game, "gift:"), want.map((r) => `gift: ${r.key} ${r.gives} -> ${next(r.item)}`));
      assert.equal(texts(game, "gifts:").length, 1);
      assert.equal(game.paused, false);
      assert.equal(texts(game, "new seed:").length, 0);
      assert.deepEqual(plan(game), stored);   // not made again
    },
  },

  "test pins set a chest's item; giftsHere gives a gift in any map": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      game.setSetting("pins", "00000000000000b2=Item_Pinned; bad=Item_X");
      game.setSetting("giftsHere", "darunia");
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      const p = plan(game)!;
      assert.equal(chestsOf(p).find((c) => c.id === "00000000000000b2")?.item, "Item_Pinned");
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_B);
      await game.waitFor(() => texts(game, "gifts:").length > 0, 300);
      const darunia = giftsOf(p).get("darunia");
      if (darunia !== "Item_Gauntlet_Goron") assert.deepEqual(texts(game, "gift:"), [`gift: darunia Item_Gauntlet_Goron -> ${darunia}`]);
    },
  },

  "an ocarina's copy takes the Gold Skulltula token's rotating pose and is 1.8 times as large (bug 332)": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      game.setSetting("pins", "00000000000000b2=Item_Ocarina_Fairy");
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const cp = plan(game)!.cp.find((c) => c.item === "Item_Ocarina_Fairy")!;
      assert.ok(cp, "the ocarina's copy");
      assert.deepEqual(cp.add, [["ASInfoRef", "Obj_Token_Gold"], ["AnimationRef", "Obj_Token_Gold"]]);
      assert.deepEqual(cp.components.AS, { Name: "Token" });   // (the song's item has an AS: given the token's values)
      assert.deepEqual(cp.components.ModelInfo, { "DebugModelScale/X": 1.8, "DebugModelScale/Y": 1.8, "DebugModelScale/Z": 1.8 });
      assert.deepEqual(copyComponents(cp).ModelInfo, { DebugModelScale: { X: 1.8, Y: 1.8, Z: 1.8 } }, "Bug 332: the song model lacks the scale parent, declare the whole scale");
      assert.equal(cp.components.PouchContent?.ActorName, "Item_Ocarina_Fairy");
      const options = copyOptions(cp);
      assert.equal(options.from, "Item_ScrubBusinessSeed", "Bug 332: use a rotating item without copying the external token animation");
      assert.deepEqual(options.add, [{ ref: "PouchContentRef", from: cp.item }]);
      assert.deepEqual(Object.keys(options.components), ["ModelInfo"]);
      game.fresh();
      await game.frames(1);
      log.info(`[measure] ${texts(game, "content: seed")[0] ?? "(no content line)"}; problems: ${(game.content?.problems ?? []).join("; ")}`);
      assert.equal(game.content?.error ?? null, null);
    },
  },

  "Songs off with Song of Time Door tells the player how to continue": {
    fake: true, run: async (game, assert) => {
      setUp(game, 78122, false);
      game.setSetting("preset", 0);
      game.setSetting("doorOfTime", 2);
      game.setSetting("shuffleSongs", false);
      await game.start();
      game.enterMap(MAP_A);
      await game.frames(5);
      assert.equal(texts(game, "told the player: Choose Closed or Open for the Door of Time").length, 1);
      assert.equal(texts(game, "new seed:").length, 0);
    },
  },
  "Fresh Custom keeps songs shuffled while Default keeps the original lessons": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local world"); return; }
      setUp(game, 78122, false);
      game.setSetting("standIn", false);
      game.setSetting("noDoors", true);
      game.setSetting("noShops", true);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => !!plan(game) || texts(game, "no seed:").length > 0, 6000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const v = chosenSettings(id => id === "preset" ? 4 : undefined, false);
      assert.equal(v.rando_songs, 0);
      assert.equal(v.rando_ocarinas, 0);
      const custom = { ...v, rando_songs: 3, rando_ocarinas: 1 };
      assert.equal(plan(game)?.pouchBase, 0);
      assert.equal(plan(game)?.options, encodeOptions(custom));
      assert.equal(plan(game)?.st, settingsStamp(custom));
    },
  },

  "Scrubs default to Off for new seeds and all three modes round-trip": {
    fake: true, run: async (game, assert) => {
      await game.start();
      assert.equal(nextSeedDefaults().rando_scrubs, 1);
      assert.equal(game.setting("scrubs"), 0);
      for (const code of [undefined, "111011", "2110111", "311011131", "4110111310"])
        assert.equal(savedSettings(NEW_PLACEMENT, false, code).rando_scrubs, 0);
      for (const [mode, label] of ["Off", "Normal", "Cheap"].entries()) {
        const values = { ...nextSeedDefaults(), rando_scrubs: mode };
        const code = encodeOptions(values);
        assert.equal(code, "5000000000" + mode);
        assert.deepEqual(savedSettings(NEW_PLACEMENT, false, code), values);
        assert.ok(seedSummary(1, settingsStamp(values), values).includes("Scrubs — " + label));
      }
    },
  },

  "Closed door: experimental plans round-trip with a player code": (_game, assert) => {
    const v = { ...nextSeedDefaults(), rando_open_door: 0 };
    assert.deepEqual(savedSettings(NEW_PLACEMENT, false, encodeOptions(v)), v);
    assert.ok(seedSummary(81, settingsStamp(v), v).join(" ").includes("WW79-81-0" + encodeOptions(v)));
  },
  "Phase one: both and mixed have distinct stamps and survive restart": (_game, assert) => {
    for (const free of [true, false]) {
      const values = [3,4].map(n => chosenSettings(id => id === "dungeonEntrances" ? n : id === "doorOfTime" ? 1 : numericOption(id) ? 0 : false, free));
      assert.ok(settingsStamp(values[0]) !== settingsStamp(values[1]));
      for (const v of values) {
        const code = encodeOptions(v);
        assert.deepEqual(savedSettings(79, free, code), v);
        assert.ok(seedSummary(81, settingsStamp(v), v).join(" ").includes("WW79-81-" + Number(free) + code));
      }
    }
  },
  "Seed locks tolerate an unavailable host": (_game, assert) => {
    const locked: string[] = [];
    lockSeedParts((key, reason) => { assert.ok(reason.length); locked.push(String(key)); });
    assert.deepEqual(locked, Array.from({length:20}, (_,i) => "plan"+i));
    const warning = lockSeedParts(() => { throw new Error("NotAvailableError"); });
    assert.ok(String(warning).includes("NotAvailableError"));
  },
  "Seed parts request all menu locks and survive restart": {
    fake: true, run: async (game, assert) => {
      setUp(game, 81);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0, 3000);
      const original = plan(game)!;
      assert.equal(original.seed, 81);
      const checkLocks = () => {
        if (game.hasFeature("settings.setLocked")) {
          for (let i = 0; i < PARTS; i++) {
            const key = "plan" + i;
            const before = game.setting(key);
            assert.throws(() => game.setSetting(key, "edited"));
            assert.equal(game.setting(key), before);
          }
        }
        assert.equal(texts(game, "Seed parts requested locks for 20 rows.").length, Number(game.hasFeature("settings.setLocked")));
      };
      checkLocks();
      game.fresh();
      game.enterMap(MAP_A);
      await game.frames(40);
      checkLocks();
      assert.deepEqual(plan(game), original);
      assert.deepEqual(texts(game, "new seed:"), []);
    },
  },

  "Reward and world settings reach the saved seed together": {
    fake: true, run: async (game, assert) => {
      setUp(game, 81);
      const toggles = ["shuffleHearts", "skulltulasByDay", "soilWithoutBugs", "shuffleSwordShield",
        "openDeku", "requireLetter", "castleGuards", "shuffleLightArrows", "everyShelf"];
      for (const id of toggles) game.setSetting(id, false);
      game.setSetting("goldSkulltulas", 1);
      game.setSetting("shopPrices", 2);
      // Older local preparations lack some selectable flows. Keep their
      // boot defaults but still test every alternate value in the codec.
      const assets = PREPARED as {guardFlow?:boolean; swordFlow?:boolean; night?:unknown; fixes?:string[]} | null;
      const bootDefaults = new Set<string>();
      if (!assets?.fixes?.includes("door_story")) bootDefaults.add("requireLetter");
      if (!assets?.guardFlow) bootDefaults.add("castleGuards");
      if (!assets?.swordFlow) bootDefaults.add("shuffleSwordShield");
      if (!assets?.night) bootDefaults.add("skulltulasByDay");
      for (const id of bootDefaults) game.setSetting(id, true);
      game.romfs.add(FLAG_FILE, madeFlags({ ...S, rando_open_door: 1, rando_letter: 2 }));
      await game.start();
      // Exercise the manifest and codec even on a checkout with no prepared guard flows.
      // The meter is still in development. Its seed digit has no live menu row.
      const read = (id: string) => id === "shuffleMagic" ? false : game.setting(id);
      const selected = chosenSettings(id => bootDefaults.has(id) ? false : read(id), false);
      const values = savedSettings(NEW_PLACEMENT, false, encodeOptions(selected));
      assert.deepEqual(values, selected);
      for (const key of ["rando_heart_pieces", "rando_skulltulas_day", "rando_soil_bottle", "rando_sword_shield",
        "rando_open_deku", "rando_castle_guards", "rando_light_arrows", "rando_shop_shelves"])
        assert.equal(values[key], 0, key);
      assert.equal(values.rando_skulltulas, 1);
      assert.equal(values.rando_letter, 2);
      assert.equal(values.rando_shops, 3);
      game.enterMap(MAP_A);
      await game.waitFor(() => !!plan(game) || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const p = plan(game)!;
      const open = !bootDefaults.has("requireLetter");
      assert.equal(!!p.fl?.e?.some(([index,value]) => index === 2 && value === flagHash("DeathMtTrailIn")), open, "open gate quest step");
      const expected = chosenSettings(read, false);
      assert.equal(p.options, encodeOptions(expected));
      assert.equal(p.st, settingsStamp(expected));
      const flags = madeFlags({...S,rando_letter:2}).buffer as ArrayBuffer;
      assert.deepEqual(formulaSets(flags, values).e, [[1, flagHash("Complete")], [2, flagHash("DeathMtTrailIn")]]);
    },
  },

  "Seed options survive a restart and stay attached to the current seed": {
    fake: true, run: async (game, assert) => {
      setUp(game, 81);
      game.setSetting("doorOfTime", 1);
      game.setSetting("shuffleMasterSword", false);
      game.setSetting("ammoPickups", 2);
      game.setSetting("rupeeFill", false);
      game.setSetting("infiniteAmmo", true);
      game.setSetting("seedHints", false);
      game.setSetting("chestSizes", false);
      game.setSetting("dungeonKeys", 0);
      game.setSetting("dungeonEntrances", 2);
      game.setSetting("shuffleBosses", false);
      game.setSetting("scrubs", 2);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const p = plan(game)!;
      assert.equal(game.setting("openForest"), false);
      assert.equal(p.options, "7201000200210");
      assert.equal(savedSettings(79, false, p.options).rando_open_deku, 1);
      assert.equal(savedSettings(79, false, p.options).rando_open_forest, 0);
      assert.equal(savedSettings(NEW_PLACEMENT, false, "4201000201").rando_open_forest, 1);
      for (const old of ["111011", "2110111", "311011131"]) assert.deepEqual(savedSettings(NEW_PLACEMENT, false, old), cutSettings());
      for (const bad of ["320100040", "320100032", "32010003", "420100020", "4201000202", "5201000200", "52010002003"])
        assert.equal(fromParts(toParts({ ...p, options: bad })), null);
      assert.equal(p.st, settingsStamp({ ...cutSettings(), rando_open_door: 1, rando_master_sword: 0, rando_scrubs: 2, rando_ammo_pickups: 2, rando_rupee_fill: 0,
        rando_infinite_ammo: 1, rando_hints: 0, rando_chest_size: 0, rando_keyrings: 0, rando_entrances: 2, rando_boss_shuffle: 0, rando_open_forest: 0 }));
      assert.equal(fromParts(toParts({ ...p, options: "130100" })), null);
      assert.equal(fromParts(toParts({ ...p, options: "220100" })), null);
      assert.equal(fromParts(toParts({ ...p, options: "2201002" })), null);
      game.setSetting("dungeonKeys", 1);
      game.setSetting("dungeonEntrances", 0);
      game.setSetting("shuffleBosses", true);
      game.setSetting("openForest", true);
      game.setSetting("ammoPickups", 0);
      game.setSetting("scrubs", 0);
      game.setSetting("doorOfTime", 0);
      game.setSetting("shuffleMasterSword", true);
      game.fresh();
      game.enterMap(MAP_A);
      await game.frames(40);
      assert.equal(plan(game)?.options, p.options);
      assert.equal(plan(game)?.st, p.st);
      assert.deepEqual(texts(game, "new seed:"), []);
      assert.ok(texts(game, "Active seed 81").some(l => l.includes(p.st)));
      for (const line of ["Ammo pickups — Fill bag", "Open Forest — Off", "Door of Time — Open", "Shuffle Master Sword — Off"])
        assert.ok(texts(game, line).length, line);
      game.ui.host("wollie/willow-woods", "settings");
      game.gfx.setRenderer({ menuOpen:true });
      await game.frames(5);
      const id = "WW79-81-0" + p.options;
      assert.ok(game.ui.text().includes(id) && game.ui.text().includes(p.st), game.ui.text());
      game.gfx.setRenderer({ menuOpen:false });
      game.ui.host(null);
      game.setSetting("noLogic", true);
      game.setSetting("dungeonKeys", 0);
      const custom = ["ammoPickups", "rupeeFill", "infiniteAmmo", "seedHints", "chestSizes", "dungeonKeys", "bossKeys", "mapsCompasses", "dungeonEntrances", "shuffleBosses", "openForest", "noLogic", "doorOfTime", "shuffleMasterSword", "scrubs"];
      const remembered = custom.map(id => game.setting(id));
      game.setSetting("preset", 3);
      game.setSetting("resetSeedOptions", true);
      await game.frames(8);
      assert.equal(game.setting("preset"), 4);
      assert.equal(game.setting("resetSeedOptions"), false);
      game.setSetting("preset", 0);
      assert.deepEqual(custom.map(id => game.setting(id)), remembered);
      assert.equal(game.setting("seed"), 81);
      assert.equal(plan(game)?.st, p.st);
      game.input.tapKey("F6");
      await game.frames(20);
      for (let i=0; i<4; i++) { game.ui.nav("tabNext"); await game.frames(10); }
      const view = game.ui.tree().map(w => game.ui.text(w.node)).join(" ");
      assert.ok(view.includes(id) && view.includes("Active seed 81") && view.includes(p.st) && view.includes("Fill bag") && view.includes("Individual keys")
        && view.includes("Open Forest — Off") && view.includes("Child only") && view.includes("Boss shuffle — Off")
        && view.includes("Scrubs — Cheap") && view.includes("Door of Time — Open") && view.includes("Shuffle Master Sword — Off"), view);
    },
  },

  "Current placement only - never remake an obsolete seed": {
    fake: true, run: async (_game, assert) => {
      const p = new PlanBuilder(81, settingsStamp(cutSettings()), "test").build();
      assert.equal(fromParts(toParts({ ...p, pl: NEW_PLACEMENT }))?.seed, 81);
      for (const pl of [undefined, 64, 65, 69, NEW_PLACEMENT - 1, NEW_PLACEMENT + 1]) {
        assert.equal(fromParts(toParts({ ...p, pl })), null, "reject saved placement " + pl);
        if (pl !== undefined) {
          let message = "";
          try { workerFile(pl); } catch (err) { message = String(err); }
          assert.ok(message.includes("new seed"), "refuse worker for " + pl);
        }
      }
    },
  },

  "No Logic uses the full seed maker and survives changing the next seed setting": {
    fake: true, run: async (game, assert) => {
      assert.equal(NEW_PLACEMENT, 79);
      assert.equal(workerFile(79), "src/worker.ts");
      assert.equal(cutSettings(NEW_PLACEMENT).rando_no_logic, 0);
      assert.equal(cutSettings(NEW_PLACEMENT, true).rando_no_logic, 1);
      if (!world) { log.info("[skip] no local world"); return; }
      setUp(game, 82401);
      game.setSetting("dungeonEntrances", 4);
      game.setSetting("openForest", true);
      const queries = new Map<string, string[]>();
      for (const lesson of LESSONS) for (const [file, event, param, , role] of lesson.targets) {
        if (role === "ask" && param === "ActorName") queries.set(file, [...(queries.get(file) ?? []), event]);
      }
      for (const [file, names] of queries) {
        assert.ok(names.length <= 3);
        game.romfs.add(`Event/EventFlow/${file}.bfevfl.zs`, raceFlow(names));
      }
      game.setSetting("standIn", false);
      game.setSetting("noDoors", true);
      game.setSetting("scrubs", 0); // This fixture has no Scrub sale flows.
      game.setSetting("noShops", true);
      game.setSetting("noLogic", true);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const p = plan(game)!;
      assert.equal(p.mk, "makeSeed");
      assert.equal(p.nl, true);
      assert.equal(p.st, settingsStamp({ ...nextSeedDefaults(true), rando_scrubs: 0, rando_open_forest: 1, rando_entrances: 4 }));
      assert.equal(p.options, "60000004010");
      assert.ok(p.c.length > 50);
      game.setSetting("noLogic", false);
      game.fresh();
      await game.frames(2);
      assert.equal(plan(game)?.nl, true);
      assert.equal(plan(game)?.st, p.st);
      assert.deepEqual(texts(game, "new seed:"), []);
      game.enterMap(MAP_B);
      await game.frames(30);
      game.input.tapKey("F6");
      await game.frames(20);
      const help = game.ui.tree().map(w => game.ui.text(w.node)).join(" ");
      assert.ok(help.includes("best effort") && help.includes("small keys") && help.includes("Boss Keys")
        && help.includes("Nocturne") && help.includes("story") && help.includes("nuts scrub"), "No Logic needs a warning on the active tracker");
      assert.ok(help.includes("Gossip Stones") && help.includes("way of the hero"), "explain missing hero hints");
    },
  },

  "the real seed maker (makeSeed, this PC's local data) makes the plan in the worker": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      setUp(game, 11);
      game.setSetting("ammoPickups", 1);
      game.setSetting("dungeonKeys", 1);
      for (const k of ["shuffleBosses","rupeeFill","seedHints","chestSizes"]) game.setSetting(k, true);
      game.setSetting("dungeonEntrances", 3);
      game.setSetting("openForest", true); // Match workerGives and its open-forest seed.
      game.setSetting("standIn", false);
      game.setSetting("scrubs", 0); // This fixture has no Scrub sale flows.
      game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
      game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
      for (const l of game.logs) if (/^(new seed:|no seed:|seed maker:)/.test(l.text)) log.info(`[measure] ${l.text}`);
      assert.deepEqual(texts(game, "no seed:"), []);
      const p = plan(game)!;
      assert.match(p.mk, /^makeSeed/);
      assert.deepEqual(texts(game, "seed maker:").filter((t) => /no place for/.test(t)), []);
      assert.ok(p.c.length > 50, `${p.c.length} chest changes`);
      assert.ok(declarations(p) <= 1024);
      // each chest's and gift's item as makeSeed's own gives say (made again by a worker of the test's, its gives before pipe.ts's split)
      // (a new seed at NEW_PLACEMENT, kept in the plan: a remake makes it at that one)
      assert.equal(p.pl, NEW_PLACEMENT);
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      const made = await workerGives(11, NEW_PLACEMENT);
      const gives = new Map(made);
      assert.equal(lessonAt.size, 14, "twelve lessons and both ocarinas");
      for (const [hash, key] of lessonAt) {
        assert.ok(gives.has(hash), key);
        assert.equal(p.songs?.[key], gives.get(hash), key);
      }
      // (the entry's seed is made from the world it read from the game's files; the test's worker from the reference world
      //  itself: the same gives, by the hash the entry's line says)
      assert.equal(/gives ([0-9a-f]{8})$/.exec(texts(game, "new seed:")[0])?.[1], fnv1a(JSON.stringify(made)), "the same seed from the world read and the reference world");
      const chests = chestsOf(p);
      for (const c of chests) assert.equal(c.item, gives.get(c.id), `chest ${c.id}`);
      for (const [key, item] of giftsOf(p)) assert.equal(item, gives.get(giftHash(key)), `gift ${key}`);
      log.info(`[measure] the plan: ${chests.length} chests and ${giftsOf(p).size} gifts, each as makeSeed's ${made.length} gives say`);
      for (const key of Object.keys(GIFTS_OUT)) assert.equal(gives.has(giftHash(key)), false, `${key} kept out`);
      // Dampe's race (the cut's placement turns Shuffle Dampe's Hookshot on): the prize as makeSeed's gives say
      assert.ok(p.rc, "the plan has Dampe's race");
      const race = raceInfo((tables as { consts: Record<string, unknown> }).consts);
      const prize = racePrize(race, gives);
      assert.equal(p.rc!.f, prize.flag);
      assert.equal(p.rc!.q.length, prize.changed ? 3 : 0);   // (the made-up flow's three questions)
      log.info(`[measure] Dampe's race: the prize ${p.rc!.f}, ${p.rc!.q.length} questions routed`);
      game.fresh();
      await game.frames(5);
      assert.equal(game.content?.error ?? null, null);
      // The settings-only fixture has no stored checks and never draws HelpBar.
      game.enterMap(MAP_B);
      await game.frames(30);
      game.input.tapKey("F6");
      await game.frames(20);
      const checks = game.ui.tree().map(w => game.ui.text(w.node)).join(" ");
      assert.ok(checks.includes("Choose a check"), "Checks help bar must be visible");
      assert.ok(!checks.includes("best effort"), "ordinary seeds hide the No Logic warning");
    },
  },

  // (a 1 ms budget: each worker call makes one try of place(), whatever the machine's speed and the settings in force
  //  (place.ts: a call's first try always runs, the next is past the deadline), so 4 failing tries take 5 calls)
  "a slow seed (an arrangement's 4 tries failing, one a call) goes on over the worker's calls; the starting items are kept": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      setUp(game, 11);
      game.setSetting("standIn", false);
      game.setSetting("scrubs", 0); // This fixture has no Scrub sale flows.
      game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
      game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
      game.setSetting("failTries", "0:4,ms:1");
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 50000);
      for (const l of game.logs) if (/^(new seed:|no seed:|seed maker: made in)/.test(l.text)) log.info(`[measure] ${l.text}`);
      assert.deepEqual(texts(game, "no seed:"), []);
      // (4 forced failures take 5 calls at least; a try after them may fail on its own: at 66, seed 11's fifth did)
      const made = texts(game, "seed maker: made in");
      assert.equal(made.length, 1, made.join(" | "));
      assert.ok(Number(/made in (\d+) calls/.exec(made[0])?.[1] ?? 0) >= 5, made[0]);
      const p = plan(game)!;
      // (the owner's settings name no starting items since 2026-12-11: rando_start_items "")
      assert.deepEqual(p.si ?? [], String(cutSettings().rando_start_items ?? "") ? [["Weapon_Sword_Master", null, 0], ["Weapon_Shield_Deku", null, 0]] : []);
    },
  },

  "a new seed number makes a new seed, which waits for the next restart": {
    fake: true, run: async (game, assert) => {
      await makeSeed(game, 1);
      const first = plan(game)!;
      game.fresh();
      game.romfs.add(FLAG_FILE, madeFlags());
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(5);
      game.setSetting("seed", 2);
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      const second = plan(game)!;
      assert.equal(second.seed, 2);
      assert.notDeepEqual(second.g, first.g);
      // made from the game's own items, not seed 1's (this fake game shows no change: chestsOf's own is checked)
      const own = new Map([...A, ...B].map((p) => [p.id, p.params.Drop__DropActor]));
      for (const c of chestsOf(second)) assert.equal(c.own, own.get(c.id));
      await game.waitFor(() => game.paused, 30);
    },
  },

  "the world is the player's own game's: read once before the first seed and kept, the kept one used after; with a seed stored and no world kept, the stored seed is put away and the maps are read at the next start": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts)"); return; }
      const realGame = (): void => { game.romfs.add(FLAG_FILE, madeFlags()); game.romfs.add(RACE_FLOW, raceFlow()); };
      const made = async (): Promise<void> => {
        try {
          await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0 || texts(game, "world: to be read again").length > 0, 9000);
        } catch (e) {
          throw new Error(String(e) + " at seed " + game.setting("seed") + " " + game.logs.filter(l => !l.text.includes("map pictures")).slice(-16).map(l => l.text.slice(0,140)).join(" / "));
        }
        assert.deepEqual(texts(game, "no seed:"), []);
      };
      // start 1: no seed, no world kept: the maps are read from the game's files (here the reference world's, written as
      // game files: test/madegame.ts), kept in the profile's storage, and the seed is made from them
      setUp(game, 11);
      game.setSetting("standIn", false);
      game.setSetting("scrubs", 0); // This fixture has no Scrub sale flows.
      game.setSetting("noShops", true);   // (no shops' files here: tests/shops.test.ts)
      game.setSetting("noDoors", true);   // (no doors' maps here: tests/doors.test.ts)
      await game.start();
      game.enterMap(MAP_A);
      await made();
      for (const l of texts(game, "world:")) log.info(`[measure] ${l}`);
      assert.equal(texts(game, "world: read from the game").length, 1);
      assert.equal(plan(game)!.seed, 11);
      const stored = game.storedData("profile")!;
      const head = stored[WORLD_KEY] as unknown as WorldHead;
      assert.deepEqual([head.files, head.actors], [world.files.length, world.files.reduce((n, f) => n + f.actors.length, 0)]);
      const parts: WorldFile[][] = [];
      for (let i = 0; i < head.parts; i++) parts.push(stored[worldPartKey(i)] as unknown as WorldFile[]);
      for (const part of parts) assert.ok(JSON.stringify(part).length < 262144, "a part fits a stored value");
      const d = compareWorlds(world, joinWorld(head, parts));
      assert.ok(d.same, diffText(d).join("; "));
      log.info(`[measure] the world kept is the reference world: ${diffText(d)[1]}`);
      const first = plan(game)!;
      // start 2, seed 11 in force, the game's map files gone (nothing can be read): a new seed number is made from the kept world
      game.fresh();
      realGame();
      addTestPouch(game);   // Table still required even when the map cache is warm.
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(5);
      game.setSetting("seed", 12);
      // Longshot drops messages beyond 100 lines per second per mod.
      // Wait for the stored plan itself, then verify it loads on start 3.
      let frames = 0;
      await game.waitFor(() => ++frames % 20 === 0 && plan(game)?.seed === 12, 9000);
      // Keep room for the result in the real-game probes too. This fixture
      // omits many files and used to generate 145 lines in these two groups.
      assert.ok(texts(game, "drops:").length + texts(game, "check fixes:").length < 50);
      assert.ok(texts(game, "new seed: 12 ").length > 0, "seed result survives the warning burst");
      assert.ok(game.paused, "play must stay paused for the restart");
      assert.deepEqual(texts(game, "no seed:"), []);
      assert.equal(texts(game, "world: kept for this game").length, 1);
      assert.deepEqual(texts(game, "world: read from the game"), []);
      assert.equal(plan(game)!.seed, 12);
      assert.notDeepEqual(plan(game)!.c, first.c);
      // start 3, seed 12 in force; the kept world is not to be used (the setting readMaps; another game build's is the
      // same to the entry: keptWorld, test/world.test.ts): the maps cannot be read with the seed's changes in them, so the
      // stored seed is put away and a restart asked for
      game.fresh();
      game.setSetting("readMaps", true);
      realGame();
      addRefGame(game);
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(5);
      game.setSetting("seed", 13);
      await made();
      assert.equal(texts(game, "world: to be read again (the setting readMaps), and seed 12 is stored").length, 1);
      assert.deepEqual([texts(game, "world: read from the game"), texts(game, "new seed:")], [[], []]);
      assert.equal(plan(game), null, "the stored seed is put away");
      await game.waitFor(() => game.paused && texts(game, "play stopped").length > 0, 60);
      // start 4: no seed stored: the maps are read (the game's own), the seed made
      game.fresh();
      realGame();
      addRefGame(game);
      await game.frames(1);
      game.enterMap(MAP_A);
      await made();
      assert.equal(texts(game, "world: read from the game").length, 1);
      assert.equal(plan(game)!.seed, 13);
      assert.equal(game.setting("readMaps"), false, "put out once the maps are read");
      const head4 = game.storedData("profile")![WORLD_KEY] as unknown as WorldHead;
      assert.equal(head4.hash, head.hash);
    },
  },
  "a fault thrown in the make step: no seed, the player told, not held as 'being made'; the next seed number made": {
    fake: true, timeout: 60000, run: async (game, assert) => { await makeFaultTest(game, assert, "throw"); },
  },
  "the make step cut by a fault (w2shops3: a job past 50 ms never settles): the watch ends it, told; the next seed number made": {
    fake: true, timeout: 60000, run: async (game, assert) => { await makeFaultTest(game, assert, "stall"); },
  },

  "a different mod holds items.rewards against the willow-woods mod: told on screen and play held": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      game.claimHeldBy("items.rewards", "example/other-randomizer");
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "told the player: Another randomizer mod").length > 0, 600);
      await game.waitFor(() => game.paused, 600);
      // (the fake game names no holder; the real one does)
      assert.equal(texts(game, "rewards:").filter((t) => /holds the claim items\.rewards/.test(t)).length, 1);
      // without it: no word, the check gives the claim back
      game.claimHeldBy("items.rewards", null);
      game.fresh();
      await game.frames(1);
      game.enterMap(MAP_A);
      await game.frames(30);
      assert.deepEqual(texts(game, "rewards:"), []);
      assert.deepEqual(texts(game, "told the player: Another randomizer mod"), []);
      assert.equal(game.claims["items.rewards"], undefined);
    },
  },

  "the willow-woods mod ID blocks only a separate legacy instance": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      // The release uses the legacy ID. Longshot cannot load a second mod under our own ID.
      if (MOD_ID === "wollie/willow-woods") {
        await game.start();
        game.enterMap(MAP_A);
        await game.frames(30);
        assert.deepEqual(texts(game, "rewards:"), []);
        assert.deepEqual(texts(game, "told the player: Another randomizer mod"), []);
        assert.equal(game.claims["items.rewards"], undefined);
        return;
      }
      game.fakeMod("wollie/willow-woods", { permissions: ["items.read"] }); // (no claims; a stand-in can't say multiplayer, which items.grant needs)
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "told the player: Another randomizer mod (wollie/willow-woods)").length > 0, 600);
      await game.waitFor(() => game.paused, 600);
      assert.equal(texts(game, "rewards:").filter((t) => /wollie\/willow-woods is running/.test(t)).length, 1);
    },
  },

  "the manifest declares items.rewards (#3783: a second randomizer is a conflict before the game starts)": {
    fake: true, run: async (game, assert) => {
      assert.ok((game.manifest.claims ?? []).includes("items.rewards"));
    },
  },

  "a stored seed of this number: other settings kept and played, other files or an unreadable plan told and not made again": {
    fake: true, run: async (game, assert) => {
      await makeSeed(game, 3);
      const made = plan(game)!;
      const restart = async (p: Plan | string[]): Promise<void> => {
        const parts = Array.isArray(p) ? p : toParts(p);
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
        await game.frames(1);
        game.enterMap(MAP_A);
        await game.frames(30);
      };
      // a mod update changed the fixed settings: the save's seed stays, with a word to the player
      await restart({ ...made, st: "00000000" });
      assert.equal(texts(game, "new seed:").length, 0);
      assert.equal(game.paused, false);
      assert.equal(texts(game, "told the player: This seed keeps its original settings").length, 1);
      assert.equal(texts(game, "check:").length, 1);
      // made from other game files: not played, told, not made again over the save
      await restart({ ...made, fp: "ffffffff" });
      assert.equal(texts(game, "new seed:").length, 0);
      assert.equal(texts(game, "check:").length, 0);
      assert.equal(texts(game, "told the player: The game's files changed").length, 1);
      assert.equal(texts(game, "content: seed 3 was made from other game files").length, 1);   // (and nothing declared)
      assert.equal(game.paused, true, "play held: the files changed");
      // a plan this version cannot read (another plan version): told, not made again
      await restart(toParts({ ...made, v: 999 } as unknown as Plan));
      assert.equal(texts(game, "new seed:").length, 0);
      assert.equal(texts(game, "told the player: This seed was made by another version").length, 1);
      assert.equal(game.paused, true, "play held: a plan of another version");
    },
  },

  "the budget: 950 chests go through the restart settings and are declared; 1200 are refused, nothing changed": {
    fake: true, run: async (game, assert) => {
      const maps = Array.from({ length: 20 }, (_, m) => `Budget${m}_Child`);
      const chests = maps.flatMap((map, m) => Array.from({ length: 60 }, (_, k) => ({
        id: (0xb0d00000 + m * 100 + k).toString(16).padStart(16, "0"), actor: "Obj_TBox_Test", params: { Drop__DropActor: `Item_Own${k % 50}` }, file: fileOf(map) })));
      game.contentData({ placements: Object.fromEntries(maps.map((map) => [map, chests.filter((c) => c.file === fileOf(map))])),
        maps: Object.fromEntries(maps.map((map) => [map, map.split("_")[0]])) });
      game.romfs.add(FLAG_FILE, madeFlags());
      game.setSetting("seed", 9);
      const stored = (n: number): Plan => {
        const pb = new PlanBuilder(9, settingsStamp(S), "budget test");
        pb.fp = FP;
        for (const c of chests.slice(0, n)) pb.chest(c.file, c.id, `Item_New${parseInt(c.id, 16) % 70}`, c.params.Drop__DropActor);
        for (const g of GIFTS) pb.gift(g.key, "Item_New1");
        return pb.build();
      };
      await game.start();
      // (950: the typed fixes this PC made take a declaration a file, 29 with stage E's Skulltulas)
      for (const [n, ok] of [[950, true], [1200, false]] as const) {
        const p = stored(n);
        const parts = toParts(p);
        assert.ok(parts.filter((x) => x).length <= PARTS && parts.every((x) => x.length <= 4096));
        assert.deepEqual(fromParts(parts), JSON.parse(JSON.stringify(p)));
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        await game.frames(1);
        const line = game.logs.filter((l) => l.text.startsWith("content:")).map((l) => l.text).pop() ?? "";
        log.info(`[measure] ${n} chests, ${parts.filter((x) => x).length} settings (${parts.join("").length} bytes): ${line}`);
        if (ok) {
          assert.match(line, new RegExp(`declared: ${n} chests`));
          assert.equal(game.content?.error ?? null, null);
        } else assert.match(line, /more than Longshot's 1024: nothing changed/);
      }
    },
  },

  "the real-game test's reading of the 'check fixes:' lines: each kind by its own words, in either order, a count that is not whole named": {
    fake: true, run: async (_game, assert) => {
      const rows = "check fixes: 5 of 5 table rows as the fixes say", places = "check fixes: 53 of 53 map placements as the fixes say",
        files = "check fixes: 86 of 86 patched files served as made";
      const warn = "check fixes: set 00000000000000a1 Presence/FlagName in Banc/A/A_Static.bcett.byml.zs not as the fix says (the file's placements were not read)";
      // the game's order (the rows' line first: the old matcher took it for the placements' and failed)
      const game1 = ["check: seed 31 kept", rows, warn, places, files];
      assert.deepEqual(fixLine(game1, "map placements"), [places, 53, 53]);
      assert.deepEqual(fixLine(game1, "table rows"), [rows, 5, 5]);
      assert.deepEqual(fixLine(game1, "patched files"), [files, 86, 86]);
      assert.deepEqual(fixProblems(game1), []);
      // the other order, and a start that says no rows' line (no typed rows)
      assert.deepEqual(fixLine([places, rows], "map placements"), [places, 53, 53]);
      assert.deepEqual(fixLine([places, rows], "table rows"), [rows, 5, 5]);
      assert.equal(fixLine([places, files], "table rows"), null);
      assert.deepEqual(fixProblems([places, files]), []);
      assert.deepEqual(fixProblems([warn]), []);
      // a count that is not whole, of each kind
      const short = "check fixes: 52 of 53 map placements as the fixes say";
      assert.deepEqual(fixProblems([rows, short, files]), [short]);
      assert.deepEqual(fixProblems(["check fixes: 4 of 5 table rows as the fixes say", places, "check fixes: 85 of 86 patched files served as made"]),
        ["check fixes: 4 of 5 table rows as the fixes say", "check fixes: 85 of 86 patched files served as made"]);
    },
  },

  // The real game: one start a run. What it should do depends on the stored seed; it says which.
  "real game: this start either makes the seed or finds it in force": {
    game: true, timeout: 3600, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      await game.frames(30);
      for (const l of game.logs) if (/^(content:|new seed:|check|no seed:|gifts:|seed maker:|mismatch:|play stopped|Dampe's race)/.test(l.text)) log.info(`[game] ${l.text}`);
      assert.ok(!game.logs.some((l) => l.text.startsWith("no seed:")));
      const check = game.logs.find((l) => l.text.startsWith("check:"));
      if (check) {
        assert.match(check.text, /chests in the game: (\d+) of \1 as the seed says/);
        // (Chest size matches contents: each resized chest's actor read back, src/chestsize.ts)
        if (/; sizes /.test(check.text)) assert.match(check.text, /; sizes (\d+) of \1 as the seed says$/);
        await game.waitFor(() => game.logs.some((l) => l.text.startsWith("check flags:")), 600);
        const flags = game.logs.find((l) => l.text.startsWith("check flags:"))!.text;
        log.info(`[game] ${flags}`);
        assert.match(flags, /with (\d+) of \1 truth values and (\d+) of \2 numbers as the seed says \((\d+) of \3 and (\d+) of \4 at the plan's positions\); (\d+) of \5 formulas and enums/);
        assert.equal(game.logs.filter((l) => /not in force|told the player/.test(l.text)).length, 0);
        // (each kind's count line by its own words, test/fixlines.ts: the rows' line comes before the placements')
        const said = game.logs.map((l) => l.text);
        for (const kind of ["table rows", "map placements", "patched files"] as const) {
          const l = fixLine(said, kind);
          if (l) log.info(`[game] matched as ${kind}: ${l[0]}`);
        }
        assert.deepEqual(fixProblems(said), []);
        const race = game.logs.find((l) => l.text.startsWith("check race:"))?.text;
        if (race) assert.match(race, /; (\d+) of \1 questions of the flow ask for it/);
      }
      else await game.waitFor(() => game.logs.some((l) => l.text.startsWith("play stopped")), 600);
    },
  },
} satisfies Tests;
