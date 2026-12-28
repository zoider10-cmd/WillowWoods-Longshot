// What a shop shelf shows (seen on two PCs, 2026-12-24): a dungeon's own Boss Key and key ring and the
// Triforce Piece in our own models, as a chest shows them; the Silver and the Golden Gauntlets in their held-up pose
// (without it they are the worn pair, a glove at each side of the shop, 1.4 m up: nothing on the shelf, over the counter
// or over Link's head). The shelf's actor is what all three show. Through the real content module.
import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { giftHash } from "../src/gifts.ts";
import { TRIFORCE_ITEM } from "../src/triforce.ts";
import { PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import type { KeysPlan } from "../src/keys.ts";
import { ACTOR_REF, SHOP_PARAM, fitTables, heldShops, placed, planShops, rowOf, shelfActorDecl, shelfActorId, shopDeclarations, type SeedShops, type ShelfPlan, type ShopIO, type ShopPlan } from "../src/shops.ts";
import { shownShelves } from "../src/shelflooks.ts";
import { SHELF_LIFT, SHELF_LOOKS, modelItems, shelfModels } from "../src/models.ts";
import { actorPath } from "../src/drops.ts";
import { additions, baseStamp, verifyCopies } from "../src/pouchcopies.ts";
import { countedAsDeclared } from "./served.ts";
import { byml, f, norm, sarc } from "./shopfiles.ts";
import tables from "../data/tables.json" with { type: "json" };

const OURS = (id: string) => `Item_M8065adcf_${id}`, SHELF = (id: string) => `Shop_M8065adcf_${shelfActorId(id)}`;
const PROJECT = (id: string) => `M8065adcf_${id}`;
const KEY = "Item_Dungeon_SmallKey", BOSS = "Item_Dungeon_BossKey", TOKEN = "Item_Token_Gold";
const FILE = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
const SCALE = (v: number) => ({ DebugModelScale: { X: v, Y: v, Z: v } });
const base = { price: 60, g: "Shop_Heart" };
/** The shelves as planShops makes them of the game's rows (asked below; seeds made before this change hold them so). */
const BOSS_SHELF: ShelfPlan = { ...base, id: "kokiri_0", item: BOSS, flag: "~A", lift: 0.1, scale: 1.5, m: { FmdbName: BOSS, ModelProjectName: BOSS, ...SCALE(1.5) } };
const RING_SHELF: ShelfPlan = { ...base, id: "kokiri_1", item: KEY, flag: "~B", scale: 0.6, m: { FmdbName: "Obj_Dungeon_SmallKey", ModelProjectName: "Obj_Dungeon_SmallKey", ...SCALE(0.6) } };
const KEY_SHELF: ShelfPlan = { ...RING_SHELF, id: "kokiri_2", flag: "~C" };
const PIECE_SHELF: ShelfPlan = { ...base, id: "kokiri_3", item: TOKEN, flag: "~D", lift: 0.19, tp: 1 };
const TOKEN_SHELF: ShelfPlan = { ...base, id: "kokiri_4", item: TOKEN, flag: "~E", lift: 0.19 };
const gauntlets = (tier: "Gold" | "Silver", id: string): ShelfPlan => ({ ...base, id, item: `Item_Gauntlet_${tier}`, flag: `~${tier}`, lift: 0.27, scale: 1.2,
  n: `Armor_Adult_Gauntlet_${tier}`, h: [205936, 73368], m: { FmdbName: `Armor_Adult_Gauntlet_${tier}`, ModelProjectName: `Armor_Adult_Gauntlet_${tier}`, ...SCALE(1.2) } });
const ALL = [BOSS_SHELF, RING_SHELF, KEY_SHELF, PIECE_SHELF, TOKEN_SHELF, gauntlets("Gold", "bazaar_5"), gauntlets("Silver", "bazaar_6")];
/** (the wares whose own rows name nothing for his hands) */
const WORN: readonly ShelfPlan[] = ["Item_Ocarina_Fairy", "Item_Ocarina_Time", "Weapon_Sword_Master"].map((item, k) => ({ ...base, id: `goron_${k}`, item, flag: `~W${k}` }));

/** (the ring's place has no height kept, as in a seed made before this change; the lone key's has) */
function shops(S: readonly ShelfPlan[]): ShopPlan {
  return { t: ["RSDB/ActorInfo.Product.111.rstbl.byml.zs", "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs"], h: [147096, 70824], S, F: [FILE],
    P: S.map((s, k) => [0, (k + 1).toString(16).padStart(16, "0"), k, ...(s.lift || s.id === KEY_SHELF.id ? [2] : [])] as unknown as ShopPlan["P"][number]), B: [], G: [] };
}
const spot = (s: ShelfPlan): string => giftHash(`shop_${s.id}`);
/** A plan of these shelves: a Boss Key of the Shadow Temple, the Forest Temple's ring, a lone key of the Fire Temple. */
function planOf(S: readonly ShelfPlan[], keys = true): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "shelf looks test");
  pb.fp = FP;
  pb.sh = shops(S);
  pb.tf = [5, 10];
  const dk: KeysPlan = { n: [[spot(BOSS_SHELF), `${BOSS}_ShadowTemple`, "h"], [spot(RING_SHELF), `${KEY}_ForestTemple`, "h"], [spot(KEY_SHELF), `${KEY}_FireTemple`, "h"]], r: [["ForestTemple", 5]] };
  if (keys) pb.dk = dk;
  return pb.build();
}
type Outs = [string, string][];
async function content(game: FakeGame, plan: Plan): Promise<Outs> {
  const parts = toParts(plan);
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  return Object.entries(game.content?.outputs ?? {}).map(([p, v]) => [p, typeof v === "string" ? v : JSON.stringify(v)]);
}
async function start(game: FakeGame): Promise<void> {
  game.setSetting("seed", 5);
  await game.start();
  // (never counted as passed where nothing was asked)
  if (!game.hasFeature("content.prop" as never)) game.skip("this builder's Longshot has no static meshes");
}
const pack = (outs: Outs, name: string): string => outs.filter(([p]) => p === `packs/${name}` || p.startsWith(`packs/${name}.`) || p.startsWith(`packs/${name}/`)).map(([, v]) => v).join("\n");
const rowSet = (outs: Outs, table: string, key: string): Record<string, unknown> => {
  for (const [p, v] of outs) {
    if (!p.startsWith("patches/") || !v.includes(key)) continue;
    let o: { target?: string; rows?: { key?: string; from?: string; set?: Record<string, unknown> }[] };
    try { o = JSON.parse(v); } catch { continue; }
    if (!String(o.target).startsWith(`RSDB/${table}.`)) continue;
    const row = o.rows?.find((r) => r.key === key && r.from !== undefined && r.set && ("ActorName" in r.set || "BuyingPrice" in r.set));
    if (row) return row.set!;
  }
  return {};
};
const lifted = (outs: Outs, hash: string): unknown => outs.filter(([p]) => p.startsWith("patches/")).flatMap(([, v]) => {
  try { return (JSON.parse(v).placements ?? []) as { hash: string; path: string; value: unknown }[]; } catch { return []; }
}).find((o) => o.hash === `0x${hash}` && o.path === "Translate/1")?.value;

export default {
  "bug 1275: the Slingshot stands in its own pose on the shelf and over Link's head": {
    fake: true, run: (_game, assert) => {
      const sling: ShelfPlan = { ...base, id: "general_2", item: "Item_Range_SlingShot", flag: "~B", lift: 0.15, turn: [0, 1.57, 1.57] };
      const plan = planOf([sling]);
      for (const own of [false, true]) {
        const sh = shownShelves(plan, own)!, s = sh.S[0], d = shelfActorDecl(s);
        assert.equal(d.from, "Shop_Weapon_Shield_Deku", "missing the shared item pose");
        for (const ref of ["ASInfoRef", "AnimationRef", "ModelInfoRef", "PouchContentRef"]) {
          assert.deepEqual(d.add!.filter(a => a.ref === ref).map(a => a.from), [sling.item]);
        }
        assert.deepEqual(placed(sh, [0, "1", 0, 2, [0, 1.57, 0]]), { y: 2.22, rot: null });
        assert.equal(s.price, sling.price);
        assert.equal(s.flag, sling.flag);
      }
      assert.deepEqual(sling.turn, [0, 1.57, 1.57], "the saved shelf stays as rolled");
    },
  },
  "bug 1275: the largest stick bag fits above Link's hands and between the shelves": {
    fake: true, run: (_game, assert) => {
      const bag: ShelfPlan = { ...base, id: "general_6", item: "Item_StickBag_Large", flag: "~C", lift: 0.04 };
      for (const own of [false, true]) {
        const sh = shownShelves(planOf([bag]), own)!, s = sh.S[0], d = shelfActorDecl(s);
        const model = d.add!.find(a => a.ref === "ModelInfoRef")!;
        const pouch = d.add!.find(a => a.ref === "PouchContentRef")!;
        const scale = s.scale ?? 1, held = Number(pouch.set?.["GetDemoOffsetPos/Y"] ?? 0.2);
        assert.ok(held + 0.57 * scale <= 0.45, "bag clips the top of the shop's award shot");
        assert.ok(held - 0.037 * scale > 0, "bag in his hands");
        assert.ok(s.lift! + 0.57 * scale < 0.49 && s.lift! - 0.037 * scale >= 0, "bag crosses a shelf");
        assert.deepEqual(model.set, SCALE(scale));
        assert.deepEqual(rowOf(sh, s).DebugModelScale, SCALE(scale).DebugModelScale);
        assert.equal(model.from, bag.item);
        assert.equal(pouch.from, bag.item);
        assert.equal(s.price, bag.price);
        assert.equal(s.flag, bag.flag);
      }
      assert.equal(bag.scale, undefined, "the saved shelf stays as rolled");
    },
  },
  // Bugs 1267 and 1268, on a shelf: a ware's pouch row is the item's under the shelf's own name, and what the game puts in
  // Link's hands is what that row names for his age, else an actor of the name he got. The ocarinas' and the Master Sword's
  // rows name none, so a shelf's says the real thing itself. (By the rows; what he then holds only the game tells.)
  "shelf worn: an ocarina's and the Master Sword's shelf names the real thing for both ages, and no other shelf's row has a word more": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf([...ALL, ...WORN]));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      for (const s of WORN) assert.deepEqual(rowSet(outs, "PouchActorInfo", SHELF(s.id)),
        { BuyingPrice: 60, SellingPrice: 1, AdultEquipment: actorPath(s.item), ChildEquipment: actorPath(s.item) }, s.item);
      for (const s of [...ALL]) assert.deepEqual(rowSet(outs, "PouchActorInfo", SHELF(s.id)),
        { BuyingPrice: 60, SellingPrice: 1, ...(s.tp ? { PouchSpecialDeal: "None" } : {}) }, s.id);
    },
  },
  "shelf worn: the start's checks know those rows by what they name, and take them with nothing less and nothing else": async (_game, assert) => {
    const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "shelf worn test");
    pb.fp = FP;
    pb.sh = shops([...WORN, KEY_SHELF]);
    const extra = additions(pb.build(), false, true);
    assert.deepEqual(extra.map((e) => e.key), [...WORN, KEY_SHELF].map((s) => SHELF(s.id)));
    type Fields = Record<string, [number, unknown]>;
    const row = (key: string, fields: Fields) => ({ key, value: () => JSON.stringify(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1))) });
    const plain: Fields = { BundleActorNum: [0xd1, 1], PouchCategory: [0xa0, "KeyItem"] }, sold: Fields = { ...plain, BuyingPrice: [0xd1, 60], SellingPrice: [0xd1, 1] };
    const worn = (item: string): Fields => ({ ...sold, AdultEquipment: [0xa0, actorPath(item)], ChildEquipment: [0xa0, actorPath(item)] });
    const donors = [...WORN, KEY_SHELF].map((s) => row(s.item, plain));
    const stamp = await baseStamp(donors);
    const check = (at: number, fields: Fields) => verifyCopies([...donors, ...[...WORN, KEY_SHELF].map((s, k) =>
      row(SHELF(s.id), k === at ? fields : k < WORN.length ? worn(s.item) : sold))], [], donors.length, stamp, extra);
    assert.equal(await check(-1, {}), "4 verified item copies");
    for (const [k, s] of WORN.entries()) {
      const right = worn(s.item), other = actorPath(WORN[(k + 1) % 3].item);
      const { AdultEquipment: _a, ...child } = right, { ChildEquipment: _c, ...adult } = right;
      for (const wrong of [sold, child, adult, { ...right, AdultEquipment: [0xa0, other] }, { ...right, ChildEquipment: [0xa0, other] }] as Fields[])
        assert.equal(await check(k, wrong), null, `${s.item} ${JSON.stringify(wrong)}`);
    }
    assert.equal(await check(WORN.length, worn(KEY)), null, "a key's shelf names nothing");
    // (the shops' own read-back says which shelf)
    const io = (names: boolean): ShopIO => ({ row: async (t, k) => {
      const s = WORN.find((x) => SHELF(x.id) === k)!;
      return t === "PouchActorInfo" ? { BuyingPrice: 60, ...(names ? { AdultEquipment: actorPath(s.item), ChildEquipment: actorPath(s.item) } : {}) } : { FmdbName: "Model" };
    }, component: async () => null, load: async () => null, exists: () => false, wait: async () => {} });
    assert.equal((await heldShops(shops(WORN), "M8065adcf", io(true))).shelves, 3);
    const off = await heldShops(shops(WORN), "M8065adcf", io(false));
    assert.equal(off.shelves, 0);
    assert.match(off.wrong[0], /price 60, not in his hands as Item_Ocarina_Fairy/);
  },
  "shelf looks: a dungeon's own Boss Key and key ring show our models on the shelf (the owner, 2026-12-24: the Shadow Temple's Boss Key was the game's, pink gem and all)": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf(ALL));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      for (const [s, id] of [[BOSS_SHELF, "BkShadow"], [RING_SHELF, "RgForest"]] as const) {
        const p = pack(outs, SHELF(s.id)), row = rowSet(outs, "ActorInfo", SHELF(s.id));
        assert.ok(pack(outs, OURS(id)).includes("mesh Dungeon_SmallKey__Mt_Obj_Dungeon_SmallKey"), `${id}: its model is made`);
        assert.ok(p.includes(`"ModelProjectName","value":"${PROJECT(id)}"`) && p.includes('"FmdbName","value":"Obj_Dungeon_SmallKey"'), `${s.id} shows ${id}:\n${p}`);
        assert.equal(row.ModelProjectName, PROJECT(id));
        assert.equal(row.FmdbName, "Obj_Dungeon_SmallKey");
        // (what is sold is the seed's item as before: its pouch content, its price)
        // ("component-from": the item's own copied with one value changed, the height below)
        assert.ok(p.includes(`component-from PouchContentRef ${s.item} `), p);
        assert.ok(p.includes('{"target":"component","ops":[{"op":"set","path":"GetDemoOffsetPos/Y","value":0}]}'), "that height, and nothing else of it");
        assert.ok(!p.includes(OURS(id)), "never our item: it counts for no dungeon");
        // (called by its dungeon: shelfnames.test.ts, bug 1030)
        assert.equal(row.ActorName, SHELF(s.id));
        assert.equal(rowSet(outs, "PouchActorInfo", SHELF(s.id)).BuyingPrice, 60);
      }
      // (over the price board, as high as the skulls beside it: 0.14 m; where the seed kept no height, as the game's keys)
      const y = (k: number) => lifted(outs, (k + 1).toString(16).padStart(16, "0"));
      assert.equal(y(0), 2.14);
      assert.equal(y(1), undefined, "a seed made before: on the shelf");
      assert.equal(y(2), undefined, "the game's own small key is not moved");
      assert.equal(y(3), 2.14, "the piece stands as high");
      assert.equal(y(4), 2.08, "a token's shelf as before");
    },
  },
  "shelf looks: a Triforce Piece's shelf shows the piece, not the Gold Skulltula (bug 609), and still sells ours": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const outs = await content(game, planOf(ALL));
      assert.equal(game.content?.error ?? null, null);
      const p = pack(outs, SHELF(PIECE_SHELF.id)), row = rowSet(outs, "ActorInfo", SHELF(PIECE_SHELF.id));
      assert.ok(p.includes(`"ModelProjectName","value":"${PROJECT("TriPiece")}"`), p);
      assert.equal(row.ModelProjectName, PROJECT("TriPiece"));
      assert.equal(row.ActorName, OURS("TriPiece"));
      assert.ok(p.includes(OURS("TriPiece")), "its pouch content is our piece's");
      assert.equal(rowSet(outs, "PouchActorInfo", SHELF(PIECE_SHELF.id)).PouchSpecialDeal, "None");
      const token = pack(outs, SHELF(TOKEN_SHELF.id));
      assert.ok(token.includes(`add-from ModelInfoRef ${TOKEN}`) && !token.includes("TriPiece"), "a token's shelf shows the token");
    },
  },
  "shelf looks: with Key rings Off or no key of the shuffle there, a small key's shelf is the game's, to the letter": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const named = pack(await content(game, planOf(ALL)), SHELF(KEY_SHELF.id));
      const outs = await content(game, planOf([BOSS_SHELF, RING_SHELF, KEY_SHELF], false));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.ok(named.length > 0 && named === pack(outs, SHELF(KEY_SHELF.id)), "a named key of no ring shows as a plain one");
      assert.ok(!outs.some(([p, v]) => /BkShadow|RgForest/.test(p + v)), "no dungeon item of the shuffle: none of ours");
      assert.ok(pack(outs, SHELF(BOSS_SHELF.id)).includes(`"FmdbName","value":"${BOSS}"`), "the game's Boss Key");
    },
  },
  "shelf looks: the Golden and the Silver Gauntlets take their held-up pose on a shelf (the second PC, 2026-12-24: the shelf looked empty)": (_game, assert) => {
    // (their pose is three references; ASRef names the shared AS/Item_Common.root.asb, in no pack, so it can't be added:
    //  a copy of the game's shield shelf has it already, as the Lens's and the token's shelves are, #299)
    for (const s of [gauntlets("Gold", "bazaar_5"), gauntlets("Silver", "bazaar_6")]) {
      const d = shelfActorDecl(s);
      assert.equal(d.from, "Shop_Weapon_Shield_Deku", `${s.item}: Shop_Item_Base has no animation graph`);
      for (const ref of ["PouchContentRef", "ASInfoRef", "AnimationRef"]) assert.ok(d.add?.some((a) => a.ref === ref && a.from === s.item), `${s.item}: its own ${ref}`);
      assert.deepEqual(d.components, { ModelInfoRef: s.m }, "its own model, at the size measured with the pose");
    }
    const bracelet = shelfActorDecl({ ...base, id: "bazaar_7", item: "Item_Gauntlet_Goron", flag: "~G" });
    assert.equal(bracelet.from, "Shop_Item_Base", "the Goron's Bracelet lies at its own origin: as before");
  },
  "shelf looks: only the shelves of our models change: not the kept plan, not another shelf, nothing without static meshes": (_game, assert) => {
    const plan = planOf(ALL), before = JSON.stringify(plan), shown = shownShelves(plan, true)!;
    assert.equal(JSON.stringify(plan), before, "the kept plan is read, never written");
    assert.equal(shownShelves(plan, false), plan.sh, "a Longshot without static meshes: the plan's own");
    const none = planOf(ALL.filter((s) => !s.tp), false);
    assert.equal(shownShelves(none, true), none.sh, "no shelf of ours: the plan's own");
    assert.deepEqual([...shelfModels(plan)].map(([id, m]) => [id, m.model.id, m.count]), [["kokiri_0", "BkShadow", 1], ["kokiri_1", "RgForest", 5]]);
    assert.deepEqual(modelItems(plan).map((m) => m.model.id), ["BkShadow", "RgForest"], "declared once each, and so counted and read back");
    assert.equal(shopDeclarations(shown), shopDeclarations(plan.sh), "the shelves need no declaration more");
    shown.S.forEach((s, k) => {
      const was = plan.sh!.S[k];
      if (!s.o) return assert.equal(s, was);
      for (const key of ["id", "item", "price", "flag", "g", "tp", "h", "n"] as const) assert.deepEqual(s[key], was[key], `${s.id}: what is sold, its ${key}`);
    });
    assert.deepEqual(shown.S.filter((s) => s.o).map((s) => s.id), ["kokiri_0", "kokiri_1", "kokiri_3"]);
    assert.deepEqual([shown.F, shown.P, shown.B, shown.G, shown.h, shown.t], [plan.sh!.F, plan.sh!.P, plan.sh!.B, plan.sh!.G, plan.sh!.h, plan.sh!.t]);
    // (a pinned item, tests only: the shelf no longer holds the key the seed names there)
    const pinned = planOf([{ ...BOSS_SHELF, item: "Item_Hookshot" }]);
    assert.equal(shownShelves(pinned, true), pinned.sh);
  },
  "shelf looks: ours stand on the shelf no higher than a Gold Skulltula's token, a third of a metre tall, and take no pose of the token's": (_game, assert) => {
    for (const look of Object.values(SHELF_LOOKS)) {
      const tall = look.scale * look.box[1];
      assert.ok(tall > 0.3 && tall < 0.35, `${tall} m`);
      assert.ok(SHELF_LIFT + tall < 0.08 + 0.25 + 0.194, "under the token's top, so under the shelf above");
    }
    const shown = shownShelves(planOf(ALL), true)!;
    const piece = shown.S.find((s) => s.tp)!;
    assert.equal(shelfActorDecl(piece, "Shop_Base").add, undefined, "no part of the token's: our model on the plain shelf");
    assert.deepEqual((shelfActorDecl(piece, "Shop_Base").components.PouchContentRef as Record<string, unknown>)["GetDemoOffsetPos/Y"], 0);
    assert.deepEqual((shelfActorDecl(ALL[3], "Shop_Base").components.PouchContentRef as Record<string, unknown>)["GetDemoOffsetPos/Y"], undefined, "the token's look: held up as before");
  },
  "shelf looks: the start's read-back takes our model for the shelf's own, and says so where the game's is served": async (_game, assert) => {
    const shown = shownShelves(planOf([BOSS_SHELF]), true)!;
    const io = (fmdb: string): ShopIO => ({ row: async (t, k) => (t === "PouchActorInfo" ? { BuyingPrice: 60 } : { FmdbName: k === SHELF("kokiri_0") ? fmdb : BOSS }),
      component: async () => null, load: async () => null, exists: () => false, wait: async () => {} });
    assert.equal((await heldShops(shown, "M8065adcf", io("Obj_Dungeon_SmallKey"))).shelves, 1);
    const off = await heldShops(shown, "M8065adcf", io(BOSS));
    assert.equal(off.shelves, 0);
    assert.match(off.wrong[0], /the row's model Item_Dungeon_BossKey, not Obj_Dungeon_SmallKey/);
  },
  "shelf looks: the shelves these tests go by are the ones a seed's plan makes, sizes and heights and all; a new seed keeps a ring's place's height": async (_game, assert) => {
    // (made-up packs and map; the rows' boxes are the models', to the centimetre)
    const row = (name: string, model: string, lo: number[], hi: number[], heaps = [90000, 7000]) => ({ ActorName: name, FmdbName: model, ModelProjectName: model,
      ModelAabbMin: { X: lo[0], Y: lo[1], Z: lo[2] }, ModelAabbMax: { X: hi[0], Y: hi[1], Z: hi[2] }, InstanceHeapSize: heaps[0], PreActorRenderInfoHeapSize: heaps[1] });
    const glove = (tier: string) => row(`Armor_Adult_Gauntlet_${tier}`, `Armor_Adult_Gauntlet_${tier}`, [-0.8, 1.17, -0.11], [0.8, 1.33, 0.05], [173168, 40600]);
    const rows: Record<string, ReturnType<typeof row>> = { [BOSS]: row(BOSS, BOSS, [-0.06, 0, -0.02], [0.06, 0.21, 0.02]), [KEY]: row(KEY, "Obj_Dungeon_SmallKey", [-0.13, 0, -0.03], [0.13, 0.56, 0.03]),
      [TOKEN]: row(TOKEN, "Obj_Token_Gold", [-0.19, -0.19, -0.01], [0.17, 0.19, 0.02]), Item_Gauntlet_Gold: glove("Gold"), Item_Gauntlet_Silver: glove("Silver"),
      Shop_Armor_Goron: row("", "", [0, 0, 0], [0, 0, 0], [114328, 38056]), Dm_Harp: row("", "", [0, 0, 0], [0, 0, 0]) };
    const T = fitTables((tables as { consts: Record<string, unknown> }).consts);
    rows[T.songLookRow] = rows.Dm_Harp;
    const member = (ref: string, a: string) => `Component/${ref}/${a}.bgyml`;
    // (each pack holds its item's parts, but the pose's graph: a file the game shares)
    const packOf = (a: string) => { const own = ["PouchContentRef", "ModelInfoRef", "ASInfoRef", "AnimationRef"]; return sarc({
      [`Actor/${a}.engine__actor__ActorParam.bgyml`]: byml({ Components: { ...Object.fromEntries(own.map((r) => [r, `?${member(r, a)}`])), ASRef: "?AS/Item_Common.root.asb" } }),
      ...Object.fromEntries(own.map((r) => [member(r, a), byml({})])) }); };
    const files = new Map<string, Uint8Array>([
      ["Pack/Actor/Npc_Wood.pack.zs", sarc({ [SHOP_PARAM("Npc_Wood")]: byml(norm({ GoodsList: ALL.map((s) => ({ Actor: ACTOR_REF(s.g), StockNum: 1, PriceOffset: 0, IsDefaultFocus: false, Release: { IsCheckReleaseGameData: false, ReleaseGameData: "" } })) })) })],
      [FILE, byml({ Actors: ALL.map((s, k) => ({ Gyaml: s.g, Hash: `0x${k + 1}`, Translate: [f(k), f(2), f(0)], Dynamic: { ShopItemIndex: { $i: k } } })) })],
      ...ALL.map((s) => [`Pack/Actor/${s.item}.pack.zs`, packOf(s.item)] as const)]);
    const io: ShopIO = { row: async (_t, k) => rows[k] ?? null, load: async (p) => files.get(p) ?? null, exists: (p) => files.has(p), wait: async () => {},
      component: async (a) => (rows[a] ? { FmdbName: rows[a].FmdbName, ModelProjectName: rows[a].ModelProjectName } : null) };
    const ss: SeedShops = { shelves: ALL.map((s, k) => ["kokiri", k, s.g, s.tp ? TRIFORCE_ITEM : s.item, s.price, s.flag.replace("~", "HavePlayedGetEvent.")] as const),
      shops: [{ key: "kokiri", params: ["Npc_Wood"], areas: ["TestWood"], files: [FILE] }], fit: T };
    const made = await planShops(ss, io, null, ["a", "b"]);
    assert.deepEqual(made.S, ALL.map((s, k) => ({ ...s, id: `kokiri_${k}` })));
    assert.deepEqual(made.h, [147096, 70824]);
    assert.deepEqual(made.P.map((p) => p[3] ?? null), ALL.map(() => 2), "each of these places' heights, a ring's among them");
  },
  "shelf looks: a shelf of ours keeps the heaps its plan gave it, never less than the models ours are made of need": (_game, assert) => {
    // (too small a heap stops the game. Ours are the small key's and the token's models, one shape changed; their own
    //  heaps in the game's list of actors, rounded up: tools/check_item_parts.py asks the game's files themselves)
    const NEED = [94000, 8000];
    const plan = planOf([{ ...BOSS_SHELF, h: [200000, 80000] }, RING_SHELF, PIECE_SHELF]), shown = shownShelves(plan, true)!;
    const heaps = (sh: ShopPlan) => sh.S.map((s) => { const r = rowOf(sh, s); return [r.InstanceHeapSize, r.PreActorRenderInfoHeapSize] as [number, number]; });
    assert.deepEqual(heaps(shown), [[200000, 80000], [147096, 70824], [147096, 70824]]);
    assert.deepEqual(heaps(shown), heaps(plan.sh!), "as the game's item had there");
    for (const h of heaps(shown)) h.forEach((v, k) => assert.ok(v >= NEED[k] * 1.5, `${v}: room to spare`));
  },
} satisfies Tests;
