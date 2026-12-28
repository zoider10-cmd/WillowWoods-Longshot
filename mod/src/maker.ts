// The seed maker as the mod calls it, in its worker. The real one is makeSeed() of branch `pipeline` (the TS port of
// rando_seed.py: rules, place, after-place); until it lands, a stand-in with the same shape lets the hand-over,
// chests, gifts and flags be built and tried. Pure: no Longshot import.
//
// The boundary (what the mod needs of makeSeed): every check's item by its spot hash, 16 hex digits, as place() and
// after_place give `gives` (a chest by its placement id, a gift by giftHash(key)). The mod splits that into chests and
// gifts itself (main.ts) from what it read in the game.

import { giftHash } from "./gifts.ts";
import type { SeedWords } from "./texts.ts";
import type { SeedShops } from "./shops.ts";

/** A placement with a drop as read in the game: its id, actor and the item it holds there. */
export interface ChestFact { readonly id: string; readonly actor: string; readonly item: string }

import { NEW_PLACEMENT } from "./fixed.ts";
export { NEW_PLACEMENT };

export function workerFile(placement: number): string {
  if (placement !== NEW_PLACEMENT) throw new Error(
    "Unsupported placement " + placement + ". Choose a new seed for placement " + NEW_PLACEMENT + ".");
  return "src/worker.ts";
}

export interface SeedRequest {
  readonly seed: number;
  readonly settings: Readonly<Record<string, number | string>>;
  /** required for real seeds, optional for stand-ins */
  readonly placement?: number;
  readonly chests: readonly ChestFact[];
  /** tests only: the test pins, a Gold Skulltula's or lying piece's hash and its item over the seed's (drops.ts dropsOf) */
  readonly dropPins?: readonly (readonly [string, string])[];
  readonly gifts: readonly { readonly key: string; readonly item: string }[];
}
import type { RaceInfo } from "./race.ts";
import type { DoorsSeed } from "./doors.ts";
import type { DropsFacts } from "./drops.ts";
import type { PotsFacts } from "./pots.ts";
import type { KeysPlan } from "./keys.ts";

export interface SeedResult {
  readonly giftIds?: readonly (readonly [string, string])[];
  readonly maker: string;
  /** spot hash -> item, for every spot the seed changed or kept (a spot left out keeps its item) */
  readonly gives: readonly (readonly [string, string])[];
  /** Exclude checks (the Excluded checks switches, fixed.ts EXCLUDE_ROWS): the spots' ids that took effect
   *  (each holds only rupees or ammo the logic does not count on), and each id left out with its reason */
  readonly excluded?: { readonly took: readonly string[]; readonly ignored: readonly (readonly [string, string])[] };
  /** what the maker wants said (an arrangement's tries, a stand-in's warning) */
  readonly notes: readonly string[];
  /** the real maker's: the chests it changed or kept, [file, id, item, own item, the actor it becomes?] (from its world,
   *  not read in the game; the actor with Chest size matches contents only, when its size changes: chestsize.ts) */
  readonly chests?: readonly (readonly [string, string, string, string, string?])[];
  /** the real maker's: the gifts' items by key */
  readonly gifts?: readonly (readonly [string, string])[];
  readonly ms?: Readonly<Record<string, number>>;
  /** the real maker's: the Master Sword's pedestal's item, its name as the pool has it (Shuffle the Master Sword:
   *  given at the first trip through time, pedestal.ts) */
  readonly pedestal?: string;
  readonly lessonSafe?: readonly string[];
  /** the real maker's (stage D, Great Fairy prices): each fountain's flow and its price, only those that differ from the
   *  game's (none: the field left out) */
  readonly fairyPrices?: readonly (readonly [string, number])[];
  /** the real maker's: the starting items, [name, its ammo or null, the ammo's count] */
  readonly start?: readonly (readonly [string, string | null, number])[];
  /** the real maker's: Dampe's race when its prize chest takes part (Shuffle Dampe's Hookshot), from its consts */
  readonly race?: RaceInfo;
  /** the real maker's: the hints' words, the stones' and the Skulltula House's (stage C, words.ts) */
  readonly words?: SeedWords;
  /** the real maker's: the Checks page's small text files and the spoiler (checks.ts PAGE_FILES; null: not written) */
  readonly page?: Readonly<Record<string, string | null>>;
  /** the real maker's: Dungeon entrances and Boss shuffle (stage F, src/doors.ts) */
  readonly doors?: DoorsSeed;
  /** the real maker's: the shops' shelves that take part, with their items, prices and flags (stage D, shops.ts) */
  readonly shops?: SeedShops;
  /** the real maker's: the Gold Skulltulas' drops, the lying pieces' looks and swaps (stage B, drops.ts) */
  readonly drops?: DropsFacts;
  /** the real maker's, with Pot shuffle on: each pot's drop and the pick-ups' kinds (pots.ts); none when Off */
  readonly pots?: PotsFacts;
  /** the real maker's: the dungeon items Anywhere by Longshot's name, each spot's, and the key rings (keys.ts) */
  readonly keys?: KeysPlan;
}

export type MakeSeed = (req: SeedRequest) => SeedResult;

/** A worker's error as its answer says it: the message, then the stack (QuickJS's stack has no message line). */
export function errorText(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const head = `${e.name && e.name !== "Error" ? e.name + ": " : ""}${e.message}`;
  return e.stack && !e.stack.startsWith(head) ? `${head}\n${e.stack}` : (e.stack ?? head);
}

/** mulberry32: the stand-in's generator, the same numbers on every PC. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The stand-in: the chests' (Obj_TBox actors') and gifts' own items shuffled among them by the seed, with **no logic** (a seed may not be
 * finishable). For building and trying the mod only: every plan it makes says "stand-in".
 */
export const standIn: MakeSeed = (req) => {
  const spots = [...req.chests.filter((c) => c.actor.startsWith("Obj_TBox")).map((c) => [c.id, c.item] as const), ...req.gifts.map((g) => [giftHash(g.key), g.item] as const)]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const pool = spots.map((s) => s[1]);
  const random = mulberry32(req.seed);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return {
    maker: "stand-in",
    gives: spots.map((s, i) => [s[0], pool[i]] as const),
    notes: ["stand-in seed maker: no logic, the seed may not be finishable (branch pipeline's makeSeed replaces it)"],
  };
};

/** The stand-in's maker for a request (the worker uses pipe.ts's makeSeed when this PC has the local data). */
export function pickMaker(): MakeSeed {
  return standIn;
}
