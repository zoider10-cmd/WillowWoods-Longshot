// The Checks page's list: the seed's checks read from the small text files the worker's makeSeed writes (checks.txt,
// check_after.txt, check_ways.txt, dungeon_items.txt, ...), as the willow-woods mod's seed builder reads them from
// Python's files (longshot-mod/tools/seed_to_mod.py read_seed, its "checks", at Hookshot-longshot-mod 07d1baf4): the
// same fields, the same values, checked against it seed by seed (tools/diff_checks.py). Never what a check gives, but
// whether it holds a Triforce Piece or a Gift of Doubled Magic, an upgrade (Progressive items), a gift's item (its mark
// is ticked when that item comes) and the swaps of the checks whose actor gives its own item. Pure: no Longshot import.

import { sameGive } from "./families.ts";
import { isNamed, keyLabel } from "./keys.ts";
import { songsOf, withSongs } from "./rules.ts";

/** The files the page is made from (makeSeed's `files`), kept with the seed (storage.profile) and the spoiler. */
export const PAGE_FILES = ["checks.txt", "check_after.txt", "check_ways.txt", "dungeon_items.txt", "dungeon_shelves.txt",
  "shelf_flags.txt", "pot_looks.txt", "start_items.txt", "rando_stamp.txt", "spoiler.txt", "rando_hints.txt"] as const;
export type PageFiles = Partial<Record<string, string | null>>;

/** The page's files of makeSeed's `files` (null: not written). */
export function pageFiles(files: Readonly<Record<string, string | null>> | undefined): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const name of PAGE_FILES) out[name] = files?.[name] ?? null;
  return out;
}

export type V3 = [number, number, number];
export interface Check {
  area: string; name: string; id: string; folder: string; ages: string;
  at: number[]; face: number[]; hole?: number[]; rule: string;
  shelf?: { flag: string; item: string; price?: number };
  piece?: boolean; magic?: boolean; upgrade?: string; pedestal?: string;
  swap?: { own: string; gives: string; words?: string };
  after?: string[]; way?: string;
  key?: { dungeon: string; boss: boolean };
  dungeonItem?: { dungeon: string; flag: string };
  pot?: string; potLook?: string; potActor?: string;
  gift?: string; giftOnce?: boolean;
}

// (seed_to_mod.py's constants, each as it is there)
const TRIFORCE_ITEM = "Item_TriforcePiece";
const UPGRADES = new Set(["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large", "Item_Range_Bow", "Weapon_Range_Bow",
  "Item_Quiver_Medium", "Item_Quiver_Large", "Item_Range_SlingShot", "Weapon_Range_SlingShot", "Item_BulletBag_Medium",
  "Item_BulletBag_Large", "Item_Hookshot", "Item_Longshot", "Item_Gauntlet_Goron", "Armor_Child_Gauntlet_Goron",
  "Item_Gauntlet_Silver", "Armor_Adult_Gauntlet_Silver", "Item_Gauntlet_Gold", "Armor_Adult_Gauntlet_Gold",
  "Item_Scale_Silver", "Item_Scale_Gold", "Item_Wallet_Medium", "Item_Wallet_Large", "Item_StickBag_Small",
  "Item_StickBag_Medium", "Item_StickBag_Large", "Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"]);
export const SHELF_ID = "shelf-";
const PEDESTAL = "The Master Sword's pedestal";
const OWN_GIVES: ReadonlyArray<[string, [string, string]]> = [["Piece of Heart", ["piece", "Obj_Heart_Piece"]],
  ["Heart Container, ", ["container", "Obj_Heart_Container"]], ["Fire Arrows, the sun's shot", ["sun", "Item_Arrow_Fire"]],
  ["Ruto's Letter, at the bottom", ["letter", "Item_Bottle_Letter"]]];
const OWN_ITEMS = new Set(OWN_GIVES.map(([, own]) => own[1]));
const REAL_ITEM: Readonly<Record<string, string>> = { Item_Sword_Master: "Weapon_Sword_Master",
  Item_HeldOcarina_Fairy: "Item_Ocarina_Fairy", Item_HeldOcarina_Time: "Item_Ocarina_Time" };
const HELD_GIVES = new Set(["Item_Ocarina_Fairy", "Item_Ocarina_Time", "Weapon_Sword_Master"]);
const MAGIC_DOUBLE = "Item_FairyBless_MPDouble";
const SMALL_KEY = "Item_Dungeon_SmallKey", BOSS_KEY = "Item_Dungeon_BossKey";
const DUNGEON_FLAGS: Readonly<Record<string, string>> = { Item_Dungeon_Map: "IsGetMap", Item_Dungeon_Compass: "IsGetCompass" };
const NOT_GIFTS = ["Chest", "Big chest", "Gold Skulltula", "Pot", "Piece of Heart", "Heart Container, ", "Fire Arrows, the sun's shot",
  "Ruto's Letter, at the bottom", PEDESTAL];

const real = (item: string): string => (Object.prototype.hasOwnProperty.call(REAL_ITEM, item) ? REAL_ITEM[item] : item);

/** A file's lines as Python's text mode reads them (universal newlines), each without its line end. */
function lines(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = text.split(/\r\n|\r|\n/);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/** read_lines: a file's lines, comments and blank lines left out. */
const readLines = (text: string | null | undefined): string[] => lines(text).filter((l) => l.trim() && !l.startsWith("#"));

/** Python's float() of a number this format writes (f1's "x.y", "-0.0"). */
function floats(text: string): number[] {
  return text.split(/\s+/).filter(Boolean).map((v) => {
    const n = Number(v);
    if (Number.isNaN(n) && v.trim().toLowerCase() !== "nan") throw new Error(`not a number: ${JSON.stringify(v)}`);
    return n;
  });
}

/** Python's str.partition(sep): [before, after] ("" after when there is no sep). */
function partition(s: string, sep: string): [string, string] {
  const i = s.indexOf(sep);
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + sep.length)];
}

export const isGift = (c: Check): boolean => !c.shelf && !NOT_GIFTS.some((p) => c.name.startsWith(p));

/** Checks of one name in one area numbered " #1", " #2"... in the list's order, as the seed's chests already are (the
 *  owner, 2026-12-12: two rows "Gold Skulltula" in Death Mountain Trail, Hyrule Castle and Hyrule Field). A name
 *  already numbered stays as it is. */
export function numberSame(checks: Check[]): void {
  const count = new Map<string, number>();
  for (const c of checks) count.set(`${c.area}|${c.name}`, (count.get(`${c.area}|${c.name}`) ?? 0) + 1);
  const at = new Map<string, number>();
  for (const c of checks) {
    const k = `${c.area}|${c.name}`;
    if ((count.get(k) ?? 0) < 2) continue;
    const n = (at.get(k) ?? 0) + 1;
    at.set(k, n);
    c.name = `${c.name} #${n}`;
  }
}

/** The seed's checks from its files (seed_to_mod.py read_seed's "checks"), in checks.txt's order. */
export function readChecks(files: PageFiles): Check[] {
  const stamp = (lines(files["rando_stamp.txt"])[0] ?? "").trim();
  const started = new Set<string>();
  for (const line of lines(files["start_items.txt"])) {
    const parts = line.split(/\s+/).filter(Boolean);
    if (!parts.length || parts[0].startsWith("#")) continue;
    started.add(parts[0]);
  }
  const shelfFlags = new Map<string, [string, string]>();
  for (const line of readLines(files["shelf_flags.txt"])) {
    const parts = line.split("|");
    if (parts.length >= 3 && parts[2].trim()) shelfFlags.set(parts[0], [parts[1].trim(), parts[2].trim()]);
  }
  const checks: Check[] = [];
  const items = new Map<string, string>();
  for (const line of lines(files["checks.txt"])) {
    const parts = line.split("|");
    if (!line.startsWith("#") && parts.length > 7) items.set(parts[6], parts[7]);
    if (line.startsWith("#") || parts.length < 7) continue;
    const shelf = parts[6] === "-" ? shelfFlags.get(parts[1]) ?? null : null;
    if (!shelf && !/^[0-9a-f]{16}$/.test(parts[6])) continue;
    const c: Check = { area: parts[0], name: parts[1], id: shelf ? SHELF_ID + shelf[0] : parts[6], folder: parts[2], ages: parts[3],
      at: [], face: [], rule: "" };
    if (shelf) {
      c.shelf = { flag: shelf[1], item: parts.length > 7 ? parts[7] : "" };
      const price = /, (\d+) rupees?$/.exec(parts[1]);
      if (price) c.shelf.price = Number(price[1]);
    }
    const place = floats(parts[4]);
    const put = parts.length > 8 && parts[8].trim() ? floats(parts[8]) : place;
    c.at = put;
    c.face = place;
    const hole = parts.length > 9 && parts[9].trim() ? floats(parts[9]) : null;
    if (hole && hole.length === 3) c.hole = hole;
    if (parts.length > 7 && parts[7] === TRIFORCE_ITEM) c.piece = true;
    if (parts.length > 7 && parts[7] === MAGIC_DOUBLE) c.magic = true;
    const item = parts.length > 7 ? real(parts[7]) : "";
    const own = OWN_GIVES.find(([start]) => parts[1].startsWith(start))?.[1] ?? null;
    if (own && item && item !== own[1]) c.swap = { own: own[0], gives: item };
    else if (HELD_GIVES.has(item) && !shelf && !parts[1].startsWith(PEDESTAL)) c.swap = { own: "held", gives: item };
    if (parts[1].startsWith(PEDESTAL) && item) c.pedestal = item;
    if (parts.length > 7 && UPGRADES.has(parts[7]) && !shelf) c.upgrade = parts[7];
    c.rule = shelf ? parts[5] : withSongs(parts[5], songsOf(c.folder, c.name));
    checks.push(c);
  }
  numberSame(checks);
  const byId = new Map<string, Check>();
  for (const c of checks) byId.set(c.id, c);
  for (const line of readLines(files["check_after.txt"])) {
    const [h, temples] = partition(line, "|");
    const c = byId.get(h);
    if (c && temples) c.after = temples.split(",").filter(Boolean);
  }
  for (const line of readLines(files["check_ways.txt"])) {
    const [h, way] = partition(line, "|");
    const c = byId.get(h);
    if (c && way.trim()) c.way = way.trim();
  }
  for (const line of readLines(files["dungeon_items.txt"])) {
    const parts = line.split("|");
    const c = parts.length >= 3 ? byId.get(parts[0]) : undefined;
    if (c && (parts[2] === SMALL_KEY || parts[2] === BOSS_KEY)) c.key = { dungeon: parts[1], boss: parts[2] === BOSS_KEY };
    else if (c && Object.prototype.hasOwnProperty.call(DUNGEON_FLAGS, parts[2])) c.dungeonItem = { dungeon: parts[1], flag: DUNGEON_FLAGS[parts[2]] };
  }
  for (const line of readLines(files["dungeon_shelves.txt"])) {
    const parts = line.split("|");
    const c = parts.length >= 3 ? byId.get(SHELF_ID + parts[0]) : undefined;
    if (c && (parts[2] === SMALL_KEY || parts[2] === BOSS_KEY)) c.key = { dungeon: parts[1], boss: parts[2] === BOSS_KEY };
    else if (c && Object.prototype.hasOwnProperty.call(DUNGEON_FLAGS, parts[2])) c.dungeonItem = { dungeon: parts[1], flag: DUNGEON_FLAGS[parts[2]] };
  }
  for (const c of checks) {
    const told = c.key ?? c.dungeonItem;
    if (told && c.swap) c.swap.words = `${c.swap.gives}_${told.dungeon}`;
  }
  for (const line of readLines(files["pot_looks.txt"])) {
    const parts = line.split("|");
    const c = parts.length >= 2 ? byId.get(parts[1]) : undefined;
    if (!c || !items.get(parts[1])) continue;
    c.pot = items.get(parts[1])!;
    if (parts.length >= 3 && parts[2].trim()) c.potLook = parts[2].trim();
    c.potActor = parts[0].trim();
  }
  const counts = new Map<string, number>();
  for (const v of items.values()) counts.set(v, (counts.get(v) ?? 0) + 1);
  for (const c of checks) {
    const it = items.get(c.id);
    if (!isGift(c) || !it) continue;
    c.gift = real(it);
    if (counts.get(it) === 1 && !started.has(c.gift) && !OWN_ITEMS.has(c.gift) && c.upgrade === undefined) c.giftOnce = true;
  }
  if (!/\bprogressive 1\b/.test(stamp)) for (const c of checks) delete c.upgrade;
  // The second open flag is the forest exit. Older seeds carried Deku Tree requirements
  // on this gift even when child Link could walk straight out. Keep the saved seed intact.
  if (/\bopen [01]1 flags\b/.test(stamp)) {
    // Gift IDs in checks.txt depend on the seed's chest list.
    const bridge = checks.find(c => c.folder === "KokiriForest" && c.name === "Saria's gift, on the bridge");
    if (bridge) {
      bridge.rule = "-";
      delete bridge.after;
      delete bridge.way;
    }
  }
  return checks;
}

export interface Area { name: string; checks: Check[] }

/** The checks by area, the areas in the seed's order (checks.txt's). */
export function byArea(checks: readonly Check[]): Area[] {
  const out: Area[] = [];
  const at = new Map<string, Area>();
  for (const c of checks) {
    let a = at.get(c.area);
    if (!a) { a = { name: c.area, checks: [] }; at.set(c.area, a); out.push(a); }
    a.checks.push(c);
  }
  return out;
}

/** The flag the game sets when a chest opens: IsTreasureBoxOpen.<the chest's hash in decimal>; null for another check
 *  (the willow-woods mod's chestFlag). */
export function chestFlag(c: Pick<Check, "name" | "id">): string | null {
  return /chest/i.test(c.name) && /^[0-9a-f]{1,16}$/i.test(c.id) ? `IsTreasureBoxOpen.${BigInt("0x" + c.id).toString()}` : null;
}

/** The spoiler's blocks: its text cut at its blank lines (each drawn as one text). */
export function spoilerBlocks(text: string | null | undefined): string[] {
  const blocks = lines(text).join("\n").split(/\n{2,}/).map((b) => b.replace(/^\n+|\n+$/g, "")).filter(Boolean);
  // (a page's text is at most 4096 bytes (longshot/ui): a longer block, as the item list with the Skulltulas and the
  //  pieces in, cut at its lines)
  const out: string[] = [];
  // (UTF-8 bytes; no TextEncoder in the game's script engine)
  const size = (x: string): number => { let n = 0; for (const ch of x) { const c = ch.codePointAt(0)!; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; };
  for (const b of blocks) {
    if (size(b) <= SPOILER_TEXT && b.split("\n").length <= SPOILER_LINES) { out.push(b); continue; }
    let cur = "";
    for (const line of b.split("\n")) {
      const one = size(line) > SPOILER_TEXT ? line.slice(0, SPOILER_TEXT / 4) : line;
      if (cur && (size(cur) + 1 + size(one) > SPOILER_TEXT || cur.split("\n").length >= SPOILER_LINES)) { out.push(cur); cur = ""; }
      cur = cur ? `${cur}\n${one}` : one;
    }
    if (cur) out.push(cur);
  }
  return out;
}
const SPOILER_TEXT = 4000;
/** A spoiler block's lines at most, and a part's (what the page shows at once): the page's height is at most 16384
 *  (longshot/ui), and with the shops and the drops on, the spoiler's 36 blocks shown at once went past it. */
export const SPOILER_LINES = 100;
export const SPOILER_PART_LINES = 150;

/** The spoiler's blocks grouped into parts (the page shows one at a time), each at most `max` lines but a lone block:
 *  [first block, end] pairs. */
export function spoilerParts(blocks: readonly string[], max = SPOILER_PART_LINES): [number, number][] {
  const out: [number, number][] = [];
  let start = 0, n = 0;
  blocks.forEach((b, i) => {
    const k = b.split("\n").length;
    if (i > start && n + k > max) { out.push([start, i]); start = i; n = 0; }
    n += k;
  });
  if (blocks.length) out.push([start, blocks.length]);
  return out;
}

/** Whether a gift gives this item: its own, or with Progressive items (the gift holds an upgrade: `upgrade`, set only
 *  with progressive 1) any of its family, the tier Link was given (families.ts). */
export function givesItem(g: Pick<Check, "gift" | "upgrade">, item: string): boolean {
  return g.gift === item || (g.upgrade !== undefined && !!g.gift && sameGive(g.gift, item, true));
}

/** The gift an item given ticks (the willow-woods mod's giftFor, with its Progressive families, givesItem): of the
 *  gifts not done that give it, the nearest in Link's folder within `near` metres; else the only one left anywhere
 *  when it is giftOnce. */
export function giftFor(list: readonly Check[], done: ReadonlySet<string>, item: string, map: string | null,
                        link: { x: number; y: number; z: number } | null, near = 60, age?: string | null,
                        moatEvent = false): Check | null {
  // Saria and Sheik stand less than one metre apart. Filter before both
  // distance and giftOnce so the key handler receives the right page ID.
  const atAge = age === "child" ? "C" : age === "adult" ? "A"
    : map?.includes("_Child") ? "C" : map?.includes("_Adult") ? "A" : null;
  const open = list.filter((g) => givesItem(g, item) && !done.has(g.id) &&
    (g.folder !== "SacredForestMeadow" || (g.ages !== "C" && g.ages !== "A") || g.ages === atAge));
  const folder = map ? map.split("_")[0] : null;
  // The two grants share a point, but the vision can take Link away from
  // it. Only the second event after the recorded pickup may ignore distance.
  if (moatEvent && map === "HyruleField_Child" && atAge === "C") {
    const pickup = list.find(g => g.folder === folder && g.name === "Zelda's gift at the moat: the Ocarina of Time");
    const lesson = open.find(g => g.folder === folder && g.name === "The Ocarina of Time: the Song of Time");
    if (pickup && lesson && done.has(pickup.id)) return lesson;
    // Identical prizes tie on distance. Keep the pickup first even when
    // the page lists the lesson first. Still require ordinary proximity.
    if (pickup && lesson && open.includes(pickup)) {
      const a = open.indexOf(pickup), b = open.indexOf(lesson);
      if (a > b) [open[b], open[a]] = [pickup, lesson];
    }
  }
  let best: Check | null = null, nearest = Infinity;
  if (folder && link) {
    for (const g of open) {
      if (g.folder !== folder || g.face.length !== 3) continue;
      const away = Math.hypot(g.face[0] - link.x, g.face[1] - link.y, g.face[2] - link.z);
      if (away <= near && away < nearest) { best = g; nearest = away; }
    }
  }
  if (!best && open.length === 1 && open[0].giftOnce) best = open[0];
  return best;
}

/** Rupee values shared by loose prize text and shop sale detection. */
export const RUPEES: Readonly<Record<string, number>> = {
  TBox_Rupee_Green: 1, TBox_Rupee_Blue: 5, TBox_Rupee_Red: 20, TBox_Rupee_Purple: 50, TBox_Rupee_Gold: 200,
};

/** The items' proper names, by the game's actor name (the owner, 2026-12-12: "Arrow Light" said for the Light Arrows):
 *  every reward a seed gives; another is said by its actor name's words (itemWords). */
export const ITEM_NAMES: Readonly<Record<string, string>> = {
  Item_Arrow_Fire: "Fire Arrows", Item_Arrow_Ice: "Ice Arrows", Item_Arrow_Light: "Light Arrows", Item_Arrow_Normal: "Arrows",
  Item_BombBag_Small: "Bomb Bag", Item_BombBag_Medium: "Big Bomb Bag", Item_BombBag_Large: "Biggest Bomb Bag",
  Item_BombBundle_Small: "Bombs", Item_Bomb: "Bombs", Item_Bombchu: "Bombchus",
  Item_BombchuBundle_Small: "Bombchus (5)", Item_BombchuBundle_Large: "Bombchus (10)",
  Item_Bottle: "Bottle", Item_Bottle_Fairy: "Bottle with a Fairy", Item_Bottle_Letter: "Ruto's Letter", Item_Bottle_Milk: "Bottle with Milk",
  Item_BulletBag_Small: "Bullet Bag (30)", Item_BulletBag_Medium: "Bigger Bullet Bag (40)", Item_BulletBag_Large: "Biggest Bullet Bag (50)",
  Item_DekuNut: "Deku Nut", Item_DekuSeed: "Deku Seeds", Item_DekuStick: "Deku Stick", Item_DekuStickBundle_Small: "Deku Sticks",
  Item_DinFire: "Din's Fire", Item_FaroreWind: "Farore's Wind", Item_NayruLove: "Nayru's Love",
  Item_Dungeon_BossKey: "Boss Key", Item_Dungeon_Compass: "Compass", Item_Dungeon_Map: "Dungeon Map", Item_Dungeon_SmallKey: "Small Key",
  Item_FairyBless_DefenseDouble: "Double Defense", Item_FairyBless_MP: "Improved Spin", Item_FairyBless_MPDouble: "Double Magic", Item_MagicMeter: "Magic Meter",
  Item_Gauntlet_Goron: "Goron's Bracelet", Item_Gauntlet_Silver: "Silver Gauntlets", Item_Gauntlet_Gold: "Golden Gauntlets",
  Item_GlassTruth: "Lens of Truth", Armor_GlassTruth: "Lens of Truth", Item_AgonyStone: "Stone of Agony",
  Item_Hammer: "Megaton Hammer", Item_Hookshot: "Hookshot", Item_Longshot: "Longshot", Item_Boomerang: "Boomerang",
  Item_HeavyBoot: "Iron Boots", Armor_Adult_HeavyBoot: "Iron Boots", Item_HoverBoot: "Hover Boots", Armor_Adult_HoverBoot: "Hover Boots",
  Armor_Adult_Goron: "Goron Tunic", Armor_Adult_Zora: "Zora Tunic", Armor_Child_Goron: "Goron Tunic", Armor_Child_Zora: "Zora Tunic",
  Item_Medal_Forest: "Forest Medallion", Item_Medal_Fire: "Fire Medallion", Item_Medal_Water: "Water Medallion",
  Item_Medal_Spirit: "Spirit Medallion", Item_Medal_Shadow: "Shadow Medallion",
  Item_Stone_Forest: "Kokiri's Emerald", Item_Stone_Fire: "Goron's Ruby", Item_Stone_Water: "Zora's Sapphire",
  Item_Melody_ZeldaLullaby: "Zelda's Lullaby", Item_Melody_EponaSong: "Epona's Song", Item_Melody_SariaSong: "Saria's Song",
  Item_Melody_SunSong: "Sun's Song", Item_Melody_TimeSong: "Song of Time", Item_Melody_StormSong: "Song of Storms",
  Item_Melody_ForestMinuet: "Minuet of Forest", Item_Melody_FireBolero: "Bolero of Fire", Item_Melody_WaterSerenade: "Serenade of Water",
  Item_Melody_SpiritRequiem: "Requiem of Spirit", Item_Melody_ShadowNocturne: "Nocturne of Shadow", Item_Melody_LightPrelude: "Prelude of Light",
  Item_NutBag_Small: "Deku Nut Capacity", Item_NutBag_Medium: "Deku Nut Capacity (30)", Item_NutBag_Large: "Deku Nut Capacity (40)",
  Item_StickBag_Small: "Deku Stick Capacity", Item_StickBag_Medium: "Deku Stick Capacity (20)", Item_StickBag_Large: "Deku Stick Capacity (30)",
  Item_Ocarina_Fairy: "Fairy Ocarina", Item_Ocarina_Time: "Ocarina of Time", Item_HeldOcarina_Fairy: "Fairy Ocarina", Item_HeldOcarina_Time: "Ocarina of Time",
  Item_Quiver_Small: "Quiver (30)", Item_Quiver_Medium: "Big Quiver (40)", Item_Quiver_Large: "Biggest Quiver (50)",
  Item_Range_Bow: "Fairy Bow", Weapon_Range_Bow: "Fairy Bow", Item_Range_SlingShot: "Fairy Slingshot", Weapon_Range_SlingShot: "Fairy Slingshot",
  Item_Scale_Silver: "Silver Scale", Item_Scale_Gold: "Golden Scale",
  Item_Shield_Mirror: "Mirror Shield", Weapon_Shield_Mirror: "Mirror Shield", TBox_Shield_Deku: "Deku Shield", Weapon_Shield_Deku: "Deku Shield",
  TBox_Shield_Hylian: "Hylian Shield", Weapon_Shield_Hylian: "Hylian Shield",
  Item_Sword_Kokiri: "Kokiri Sword", Weapon_Sword_Kokiri: "Kokiri Sword", Item_Sword_Master: "Master Sword", Weapon_Sword_Master: "Master Sword",
  Item_Sword_Biggoron: "Biggoron's Sword", Weapon_Sword_Biggoron: "Biggoron's Sword", Item_Sword_Giant: "Giant's Knife", Weapon_Sword_Giant: "Giant's Knife",
  Weapon_Sword_BrokenGiant: "Broken Giant's Knife",
  Item_Token_Gold: "Gold Skulltula Token", Item_Token_Gerudo: "Gerudo Membership Card", Item_TriforcePiece: "Triforce Piece",
  Item_Wallet_Medium: "Adult's Wallet", Item_Wallet_Large: "Giant's Wallet", Item_ZeldaLetter: "Zelda's Letter",
  TBox_ArrowBundle_Small: "Arrows (5)", TBox_ArrowBundle_Medium: "Arrows (10)", TBox_ArrowBundle_Large: "Arrows (30)", TBox_DekuNutBundle: "Deku Nuts (5)",
};

/** A seed item's words for a notice: its proper name (ITEM_NAMES), else its actor name's words: "TBox_Rupee_Red" "Red
 *  Rupee", "Item_Scale_Silver" "Scale Silver" (its own prefix dropped, a rupee's colour first, a word's capitals split). */
export function itemWords(item: string): string {
  // (a dungeon's item: by name "Fire Temple Boss Key", keys.ts; the game's own "Small Key", which names no dungeon)
  if (isNamed(item)) return keyLabel(item);
  const known = ITEM_NAMES[item];
  if (known) return known;
  const parts = item.replace(/^(TBox|Item|Obj|Weapon|Armor)_/, "").split("_").filter((p) => p).map((p) => p.replace(/([a-z])([A-Z])/g, "$1 $2"));
  if (parts.length === 2 && parts[0] === "Rupee") return `${parts[1]} Rupee`;
  return parts.join(" ") || item;
}

/** The notice when a gift is ticked: the game's "You got" window names the game's own prize (Longshot's rewards.gift
 *  changes the pouch's add alone), so the seed's item is named here; a rupee into a full wallet shows nothing, so said. */
export function giftNotice(item: string, rupees: number | null, maxRupees: number | null): string {
  const full = /Rupee/.test(item) && rupees !== null && maxRupees !== null && maxRupees > 0 && rupees >= maxRupees;
  // The event gives a bundle. Its pouch amount can differ from the chest's five (#309).
  const label = item === "TBox_DekuNutBundle" ? "Deku Nuts" : itemWords(item);
  return `Got: ${label}${full ? " (wallet full)" : ""}`;
}

// ---- the tracker's extras: what each check holds (the spoiler, one check at a time) and the stones' hints ----

/** What each check holds, by its id (checks.txt's item; a shelf's by its SHELF_ID id): the spoiler, kept apart from
 *  the Check objects so nothing shows it but the tracker's "Holds" when the player asks. */
export function holdsOf(files: PageFiles): Map<string, string> {
  const out = new Map<string, string>();
  const ids = new Map<string, string>();   // (a shelf's name -> its id)
  for (const line of readLines(files["shelf_flags.txt"])) {
    const parts = line.split("|");
    if (parts.length >= 3 && parts[2].trim()) ids.set(parts[0], SHELF_ID + parts[1].trim());
  }
  for (const line of lines(files["checks.txt"])) {
    const parts = line.split("|");
    if (line.startsWith("#") || parts.length < 8 || !parts[7]) continue;
    const id = parts[6] === "-" ? ids.get(parts[1]) : /^[0-9a-f]{16}$/.test(parts[6]) ? parts[6] : undefined;
    if (id) out.set(id, real(parts[7]));
  }
  return out;
}

export type HintKind = "item" | "barren" | "way";
/** A stone's hint (rando_hints.txt): the stone, its map folder, its words, and what it says of which area. */
export interface Hint { stone: string; folder: string; words: string; kind: HintKind | null; area: string; item: string }

/** An area's name as hints and the check list can both be matched by: no "Inside ", "the ", "(...)", case. */
export function areaKey(name: string): string {
  // New hints say Lake Hylia. The map and check list still group it under Hyrule Field.
  if (name.trim().toLowerCase() === "lake hylia") return "hyrule field";
  return name.toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/^inside\s+/, "").replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
}

/** The hints of rando_hints.txt, in its order; each said by its words: "X can be found in A", "it is foolish to look
 *  in A" (barren), "A is on the way of the hero". A hint said by two stones is one hint here (its first stone's). */
export function readHints(text: string | null | undefined): Hint[] {
  const out: Hint[] = [];
  const seen = new Set<string>();
  for (const line of readLines(text)) {
    const parts = line.split("|");
    if (parts.length < 4) continue;
    const words = parts.slice(3).join("|").trim();
    if (!words || seen.has(words)) continue;
    seen.add(words);
    const said = words.replace(/^They say that\s+/i, "").replace(/\.$/, "");
    let kind: HintKind | null = null, area = "", item = "";
    let m: RegExpExecArray | null;
    if ((m = /^it is foolish to look in (.+)$/i.exec(said))) { kind = "barren"; area = m[1]; }
    else if ((m = /^(.+) is on the way of the hero$/i.exec(said))) { kind = "way"; area = m[1]; }
    else if ((m = /^(.+) can be found in (.+)$/i.exec(said))) { kind = "item"; item = m[1]; area = m[2]; }
    out.push({ stone: parts[0], folder: parts[1], words, kind, area, item });
  }
  return out;
}

/** The hints that name an area (by areaKey). */
export function hintsFor(hints: readonly Hint[], areaName: string): Hint[] {
  const k = areaKey(areaName);
  return hints.filter((h) => h.kind && areaKey(h.area) === k);
}

/** A hint in a few words for an area's row and a check's detail: "On the way of the hero", "Foolish", "Has: X". */
export function hintShort(h: Hint): string {
  // (a part of an area the hint names, "Hyrule Field (Lake Hylia)": said with it)
  const part = h.area === "Lake Hylia" ? h.area : /\(([^)]*)\)/.exec(h.area)?.[1];
  const where = part && part.toLowerCase() !== "inside" ? ` (${part})` : "";
  return h.kind === "way" ? "On the way of the hero" : h.kind === "barren" ? "Foolish to look here" : h.kind === "item" ? `Has: ${h.item}${where}` : h.words;
}
