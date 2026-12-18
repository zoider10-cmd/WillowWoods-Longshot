// Stage D, the shops: the worker's shelves of a real seed (makeSeed with Shops on, this PC's local data), the entry's
// plan of them over made-up packs, goods lists and a map file (shops.ts planShops), Python's numbers, the
// declarations' count, and a sale seen in the pouch (shopsales.ts). Checked against Python seed by seed on the game's
// own files by tools/diff_shops.py.

import type { FakeGame, Tests } from "longshot/testing";
import { saleGroup } from "../src/port/streams/shops.ts";
import { FAMILIES } from "../src/families.ts";

import log from "longshot/log";
import { cutSettings } from "../src/fixed.ts";
import { optionsText, shopsOf, tablesAt, type LocalData } from "../src/pipe.ts";
import { OLD_PLACEMENT } from "../src/maker.ts";
import { makeSeed as portMakeSeed } from "../src/port/pipeline/src/seed.ts";
import { refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules64 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import {
  ACTOR_REF, BOARD_DROP, SHOP_PARAM, SLICE_MS, pinShelves, slicer, addsOf, fitOf, heldShops, rowOf, shelfActorId, shelfFlag, shelfGameName, goodsEntry, placed, planShops, pyRound, shelfName, shelfStartFlags, shopDeclarations, turnOf,
  type FitTables, type SeedShops, type ShopIO,
} from "../src/shops.ts";
import { familyOf, gives, saleOf, selectedShelf, shopAt, type Have, type ShelfCheck } from "../src/shopsales.ts";
import { byml, f, norm, sarc } from "./shopfiles.ts";
import { buyGoals, tryWords } from "../src/buydrive.ts";
import { grownBy, isTableFile } from "../src/grown.ts";
import { shelfReport } from "../src/shelfwatch.ts";
import { startShelfPoses } from "../src/shelfposes.ts";
import { info, list as actorsNear } from "longshot/actors";
import { state as gameState } from "longshot/game";
import { setUp, MAP_A } from "./main.test.ts";
import { shelfActorDecl, fitTables } from "../src/shops.ts";

const lines = (game: FakeGame, start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);

const FIT: FitTables = {
  lift: { Item_Lifted: 0.25 }, scale: {}, turn: { Item_Turned: [0, 90, 0] }, turnShop: {}, fitShop: { town: { Item_Fit: [0.5, 0.4] } }, more: {},
  poseFit: {}, poseAs: ["TBox_Shield"], modelAs: { TBox_Shield: "Shop_Shield" }, ownPose: ["Item_Posed"], long: 0.6, worn: 0.5,
  potionKeeper: "Npc_Potion", potionAdult: "Potion_Adult", nameCaps: [],
  songs: ["Item_Song"], songLook: "Item_Harp", songLookRow: "Dm_Harp",
};

const actorFile = (name: string, comps: Record<string, string>, parent?: string) =>
  byml({ ...(parent ? { $parent: `Work/Actor/${parent}.engine__actor__ActorParam.gyml` } : {}), Components: comps });
const MODEL = (n: string) => `Component/ModelInfo/${n}.engine__component__ModelInfo.bgyml`;
const POUCH = (n: string) => `Component/PouchContentParam/${n}.game__component__PouchContentParam.bgyml`;
const POSE = { ASInfoRef: "?Component/ASInfo/Pose.engine__component__ASInfo.bgyml", ASRef: "?AS/Item_Common.root.asb",
               AnimationRef: "?Component/AnimationParam/Pose.engine__component__AnimationParam.bgyml" };
const item = (name: string, more: Record<string, string> = {}, files: Record<string, Uint8Array> = {}) => sarc({
  [`Actor/${name}.engine__actor__ActorParam.bgyml`]: actorFile(name, { PouchContentRef: `?${POUCH(name)}`, ...more }),
  [POUCH(name)]: byml({}), ...files,
});

/** a made-up game: a shop "town" of one goods list, three shelves, one bundle board by the first; `filler` more actors
 *  in its map file (the Kokiri Forest's have thousands) */
function madeGame(adultPotion = false, filler = 0): { io: ShopIO; ss: SeedShops; served: Map<string, Uint8Array> } {
  const goods = (names: string[]) => byml(norm({ GoodsList: names.map((n, k) => ({ Actor: ACTOR_REF(n), StockNum: 5, PriceOffset: 0, IsDefaultFocus: k === 0, Release: { IsCheckReleaseGameData: false, ReleaseGameData: "" } })) }));
  const place = (hash: string, gyaml: string, index: number, y: number, rot?: number[]) => ({
    Gyaml: gyaml, Hash: hash, Translate: [f(index), f(y), f(0)], ...(rot ? { Rotate: rot.map(f) } : {}), Dynamic: { ShopItemIndex: { $i: index } },
  });
  const map = byml({ Actors: [
    place("0x1", "Shop_Bomb", 0, 1.0), place("0x2", "Shop_Arrow", 1, 1.0, [0, 0.5, 0]), place("0x3", "Shop_Bomb", 2, 1.0),
    { Gyaml: "Shop_Board_Bundle_Bomb", Hash: "0x9", Translate: [f(0), f(1.2), f(0)] },
    { Gyaml: "Shop_Board_Bundle_Far", Hash: "0xa", Translate: [f(9), f(1.0), f(0)] },
    ...Array.from({ length: filler }, (_, k) => ({ Gyaml: `Obj_Filler_${k % 7}`, Hash: { $i: 4096 + k }, Translate: [f(k), f(0), f(k)], Dynamic: { ShopItemIndex: { $i: k % 3 } } })),
  ] });
  const files = new Map<string, Uint8Array>([
    ["Pack/Actor/Item_Lifted.pack.zs", item("Item_Lifted", { ModelInfoRef: `?${MODEL("Item_Lifted")}` }, { [MODEL("Item_Lifted")]: byml({}) })],
    ["Pack/Actor/Item_Turned.pack.zs", item("Item_Turned")],
    ["Pack/Actor/Item_Posed.pack.zs", item("Item_Posed", POSE)],
    ["Pack/Actor/TBox_Shield.pack.zs", item("TBox_Shield")],
    ["Pack/Actor/Shop_Shield.pack.zs", item("Shop_Shield")],
    ["Pack/Actor/Npc_Town.pack.zs", sarc({ [SHOP_PARAM("Npc_Town")]: goods(["Shop_Bomb", "Shop_Arrow", "Shop_Bomb"]) })],
    ["Banc/Town/Town.bcett.byml.zs", map],
  ]);
  if (adultPotion) files.set("Pack/Actor/Npc_Potion.pack.zs", sarc({ [SHOP_PARAM("Potion")]: goods(["Shop_Bomb", "Shop_Arrow", "Shop_Bomb"]) }));
  const row = (box: number) => ({ ActorName: "Name", FmdbName: "Model", ModelAabbMin: { X: -box, Y: 0, Z: -box }, ModelAabbMax: { X: box, Y: box, Z: box }, InstanceHeapSize: 100, PreActorRenderInfoHeapSize: 200 });
  const rows: Record<string, Record<string, unknown>> = {
    Item_Lifted: row(0.1), Item_Turned: row(0.1), Item_Posed: row(0.1), TBox_Shield: row(0.2), Shop_Shield: row(0.2),
    Shop_Armor_Goron: { InstanceHeapSize: 5000, PreActorRenderInfoHeapSize: 50 }, Dm_Harp: row(0.3),
  };
  const io: ShopIO = {
    row: async (_t, key) => rows[key] ?? null,
    component: async (actor) => (rows[actor] ? { FmdbName: `${actor}_model`, ModelProjectName: actor } : null),
    load: async (path) => files.get(path) ?? null,
    exists: (path) => files.has(path),
    wait: async () => {},
  };
  const ss: SeedShops = {
    shelves: [["town", 0, "Shop_Bomb", "Item_Lifted", 40, "Flag_A"], ["town", 1, "Shop_Arrow", "TBox_Shield", 15, "Flag_B"], ["town", 2, "Shop_Bomb", "Item_Posed", 300, "HavePlayedGetEvent.Shelf_C"]],
    shops: [{ key: "town", params: adultPotion ? ["Npc_Town", "Potion_Adult"] : ["Npc_Town"], areas: ["Town"], files: ["Banc/Town/Town.bcett.byml.zs"] }],
    fit: FIT,
  };
  return { io, ss, served: files };
}

const shelf = (id: string, item: string, price: number, at: [number, number, number]): ShelfCheck => ({
  area: "Town", name: id, folder: "Town", at, shelf: { flag: `F_${id}`, item, price },
} as unknown as ShelfCheck);

export default {
  "Shelf pricing groups match observed upgrade and heart gains": (_game, assert) => {
    const before: Have = { rupees: 0, maxLife: 12, items: {} };
    const names = [...FAMILIES.flat(2), "Item_Bottle", "Obj_Heart_Piece", "Obj_Heart_Container"];
    for (const item of names) for (const gain of names) {
      const after = gain.startsWith("Obj_Heart_") ? { ...before, maxLife: 16 } : before;
      assert.equal(gives(item, before, after, [gain]), saleGroup(item) === saleGroup(gain), item + " / " + gain);
    }
  },
  "pure: Python's round, the shelves' fit and turn, the goods entry, the declarations' count": {
    fake: true, run: async (_game, assert) => {
      assert.equal(pyRound(2.675, 2), 2.67);    // (the double under 2.675)
      assert.equal(pyRound(0.125, 2), 0.12);    // (an exact half: to even)
      assert.equal(pyRound(0.135, 2), 0.14);
      assert.equal(pyRound(-0.019999, 2), -0.02);
      assert.deepEqual(fitOf(FIT, "town", "Item_Fit", null), [0.5, 0.4]);
      assert.deepEqual(fitOf(FIT, "other", "Item_Lifted", null), [0.25, 1]);
      // (a long model made smaller: 1.2 m against 0.6 m)
      assert.deepEqual(fitOf(FIT, "town", "Item_Long", [[-0.6, 0, 0], [0.6, 0.1, 0]]), [0, 0.5]);
      // (one reaching under its origin lifted that much)
      assert.deepEqual(fitOf(FIT, "town", "Item_Low", [[0, -0.19, 0], [0.1, 0.1, 0.1]]), [0.19, 1]);
      assert.deepEqual(turnOf(FIT, "town", "Item_Turned"), [0, 90, 0]);
      assert.equal(turnOf(FIT, "town", "TBox_Shield"), null);
      assert.deepEqual(goodsEntry("Shop_Rando_town_0", "Flag_A", { IsDefaultFocus: true }),
        { IsDefaultFocus: true, Actor: ACTOR_REF("Shop_Rando_town_0"), Release: { IsCheckReleaseGameData: true, ReleaseGameData: "Flag_A" }, StockNum: 1 });
      assert.equal(shelfName("kokiri_1"), "Shop_Rando_kokiri_1");
      assert.equal(shopDeclarations(null), 0);
    },
  },
  "planShops: a made-up shop's shelves, goods list, placements and board": {
    fake: true, run: async (_game, assert) => {
      const { io, ss } = madeGame();
      const sh = await planShops(ss, io, null, ["RSDB/ActorInfo.Product.100.rstbl.byml.zs", "RSDB/PouchActorInfo.Product.100.rstbl.byml.zs"]);
      assert.deepEqual(sh.S.map((s) => [s.id, s.item, s.price, shelfFlag(s), s.g, s.lift ?? 0, s.scale ?? 1]),
        [["town_0", "Item_Lifted", 40, "Flag_A", "Shop_Bomb", 0.25, 1], ["town_1", "TBox_Shield", 15, "Flag_B", "Shop_Arrow", 0, 1],
         ["town_2", "Item_Posed", 300, "HavePlayedGetEvent.Shelf_C", "Shop_Bomb", 0, 1]]);
      assert.equal(sh.S[2].flag, "~Shelf_C");   // (kept short)
      // (the item's pouch content and its own model file where its pack has it; a shield a copy of the game's shelf of
      //  it, its own model kept; a posed item whose AS is the game's shared file: no pose, its model's values)
      assert.deepEqual(addsOf(sh.S[0]), [["PouchContentRef", "Item_Lifted"], ["ModelInfoRef", "Item_Lifted"]]);
      assert.equal(sh.S[0].m, undefined);
      assert.equal(sh.S[0].a, undefined);
      assert.equal(sh.S[1].f, "Shop_Shield");
      assert.equal(sh.S[1].m, undefined);
      assert.deepEqual(addsOf(sh.S[1]), [["PouchContentRef", "TBox_Shield"]]);
      assert.deepEqual(addsOf(sh.S[2]), [["PouchContentRef", "Item_Posed"]]);
      assert.deepEqual(sh.S[2].m, { FmdbName: "Item_Posed_model", ModelProjectName: "Item_Posed" });
      // (its row: the item's name, the heaps the bigger of the item's and the Goron Tunic shelf's, and 32768 more)
      assert.deepEqual(sh.h, [5000 + 32768, 50 + 32768]);
      // (and a shield's the model fields of the game's shelf it is shown as)
      assert.deepEqual(rowOf(sh, sh.S[1]), { ActorName: "Name", InstanceHeapSize: 5000 + 32768, PreActorRenderInfoHeapSize: 200 + 32768,
        FmdbName: "Model", ModelAabbMin: { X: -0.2, Y: 0, Z: -0.2 }, ModelAabbMax: { X: 0.2, Y: 0.2, Z: 0.2 } });
      assert.deepEqual(rowOf(sh, sh.S[0]), { ActorName: "Name", InstanceHeapSize: 5000 + 32768, PreActorRenderInfoHeapSize: 200 + 32768 });
      // the goods list: each place sold, its other keys kept
      assert.equal(sh.G.length, 1);
      assert.equal(sh.G[0][0], "Npc_Town");
      assert.deepEqual(sh.G[0][1].map(([i, s, keep]) => [i, s, keep]), [[0, 0, { IsDefaultFocus: true }], [1, 1, { IsDefaultFocus: false }], [2, 2, { IsDefaultFocus: false }]]);
      // the map file: each shelf by its actor and place in the row; lifted where it is; the board by the first
      assert.deepEqual(sh.F, ["Banc/Town/Town.bcett.byml.zs"]);
      assert.deepEqual(sh.P, [[0, "0x1", 0, 1], [0, "0x2", 1], [0, "0x3", 2]]);   // (the game's Y where lifted)
      assert.deepEqual(sh.P.map((p) => placed(sh, p).y), [1.25, null, null]);
      assert.deepEqual(sh.B, [[0, "0x9", 1.20000005]]);   // (float32 in 9 digits)
      assert.equal(Math.fround(sh.B[0][2]), Math.fround(1.2));
      assert.equal(BOARD_DROP, 2000);
      // (shelves 3, rows 2, a goods list, a map file)
      assert.equal(shopDeclarations(sh), 3 + 2 + 1 + 1);
      assert.deepEqual(shelfStartFlags(ss), ["Flag_A", "Flag_B", "HavePlayedGetEvent.Shelf_C"]);
    },
  },
  "planShops: the adult potion shop's list in its keeper's pack; an earlier seed's served changes read past by its plan": {
    fake: true, run: async (_game, assert) => {
      const { io, ss } = madeGame(true);
      // (the adult's list is a member of its keeper's pack, under the child's list's name: the keeper changed)
      const sh = await planShops(ss, io, null, ["a", "b"]);
      assert.deepEqual(sh.G.map(([m]) => m), ["Npc_Town"]);
      assert.equal(sh.K?.[0], "Npc_Potion");
      assert.deepEqual(sh.K?.[1].map(([i, k]) => [i, k]), [[0, 0], [1, 1], [2, 2]]);
      assert.equal(shopDeclarations(sh), 3 + 2 + 1 + 1 + 1);
      const one = await planShops({ ...ss, shops: ss.shops.map((x) => ({ ...x, params: ["Npc_Town"] })) }, io, null, ["a", "b"]);
      const town = { ...ss, shops: ss.shops.map((x) => ({ ...x, params: ["Npc_Town"] })) };
      // the served list of a seed in force: its shelf actor where the game's was; the plan before says it was changed
      const served = { ...io, load: async (p: string) => {
        if (p !== "Pack/Actor/Npc_Town.pack.zs") return io.load(p);
        return sarc({ [SHOP_PARAM("Npc_Town")]: byml(norm({ GoodsList: [0, 1, 2].map((i) => ({ Actor: ACTOR_REF(`Shop_Rando_town_${i}`), StockNum: 1, IsDefaultFocus: i === 0 })) })) });
      } };
      await assert.rejects(planShops(town, served, null, ["a", "b"]), /not Shop_Bomb/);
      const again = await planShops(town, served, one, ["a", "b"]);
      assert.deepEqual(again.G[0][1].map(([i]) => i), [0, 1, 2]);
      // a missing shelf placement stops it, named
      const noMap = { ...io, load: async (p: string) => (p.startsWith("Banc/") ? byml({ Actors: [] }) : io.load(p)) };
      await assert.rejects(planShops(town, noMap, null, ["a", "b"]), /town: the map files have 0 of its 3 shelves/);
    },
  },
  "the work spread over frames: a slow shelf plan (a map file of thousands of actors) waits for a frame each SLICE_MS, the same plan": {
    fake: true, run: async (_game, assert) => {
      // (w2shops3: the Kokiri Forest's map file read whole in one frame ran past Longshot's 50 ms, the job was cut and
      //  the seed never made. A made-up clock here, a millisecond each time it is read: as slow as the game is)
      const FILLER = 1500;
      const { io, ss } = madeGame(false, FILLER);
      const quick = await planShops(ss, io, null, ["a", "b"]);
      let clock = 0, frames = 0, ticks = 0, most = 0;
      const slow: ShopIO = { ...io, now: () => { ticks++; return clock++; }, wait: async () => { frames++; most = Math.max(most, ticks); ticks = 0; } };
      const sh = await planShops(ss, slow, null, ["a", "b"]);
      log.info(`[measure] a map file of ${FILLER + 5} actors: ${frames} frames, at most ${most} clock reads in one`);
      assert.deepEqual(sh, quick);
      // (an actor a step: about one frame every SLICE_MS actors, and never a frame's work past it)
      assert.ok(frames >= FILLER / (SLICE_MS + 1), `${frames} frames for ${FILLER} actors`);
      assert.ok(most <= SLICE_MS + 2, `${most} steps in one frame`);
      // the read-back too
      frames = 0; most = 0;
      await heldShops(sh, "M01234567", slow);
      assert.ok(frames >= FILLER / (SLICE_MS + 1), `the read-back: ${frames} frames`);
      assert.ok(most <= SLICE_MS + 2, `the read-back: ${most} steps in one frame`);
      // (the slicer: no wait while under SLICE_MS, one past it)
      let t = 0, waits = 0;
      const work = slicer({ now: () => t, wait: async () => { waits++; } });
      t = SLICE_MS - 1; await work.step();
      assert.equal(waits, 0);
      t = SLICE_MS; await work.step();
      assert.equal(waits, 1);
      assert.equal(work.waits, 1);
    },
  },
  "the work spread over frames, timed: no frame of the plan or its read-back past a few ms (this PC's clock)": {
    fake: true, run: async (game, assert) => {
      const { io, ss } = madeGame(false, 3000);
      let last = Date.now(), most = 0, frames = 0;
      const timed: ShopIO = { ...io, now: () => Date.now(), wait: async () => { most = Math.max(most, Date.now() - last); frames++; await game.frames(1); last = Date.now(); } };
      const sh = await planShops(ss, timed, null, ["a", "b"]);
      most = Math.max(most, Date.now() - last);
      await heldShops(sh, "M01234567", timed);
      most = Math.max(most, Date.now() - last);
      log.info(`[measure] a map file of 3005 actors over ${frames} frames, the longest ${most} ms (optimized ${game.optimized}, cpuScale ${game.cpuScale})`);
      // (SLICE_MS and one step past it: a ceiling only on a release build, whose engine is the game's speed)
      if (game.optimized) assert.ok(most <= 25 * Math.max(1, game.cpuScale), `${most} ms in one frame`);
    },
  },
  "the fixes check lets the shops' tables be served bigger: the plan names each by its file in the game (w2shops5)": {
    fake: true, run: async (_game, assert) => {
      const file = "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs";
      // (the game's plan: tablePath's whole file names; Node's harness: the tables' bare names)
      assert.ok(isTableFile(file, ["RSDB/ActorInfo.Product.111.rstbl.byml.zs", file]));
      assert.ok(isTableFile(file, ["RSDB/ActorInfo", "RSDB/PouchActorInfo"]));
      assert.ok(!isTableFile(file, []));
      assert.ok(!isTableFile(file, ["RSDB/PouchActor"]));
      assert.ok(!isTableFile("RSDB/GameActorInfo.Product.111.rstbl.byml.zs", [file]));
      // (one helper for every seed patch that adds rows: the shops' and the drops' both named, in their order)
      const shops = { tables: [file, "RSDB/ActorInfo.Product.111.rstbl.byml.zs"], why: "the shops' rows" };
      const drops = { tables: ["RSDB/PouchActorInfo"], why: "the drops' 3 pick-ups' rows" };
      assert.equal(grownBy(file, [shops, drops]), "the shops' rows and the drops' 3 pick-ups' rows");
      assert.equal(grownBy("RSDB/ActorInfo.Product.111.rstbl.byml.zs", [shops, drops]), "the shops' rows");
      assert.equal(grownBy("Pack/Actor/Obj_Goron_Statue_A_01.pack.zs", [shops, drops]), null);
      assert.equal(grownBy(file, []), null);
    },
  },
  "Bug 299: the Lens and token use a shelf pose without putting the cursor below or above them": {
    fake: true, run: async (_game, assert) => {
      // A saved plan records the original shelf Y and the old static model's lift.
      const base = { id: "kokiri_2", price: 11, flag: "~A", g: "Shop_DekuNutBundle_01" };
      const S = [{ ...base, item: "Item_GlassTruth", lift: -0.67 },
        { ...base, id: "kokiri_3", item: "Item_Token_Gold", lift: 0.19 },
        { ...base, id: "kokiri_0", item: "Obj_Heart_Container", lift: 0.02 }];
      const sh = { S } as unknown as Parameters<typeof placed>[0];
      for (const k of [0, 1]) {
        const s = S[k], d = shelfActorDecl(s);
        assert.equal(d.from, "Shop_Weapon_Shield_Deku", s.item + ": a static shelf has no animation graph for the model offset");
        assert.deepEqual(d.add, ["PouchContentRef", "ModelInfoRef", "ASInfoRef", "AnimationRef"].map(ref => ({ ref, from: s.item })));
        assert.equal(placed(sh, [0, "1", k, 5]).y, 5 + [0.05, 0.08][k]);
      }
      assert.equal(shelfActorDecl(S[2]).from, "Shop_Item_Base");
      assert.equal(placed(sh, [0, "1", 2, 5]).y, 5.02);
      assert.deepEqual(S.map(s => s.lift), [-0.67, 0.19, 0.02]);
    },
  },
  "Bug 299: pose each matching shelf once in play, including a reload, without moving its actor": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some(l => /^(new seed:|no seed:)/.test(l.text)), 3000);
      game.fresh();
      await game.frames(1);
      game.enterMap("KokiriForest_Child");
      await game.waitFor(() => game.logs.some(l => l.text.includes("played anyway (trust")), 1800);
      const lens = shelfGameName("M6c0221f4", "kokiri_2"), token = shelfGameName("M6c0221f4", "kokiri_3");
      game.setActor("existing", { file: lens });
      await game.frames(2);
      assert.equal(gameState().mode, "play");
      assert.equal(actorsNear({ file: lens }).length, 1);
      const calls: unknown[] = [];
      const before = game.actorWrites.length;
      const common = { price: 10, flag: "A", g: "Shop_Heart" };
      startShelfPoses([{ ...common, id: "kokiri_2", item: "Item_GlassTruth" },
        { ...common, id: "kokiri_3", item: "Item_Token_Gold" },
        { ...common, id: "kokiri_0", item: "Obj_Heart_Container" }], (actor, pose) => {
        calls.push([info(actor)?.file, pose.bone, pose.mode, pose.translation?.y, pose.rotation?.roll ?? 0]);
        return true;
      });
      game.setState({ mode: "movie" });
      game.setActor("token", { file: token });
      game.setActor("other", { file: shelfGameName("M6c0221f4", "kokiri_0") });
      game.setActor("foreign", { file: shelfGameName("M12345678", "kokiri_3") });
      game.setActor("ordinary", { file: "Item_GlassTruth" });
      await game.frames(3);
      assert.equal(calls.length, 0);
      game.setState({ mode: "play" });
      await game.frames(40);
      const glasses = [lens, "Root", "set", 0.19, 180], skull = [token, "Root", "set", 0.25, 0];
      assert.deepEqual(calls, [glasses, skull]);
      game.removeActor("existing");
      await game.frames(2);
      game.setActor("again", { file: lens });
      await game.frames(3);
      assert.deepEqual(calls, [glasses, skull, glasses]);
      assert.deepEqual(game.actorWrites.slice(before).filter(w => w.position != null || w.rotation != null), []);
    },
  },
  "each shelf actor's component changes can be made into its pack: no path through a GameParameterTable's \"?\" entry (w2shops11)": {
    fake: true, run: async (_game, assert) => {
      // (Longshot's pack maker, game/crates/content/src/pack.rs: a change's path goes on through a value that names a
      //  file only when it is "Work/<path>.gyml"; any other value on the way refuses the whole pack: "its path goes
      //  through a value that is not a container". In w2shops11 that refused all 64 shelves' packs, and the game
      //  placed none of them: every shop's shelves stood empty)
      const files: Record<string, unknown> = {
        // (Shop_Item_Base's own, as the game's pack has them)
        GameParameterTableRef: { Category: "GameParameterTableDefault", Components: {
          ItemPutInPouchParam: "?GameParameter/ItemPutInPouchParam/ShopItem_Common.game__shop__ItemPutInPouchParam.bgyml",
          PriceParam: "?GameParameter/PriceParam/Shop_Item_Base.game__pouchcontent__PriceParam.bgyml" } },
        ModelInfoRef: { ModelProjectName: "Dummy", FmdbName: "Dummy", DebugModelScale: { X: 1, Y: 1, Z: 1 } },
      };
      const refused = (ref: string, path: string): string | null => {
        let at: unknown = files[ref.endsWith("Ref") ? ref : `${ref}Ref`];
        if (at === undefined) return null;   // (a component Shop_Item_Base lacks: not this check's)
        const parts = path.split("/");
        for (const [k, part] of parts.entries()) {
          if (typeof at === "string") return /^Work\/.+\.gyml$/.test(at) ? null : `${ref} ${path}: through ${parts.slice(0, k).join("/")} = ${at}`;
          if (at === null || typeof at !== "object") return null;
          at = (at as Record<string, unknown>)[part];
          if (at === undefined) return null;   // (a path added to the copy)
        }
        return null;
      };
      const { io, ss } = madeGame();
      const sh = await planShops(ss, io, null, ["a", "b"]);
      const shelves = [...sh.S, { ...sh.S[0], id: "kokiri_5", m: { "DebugModelScale/X": 0.55, "DebugModelScale/Y": 0.55, "DebugModelScale/Z": 0.55 } }];
      const bad: string[] = [];
      for (const s of shelves) {
        const d = shelfActorDecl(s);
        for (const [ref, change] of Object.entries(d.components)) {
          for (const path of Object.keys(change as Record<string, unknown>)) {
            const why = refused(ref, path);
            if (why) bad.push(`${s.id}: ${why}`);
          }
        }
      }
      assert.deepEqual(bad, []);
      // (the price is still the shelf's: its PouchActorInfo row, the field the game's own shelves have it in)
      assert.ok(sh.S.every((s) => typeof s.price === "number" && s.price > 0));
    },
  },
  "the buy drive's look at the counter: each shelf's flag live and its actor by the shelves (w2shops10)": {
    fake: true, run: async (_game, assert) => {
      const sh = { S: [
        { id: "kokiri_0", item: "Item_Boomerang", price: 11, flag: "~Pouch_Amiibo", g: "Shop_Heart" },
        { id: "kokiri_2", item: "Obj_Heart_Container", price: 12, flag: "IsGet.Shop_DekuStick", g: "Shop_DekuNutBundle_01" },
        { id: "goron_1", item: "Item_Bow", price: 40, flag: "~Armor_Mask_Base", g: "Shop_Bottle_RedPotion" },
      ] } as unknown as Parameters<typeof shelfReport>[0];
      const live: Record<string, number> = { "HavePlayedGetEvent.Pouch_Amiibo": 1, "IsGet.Shop_DekuStick": 0 };
      // (the flag read by its whole name, the "~" head put back; the actor known by the map's Gyaml, Shop_<mod>_<id>)
      const r = shelfReport(sh, "kokiri", (n) => live[n], [{ file: "Shop_M6c0221f4_ShelfKokiri0" }, { file: "Shop_Board_SoldOut" }, { file: "Npc_Kokiri_001_Shop_Child_ShortStock" }]);
      assert.deepEqual([r.forSale, r.standing, r.all], [1, 1, 2]);
      assert.ok(r.line.includes("kokiri_0=Item_Boomerang HavePlayedGetEvent.Pouch_Amiibo=1 standing"), r.line);
      assert.ok(r.line.includes("kokiri_2=Obj_Heart_Container IsGet.Shop_DekuStick=0 NOT standing"), r.line);
      assert.ok(r.line.endsWith("other shop actors: Shop_Board_SoldOut"), r.line);
      assert.ok(!r.line.includes("goron_1"), r.line);
      // (a flag the game's list has not: said so, not taken for 0)
      assert.ok(shelfReport(sh, "kokiri", () => undefined, []).line.includes("HavePlayedGetEvent.Pouch_Amiibo=none NOT standing"));
    },
  },
  "test pins on shelves (item and price), and the buy drive's goals from them": {
    fake: true, run: async (_game, assert) => {
      const { io, ss } = madeGame();
      assert.equal(pinShelves(ss, new Map()), ss);
      const pinned = pinShelves(ss, new Map([["town_1", ["Item_Turned", 12] as const], ["town_2", ["Item_Lifted", null] as const]]))!;
      assert.deepEqual(pinned.shelves.map((x) => [x[3], x[4], x[5]]), [["Item_Lifted", 40, "Flag_A"], ["Item_Turned", 12, "Flag_B"], ["Item_Lifted", 300, "HavePlayedGetEvent.Shelf_C"]]);
      // (the drive: the Kokiri shelves, another item first (fewest moves), then two Heart Containers, hurt then full)
      const S = (id: string, item: string, price: number) => ({ id, item, price, flag: "F", g: "Shop_X" });
      // (a rupee is no goal: at 99 rupees the wallet is full and the keeper sells none (w2shops13, tries 5-8 at the blue
      //  rupee); nor a bundle, counted as ammunition)
      const sh = { S: [S("kokiri_0", "Obj_Heart_Container", 13), S("kokiri_2", "Obj_Heart_Container", 12), S("kokiri_3", "TBox_Rupee_Blue", 10),
        S("kokiri_1", "Item_BombchuBundle_Small", 10), S("kokiri_4", "Item_Boomerang", 11), S("kokiri_6", "Item_Boomerang", 999), S("market_1", "Obj_Heart_Container", 5)] } as never;
      const goals = buyGoals(sh);
      assert.deepEqual(goals.map((g) => [g.key, g.item, g.price, g.hurt]), [["kokiri_4", "Item_Boomerang", 11, null], ["kokiri_2", "Obj_Heart_Container", 12, true], ["kokiri_0", "Obj_Heart_Container", 13, false]]);
      // (the cursor from the bottom-left, kokiri_2 (ShopItemIndex 02): the bottom row 2, 3, 6, 7, the top row 0, 1, 4, 5 by
      //  the shelves' ids, as w2shops12's and 13's pictures show them: HOME and nothing more bought kokiri_2's HC, HOME and
      //  RIGHT twice the Iron Boots of kokiri_6)
      assert.equal(tryWords(goals[0], 0), "moves DOWN,LEFT,LEFT,LEFT,UP,RIGHT,RIGHT pages 2");
      assert.equal(tryWords(goals[1], 1), "moves DOWN,LEFT,LEFT,LEFT pages 1");
      assert.equal(tryWords(goals[2], 0), "moves DOWN,LEFT,LEFT,LEFT,UP pages 2");
      // (the planned shelves of the pins: their item's rows and pack, as any)
      const plan = await planShops(pinned, io, null, ["a", "b"]);
      assert.deepEqual(plan.S.map((x) => [x.item, x.price]), [["Item_Lifted", 40], ["Item_Turned", 12], ["Item_Lifted", 300]]);
    },
  },
  "heldShops: a start's read-back of the shelves, goods list, placements and board as the content module made them": {
    fake: true, run: async (_game, assert) => {
      const { io, ss } = madeGame();
      const sh = await planShops(ss, io, null, ["a", "b"]);
      const W = "M01234567", name = (k: number) => shelfGameName(W, sh.S[k].id);
      assert.equal(shelfActorId("kmedicine_5"), "ShelfKmedicine5");
      assert.equal(name(0), "Shop_M01234567_ShelfTown0");
      // (served as the content module's patches make them)
      const entry = (k: number) => goodsEntry(name(k), shelfFlag(sh.S[k]), {});
      const place = (hash: string, k: number, y: number) => ({ Gyaml: name(k), Hash: hash, Translate: [f(k), f(y), f(0)] });
      const served = (priceOff: number, model = "Model"): ShopIO => ({
        ...io,
        row: async (table, key) => {
          const k = sh.S.findIndex((_, i) => name(i) === key);
          if (k < 0) return io.row(table, key);
          return table === "PouchActorInfo" ? { BuyingPrice: sh.S[k].price + priceOff } : { ActorName: "x", FmdbName: model };
        },
        load: async (path) => path === "Pack/Actor/Npc_Town.pack.zs"
          ? sarc({ [SHOP_PARAM("Npc_Town")]: byml(norm({ GoodsList: [0, 1, 2].map(entry) })) })
          : path.startsWith("Banc/") ? byml({ Actors: [place("0x1", 0, 1.25), place("0x2", 1, 1.0), place("0x3", 2, 1.0),
              { Gyaml: "Shop_Board_Bundle_Bomb", Hash: "0x9", Translate: [f(0), f(Math.fround(1.2) - BOARD_DROP), f(0)] }] })
          : io.load(path),
      });
      const held = await heldShops(sh, W, served(0));
      assert.deepEqual(held, { shelves: 3, goods: 3, places: 3, boards: 1, wrong: [] });
      const off = await heldShops(sh, W, served(1));
      assert.equal(off.shelves, 0);
      assert.match(off.wrong[0], /price 41/);
      // (the content stage's own row, copied from Shop_Item_Base, applied first: its dummy model)
      const dummy = await heldShops(sh, W, served(0, "dammy_san"));
      assert.equal(dummy.shelves, 0);
      assert.match(dummy.wrong[0], /the row's model dammy_san, not Model/);
      // (the game's own files: none of it)
      const none = await heldShops(sh, W, io);
      assert.deepEqual([none.shelves, none.goods, none.places, none.boards], [0, 0, 0, 0]);
    },
  },
  "Bug 574: a third item at the same price does not hide a paid key without a gain signal": (_game, assert) => {
    const key = "Item_Dungeon_SmallKey";
    const one = shelf("one", key, 10, [0, 0, 0]), two = shelf("two", key, 10, [0, 0, 0]);
    const other = shelf("other", "Item_Bomb", 10, [0, 0, 0]);
    const all = [one, other, two];
    const paid: Have = { rupees: 89, maxLife: 12, items: {} };
    assert.equal(saleOf(all, paid, paid, [], false, two), null);
    assert.equal(saleOf(all, paid, paid, [], true, two), two);
    assert.equal(saleOf(all, paid, paid, [], true), null);
    assert.equal(saleOf(all, paid, paid, ["Item_Bomb"], false, two), other);
    assert.equal(saleOf([one, other], paid, paid, [], true, two), null);
  },
  "Bug 574: identical small keys credit the shelf selected at payment": (_game, assert) => {
    const key = "Item_Dungeon_SmallKey";
    const well = shelf("well", key, 10, [0, 0, 0]);
    const spirit = shelf("spirit", key, 10, [0, 0, 0]);
    const before: Have = { rupees: 99, maxLife: 12, items: {} };
    const after = { ...before, rupees: 89 };
    const indices = new Map([[well.shelf.flag, 0], [spirit.shelf.flag, 6]]);
    const both = [well, spirit];
    assert.equal(selectedShelf(both, indices, 0, 10), well);
    assert.equal(selectedShelf(both, indices, 6, 10), spirit);
    assert.equal(selectedShelf(both, indices, 6, 20), undefined);
    assert.equal(selectedShelf(both, indices, -1, 10), undefined);
    assert.equal(selectedShelf([well], indices, 6, 10), undefined);
    assert.equal(selectedShelf([well, well], indices, 0, 10), undefined);
    for (const [first, selected] of [[well, spirit], [spirit, well]]) {
      const pair = [first, selected];
      assert.equal(saleOf(pair, before, after, [key], false, selected)?.name, selected.name);
      assert.equal(saleOf(pair, before, after, [], false, selected), null);
      assert.equal(saleOf(pair, before, after, [], true, selected)?.name, selected.name);
      assert.equal(saleOf(pair, before, after, [key], false), null);
      assert.equal(saleOf([first], before, after, [key], false)?.name, first.name);
    }
  },
  "sales: the shelf Link stands at, an item seen given, a sale told apart by the rupees": {
    fake: true, run: async (_game, assert) => {
      // (a shop's shelves are its checks at the shop's own place)
      const shelves = [shelf("a", "Item_Bomb", 40, [0, 0, 0]), shelf("b", "Item_Arrow", 40, [0, 0, 0]), shelf("c", "Item_Far", 10, [500, 0, 0])];
      const near = shopAt(shelves, "Town", { x: 1, y: 0, z: 0 });
      assert.deepEqual(near.map((s) => s.name), ["a", "b"]);
      assert.deepEqual(shopAt(shelves, "Elsewhere", { x: 0, y: 0, z: 0 }), []);
      const before: Have = { rupees: 100, maxLife: 12, items: { Item_Bomb: 0, Item_Arrow: 0 } };
      const after: Have = { rupees: 60, maxLife: 12, items: { Item_Bomb: 1, Item_Arrow: 0 } };
      assert.ok(gives("Item_Bomb", before, after, []));
      assert.ok(!gives("Item_Arrow", before, after, []));
      // (a family's tier in either spelling the pouch holds it by: the Bow granted as Weapon_Range_Bow)
      assert.equal(familyOf("Armor_Adult_Gauntlet_Gold"), familyOf("Item_Gauntlet_Gold"));
      assert.ok(familyOf("Weapon_Range_Bow") >= 0);
      assert.ok(gives("Item_Range_Bow", before, { ...before, rupees: 60 }, ["Weapon_Range_Bow"]));
      // (two shelves at one price: told apart by what Link gained; an unseen gain waits, then is marked nowhere)
      assert.equal(saleOf(near, before, { ...after, items: before.items }, [], false), null);
      assert.equal(saleOf(near, before, { ...after, items: before.items }, [], true), null);
      assert.equal(saleOf(near, before, after, [], false)?.name, "a");
    },
  },
  "the real seed maker with Shops on: every shelf an item, a price and a flag; the goods lists and map files named": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts)"); return; }
      setFrameWait(() => game.frames(1));   // (the runner's seed jobs wait for its game's frames)
      await readTestVariants();   // (the cut's overworld variant, test/rules.ts)
      const settings = { ...cutSettings(), rando_shops: 1, rando_shop_shelves: 1 };
      const data = { world, tables, placement: OLD_PLACEMENT, rules: rules64 } as unknown as LocalData;
      const out = portMakeSeed(optionsText(settings), world as never, tablesAt(data, OLD_PLACEMENT), { seed: 11, crlf: false, placement: OLD_PLACEMENT });
      assert.equal(out.outcome, "made", out.message ?? "");
      const ss = shopsOf(out, data).shops!;
      assert.ok(ss && ss.shelves.length >= 40, `${ss?.shelves.length} shelves`);
      assert.equal(new Set(ss.shelves.map((s) => s[5])).size, ss.shelves.length);
      assert.ok(ss.shelves.every(([, , , it, price]) => typeof it === "string" && price >= 0));
      assert.ok(ss.shops.every((s) => s.files.length > 0 && s.params.length > 0), JSON.stringify(ss.shops.filter((s) => !s.files.length).map((s) => s.key)));
      // the Kokiri shop's shelves: the seed's items there
      const kokiri = ss.shelves.filter(([k]) => k === "kokiri");
      assert.ok(kokiri.length >= 3, `${kokiri.length} Kokiri shelves`);
    },
  },
  "real game: a seed with shops made (start 1); its shelves, goods lists and map files read back as it says (start 2)": {
    game: true, timeout: 3600, run: async (game, assert) => {
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|check:|no seed:)/.test(l.text)), 1800);
      for (const l of game.logs) if (/^(new seed:|no seed:|seed maker:|content: \d+ shop|check flags)/.test(l.text)) log.info(`[game] ${l.text}`);
      assert.deepEqual(lines(game, "no seed:"), []);
      if (!game.logs.some((l) => l.text.startsWith("check:"))) return;   // (start 1: the seed made)
      await game.waitFor(() => lines(game, "check shops:").length > 0, 1800);
      for (const l of lines(game, "check shops:")) log.info(`[game] ${l}`);
      assert.match(lines(game, "check shops: ")[0] ?? "",
        /^check shops: (\d+) of \1 shelf actors with their rows and price, (\d+) of \2 goods places, (\d+) of \3 shelf placements, (\d+) of \4 boards away, as the seed says$/);
      // (with play: Link put in the Kokiri shop, the actors round him)
      if (game.logs.some((l) => l.text.startsWith("drive: shop kokiri:"))) {
        await game.waitFor(() => game.logs.some((l) => /^drive: (shop kokiri: (time up|never)|end)/.test(l.text)), 900);
        for (const l of game.logs) if (/^drive: (near )?shop kokiri/.test(l.text)) log.info(`[game] ${l.text}`);
        assert.ok(game.logs.some((l) => /^drive: near shop kokiri: .*Shelf/.test(l.text)), "a shelf actor of the seed's in the Kokiri shop");
      }
    },
  },
  "shelf poses: the boomerang stands up, a shield in the game's own shelf pose sits as the game's does, the Longshot and the hammer kept on their spot (the owner, w2shops12's t1-4.png)": {
    fake: true, run: async (_game, assert) => {
      const T = fitTables((tables as { consts: Record<string, unknown> }).consts);
      const box = (lo: number[], hi: number[]) => [lo, hi] as unknown as Parameters<typeof fitOf>[3];
      // (the boomerang's model is 6 cm thick in Y: unturned it lay flat at the shelf's back. Turned like the Mirror
      //  Shield it stands with its face to the shop, its lowest point 0.27 m under its origin)
      assert.deepEqual(turnOf(T, "kokiri", "Item_Boomerang"), [1.57, 0, 0]);
      assert.deepEqual(fitOf(T, "kokiri", "Item_Boomerang", box([-0.29, -0.031, -0.108], [0.038, 0.031, 0.274])), [0.3, 1]);
      // (a shield shown by a copy of the game's own shelf of it, with its pose, sits as the game's: no lift, its size;
      //  0.35 m up its top went behind the shelf above. Every shop, the Potion Shops' arches too: the game's own
      //  Hylian Shield shelf is in Kakariko's)
      for (const shop of ["kokiri", "medicine", "kmedicine", "goron"]) {
        assert.deepEqual(fitOf(T, shop, "TBox_Shield_Hylian", box([-0.153, -0.078, -0.396], [0.437, 0.185, 0.336])), [0, 1], shop);
        assert.deepEqual(fitOf(T, shop, "TBox_Shield_Deku", null), [0, 1], shop);
        assert.equal(turnOf(T, shop, "TBox_Shield_Hylian"), null);
      }
      // (the Longshot has the Hookshot's turn, and its length on the shelf: 0.71 m at 0.62, the Hookshot 0.55 at 0.8)
      assert.deepEqual(turnOf(T, "kokiri", "Item_Longshot"), [0, 3.14, 0]);
      assert.deepEqual(fitOf(T, "kokiri", "Item_Longshot", box([-0.682, -0.152, -0.152], [0.032, 0.153, 0.156])), [0.09, 0.62]);
      // (the hammer, 1.78 m from its head to its handle's end along Z, pointed at the viewer: laid across, 0.6 m long)
      assert.deepEqual(turnOf(T, "kokiri", "Item_Hammer"), [0, 1.57, 0]);
      assert.deepEqual(fitOf(T, "kokiri", "Item_Hammer", box([-0.446, -0.276, -0.329], [0.219, 0.277, 1.454])), [0.1, 0.34]);
      // (and Way 1's, kept: the Mirror Shield, the bow, the Kokiri Sword, the Hookshot)
      assert.deepEqual(turnOf(T, "kokiri", "Item_Shield_Mirror"), [1.57, 0, 0]);
      assert.deepEqual(turnOf(T, "kokiri", "Item_Range_Bow"), [0, 1.57, 1.57]);
      assert.deepEqual(turnOf(T, "kokiri", "Item_Sword_Kokiri"), [0, 1.57, 1.57]);
      assert.deepEqual(turnOf(T, "kokiri", "Item_Hookshot"), [0, 3.14, 0]);
    },
  },
} satisfies Tests;
