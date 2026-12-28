// The Checks page's list: the seed's checks read from the small text files the worker's makeSeed writes (checks.txt,
// check_after.txt, check_ways.txt, dungeon_items.txt, ...), as the willow-woods mod's seed builder reads them from
// Python's files (longshot-mod/tools/seed_to_mod.py read_seed, its "checks", at Way 1 07d1baf4): the
// same fields, the same values, checked against it seed by seed (tools/diff_checks.py). Never what a check gives, but
// whether it holds a Triforce Piece or a Gift of Doubled Magic, an upgrade (Progressive items), a gift's item (its mark
// is ticked when that item comes) and the swaps of the checks whose actor gives its own item. Pure: no Longshot import.

import { BLUE, bagAmmo } from "./bagless.ts";
import { familyOf, sameGive } from "./families.ts";
import { isNamed, keyLabel } from "./keys.ts";
import { SONG_GIFTS, songsOf, withMedallions, withSongs } from "./rules.ts";

/** The files the page is made from (makeSeed's `files`), kept with the seed (storage.profile) and the spoiler. */
export const PAGE_FILES = ["checks.txt", "check_after.txt", "check_ways.txt", "dungeon_items.txt", "dungeon_shelves.txt",
  "shelf_flags.txt", "pot_looks.txt", "start_items.txt", "rando_stamp.txt", "spoiler.txt", "rando_hints.txt"] as const;
/** The boss rewards' rows (hints/src/files.ts bossRewardsText): only a seed that shuffles Dungeon rewards has the file. */
const REWARD_FILE = "boss_rewards.txt";
export type PageFiles = Partial<Record<string, string | null>>;

/** The page's files of makeSeed's `files` (null: not written). */
export function pageFiles(files: Readonly<Record<string, string | null>> | undefined): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const name of PAGE_FILES) out[name] = files?.[name] ?? null;
  if (files?.[REWARD_FILE]) out[REWARD_FILE] = files[REWARD_FILE];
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
  once?: boolean;        // a shelf's: its item is the seed's only one, and the game gives none itself (soldcounts.ts)
  byPoints?: boolean;    // a horseback archery prize in a seed without Easier mini-games
  label?: string;        // the words shown where they are not the name: a chest's with Chest sizes match rewards (plainChests)
  reward?: string;       // a boss's reward: the stone or medallion his ending gives in this seed (Dungeon rewards shuffled)
  elsewhere?: boolean;   // had in a boss's room that Shuffle bosses may have put in another dungeon than its area's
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
/** Kokiri Forest's chest in the Song of Storms grotto: the one line whose first place is its hole's and its last the chest's
 *  own, with no hole named (rando_seed.py CHECK_PLACE; bug 903). Named, not told by how far apart the two are: a Skulltula's
 *  own place on its wall can be 8 m from where Go there puts Link. */
const STORMS_CHEST = "cda7447b91ab4dba";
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

/** What a boss leaves in his room (Barinade never moves). A Gossip Stone names the dungeon he is in now, so with Shuffle
 *  bosses a hint of his own dungeon says nothing of it (bug 720), and which dungeon it is instead is a secret of the
 *  seed: no hint is shown at it. */
const OF_BOSS = /^Heart Container, (?!Barinade)/;

const real = (item: string): string => (Object.prototype.hasOwnProperty.call(REAL_ITEM, item) ? REAL_ITEM[item] : item);

/** A chest's check is named by the item the game keeps in it, and the seed maker's words for the Business Scrub Seed
 *  are "Deku Seeds" (the tables' ITEM_WORDS): "Chest (Deku Seeds), room 3" for a chest of the seed that summons a scrub.
 *  The name in the seed's files is a key (a check rule finds its check by area and name, pipeline/src/names.ts; two of a
 *  name are numbered and the list ordered by it), so it stays, and no PC makes its data again: only the words shown
 *  change, here, where the mod reads a check's name (the spoiler names a chest by its actor and items, never so).
 *  The owner approved "Business Scrub Seed" everywhere on 2026-12-23. */
export const CHEST_SEED_SHOWN = "Business Scrub Seed";
export function shownName(text: string): string {
  return text.replace(/\b((?:Big c|C)hest) \(Deku Seeds\)/g, `$1 (${CHEST_SEED_SHOWN})`);
}

/** Each shop's shelves in the order the seed maker numbers them (the tables' SHOPS: its four, then the others), by their
 *  places in the game's shop. The places lie alike in all eight shops, for a child and an adult (read from their maps):
 *  0 1 4 5 on the upper board from left to right, 2 3 6 7 on the lower. */
const SHELF_PLACES: Readonly<Record<string, string>> = { "Kokiri shop": "0135247", Bazaar: "01273456", "Potion Shop": "25670134",
  "Bombchu Shop (at night)": "45670123", "Goron shop": "02671345", "Zora shop": "25670134" };
const SHELF_NAMED = /\b(Kokiri shop|Bazaar|Potion Shop|Bombchu Shop \(at night\)|Goron shop|Zora shop): shelf (\d+)(?=, )/g;
/** A text's "<shop>: shelf N" with N as the shelves lie, 1 to 4 from left to right on the upper board and 5 to 8 on the
 *  lower (bug 1085). The seed's files keep the seed maker's number, by which a shelf's flag and a check rule are found;
 *  only the words shown change, here as shownName's. `list`: the seed's checks.txt, for whether the Kokiri shop's
 *  Deku Shield is among its shelves: it is numbered last, the fifth of five or the eighth of eight. */
export function numberedShelves<T extends string | null | undefined>(text: T, list: string | null | undefined): T {
  if (!text) return text;
  const kokiri = [...(list ?? "").matchAll(/\bKokiri shop: shelf (\d+),/g)].map((m) => Number(m[1])).reduce((a, b) => Math.max(a, b), 0);
  return text.replace(SHELF_NAMED, (all, shop: string, n: string) => {
    const place = shop === "Kokiri shop" && Number(n) === kokiri && (kokiri === 5 || kokiri === 8) ? "6" : SHELF_PLACES[shop][Number(n) - 1];
    return place === undefined ? all : `${shop}: shelf ${"01452367".indexOf(place) + 1}`;
  }) as T;
}

/** The spoiler's shop lines, each shop's in the order of the numbers shown (its lines stand together, bug 1085). */
export const shelvesInOrder = <T extends string | null | undefined>(text: T): T => text?.replace(/(?:^ +shop +([^\n]*?): shelf \d+, [^\n]*\n)(?:^ +shop +\1: shelf \d+, [^\n]*\n)*/gm,
  (run) => run.split(/(?<=\n)/).sort((a, b) => Number(/: shelf (\d+)/.exec(a)![1]) - Number(/: shelf (\d+)/.exec(b)![1])).join("")) as T;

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

// Archery Wins pays both prizes on finishing. Keep the seed names for song and location lookups. Without it the game asks
// for the points, as the seed's own name says (bug 723).
export function checkLabel(c: Pick<Check, "folder" | "name" | "byPoints" | "label">): string {
  if (c.label) return c.label;
  if (c.folder === "GerudoFortress" && !c.byPoints) {
    const name = c.name.toLowerCase();
    if (name === SONG_GIFTS.archery_heart.name) return "Horseback archery — finish a round (prize 1)";
    if (name === SONG_GIFTS.archery_quiver.name) return "Horseback archery — finish a round (prize 2)";
  }
  return c.name;
}

/** With Chest sizes match rewards on: every chest shown as just "Chest" (bug 1199, the owner's choice of 2026-12-26). Its name
 *  says the size of the game's own chest, often not the seed's, and the seed's would tell from afar what is worth opening.
 *  The name is a key and stays; chests of an area that then read alike are numbered anew. How many it labels. */
export function plainChests(checks: readonly Check[]): number {
  const alike = new Map<string, Check[]>();
  for (const c of checks) {
    if (!/^(?:Big chest|Chest)(?= \(| #|,|$)/.test(c.name)) continue;
    const key = `${c.area}|${c.name.replace(/^Big chest/, "Chest").replace(/ #\d+$/, "")}`;
    alike.set(key, [...alike.get(key) ?? [], c]);
  }
  let n = 0;
  for (const [key, list] of alike) {
    const words = key.slice(key.indexOf("|") + 1);
    list.forEach((c, i) => { c.label = list.length > 1 ? `${words} #${i + 1}` : words; n++; });
  }
  return n;
}

export const isGift = (c: Check): boolean => !c.shelf && !c.reward && !NOT_GIFTS.some((p) => c.name.startsWith(p));

/** Whether a check is had in a boss's room: his Heart Container, or his reward. */
export const ofBoss = (c: Check): boolean => !!c.reward || c.name.startsWith("Heart Container, ");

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
  const steps = checkSteps(files);
  for (;;) {
    const result = steps.next();
    if (result.done) return result.value;
  }
}

/** Let the tracker spread large lists across frames without publishing a partial list. */
export function* checkSteps(files: PageFiles): Generator<void, Check[], void> {
  const stamp = (lines(files["rando_stamp.txt"])[0] ?? "").trim();
  const byPoints = !!stamp && !/ archery won( |$)/m.test(files["rando_stamp.txt"]!.replace(/\r/g, ""));   // (on its second line)
  const bosses = seedBosses(files);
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
  // (only the names shown: the shelf's flag, id and price are read by the name in the file)
  const shelfNames = (numberedShelves([...shelfFlags.keys()].join("\n"), files["checks.txt"]) ?? "").split("\n");
  const shelfShown = new Map([...shelfFlags.keys()].map((name, i) => [name, shelfNames[i]] as const));
  const checks: Check[] = [];
  const items = new Map<string, string>();
  const shelfItems: string[] = [];
  for (const line of lines(files["checks.txt"])) {
    const parts = line.split("|");
    // (a shelf's row has no id, "-": each counted by itself, else all the shelves' items were one entry and an item
    //  the shops sell was "the seed's only one" at a gift)
    if (!line.startsWith("#") && parts.length > 7) { if (parts[6] === "-") shelfItems.push(parts[7]); else items.set(parts[6], parts[7]); }
    if (line.startsWith("#") || parts.length < 7) continue;
    const shelf = parts[6] === "-" ? shelfFlags.get(parts[1]) ?? null : null;
    if (!shelf && !/^[0-9a-f]{16}$/.test(parts[6])) continue;
    const c: Check = { area: parts[0], name: shelf ? shelfShown.get(parts[1])! : shownName(parts[1]), id: shelf ? SHELF_ID + shelf[0] : parts[6], folder: parts[2], ages: parts[3],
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
    else if (c.id === STORMS_CHEST && put !== place) { c.hole = place; c.face = put; }
    if (parts.length > 7 && parts[7] === TRIFORCE_ITEM) c.piece = true;
    if (parts.length > 7 && parts[7] === MAGIC_DOUBLE) c.magic = true;
    const item = parts.length > 7 ? real(parts[7]) : "";
    const own = OWN_GIVES.find(([start]) => parts[1].startsWith(start))?.[1] ?? null;
    if (own && item && item !== own[1]) c.swap = { own: own[0], gives: item };
    else if (HELD_GIVES.has(item) && !shelf && !parts[1].startsWith(PEDESTAL)) c.swap = { own: "held", gives: item };
    if (parts[1].startsWith(PEDESTAL) && item) c.pedestal = item;
    if (parts.length > 7 && UPGRADES.has(parts[7]) && !shelf) c.upgrade = parts[7];
    c.rule = shelf ? parts[5] : withSongs(parts[5], songsOf(c.folder, c.name));
    if (byPoints && c.folder === "GerudoFortress" && c.name.startsWith("Horseback archery")) c.byPoints = true;
    if (bosses && !shelf && OF_BOSS.test(parts[1])) c.elsewhere = true;
    checks.push(c);
    if (checks.length % 80 === 0) yield;
  }
  // (no gift: a grant ticks none of them, Link holding the item does, checkspage.tsx isDone)
  const rewardAfter: [string, string][] = [];
  for (const line of readLines(files[REWARD_FILE])) {
    const p = line.split("|");
    if (p.length === 3 && p[0] === "after") rewardAfter.push([p[1], p[2]]);
    if (p.length < 8 || !/^[0-9a-f]{16}$/.test(p[6])) continue;
    const at = floats(p[4]);
    checks.push({ area: p[0], name: p[1], id: p[6], folder: p[2], ages: p[3], at, face: at, rule: p[5], reward: p[7],
      ...(bosses && p[2] !== "InsideJabuJabuBelly" ? { elsewhere: true } : {}) });
  }
  yield;
  numberSame(checks);
  const byId = new Map<string, Check>();
  for (const c of checks) byId.set(c.id, c);
  for (const line of readLines(files["check_after.txt"])) {
    const [h, temples] = partition(line, "|");
    const c = byId.get(h);
    if (!c || !temples) continue;
    const words = temples.split(",").filter(Boolean), medals = words.find((w) => /^M\d$/.test(w));
    if (medals && c.rule) c.rule = withMedallions(c.rule, medals);   // (Ganon's bridge by medallions: items, not a story wait)
    const after = words.filter((w) => w !== medals);
    if (after.length || !medals) c.after = after;
  }
  for (const [h, temples] of rewardAfter) { const c = byId.get(h); if (c && temples) c.after = temples.split(","); }
  for (const line of readLines(files["check_ways.txt"])) {
    const [h, way] = partition(line, "|");
    const c = byId.get(h);
    if (c && way.trim()) c.way = way.trim();
  }
  // Stored seed pages can still contain the old child-only directions.
  const messageChest = byId.get("292e3ed6acacbe44");
  if (messageChest) messageChest.way = "Near Gerudo Valley, read the wall message beside the chest as an adult. Return as a child to open it.";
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
  yield;
  for (const line of readLines(files["pot_looks.txt"])) {
    const parts = line.split("|");
    const c = parts.length >= 2 ? byId.get(parts[1]) : undefined;
    if (!c || !items.get(parts[1])) continue;
    c.pot = items.get(parts[1])!;
    if (parts.length >= 3 && parts[2].trim()) c.potLook = parts[2].trim();
    c.potActor = parts[0].trim();
  }
  const counts = new Map<string, number>();
  for (const v of [...items.values(), ...shelfItems]) counts.set(v, (counts.get(v) ?? 0) + 1);
  for (const c of checks) {
    const it = items.get(c.id);
    if (!isGift(c) || !it) continue;
    c.gift = real(it);
    if (counts.get(it) === 1 && !started.has(c.gift) && !OWN_ITEMS.has(c.gift) && c.upgrade === undefined) c.giftOnce = true;
  }
  for (const c of checks) {
    const it = c.shelf?.item;
    if (it && counts.get(it) === 1 && ONE_ONLY.test(it) && !SOME_GOT.test(it) && !started.has(real(it)) && !UPGRADES.has(it) && !OWN_ITEMS.has(it) && ownedIsTaken(real(it))) c.once = true;
  }
  if (!progressiveSeed(files)) for (const c of checks) delete c.upgrade;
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

/** The checks by area, the areas in the seed's order (checks.txt's); a shop's shelves by their numbers. */
export function byArea(checks: readonly Check[]): Area[] {
  const out: Area[] = [];
  const at = new Map<string, Area>();
  for (const c of checks) {
    let a = at.get(c.area);
    if (!a) { a = { name: c.area, checks: [] }; at.set(c.area, a); out.push(a); }
    a.checks.push(c);
  }
  const numbered = (c: Check): [string, number] | null => { const m = c.shelf && /^(.*): shelf (\d+), /.exec(c.name); return m ? [m[1], Number(m[2])] : null; };
  for (const { checks: list } of out) {
    const shops = new Map<string, { at: number; n: number; c: Check }[]>();
    list.forEach((c, at) => { const m = numbered(c); if (m) shops.set(m[0], [...shops.get(m[0]) ?? [], { at, n: m[1], c }]); });
    for (const shelves of shops.values()) {
      const places = shelves.map((x) => x.at);
      shelves.sort((a, b) => a.n - b.n).forEach((x, i) => { list[places[i]] = x.c; });
    }
  }
  return out;
}

/** The flag the game sets when a chest opens: IsTreasureBoxOpen.<the chest's hash in decimal>; null for another check
 *  (the willow-woods mod's chestFlag). */
export function chestFlag(c: Pick<Check, "name" | "id">): string | null {
  return /chest/i.test(c.name) && /^[0-9a-f]{1,16}$/i.test(c.id) ? `IsTreasureBoxOpen.${BigInt("0x" + c.id).toString()}` : null;
}

/** A text's UTF-8 bytes (no TextEncoder in the game's script engine). */
export const utf8Bytes = (x: string): number => { let n = 0; for (const ch of x) { const c = ch.codePointAt(0)!; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; };

/** The spoiler's blocks: its text cut at its blank lines (each drawn as one text). */
export function spoilerBlocks(text: string | null | undefined): string[] {
  const blocks = lines(text).join("\n").split(/\n{2,}/).map((b) => b.replace(/^\n+|\n+$/g, "")).filter(Boolean);
  // (a page's text is at most 4096 bytes (longshot/ui): a longer block, as the item list with the Skulltulas and the
  //  pieces in, cut at its lines)
  const out: string[] = [];
  const size = utf8Bytes;
  for (const b of blocks) {
    // Count each line once. Recounting the whole block on each append stalls large pot seeds.
    let cur = "", bytes = 0, count = 0;
    for (const line of b.split("\n")) {
      const len = size(line);
      const one = len > SPOILER_TEXT ? line.slice(0, SPOILER_TEXT / 4) : line;
      const added = len > SPOILER_TEXT ? size(one) : len, rows = spoilerRows(one);
      if (count && (bytes + 1 + added > SPOILER_TEXT || count + rows > SPOILER_LINES)) {
        out.push(cur);
        cur = "";
        bytes = count = 0;
      }
      bytes += added + (count ? 1 : 0);
      cur += (count ? "\n" : "") + one;
      count += rows;
    }
    if (cur) out.push(cur);
  }
  return out;
}
const SPOILER_TEXT = 4000;
/** The rows a line of the spoiler takes on the page, where one too long goes on below (bug 1097): reckoned by its letters,
 *  about as many to a row as the page has room for. */
const SPOILER_ROW = 52;
const spoilerRows = (line: string): number => Math.max(1, Math.ceil(line.length / SPOILER_ROW));
/** A spoiler block's rows at most, and a part's (what the page shows at once): the page's height is at most 16384
 *  (longshot/ui), and with the shops and the drops on, the spoiler's 36 blocks shown at once went past it. */
export const SPOILER_LINES = 100;
export const SPOILER_PART_LINES = 150;

/** The spoiler's blocks grouped into parts (the page shows one at a time), each at most `max` rows but a lone block:
 *  [first block, end] pairs. */
export function spoilerParts(blocks: readonly string[], max = SPOILER_PART_LINES): [number, number][] {
  const out: [number, number][] = [];
  let start = 0, n = 0;
  blocks.forEach((b, i) => {
    const k = b.split("\n").reduce((n, line) => n + spoilerRows(line), 0);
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

/** Whether a chest that holds `held` (the seed's item of it, holdsOf) is what gave `item`: the same item; with
 *  Progressive items one of its family (the chest gives the family's next); a blue rupee for
 *  ammunition Link has no bag for (bluechests.ts; a chest of bombs' neutral drop, bombchest.ts); a dungeon's item told by Longshot's name of it (Item_Dungeon_SmallKey_<dungeon>). */
export function chestGives(held: string | undefined, item: string, progressive: boolean): boolean {
  if (!held) return false;
  return sameGive(held, item, progressive) || (item === BLUE && bagAmmo(held) !== null)
    || (held.startsWith("Item_Dungeon_") && item.startsWith(held + "_"));
}

// ---- gifts that share a spot ----
// The game's grant names no gift, and several gifts are paid at one place: when two of them hold the same item, the
// nearest one is no answer (a tie went to the page's order, which is by name), and keyplay.ts grants the named key of
// the gift ticked. What tells them apart, each read in the game's own flows (the research note of 2026-12-23,
// giftmatch-discriminators.md), by the check's folder and name as checks.txt words them:
// - Link's age: the fishing pond pays the child's prize only to a child (MiniGame_Fishing asks EventQueryPlayerIsChild
//   before either hand-over); the rolling Goron is only in the child's map and Darunia's son only in the adult's;
// - the order the game always pays in: a later prize is reached only behind the earlier one's flag (the Skulltula
//   house, GatheringTokenGold; the frogs, MiniGame_FrogTenors; horseback archery, with Archery Wins both in one scene),
//   or behind the earlier scene (Zelda's letter, then a separate talk to Impa), or by our own order of Bowling's prizes
//   (tools/make_fixes.py bowling_order, every seed: the bag, then the heart). So of two open ones the earlier is paid;
// - the Forest Stage's two shows come in either order: the stage registers which it plays as a number.
const SPOT_AGES: Readonly<Record<string, "C" | "A">> = {
  "HyruleField|the fishing pond, as a child": "C", "HyruleField|the fishing pond, as an adult": "A",
  "GoronCity|the rolling goron": "C", "GoronCity|the rolling goron, as an adult": "A",
};
/** Each group's gifts in the order the game pays them (a name the seed maker used before is with its newer one). */
const SPOT_ORDER: readonly (readonly [folder: string, names: readonly (readonly string[])[]])[] = [
  ["Market", [["bombchu bowling: the bag"], ["bombchu bowling: the piece of heart"]]],
  ["KakarikoVillage", [10, 20, 30, 40, 50].map((n) => [`the skulltula house: ${n} tokens`])],
  ["ZoraRiver", [["the frogs of zora's river: the song of storms", "the frogs of zora's river"], ["the frogs of zora's river: their ocarina game"]]],
  ["GerudoFortress", [["horseback archery: 1000 points"], ["horseback archery: 1500 points"]]],
  ["HyruleCastle", [["zelda's letter, in the courtyard"], ["impa's lesson: zelda's lullaby"]]],
];
/** The save flag the game sets once it has paid an earlier prize of an ordered group (each read in its flow: set in
 *  the node after the hand-over): the Skulltula house's rewards, archery's heart, Bowling's first win (the bag, by our
 *  order). Not the frogs (StormSong is set before its own hand-over, SongClear only with all six songs) nor the castle
 *  (Zelda's and Impa's scenes set none): those keep to the order. */
const SPOT_GIVEN: Readonly<Record<string, string>> = {
  "Market|bombchu bowling: the bag": "MiniGame_BombchuBowling_ClearFirstTime",
  "GerudoFortress|horseback archery: 1000 points": "MiniGame_HorsebackArchery_GotaHeart",
  ...Object.fromEntries([10, 20, 30, 40].map((n) => [`KakarikoVillage|the skulltula house: ${n} tokens`, `KakarikoVillage_GatheringTokenGold_GetReward${n}`])),
};
export const SPOT_GIVEN_FLAGS: readonly string[] = Object.values(SPOT_GIVEN);
const SPOT_RANK = new Map<string, readonly [group: number, rank: number]>(SPOT_ORDER.flatMap(([folder, names], group) =>
  names.flatMap((same, rank) => same.map((name) => [`${folder}|${name}`, [group, rank] as const] as const))));
/** The Forest Stage: the show the stage registered (Dm_LostWood_0030 Event35 branches on it: 6 the Skull Mask's first
 *  time, 7 the Mask of Truth's; -1 before either), and each prize's row. */
export const STAGE_TYPE = "ScrubForestStageManager_SelectEventTypeRegistration";
const STAGE_ROWS: Readonly<Record<number, string>> = { 6: "LostWood|the forest stage: the skull mask", 7: "LostWood|the forest stage: the mask of truth" };
const spotKey = (g: Pick<Check, "folder" | "name">): string => `${g.folder}|${g.name.toLowerCase()}`;

/** The game's own saved flag that a gift was handed over (bug 684), by its name on the page; "~": HavePlayedEvent.Dm_.
 *  Set past a hand-over to Link (tools/check_gift_flags.py: of this gift, where the flow tells); the "~" ones by the
 *  game's program, when is not known. None for the Great Fairies (set by a visit that pays nothing), the frogs' Song of Storms and the man on the roof (set first). */
const GIVEN: Readonly<Record<string, string>> = {
  "darunia's gift": "~Goron_0030",
  "saria's gift, on the bridge": "~Kokiri_0155",
  "zelda's letter, in the courtyard": "~HrlCastle_0050",
  "zelda: the light arrows": "~TimeTemple_0130",
  "zelda's gift at the moat: the ocarina of time": "~MelodyGet_Time",
  "the ocarina of time: the song of time": "~MelodyGet_Time",
  "impa's lesson: zelda's lullaby": "~MelodyGet_Zelda",
  "malon's lesson: epona's song": "~MelodyGet_Epona",
  "saria's lesson: saria's song": "~MelodyGet_Saria",
  "the royal tomb: the sun's song": "~MelodyGet_Sun_03",
  "the windmill man: the song of storms": "~MelodyGet_Storm",
  "sheik, the meadow: the minuet of forest": "~MelodyGet_Forest",
  "sheik, the crater: the bolero of fire": "~MelodyGet_Fire",
  "sheik, the ice cavern: the serenade of water": "SageOfWater_GetWaterSerenade",
  "sheik, the colossus: the requiem of spirit": "~MelodyGet_Spilit",
  "sheik, kakariko: the nocturne of shadow": "~MelodyGet_Shadow",
  "sheik, the temple of time: the prelude of light": "Market_Adult_GetLightPrelude",
  "the lost woods target": "LostWood_HitTargetOfDekuScrub_FirstClear",
  "the skulltula house: 50 tokens": "KakarikoVillage_GatheringTokenGold_GetReward50",
  "the forest stage: the skull mask": "LostWood_ScrubForestStage_SkullMaskEventLaunched",
  "the forest stage: the mask of truth": "LostWood_ScrubForestStage_TrueMaskEventLaunched",
  "bombchu bowling: the piece of heart": "MiniGame_BombchuBowling_ClearSecondTime",
  "the zoras' diving game": "MiniGame_Diving_Cleared",
  "the fishing pond, as a child": "MiniGame_Fishing_GetHeartPiece",
  "the fishing pond, as an adult": "MiniGame_Fishing_GetGoldScale",
  "the frogs of zora's river: their ocarina game": "MiniGame_FrogTenors_InsectRepellent",
  "the market's shooting gallery": "MiniGame_HitTarget_HrlCity_Get_BulletBag",
  "kakariko's shooting gallery": "MiniGame_HitTarget_Kakariko_Get_Quiver",
  "the cucco lady": "MiniGame_CatchCucco_IsCompleted",
  "talon's cucco game": "IsClear_Minigame_FindOutCucco",
  "horseback archery: 1500 points": "MiniGame_HorseBackArchery_Get_Quiver",
  "the rolling goron": "GoronCity_GetBombBag_fromGoron006",
  "the rolling goron, as an adult": "SageOfFire_Step02_DoorOpen",
  "king zora, thawed": "SageOfWater_KingZora_adult_Talk_Event198",
  "the skull kid: saria's song": "Npc_SkullKid_Child_IsGetHeartPiece",
  "the skull kids' memory game": "Minigame_SkullKidSession_IsGetHeartPiece",
  "the dog lady": "SubEvent_FindRichard_GetHeartPiece",
  "the lake hylia lab's diving game": "Npc_Hylia_045_HasDived",
  "the potion shop keeper's bottle": "Market_Item_Bottle_TutorialEvent_Started",
  "a business scrub: the deku stick upgrade": "LostWood_Enemy_Scrub_Business_DekuStickPouch_01",
  "a business scrub: the deku nut upgrade": "Lostwood_Enemy_Scrub_Business_DekuNutsPouch_01",
  "the business scrub with a secret (the password): a piece of heart": "HyruleField_Enemy_Scrub_Business_HeartPiece_01",
  "the business scrub in the crater: a piece of heart": "DeathMountain_Enemy_Scrub_Business_HeartPiece_01",
};
export const givenFlag = (g: Pick<Check, "folder" | "name">): string | undefined =>
  (SPOT_GIVEN[spotKey(g)] ?? GIVEN[g.name.toLowerCase()])?.replace("~", "HavePlayedEvent.Dm_");

/** The gifts of `open` that can be the one paid now, of those that share a spot: by age, by the game's order, by the
 *  Forest Stage's show (`read`: a save flag's value, null when it can't be read). Any other gift stays.
 *  `given`: whether a flag was set already before this grant (seen set at an earlier look, never one this very scene
 *  may have just set): an earlier prize of an ordered group that the save says was paid, its tick missed, is passed
 *  over for the next, so the later prize is not taken for it (and its key not the earlier one's). Never the last one. */
function atSpot(open: Check[], age: "C" | "A" | null, mapAge: "C" | "A" | null, read?: (flag: string) => number | null,
                given?: (flag: string) => boolean): Check[] {
  const first = new Map<number, number>(), owed = new Map<number, number>();
  for (const g of open) {
    const k = spotKey(g), r = SPOT_RANK.get(k);
    if (!r) continue;
    if (r[1] < (first.get(r[0]) ?? Infinity)) first.set(r[0], r[1]);
    let paid = false;
    try { paid = !!given && SPOT_GIVEN[k] !== undefined && given(SPOT_GIVEN[k]); } catch { paid = false; }
    if (!paid && r[1] < (owed.get(r[0]) ?? Infinity)) owed.set(r[0], r[1]);
  }
  for (const [group, rank] of owed) first.set(group, rank);
  let stage: string | undefined;
  const rows = Object.values(STAGE_ROWS);
  if (read && rows.every((k) => open.some((g) => spotKey(g) === k))) {
    let type: number | null = null;
    try { type = read(STAGE_TYPE); } catch { type = null; }
    stage = type === null ? undefined : STAGE_ROWS[type];
  }
  return open.filter((g) => {
    const k = spotKey(g);
    const aged = SPOT_AGES[k];
    // (the Goron by the map he is placed in; the pond by Link's own age)
    const now = g.folder === "GoronCity" ? mapAge ?? age : age;
    if (aged && now && aged !== now) return false;
    const r = SPOT_RANK.get(k);
    if (r && r[1] !== (first.get(r[0]) ?? r[1])) return false;
    return !(stage && rows.includes(k) && k !== stage);
  });
}

/** The save flags that tell a same-spot gift from the others at its spot, for the log's line at its tick (the game
 *  run's own evidence of each: whether it has moved yet when the grant comes). */
export function spotFlags(g: Pick<Check, "folder" | "name">): string[] {
  const k = spotKey(g);
  if (Object.values(STAGE_ROWS).includes(k)) return [STAGE_TYPE, "LostWood_ScrubForestStage_SkullMaskEventLaunched", "LostWood_ScrubForestStage_TrueMaskEventLaunched"];
  const group = SPOT_RANK.get(k)?.[0];
  if (group === undefined) return [];
  return [["MiniGame_BombchuBowling_ClearFirstTime", "MiniGame_BombchuBowling_ClearSecondTime"],
    [10, 20, 30, 40, 50].map((n) => `KakarikoVillage_GatheringTokenGold_GetReward${n}`),
    ["MiniGame_FrogTenors_SongClear", "MiniGame_FrogTenors_StormSong", "MiniGame_FrogTenors_InsectRepellent"],
    ["MiniGame_HorsebackArchery_GotaHeart", "MiniGame_HorseBackArchery_Get_Quiver"],
    ["HavePlayedEvent.Dm_HrlCastle_0050", "HavePlayedEvent.Dm_MelodyGet_Zelda"]][group] ?? [];
}

// ---- "the only one left anywhere" and the game's own grants ----
// A gift whose item is the seed's only one (giftOnce) is ticked wherever the item comes, and at a load when Link owns
// it: for a gift paid away from its place on the page (Sheik pays 70 m from the Nocturne's marker, bug 616; the moat's
// vision takes Link from the spot; nine gifts' true places were never seen) and for a save that got the item before the
// slot's record. But the game hands some items out itself, outside every check, and such a grant is no gift: at a Great
// Fairy or a lesson the tick closes the scene, which then never gives its item.
// - Weapon_Sword_Master: added by the story on the first visit to the Sage Room (DoorOfTime Event115; logs Light609,
//   Closed621 and seven more: {"item":"Weapon_Sword_Master","reason":"event","mod":null});
// - Item_Bottle_Milk: Talon's repeat prize and a cow fill a bottle with it (Minigame_FindOutCucco Event304, Animal_Cow
//   Event74; logs FFQtalF, FFQtalG), and the bars sell it.
// Such an item's gift is ticked only by the grant near it (the nearest rule), and owning the item proves nothing.
const GAME_GIVES: Readonly<Record<string, string | null>> = { Weapon_Sword_Master: "SageRoom", Item_Bottle_Milk: null };
/** A shelf's item that Link has only by a check, when the seed has one of it: a thing of its own, no supplies, no shield or
 *  tunic (the shops sell them, and they burn or are eaten), no bottle, token, key, map, heart or magic. */
const ONE_ONLY = /^(Item|Weapon|Armor)_/;
const SOME_GOT = /Bundle|Bottle|Token|Triforce|Dungeon|Rupee|Heart|Magic|MP|Shield|_Goron$|_Zora$|DekuStick|DekuNut|DekuSeed|Bomb|Arrow|Mask/;

/** Whether the game itself gives `item` in this map folder for its own reasons (a folder of null in the table:
 *  anywhere). With no map known (a grant told during a load) it may be the game's: not "from anywhere" then. */
export function gameGives(item: string, folder: string | null): boolean {
  if (!Object.prototype.hasOwnProperty.call(GAME_GIVES, item)) return false;
  const where = GAME_GIVES[item];
  return where === null || folder === null || where === folder;
}

/** Whether Link owning `item` (the save's IsGet) shows that the seed's only gift of it was taken: not for an item the
 *  game gives out itself, anywhere. */
export const ownedIsTaken = (item: string): boolean => !Object.prototype.hasOwnProperty.call(GAME_GIVES, item);

/** The gift an item given ticks (the willow-woods mod's giftFor, with its Progressive families, givesItem): of the
 *  gifts not done that give it, the nearest in Link's folder within `near` metres; else the only one left anywhere
 *  when it is giftOnce. Of the gifts that share a spot, only the one that can be paid now (atSpot). */
export function giftFor(list: readonly Check[], done: ReadonlySet<string>, item: string, map: string | null,
                        link: { x: number; y: number; z: number } | null, near = 60, age?: string | null,
                        moatEvent = false, read?: (flag: string) => number | null, given?: (flag: string) => boolean): Check | null {
  // Saria and Sheik stand less than one metre apart. Filter before both
  // distance and giftOnce so the key handler receives the right page ID.
  const atAge = age === "child" ? "C" : age === "adult" ? "A"
    : map?.includes("_Child") ? "C" : map?.includes("_Adult") ? "A" : null;
  const mapAge = map?.includes("_Child") ? "C" : map?.includes("_Adult") ? "A" : null;
  const open = atSpot(list.filter((g) => givesItem(g, item) && !done.has(g.id) &&
    (g.folder !== "SacredForestMeadow" || (g.ages !== "C" && g.ages !== "A") || g.ages === atAge)), atAge, mapAge, read, given);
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
      // The entrance starts the burning village scene. Sheik pays in the square,
      // about 70 m from that marker. Keep the entrance for travel and the map.
      const at = map === "KakarikoVillage_Adult_Alternative" && g.name === "Sheik, Kakariko: the Nocturne of Shadow"
        ? [-51.1, 96.6, 44.29] : g.face;
      const away = Math.hypot(at[0] - link.x, at[1] - link.y, at[2] - link.z);
      if (away <= near && away < nearest) { best = g; nearest = away; }
    }
  }
  if (!best && open.length === 1 && open[0].giftOnce && !gameGives(item, folder)) best = open[0];
  return best;
}

/** Rupee values shared by loose prize text and shop sale detection. */
export const RUPEES: Readonly<Record<string, number>> = {
  TBox_Rupee_Green: 1, TBox_Rupee_Blue: 5, TBox_Rupee_Red: 20, TBox_Rupee_Purple: 50, TBox_Rupee_Gold: 200,
};

/** A rupee inside a sentence, as the game writes it at a chest ("a red rupee"; owner approved 2026-12-26, bug 1241), or
 *  null: another item. In a list its name stays "Red Rupee" (itemWords). */
export function rupeeWords(item: string): string | null {
  return Object.prototype.hasOwnProperty.call(RUPEES, item) ? itemWords(item).toLowerCase() : null;
}

/** The items' proper names, by the game's actor name (the owner, 2026-12-12: "Arrow Light" said for the Light Arrows):
 *  every reward a seed gives; another is said by its actor name's words (itemWords). */
export const ITEM_NAMES: Readonly<Record<string, string>> = {
  Item_Arrow_Fire: "Fire Arrows", Item_Arrow_Ice: "Ice Arrows", Item_Arrow_Light: "Light Arrows", Item_Arrow_Normal: "Arrows",
  Item_BombBag_Small: "Bomb Bag (20)", Item_BombBag_Medium: "Big Bomb Bag (30)", Item_BombBag_Large: "Biggest Bomb Bag (40)",
  Item_BombBundle_Small: "Bombs", Item_Bomb: "Bombs", Item_Bombchu: "Bombchus",
  Item_BombchuBundle_Small: "Bombchus (5)", Item_BombchuBundle_Large: "Bombchus (20)",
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
  Item_ScrubBusinessSeed: "Business Scrub Seed", Tbox_MagicJar_Large: "Large Magic Jar", Obj_Armor_Goron: "Goron Tunic", Obj_Armor_Zora: "Zora Tunic",
  Item_Wallet_Medium: "Adult's Wallet", Item_Wallet_Large: "Giant's Wallet", Item_ZeldaLetter: "Zelda's Letter",
  Obj_Heart_Piece: "Piece of Heart",
  // (what each gives, the game's PouchActorInfo BundleActorNum: mod/tools/check_bundles.py, bug 1079)
  TBox_ArrowBundle_Small: "Arrows (3)", TBox_ArrowBundle_Medium: "Arrows (5)", TBox_ArrowBundle_Large: "Arrows (10)", TBox_DekuNutBundle: "Deku Nuts (3)",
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

/** Whether the seed has Progressive items on (its stamp's "progressive 1"). */
export function progressiveSeed(files: PageFiles): boolean {
  return /\bprogressive 1\b/.test((lines(files["rando_stamp.txt"])[0] ?? "").trim());
}

/** Whether the seed's dungeons have key rings, and whether its bosses changed places (its stamp says both). */
export const seedRings = (files: PageFiles): boolean => / keyrings 1( |$)/.test((lines(files["rando_stamp.txt"])[0] ?? "").trim());
export const seedBosses = (files: PageFiles): boolean => / bosses 1( |$)/.test((lines(files["rando_stamp.txt"])[0] ?? "").trim());

/** A progressive item's name in a list (the owner, 2026-12-20: "Progressive Bomb Bag"), by family (FAMILIES' order):
 *  with Progressive items on, a find of any tier of a family gives the next tier Link lacks, so a list that names the
 *  seed's tier would name one he may not get. The tier given is named only where it is given ("Got: Bomb Bag (20)"). */
export const PROGRESSIVE_NAMES: readonly string[] = ["Progressive Bomb Bag", "Progressive Bow", "Progressive Slingshot",
  "Progressive Hookshot", "Progressive Strength Upgrade", "Progressive Scale", "Progressive Wallet",
  "Progressive Deku Stick Capacity", "Progressive Deku Nut Capacity"];
/** The magic's: every find of the doubled magic gives the meter's next step, whatever the setting (meter.ts). */
export const PROGRESSIVE_MAGIC = "Progressive Magic";
/** The magic's two finds, each the meter's next step. */
export const MAGIC_ITEMS: ReadonlySet<string> = new Set([MAGIC_DOUBLE, "Item_MagicMeter"]);

/** What falls from a pot in place of the seed's item, where that is another thing than the item: the Business Scrub
 *  Seed's pot drops the game's own slingshot seeds (pots.ts potDropOf, the tables' POT_WORLD: Obj_DekuSeed), never the
 *  seed that summons a scrub, which every other kind of spot gives. (The owner took the item for ammunition, 12-20.)
 *  A bundle's number is not a pot's either: its field drop is one Deku Nut, or arrows, which the Ammo pickups setting makes
 *  at least five or a full bag (ammo.ts pickupExtra), so no number is said (bug 1079). In words, as the list shows them. */
export const POT_FALLS: Readonly<Record<string, string>> = {
  Item_ScrubBusinessSeed: "Deku Seeds", TBox_ArrowBundle_Medium: "Arrows (a pot's number varies)",
  TBox_ArrowBundle_Large: "Arrows (a pot's number varies)", TBox_DekuNutBundle: "Deku Nuts",
};

/** A seed item's words in a list (the tracker's "Holds", the spoiler): a progressive item's "Progressive <Item>",
 *  `progressive` the seed's setting; else its own words (itemWords). `pot`: the check is a pot (POT_FALLS). */
export function listWords(item: string, progressive: boolean, pot = false): string {
  if (pot && Object.prototype.hasOwnProperty.call(POT_FALLS, item)) return POT_FALLS[item];
  if (MAGIC_ITEMS.has(item)) return PROGRESSIVE_MAGIC;
  const f = progressive ? familyOf(item) : -1;
  return f >= 0 ? PROGRESSIVE_NAMES[f] : itemWords(item);
}

/** The spoiler's text with each progressive item named as found ("Progressive Bomb Bag", listWords): in the lines of
 *  the gating items ("  1. ...") and after a line's "->" (what a place gives; "(the same)" its vanilla item's), never in
 *  the vanilla item's column. Line ends kept. */
export function progressiveSpoiler(text: string | null | undefined, progressive: boolean): string | null | undefined {
  if (!text) return text;
  const ITEM = /\b(?:Item|Weapon|Armor)_[A-Za-z]+(?:_[A-Za-z]+)*\b(?![@#])/g;
  const named = (item: string): string | null => {
    const words = listWords(item, progressive);
    return words.startsWith("Progressive ") ? words : null;
  };
  const swap = (part: string): string => part.replace(ITEM, (item) => named(item) ?? item);
  return text.split(/(\r\n|\r|\n)/).map((line, i) => {
    if (i % 2) return line;   // (a line end)
    if (/^\s*\d+\. /.test(line)) return swap(line);
    const at = line.lastIndexOf(" -> ");
    if (at < 0) return line;
    const head = line.slice(0, at + 4), tail = line.slice(at + 4);
    if (tail.startsWith("(the same)")) {
      const old = [...head.matchAll(ITEM)].pop()?.[0];
      const now = old ? named(old) : null;
      return now ? head + now + tail.slice("(the same)".length) : line;
    }
    return head + swap(tail);
  }).join("");
}

/** The notice when a gift is ticked, naming the item given. A gift's own scene now names the seed's item, but the notice
 *  stays: the giver's spoken lines still name the game's prize, a progressive item gives its family's next (the scene
 *  shows the seed's tier), a plan saved before still gives by a reward rule (the window names the game's prize), and a
 *  rupee into a full wallet shows nothing, so said.
 *  `magicSteps`: the magic finds counted with this one (meter.ts meterCount), for the doubled magic's step given: the
 *  first is the Magic Meter, a later one Double Magic (meterChange); null: the item's own name. */
export function giftNotice(item: string, rupees: number | null, maxRupees: number | null, magicSteps: number | null = null): string {
  const full = /Rupee/.test(item) && rupees !== null && maxRupees !== null && maxRupees > 0 && rupees >= maxRupees;
  // The event gives a bundle. Its pouch amount can differ from the chest's five (#309).
  const label = item === "TBox_DekuNutBundle" ? "Deku Nuts"
    : item === MAGIC_DOUBLE && magicSteps !== null && magicSteps > 0 ? itemWords(magicSteps >= 2 ? MAGIC_DOUBLE : "Item_MagicMeter")
    : itemWords(item);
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
  for (const line of [...lines(files["checks.txt"]), ...lines(files[REWARD_FILE])]) {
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

/** An area's name as hints and the check list can both be matched by: no "Inside ", "the ", "(...)", case. "(outside)"
 *  stays: the grounds of Ganon's Castle are an area beside "Ganon's Castle (inside)", which the list calls "Inside
 *  Ganon's Castle" (bug 651). */
export function areaKey(name: string): string {
  // New hints say Lake Hylia. The map and check list still group it under Hyrule Field.
  if (name.trim().toLowerCase() === "lake hylia") return "hyrule field";
  return name.toLowerCase().replace(/\s*\((?!outside\))[^)]*\)\s*/g, " ").replace(/^inside\s+/, "").replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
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

/** The part of its area alone that a hint names, in brackets, " (Lake Hylia)"; "" the whole area. ("(including ...)" is
 *  the whole area, "(inside)" and "(outside)" are the area's own name in the list.) */
function onlyPart(h: Hint): string {
  const part = h.area === "Lake Hylia" ? h.area : /\(([^)]*)\)/.exec(h.area)?.[1] ?? "";
  return !part || /^(including |(in|out)side$)/i.test(part) ? "" : ` (${part})`;
}

/** Of an area's hints, the one its row in the area list has the word of: one that says the hero's way goes there, of the
 *  whole area before a part (bugs 1223 and 1224); else the first. */
export function rowHint(hints: readonly Hint[]): Hint | undefined {
  const way = hints.filter((h) => h.kind === "way");
  return way.find((h) => !onlyPart(h)) ?? way[0] ?? hints[0];
}
/** Its word there: "hero", with the part where it names only one, "foolish" or "hint". */
export const rowWord = (h: Hint): string => (h.kind === "way" ? `hero${onlyPart(h)}` : h.kind === "barren" ? "foolish" : "hint");

/** A hint in a few words for an area's row and a check's detail: "On the way of the hero", "Foolish", "Has: X". */
export function hintShort(h: Hint): string {
  // (a part of an area the hint names, "Hyrule Field (Lake Hylia)": said with it)
  const part = h.area === "Lake Hylia" ? h.area : /\(([^)]*)\)/.exec(h.area)?.[1];
  const where = part && part.toLowerCase() !== "inside" ? ` (${part})` : "";
  const only = onlyPart(h);   // (bug 1224)
  return h.kind === "way" ? `On the way of the hero${only}` : h.kind === "barren" ? `Foolish to look here${only}` : h.kind === "item" ? `Has: ${h.item}${where}` : h.words;
}

type CachedPage = { seed: number; st: string; fp: string; files: Record<string, string | null> };
interface PageStore {
  get(key: string): unknown;
  set(key: string, value: CachedPage | string | { parts: number }): unknown;
  keys(): readonly string[];
  remove(key: string): unknown;
}

// One profile value is limited to 262144 JSON bytes. Keep small pages in their old format.
// Invalidate the index before replacing chunks so an interrupted write is a cache miss.
export function storePage(store: PageStore, page: CachedPage): void {
  const old = store.keys().filter(k => k.startsWith("page.part."));
  const text = JSON.stringify(page);
  if (text.length <= 220000) {
    try {
      store.set("page", page);
      for (const k of old) store.remove(k);
      return;
    } catch (e) {
      if (text.length < 40000) throw e;
    }
  }
  store.remove("page");
  for (const k of old) store.remove(k);
  // Even a JSON escape needs at most six bytes per UTF-16 code unit.
  let parts = 0;
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 40000, text.length);
    const last = text.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end--;
    store.set("page.part." + parts++, text.slice(start, end));
    start = end;
  }
  store.set("page", { parts });
}

export function loadPage(store: PageStore): unknown {
  const head = store.get("page");
  if (!head || typeof head !== "object" || !("parts" in head)) return head;
  const n = head.parts;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 105) return null;
  const chunks: string[] = [];
  for (let i = 0; i < n; i++) {
    const chunk = store.get("page.part." + i);
    if (typeof chunk !== "string") return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(chunks.join("")); } catch { return null; }
}
