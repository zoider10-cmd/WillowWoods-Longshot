// Stage D, the shops: each shop shelf that takes part sells the seed's item at its price, once. Pure (no Longshot
// import): the worker's part (seedShops), the entry's (planShops, its game reads given as a ShopIO), the content
// module's numbers (shopDeclarations) and the tests share it.
//
// What Python does (tools/rando/rando_seed.py at Hookshot ef7532a2, placement 64; main()'s "Shops" block, 15577, with
// shop_pack 2716, shop_rows_in 2826, shop_goods 2992, shelf_actors 3015, shelf_fit 2494, shelf_turn 2451, potion_adult
// 2084) and how it is made here, inside Longshot, from the seed the worker made:
//
// - a shelf actor for each shelf (Shop_Rando_<shop>_<place>): Shop_Item_Base's copy (actor()) with the item's look and
//   place in the pouch: its ModelInfo's values (read.component of the item, or of the game's own shelf it is shown
//   as, SHELF_MODEL_AS) and PouchContent added from the item; its GameParameterTable Shop_Item_Base's, unchanged
//   (componentsOf: Python gave the shelf a PriceParam of its own with the price; here the price is its PouchActorInfo
//   row's, the field the game's own shelves have their price in too);
// - its rows: ActorInfo a copy of the item's row (its ActorName, which names the shelf, and model), its heaps a
//   shelf's; PouchActorInfo the item's row with the price (a rows patch, "add" from the item's row);
// - the keepers' goods lists: each sold place names the shelf actor, one in stock, shown while its shelf flag is true
//   (Release), as shop_goods (a typed patch of the list's file in every pack that has it; the adult Potion Shop
//   keeper's own list a changeActor of his ShopRef: potion_adult);
// - the map files: each shelf placement of a sold place names the new actor, lifted and turned as Python's tables say
//   (Translate/1, Rotate); the bundle board beside it put under the map (SHELF_BOARD),
//   and so a "sold out" board that would stand there from the start (SOLD_OUT: Python left those);
// - the shelf flags: each true in a new game (the flag patch), put out at the sale (shopsales.ts).
//
// What Longshot does not let this do as Python does (said in the README):
// - a placement has no Scale key to set (a placements patch sets paths that exist): a shelf's size is its ModelInfo's
//   DebugModelScale and its ActorInfo row's instead;
// - an actor's ActorNameRef names a file of the game's resident archive, which an "add" cannot copy: the shelf is named
//   by its ActorInfo row's ActorName (the item's), not by an ActorName component;
// - a GameParameterTable's entries name their files as "?<member>" (Shop_Item_Base's PriceParam among them), which a
//   component change cannot go through (Longshot follows only "Work/<path>.gyml" values): a change of
//   "Components/PriceParam/BuyingPrice" made every shelf's pack refused ("its path goes through a value that is not a
//   container": w2shops11, 2026-12-12, all 64; the game placed none, so every shop's shelves stood empty). So the
//   shelf's table is Shop_Item_Base's, its price only in its PouchActorInfo row, and the item's own table's entries
//   (PlayerEquipmentActor, ExpansionMaxNumActor...) are not the shelf's (the item given is the item's own actor,
//   PouchContent's PouchActor, which has them);
// - the Hookshots' hold offset in the get scene (SHELF_HOLD_OFFSET, bug 56): its PouchContent is added whole;
// - Progressive items' tiers on a shelf (SHELF_FAMILIES): Python wrote a map for each choice and the game's side picked
//   one as the map loaded; a shelf here shows the item the seed put there (its sale, an event's give, gives the family's
//   next: progressive.ts, and shopsales.ts names it).

export const SHOP_PREFIX = "Shop_Rando_";
export const ACTOR_REF = (name: string): string => `Work/Actor/${name}.engine__actor__ActorParam.gyml`;
export const SHOP_PARAM = (param: string): string => `Component/ShopParam/${param}.game__component__ShopParam.bgyml`;
const ACTOR_FILE = (name: string): string => `Actor/${name}.engine__actor__ActorParam.bgyml`;
const SHOP_BASE = "Shop_Item_Base";
export const SHOP_ROW_HEAPS = "Shop_Armor_Goron";
const HEAPS = ["InstanceHeapSize", "PreActorRenderInfoHeapSize"] as const;
export const HEAP_MORE = 32768;
const GOODS_DROPPED = new Set(["Actor", "StockNum", "Release", "PriceOffset", "ConditionalPriceOffsetList"]);
const BOARD = "Shop_Board_Bundle_", BOARD_NEAR = 0.5, BOARD_AWAY = 2000;
/** The game's "sold out" board (bug 1154). One its shop's keeper links to (the Kokiri shop's nuts and stick, the Market
 *  Bazaar's bombs) shows only once its shelf is sold, ours too: left as it is. One no keeper links to always stands (the
 *  Kokiri shop's five until Mido steps aside, the Potion Shops' at the Blue Fire): put away beside a shelf sold here. */
const SOLD_OUT = "Shop_Board_SoldOut", KEEPER = /^Npc_.*_Shop(?:_|$)/;
const POSE_REFS = ["ASInfoRef", "ASRef", "AnimationRef"] as const;
/** the dungeon items a shelf may show in a model of ours (models.ts) */
const KEY_ITEMS: ReadonlySet<string> = new Set(["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey"]);

// ---- the worker's part ----

/** A shelf that takes part: its shop's key, its place in the goods list, the game's own actor there, the seed's item,
 *  its price and its "still for sale" flag (shelf_flags), in the seed maker's order of the shelves. */
export type Shelf = readonly [key: string, index: number, game: string, item: string, price: number, flag: string];

export interface ShopFacts {
  readonly key: string;
  readonly params: readonly string[];
  readonly areas: readonly string[];
  /** the map files of its areas' folders, sorted as Python's os.listdir is sorted */
  readonly files: readonly string[];
}

/** Python's shelf tables (rando_seed.py 2292-2491), as plain JSON. */
export interface FitTables {
  readonly lift: Readonly<Record<string, number>>;
  readonly scale: Readonly<Record<string, number>>;
  readonly turn: Readonly<Record<string, readonly number[]>>;
  readonly turnShop: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>;
  readonly fitShop: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>;
  readonly more: Readonly<Record<string, number>>;
  readonly poseFit: Readonly<Record<string, readonly number[]>>;
  readonly poseAs: readonly string[];
  readonly modelAs: Readonly<Record<string, string>>;
  readonly ownPose: readonly string[];
  readonly long: number;
  readonly worn: number;
  readonly potionKeeper: string;
  readonly potionAdult: string;
  readonly nameCaps: readonly string[];
  /** the songs, and the harp they look like (SONG_ITEMS, SONG_LOOK, its row SONG_LOOK_ROW) */
  readonly songs: readonly string[];
  readonly songLook: string;
  readonly songLookRow: string;
}

export interface SeedShops {
  readonly shelves: readonly Shelf[];
  readonly shops: readonly ShopFacts[];
  readonly fit: FitTables;
}

/** The consts' JSON (pipeline export: {m: pairs}, {s: list}, {t, f}) as plain JSON. */
function plain(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(plain);
  const o = v as Record<string, unknown>;
  if ("m" in o) return Object.fromEntries((o.m as [unknown, unknown][]).map(([k, x]) => [String(plain(k)), plain(x)]));
  if ("s" in o) return (o.s as unknown[]).map(plain);
  if ("t" in o) return plain(o.f);
  if ("h" in o) return o.h;
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, plain(x)]));
}

interface ShopConst { key: string; params: string[]; areas: string[]; slots: [number, string][]; rest: [number, string][] }

/** shops(placement) (2076): the shops a seed of this placement has */
export function shopsOf(consts: Readonly<Record<string, unknown>>, placement: number): ShopConst[] {
  const all = plain(consts.SHOPS) as ShopConst[];
  return all;
}

/** shop_slots(shop, every, shield) (2103) */
export function slotsOf(consts: Readonly<Record<string, unknown>>, shop: ShopConst, every: boolean, shield: boolean): [number, string][] {
  const out: [number, string][] = [...shop.slots, ...(every ? shop.rest : [])];
  const s = consts.SHIELD_SHELF as [string, number, string];
  if (shield && shop.key === s[0]) out.push([s[1], s[2]]);
  return out;
}

/** Way 2's own shelf fits, over Python's (the owner on w2shops12's picture of the Kokiri shop, 2026-12-12: the boomerang
 *  lay flat and half hidden at its shelf's back). Each by the model's box in the game's list of actors (ModelAabb):
 *  - the boomerang, 0.33 x 0.06 x 0.38 m, flat in Y: the Mirror Shield's quarter turn about X stands it with its face to
 *    the shop; its Z (-0.11 .. 0.27) is then its height, 0.27 of it under its origin: 0.3 m up, over the price board;
 *  - the Longshot, the Hookshot's model 0.71 m long, its middle at the handle: the Hookshot's half turn (bug 76), and
 *    its length on the shelf (0.55 m at 0.8: 0.62);
 *  - the hammer, 1.78 m along Z, pointing at the viewer (made 0.9 m by SHELF_LONG, it reached through the price board to
 *    the shelf's back): a quarter turn about the upright lays it across, at 0.34 (0.6 m long), a spot's width.
 *  - the Stone of Agony, 8 cm tall: 0.28 m, near the small key's 0.34, standing on its shelf. No size here may be a whole
 *    number: Longshot adds one as an int, and the game, which reads floats, showed the stone as small as before (bug 848:
 *    the size was 2). Larger, its foot would be in Link's hands as they hold it up;
 *  - the Master Sword, 1.31 m along Z, pointed at the viewer (bug 608): a quarter turn about X stands it as in its
 *    pedestal, hilt up, its flat face to the shop, 0.44 m tall: a shelf has 0.49 m under the one above;
 *  - the bow, in the Kokiri shop alone: Way 1's turn lays it across where a shelf faces along the shop's side (the
 *    Bazaar, the Goron shop: seen); the Kokiri shop's face its front, so there it stood on end, 0.9 m tall, through its
 *    shelf. Upright as the sword, 0.46 m. A quarter turn about X alone does the same on every shelf, whichever way it
 *    faces: a placement's turns are applied X, then Y, then Z.
 *  A shield shown by a copy of the game's own shelf of it (SHELF_POSE_AS) sits as that shelf does: shelfFit. */
const WAY2_FIT = {
  lift: { Item_Boomerang: 0.3, Item_AgonyStone: 0.18, Weapon_Sword_Master: 0.38 } as Record<string, number>,
  scale: { Item_Longshot: 0.62, Item_Hammer: 0.34, Item_AgonyStone: 3.6, Weapon_Sword_Master: 0.34 } as Record<string, number>,
  turn: { Item_Boomerang: [1.57, 0, 0], Item_Longshot: [0, 3.14, 0], Item_Hammer: [0, 1.57, 0], Weapon_Sword_Master: [1.57, 0, 0] } as Record<string, number[]>,
  /** a shop's own, over the above: [how much higher, how large] */
  fitShop: { kokiri: { Item_Range_Bow: [0.24, 0.34] } } as Record<string, Record<string, number[]>>,
  turnShop: { kokiri: { Item_Range_Bow: [1.57, 0, 0] } } as Record<string, Record<string, number[]>>,
};

/** A table by shop, then by item, with ours over it. */
function byShop<T extends Readonly<Record<string, Readonly<Record<string, readonly number[]>>>>>(theirs: T, ours: Record<string, Record<string, number[]>>): T {
  const out: Record<string, Readonly<Record<string, readonly number[]>>> = { ...theirs };
  for (const [shop, items] of Object.entries(ours)) out[shop] = { ...out[shop], ...items };
  return out as T;
}

export function fitTables(consts: Readonly<Record<string, unknown>>): FitTables {
  const p = (k: string) => plain(consts[k]);
  return {
    lift: { ...p("SHELF_LIFT") as FitTables["lift"], ...WAY2_FIT.lift }, scale: { ...p("SHELF_SCALE") as FitTables["scale"], ...WAY2_FIT.scale },
    turn: { ...p("SHELF_TURN") as FitTables["turn"], ...WAY2_FIT.turn },
    turnShop: byShop(p("SHELF_TURN_SHOP") as FitTables["turnShop"], WAY2_FIT.turnShop),
    fitShop: byShop(p("SHELF_FIT_SHOP") as FitTables["fitShop"], WAY2_FIT.fitShop),
    more: p("SHELF_MORE") as FitTables["more"], poseFit: p("SHELF_POSE_FIT") as FitTables["poseFit"],
    poseAs: p("SHELF_POSE_AS") as string[], modelAs: p("SHELF_MODEL_AS") as FitTables["modelAs"], ownPose: p("SHELF_OWN_POSE") as string[],
    long: consts.SHELF_LONG as number, worn: consts.SHELF_WORN as number,
    potionKeeper: consts.POTION_KEEPER as string, potionAdult: consts.POTION_ADULT as string, nameCaps: p("SHOP_NAME_CAPS") as string[],
    songs: p("SONG_ITEMS") as string[], songLook: consts.SONG_LOOK as string, songLookRow: consts.SONG_LOOK_ROW as string,
  };
}

/**
 * The worker's part: the shelves that take part (P.shelves' order: shops(placement), each shop's shop_slots), each
 * with the seed's item (`gives` by giftHash("shop_<key>_<index>")), its price (decisions' shelfPrices) and its flag
 * (shelf_flags, `flags` in the same order); with each shop's goods lists and map files. Null without Shops.
 */
export function seedShops(consts: Readonly<Record<string, unknown>>, a: Readonly<Record<string, unknown>>, placement: number,
                          shieldShelf: boolean, gives: ReadonlyMap<string, string>, prices: ReadonlyMap<string, number>,
                          flags: readonly string[], hash: (key: string) => string, mapFiles: readonly string[]): SeedShops | null {
  if (!a.shops) return null;
  const shelves: Shelf[] = [], shops: ShopFacts[] = [];
  for (const shop of shopsOf(consts, placement)) {
    for (const [index, game] of slotsOf(consts, shop, !!a.shop_shelves, shieldShelf)) {
      const h = hash(`shop_${shop.key}_${index}`);
      const item = gives.get(h), price = prices.get(h), flag = flags[shelves.length];
      if (item === undefined || price === undefined || flag === undefined) throw new Error(`the shops: shelf ${shop.key} ${index} has no item, price or flag`);
      shelves.push([shop.key, index, game, item, price, flag]);
    }
    const files = mapFiles.filter((f) => shop.areas.some((area) => f.startsWith(`Banc/${area}/`) && f.slice(area.length + 6).indexOf("/") < 0 && /\.bcett\.byml/i.test(f)));
    shops.push({ key: shop.key, params: shop.params, areas: shop.areas, files: [...files].sort(pySort) });
  }
  if (shelves.length !== flags.length) throw new Error(`the shops: ${shelves.length} shelves and ${flags.length} flags`);
  return { shelves, shops, fit: fitTables(consts) };
}

/** Python's sort of str (code points; these names are ASCII) */
function pySort(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Tests only: the test pins' shelves ("kokiri_4" -> [item, price or null]) over the seed's, each shelf's flag kept. */
export function pinShelves(ss: SeedShops | undefined, pins: ReadonlyMap<string, readonly [string, number | null]>): SeedShops | undefined {
  if (!ss || !pins.size) return ss;
  return { ...ss, shelves: ss.shelves.map((s) => {
    const pin = pins.get(`${s[0]}_${s[1]}`);
    return pin ? [s[0], s[1], s[2], pin[0], pin[1] ?? s[4], s[5]] as const : s;
  }) };
}

/** Tests only: the check list's files with the pinned shelves (pinShelves' answer) as the shop has them, each one's item
 *  and price: a sale is known by them (shopsales.ts). And with none of the seed's dungeon items there: their check ids are
 *  added to `gone`. Its logic (the wallet its own price asks) and the spoiler stay the seed's. */
export function pinPage(files: Record<string, string | null>, ss: SeedShops | undefined, pins: ReadonlyMap<string, readonly [string, number | null]>,
    gone: Set<string>): Record<string, string | null> {
  const sold = new Map((ss?.shelves ?? []).filter((s) => pins.has(`${s[0]}_${s[1]}`)).map((s) => [s[5], s] as const));
  if (!sold.size) return files;
  const named = new Map<string, readonly [string, string]>();   // a shelf's name in the list -> its name and item now
  const ids = new Set<string>();
  const rows = (file: string, change: (parts: string[]) => boolean): string | null =>
    files[file]?.split("\n").flatMap((line) => { const parts = line.split("|"); return change(parts) ? [parts.join("|")] : []; }).join("\n") ?? null;
  const flags = rows("shelf_flags.txt", (p) => {
    const s = sold.get(p[2]?.trim() ?? "");
    if (!s) return true;
    const name = p[0].replace(/, \d+ rupees?$/, `, ${s[4]} rupee${s[4] === 1 ? "" : "s"}`);
    named.set(p[0], [name, s[3]]);
    ids.add(p[1].trim());
    p[0] = name;
    return true;
  });
  const checks = rows("checks.txt", (p) => {
    const now = p[6] === "-" ? named.get(p[1]) : undefined;
    if (now) [p[1], p[7]] = now;
    return true;
  });
  const items = rows("dungeon_shelves.txt", (p) => !ids.has(p[0]));
  for (const id of ids) gone.add("shelf-" + id);
  return { ...files, "shelf_flags.txt": flags, "checks.txt": checks, "dungeon_shelves.txt": items };
}

/** The shelf flags a new game starts true (flag_defaults' shelf_start) */
export function shelfStartFlags(ss: SeedShops | null | undefined): string[] {
  return ss ? ss.shelves.map((s) => s[5]) : [];
}

// ---- Python's numbers ----

/** Python's round(x, nd) of a float: the decimal nearest the double's exact value, halves to even. */
export function pyRound(x: number, nd: number): number {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0, ax = Math.abs(x);
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, ax);
  const bits = dv.getBigUint64(0);
  const exp = Number((bits >> 52n) & 0x7ffn);
  let mant = bits & ((1n << 52n) - 1n);
  if (exp) mant |= 1n << 52n;
  const e = (exp || 1) - 1075;
  const p10 = 10n ** BigInt(nd);
  let num: bigint, den: bigint;
  if (e >= 0) { num = (mant << BigInt(e)) * p10; den = 1n; } else { num = mant * p10; den = 1n << BigInt(-e); }
  let q = num / den;
  const r = num - q * den;
  if (2n * r > den || (2n * r === den && q % 2n === 1n)) q += 1n;
  const s = q.toString().padStart(nd + 1, "0");
  const v = Number(`${s.slice(0, s.length - nd)}.${s.slice(s.length - nd)}`);
  return neg ? -v : v;
}

type Box = readonly [readonly [number, number, number], readonly [number, number, number]];

/** model_box (2328): an ActorInfo row's ModelAabbMin and ModelAabbMax, or null */
export function modelBox(row: Readonly<Record<string, unknown>> | null): Box | null {
  if (!row) return null;
  const ends: [number, number, number][] = [];
  for (const key of ["ModelAabbMin", "ModelAabbMax"]) {
    const at = row[key] as Record<string, unknown> | undefined;
    if (!at || !["X", "Y", "Z"].every((axis) => typeof at[axis] === "number")) return null;
    ends.push([at.X as number, at.Y as number, at.Z as number]);
  }
  return [ends[0], ends[1]];
}

/** shelf_lift (2296) */
function shelfLift(T: FitTables, item: string, floor: number | null): number {
  if (item in T.lift) return T.lift[item];
  return floor !== null && -0.5 < floor && floor < -0.02 ? pyRound(-floor, 2) : 0.0;
}

/** shelf_fit (2494): [how much higher, how large] */
export function shelfFit(T: FitTables, item: string, box: Box | null): [number, number] {
  if (item in T.poseFit) return [T.poseFit[item][0], T.poseFit[item][1]];
  // (a shield on a copy of the game's own shelf of it, with that shelf's pose: as the game puts it, on the shelf at its
  //  own size (Kakariko's Hylian Shield, the Kokiri shop's Deku Shield). Python's SHELF_LIFT 0.35 and 0.3 and the Potion
  //  Shops' fit were from before the pose (bug 77): 0.35 m up in the Kokiri shop it stood tilted, its top behind the
  //  shelf above (w2shops12, the owner))
  if (T.poseAs.includes(item)) return [0, 1];
  let scale = item in T.scale ? T.scale[item] : 1.0;
  let floor: number | null = null;
  if (box) {
    const size = Math.max(...[0, 1, 2].map((k) => box[1][k] - box[0][k]));
    if (!(item in T.scale) && size > 0) {
      if (size > T.long * 1.3) scale = pyRound(T.long / size, 2);
    }
    floor = box[0][1];
  }
  const more = item in T.more ? T.more[item] : 0.0;
  if (item in T.lift) return [T.lift[item], scale];
  if (floor !== null && floor > T.worn) return [pyRound(-floor * scale + more, 2), scale];
  return [pyRound(shelfLift(T, item, floor) * scale + more, 2), scale];
}

/** the fit of a shelf of shop `key` (SHELF_FIT_SHOP first) */
export function fitOf(T: FitTables, key: string, item: string, box: Box | null): [number, number] {
  const own = T.poseAs.includes(item) ? undefined : T.fitShop[key]?.[item];
  return own ? [own[0], own[1]] : shelfFit(T, item, box);
}

/** shelf_turn (2451): the turn of an item on a shelf of shop `key`, or null */
export function turnOf(T: FitTables, key: string, item: string): [number, number, number] | null {
  if (T.poseAs.includes(item)) return null;
  const t = T.turnShop[key]?.[item] ?? T.turn[item];
  return t ? [t[0], t[1], t[2]] : null;
}

// ---- the plan (kept with the seed: Plan.sh) ----

/** A shelf actor, as small as it can be kept (the plan goes through the restart settings, 4 KB each): its id
 *  (`<key>_<index>`), item, price, flag (shelfFlag: "~" for FLAG_HEAD), the game's actor at its place (`g`); how much
 *  higher (`lift`), how large (`scale`) and turned (`turn`) it stands, each left out when none. Its model: `m` its
 *  ModelInfo's values, or left out for the item's own file, added (addsOf). Its ActorInfo row (rowOf, set over a copy
 *  of the item's): `n` its ActorName where not the item's name (null: none), `h` its heaps where not the plan's `h`, `x`
 *  other fields (a song's harp). `a` the components added from other actors ([reference, actor]) where not addsOf's. */
export interface ShelfPlan {
  readonly id: string; readonly item: string; readonly price: number; readonly flag: string; readonly g: string;
  readonly lift?: number; readonly scale?: number; readonly turn?: readonly [number, number, number];
  readonly m?: Readonly<Record<string, unknown>>;
  readonly n?: string | null;
  readonly h?: readonly (number | null)[];
  readonly x?: Readonly<Record<string, unknown>>;
  readonly a?: readonly (readonly [string, string])[];
  /** the actor copied, when not SHOP_BASE: a shield's shelf is a copy of the game's own shelf of it (SHELF_POSE_AS),
   *  whose pose names the game's shared AS/Item_Common.root.asb, a file no pack has: a copy keeps it, an add can't */
  readonly f?: string;
  /** a Triforce Piece's shelf (`item` the token, which it looks like): it sells our piece, never a token */
  readonly tp?: 1;
  /** shown by a model of ours (shelflooks.ts sets it as a start reads the plan): never in a plan kept */
  readonly o?: 1;
  /** named so in the game (shelfnames.ts, as `o`): never in a plan kept */
  readonly w?: string;
}

/** most shelf flags' head (shelf_flags: the game's own unused flags), kept as "~" */
const FLAG_HEAD = "HavePlayedGetEvent.";
const packFlag = (flag: string): string => (flag.startsWith(FLAG_HEAD) ? "~" + flag.slice(FLAG_HEAD.length) : flag);
/** a shelf's flag, whole */
export const shelfFlag = (s: ShelfPlan): string => (s.flag.startsWith("~") ? FLAG_HEAD + s.flag.slice(1) : s.flag);

/** What a shelf's pouch row says beside the item's own and the price: for an ocarina and the Master Sword the real thing, for
 *  both ages. The game puts in Link's hands what the row of the name he got names for his age, else an actor of that name;
 *  their own rows name none, and an actor of the shelf's name is not theirs (bugs 1267 and 1268: held only after a load).
 *  Every other ware that is worn or held at once has it in its row. */
export function shelfWorn(item: string): Readonly<Record<string, string>> {
  return item === "Item_Ocarina_Fairy" || item === "Item_Ocarina_Time" || item === "Weapon_Sword_Master"
    ? { AdultEquipment: actorPath(item), ChildEquipment: actorPath(item) } : {};
}

/** the components a shelf actor gets from other actors: its pouch content and, with no model values of its own, its
 *  item's model file (unchanged, under its own name, as Python's shop_pack copies it) */
export function addsOf(s: ShelfPlan): readonly (readonly [string, string])[] {
  return s.a ?? [["PouchContentRef", s.item], ...(s.m || s.f ? [] : [["ModelInfoRef", s.item] as const])];
}

/** our piece's game name, as the content module's item() names it */
const pieceGameName = (): string => `Item_${modWord(MOD_ID)}_${PIECE_ID}`;

/** a shelf actor's component changes (actor()'s `components`): its model's values, where it has them, and nothing
 *  else. Each path stays inside the component's own file or goes through "Work/" references only; never through a
 *  GameParameterTable's "?" entries (see the header: the pack is refused) */
export function componentsOf(s: ShelfPlan): Record<string, unknown> {
  return { ...(s.m ? { ModelInfoRef: s.m } : {}),
    // (the pouch content its base added, the token's: pieceShelfBase)
    ...(s.tp ? { PouchContentRef: { PouchActor: actorPath(pieceGameName()), SpecialDeal: SPECIAL_DEAL_NONE, ...(s.o ? HELD_LOW : {}) } } : {}) };
}

/** #299: the arrows follow the actor. The static Lens model sits almost a metre above
 * its origin, the token right at it. Use the game's animated shelf, then offset just
 * the drawing from the actor. Keep the saved plan's static fit intact on disk. */
export function shelfDisplay(item: string) {
  if (item === "Item_GlassTruth") return { lift: 0.05, y: 0.19, roll: 180 };
  if (item === "Item_Token_Gold") return { lift: 0.08, y: 0.25, roll: 0 };
  return null;
}

/** shelfDisplay of a shelf: none where a model of ours is shown, which stands on its base as it is made */
export const displayOf = (s: ShelfPlan) => (s.o ? null : shelfDisplay(s.item));

/** The items whose only model is the pair Link wears, a glove at each of his hands: 1.6 m apart, 1.17 m up (Python's
 *  SHELF_OWN_POSE). Their held-up pose brings the gloves together, and SHELF_POSE_FIT is measured with it. planShops
 *  leaves the pose out whole, its graph (ASRef) being in no pack to add, and the pair stood at the shop's walls: an
 *  empty shelf, nothing over the counter nor over Link's head (seen on another PC, 2026-12-24). The game's shield shelf has
 *  that graph (shelfKit), here as the content module declares a shelf, so a seed made before shows them too. */
const WORN_PAIR: ReadonlySet<string> = new Set(["Item_Gauntlet_Silver", "Item_Gauntlet_Gold"]);

type ShelfDecl = { id: string; from: string; add?: { ref: string; from: string; set?: Record<string, number | Record<string, number>> }[]; components: Record<string, unknown>; rows: Record<string, unknown> };
/** what a shelf's actor copies, and the components it gets from other actors */
function shelfKit(s: ShelfPlan): { from: string; adds: (readonly [string, string])[] } {
  const posed = !!displayOf(s) || WORN_PAIR.has(s.item) || s.item === "Item_Range_SlingShot";
  const adds = [...addsOf(s)].filter(([ref]) => !posed || !(POSE_REFS as readonly string[]).includes(ref));
  // Inherit the shared Item_Common graph from the shield shelf. Its actual
  // animations, appearance and pouch content must all come from the sold item.
  if (posed) adds.push(["ASInfoRef", s.item], ["AnimationRef", s.item]);
  return { from: posed ? "Shop_Weapon_Shield_Deku" : s.f ?? SHOP_BASE, adds };
}

// ---- a Triforce Piece's shelf (s.tp). Its pouch content is the token's with two values changed (componentsOf), and
//      Longshot lets an actor name a component once only, changed, added or taken away: an actor that adds the token's
//      pouch content and changes it too is refused, and with it ALL of the mod's content (declare.rs Seen.once; seen in
//      the game 2026-12-22, a seed with a piece on a shelf). So a BASE actor adds the token's pouch content, and the
//      piece's shelf copies the base and changes it there. One base for each actor the shelves would have copied
//      (one, as the game is: every such shelf is the token's). The base is placed nowhere and has no row of the tables.
/** which base a piece's shelf copies: by what it would have copied itself */
export const pieceBaseOf = (s: ShelfPlan): string => shelfKit(s).from;
/** the actors the pieces' shelves of a plan would have copied, each once, in a fixed order: base k copies the k-th */
export const pieceBases = (S: readonly ShelfPlan[]): string[] => [...new Set(S.filter((s) => s.tp).map(pieceBaseOf))].sort();
/** a base's id: a letter, then letters and digits, 24 at most (Longshot's id_ok: no "_", so not the copied actor's name) */
export const pieceBaseId = (k: number): string => `PieceBase${k}`;
/** base `k`'s declaration: what the shelf would have copied, with the pouch content the shelf would have added */
export function pieceShelfBase(s: ShelfPlan, k: number): ShelfDecl {
  const { from, adds } = shelfKit(s);
  return { id: pieceBaseId(k), from, add: adds.filter(([ref]) => ref === "PouchContentRef").map(([ref, f]) => ({ ref, from: f })),
    components: {}, rows: { GameActorInfo: { IsRespawn: false } } };
}

/** Bug 1275. The same model is lifted over Link's hands. The large bag reaches 0.57 m above
 *  its origin, plus 0.2 m of empty space. Give it the shelf's size and leave just a small gap.
 *  Set the size on the added component itself, never change a component twice. */
function shelfAdd(s: ShelfPlan, [ref, from]: readonly [string, string]) {
  if (ref === "PouchContentRef") {
    if (s.o) return { ref, from, set: HELD_LOW };
    if (s.item === "Item_StickBag_Large") return { ref, from, set: { "GetDemoOffsetPos/Y": 0.06 } };
  }
  if (ref === "ModelInfoRef" && s.item === "Item_StickBag_Large" && s.scale) {
    return { ref, from, set: { DebugModelScale: { X: s.scale, Y: s.scale, Z: s.scale } } };
  }
  return { ref, from };
}

/** a shelf actor's declaration (actor()'s argument). `base`: for a piece's shelf, the game name actor() gave its base */
export function shelfActorDecl(s: ShelfPlan, base?: string): ShelfDecl {
  const kit = shelfKit(s);
  if (s.tp && !base) throw new Error(`the piece's shelf ${s.id} has no base to copy`);
  const adds = s.tp ? kit.adds.filter(([ref]) => ref !== "PouchContentRef") : kit.adds;
  return {
    id: shelfActorId(s.id),
    from: s.tp ? base! : kit.from,
    // (ours is held up from its base: the pouch content is the sold item's but for that height)
    ...(adds.length ? { add: adds.map(a => shelfAdd(s, a)) } : {}),
    components: componentsOf(s),
    rows: { GameActorInfo: { IsRespawn: false } },
  };
}

/** a shelf actor's ActorInfo row's paths set over a copy of its item's row */
export function rowOf(sh: ShopPlan, s: ShelfPlan): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  const name = s.w ?? (s.tp ? pieceGameName() : s.n === undefined ? s.item : s.n);
  if (name !== null) r.ActorName = name;
  (s.h ?? sh.h).forEach((v, k) => { if (v !== null) r[HEAPS[k]] = v; });
  Object.assign(r, s.x ?? {});
  if ((s.scale ?? 1) !== 1) r.DebugModelScale = { X: s.scale, Y: s.scale, Z: s.scale };
  return r;
}

/** a float32's value in 9 digits (enough to come back the same: Math.fround) */
const f9 = (v: number): number => Number(v.toPrecision(9));

/** A goods list's place sold: [its index, the shelf's index in S, the entry's other keys kept as they are] */
export type GoodsPlace = readonly [number, number, Readonly<Record<string, string | number | boolean>>];

export interface ShopPlan {
  /** the ActorInfo and PouchActorInfo tables' paths */
  readonly t: readonly [string, string];
  /** a shelf's heaps (InstanceHeapSize, PreActorRenderInfoHeapSize), where its own `h` does not say */
  readonly h: readonly (number | null)[];
  readonly S: readonly ShelfPlan[];
  /** map files */
  readonly F: readonly string[];
  /** shelf placements: [file, hash (16 hex digits), shelf, its Y where lifted, its Rotate where turned (null: none)],
   *  the game's values (9 digits), trailing nulls left out */
  readonly P: readonly (readonly [number, string, number, (number | null)?, (readonly [number, number, number] | null)?])[];
  /** boards put away (BOARD, SOLD_OUT): [file, hash, its Y] */
  readonly B: readonly (readonly [number, string, number])[];
  /** goods lists: [its ShopParam's name (SHOP_PARAM), its places sold] */
  readonly G: readonly (readonly [string, readonly GoodsPlace[]])[];
  /** the adult Potion Shop keeper's own list (potion_adult): [his actor, his ShopRef's places sold] */
  readonly K?: readonly [string, readonly GoodsPlace[]];
}

/** The game names of the content module's declarations, for the tests and the diff tool: a shelf's actor as Longshot
 *  names it is not known before the content module runs, so the plan names shelves by id. */
export const shelfName = (id: string): string => SHOP_PREFIX + id;

/** a shelf actor's id in the content module (Longshot's ids are letters and digits, at most 24): "ShelfKokiri0" */
export function shelfActorId(id: string): string {
  const m = /^([a-z]+)_(\d+)$/.exec(id);
  if (!m || m[1].length + m[2].length > 18) throw new Error(`the shops: no actor id for shelf ${id}`);
  return `Shelf${m[1][0].toUpperCase()}${m[1].slice(1)}${m[2]}`;
}

/** a shelf actor's game name, as Longshot names an actor() of `Shop_` actors: Shop_<the mod's word>_<its id> */
export const shelfGameName = (word: string, id: string): string => `Shop_${word}_${shelfActorId(id)}`;

/** The shelf that `name` is, by its flag, of a plan's shelves (null: none). A shelf named by itself (shelfnames.ts) has its
 *  item told by this name when it is bought. */
export function shelfNamed(S: readonly ShelfPlan[], word: string, name: string): string | null {
  const at = `Shop_${word}_`;
  const s = name.startsWith(at) ? S.find((x) => /^[a-z]+_\d+$/.test(x.id) && shelfGameName(word, x.id) === name) : undefined;
  return s ? shelfFlag(s) : null;
}

/** How many declarations the content module makes of a plan's shops. */
export function shopDeclarations(sh: ShopPlan | undefined | null): number {
  if (!sh) return 0;
  const files = new Set([...sh.P.map((p) => p[0]), ...sh.B.map((b) => b[0])]);
  // (and a base for the pieces' shelves, one for each actor they would have copied: pieceShelfBase)
  return sh.S.length + pieceBases(sh.S).length + 2 + files.size + sh.G.length + (sh.K ? 1 : 0);
}

// ---- the entry's part ----

/** What the entry reads of the game (content.read and romfs), and its frame wait. */
export interface ShopIO {
  row(table: string, key: string): Promise<Record<string, unknown> | null>;
  component(actor: string, name: string): Promise<Record<string, unknown> | null>;
  /** a RomFS file, decompressed; null when the game has none */
  load(path: string): Promise<Uint8Array | null>;
  /** whether the RomFS has the file */
  exists(path: string): boolean;
  /** the next frame */
  wait(): Promise<void>;
  /** the clock the work's steps are timed by, in ms (left out: Date.now) */
  now?(): number;
}

/**
 * How long the shops' work runs in one frame before it waits for the next. A mod's callback, the promise jobs it runs
 * included, has 50 ms of CPU in Longshot; past it the job is cut where it is, uncatchably, and the async work it was
 * part of never ends (w2shops3: one map file of the Kokiri Forest, 0.5 MB, read whole in one frame: a 50.5 ms fault,
 * and the seed was never made). The game's interpreter is many times slower than Node's: a step is one actor, one shelf
 * or one goods entry, far under a millisecond in Node.
 */
export const SLICE_MS = 8;

/** The shops' work spread over frames: `step()` waits for the next frame once SLICE_MS of work ran since the last
 *  wait; `wait()` always waits. Counted in `waits`. */
export function slicer(io: Pick<ShopIO, "wait" | "now">, ms = SLICE_MS): { step(): Promise<void>; wait(): Promise<void>; readonly waits: number } {
  const now = io.now ? () => io.now!() : () => Date.now();
  let since = now(), waits = 0;
  const wait = async (): Promise<void> => { waits++; await io.wait(); since = now(); };
  return {
    step: async () => { if (now() - since >= ms) await wait(); },
    wait,
    get waits() { return waits; },
  };
}

// (a small BYML reader of what the shops read: dictionaries, arrays, strings, numbers; floats as float32's value)
type BNode = { t: number; v: number; at: number };
// (its key and string tables read as a string is asked for, not all at once: a map file of 0.5 MB has thousands, and
//  reading them all was most of a frame's 50 ms in the game; an array's items one by one, the work's steps between them)
class Doc {
  private readonly d: DataView;
  private readonly keyAt: number;
  private readonly stringAt: number;
  private readonly keys = new Map<number, string>();
  private readonly strings = new Map<number, string>();
  readonly root: BNode;
  constructor(b: Uint8Array) {
    this.d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b[0] !== 0x59 || b[1] !== 0x42) throw new Error("not a little-endian BYML");
    this.keyAt = this.u32(4);
    this.stringAt = this.u32(8);
    const r = this.u32(12);
    this.root = { t: this.d.getUint8(r), v: r, at: r };
  }
  private u32(at: number): number { return this.d.getUint32(at, true); }
  private entry(table: Map<number, string>, at: number, i: number): string {
    let s = table.get(i);
    if (s === undefined) {
      if (!at || i >= this.u32(at) >>> 8) throw new Error(`a BYML string ${i} past its table`);
      let p = at + this.u32(at + 4 + 4 * i);
      const bytes: number[] = [];
      while (this.d.getUint8(p)) bytes.push(this.d.getUint8(p++));
      s = utf8(bytes);
      table.set(i, s);
    }
    return s;
  }
  private key(i: number): string { return this.entry(this.keys, this.keyAt, i); }
  dict(n: BNode): Map<string, BNode> {
    if (n.t !== 0xc1) throw new Error("not a dictionary");
    const out = new Map<string, BNode>(), count = this.u32(n.v) >>> 8;
    for (let i = 0; i < count; i++) {
      const e = n.v + 4 + 8 * i, w = this.u32(e);
      out.set(this.key(w & 0xffffff), { t: w >>> 24, v: this.u32(e + 4), at: e + 4 });
    }
    return out;
  }
  /** an array's length */
  size(n: BNode): number {
    if (n.t !== 0xc0) throw new Error("not an array");
    return this.u32(n.v) >>> 8;
  }
  /** an array's item `i` */
  item(n: BNode, i: number): BNode {
    const count = this.size(n), vals = n.v + 4 + ((count + 3) & ~3);
    return { t: this.d.getUint8(n.v + 4 + i), v: this.u32(vals + 4 * i), at: vals + 4 * i };
  }
  array(n: BNode): BNode[] {
    const out: BNode[] = [];
    for (let i = 0, count = this.size(n); i < count; i++) out.push(this.item(n, i));
    return out;
  }
  value(n: BNode): string | number | boolean {
    switch (n.t) {
      case 0xa0: return this.entry(this.strings, this.stringAt, n.v);
      case 0xd0: return n.v !== 0;
      case 0xd1: return n.v | 0;
      case 0xd2: return this.d.getFloat32(n.at, true);
      case 0xd3: return n.v >>> 0;
      case 0xd4: case 0xd5: return this.u32(n.v + 4).toString(16).padStart(8, "0") + this.u32(n.v).toString(16).padStart(8, "0");
      default: throw new Error(`a BYML node of type ${n.t.toString(16)}`);
    }
  }
  get(n: BNode | undefined, key: string): BNode | undefined {
    if (!n || n.t !== 0xc1) return undefined;
    for (let i = 0, count = this.u32(n.v) >>> 8; i < count; i++) {
      const e = n.v + 4 + 8 * i, w = this.u32(e);
      if (this.key(w & 0xffffff) === key) return { t: w >>> 24, v: this.u32(e + 4), at: e + 4 };
    }
    return undefined;
  }
  /** three floats of an array (Translate, Rotate), or null */
  three(n: BNode | undefined): [number, number, number] | null {
    if (!n || n.t !== 0xc0) return null;
    const a = this.array(n);
    if (a.length !== 3 || a.some((x) => x.t !== 0xd2)) return null;
    return [this.value(a[0]) as number, this.value(a[1]) as number, this.value(a[2]) as number];
  }
}

function utf8(bytes: number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    let c: number, n: number;
    if (b < 0x80) { c = b; n = 1; } else if (b >= 0xf0) { c = b & 7; n = 4; } else if (b >= 0xe0) { c = b & 15; n = 3; } else { c = b & 31; n = 2; }
    for (let k = 1; k < n; k++) c = (c << 6) | (bytes[i + k] & 63);
    s += String.fromCodePoint(c);
    i += n;
  }
  return s;
}

/** A SARC archive's members by name (little-endian, as the game's packs). */
export function sarcMembers(b: Uint8Array): Map<string, Uint8Array> {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== "SARC") throw new Error("not a SARC archive");
  const header = d.getUint16(4, true), data = d.getUint32(0x0c, true);
  const sfat = header;
  const count = d.getUint16(sfat + 6, true);
  const names = sfat + 0x0c + 16 * count + 8;
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const e = sfat + 0x0c + 16 * i;
    const attr = d.getUint32(e + 4, true), start = d.getUint32(e + 8, true), end = d.getUint32(e + 12, true);
    let p = names + (attr & 0xffffff) * 4;
    const bytes: number[] = [];
    while (b[p]) bytes.push(b[p++]);
    out.set(utf8(bytes), b.subarray(data + start, data + end));
  }
  return out;
}

/** The ActorParam chain of an actor in its pack: each file's Components, the actor's own first. */
function chainOf(pack: Map<string, Uint8Array>, actor: string): Map<string, string>[] {
  const out: Map<string, string>[] = [];
  let m: string | null = ACTOR_FILE(actor);
  for (let k = 0; k < 8 && m; k++) {
    const bytes = pack.get(m);
    if (!bytes) break;
    const doc = new Doc(bytes);
    const comps = new Map<string, string>();
    const c = doc.get(doc.root, "Components");
    if (c) for (const [key, n] of doc.dict(c)) if (n.t === 0xa0) comps.set(key, doc.value(n) as string);
    out.push(comps);
    const parent = doc.get(doc.root, "$parent");
    const p = parent && parent.t === 0xa0 ? (doc.value(parent) as string) : "";
    m = p.startsWith("Work/") && p.endsWith(".gyml") ? p.slice(5, -5) + ".bgyml" : null;
  }
  return out;
}

/** The member a component reference names in an actor's pack (following its parents), or null: "" taken away, or a
 *  file the pack has not (an "add" copies only what the pack has). */
function refMember(pack: Map<string, Uint8Array>, actor: string, ref: string): string | null {
  for (const comps of chainOf(pack, actor)) {
    const v = comps.get(ref);
    if (v === undefined) continue;
    const m = v.startsWith("?") ? v.slice(1) : v;
    return m && pack.has(m) ? m : null;
  }
  return null;
}

const json = (v: unknown): unknown => JSON.parse(JSON.stringify(v));

/**
 * The entry's part: the plan of the shops from the worker's shelves and the game (`io`). `before`: the plan whose
 * changes the game is served now (the map files and goods lists read are the served ones): its records give each
 * changed placement's own values. Throws, naming it, where Python's seed maker stops ("the shops: ...").
 */
export async function planShops(ss: SeedShops, io: ShopIO, before: ShopPlan | null | undefined, tablePaths: readonly [string, string]): Promise<ShopPlan> {
  const T = ss.fit;
  const work = slicer(io);
  const shelfIndex = new Map<string, number>();
  ss.shelves.forEach(([key, index], k) => shelfIndex.set(`${key}_${index}`, k));
  // the shelf actors: rows, models, what they take from other actors
  const rows = new Map<string, Record<string, unknown> | null>();
  const row = async (key: string) => {
    if (!rows.has(key)) rows.set(key, await io.row("ActorInfo", key));
    return rows.get(key)!;
  };
  const heaps = await row(SHOP_ROW_HEAPS);
  if (!heaps) throw new Error(`the shops: the game's ActorInfo has no row of ${SHOP_ROW_HEAPS}`);
  const packs = new Map<string, Map<string, Uint8Array>>();
  const packOf = async (actor: string) => {
    if (!packs.has(actor)) {
      const b = await io.load(`Pack/Actor/${actor}.pack.zs`);
      if (!b) throw new Error(`the shops: ${actor} has no pack`);
      packs.set(actor, sarcMembers(b));
      await work.wait();
    }
    return packs.get(actor)!;
  };
  const goron = HEAPS.map((h) => (typeof heaps[h] === "number" ? (heaps[h] as number) + HEAP_MORE : null));
  const harp = T.songs.length ? await row(T.songLookRow) : null;
  if (T.songs.length && !harp) throw new Error(`the shops: the game's ActorInfo has no row of ${T.songLookRow}`);
  const shelves: ShelfPlan[] = [];
  for (const [key, index, game, seedItem, price, flag] of ss.shelves) {
    const piece = seedItem === TRIFORCE_ITEM, item = piece ? PIECE_FROM : seedItem;
    const shownAs = T.modelAs[item] ?? item;
    const own = await row(item);
    if (!own) throw new Error(`the shops: the game's ActorInfo has no row of ${item}`);
    const look = shownAs === item ? own : await row(shownAs);
    if (!look) throw new Error(`the shops: the game's ActorInfo has no row of ${shownAs}`);
    const [lift, scale] = fitOf(T, key, item, modelBox(look));
    const turn = turnOf(T, key, item);
    const pack = await packOf(item);
    if (!refMember(pack, item, "PouchContentRef")) throw new Error(`${item} has no model or no place in the pouch: it cannot be put on a shelf`);
    const model = await io.component(shownAs, "ModelInfo");
    if (!model || typeof model.FmdbName !== "string") throw new Error(`${item} has no model or no place in the pouch: it cannot be put on a shelf`);
    const m: Record<string, unknown> = json(model) as Record<string, unknown>;
    if (scale !== 1) m.DebugModelScale = { X: scale, Y: scale, Z: scale };
    // (the ActorInfo row: the item's, its ActorName kept (a copied row's names the new one otherwise), its model's
    //  fields those of what it is shown as, its heaps a shelf's; the size where Python's Scale was)
    const song = T.songs.includes(item);
    const x: Record<string, unknown> = {};
    if (shownAs !== item) for (const k of ["FmdbName", "ModelProjectName", "ModelAabbMin", "ModelAabbMax", "AnimationResources"]) if (k in look) x[k] = json(look[k]);
    let h = HEAPS.map((k, i) => (typeof own[k] === "number" && goron[i] !== null ? Math.max((own[k] as number) + HEAP_MORE, goron[i]!) : null));
    if (song) {
      // (a song looks like Sheik's harp, SONG_LOOK: its model, box and the larger heaps, song_look_rows; on every
      //  seed in Python, here on its shelves: the song's own actor is another stage's)
      m.FmdbName = m.ModelProjectName = T.songLook;
      for (const k of ["FmdbName", "ModelProjectName", "ModelAabbMax", "ModelAabbMin"]) if (k in harp!) x[k] = json(harp![k]);
      h = h.map((v, i) => (v !== null && typeof harp![HEAPS[i]] === "number" ? Math.max(v, harp![HEAPS[i]] as number) : v));
    }
    const a: [string, string][] = [];
    let f: string | undefined;
    if (T.poseAs.includes(item)) {
      // (a copy of the game's shelf of what it is shown as: its model, pose and price are that shelf's own, and its
      //  pouch content the item's when not the same file)
      f = shownAs;
      if (refMember(pack, item, "PouchContentRef") !== refMember(await packOf(shownAs), shownAs, "PouchContentRef")) a.push(["PouchContentRef", item]);
    } else {
      a.push(["PouchContentRef", item]);
      // (the item's own pose, SHELF_OWN_POSE: only when its three files are in its pack: the gauntlets' ASRef names the
      //  shared AS/Item_Common.root.asb, which no add can name, and their pose without it is left out whole)
      if (T.ownPose.includes(item) && POSE_REFS.every((ref) => refMember(pack, item, ref))) for (const ref of POSE_REFS) a.push([ref, item]);
    }
    // (a copy of the game's shelf keeps its own model file, only its size changed; a shelf of its item's own model
    //  adds the item's file unchanged (addsOf), where its pack has it)
    const ownModel = !f && !song && shownAs === item && scale === 1 && refMember(pack, item, "ModelInfoRef") !== null;
    const mm = f ? (scale !== 1 ? { DebugModelScale: m.DebugModelScale } : null) : ownModel ? null : m;
    const name = typeof own.ActorName === "string" ? own.ActorName : null;
    const s: ShelfPlan = {
      id: `${key}_${index}`, item, price, flag: packFlag(flag), g: game,
      ...(lift ? { lift } : {}), ...(scale !== 1 ? { scale } : {}), ...(turn ? { turn } : {}), ...(mm ? { m: mm } : {}),
      ...(name !== item ? { n: name } : {}), ...(h.some((v, i) => v !== goron[i]) ? { h } : {}), ...(Object.keys(x).length ? { x } : {}),
      ...(f ? { f } : {}), ...(piece ? { tp: 1 as const } : {}),
    };
    const want = [...a, ...(ownModel ? [["ModelInfoRef", item] as const] : [])];
    const same = (u: readonly (readonly [string, string])[], v: readonly (readonly [string, string])[]) =>
      u.length === v.length && u.every(([r0, a0], i) => v[i][0] === r0 && v[i][1] === a0);
    shelves.push(same(addsOf(s), want) ? s : { ...s, a: want });
    await work.step();
  }
  // the goods lists, read in a keeper's pack (the served one: an earlier seed's changes are left out by the keys kept)
  const G: [string, GoodsPlace[]][] = [];
  let K: [string, GoodsPlace[]] | undefined;
  const changedBefore = new Set((before?.G ?? []).flatMap(([param, places]) => places.map(([i]) => `${SHOP_PARAM(param)}|${i}`)));
  for (const [i] of before?.K?.[1] ?? []) changedBefore.add(`K|${i}`);
  for (const shop of ss.shops) {
    const sells = ss.shelves.filter(([key]) => key === shop.key);
    for (const param of shop.params) {
      const adult = param === T.potionAdult;
      const member = SHOP_PARAM(adult ? param.replace(/_Adult$/, "") : param);
      const keeper = adult ? T.potionKeeper : [param, `${param}_Child`, `${param}_Adult`].find((k) => io.exists(`Pack/Actor/${k}.pack.zs`));
      if (!keeper) throw new Error(`no pack has the goods list ${param}`);
      const pack = await packOf(keeper);
      const bytes = pack.get(member);
      if (!bytes) throw new Error(`no pack has the goods list ${param}`);
      const doc = new Doc(bytes);
      const goods = doc.get(doc.root, "GoodsList");
      if (!goods || goods.t !== 0xc0) throw new Error("no goods list");
      const entries = doc.array(goods);
      const places: GoodsPlace[] = [];
      for (const [key, index, game] of sells) {
        await work.step();
        const e = entries[index];
        const actor = e ? doc.get(e, "Actor") : undefined;
        const name = actor && actor.t === 0xa0 ? doc.value(actor) : null;
        if (name !== ACTOR_REF(game) && !changedBefore.has(adult ? `K|${index}` : `${member}|${index}`)) throw new Error(`the goods list's place ${index} is not ${game}`);
        const keep: Record<string, string | number | boolean> = {};
        for (const [k, n] of doc.dict(e)) {
          if (GOODS_DROPPED.has(k)) continue;
          if (n.t >= 0xc0 && n.t <= 0xc3) throw new Error(`the goods list's place ${index}: ${k} is not a plain value`);
          keep[k] = doc.value(n);
        }
        places.push([index, shelfIndex.get(`${key}_${index}`)!, keep]);
      }
      if (adult) K = [T.potionKeeper, places];
      else G.push([param, places]);
    }
  }
  // the map files: each shelf of a sold place (its own Gyaml and its ShopItemIndex), lifted and turned; the boards
  const F: string[] = [];
  const P: (readonly [number, string, number, (number | null)?, ([number, number, number] | null)?])[] = [];
  const B: [number, string, number][] = [];
  const wasP = new Map<string, readonly [string, number | null, readonly [number, number, number] | null]>();
  const wasB = new Map<string, number>();
  for (const [f, h, s, y, rot] of before?.P ?? []) wasP.set(`${before!.F[f]}|${h}`, [before!.S[s].g, y ?? null, rot ?? null]);
  for (const [f, h, y] of before?.B ?? []) wasB.set(`${before!.F[f]}|${h}`, y);
  const boardsDone = new Set<string>();
  for (const shop of ss.shops) {
    const sells = new Map(ss.shelves.filter(([key]) => key === shop.key).map(([key, index, game]) => [`${game}|${index}`, shelfIndex.get(`${key}_${index}`)!]));
    let found = 0;
    // (the "sold out" boards wait for all the shop's files: the Kokiri shop's stand in another one than its shelves)
    const spots: { at: [number, number, number]; ours: boolean }[] = [], signs: { file: string; hash: string; at: [number, number, number] }[] = [];
    const kept = new Set<string>();
    for (const file of shop.files) {
      const bytes = await io.load(file);
      await work.wait();
      if (!bytes) continue;
      const doc = new Doc(bytes);
      const actors = doc.get(doc.root, "Actors");
      if (!actors || actors.t !== 0xc0) continue;
      // (each actor a step: the Kokiri Forest's map files have thousands)
      const list: { hash: string; gyaml: string; index: number; at: [number, number, number] | null; rot: [number, number, number] | null }[] = [];
      for (let i = 0, count = doc.size(actors); i < count; i++) {
        await work.step();
        const n = doc.item(actors, i);
        const hn = doc.get(n, "Hash");
        const hash = hn ? String(doc.value(hn)) : "";
        const was = wasP.get(`${file}|${hash}`);
        const gn = doc.get(n, "Gyaml");
        const gyaml = was ? was[0] : gn && gn.t === 0xa0 ? (doc.value(gn) as string) : "";
        const idx = doc.get(doc.get(n, "Dynamic"), "ShopItemIndex");
        const index = idx && (idx.t === 0xd1 || idx.t === 0xd3) ? (doc.value(idx) as number) : 0;
        let at = doc.three(doc.get(n, "Translate"));
        if (at && was && was[1] !== null) at = [at[0], Math.fround(was[1]), at[2]];
        const board = wasB.get(`${file}|${hash}`);
        if (at && board !== undefined) at = [at[0], Math.fround(board), at[2]];
        const rot: [number, number, number] | null = was && was[2] ? [Math.fround(was[2][0]), Math.fround(was[2][1]), Math.fround(was[2][2])] : doc.three(doc.get(n, "Rotate"));
        list.push({ hash, gyaml, index, at, rot });
        if (at && gyaml === SOLD_OUT) signs.push({ file, hash, at });
        else if (at && gyaml.startsWith("Shop_") && !gyaml.startsWith("Shop_Board_")) spots.push({ at, ours: sells.has(`${gyaml}|${index}`) });
        else if (KEEPER.test(gyaml)) {
          const links = doc.get(n, "Links");
          for (const l of links?.t === 0xc0 ? doc.array(links) : []) { const to = doc.get(l, "Dst"); if (to) kept.add(String(doc.value(to))); }
        }
      }
      const changed: [number, number, number][] = [];
      for (const p of list) {
        const s = sells.get(`${p.gyaml}|${p.index}`);
        if (s === undefined) continue;
        if (!p.at) throw new Error(`${file}: a shelf of ${shop.key} has no place`);
        changed.push(p.at);
        let fi = F.indexOf(file);
        if (fi < 0) { fi = F.length; F.push(file); }
        const sp = shelves[s];
        // (a dungeon key's too: a model of ours stands higher, shelflooks.ts; the game's own is not moved)
        const y0 = sp.lift || KEY_ITEMS.has(sp.item) ? f9(p.at[1]) : null, r0 = sp.turn && p.rot ? p.rot.map(f9) as [number, number, number] : null;
        P.push(r0 ? [fi, p.hash, s, y0, r0] : y0 !== null ? [fi, p.hash, s, y0] : [fi, p.hash, s]);
        found++;
      }
      for (const p of list) {
        await work.step();
        if (!p.gyaml.startsWith(BOARD) || !p.at || boardsDone.has(`${file}|${p.hash}`)) continue;
        const at = p.at;
        if (!changed.some(([x, y, z]) => Math.abs(at[0] - x) <= BOARD_NEAR && Math.abs(at[2] - z) <= BOARD_NEAR && Math.abs(at[1] - y) <= BOARD_NEAR)) continue;
        let fi = F.indexOf(file);
        if (fi < 0) { fi = F.length; F.push(file); }
        boardsDone.add(`${file}|${p.hash}`);
        B.push([fi, p.hash, f9(at[1])]);
      }
    }
    for (const { file, hash, at } of signs) {
      await work.step();
      if (kept.has(hash)) continue;
      // (its own shelf is the nearest: the next one can be as near as BOARD_NEAR)
      let ours = false, least = Infinity;
      for (const p of spots) {
        const d = at.map((v, k) => Math.abs(v - p.at[k])), far = Math.hypot(...d);
        if (Math.max(...d) <= BOARD_NEAR && far < least) { least = far; ours = p.ours; }
      }
      if (!ours) continue;
      let fi = F.indexOf(file);
      if (fi < 0) { fi = F.length; F.push(file); }
      B.push([fi, hash, f9(at[1])]);
    }
    const sold = ss.shelves.filter(([key]) => key === shop.key).length;
    if (found < sold) throw new Error(`${shop.key}: the map files have ${found} of its ${sold} shelves`);
  }
  return { t: [tablePaths[0], tablePaths[1]], h: goron, S: shelves, F, P, B, G, ...(K ? { K } : {}) };
}

/** What a start with the plan in force reads back of it (the entry's check): each shelf actor's rows and price, each
 *  goods list's place, each shelf placement and board as the plan says; `wrong`: the first few that are not. */
export interface ShopsHeld { readonly shelves: number; readonly goods: number; readonly places: number; readonly boards: number; readonly wrong: string[] }

export async function heldShops(sh: ShopPlan, word: string, io: ShopIO): Promise<ShopsHeld> {
  const wrong: string[] = [];
  const work = slicer(io);
  const names = sh.S.map((s) => shelfGameName(word, s.id));
  let shelves = 0, goods = 0, places = 0, boards = 0;
  for (const [k, s] of sh.S.entries()) {
    await work.step();
    const a = await io.row("ActorInfo", names[k]), p = await io.row("PouchActorInfo", names[k]);
    // (the row the plan's patch adds, copied from the item, not the content stage's own from the actor copied: both
    //  add the key, and which applies first is the patch files' order by name; its model is the item's or the shown one's)
    const model = (s.x?.FmdbName as string | undefined) ?? (await io.row("ActorInfo", s.item))?.FmdbName;
    const worn = !p || Object.entries(shelfWorn(s.item)).every(([field, v]) => p[field] === v);
    if (a && p && p.BuyingPrice === s.price && a.FmdbName === model && worn) shelves++;
    else wrong.push(`${names[k]}: ${a ? (a.FmdbName === model ? "" : `the row's model ${String(a.FmdbName)}, not ${String(model)}; `) : "no ActorInfo row; "}` +
      `${p ? `price ${String(p.BuyingPrice)}` : "no PouchActorInfo row"}${worn ? "" : `, not in his hands as ${s.item}`}`);
  }
  const listOf = async (pack: Map<string, Uint8Array>, member: string | null) => {
    const bytes = member ? pack.get(member) : undefined;
    if (!bytes) return null;
    const doc = new Doc(bytes);
    const g = doc.get(doc.root, "GoodsList");
    return g && g.t === 0xc0 ? { doc, entries: doc.array(g) } : null;
  };
  const lists: [Map<string, Uint8Array> | null, string | null, readonly GoodsPlace[]][] = [];
  for (const [param, at] of sh.G) {
    const keeper = [param, `${param}_Child`, `${param}_Adult`].find((n) => io.exists(`Pack/Actor/${n}.pack.zs`));
    const b = keeper ? await io.load(`Pack/Actor/${keeper}.pack.zs`) : null;
    lists.push([b ? sarcMembers(b) : null, SHOP_PARAM(param), at]);
  }
  if (sh.K) {
    // (the adult keeper's ShopRef, as his actor names it now: a changed component is a file of its own)
    const b = await io.load(`Pack/Actor/${sh.K[0]}.pack.zs`);
    const pack = b ? sarcMembers(b) : null;
    lists.push([pack, pack ? refMember(pack, sh.K[0], "ShopRef") : null, sh.K[1]]);
  }
  for (const [pack, member, at] of lists) {
    const list = pack ? await listOf(pack, member) : null;
    for (const [i, k] of at) {
      const e = list?.entries[i];
      const v = (n: BNode | undefined) => (n && list ? list.doc.value(n) : undefined);
      const rel = e && list ? list.doc.get(e, "Release") : undefined;
      const got = [v(e && list ? list.doc.get(e, "Actor") : undefined), v(rel ? list!.doc.get(rel, "ReleaseGameData") : undefined), v(e && list ? list.doc.get(e, "StockNum") : undefined)];
      if (e && got[0] === ACTOR_REF(names[k]) && got[1] === shelfFlag(sh.S[k]) && got[2] === 1) goods++;
      else wrong.push(`${member ?? "a goods list"} ${i}: not ${names[k]} (${list ? (e ? `served ${String(got[0])}, flag ${String(got[1])}, stock ${String(got[2])}` : `${list.entries.length} places`) : "no list"})`);
    }
    await work.wait();
  }
  for (const [f, file] of sh.F.entries()) {
    const bytes = await io.load(file);
    await work.wait();
    const doc = bytes ? new Doc(bytes) : null;
    const actors = doc ? doc.get(doc.root, "Actors") : undefined;
    const byHash = new Map<string, BNode>();
    // (each actor a step, as planShops reads them)
    if (doc && actors && actors.t === 0xc0) {
      for (let i = 0, count = doc.size(actors); i < count; i++) {
        await work.step();
        const n = doc.item(actors, i), h = doc.get(n, "Hash");
        if (h) byHash.set(String(doc.value(h)), n);
      }
    }
    for (const p of sh.P) {
      if (p[0] !== f) continue;
      const n = byHash.get(p[1]);
      const { y, rot } = placed(sh, p);
      const at = n && doc ? doc.three(doc.get(n, "Translate")) : null, r = n && doc ? doc.three(doc.get(n, "Rotate")) : null;
      const ok = n && doc && doc.value(doc.get(n, "Gyaml")!) === names[p[2]] && (y === null || (at && at[1] === Math.fround(y))) &&
        (rot === null || (r && r.every((x, k) => x === Math.fround(rot[k]))));
      if (ok) places++;
      else wrong.push(`${file} ${p[1]}: not ${names[p[2]]} as the plan says`);
    }
    for (const [bf, h, y] of sh.B) {
      if (bf !== f) continue;
      const n = byHash.get(h);
      const at = n && doc ? doc.three(doc.get(n, "Translate")) : null;
      if (at && at[1] === Math.fround(Math.fround(y) - BOARD_AWAY)) boards++;
      else wrong.push(`${file} ${h}: the board not put away`);
    }
  }
  return { shelves, goods, places, boards, wrong: wrong.slice(0, 4) };
}

/** The values a shelf placement is given: its Y (lifted) and its Rotate (turned), as Python's shelf_actors writes them
 *  (float32 of the double sum: Longshot writes a JSON number as the game's float). */
export function placed(sh: ShopPlan, p: ShopPlan["P"][number]): { y: number | null; rot: [number, number, number] | null } {
  const s = sh.S[p[2]], y0 = p[3] ?? null, r0 = p[4] ?? null;
  const lift = displayOf(s)?.lift ?? s.lift;
  const y = lift && y0 !== null ? Math.fround(y0) + lift : null;
  const rot = s.turn && r0 ? r0.map((v, k) => Math.fround(v) + s.turn![k]) as [number, number, number] : null;
  return { y, rot };
}

/** A goods list's new entry for a place sold (shop_goods): the shelf actor, one in stock, shown while its flag is true. */
export function goodsEntry(actor: string, flag: string, keep: Readonly<Record<string, string | number | boolean>>): Record<string, unknown> {
  return { ...keep, Actor: ACTOR_REF(actor), Release: { IsCheckReleaseGameData: true, ReleaseGameData: flag }, StockNum: 1 };
}

export const BOARD_DROP = BOARD_AWAY;
export { SHOP_BASE };

import { actorPath, SPECIAL_DEAL_NONE } from "./drops.ts";
import { MOD_ID } from "./fixed.ts";
import { HELD_LOW } from "./models.ts";
import { modWord } from "./race.ts";
import { PIECE_FROM, PIECE_ID, TRIFORCE_ITEM } from "./triforce.ts";
