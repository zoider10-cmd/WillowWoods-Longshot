// Progressive items (Willow Woods's rando_progressive: host/hos_main.c oot_families, oot_progressive_give): an upgrade
// found, whichever of its family the seed put there, gives the next of the family Link does not have yet (a Bomb Bag,
// then the bigger one, then the biggest). Willow Woods changed the item on its way into the pouch, in the game's code; a
// Longshot mod cannot (items.pouchAdd is a site to watch, not to change), so here it is two kinds of reward
// (longshot/rules rewards, the claim items.rewards):
// - each check holding an upgrade is set to the next of its family, so its chest shows, names and gives that one; a
//   reward reaches a chest as its map loads, so they are set again whenever what Link has changes, for the next map;
// - an event's give of any upgrade (a chest's opening, a character's gift) is set to the next of its family at the give
//   itself: right even for two upgrades of one family in one room, the second opened after the first was got;
// - and a net under both: every upgrade check opened is compared with what Link had. A
//   give rule added while the game runs did not always apply (the owner, 2026-12-06: the Longshot's chest first gave the
//   Hookshot by the rule set at the start, then the Hookshot's chest gave the Hookshot again, nothing), so when the game
//   gives a tier he already has, the mod grants the family's next itself. The game did not report such a give
//   (items.granted), so the net watches the upgrade's check open (items.checked) and, once its scene is over, grants
//   the next when the family's level did not go up.

import { flags, state, update } from "longshot/game";
import { checked, grant, granted, held, remove } from "longshot/items";
import { rewards } from "longshot/rules";
import log from "longshot/log";
import { now } from "longshot/time";
import { chestFlag } from "./checklist.tsx";
import { inFolder } from "./goto.ts";

/** The families, smallest first; a tier may have a second spelling (the pouch's name of the same thing). The first is
 *  the item's own actor, what a chest drops and a reward gives (host/hos_main.c oot_families, without magic: its tiers
 *  are rando_magic's, a later part). */
export const FAMILIES: readonly (readonly (readonly string[])[])[] = [
  [["Item_BombBag_Small"], ["Item_BombBag_Medium"], ["Item_BombBag_Large"]],
  [["Item_Range_Bow", "Weapon_Range_Bow"], ["Item_Quiver_Medium"], ["Item_Quiver_Large"]],
  [["Item_Range_SlingShot", "Weapon_Range_SlingShot"], ["Item_BulletBag_Medium"], ["Item_BulletBag_Large"]],
  [["Item_Hookshot", "Weapon_Range_Hookshot"], ["Item_Longshot", "Weapon_Range_Longshot"]],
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

/** A check holding an upgrade: its placement id, and the item the seed put there. kind: a Gold Skulltula's drop or a
 *  pot's falls as a pick-up (left out: a chest or a gift). */
export interface Upgrade { id: string; item: string; name?: string; folder?: string; kind?: "skull" | "pot" }

/** What a check's reward rule gives, or null for no rule (Willow Woods's skull_tiers.txt, host/hos_main.c: "a tier that
 *  is no pick-up could not be taken"). A chest: the family's next. A Gold Skulltula's drop: the next only where the seed
 *  made that tier a pick-up (`tiers`); else its own item stays. A pot: always its own, its falling pick-up. Where the
 *  item stays, what Link takes is put right as it reaches the pouch (dropFix). */
export function ruleGives(kind: Upgrade["kind"], next: string, tiers: ReadonlySet<string>): string | null {
  if (kind === "pot") return null;
  if (kind === "skull") return tiers.has(next) ? next : null;
  return next;
}

/** A drop's pick-up taken (its name, "_Fall" or not) when Link had `before` of its family: what to take back and what
 *  to give instead, so that he has the family's next. null: no family's item, or the right one already. A tier above
 *  the next is taken back and the next given; a tier he had already brings the next (nothing when the family is whole). */
export function dropFix(taken: string, before: number): { family: number; take: string | null; give: string | null } | null {
  const name = taken.endsWith("_Fall") ? taken.slice(0, -"_Fall".length) : taken;
  const family = familyOf(name);
  if (family < 0) return null;
  const f = FAMILIES[family];
  const got = f.findIndex((tier) => tier.includes(name));
  if (got === before) return null;
  return { family, take: got > before ? name : null, give: before < f.length ? f[before][0] : null };
}

let upgrades: readonly Upgrade[] = [];
let pickups: ReadonlySet<string> = new Set();   // (the tiers the seed made pick-ups: skull_tiers.txt)
const counts = new Map<string, number>();
const chestRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const giveRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
let frame = 0;
// (the net: each family's level at the last reads, newest last, for what Link had before a chest opened; and the
// upgrade checks opened, waiting for the item's scene to end)
const HISTORY = 9;   // (reads kept: 3 s)
const history: number[][] = [];
const opened: { id: string; family: number; before: number; at: number; sawMovie: boolean }[] = [];
const WAIT_MAX = 30 * 60;   // (frames: an opened chest's scene not over by then is given up)
const AFTER = 30;           // (frames in play after the scene before the pouch is read)
const NO_SCENE = 5 * 60;    // (frames: a check opened with no scene seen is read after this, in play)
let inPlaySince = 0;
// (each upgrade chest's open flag at the last read, while in play or a scene; null when not known: a load, the title)
const chestOpen = new Map<string, boolean | null>();
const EVERY = 20;   // (frames between two reads of what Link has: an upgrade got shows within a third of a second)

function count(item: string): number { return counts.get(item) ?? 0; }

/** Each family's level now (FAMILIES' order), as the last read of the pouch found it. */
export function levelsNow(): number[] { return FAMILIES.map((_, i) => level(i, count)); }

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
    if (f >= 0) set(chestRules, u.id, ruleGives(u.kind, nextOf(f, count), pickups), { location: u.id });
  }
  FAMILIES.forEach((f, i) => {
    const next = nextOf(i, count);
    for (const tier of f) for (const name of tier)
      // (an event giving the family's next already gives it: no rule)
      set(giveRules, name, name === next ? null : next, { gives: name });
  });
}

function readName(name: string): boolean {
  let n = 0;
  try { n = held(name) ?? 0; } catch { n = 0; }   // (no game data yet, or a name the pouch does not keep: none)
  if (n === count(name)) return false;
  counts.set(name, n);
  return true;
}

/** One family's items read now (the net's look once a chest's scene is over: a few names). */
function readFamily(f: number): void {
  for (const tier of FAMILIES[f]) for (const name of tier) readName(name);
}

// (every family's items, read a few a frame: all 39 at once, with the upgrade chests' flags read in the same frame,
// took up to 3 ms on this PC, and the owner's second PC (an i7-8700) is about half as fast: past the 5 ms a mod's
// update may take, Longshot stops the mod, 2026-12-07. A round's reads stop for the frame once READ_MS is spent)
const NAMES: readonly string[] = FAMILIES.flatMap((f) => f.flatMap((tier) => [...tier]));
const READ_MS = 0.5;
let readAt = -1;          // (the next name of the round under way; -1: none)
let roundChanged = false;

/** What the net grants for an upgrade check opened when Link had `before` of its family and has `after` once its scene
 *  is over: the family's next when the opening brought him nothing of it (and the family is not whole), else nothing. */
export function netGives(family: number, before: number, after: number): string | null {
  const f = FAMILIES[family];
  if (after > before || before >= f.length) return null;
  return f[before][0];
}

/** A chest opened just now, in play: its flag read open where the last read in play or a scene had it shut, Link in
 *  its map (a load's flags are not an opening). */
export function chestOpened(was: boolean | null, now: boolean, mode: string | null, map: string | null, folder: string | undefined): boolean {
  return was === false && now && (mode === "play" || mode === "movie") && (!folder || inFolder(map, folder));
}

function watchChests(): void {
  let mode: string | null = null, map: string | null = null;
  try { const s = state(); mode = s.mode; map = s.map; } catch { /* (no game yet) */ }
  for (const u of upgrades) {
    const flag = chestFlag({ name: u.name ?? "", id: u.id } as Parameters<typeof chestFlag>[0]);
    if (!flag) continue;
    if (mode !== "play" && mode !== "movie") { chestOpen.set(u.id, null); continue; }
    let now = false;
    try { now = flags.has(flag) && flags.get(flag) === 1; } catch { now = false; }
    if (chestOpened(chestOpen.get(u.id) ?? null, now, mode, map, u.folder)) onChecked({ id: u.id });
    chestOpen.set(u.id, now);
  }
}

function onChecked(e: { id: string }): void {
  const u = upgrades.find((x) => x.id === e.id);
  if (!u || u.kind) return;   // (a drop is put right as its pick-up is taken: onTaken)
  if (opened.some((o) => o.id === e.id)) return;
  const f = familyOf(u.item);
  if (f < 0) return;
  // (the lowest of the last 3 s: the pouch may take the item a little before the chest's flag is set)
  const before = Math.min(level(f, count), ...history.map((h) => h[f]));
  opened.push({ id: e.id, family: f, before, at: frame, sawMovie: false });
  log.info(`progressive: ${u.item}'s check ${e.id} opened, ${FAMILIES[f][0][0]} family at ${before}`);
}

/** A pick-up reached the pouch: a drop of a family's item that is not the family's next is swapped for it. */
function onTaken(e: { item: string; count: number; reason: string; mod: string | null }): void {
  if (e.mod !== null || e.reason !== "pickedUp") return;
  const name = e.item.endsWith("_Fall") ? e.item.slice(0, -"_Fall".length) : e.item;
  const f = familyOf(name);
  if (f < 0) return;
  // (the lowest of the last 3 s: what Link had before this pick-up)
  const before = Math.min(...history.map((h) => h[f]), level(f, count));
  const fix = dropFix(e.item, before);
  if (!fix) return;
  log.info(`progressive: a drop's ${e.item} taken, ${FAMILIES[f][0][0]} family at ${before}: ${fix.take ? `${fix.take} taken back, ` : ""}${fix.give ?? "nothing"} given`);
  // (taken back once it is in the pouch: the pick-up is told as its scene starts, and a remove then found nothing, the
  // test copy 2026-12-07: the Golden Scale's pot gave both scales)
  if (fix.take) takeBack.push({ item: fix.take, at: frame, give: fix.give ?? undefined });
  if (fix.give) void grant(fix.give).catch((err) => log.warn(`progressive: ${fix.give} not granted: ${err}`));
}

/** A tier given ahead of its turn, to take out of the pouch once the game has put it there. */
// (after it is taken back it is watched for SETTLE frames: the item tests 2026-12-08, a pot's Longshot with no Hookshot
// held: "Item_Longshot taken back", the Hookshot given, and the game's own write of the Longshot came after both, the
// Longshot back in the slot and the Hookshot gone. So one seen again is taken again, and the tier given again if it is
// not held, at most REGIVES times)
const takeBack: { item: string; at: number; give?: string; done?: number; regiven?: number }[] = [];
const TAKE_WAIT = 60 * 60;   // (frames: a tier not seen in the pouch by then is given up)
const SETTLE = 180;
const REGIVES = 2;

function takeBackNow(): void {
  if (!takeBack.length) return;
  let mode: string | null = null;
  try { mode = state().mode; } catch { mode = null; }
  if (mode !== "play") return;
  for (let i = takeBack.length - 1; i >= 0; i--) {
    const t = takeBack[i];
    let n = 0;
    try { n = held(t.item) ?? 0; } catch { n = 0; }
    if (n > 0) {
      let ok = false;
      try { ok = remove(t.item); } catch (err) { log.warn(`progressive: ${t.item} not taken back: ${err}`); }
      log.info(`progressive: ${t.item} taken back${t.done !== undefined ? " again (the game wrote it after)" : ""}${ok ? "" : ": the game refused"}`);
      if (ok) t.done = frame;
      continue;
    }
    if (t.done !== undefined) {
      if (frame - t.done < SETTLE) continue;
      let has = 1;
      try { has = t.give ? held(t.give) ?? 0 : 1; } catch { has = 1; }
      if (!has && (t.regiven ?? 0) < REGIVES) {
        t.regiven = (t.regiven ?? 0) + 1; t.done = frame;
        log.info(`progressive: ${t.give} not held after ${t.item} was taken back: given again`);
        void grant(t.give!).catch((err) => log.warn(`progressive: ${t.give} not granted again: ${err}`));
        continue;
      }
      takeBack.splice(i, 1);
      continue;
    }
    if (frame - t.at > TAKE_WAIT) { takeBack.splice(i, 1); log.warn(`progressive: ${t.item} never seen in the pouch: not taken back`); }
  }
}

function settle(): void {
  if (!opened.length) return;
  let mode: string | null = null;
  try { mode = state().mode; } catch { mode = null; }
  if (mode === "play") inPlaySince++; else inPlaySince = 0;
  for (let i = opened.length - 1; i >= 0; i--) {
    const o = opened[i];
    if (mode !== "play") o.sawMovie = true;
    const over = frame - o.at > WAIT_MAX;
    if (!over && !((o.sawMovie || frame - o.at > NO_SCENE) && inPlaySince >= AFTER)) continue;
    opened.splice(i, 1);
    if (over) { log.warn(`progressive: ${o.id}'s scene never ended: not checked`); continue; }
    readFamily(o.family);
    const after = level(o.family, count);
    const give = netGives(o.family, o.before, after);
    if (!give) continue;
    log.info(`progressive: ${o.id} gave nothing new (${FAMILIES[o.family][0][0]} family still at ${after}): granting ${give}`);
    void grant(give).catch((err) => log.warn(`progressive: ${give} not granted: ${err}`));
  }
}

function step(): void {
  frame++;
  settle();
  if (frame % 15 === 7) takeBackNow();
  if (frame % 10 === 5) watchChests();   // (on frames of their own, not with a round's first reads)
  if (readAt < 0 && frame % EVERY === 0) { readAt = 0; roundChanged = false; }
  if (readAt < 0) return;
  const t0 = now();
  while (readAt < NAMES.length) {
    if (readName(NAMES[readAt++])) roundChanged = true;
    if (now() - t0 > READ_MS) break;
  }
  if (readAt < NAMES.length) return;   // (the rest in the next frames)
  readAt = -1;
  history.push(FAMILIES.map((_, i) => level(i, count)));
  if (history.length > HISTORY) history.shift();
  if (roundChanged) {
    apply();
    log.info(`progressive: ${FAMILIES.map((f, i) => `${f[0][0].replace(/^Item_/, "")} ${level(i, count)}`).join(", ")}`);
  }
}

/** Starts it for a seed made with Progressive items: the seed's checks that hold an upgrade. */
export function startProgressive(list: readonly Upgrade[], pickupTiers: readonly string[] = []): void {
  upgrades = list;
  pickups = new Set(pickupTiers);
  apply();   // (as for nothing held: the first round of reads, a few frames on, puts them as Link's items ask)
  checked.on(onChecked);
  granted.on(onTaken);
  // (what the game reports reaching the pouch, for the log: the net does not rest on it, as a tier Link has already
  // was not reported in the owner's run)
  granted.on((e) => { if (familyOf(e.item) >= 0 || /shot|Gauntlet|Bag|Quiver|Scale|Wallet/.test(e.item))
    log.info(`progressive: reached the pouch: ${e.item} x${e.count} (${e.reason}${e.mod ? `, ${e.mod}` : ""})`); });
  log.info(`progressive: on, ${upgrades.length} checks hold an upgrade`);
  update.on(step);
}
