// Progressive items at play (rando_progressive; Willow Woods's host/hos_main.c hos_oot_pouch_add, ported from the
// willow-woods mod's progressive.ts, its words kept below): an upgrade found, whichever of its family the seed put
// there, gives the next of the family Link does not have yet (families.ts). Willow Woods changed the item on its way
// into the pouch, in the game's code; a Longshot mod cannot (the pouch's add is a site to watch, not to change), so here:
// - each chest holding an upgrade gets a reward by its location (rules.rewards), the family's next, so the chest shows,
//   names and gives that one; a reward reaches a chest as its map loads, so they are set again whenever what Link has
//   changes, for the next map (the content module's Drop__DropActor stays the seed's item: the chests' read-back);
// - an event's give of any upgrade (a chest's item-get, a character's gift, a shop's sale) is set to the next of its
//   family at the give itself, by `gives` (for any map): right even for two upgrades of one family in one room, the
//   second opened after the first was got. A gift's own rule (gifts.ts, by its map, which wins over one for any map)
//   gives the next of its seed item's family the same way: main.ts sets it with giveNow() and again on onLevels();
// - a net under both: every upgrade chest opened is compared with what Link had. A give rule added while the game ran
//   did not always apply (the willow-woods mod, the owner 2026-12-06: the Longshot's chest first gave the Hookshot by the
//   rule set at the start, then the Hookshot's chest gave the Hookshot again, nothing), so when the opening brought
//   nothing of the family once its scene is over, the mod grants the family's next itself, once (by a key);
// - a mod's grant of a check's item (a Gold Skulltula's pick-up, a piece's look, a swap: pickswap.ts, swaps.ts) is the
//   family's next too (resolveFound): what Link had before the find (the lowest of the last reads in play), and a tier
//   the game's own add put in above it taken back first (a pick-up's pouch adds the seed's item itself).

import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { checked, granted, held, remove } from "longshot/items";
import { grantResolved } from "./holders.ts";
import { bagFillKey, chestAmmo, pickupAmmo } from "./ammo.ts";
import { rewards } from "longshot/rules";
import { save } from "longshot/storage";
import { notify } from "longshot/ui";
import log from "longshot/log";
import time from "longshot/time";
import { FAMILIES, familyOf, foundFix, giveFor, giveRules, level, tierOf } from "./families.ts";
import { chestFlag, itemWords } from "./checks.ts";

/** A chest holding an upgrade: its placement id, the seed's item, and its map folder (Banc/<folder>/...). */
export interface UpgradeChest { id: string; item: string; folder: string }

let on = false;
let seed = "";
let chests: readonly (UpgradeChest & { flag: string | null })[] = [];
const counts = new Map<string, number>();
const chestRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const eventRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const listeners: (() => void)[] = [];
let frame = 0;
// (the net: each family's level at the last reads in play, newest last, for what Link had before a find; and the
//  upgrade chests opened, waiting for the item's scene to end)
const HISTORY = 9;   // (reads kept: 3 s of play)
const history: number[][] = [];
const opened: { id: string; family: number; before: number; at: number; sawScene: boolean }[] = [];
const WAIT_MAX = 30 * 60;   // (frames: an opened chest's scene not over by then is given up)
const AFTER = 30;           // (frames in play after the scene before the pouch is read)
const NO_SCENE = 5 * 60;    // (frames: a chest opened with no scene seen is read after this, in play)
let inPlaySince = 0;
// Receiving ammunition can put a bag in the pouch before the matching event.
const bagFamilies = new Set(["Item_BombBag_Small", "Item_StickBag_Small", "Item_NutBag_Small"].map(familyOf));
function bagOrigin() {
  const p = player.state()?.position;
  const s = state();
  return { at: frame, map: s.map, position: p && { ...p }, sceneAt: s.mode === "movie" ? frame : null };
}
const pendingBags = new Map<number, ReturnType<typeof bagOrigin>>();
// A world actor and the bag it supplies can be reported in either order.
// A chest's own ammunition arrives as an event, not a picked-up actor.
const pickupFrames = new Map<number, number>();
const pickupFamilies = new Map(["Bomb", "DekuStick", "DekuNut"].map(name =>
  ["Item_" + name, familyOf("Item_" + name.replace("Deku", "") + "Bag_Small")] as const));
const delivered = new Map<number, number>();
let refreshBags = false;
// (each upgrade chest's open flag at the last read, while in play or a scene; null when not known: a load, the title)
const chestOpen = new Map<string, boolean | null>();
const EVERY = 20;   // (frames between two rounds of reads of what Link has: an upgrade got shows within a third of a second)
let completedReads = 0;

/** A bag pickup may have changed the game's upgrade rules. Allow a scan already
 *  in progress to finish, then a full scan of the pouch after removal. Leave
 *  one frame for the game to install those rules before a scripted grant. */
export function afterBagRemoval(): () => boolean {
  const target = completedReads + 2;
  let ready = false;
  return () => {
    if (!on || ready) return true;
    ready = completedReads >= target;
    return false;
  };
}

function count(item: string): number { return counts.get(item) ?? 0; }

/** Whether Progressive items are on for the seed in force. */
export function progressiveOn(): boolean { return on; }

/** Each family's level now (FAMILIES' order), as the last reads of the pouch found it. */
export function levelsNow(): number[] { return FAMILIES.map((_, i) => level(i, count)); }

/** What a find of `item` gives now: the family's next with Progressive items on, else the item itself. */
export function giveNow(item: string): string { return giveFor(item, count, on); }

/** Called whenever a family's level changes (a gift's rule set again: main.ts). */
export function onLevels(fn: () => void): void { listeners.push(fn); }

function set(rules: Map<string, { give: string; rule: { remove(): boolean } }>, key: string, give: string | null,
             where: { location?: string; gives?: string }, said: string): void {
  const had = rules.get(key);
  if (had && had.give === give) return;
  if (had) { had.rule.remove(); rules.delete(key); }
  if (give) {
    try {
      rules.set(key, { give, rule: rewards.add({ where, give: { item: give } }) });
    } catch (e) { log.warn(`progressive: ${key} -> ${give}: ${e instanceof Error ? e.message : String(e)}`); return; }
  }
  if (give || had) log.info(`progressive: ${said} gives ${give ?? "itself"}`);
}

/** Every rule as what Link has asks: the chests' and the events'. */
function apply(): void {
  for (const c of chests) {
    if (pendingBags.has(familyOf(c.item))) continue;
    const tier = giveNow(c.item);
    const give = chestAmmo(tier)?.[0] ?? tier;
    set(chestRules, c.id, give === c.item ? null : give, { location: c.id }, `chest ${c.id} (${c.item})`);
  }
  if (!on) return;
  const want = new Map(giveRules(levelsNow()));
  FAMILIES.forEach((f, i) => {
    if (pendingBags.has(i)) return;
    for (const tier of f) for (const name of tier) set(eventRules, name, want.get(name) ?? null, { gives: name }, `an event's ${name}`);
  });
}

function readName(name: string): boolean {
  let n = 0;
  try { n = held(name) ?? 0; } catch { n = 0; }   // (no game data yet, or a name the pouch does not keep: none)
  if (n === count(name)) return false;
  counts.set(name, n);
  return true;
}

/** One family's names read now (a find put right, the net's look once a chest's scene is over: a few names). */
function readFamily(f: number): void {
  for (const tier of FAMILIES[f]) for (const name of tier) readName(name);
}

/** The level of a family before a find: the lowest of the last reads in play and now. */
export function levelBefore(f: number): number {
  return Math.min(level(f, count), ...history.map((h) => h[f]));
}

/** The family's level read now (its names read again). */
function levelNow(f: number): number { readFamily(f); return level(f, count); }

/** A find of `item` that the mod grants (a check's item it swaps in: a pick-up's, a look's, a piece's), Link at
 *  `before` of its family before it (left out: levelBefore): the item to grant, or null for none (the find counted
 *  already, or the family was whole, or a tier the game put in above it could not be taken back). Not of a family, or
 *  Progressive items off: the item itself. */
export function resolveFound(item: string, before?: number | "proxy"): string | null {
  const f = familyOf(item);
  if (!on || f < 0) return item;
  // A proxy pickup grants no native tier. Its first real grant can be
  // newer than the oldest sample in the three-second chest history.
  const now = levelNow(f);
  // A second, independent scripted find can arrive before settle() has
  // retired the chest. Count only the tier we can see it delivered. The
  // chest's own correction always supplies its explicit pre-open level.
  const chest = before === undefined && bagFamilies.has(f) ? opened.find(o => o.family === f) : undefined;
  const prior = before ?? (chest && FAMILIES[f][chest.before]?.some(name => count(name) > 0)
    ? chest.before + 1 : levelBefore(f));
  const was = prior === "proxy" ? now : prior;
  const fam = FAMILIES[f];
  const above = now > 0 ? fam[now - 1].find((n) => count(n) > 0) ?? fam[now - 1][0] : null;
  const fix = foundFix(f, was, now, above);
  const what = `progressive: ${item} found, ${fam[0][0]} family at ${was}, now ${now}`;
  if (fix.take) {
    let took = false;
    try { took = remove(fix.take); } catch (e) { log.warn(`${what}: ${fix.take} not taken back: ${e}`); }
    if (!took) { log.warn(`${what}: ${fix.take} came ahead of its turn and stays (not taken back): nothing more given`); return null; }
    readFamily(f);
    log.info(`${what}: ${fix.take} taken back (ahead of its turn)`);
    // A chest can supply the intended tier before the native upgrade.
    // Granting it again would trigger another progressive upgrade.
    if (fix.give && fam[was]?.some(name => count(name) > 0)) return null;
  }
  log.info(`${what}: ${fix.give ? `${fix.give} given` : "nothing more to give"}`);
  return fix.give;
}

/** The level a family is at for a find now (pickswap.ts keeps it at the take, for resolveFound). */
export function levelForFind(item: string): number | undefined {
  const f = familyOf(item);
  return f < 0 ? undefined : levelBefore(f);
}

/** A chest opened just now, in play: its flag read open where the last read in play or a scene had it shut, Link in
 *  its map's folder (a load's flags are not an opening). */
export function chestOpened(was: boolean | null, now: boolean, mode: string | null, map: string | null, folder: string): boolean {
  return was === false && now && (mode === "play" || mode === "movie") && !!map && (map === folder || map.startsWith(folder + "_"));
}

function watchChests(): void {
  let mode: string | null = null, map: string | null = null;
  try { const s = state(); mode = s.mode; map = s.map; } catch { /* (no game yet) */ }
  for (const c of chests) {
    const flag = c.flag;
    if (!flag) continue;
    if (mode !== "play" && mode !== "movie") { chestOpen.set(c.id, null); continue; }
    let now = false;
    try { now = flags.has(flag) && flags.get(flag) === 1; } catch { now = false; }
    if (chestOpened(chestOpen.get(c.id) ?? null, now, mode, map, c.folder)) onChecked({ id: c.id });
    chestOpen.set(c.id, now);
  }
}

// A loose stick or nut also supplies a bag. Only a checked chest with
// the replacement rule earns a fill, and only after the native add.
const waitingFills = new Map<number, { id: string; at: number }>();
function fillChest(id: string, family: number): void {
  const small = FAMILIES[family][0][0];
  const ammo = chestAmmo(small);
  if (!ammo || chestRules.get(id)?.give !== ammo[0]) return;
  waitingFills.set(family, {id, at: frame});
  checkFills();
}

function checkFills(): void {
  for (const [family, { id, at }] of waitingFills) {
    if (frame - at > WAIT_MAX) { waitingFills.delete(family); continue; }
    const small = FAMILIES[family][0][0];
    const [item, capacity] = chestAmmo(small)!;
    const count = held(item);
    if ((held(small) ?? 0) <= 0 || count === null || count <= 0) continue;
    waitingFills.delete(family);
    if (pendingBags.delete(family)) {
      readFamily(family);
      refreshBags = true;
    }
    if (count >= capacity) continue;
    void grantResolved(item, { count: capacity - count, key: bagFillKey(seed, small) }).then(
      r => log.info(`progressive: ${id} filled ${small}: ${r}`),
      e => log.warn(`progressive: ${id} could not fill ${small}: ${e}`));
  }
}

function onChecked(e: { id: string }): void {
  const id = e.id.includes("/") ? e.id.slice(e.id.lastIndexOf("/") + 1) : e.id;
  const c = chests.find((x) => x.id === id);
  if (!c || opened.some((o) => o.id === id)) return;
  const f = familyOf(c.item);
  if (f < 0) return;
  fillChest(id, f);
  if (!on) return;
  // A direct check after a pickup, without an intervening movie. The
  // chest still owes a tier even if the original pickup is in history.
  const bag = pendingBags.get(f);
  if (bag && (bag.sceneAt === null || bag.sceneAt === frame) && frame > bag.at &&
      FAMILIES[f][0].some(name => count(name) > 0)) {
    confirmTier(f, 1);
    pendingBags.delete(f);
    refreshBags = true;
  }
  // (the lowest of the last 3 s: the pouch may take the item a little before the chest's flag is set)
  // A second chest can open before the previous one's settling delay ends.
  const prior = opened.findIndex(o => o.family === f);
  if (prior >= 0) {
    const expected = opened[prior].before + 1;
    readFamily(f);
    if (FAMILIES[f][expected - 1]?.some(name => count(name) > 0)) {
      opened.splice(prior, 1);
      confirmTier(f, expected);
    }
  }
  const before = levelBefore(f);
  opened.push({ id, family: f, before, at: frame, sawScene: false });
  log.info(`progressive: ${c.item}'s chest ${id} opened, ${FAMILIES[f][0][0]} family at ${before}`);
}

// Samples older than a confirmed find cannot describe the next chest.
function confirmTier(f: number, tier: number): void {
  for (const sample of history) sample[f] = Math.max(sample[f], tier);
}

function settle(mode: string | null): void {
  if (!opened.length) return;
  for (let i = opened.length - 1; i >= 0; i--) {
    const o = opened[i];
    if (mode !== "play") o.sawScene = true;
    const over = frame - o.at > WAIT_MAX;
    if (!over && !((o.sawScene || frame - o.at > NO_SCENE) && inPlaySince >= AFTER)) continue;
    opened.splice(i, 1);
    if (over) { log.warn(`progressive: ${o.id}'s scene never ended: not checked`); continue; }
    const after = levelNow(o.family);
    if (after === o.before + 1) {
      confirmTier(o.family, after);
      log.info(`progressive: ${o.id} gave its tier (${FAMILIES[o.family][0][0]} family ${o.before} -> ${after})`);
      continue;
    }
    // (nothing of the family: the next granted; a tier above it, the chest's own item when its reward and the event's
    //  rule both missed (its map loaded before the rule): taken back, and the next granted)
    const c = chests.find((x) => x.id === o.id);
    const give = c ? resolveFound(c.item, o.before) : null;
    if (!give) continue;
    log.info(`progressive: ${o.id} gave ${after > o.before ? "a tier ahead of its turn" : "nothing new"} (${FAMILIES[o.family][0][0]} family ${o.before} -> ${after}): granting ${give}`);
    void grantResolved(give, { key: `progressive:${seed}:${o.id}` }).then((r) => {
      reportProgressive(give, o.id, r, text => notify(text, { key: "way2-progressive", seconds: 6 }));
    }, (err) => log.warn(`progressive: ${give} not granted: ${err}`));
  }
}

// (every family's names, read a few a frame: all at once, with the upgrade chests' flags read in the same frame, took
//  up to 3 ms on the willow-woods mod's PC, past the 5 ms a mod's update may take on a PC half as fast, 2026-12-07. A
//  round's reads stop for the frame once READ_MS is spent)
const NAMES: readonly string[] = FAMILIES.flatMap((f) => f.flatMap((tier) => [...tier]));
const READ_MS = 0.5;
let readAt = -1;          // (the next name of the round under way; -1: none)
let roundChanged = false;

function step(): void {
  frame++;
  if (waitingFills.size) checkFills();
  let mode: string | null = null;
  try { mode = state().mode; } catch { mode = null; }
  inPlaySince = mode === "play" ? inPlaySince + 1 : 0;
  // A granted item can appear in the pouch one frame after its notification.
  // Refresh before the next chest, even between the normal inventory scans.
  if (delivered.size) {
    for (const [family, tier] of delivered) {
      const visible = Math.min(tier, levelNow(family));
      const prior = opened.findIndex(o => o.family === family);
      // A separate script reward can arrive before the chest's delayed check.
      // Retire the check only if the chest's own lower tier is also present.
      if (prior >= 0) {
        const index = opened[prior].before;
        if (visible > index + 1 && FAMILIES[family][index]?.some(name => count(name) > 0)) {
          opened.splice(prior, 1);
        }
      }
      confirmTier(family, visible);
    }
    delivered.clear();
    for (const fn of listeners) { try { fn(); } catch (e) { log.warn(`progressive: ${e}`); } }
    refreshBags = true;
  }
  // "play" can persist before a movie or return in its middle. A pause
  // in the movie cannot prove that the player found a second bag.
  for (const [family, bag] of pendingBags) {
    const pickup = pickupFrames.get(family);
    if (pickup !== undefined && Math.abs(pickup - bag.at) <= 1 &&
        bag.sceneAt === null && !opened.some(o => o.family === family) && levelNow(family) === 1) {
      confirmTier(family, 1);
      pendingBags.delete(family);
      pickupFrames.delete(family);
      refreshBags = true;
      continue;
    }
    if (mode === "movie" && bag.sceneAt === null) bag.sceneAt = frame;
    if (mode !== "play") continue;
    const p = player.state()?.position, start = bag.position;
    const moved = p && start && Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 2;
    const left = state().map !== bag.map || (bag.sceneAt === null && moved);
    // Bound a missing event by the same timeout as a lost chest scene.
    // Never turn the timeout alone into a confirmed reward.
    if (!left && frame - bag.at <= WAIT_MAX) continue;
    if (left && !opened.some(o => o.family === family) && levelNow(family) === 1) confirmTier(family, 1);
    pendingBags.delete(family);
    refreshBags = true;
  }
  if (refreshBags) { refreshBags = false; apply(); }
  settle(mode);
  if (frame % 10 === 5) watchChests();   // (on frames of their own, not with a round's first reads)
  if (readAt < 0 && frame % EVERY === 0) { readAt = 0; roundChanged = false; }
  if (readAt < 0) return;
  const t0 = time.now();
  while (readAt < NAMES.length) {
    if (readName(NAMES[readAt++])) roundChanged = true;
    if (time.now() - t0 > READ_MS) break;
  }
  if (readAt < NAMES.length) return;   // (the rest in the next frames)
  readAt = -1;
  completedReads++;
  // (kept in play only: a get scene longer than HISTORY's rounds would push out what Link had before it)
  if (mode === "play") {
    history.push(levelsNow());
    if (history.length > HISTORY) history.shift();
  }
  if (roundChanged) {
    apply();
    log.info(`progressive: ${FAMILIES.map((f, i) => `${f[0][0].replace(/^Item_/, "")} ${level(i, count)}`).join(", ")}`);
    for (const fn of listeners) { try { fn(); } catch (e) { log.warn(`progressive: ${e}`); } }
  }
}

/** Track upgrade chests and event rewards for this seed. */
export function startProgressive(seedId: string, isOn: boolean, list: readonly UpgradeChest[]): void {
  on = isOn;
  seed = seedId;
  chests = list.filter(c => on ? familyOf(c.item) >= 0 : !!chestAmmo(c.item))
    .map((c) => ({ ...c, flag: chestFlag({ name: "chest", id: c.id }) }));   // (its open flag, worked out once)
  apply();   // (as for nothing held: the first round of reads, a few frames on, puts them as Link's items ask)
  checked.on(onChecked);
  save.loaded.on(() => waitingFills.clear());
  if (!on) {
    if (chests.length) {
      save.loaded.on(() => chestOpen.clear());
      update.on(() => {
        if (++frame % 10 === 5) watchChests();
        if (waitingFills.size) checkFills();
      });
    }
    return;
  }
  granted.on(e => {
    if (!e.currentSave || e.count <= 0) return;
    if (e.reason === "pickedUp" && !e.mod && state().mode === "play") {
      const family = pickupFamilies.get(pickupAmmo(e.item) ?? "");
      if (family !== undefined) pickupFrames.set(family, frame);
    }
    const f = familyOf(e.item);
    if (f < 0) return;
    if (e.reason === "putBack" && bagFamilies.has(f)) {
      pendingBags.set(f, bagOrigin());
      inPlaySince = 0;
    }
    if (e.reason === "event" && pendingBags.delete(f)) refreshBags = true;
    if (e.mod && e.reason === "script") delivered.set(f, Math.max(delivered.get(f) ?? 0, tierOf(e.item) + 1));
  });
  // (another save loaded: its own pouch; what was seen before is not its)
  save.loaded.on(() => {
    pendingBags.clear(); pickupFrames.clear(); delivered.clear(); refreshBags = false;
    history.length = 0; opened.length = 0; chestOpen.clear();
  });
  update.on(step);
  log.info(`progressive: on, ${chests.length} chests hold an upgrade`);
}

export function reportProgressive(give: string, id: string, r: string, say: (text: string) => void): void {
  log.info(`progressive: ${give} for ${id}: ${String(r)}`);
  if (r !== "given") return;
  try { say(`Got: ${itemWords(give)}`); } catch { /* (no HUD now) */ }
}
