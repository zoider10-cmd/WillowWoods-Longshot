// Progressive items (Willow Woods's rando_progressive: host/hos_main.c oot_families, oot_progressive_give): an upgrade
// found, whichever of its family the seed put there, gives the next of the family Link does not have yet (a Bomb Bag,
// then the bigger one, then the biggest). Willow Woods changed the item on its way into the pouch, in the game's code; a
// Longshot mod cannot (items.pouchAdd is a site to watch, not to change), so here it is two kinds of reward
// (longshot/rules rewards, the claim items.rewards):
// - each check holding an upgrade is set to the next of its family, so its chest shows, names and gives that one; a
//   reward reaches a chest as its map loads, so they are set again whenever what Link has changes, for the next map;
// - an event's give of any upgrade (a chest's opening, a character's gift) is set to the next of its family at the give
//   itself: right even for two upgrades of one family in one room, the second opened after the first was got;
// - and a net under both: every item of a family the game hands Link (items.granted) is compared with what he had. A
//   give rule added while the game runs did not always apply (the owner, 2026-12-06: the Longshot's chest first gave the
//   Hookshot by the rule set at the start, then the Hookshot's chest gave the Hookshot again, nothing), so when the game
//   gives a tier he already has, the mod grants the family's next itself.

import { update } from "longshot/game";
import { grant, granted, held } from "longshot/items";
import { rewards } from "longshot/rules";
import log from "longshot/log";

/** The families, smallest first; a tier may have a second spelling (the pouch's name of the same thing). The first is
 *  the item's own actor, what a chest drops and a reward gives (host/hos_main.c oot_families, without magic: its tiers
 *  are rando_magic's, a later part). */
export const FAMILIES: readonly (readonly (readonly string[])[])[] = [
  [["Item_BombBag_Small"], ["Item_BombBag_Medium"], ["Item_BombBag_Large"]],
  [["Item_Range_Bow", "Weapon_Range_Bow"], ["Item_Quiver_Medium"], ["Item_Quiver_Large"]],
  [["Item_Range_SlingShot", "Weapon_Range_SlingShot"], ["Item_BulletBag_Medium"], ["Item_BulletBag_Large"]],
  [["Item_Hookshot"], ["Item_Longshot"]],
  [["Item_Gauntlet_Goron", "Armor_Child_Gauntlet_Goron"], ["Item_Gauntlet_Silver", "Armor_Adult_Gauntlet_Silver"],
   ["Item_Gauntlet_Gold", "Armor_Adult_Gauntlet_Gold"]],
  [["Item_Scale_Silver"], ["Item_Scale_Gold"]],
  [["Item_Wallet_Medium"], ["Item_Wallet_Large"]],
  [["Item_StickBag_Small"], ["Item_StickBag_Medium"], ["Item_StickBag_Large"]],
  [["Item_NutBag_Small"], ["Item_NutBag_Medium"], ["Item_NutBag_Large"]],
];

/** The family a name is of (its index), or -1. */
export function familyOf(name: string): number {
  return FAMILIES.findIndex((f) => f.some((tier) => tier.includes(name)));
}

/** How many of a family Link has: the highest tier he carries, in either spelling (a bigger one may take the smaller
 *  one's place in the pouch). */
export function level(family: number, count: (item: string) => number): number {
  const f = FAMILIES[family];
  for (let t = f.length - 1; t >= 0; t--) if (f[t].some((n) => count(n) > 0)) return t + 1;
  return 0;
}

/** What an upgrade gives now: the next of its family Link has not; the family's last when he has it whole (as Willow
 *  Woods gave the item as it was then: nothing more to give). */
export function nextOf(family: number, count: (item: string) => number): string {
  const f = FAMILIES[family];
  return f[Math.min(level(family, count), f.length - 1)][0];
}

/** A check holding an upgrade: its placement id, and the item the seed put there. */
export interface Upgrade { id: string; item: string }

let upgrades: readonly Upgrade[] = [];
const counts = new Map<string, number>();
const chestRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const giveRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
let frame = 0;
// (the level of each family the net compares a give with: raised by every give it sees, and set from the pouch only when
// two reads in a row agree, so never by a read made between the pouch's add and its granted event: that would take a
// tier just got for one held before)
const known: number[] = FAMILIES.map(() => 0);
let lastRead: number[] | null = null;
const EVERY = 20;   // (frames between two reads of what Link has: an upgrade got shows within a third of a second)

function count(item: string): number { return counts.get(item) ?? 0; }

function set(rules: Map<string, { give: string; rule: { remove(): boolean } }>, key: string, give: string | null,
             where: { location?: string; gives?: string }): void {
  const had = rules.get(key);
  if (had && had.give === give) return;
  if (had) { had.rule.remove(); rules.delete(key); }
  if (!give) return;
  try {
    rules.set(key, { give, rule: rewards.add({ where, give: { item: give } }) });
  } catch (e) { log.warn(`progressive: ${key} -> ${give}: ${e}`); }
}

/** Every rule as what Link has asks: the checks' and the gives'. */
function apply(): void {
  for (const u of upgrades) {
    const f = familyOf(u.item);
    if (f >= 0) set(chestRules, u.id, nextOf(f, count), { location: u.id });
  }
  FAMILIES.forEach((f, i) => {
    const next = nextOf(i, count);
    for (const tier of f) for (const name of tier)
      // (an event giving the family's next already gives it: no rule)
      set(giveRules, name, name === next ? null : next, { gives: name });
  });
}

function read(): boolean {
  let changed = false;
  for (const f of FAMILIES) for (const tier of f) for (const name of tier) {
    let n = 0;
    try { n = held(name) ?? 0; } catch { n = 0; }   // (no game data yet, or a name the pouch does not keep: none)
    if (n !== count(name)) { counts.set(name, n); changed = true; }
  }
  return changed;
}

/** The tier (1 up) a name is of in its family, or 0. */
export function tierOf(family: number, name: string): number {
  return FAMILIES[family].findIndex((tier) => tier.includes(name)) + 1;
}

/** What the net grants when the game gave `name` (of `family`) to a Link who had `before` of it: the family's next when
 *  the give was a tier he had already (and the family is not whole), else nothing. */
export function netGives(family: number, name: string, before: number): string | null {
  const t = tierOf(family, name);
  const f = FAMILIES[family];
  if (t === 0 || t > before || before >= f.length) return null;
  return f[before][0];
}

function sync(): void {
  const now = FAMILIES.map((_, i) => level(i, count));
  if (lastRead) now.forEach((v, i) => { if (v === lastRead![i]) known[i] = v; });
  lastRead = now;
}

function onGranted(e: { item: string; mod: string | null }): void {
  const f = familyOf(e.item);
  if (f < 0) return;
  const before = known[f];
  const give = e.mod === null ? netGives(f, e.item, before) : null;
  if (give) {
    known[f] = before + 1;
    log.info(`progressive: the game gave ${e.item}, held already: granting ${give}`);
    void grant(give).catch((err) => log.warn(`progressive: ${give} not granted: ${err}`));
    return;
  }
  const t = tierOf(f, e.item);
  if (e.mod === null && t > before + 1) log.warn(`progressive: the game gave ${e.item} over the next of its family (had ${before})`);
  known[f] = Math.max(before, t);
}

function step(): void {
  if (++frame % EVERY) return;
  const changed = read();
  sync();
  if (changed) {
    apply();
    log.info(`progressive: ${FAMILIES.map((f, i) => `${f[0][0].replace(/^Item_/, "")} ${level(i, count)}`).join(", ")}`);
  }
}

/** Starts it for a seed made with Progressive items: the seed's checks that hold an upgrade. */
export function startProgressive(list: readonly Upgrade[]): void {
  upgrades = list;
  read();
  FAMILIES.forEach((_, i) => { known[i] = level(i, count); });
  apply();
  granted.on(onGranted);
  log.info(`progressive: on, ${upgrades.length} checks hold an upgrade`);
  update.on(step);
}
