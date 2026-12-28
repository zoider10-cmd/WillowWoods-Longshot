// Three of Willow Woods's quality-of-life settings (host/hos_main.c oot_pickup_qol, oot_infinite_ammo), ported from Way 1's
// src/qol.ts (willow-woods), through Longshot's mod API (by the MagicBeanDev team and
// Longshot's contributors):
// - Ammo pick-ups (rando_ammo_pickups): bombs, Deku Nuts, Deku Seeds, Deku Sticks and arrows picked up in the world
//   (lying there, or dropped by grass, pots and enemies). 1: at least 5 each. 2: the bag filled.
// - Rupees fill the wallet (rando_rupee_fill): a rupee picked up in the world fills the wallet.
// - Infinite ammo (rando_infinite_ammo): sticks, nuts, bombs, Bombchus, arrows and seeds are not used up: a count that
//   went down is made up again a moment later. Only what Link carries: a count of 0 is left.
// The game tells a mod each item that reaches the pouch (items.granted), by the name the game added it under: a
// pick-up's is its actor's (Obj_DekuNut, Obj_Rupee_Green), a chest's, a gift's or a shop's the item's (Item_DekuNut),
// which is how Willow Woods told them apart too. What a mod gives comes back with that mod's id on it (`mod`), and is
// passed over for pickup bonuses. A bag awarded as a prize can itself be a mod grant.
// In a boss dream (dream.ts) all three stand still, as the seed's modules do, though they would fill only the lent bag:
// Longshot gives a grant again when a save made before it is loaded, and keeps ammunition with no room waiting, so what
// was given to the dream's bag would come into Link's own after it (items.grant's doc).
// Way 1 read the settings from its seed mod's data/qol.json; here they are the seed's fixed settings (fixed.ts
// cutSettings: not logic settings, the seed maker reads none of them), started with the seed in force (main.ts
// startDoor). Permissions: items.read (granted, held), items.grant (remove and pending too), state.read (player.state,
// game.after, flags, saveWriting) and storage (save.loaded, the save's record), all held already.

import { after, flags, saveWriting, state } from "longshot/game";
import { grant, held, pending, remove } from "longshot/items";
import player from "longshot/player";
import { profile, save } from "longshot/storage";
import log from "longshot/log";
import { BLUE, bagAmmo } from "./bagless.ts";
import { MOD_ID } from "./fixed.ts";
import { minigameNow } from "./goto.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";
import { roundOn, roundTold } from "./wheel.ts";

export interface Ammo { ammoPickups: number; rupeeFill: boolean; infiniteAmmo: boolean }

/** A pick-up's name (its start; a bomb's whole name, so a Bombchu's pick-up is not one) and what it adds to. */
export const PICKUPS: readonly (readonly [string, string])[] = [
  ["Obj_Bomb", "Item_Bomb"], ["Obj_DekuNut", "Item_DekuNut"], ["Obj_DekuSeed", "Item_DekuSeed"],
  ["Obj_DekuStick", "Item_DekuStick"], ["Obj_ArrowBundle_", "Item_Arrow_Normal"],
];
/** What Infinite ammo keeps. */
export const KEPT = ["Item_Bomb", "Item_Arrow_Normal", "Item_DekuSeed", "Item_DekuStick", "Item_DekuNut", "Item_Bombchu"] as const;
const RUPEE = "Obj_Rupee_Green";   // (what the wallet counts: one rupee)
const RUPEE_START = "Obj_Rupee_";  // (a world rupee's pick-up, any colour; a gift's is Item_Rupee_*)
const FILL = 99;         // (more than any bag holds: the game keeps what the bag holds and no more)
const OPEN_MOST = 40;    // (one kind's asks not answered yet: Longshot refuses a mod's 257th, and three refusals stop the mod)
const LOOK_EVERY = 15;   // (game frames between two looks at the counts: a quarter of a second at 60)
const FILL_AFTER = 0.3;  // (seconds of play from a rupee's pick-up to the wallet's fill)
// Way 1's oot_fill_note: earned bags can arrive empty. Wait for the game's own fill
// before measuring the shortfall. A first bag supplied alongside ammo is not a prize.
const BAG_PRIZES = new Map<string, [string, number]>([
  ["Item_StickBag_Small", ["Item_DekuStick", 10]], ["Item_StickBag_Medium", ["Item_DekuStick", 20]],
  ["Item_StickBag_Large", ["Item_DekuStick", 30]], ["Item_NutBag_Small", ["Item_DekuNut", 20]],
  ["Item_NutBag_Medium", ["Item_DekuNut", 30]], ["Item_NutBag_Large", ["Item_DekuNut", 40]],
]);

/** The bags of each ammunition and what they hold: the game keeps what the largest one Link has holds (Longshot's
 *  travel.rs AMMO_BAGS, seen in the game). */
const BAGS: Readonly<Record<string, readonly (readonly [string, number])[]>> = {
  Item_DekuStick: [["Item_StickBag_Large", 30], ["Item_StickBag_Medium", 20], ["Item_StickBag_Small", 10]],
  Item_DekuNut: [["Item_NutBag_Large", 40], ["Item_NutBag_Medium", 30], ["Item_NutBag_Small", 20]],
  Item_Bomb: [["Item_BombBag_Large", 40], ["Item_BombBag_Medium", 30], ["Item_BombBag_Small", 20]],
  Item_DekuSeed: [["Item_BulletBag_Large", 50], ["Item_BulletBag_Medium", 40], ["Item_BulletBag_Small", 30]],
  Item_Arrow_Normal: [["Item_Quiver_Large", 50], ["Item_Quiver_Medium", 40], ["Item_Quiver_Small", 30]],
};
/** How many more of `ammo` its bag has room for; null: not known (no bag of it seen, or more held than it holds). */
export function bagRoom(ammo: string, held: (item: string) => number | null): number | null {
  const most = BAGS[ammo]?.find(([bag]) => (held(bag) ?? 0) > 0)?.[1], have = held(ammo);
  return most === undefined || have === null || have > most ? null : most - have;
}

/** Whether Link has ammunition that needs a bag he lacks: every size of it read, and none there. Nuts and sticks bring their
 *  first bag, and Bombchus need none. */
export function noBagFor(ammo: string, held: (item: string) => number | null): boolean {
  return ammo !== "Item_DekuNut" && ammo !== "Item_DekuStick" && !!BAGS[ammo]?.every(([bag]) => held(bag) === 0);
}
/** What is given now for a place's `item`: itself, or the blue rupee for ammunition Link has no bag for (bagless.ts). Every
 *  grant of a place's item asks it: pickswap.ts, swaps.ts, pedestal.ts (bug 1258). */
export function givable(item: string): string {
  const ammo = bagAmmo(item);
  try { return ammo && noBagFor(ammo, held) ? BLUE : item; } catch { return item; }
}
/** The ammunition in a bundle a seed gives (Item_BombBundle_Small, TBox_ArrowBundle_Large), or null. */
export function bundleOf(item: string): string | null {
  const kind = /^(?:Item|Obj|TBox)_(Bomb|Bombchu|Arrow|DekuSeed|DekuNut|DekuStick)Bundle/.exec(item)?.[1];
  return kind ? kind === "Arrow" ? "Item_Arrow_Normal" : "Item_" + kind : null;
}

/** Only these two first bags hang in the chest scene. Their ammunition
 * creates the native Small bag and has a working pickup scene. */
export function chestAmmo(bag: string): readonly [string, number] | undefined {
  return bag === "Item_StickBag_Small" || bag === "Item_NutBag_Small" ? BAG_PRIZES.get(bag) : undefined;
}

/** The settings, from the rows as they are now (fixed.ts liveSettings): a mode other than 1 or 2 is off. */
export function ammoWanted(settings: Readonly<Record<string, number | string>>): Ammo {
  const mode = Number(settings.rando_ammo_pickups ?? 0);
  return {
    ammoPickups: mode === 1 || mode === 2 ? mode : 0,
    rupeeFill: Number(settings.rando_rupee_fill ?? 0) === 1,
    infiniteAmmo: Number(settings.rando_infinite_ammo ?? 0) === 1,
  };
}

/** The ammunition a world pick-up of this name adds to, or null. */
export function pickupAmmo(name: string): string | null {
  for (const [start, item] of PICKUPS) {
    if (start === "Obj_Bomb" ? name === start : name.startsWith(start)) return item;
  }
  return null;
}

/** How many more to give for a pick-up of `count` (mode 1: at least 5 each; mode 2: the bag filled), 0 for none. */
export function pickupExtra(mode: number, count: number): number {
  if (mode === 1) return Math.max(0, 5 - count);
  return mode === 2 ? FILL : 0;
}

/** Infinite ammo's look: what to give back ({item: how many}) and the counts to remember. A count that went down
 * since the last look, Link having had some, is made up; one never seen above 0 is left; while a give is on its way
 * (`waiting`) the item is not looked at. */
export function ammoBack(seen: Readonly<Record<string, number>>, now: Readonly<Record<string, number | null>>,
                         waiting: ReadonlySet<string>): { give: Record<string, number>; seen: Record<string, number> } {
  const give: Record<string, number> = {}, next: Record<string, number> = { ...seen };
  for (const item of KEPT) {
    const n = now[item];
    if (n === null || n === undefined || waiting.has(item)) continue;
    const was = seen[item] ?? -1;
    if (was > 0 && n < was) give[item] = was - n;   // (remembered as it was: the give brings it back)
    else next[item] = n;
  }
  return { give, seen: next };
}

/** What Pile asks of the game. */
export interface PileIO {
  /** how many of the mod's gifts wait */
  waiting(): number;
  /** one taken from Link (false: not now) */
  take(item: string): boolean;
  /** "yes": Link is free. "back": he looks at a shop's shelves, so nothing may be missing from his bag. "no": his bag is
   *  let be (a scene, a menu, a load; a minigame, which may have lent him what he holds). */
  may(): "yes" | "back" | "no";
  /** the save's own record of what is missing from its bag */
  keep(v: PileKept): void;
  kept(): unknown;
  /** the slot played, by which the gifts are counted */
  slot(): string;
  /** how many gifts were asked, kept outside the saves, and how many of them came, in the save (GIFTS_KEY) */
  gifts(): { asked: unknown; done: unknown };
  keepGifts(asked: Gifts, done: Gifts): void;
}
/** Numbers of gifts by "slot:ammunition". */
export type Gifts = Record<string, number>;
export interface PileKept { owed: Record<string, number>; rest: Record<string, number> }

/** What the settings act through: the game's own by default. A test gives its own: the fake game's play is held by
 *  the entry until a seed is in force (its grants never given, its game time standing still). */
export interface AmmoIO {
  grant(item: string, count: number, key?: string): Promise<unknown>;
  held(item: string): number | null;
  /** The wallet now (null outside play, or on a build without the wallet's size). */
  wallet(): { rupees: number; max: number } | null;
  /** `fn` after `seconds` of play. */
  later(seconds: number, fn: () => void): void;
  /** "yes": in play; "scene": what he holds may change hands; "no": a menu or a load (infinite ammo's look; left out: "yes"). */
  own?(): "yes" | "no" | "scene";
  /** The map, whether a game that lends Link what he holds is played in it, and is told to be on (left out: none is). */
  round?(): { map: string | null; lends: boolean; on: boolean };
  /** For the pile a load brings back (Pile; left out: it is let be). */
  pile?: PileIO;
}
export const GAME_IO: AmmoIO = {
  grant: (item, count, key) => grant(item, key ? { count, key } : { count }),
  held,
  wallet: () => {
    const s = player.state();
    return s && s.maxRupees !== null && s.rupees !== null ? { rupees: s.rupees, max: s.maxRupees } : null;
  },
  later: (seconds, fn) => { after(seconds, fn); },
  own: () => {
    const s = state();
    return s.mode === "movie" ? "scene" : s.mode === "play" && !s.loading ? "yes" : "no";
  },
  round: () => roundTold(),   // (the games that lend; the others are played with his own: minigameNow)
  pile: {
    waiting: pending,
    take: (item) => remove(item),
    may: () => {
      const s = state();
      // (whoever he talks to, a vendor or a shop's keeper, does so in an event: "movie", as shopsales.ts reads it)
      if (s.mode !== "play" || s.loading || minigameNow() || roundOn()) return "no";
      return flags.has(BROWSING) && !!flags.get(BROWSING) ? "back" : "yes";
    },
    keep: (v) => { try { keepRecord(PILE_KEY, v); } catch (e) { log.warn(`qol: what the bag misses is not kept: ${e}`); } },
    kept: () => { try { return recordOf(PILE_KEY); } catch { return undefined; } },
    slot: () => String(save.slot()),
    gifts: () => { try { return { asked: profile.get(GIFTS_KEY), done: recordOf(GIFTS_KEY) }; } catch { return { asked: null, done: null }; } },
    keepGifts: (asked, done) => { try { profile.set(GIFTS_KEY, asked); keepRecord(GIFTS_KEY, done); } catch (e) { log.warn(`qol: the gifts are not counted: ${e}`); } },
  },
};

/** On while a shop's shelves are up to choose from (buydrive.ts) */
const BROWSING = "UI_IsShopRecoveryNotice";
/** The save's record of what Pile had taken from the bag when it was saved. */
export const PILE_KEY = "ammoOwed";
/** The gifts asked and those that came: a load takes back the second, not the first, so the rest are those that wait. */
export const GIFTS_KEY = "ammoGifts";
const PILE_MOST = 10;     // (so few waiting gifts are let be: they hold a seed's item up some frames at most)
const PILE_STILL = 32;    // (frames of play with none of them given: they have no room. Longshot itself waits 30 after a load)
const PILE_AGAIN = 300;   // (frames until Longshot tries a gift again that had no room)
const PILE_QUIET = PILE_AGAIN + 30;
const PILE_TAKE = 2;      // (one kind's most taken and not yet back)
const PILE_LEAVE = 4;     // (never taken from a bag with so few or fewer: a take shows a frame or two late)
const PILE_USED = 60;     // (frames a kind is let be after Link used some)
const PILE_SAVING = 120;  // (frames nothing is taken after a save was asked: the file's bag and its record must agree)
const PILE_SETTLE = 4;    // (frames until a take or a gift shows in the count, and is told, for certain)

/** The gifts of ours a loaded save brings back (bug 834, the owner's choice of 2026-12-24): Longshot gives every one
 *  since the last save again, and with a full bag they wait, tried again one a frame, in front of a seed's items; past
 *  some 300 those never come. Nothing takes a waiting gift back, so room is made: one of the ammunition is taken from
 *  the bag, which the next gift puts back, until none waits; only of a kind of which one waits. The count shows one or
 *  two fewer meanwhile, some 5 to 10 seconds of play (Longshot takes and gives nothing in a scene or a menu: one opened
 *  meanwhile shows the count as it is then). What was taken and not put back is given back at the end, and is written in
 *  the save, so that one made meanwhile is not short for good. */
class Pile {
  /** Taken from Link and not back yet, by ammunition: he is counted as holding it. */
  private owed = new Map<string, number>();
  /** A seed's own gifts that came into the room made for ours: still to come, as the bag gets room. */
  private rest = new Map<string, number>();
  /** The kinds one of our gifts came of. */
  private readonly proven = new Set<string>();
  /** How many each of the seed's own gifts gave the first time, by its key: one given again may find room for less. */
  private readonly sizes = new Map<string, number>();
  private armed = false; private busy = false; private away = false;
  private last = -1; private still = 0; private quiet = 0; private age = 0; private saving = 0;
  private whole = new Map<string, number>(); private used = new Map<string, number>();
  /** Frames the count of a kind has shown less room than is owed, with none taken and none come meanwhile. */
  private readonly odd = new Map<string, number>();
  private ending = 0;
  private written = "";
  private asked: Gifts = {}; private done: Gifts = {};
  constructor(private readonly io: AmmoIO, private readonly onWay: (item: string) => boolean,
              private readonly ask: (item: string, count: number) => void) {}
  /** A save was loaded: its bag is its own, and so is what it misses. */
  loaded(): void {
    this.stop();
    this.armed = true; this.age = 0; this.saving = 0;
    const kept = this.io.pile?.kept() as Partial<PileKept> | null | undefined;
    const read = (v: unknown): Map<string, number> => new Map(Object.entries((v ?? {}) as Record<string, number>).filter(([k, n]) => (KEPT as readonly string[]).includes(k) && n > 0));
    this.owed = read(kept?.owed); this.rest = read(kept?.rest);
    this.written = this.text();
    const g = this.io.pile?.gifts();
    this.asked = { ...(g?.asked as Gifts | null | undefined) }; this.done = { ...(g?.done as Gifts | null | undefined) };
    // (a save from another profile, or a copied one: more came than were ever asked here)
    for (const [k, n] of Object.entries(this.done)) this.asked[k] = Math.max(n, this.asked[k] ?? 0);
  }
  private stop(): void {
    this.owed.clear(); this.proven.clear(); this.whole.clear(); this.used.clear(); this.odd.clear();
    this.busy = false; this.away = false; this.last = -1; this.still = 0; this.ending = 0;
  }
  /** How many of our gifts of this kind wait, by the record. */
  private waits(item: string): number {
    const k = this.io.pile!.slot() + ":" + item;
    return Math.max(0, (this.asked[k] ?? 0) - (this.done[k] ?? 0));
  }
  /** A gift of ours is asked. */
  asks(item: string): void {
    if (!this.io.pile || !(KEPT as readonly string[]).includes(item)) return;
    const k = this.io.pile.slot() + ":" + item;
    this.asked[k] = (this.asked[k] ?? 0) + 1;
    this.io.pile.keepGifts(this.asked, this.done);
  }
  /** `n` of them came, or will not come. */
  over(item: string, n = 1): void {
    if (!this.io.pile || !(n = Math.min(n, this.waits(item)))) return;
    const k = this.io.pile.slot() + ":" + item;
    this.done[k] = (this.done[k] ?? 0) + n;
    this.io.pile.keepGifts(this.asked, this.done);
  }
  /** Far more wait than were counted: asked by a build that kept no count (before bug 834's cure), or the count was not on
   *  the disk yet when the game stopped (bug 907). Of which kind is not known, but a gift waits for room alone: so the rest
   *  is counted for each kind whose bag is full. A kind of which none comes is let be after some seconds, as any other, and
   *  a seed's own gift among them is still to come (`came`). (Bombchus have no bag we know the size of: not counted.) */
  private uncounted(waiting: number): void {
    const more = waiting - KEPT.reduce((n, item) => n + this.waits(item), 0);
    if (more <= PILE_MOST) return;
    for (const item of KEPT) if (bagRoom(item, this.io.held) === 0) {
      const k = this.io.pile!.slot() + ":" + item;
      this.asked[k] = Math.max(this.asked[k] ?? 0, this.done[k] ?? 0) + more;
    }
    this.io.pile!.keepGifts(this.asked, this.done);
  }
  private text(): string { return JSON.stringify([[...this.owed].filter(([, n]) => n > 0), [...this.rest].filter(([, n]) => n > 0)]); }
  private write(): void {
    const text = this.text();
    if (text === this.written) return;
    this.written = text;
    const [owed, rest] = JSON.parse(text) as [[string, number][], [string, number][]];
    this.io.pile!.keep({ owed: Object.fromEntries(owed), rest: Object.fromEntries(rest) });
  }
  /** What he holds with what is on its way back to him, never more than his bag holds: no step of ours is a shot. */
  held(item: string): number | null {
    const h = this.io.held(item), owed = this.owed.get(item) ?? 0;
    return h === null || !owed ? h : h + Math.min(owed, bagRoom(item, this.io.held) ?? owed);
  }
  /** How many to ask for a new gift of `count`: none while waiting ones of its kind come and give it, or with what was
   *  taken for nothing where none does. */
  instead(item: string, count: number): number {
    if (!this.busy || !this.owed.has(item)) return count;
    const owed = this.owed.get(item)!;
    if (this.proven.has(item)) { this.owed.set(item, Math.max(owed, Math.min(owed + count, bagRoom(item, this.io.held) ?? owed + count))); return 0; }
    this.owed.delete(item);
    return count + owed;
  }
  /** One of the mod's gifts came: ours (no key), or the seed's own. */
  came(item: string, count: number, key: string | null): void {
    if (!(KEPT as readonly string[]).includes(item)) return;
    const size = key ? Math.max(count, this.sizes.get(key) ?? 0) : count;
    if (key) this.sizes.set(key, size);
    else this.over(item);
    const owed = this.owed.get(item) ?? 0;
    // (in a minigame it may have gone into a lent bag, and what was taken from his own is still missing)
    if (this.away || !this.owed.has(item)) return;
    this.owed.set(item, Math.max(0, owed - count)); this.odd.delete(item);
    // (into the room made for ours: it put back what was taken, and is itself still to come)
    if (key) { if (owed > 0) this.rest.set(item, (this.rest.get(item) ?? 0) + size - Math.max(0, count - owed)); return; }
    this.proven.add(item);
    this.quiet = 0;
  }
  /** The game was asked for a save: the bag stays as it is while it is written. */
  saves(): void { this.saving = PILE_SAVING; }
  /** Whether the bag shows the room of all that is owed. Where it has less for a while, he got it otherwise. */
  private even(item: string): boolean {
    const owed = this.owed.get(item) ?? 0, room = bagRoom(item, this.io.held) ?? owed;
    const odd = room < owed ? (this.odd.get(item) ?? 0) + 1 : 0;
    this.odd.set(item, odd);
    if (odd > PILE_SETTLE) this.owed.set(item, room);
    return odd === 0 || odd > PILE_SETTLE;
  }
  /** Everything taken is given back. */
  private giveBack(): void {
    const back = [...this.owed];
    this.stop();
    for (const [item, owed] of back) if (owed > 0) this.ask(item, owed);
  }
  step(on: boolean): void {
    if (!this.io.pile || !((on && this.armed) || this.busy || this.owed.size || this.rest.size)) return;
    this.work(on, this.io.pile);
    this.write();
  }
  private work(on: boolean, g: PileIO): void {
    const may = g.may();
    if (this.saving > 0) this.saving--;
    this.away = may === "no";
    // (not begun until play has gone on for a while after it)
    if (this.away) { this.still = 0; this.last = -1; return; }
    this.age++;
    const uneven = new Set([...this.owed.keys()].filter((item) => !this.even(item)));
    if (!on || may === "back") { if (this.owed.size && !uneven.size) this.giveBack(); this.still = 0; if (!on) this.armed = false; }
    if (may === "yes" && !this.busy) this.payRest();
    if (!on || may === "back") return;
    const waiting = this.armed || this.owed.size ? g.waiting() : 0;
    let known: readonly string[] = KEPT.filter((item) => this.waits(item) > 0);
    if (!this.busy) {
      // (none waits, or so few that they are let be: a save made while room was being made is put right)
      if (waiting <= PILE_MOST) {
        if (this.owed.size && !uneven.size) this.giveBack();
        if (waiting === 0) for (const item of known) this.over(item, Infinity);
        if (waiting === 0 || this.age > 2 * PILE_AGAIN) this.armed = false;
        return;
      }
      if (!this.armed) return;
      this.still = waiting === this.last ? this.still + 1 : 0;
      this.last = waiting;
      // (all of them tried already and none due again yet: his bag is let be until then)
      if (this.still < PILE_STILL || (waiting < this.age && this.age < PILE_AGAIN - 5)) return;
      this.busy = true; this.quiet = 0;
      this.uncounted(waiting);
      known = KEPT.filter((item) => this.waits(item) > 0);
      for (const item of known) if (!this.owed.has(item) && (this.io.held(item) ?? 0) > PILE_LEAVE) this.owed.set(item, 0);
      log.info(`qol: ${waiting} gifts of before the load wait for room: it is made (${known.join(", ")})`);
    }
    if (waiting === 0 || !known.length || ++this.quiet > PILE_QUIET) {
      // (the last gift may have come and not be told yet)
      if (++this.ending <= PILE_SETTLE || uneven.size) return;
      // (counted, but with room for it all the while none came: there is none)
      for (const item of known) if (waiting === 0 || (this.owed.get(item) && !this.proven.has(item))) this.over(item, Infinity);
      if (waiting === 0 || !known.some((item) => this.waits(item))) this.armed = false;
      log.info(`qol: ${waiting} gifts wait still`);
      this.giveBack();
      return;
    }
    this.ending = 0;
    for (const [item, owed] of this.owed) {
      if (!known.includes(item)) {   // (none of this kind waits any more: it is whole again, whatever else waits)
        if (uneven.has(item)) continue;
        this.owed.delete(item);
        if (owed > 0) this.ask(item, owed);
        continue;
      }
      const h = this.io.held(item) ?? 0, all = this.held(item) ?? 0;
      if (all < (this.whole.get(item) ?? 0)) this.used.set(item, this.age);
      this.whole.set(item, all);
      if (this.saving || owed >= (this.proven.has(item) ? PILE_TAKE : 1) || h <= PILE_LEAVE || (bagRoom(item, this.io.held) ?? 0) > 1) continue;
      if (this.age - (this.used.get(item) ?? -PILE_USED) < PILE_USED) continue;
      let took = false;
      try { took = g.take(item); } catch (e) { log.warn(`qol: ${item}: no room made: ${e}`); }
      if (took) { this.owed.set(item, owed + 1); this.odd.delete(item); }
    }
  }
  private payRest(): void {
    for (const [item, rest] of this.rest) {
      const n = Math.min(rest, bagRoom(item, this.io.held) ?? rest);
      if (n <= 0 || this.onWay(item)) continue;
      if (rest > n) this.rest.set(item, rest - n); else this.rest.delete(item);
      this.ask(item, n);
    }
  }
}

let started = false;

/** The grant key of a bag's own fill: once a save and tier. */
export function bagFillKey(seed: string, bag: string): string {
  return "bag-fill:" + seed + ":" + bag;
}

/** Starts the settings, each working while `now` says it is on: they change during a game. Once a session (its
 *  listeners are not added twice). */
export function startAmmo(now: () => Ammo, seed: string, io: AmmoIO = GAME_IO): void {
  if (started) return;
  started = true;
  const q = now(), mode = q.ammoPickups;
  log.info(`qol: ammo pick-ups ${mode === 1 ? "5 each" : mode === 2 ? "fill the bag" : "as the game has them"}, rupees ${q.rupeeFill ? "fill the wallet" : "as they are"}, infinite ammo ${q.infiniteAmmo ? "on" : "off"}`);
  let seen: Record<string, number> = {};
  const waiting = new Set<string>();
  let frames = 0;
  let load = 0;
  let filling = false;   // (a wallet's fill on its way)
  const give = (item: string, count: number, why: string, key?: string, done?: () => void): void => {
    if (!key && (count = pile.instead(item, count)) === 0) { done?.(); return; }
    waiting.add(item);
    const from = load;
    if (!key) pile.asks(item);
    const lost = (): void => { if (!key && from === load) pile.over(item); };
    io.grant(item, count, key).then(
      (result) => { waiting.delete(item); done?.(); if (result === "dropped") lost(); if (result === "dropped") log.warn(`qol: ${why}: ${item} x${count} dropped`); },
      (e) => { waiting.delete(item); done?.(); lost(); log.warn(`qol: ${why}: ${item} x${count} not given: ${e}`); },
    );
  };
  const pile = new Pile(io, (item) => waiting.has(item), (item, count) => give(item, count, "taken to make room"));
  // The pick-ups' gifts not answered yet, by ammunition. With no room in the bag Longshot keeps a gift waiting, in the
  // save too, and some 300 hold a seed's own items up (bug 834): so none is asked with the bag full. This is for a bag
  // we cannot tell.
  const open = new Map<string, number>();
  const pending = new Map<string, number>();
  // (a wallet's fill on its way is the save's that asked it: forgotten here, and turned away when its moment comes)
  seedLoaded.on(() => { load++; pending.clear(); filling = false; });
  seedGranted.on((e) => {
    const bag = BAG_PRIZES.get(e.item);
    if (!bag || !e.currentSave || e.count <= 0) return;
    if (e.mod === null) {
      if (e.reason !== "pickedUp" && e.reason !== "event" && e.reason !== "bought") return;
    } else if (e.mod !== MOD_ID || e.key?.startsWith("holder:") || e.key?.startsWith("start:")) return;
    const [item, capacity] = bag;
    if ((pending.get(item) ?? 0) >= capacity) return;
    pending.set(item, capacity);
    const from = load;
    io.later(0.2, () => {
      if (from !== load || pending.get(item) !== capacity) return;
      pending.delete(item);
      if ((io.held(e.item) ?? 0) <= 0) return;
      const count = io.held(item);
      if (count === null || count < 0 || count >= capacity) return;
      // The game's grant queue can replay an unsaved bag on reload. Its fill belongs
      // to the same save and can only be awarded once per tier.
      give(item, capacity - count, "bag prize", bagFillKey(seed, e.item));
    });
  });
  seedGranted.on((e) => {
    if (!e.currentSave || e.mod !== null || e.count <= 0) return;
    const { ammoPickups: mode, rupeeFill } = now();
    const ammo = mode ? pickupAmmo(e.item) : null;
    if (ammo) {
      const extra = pickupExtra(mode, e.count);
      if (extra <= 0) return;
      const from = load;
      const bonus = () => {
        const n = open.get(ammo) ?? 0;
        if (n >= OPEN_MOST) return;
        log.info(`qol: pick-up ${e.item} x${e.count}: ${mode === 1 ? `${extra} more requested` : "bag fill requested"}`);
        open.set(ammo, n + 1);
        give(ammo, extra, "ammo pick-ups", undefined, () => { open.set(ammo, (open.get(ammo) ?? 1) - 1); });
      };
      // The first pickup can arrive before the pouch reflects the item. Recheck
      // once, still requiring ammo held so a missed pickup cannot create a bag.
      // So too when this pick-up, or two at once, may have filled the bag.
      const whole = (item: string): number | null => pile.held(item);
      const room = bagRoom(ammo, whole);
      if ((io.held(ammo) ?? 0) > 0 && (room === null || room > e.count + 4)) bonus();
      else io.later(0.2, () => {
        if (from === load && (io.held(ammo) ?? 0) > 0 && bagRoom(ammo, whole) !== 0) bonus();
      });
    } else if (rupeeFill && e.item.startsWith(RUPEE_START) && !filling) {
      // (a moment later: set at the event, the game's own add of the pick-up was written over it, Way 1's test copy
      // 2026-12-06: 5 rupees, a red one picked up, "filled", and 25 in the wallet)
      filling = true;
      const what = e.item, from = load;
      io.later(FILL_AFTER, () => {
        if (from !== load) return;   // (another save was loaded meanwhile: its wallet is not this pick-up's to fill)
        filling = false;
        const w = io.wallet();
        if (w && w.rupees < w.max) {
          // (given as green rupees, the game's own add: a count set by player.set was undone when the mod was loaded
          // again, Way 1's test copy 2026-12-06: 500 back to 26)
          log.info(`qol: rupee pick-up ${what}: wallet fill requested (${w.rupees} -> ${w.max})`);
          io.grant(RUPEE, w.max - w.rupees).then(r => { if (r === "dropped") log.warn("qol: wallet fill dropped"); }).catch((err) => log.warn(`qol: the wallet's fill not given: ${err}`));
        }
      });
    }
  });
  seedLoaded.on(() => { seen = {}; waiting.clear(); });   // (another save's counts are its own)
  let visit: string | null = null, said = false;   // (the map, and whether a round was told of in this visit)
  let lends = false;   // (the counts are of a map whose game lends)
  seedUpdate.on(() => {
    // (by frames, not Way 1's real time: the same look in a fake game's quick frames as in the game's)
    if (++frames < LOOK_EVERY) return;
    frames = 0;
    if (!now().infiniteAmmo) { seen = {}; return; }   // (turned on later: what was used until then stays used)
    // (bug 944: what a minigame lends is not his, and its going back is no use of it: a scene lends it and takes it back, so
    //  where one is played, or was at the last look, the counts are forgotten in every scene, and in a round told to be on:
    //  there, what was used in the last quarter of a second before a scene stays used. In any other map a scene lends
    //  nothing: the last stick on a torch or arrow at an eye that starts one is given back after it.)
    const own = io.own?.() ?? "yes", round = io.round?.();
    if (round && round.map !== visit) { visit = round.map; said = false; }
    if (round?.on && !said) { said = true; log.info(`qol: infinite ammo waits: a minigame's round is on in ${visit}`); }
    if (round?.on || (own === "scene" && (lends || round?.lends))) { seen = {}; return; }
    if (own !== "yes") return;
    lends = !!round?.lends;
    const counts: Record<string, number | null> = {};
    for (const item of KEPT) counts[item] = pile.held(item);
    const r = ammoBack(seen, counts, waiting);
    seen = r.seen;
    for (const [item, count] of Object.entries(r.give)) {
      log.info(`qol: infinite ammo: ${item} ${seen[item]} -> ${counts[item]}, ${count} requested`);
      give(item, count, "infinite ammo");
    }
  });
  // (after the look, so what the pile takes is counted as his from the same frame on)
  seedLoaded.on(() => pile.loaded());
  seedGranted.on((e) => { if (e.currentSave && e.mod === MOD_ID && e.count > 0) pile.came(e.item, e.count, e.key ?? null); });
  saveWriting.on(() => pile.saves());
  seedUpdate.on(() => { const q = now(); pile.step(q.ammoPickups > 0 || q.infiniteAmmo); });
}
