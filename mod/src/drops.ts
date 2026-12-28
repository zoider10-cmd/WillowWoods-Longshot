import { itemWords } from "./checks.ts";
import { PLACED_STEP } from "./fixcheck.ts";
import { BLUE, bagAmmo } from "./bagless.ts";
import { progressiveWords } from "./progressivewords.ts";

// Stage B: the Gold Skulltulas' drops and the Pieces of Heart lying in the world (rando_skulltulas, rando_heart_pieces),
// from makeSeed's decisions (skullDrops, heartDrops), as the frozen rando_seed.py main() makes their files:
//   - a Gold Skulltula of the shuffle drops its item (add_drop: Drop__DropActor on its placement, in every map file that
//     places it), the item made a pick-up (pickup_pack: touched to collect, as the token it replaces; POT_AS for the
//     Master Sword; DUNGEON_PICKUP, a dungeon's own, only with an item Anywhere: the item by Longshot's name, src/keys.ts);
//   - a lying piece (and a boss's Heart Container) that gives another item shows that item (PIECE_LOOK, CONTAINER_LOOK:
//     an actor of its own with the item's model, the map naming it; not for the Gerudo Valley's piece, another actor,
//     nor for PIECE_PLAIN). A shuffled lake bottle gets a dedicated pickup. Other unchanged actors can
//     still give their original item, which swaps.ts exchanges for the seed's reward.
// Pure: the worker (pipe.ts), the entry, the content module and the tools share it. No game ids here: the world's.

/** What a seed's drops are, as the worker hands them to the entry (made from its world: files and hashes). */
export interface DropsFacts {
  /** a Gold Skulltula given a drop, in one map file: [file, its hash, the drop's item, its Dynamic: 0 none, 1 without
   *  the key, 2 with it] */
  readonly skulls: readonly (readonly [string, string, string, number])[];
  /** a lying piece or container that shows another item, in one map file: [file, hash, its actor, the item] */
  readonly looks: readonly (readonly [string, string, string, string])[];
  /** a check whose actor gives its own item where the seed put another: [hash, own, the seed's item, its folder,
   *  its place] (own: OWNS' index) */
  readonly swaps: readonly (readonly [string, number, string, string, readonly number[]])[];
  /** each dropped item's pick-up: [item, each_time (its get scene each time), its model's scale (PICKUP_SCALES, 1 for
   *  none)] */
  readonly kinds: readonly (readonly [string, boolean, number])[];
  readonly notes: readonly string[];
}

/** What each kind of actor gives of its own (the willow-woods mod's tools/seed_to_mod.py OWN_GIVES). */
// ("held": a check whose item the game adds under a name Longshot has no room for, an ocarina's held item or the Master
//  Sword's pick-up: nothing to take back, the real item given after when Link lacks it)
import { type KeysPlan, dungeonOf, SMALL_KEY, isNamed, namedItem, plainOf } from "./keys.ts";
import { modWord } from "./race.ts";
import { PIECE_WORDS, TRIFORCE_ITEM } from "./triforce.ts";
import { MOD_ID } from "./fixed.ts";
import { LAKE_BOTTLE, LAKE_SPOT } from "./lake.ts";

export const OWNS = ["piece", "container", "sun", "letter", "held"] as const;
export type Own = (typeof OWNS)[number];

export const SKULLTULA = "Enemy_Skulltula_Gold";
export const PICKUP_BASE = "Obj_Token_Gold";
export const HEART = "Obj_Heart_Piece";
export const CONTAINER = "Obj_Heart_Container";
export const DROP_KEY = "Drop__DropActor";

export interface WorldLike {
  readonly files: readonly { readonly rel: string; readonly actors: readonly { h?: string; h32?: boolean; g?: string; t?: number[]; d?: readonly (readonly [string, number, unknown])[] }[] }[];
}
interface DecisionsLike {
  readonly skullDrops: readonly (readonly [string, string])[];
  readonly heartDrops: readonly (readonly [string, string])[];
  readonly owners: readonly (readonly [string, string])[];
}
type Consts = Record<string, unknown>;

const mapOf = <V>(c: unknown): Map<string, V> => new Map(((c as { m?: [string, V][] })?.m ?? []) as [string, V][]);
const setOf = (c: unknown): Set<string> => new Set(((c as { s?: string[] })?.s ?? (Array.isArray(c) ? c : [])) as string[]);

/** Python's own item per kind of actor (OWN_GIVES), and the actor's gyaml for it. */
function ownOf(C: Consts, gyaml: string): Own | null {
  if (gyaml === HEART || (C.HEART_ACTORS as string[] | undefined ?? []).includes(gyaml)) return "piece";
  if (gyaml === (C.CONTAINER ?? CONTAINER)) return "container";
  if (gyaml === C.SUN_ACTOR) return "sun";
  if (gyaml === C.RUTO_ACTOR) return "letter";
  return null;
}
export const OWN_ITEM: Readonly<Record<Own, string>> = { piece: HEART, container: CONTAINER, sun: "Item_Arrow_Fire", letter: "Item_Bottle_Letter", held: "" };
/** the real item of a name only a check's actor carries (seed_to_mod.py REAL_ITEM): what is granted */
const REAL_ITEM: Readonly<Record<string, string>> = { Item_Sword_Master: "Weapon_Sword_Master", Item_HeldOcarina_Fairy: "Item_Ocarina_Fairy", Item_HeldOcarina_Time: "Item_Ocarina_Time" };

/** A drop the game has no item actor of, so no pouch to read (Pack/Actor/Item_Sword_Master.pack.zs: none; Way 1's
 *  Item_Sword_Master was Willow Woods's own, rando_seed.py MASTER_PICKUP, made from the Biggoron's item): its pick-up is
 *  made as a named dungeon item's is (keys.ts): `from`'s pouch and pose (Way 1's), `model`'s model, the pouch adding the
 *  pick-up itself; taken, pickswap.ts grants `gives` once, by its key, and says "Got: <words>". Without it a seed with the
 *  Master Sword on a Gold Skulltula was refused (w2rel1, seed 4242: "its pouch could not be read"). */
export interface StandIn { readonly from: string; readonly model: string; readonly gives: string; readonly words: string }
export const STAND_INS: Readonly<Record<string, StandIn>> = {
  Item_Sword_Master: { from: "Item_Sword_Biggoron", model: "Weapon_Sword_Master", gives: "Weapon_Sword_Master", words: "Master Sword" },
  // (Triforce Hunt's piece: an item of ours, so no pack of the game's to read; nothing granted for it, holders.ts)
  [TRIFORCE_ITEM]: { from: "Item_Token_Gold", model: "Item_Token_Gold", gives: TRIFORCE_ITEM, words: PIECE_WORDS.name },
};
/** A pick-up's stand-in, or null (an item of its own: its pouch, model and pose). */
export const standInOf = (item: string): StandIn | null => (Object.prototype.hasOwnProperty.call(STAND_INS, item) ? STAND_INS[item] : null);
/** The actor whose pouch and pose a pick-up of `item` takes: a stand-in's, a dungeon item's plain one, else the item. */
export const pickupActor = (item: string): string => bottlePickup(item) ? LOOK_FROM : standInOf(item)?.from ?? plainOf(item);
// The bottle inventory is separate and cannot be undone by takeBack.
// Use a neutral pickup for each take, including repeated empty bottles.
export const bottlePickup = (item: string): boolean => /^Item_Bottle(?:_|$)/.test(item);
/** The actor whose model a pick-up of `item` shows. */
export const pickupModel = (item: string): string => standInOf(item)?.model ?? plainOf(item);
/** The notice when a stand-in's item is granted ("Got: Master Sword"). */
export const standInNotice = (item: string): string => `Got: ${standInOf(item)?.words ?? item}`;

/**
 * The seed's drops in the world's files: main()'s `drops` (seed.ts: POT_AS, DUNGEON_PICKUP) written by add_drop into
 * every file placing the Skulltula; the looks by piece_named (16392-16430); the swaps by seed_to_mod.py's OWN_GIVES.
 * `pins` (tests): a hash's item over the seed's.
 */
export function dropsOf(C: Consts, world: WorldLike, d: DecisionsLike, pins: ReadonlyMap<string, string> = new Map(),
    rings: readonly (readonly [string, number])[] = []): DropsFacts {
  const POT_AS = mapOf<string>(C.POT_AS), DUNGEON_ITEMS = (C.DUNGEON_ITEMS as string[]) ?? [];
  const PIECE_PLAIN = setOf(C.PIECE_PLAIN), owners = new Map(d.owners.map(([h, o]) => [h, o] as const));
  const notes: string[] = [];
  const drops = new Map<string, string>();
  for (const [h, item] of d.skullDrops) {
    let name = POT_AS.get(item) ?? item;
    // (Python's DUNGEON_PICKUP: a dungeon's own pick-up, its words naming the dungeon: here a pick-up of the item by
    //  Longshot's name (keys.ts), which pickswap.ts swaps for the named item, counted for its own dungeon)
    if (DUNGEON_ITEMS.includes(item) && owners.get(h)) name = namedItem(item, owners.get(h));
    drops.set(h, name);
  }
  // (a lying piece's dungeon item by Longshot's name too: its swap grants the named one, keys.ts)
  const hearts = new Map(d.heartDrops.map(([h, i]) => [h, DUNGEON_ITEMS.includes(i) && owners.get(h) ? namedItem(i, owners.get(h)) : i] as const));
  for (const [h, item] of pins) {
    if (drops.has(h) || hearts.has(h)) { if (drops.has(h)) drops.set(h, POT_AS.get(item) ?? item); else hearts.set(h, item); continue; }
    // (a pin on a place the seed kept as the game has it: a Skulltula, a piece; found in the world below)
    let found = false;
    for (const f of world.files) for (const a of f.actors) if (a.h === h && !a.h32) {
      if (a.g === SKULLTULA) { drops.set(h, POT_AS.get(item) ?? item); found = true; }
      else if (ownOf(C, a.g ?? "")) { hearts.set(h, item); found = true; }
    }
    if (!found) notes.push(`pin ${h}=${item}: no Gold Skulltula or lying piece of that hash`);
  }
  const skulls: [string, string, string, number][] = [];
  const looks: [string, string, string, string][] = [];
  const swaps = new Map<string, [string, number, string, string, number[]]>();
  for (const f of world.files) {
    for (const a of f.actors) {
      if (!a.h || a.h32) continue;
      if (a.g === SKULLTULA && drops.has(a.h)) {
        const drop = drops.get(a.h)!;
        skulls.push([f.rel, a.h, drop, !a.d ? 0 : a.d.some(([k]) => k === DROP_KEY) ? 2 : 1]);
        // (no "held" swap for a Skulltula's: its pick-up is swapped for the real item when taken, pickswap.ts; a stand-in's
        //  by its key, once. Way 1's held swap granted it a second time beside that, by another key)
        continue;
      }
      const item = hearts.get(a.h);
      const own = item !== undefined ? ownOf(C, a.g ?? "") : null;
      if (!own || item === undefined) continue;
      const real = REAL_ITEM[item] ?? item;
      // A bottle reaches a separate slot and cannot be taken back by a normal
      // inventory removal. Give this placement its own pickup instead (#315).
      if (a.h === LAKE_SPOT && own === "letter" && real !== OWN_ITEM.letter) {
        looks.push([f.rel, a.h, LAKE_BOTTLE, real]);
      }
      if (real !== OWN_ITEM[own] && !swaps.has(a.h)) {
        const folder = f.rel.split("/")[1] ?? "";
        swaps.set(a.h, [a.h, OWNS.indexOf(own), real, folder, (a.t ?? []).map((x) => Math.round(x * 10) / 10)]);
      }
      // (the look: piece_named renames only the base's own actor, the piece's or the container's; not the Gerudo
      //  Valley's piece, the sun's or Ruto's; nor an item a piece can't be taken showing, PIECE_PLAIN)
      if ((a.g === HEART || a.g === CONTAINER) && item !== a.g && !PIECE_PLAIN.has(item)) looks.push([f.rel, a.h, a.g, item]);
    }
  }
  const SCALES = mapOf<number>(C.PICKUP_SCALES);
  const sizes = new Map(rings);
  const kinds = [...new Set(skulls.map(([, , i]) => i))].sort().map((i) => {
    const plain = plainOf(i);
    const ring = plain === SMALL_KEY && (sizes.get(dungeonOf(i) ?? "") ?? 1) > 1;
    return [i, eachTime(C, i), (SCALES.get(plain) ?? 1) * (ring ? 1.5 : 1)] as const;
  });
  return { skulls, looks, swaps: [...swaps.values()], kinds, notes };
}


/** The look actors to make, [base, item], sorted (PIECE_LOOK % k, CONTAINER_LOOK % k). */
export function lookItems(f: DropsFacts): [string, string][] {
  const seen = new Map<string, [string, string]>();
  for (const [, , base, item] of f.looks) seen.set(`${base}|${item}`, [base, item]);
  return [...seen.values()].sort((a, b) => (a[0] + "|" + a[1] < b[0] + "|" + b[1] ? -1 : 1));
}

// ---- the gifts' Pieces of Heart (src/swaps.ts giftPiece, giftGetsPiece) ----

/** The gifts whose give runs the flow's heart step (Dm_SY_Get::CheckHeart) and whose game prize is a Piece of Heart: a
 *  seed item other than a piece there takes one piece back (tools/check_gift_hearts.py (src/swaps.ts puts them right) checks this list against the
 *  game's flows: every such gift of the shuffle must be in it). The frogs and the two
 *  Business Scrubs' hearts take part only with their rows on (check_gift_hearts.py walks SCRUBS too). */
export const PIECE_BACK_GIFTS: readonly string[] = ["bowling_heart", "skulltula_house_50", "fishing_child", "skull_kid_song", "archery_heart",
  "frogs", "frogs_game", "roof_man", "skull_kid_game", "dog_lady", "lab_dive", "scrub_heart_field", "scrub_heart_secret"];

/** A gift's swap, from its game prizes (olds) and the seed's item; null: none. */
export function giftSwapOf(key: string, olds: readonly string[], item: string): "giftPiece" | "giftGetsPiece" | null {
  if (olds.includes(HEART) && item !== HEART) return PIECE_BACK_GIFTS.includes(key) ? "giftPiece" : null;
  if (item === HEART && !olds.includes(HEART)) return "giftGetsPiece";
  return null;
}

// ---- the plan's part (plan.ts `dp`) ----

/** A component's changes, [path, value]. */
export type Sets = readonly (readonly [string, string | number | boolean])[];

export interface DropsPlan {
  /** Skulltulas' drops: [file (F), position of its placement in the file's Actors, the pick-up (k's index), its Dynamic
   *  (0 none, 1 without the key, 2 with it), optional placement hash (older plans omit it)] */
  readonly s: readonly (readonly [number, number, number, number, string?])[];
  /** pick-ups: [the item (I), components' changes (by name, as content.actor takes them), the item's references added] */
  readonly k: readonly (readonly [number, Readonly<Record<string, Sets>>, readonly string[]])[];
  /** looks: [base (BASES), the item (I)] */
  readonly l: readonly (readonly [number, number])[];
  /** 1: a blue rupee's pick-up too for each Skulltula whose ammunition needs a bag (blueRupees), after all of the above */
  readonly b?: 1;
  /** placements named by a look: [file (F), hash, look (l's index)] */
  readonly c: readonly (readonly [number, string, number])[];
  /** swaps: [hash, own (OWNS), the item (I), folder, place] */
  readonly w: readonly (readonly [string, number, number, string, readonly number[]])[];
}

export const BASES = [HEART, CONTAINER, LAKE_BOTTLE] as const;

/** A look's pouch: the base's, its SpecialDeal None (murmur3 of "None", a key item's, KeyItemDefault). The base's is
 *  the heart's, HeartContainer or HeartPiece: a container's look gave the seed's item and raised max life by a heart
 *  (w2b13, 12 -> 16 quarters), as Way 1's look did not (the game's side renamed its add, host/hos_main.c). */
export const SPECIAL_DEAL_NONE = 0xb6eede09;
export const LOOK_POUCH: Readonly<Record<string, number>> = { SpecialDeal: SPECIAL_DEAL_NONE };
/** The actor every look is copied from: the piece, the container's look too. A container's copy raised max life by a
 *  heart whatever its pouch said (w2b13; w2b14 SpecialDeal None; w2b15 a key item's GetType too), a piece's raised
 *  nothing (w2b11, w2b12, w2b15). The look shows the seed item's model, so the base's own model is not seen. */
export const LOOK_FROM = HEART;

/** The content module's ids of the pick-ups and looks. */
export const pickupId = (k: number): string => `Pick${k}`;
/** A pick-up's game name, as the content module's item() names it (pickswap.ts pickOf reads it back): the supported
 *  prefix, the mod's word, its id ("Zed_M6c0221f4_Pick3"). */
export const pickupGameName = (k: number, late = true): string => `${late ? "Zed" : "Obj"}_${modWord(MOD_ID)}_${pickupId(k)}`;
export const lookId = (k: number): string => `Look${k}`;
export const lookGameName = (k: number, late = true): string => `${late ? "Zed" : "Obj"}_${modWord(MOD_ID)}_${lookId(k)}`;

/** Both bag families need the loose scene. Native captions assume a fixed tier
 *  before the progressive grant has selected the actual item. */
export const bagPickup = (item: string): boolean => /^Item_(BombBag|BulletBag|Quiver)_(Small|Medium|Large)$/.test(item);

export function skullFindLevel(item: string, before?: number): number | "proxy" | undefined {
  // A scene proxy does not put its reward into the pouch. Native bags
  // temporarily count as an upgrade: the level without it (progressive.ts levelAtPayment).
  return !bagPickup(item) && usesSkullScene(item) ? "proxy" : before;
}

/** As in Way 1, keep the links but use ordinary pickup effects on shuffled drops. */
export function pickupOptions(item: string, sets: Readonly<Record<string, Sets>>) {
  const components: Record<string, Record<string, string | number | boolean>> = {};
  for (const [name, changes] of Object.entries(sets)) components[name] = Object.fromEntries(changes);
  if (item === "Item_Token_Gold" || item === PICKUP_BASE) return { components };
  const effects = "Obj_Shield_Deku";
  if (bottlePickup(item)) components.PouchContent = { ...components.PouchContent, ...LOOK_POUCH };
  components.ELink = { UserName: effects };
  components.SLink = { UserName: effects };
  components.PouchContent = {
    ...components.PouchContent, IsNeedThirdGetCaption: false, PickedUpEmitXlinkKey: "Item_PickedUp_General_Sphere",
  };
  return { components, rows: { ActorInfo: {
    ELinkUserName: effects, SLinkUserName: effects,
  } } };
}

/** How many declarations the drops take: a pick-up and a look an actor each, a patch per map file with drops, a change
 *  per look's placement. */
// Keep the expensive component data shared, but give different checks distinct
// actors. The game only reports the pickup name. The same hash on two maps
// must keep the same identity. Older plans have only file and actor index.
function pickupSources(dr: DropsPlan) {
  const sources = dr.k.map((_, i) => ({ template: i, source: "" }));
  const bySource = new Map<string, number>();
  const indices = dr.s.map(([f, at, template, , hash]) => {
    const source = hash ?? `legacy-${f}-${at}`;
    const known = bySource.get(source);
    if (known !== undefined) return known;
    const id = sources[template].source ? sources.length : template;
    sources[id] = { template, source };
    bySource.set(source, id);
    return id;
  });
  return { sources, indices };
}

/** The Skulltulas (by `sources`' numbers) that have a blue rupee's pick-up besides: arrows and bombs (bagless.ts). */
const blueOf = (sources: readonly { template: number; source: string }[], dr: DropsPlan, items: readonly string[]): { source: string; ammo: string }[] =>
  sources.flatMap(({ template, source }) => { const ammo = bagAmmo(items[dr.k[template][0]] ?? ""); return ammo && /^[0-9a-f]{16}$/.test(source) ? [{ source, ammo }] : []; });
/** The part with those pick-ups asked for; the same object where no Skulltula needs one. */
export function withBlueRupees(dr: DropsPlan, items: readonly string[]): DropsPlan {
  return blueOf(pickupSources(dr).sources, dr, items).length ? { ...dr, b: 1 } : dr;
}
/** Each: [the Skulltula's id, its blue rupee's pick-up's number, the ammunition it stands for]. */
export function blueRupees(plan: { I: readonly string[]; dp?: DropsPlan }): [string, number, string][] {
  const dr = plan.dp;
  if (!dr?.b) return [];
  const { sources } = pickupSources(dr);
  return blueOf(sources, dr, plan.I).map(({ source, ammo }, n) => [source, sources.length + n, ammo]);
}
/** The finished plan with those pick-ups, where they fit beside all it holds (its hints' texts too): `fits` by its
 *  declarations, `pack` its stored parts (a throw: too big). Else the same plan: they are a picture and words only, and
 *  without them the rupee is paid all the same (pickswap.ts). `asked`: how many the seed would have. */
export async function blueRupeesIfRoom<P extends { I: readonly string[]; dp?: DropsPlan }>(plan: P, fits: (p: P) => boolean,
    pack: (p: P) => Promise<string[]>): Promise<{ plan: P; parts: string[] | null; asked: number }> {
  const dp = plan.dp && withBlueRupees(plan.dp, plan.I);
  if (!dp || dp === plan.dp) return { plan, parts: null, asked: 0 };
  const more = { ...plan, dp }, asked = blueRupees(more).length;
  if (fits(more)) { try { return { plan: more, parts: await pack(more), asked }; } catch { /* (more than the settings store) */ } }
  return { plan, parts: null, asked };
}

export function dropDeclarations(dr: DropsPlan | undefined, items: readonly string[] = [], rings?: KeysPlan["r"],
    pots?: { readonly k: readonly (readonly [number, ...unknown[]])[] }): number {
  // (the token's scene tree is declared once for the Skulltulas' pick-ups and the pots' together: declare_drops.ts; the
  //  pots' own pick-ups are pots.ts potDeclarations')
  const tree = [...(dr?.k ?? []), ...(pots?.k ?? [])].some(([i]) => usesSkullScene(items[i] ?? "", rings)) ? 1 : 0;
  if (!dr) return tree;
  const { sources } = pickupSources(dr), blue = dr.b ? blueOf(sources, dr, items).length : 0;
  return sources.length + blue + dr.l.length + new Set(dr.s.map(([f]) => f)).size + dr.c.length + tree;
}

/** The prizes still dropped as a copy of the token, in the token's own scene: a dungeon item that names no dungeon (its
 *  words would name none either). The token and the hearts are not: such a copy counts in the game by itself, and the
 *  game saves at that moment, before the mod takes it back and grants the seed's item. After a death the token was there
 *  twice (bug 602), and a Heart Container's copy raises most life whatever its pouch says (LOOK_FROM). The piece's scene
 *  with an empty pouch (LOOK_POUCH) adds nothing: the grant alone does. */
const TOKEN_SCENE: ReadonlySet<string> = new Set([PICKUP_BASE,
  "Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"]);

export function usesSkullScene(item: string, rings?: KeysPlan["r"]): boolean {
  // The token scene ignores custom captions (bug 307: "You got a Gold Skulltula token!" over a Boomerang). Every
  // other prize takes the piece's scene with its own words. Keep grant timing separate.
  return progressiveWords(item) !== undefined || skullKeyCount(item, rings) > 0 || (!!item && !TOKEN_SCENE.has(item));
}

// Content runs separately from play. Resolve the ring from this plan before
// the gameplay module has installed its key counts.
export function skullKeyCount(item: string, rings: KeysPlan["r"] = []): number {
  if (!isNamed(item)) return 0;
  // Every named dungeon reward needs its own caption, even with rings off.
  if (plainOf(item) !== SMALL_KEY) return 1;
  const count = rings.find(([d]) => d === dungeonOf(item))?.[1] ?? 1;
  return count > 1 ? count : 1;
}

/** A Skulltula file's ops: the drop key added at each placement's position (its Dynamic added whole when it has none;
 *  set where the placement has the key already). `rows`: [position, pick-up, Dynamic]. */
export function skullOps(rows: readonly (readonly [number, number, number])[], names: readonly string[]): { op: "add" | "set"; path: string; value: unknown }[] {
  return rows.map(([at, k, dyn]) => dyn === 0
    ? { op: "add" as const, path: `Actors/${at}/Dynamic`, value: { [DROP_KEY]: names[k] } }
    : { op: dyn === 2 ? "set" as const : "add" as const, path: `Actors/${at}/Dynamic/${DROP_KEY}`, value: names[k] });
}

// ---- the pick-up's parts (the entry reads them in the game with read.component) ----

/** Every leaf of a read value as [path, value] (paths as components take them). */
export function leaves(v: unknown, path = "", out: [string, string | number | boolean][] = []): [string, string | number | boolean][] {
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") { if (path) out.push([path, v]); }
  else if (Array.isArray(v)) v.forEach((x, i) => leaves(x, path ? `${path}/${i}` : String(i), out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) leaves(x, path ? `${path}/${k}` : k, out);
  return out;
}

/** The item's references a pick-up takes over the token's (pickup_pack: the item's actor under the token's chain keeps
 *  its own pose; its model is modelOf's, its pouch the token's changed to the item's below). */
export const PICKUP_TAKES = ["ASRef", "ASInfoRef", "AnimationRef"] as const;

/**
 * A pick-up's PouchContent (pickup_pack): the token's file, every value the item's own has set to it (so the pouch adds
 * the item: its PouchActor), DefaultAutoGet (got by touching it, as the token), and PlayGetEventManyTimes for what may
 * be got more than once (each_time: not PROGRESSION and not MASTER_PICKUP, as Python's). `item` and `token` are
 * read.component(.., "PouchContent"); a path the token lacks is left (a component's change may only set its paths).
 */
export function pouchSets(item: unknown, token: unknown, eachTime: boolean, name?: string, own = false): [string, string | number | boolean][] {
  const want = new Map(leaves(item));
  // (what the pouch adds: the item's own actor. An item's pouch file that names none would leave the token's,
  //  Item_Token_Gold: a copy that says it is a token; w2b4 served Pick15 so, and nothing was granted. `own`: `name` is
  //  what the pouch adds whatever the item's says: the pick-up's own game name, for a named dungeon item, keys.ts)
  if (name && (own || !want.has("PouchActor"))) want.set("PouchActor", actorPath(name));
  want.set("DefaultAutoGet", true);
  want.set("PlayGetEventManyTimes", eachTime || want.get("PlayGetEventManyTimes") === true);
  const have = new Map(leaves(token));
  return [...want].filter(([p, v]) => have.has(p) && have.get(p) !== v).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** Whether Python's pick-up of `item` plays its get scene each time (each_time). */
export function eachTime(C: Consts, item: string): boolean {
  return !setOf(C.PROGRESSION).has(item) && item !== C.MASTER_PICKUP;
}

/** A model scale as ModelInfo's changes; none for 1. */
export function scaleSets(k: number): [string, number][] {
  return k && k !== 1 ? (["X", "Y", "Z"] as const).map((a) => [`DebugModelScale/${a}`, k]) : [];
}

// ---- the entry's part: the plan's `dr`, from the worker's facts and what the game serves ----

/** A served map file's placements: hash -> position in its Actors. Read over frames, `step()` awaited every PLACED_STEP
 *  placements (fixcheck.ts placementsSliced says why, bug 791). */
export async function actorIndex(b: { root: unknown; dict(n: never): Map<string, unknown>; array(n: never): unknown[]; value(n: never): unknown }, step: () => Promise<void>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const actors = b.dict(b.root as never).get("Actors");
  if (!actors) return out;
  for (const [i, a] of b.array(actors as never).entries()) {
    const h = b.dict(a as never).get("Hash");
    if (h) out.set(String(b.value(h as never)), i);
    if ((i + 1) % PLACED_STEP === 0) await step();
  }
  return out;
}

export interface DropsDeps {
  /** a map file's placements by hash, as served (null: not read) */
  index(file: string): Promise<Map<string, number> | null>;
  /** read.component(actor, name) */
  component(actor: string, name: string): Promise<unknown>;
  /** files a map fix adds or removes placements in (their positions would move): no drop there */
  moved: ReadonlySet<string>;
  file(f: string): number;
  item(i: string): number;
}

/** The plan's part for the facts: each Skulltula's position in its file, each pick-up's changes, the looks and swaps. */
export async function planDrops(f: DropsFacts, deps: DropsDeps): Promise<{ dr: DropsPlan | null; notes: string[]; lost: string[] }> {
  const notes = [...f.notes];
  // (a Skulltula of the shuffle that can't be given its drop: the seed's item would be lost, which may leave the seed
  //  unfinishable; the entry refuses such a seed and says why, never only a warning: the cold check's must-fix 2)
  const lost: string[] = [];
  const lose = (why: string): void => { notes.push(why); lost.push(why); };
  const pick = new Map<string, number>(), k: [number, Record<string, Sets>, string[]][] = [];
  const s: [number, number, number, number, string][] = [];
  const token = await deps.component(PICKUP_BASE, "PouchContent");
  const kind = new Map(f.kinds.map(([i, e, k]) => [i, [e, k] as const]));
  const byFile = new Map<string, (readonly [string, string, string, number])[]>();
  for (const row of f.skulls) byFile.set(row[0], [...(byFile.get(row[0]) ?? []), row]);
  for (const [file, rows] of byFile) {
    if (deps.moved.has(file)) { lose(`${file}: a map fix moves its placements, so its ${rows.length} Gold Skulltulas can't be found by position`); continue; }
    const at = await deps.index(file);
    if (!at) { lose(`${file}: not read, so its ${rows.length} Gold Skulltulas can't be given their drops`); continue; }
    for (const [, h, item, dyn] of rows) {
      const i = at.get(h);
      if (i === undefined) { lose(`the Gold Skulltula ${h} is not in ${file} as the game serves it`); continue; }
      let p = pick.get(item);
      if (p === undefined) {
        // (a dungeon item by Longshot's name is no actor: its pouch, model and pose are the plain item's, keys.ts; an item
        //  the game has no item actor of, a stand-in's, STAND_INS)
        const actor = pickupActor(item);
        const own = await deps.component(actor, "PouchContent");
        if (own === null || own === undefined) { lose(`${item}: its pouch could not be read${actor !== item ? ` (${actor}'s)` : ""}, so no pick-up of it can be made`); pick.set(item, -1); continue; }
        const [each, size] = kind.get(item) ?? [true, 1];
        // (a named dungeon item, a stand-in's: the pouch adds the pick-up itself, never the plain item (counted for the
        //  dungeon Link is in) nor the stand-in's (the Biggoron's Sword), so pickswap.ts owes and grants the real one)
        // Canonical name in the plan. declareDrops selects the actual host prefix at launch.
        const self = isNamed(item) || standInOf(item) !== null || bottlePickup(item);
        const components: Record<string, Sets> = { PouchContent: self ? pouchSets(own, token, each, pickupGameName(k.length), true) : pouchSets(own, token, each, item) };
        const scale = scaleSets(size);
        if (scale.length) components.ModelInfo = scale;
        const add: string[] = [];
        for (const ref of PICKUP_TAKES) if (await deps.component(actor, ref.slice(0, -3)) !== null) add.push(ref);
        p = k.length;
        k.push([deps.item(item), components, add]);
        pick.set(item, p);
      }
      if (p < 0) continue;
      s.push([deps.file(file), i, p, dyn, h]);
    }
  }
  const l: [number, number][] = [], lk = new Map<string, number>(), c: [number, string, number][] = [];
  for (const [file, h, base, item] of f.looks) {
    const key = `${base}|${item}`;
    let n = lk.get(key);
    if (n === undefined) { n = l.length; l.push([BASES.indexOf(base as never), deps.item(item)]); lk.set(key, n); }
    c.push([deps.file(file), h, n]);
  }
  const w = f.swaps.map(([h, own, item, folder, at]) => [h, own, deps.item(item), folder, at] as const);
  const dr = s.length || l.length || w.length ? { s, k, l, c, w } : null;
  return { dr, notes, lost };
}

/** An actor's ActorParam as the game's files name it (a PouchActor, a drop table's DropActorName). */
export const actorPath = (name: string): string => `Work/Actor/${name}.engine__actor__ActorParam.gyml`;

/** Use the tracker vocabulary and retain aliases for weapons with distinct pouch names. */
export function pickupLabel(item: string): string {
  return rangedPrize(item)?.name ?? itemWords(item);
}

// The seed names an item and the pouch can name its weapon. These aliases
// only affect how a pickup appears. Keep the original actor for the grant.
export function rangedPrize(item: string) {
  switch (item) {
    case "Item_Range_SlingShot": case "Weapon_Range_SlingShot":
      return { name: "Fairy Slingshot", detail: "Shoots Deku Seeds at things far away.", slingshot: true };
    case "Item_Range_Bow": case "Weapon_Range_Bow":
      return { name: "Fairy Bow", detail: "Shoots arrows at things far away." };
    case "Item_Hookshot": case "Weapon_Range_Hookshot":
      return { name: "Hookshot", detail: "Aim at a wooden surface to pull yourself toward it." };
    case "Item_Longshot": case "Weapon_Range_Longshot":
      return { name: "Longshot", detail: "This reaches farther than the Hookshot." };
  }
}

/** The plan's drops by name, for the content module, the checks and the tests. */
export function dropsByName(plan: { F: readonly string[]; I: readonly string[]; dp?: DropsPlan }): {
  skulls: { file: string; at: number; item: string; pick: number; dyn: number }[];
  pickups: { id: string; source: string; item: string; components: Readonly<Record<string, Sets>>; add: readonly string[] }[];
  looks: { id: string; base: string; item: string }[];
  named: { file: string; id: string; look: number }[];
  swaps: { id: string; own: Own; gives: string; folder: string; at: readonly number[] }[];
} {
  const dr = plan.dp;
  if (!dr) return { skulls: [], pickups: [], looks: [], named: [], swaps: [] };
  const { sources, indices } = pickupSources(dr);
  return {
    skulls: dr.s.map(([f, at, p, dyn], n) => ({ file: plan.F[f], at, item: plan.I[dr.k[p][0]], pick: indices[n], dyn })),
    pickups: [...sources.map(({ template, source }, n) => {
      const [i, components, add] = dr.k[template];
      return { id: pickupId(n), source, item: plan.I[i], components, add };
    }), ...blueRupees(plan).map(([source, n]) => ({ id: pickupId(n), source, item: BLUE, components: {}, add: [] }))],
    looks: dr.l.map(([b, i], n) => ({ id: lookId(n), base: BASES[b], item: plan.I[i] })),
    named: dr.c.map(([f, id, look]) => ({ file: plan.F[f], id, look })),
    swaps: dr.w.map(([id, own, i, folder, at]) => ({ id, own: OWNS[own], gives: plan.I[i], folder, at })),
  };
}

/** The swaps swaps.ts keeps (its list): the plan's, but a placement a look names, whose look is an item() swapped when
 *  taken (pickswap.ts): kept too, its item would be granted again when the check came with no piece of the game's
 *  (WAIT_MAX). */
export function piecesSwapped<T extends { id: string }>(swaps: readonly T[], named: readonly { id: string }[]): T[] {
  const looked = new Set(named.map((n) => n.id));
  return swaps.filter((w) => !looked.has(w.id));
}
