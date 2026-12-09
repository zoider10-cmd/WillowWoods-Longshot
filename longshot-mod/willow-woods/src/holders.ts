// Three things Willow Woods's game code put right that a seed brings back here (share/bugs.md 22, 42, 187; host/hos_main.c
// oot_fill_bags, oot_bombs_bagless, oot_bottle_got), done through Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors):
// - A bow or a Slingshot got with nothing to carry its ammunition in (bug 22): the game gives the first quiver and the
//   first Bullet Bag in its own bow's and Slingshot's scenes, not with the items, so a bow from a shelf or a chest shot
//   nothing. The smallest quiver or Bullet Bag is given, once (the game fills a first one itself).
// - Bombs with no Bomb Bag (bug 42): a seed's bombs got before the bag made an empty 0/0 slot. They are taken again.
// - A bomb bundle lying with no Bomb Bag (bug 244, Willow Woods's bug 87 oot_bundle_holder rule 2): a Gold Skulltula's
//   bombs stayed on the ground when touched, the game finding no room. Taken as Link touches them, nothing given.
// - A bottle got filled (bug 187): Talon's milk and Ruto's Letter never set IsGet.Item_Bottle, which the bean-soil Gold
//   Skulltulas wait for (Soil Skulltulas need a bottle) and the Business Scrubs' potion sale asks. Set once a bottle is held.

import { flags, state, update } from "longshot/game";
import { grant, granted, held, remove } from "longshot/items";
import log from "longshot/log";
import { despawn, list, setPosition } from "longshot/actors";
import { rewards } from "longshot/rules";
import player from "longshot/player";
import { save } from "longshot/storage";
import { inFolder } from "./goto.ts";

export const BOWS = ["Item_Range_Bow", "Weapon_Range_Bow"];
export const QUIVERS = ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"];
export const SLINGSHOTS = ["Item_Range_SlingShot", "Weapon_Range_SlingShot"];
export const SEED_BAGS = ["Item_BulletBag_Small", "Item_BulletBag_Medium", "Item_BulletBag_Large"];
export const BOMB_BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
export const BOTTLES = ["Item_Bottle", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_BluePotion", "Item_Bottle_Bug",
  "Item_Bottle_Fairy", "Item_Bottle_Fish", "Item_Bottle_GreenPotion", "Item_Bottle_HalfMilk", "Item_Bottle_Letter",
  "Item_Bottle_Milk", "Item_Bottle_Poe", "Item_Bottle_RedPotion"];
export const BOTTLE_GOT = "IsGet.Item_Bottle";

// (bug 261, the owner 2026-12-08, seed 1305684517: "soil gold skullutulas dont appear with a bottle (I have the empty Rutos
//  bottle)"; their save: IsGet.Item_Bottle 0, IsGet.Item_Bottle_Letter 1, HavePlayedEvent.Dm_Zora_0020 1.) Longshot's
//  held() read no bottle there: an empty bottle reads 0 (bottleCount's note), and the letter, once King Zora has it, is gone
//  from its bottle. So a bottle is also known by the save: Talon's milk got, or Ruto's Letter got and shown to King Zora
//  (his scene Dm_Zora_0020 played: the letter's bottle is then an empty one). The letter got alone is not enough: the lake's
//  letter is taken back where the seed put another item there (pieces.ts), and its got flag stays.
export const BOTTLE_BY_SAVE: readonly (readonly string[])[] = [
  ["IsGet.Item_Bottle_Milk"], ["IsGet.Item_Bottle_Letter", "HavePlayedEvent.Dm_Zora_0020"]];

/** Whether the save says a bottle was got: every flag of one of BOTTLE_BY_SAVE's lists set. */
export function bottleBySave(flag: (name: string) => number | null): boolean {
  return BOTTLE_BY_SAVE.some((all) => all.every((n) => flag(n) === 1));
}

/** Bottles for the Tracker's rules (bug 156: "Still asked for: a bottle" with one held). Longshot's pouch reads
 *  Item_Bottle as 0 even with an empty bottle in the menu (the test copy, 2026-12-07: given one, held 0, IsGet 1); Willow
 *  Woods counted the pouch's bottle slots (host/oot_wheel.c hos_oot_bottles). So 1 when the bottle's got flag is set or a
 *  bottle of any kind reads held. */
export function bottleCount(isGet: number | null, have: (item: string) => number | null): number {
  return isGet === 1 || BOTTLES.some((b) => (have(b) ?? 0) > 0) ? 1 : 0;
}

/** What to put right from what Link holds: holders to give, bombs to take, whether a bottle is held. */
export function holderFix(have: (item: string) => number | null): { give: string[]; bombs: number; bottle: boolean } {
  const any = (names: readonly string[]) => names.some((n) => (have(n) ?? 0) > 0);
  const give: string[] = [];
  if (any(BOWS) && !any(QUIVERS)) give.push(QUIVERS[0]);
  if (any(SLINGSHOTS) && !any(SEED_BAGS)) give.push(SEED_BAGS[0]);
  return { give, bombs: any(BOMB_BAGS) ? 0 : have("Item_Bomb") ?? 0, bottle: any(BOTTLES) };
}

const EVERY = 30;   // (frames between two looks)
let seed = "";
let frame = 0;
const asked = new Set<string>();

function step(): void {
  if (++frame % EVERY) return;
  try { bombGives(); } catch (e) { log.warn(`holders: the bombs' rule: ${e}`); }
  if (state().mode !== "play") return;
  let fix;
  try { fix = holderFix(held); } catch { return; }
  for (const item of fix.give) {
    if (asked.has(item)) continue;
    asked.add(item);
    void grant(item, { key: `holder:${seed}:${item}` }).then((r) => log.info(`holders: ${item} given (nothing carried its ammunition): ${r}`),
      (e) => { asked.delete(item); log.warn(`holders: ${item} not given: ${e}`); });
  }
  try { lookLying(); } catch { /* (next look) */ }
  if (fix.bombs > 0 && remove("Item_Bomb", { count: fix.bombs })) log.info(`holders: ${fix.bombs} bombs taken (no Bomb Bag)`);
  try {
    const bySave = () => bottleBySave((n) => (flags.has(n) ? flags.get(n) : null));
    if (flags.has(BOTTLE_GOT) && flags.get(BOTTLE_GOT) === 0 && (fix.bottle || bySave()) && flags.set(BOTTLE_GOT, 1))
      log.info("holders: a bottle is held and IsGet.Item_Bottle was not set: set, for the bean-soil Gold Skulltulas");
  } catch { /* (next look) */ }
}


// (the owner, 2026-12-07, the test copy: Lon Lon Ranch's piece gave its seed's Deku Nuts, and the Items page said Deku
// Nut 0/0.) The game gives no first nut or stick bag: its own first nuts and sticks make room for themselves (as
// tools/rando/rando_seed.py FIRST_BAG_WORDS says). A mod's grant does not: the nuts went into a slot of none. So a mod's
// nuts or sticks got with no bag of theirs bring the first bag, and are given again once it is there (seen in the test
// copy: the small bag given, the same bundle then gave 3).
export const NUT_BAGS = ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"];
export const STICK_BAGS = ["Item_StickBag_Small", "Item_StickBag_Medium", "Item_StickBag_Large"];

/** The first bag a mod's grant of this item needs, or null (not nuts or sticks, or a bag of theirs is held). */
export function bagNeeded(item: string, have: (item: string) => number | null): string | null {
  const bags = /DekuNut/.test(item) ? NUT_BAGS : /DekuStick/.test(item) ? STICK_BAGS : null;
  if (!bags || bags.some((b) => (have(b) ?? 0) > 0)) return null;
  return bags[0];
}

const bagging = new Set<string>();

// (bug 87, Willow Woods's oot_bundle_holder: a Gold Skulltula's or a pot's Deku Nut or Stick bundle could not be picked
// up with no bag of its own; it gave the smallest bag as Link touched it. Here: a bundle lying within LYING_NEAR metres
// of Link with no bag held brings the bag, so the bundle has room when he takes it)
const LYING_NEAR = 2.5;

/** The first bag a bundle lying by Link needs (its actor's file names a Deku Nut or Stick bundle), or null. */
export function bagForLying(files: readonly string[], have: (item: string) => number | null): string | null {
  for (const f of files) {
    if (!/Bundle/.test(f)) continue;
    const bag = bagNeeded(f, have);
    if (bag) return bag;
  }
  return null;
}

// (bug 244, the owner 2026-12-08, picture: a Gold Skulltula's bombs touched with no Bomb Bag stayed on the screen; Willow
// Woods's bug 87, oot_bundle_holder's rule 2: a bundle whose holder the logic counts is taken and nothing given, as a
// chest's bombs are without the bag. Not a live bomb (Obj_Bomb) nor a bomb flower: only the bundle, a pick-up)
const TOUCH = 1.0;   // (metres from Link across the ground: touched)
// (and up to REACH above his feet: a Gold Skulltula's bombs hang where it died, on a wall or a tree, out of his
//  reach; taken from the ground under them, the owner's picture 2026-12-08, the Lost Woods' tree)
const REACH = 4.0;

/** Whether a lying pick-up is a bomb bundle Link touches (or stands under) with no Bomb Bag: taken, with nothing given.
 *  across: metres from Link along the ground; up: how far above his feet it is. */
export function bombsTakenBagless(file: string, across: number, up: number, have: (item: string) => number | null): boolean {
  return /^Item_BombBundle_/.test(file) && across <= TOUCH && up >= -TOUCH && up <= REACH && !BOMB_BAGS.some((b) => (have(b) ?? 0) > 0);
}

// (Willow Woods's bug 136, hos_oot_pickup_room: a check's bundle with its bag full "has room", so the check can be
// taken; on Longshot the game refuses a pick-up with no room, seen 2026-12-09: a Gold Skulltula's bombs with a full Bomb
// Bag were not taken until a bomb was thrown, and its check could not be ticked. Here: a Gold Skulltula's bundle Link
// stands in for FULL_WAIT_MS, within his reach, that the game has not taken, is taken by the mod, nothing given,
// the Skulltula's check done in the mod's record. Only at a Gold Skulltula's check
// not yet done: the world's own pick-ups are left to the game.)
export const FULL_TOUCH = 0.45, FULL_UP = 1.0, FULL_WAIT_MS = 1500, FULL_NEAR = 8;
const BUNDLE = /^(Item_BombBundle_|Item_DekuStickBundle_|TBox_DekuNutBundle|TBox_ArrowBundle_|Item_ScrubBusinessSeed)/;
const touching = new Map<string, number>();   // (a lying bundle's key: when Link first stood in it)
// (a bundle taken that is still there at the next look: the game kept it though it said it would delete it, Link standing
//  in it, seen 2026-12-09, the bombs on his head for good. It is put far under the map, and asked gone again.)
const taken = new Set<string>();
const AWAY = 500;

/** Whether a lying pick-up is a bundle Link stands in, within his reach (the game takes it at once when it has room). */
export function bundleTouched(file: string, across: number, up: number): boolean {
  return BUNDLE.test(file) && across <= FULL_TOUCH && up >= -FULL_UP && up <= FULL_UP;
}

/** Whether a bundle first touched at `since` and still lying at `now` was refused by the game (its bag full). */
export function bundleRefused(since: number | undefined, now: number): boolean {
  return since !== undefined && now - since >= FULL_WAIT_MS;
}

function lookLying(): void {
  const me = player.state()?.position;
  if (!me) return;
  // (as far as the bombs over him: the bags' look keeps to LYING_NEAR)
  const near = list({ near: { position: me, within: REACH + TOUCH }, limit: 16 });
  for (const a of near) {
    const p = a.position;
    const across = p ? Math.hypot(p.x - me.x, p.z - me.z) : Infinity, up = p ? p.y - me.y : Infinity;
    if (bombsTakenBagless(a.file ?? "", across, up, held) && despawn(a.actor)) {
      log.info(`holders: ${a.file} taken, nothing given (no Bomb Bag)`);
      if (p) skullBombsTaken(p);
      continue;
    }
    // (a Gold Skulltula's bundle the game will not take: its bag full, bug 136)
    const file = a.file ?? "";
    if (taken.has(a.key)) {
      if (p && p.y > me.y - AWAY / 2) { setPosition(a.actor, { x: p.x, y: p.y - AWAY, z: p.z }); despawn(a.actor); log.info(`holders: ${file} taken was still there: put away`); }
      continue;
    }
    if (!p || !bundleTouched(file, across, up)) { touching.delete(a.key); continue; }
    let map: string | null = null;
    try { map = state().map; } catch { map = null; }
    const id = skullAt(skulls, map, p, FULL_NEAR);   // (wider than where it hung: a bundle falls, or the Boomerang brings it)
    if (!id || skullsDone.has(id)) continue;
    const now = Date.now();
    if (!touching.has(a.key)) { touching.set(a.key, now); continue; }
    if (!bundleRefused(touching.get(a.key), now)) continue;
    touching.delete(a.key);
    if (!despawn(a.actor)) continue;
    taken.add(a.key);
    log.info(`holders: ${file} taken for its Gold Skulltula's check (the game left it lying: its bag full)`);
    // (nothing asked for: the game would have taken it with room; a grant with the bag full laid a new bundle at Link's feet, seen 2026-12-09)
    skullBombsTaken(p, FULL_NEAR);
  }
  const files = near.filter((a) => { const p = a.position; return !!p && Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) <= LYING_NEAR; })
    .map((a) => a.file ?? "");
  const bag = bagForLying(files, held);
  if (!bag || bagging.has(bag)) return;
  bagging.add(bag);
  void grant(bag, { key: `holder:${seed}:${bag}` }).then((r) => log.info(`holders: ${bag} given (a bundle lying by Link, no bag of its own): ${r}`),
    (err) => log.warn(`holders: ${bag}: ${err}`)).finally(() => bagging.delete(bag));
}



// (the owner, 2026-12-08, the Willow Woods profile: "getting bombs just gave me a bomb bag", "they came from a chest, and
// the game gave me 20/20 bombs". Willow Woods's bug 42: a chest's bombs, when Link has no bag, bring the game's own Bomb
// Bag first, filled; Willow Woods held it back in its game code (host/hos_main.c, "the Bomb Bag the game gives with
// bombs is not given"). Longshot reports that bag as put back ("Item_BombBag_Small x1 (putBack)") and cannot take a bag
// away (items.remove: "the game takes no Item_BombBag_Small", the test copy, scn_bombs-chest). A chest's bombs: the game
// decides from the chest itself before a rule applies (Gerudo Valley's chest gave the bag, 20 bombs, then the rule's
// rupee), so the seed maker puts no bombs in a chest (tools/rando/rando_seed.py bombs_out_of_chests). A gift's bombs:
// while Link carries no Bomb Bag, an event's give of bombs gives a green rupee instead (rules.rewards, where.gives). A
// Bomb Bag got lifts the rule. Bombs lying in the world: bombsTakenBagless.)
const BOMB_GIVES = ["Item_BombBundle_Small", "Item_Bomb"];
const NO_BAG_GIVES = "Obj_Rupee_Green";

/** Whether an event's give of bombs is changed now: while no Bomb Bag is carried. */
export function bombsHeldBack(bags: number): boolean {
  return bags === 0;
}

let bombRules: { remove(): boolean }[] | null = null;

function bombGives(): void {
  if (state().mode !== "play" || state().loading) return;
  const back = bombsHeldBack(BOMB_BAGS.reduce((n, b) => n + (held(b) ?? 0), 0));
  if (back && !bombRules) {
    bombRules = [];
    for (const where of BOMB_GIVES.map((g) => ({ gives: g }))) {
      try { bombRules.push(rewards.add({ where, give: { item: NO_BAG_GIVES } }) as unknown as { remove(): boolean }); }
      catch (e) { log.warn(`holders: ${JSON.stringify(where)} with no Bomb Bag: ${e}`); }
    }
    log.info(`holders: no Bomb Bag: a gift's bombs give ${NO_BAG_GIVES} (the game would add its own bag with them)`);
  } else if (!back && bombRules) {
    for (const r of bombRules) r.remove();
    bombRules = null;
    log.info("holders: a Bomb Bag carried: bombs are given again");
  }
}

function onGranted(e: { item: string; count: number; mod: string | null; key: string | null }): void {
  if (!e.mod) { skullDungeonGot(e.item); return; }   // (the game's own: a Skulltula's dungeon item; else make room)
  let bag: string | null;
  try { bag = bagNeeded(e.item, held); } catch { return; }
  if (!bag || bagging.has(bag)) return;
  bagging.add(bag);
  void grant(bag, { key: `holder:${seed}:${bag}` }).then((r) => {
    log.info(`holders: ${bag} given (${e.item} came with no bag of its own): ${r}`);
    return grant(e.item, { count: e.count, ...(e.key ? { key: `${e.key}:bagged` } : {}) })
      .then((r2) => log.info(`holders: ${e.item} x${e.count} given again: ${r2}`));
  }).catch((err) => log.warn(`holders: ${bag} for ${e.item}: ${err}`)).finally(() => bagging.delete(bag!));
}

/** Starts it for a seed. */
// (bug 267, the item tests 2026-12-08, the Lost Woods' bean soil: a Gold Skulltula's bombs taken here with no Bomb Bag
// never reach the game, so its check, the game's flag for that pick-up, was never done: open on the Checks page for good.
// The game's placement flags are read only to a mod, so the check is kept done in the mod's own record, with the save, as
// gifts.ts keeps a gift's: the Skulltula whose spot the bombs hang at (they hang where it died))
export type Skull = { id: string; folder: string; at: readonly [number, number, number]; dungeon?: string };
// (the dungeon item tests, 2026-12-09: a Gold Skulltula's dungeon map, taken with its words, left its check unticked and
// uncounted for its dungeon, in two places, while its Boss Key, compass and small key were ticked: the game keeps no mark
// for it. So a dungeon item the game gives with Link within DUNGEON_NEAR of a Gold Skulltula whose seed item is a dungeon
// item (dungeon) is that Skulltula's, kept done in the same record: its drop lies up to 1.8 m off a bean soil, spin.ts)
export const DUNGEON_NEAR = 6;
const DUNGEON_ITEM = /^Item_Dungeon_(SmallKey|BossKey|Map|Compass)(_|$)/;

/** The Gold Skulltula holding a dungeon item that Link stands at (within DUNGEON_NEAR): its check's id, or null. */
export function skullDungeonAt(list: readonly Skull[], map: string | null, at: { x: number; y: number; z: number }, item: string): string | null {
  let best: string | null = null, d = DUNGEON_NEAR;
  for (const c of list) {
    if (c.dungeon !== item || !inFolder(map, c.folder)) continue;
    const e = Math.hypot(c.at[0] - at.x, c.at[1] - at.y, c.at[2] - at.z);
    if (e <= d) { d = e; best = c.id; }
  }
  return best;
}

function skullDungeonGot(item: string): void {
  if (!DUNGEON_ITEM.test(item)) return;
  let map: string | null = null, p: { x: number; y: number; z: number } | null = null;
  try { map = state().map; p = player.state()?.position ?? null; } catch { return; }
  const id = p ? skullDungeonAt(skulls, map, p, item) : null;
  if (!id || skullsDone.has(id)) return;
  skullsDone.add(id);
  try { save.set(SKULL_KEY, [...skullsDone]); } catch (e) { log.warn(`holders: the Skulltulas' record not kept: ${e}`); }
  log.info(`holders: Gold Skulltula ${id}: its ${item} taken, its check done`);
}
export const SKULL_NEAR = 4;   // (metres from a Gold Skulltula's check to its hanging bombs)
const SKULL_KEY = "skull-bombs";
let skulls: Skull[] = [];
let skullIds = new Set<string>();
const skullsDone = new Set<string>();

/** The Gold Skulltula check of the map whose drop hangs at `at`: the nearest within SKULL_NEAR; null when none is. */
export function skullAt(list: readonly Skull[], map: string | null, at: { x: number; y: number; z: number }, within = SKULL_NEAR): string | null {
  let best: string | null = null, d = within;
  for (const c of list) {
    if (!inFolder(map, c.folder)) continue;
    const e = Math.hypot(c.at[0] - at.x, c.at[1] - at.y, c.at[2] - at.z);
    if (e <= d) { d = e; best = c.id; }
  }
  return best;
}

/** Whether the mod's record has a Gold Skulltula's check done by its bombs taken with no bag (null: not in it). */
export function skullBombsDone(id: string): boolean | null { return skullIds.has(id) ? skullsDone.has(id) : null; }

function skullBombsTaken(at: { x: number; y: number; z: number }, within = SKULL_NEAR): void {
  let map: string | null = null;
  try { map = state().map; } catch { map = null; }
  const id = skullAt(skulls, map, at, within);
  if (!id || skullsDone.has(id)) return;
  skullsDone.add(id);
  try { save.set(SKULL_KEY, [...skullsDone]); } catch (e) { log.warn(`holders: the Skulltulas' record not kept: ${e}`); }
  log.info(`holders: Gold Skulltula ${id}: its bundle taken by the mod (no bag, or the bag full), its check done`);
}

function loadSkulls(): void {
  skullsDone.clear();
  try {
    const v = save.get(SKULL_KEY);
    if (Array.isArray(v)) for (const id of v) if (typeof id === "string" && skullIds.has(id)) skullsDone.add(id);
  } catch (e) { log.warn(`holders: the Skulltulas' record could not be read: ${e}`); }
}

export function startHolders(seedId: string, skullChecks: readonly Skull[] = []): void {
  seed = seedId;
  skulls = [...skullChecks];
  skullIds = new Set(skulls.map((c) => c.id));
  loadSkulls();
  save.loaded.on(() => loadSkulls());
  update.on(step);
  granted.on(onGranted);
  log.info("holders: a bow or Slingshot comes with its holder, a mod's nuts or sticks with their first bag, bombs wait for the Bomb Bag, a filled bottle counts as a bottle");
}
