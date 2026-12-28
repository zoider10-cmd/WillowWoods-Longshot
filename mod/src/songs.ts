import { FOUNTAINS, ASKED, LESSON_NAMES, LESSONS, SHARED_GIFTS } from "./lessonEvents.ts";
import { GIFT_BY_KEY, SCRUBS, giftHash } from "./gifts.ts";
import type { Copy } from "./plan.ts";
import { FROG_KEYS, MOD_ID, REWARD_KEYS } from "./fixed.ts";
import { modWord, type RacePlan } from "./race.ts";
import { PIECE_GIFT, PIECE_ID, TRIFORCE_ITEM } from "./triforce.ts";
import type { Flow } from "./evflread.ts";

// Store the prizes, not the expanded patches. Always start from the original event
// targets, even when the preceding seed changed these same events.
export type SongPlan = Record<string, string>;
export const lessonAt = new Map(LESSONS.map(l => [giftHash(l.key), l.key] as const));
export const melodies = new Set<string>(LESSONS.filter(l => l.key.startsWith("song_")).map(l => l.item));
export const songModel = (item: string): string => melodies.has(item) ? "Item_Harp_Sheik" : item;

/** Gifts whose Piece of Heart has a neighbour's of the same map (GIFTS_OUT until placement 80), with one handover each. */
const LONE_HEARTS = ["roof_man", "dog_lady", "lab_dive", "skull_kid_game"];

const fountainKeys = new Set<string>(FOUNTAINS.map(f => f.key));
export const lessonId = (key: string): string => fountainKeys.has(key)
  ? "Fairy" + key[6].toUpperCase() + key.slice(7) : "Lesson" + key.slice(5);
/** The marked lessons whose own flow sets a saved flag past the hand-over (checks.ts GIVEN), so that a flag the save has
 *  says the item came: the Ice Cavern's (SageOfWater Event284 and 285) and the Prelude (Dm_MelodyGet_Shine Event46). Of
 *  Saria's song, the Minuet, the Bolero, the Requiem and the Nocturne only the played scene's flag tells, which the game's
 *  program sets, and whether before or after the hand-over is not known (the Nocturne's flow sets another past it, but
 *  that one is not saved); the windmill man, the Sun's stones and the Great Fairies ask our mark, and give again (bug 950). */
export const lessonTold = (key: string): boolean => key === "song_serenade" || key === "song_prelude";
const lessonFlag = (key: string): string => modWord(MOD_ID) + "." + lessonId(key);
type LessonPlan = { songs?: SongPlan; lessonMarks?: LessonMarks };

export function needsLessonChecks(plan: LessonPlan): boolean {
  return Object.keys(plan.songs ?? {}).some(k => k.startsWith("mark_"));
}

export function songFlows(plan: LessonPlan): Set<string> {
  const flows = new Set<string>();
  for (const p of songPatches(plan.songs)) if ("flow" in p) flows.add(p.target);
  // No Logic can redirect a repeat-visit question in a different file from the prize.
  // Only include routes that songsHeld checks against the served event graph.
  if (needsLessonChecks(plan)) {
    for (const route of plan.lessonMarks?.routes ?? []) if (route.q.length) flows.add(route.flow);
  }
  return flows;
}

export interface LessonMarks { ids: [string, string][]; routes: RacePlan[] }

// A repeatable reward cannot say which lesson was taken. Track the lesson
// itself and reroute actor queries that cannot take a flag as a parameter.
export async function lessonRoutes(plan: SongPlan, giftIds: readonly (readonly [string, string])[],
  load: (file: string) => Promise<Flow>): Promise<LessonMarks> {
  const pages = new Map(giftIds);
  const marks: LessonMarks = { ids: [], routes: [] };
  const back = (to: string): string => {
    for (const prefix of [MOD_ID, modWord(MOD_ID)]) {
      if (to.startsWith(prefix + ".Q")) return to.slice(prefix.length + 2);
    }
    return to;
  };
  for (const { key, targets } of [...LESSONS, ...FOUNTAINS]) {
    const f = plan["mark_" + key];
    if (!f) continue;
    const page = pages.get(giftHash(key));
    if (!page) throw new Error("Missing lesson check for " + key);
    marks.ids.push([key, page]);
    const files = new Map<string, string[]>();
    for (const [file, event, param, , role] of targets) {
      if (role === "ask" && param === "ActorName") files.set(file, [...(files.get(file) ?? []), event]);
    }
    for (const [file, names] of files) {
      const flow = `Event/EventFlow/${file}.bfevfl.zs`;
      const data = await load(flow);
      const q = names.map(event => {
        const e = data.byName.get(event);
        const yes = e?.cases.get(0), no = e?.cases.get(1);
        if (e?.kind !== 1 || (!yes && !no) || e.cases.size !== Number(!!yes) + Number(!!no))
          throw new Error(`Unexpected lesson query ${file} ${event} (${e?.kind}, cases ${[...e?.cases.keys() ?? []]})`);
        return [event, yes ? back(yes) : null, no ? back(no) : null] as const;
      });
      marks.routes.push({ f, flow, q });
    }
  }
  return marks;
}

// null means the seed has no shuffled lessons. The minigames still use event patches.
export function songPlan(gives: ReadonlyMap<string, string>, safe: readonly string[] | null = [], noLogic = false, cheapScrubs = false,
  fountainSafe: readonly string[] | null = null, instruments = safe !== null,
  fairyPrices: ReadonlyMap<string, number> | null = null): SongPlan {
  const plan: SongPlan = {};
  // Great Fairy prices (stage D): a fountain whose price is not the game's asks and takes the seed's (songPatches)
  for (const [flow, price] of fairyPrices ?? []) {
    const row = FOUNTAINS.find(f => f.targets.some(([file]) => file === flow));
    if (!row) throw new Error("No Great Fairy's fountain in " + flow);
    if (!pricesOf(row)) throw new Error("Missing fairy price events for " + row.key + ". Regenerate the local event data.");
    if (!Number.isInteger(price) || price <= 0) throw new Error(`Invalid Great Fairy price ${price} for ${row.key}`);
    plan[PRICE + row.key] = String(price);
  }
  for (const sale of SCRUBS) {
    if (!gives.has(giftHash(sale.key))) continue;
    if (!SHARED_GIFTS.some(g => g.key === sale.key && g.targets.length)) {
      throw new Error("Missing sale events for " + sale.key + ". Regenerate the local event data.");
    }
    if (cheapScrubs) plan.cheapScrubs = "1";
  }
  // The frogs' prizes (rando_frog_checks) share one flow and one item: only their own handovers can give them, and
  // prepared data made before them has no rows.
  for (const key of FROG_KEYS) {
    if (gives.has(giftHash(key)) && !SHARED_GIFTS.some(g => g.key === key && g.targets.length))
      throw new Error("Missing frog events for " + key + ". Regenerate the local event data.");
  }
  // Four more hearts that each share their map with another heart's gift: the same, their own handovers or none.
  for (const key of LONE_HEARTS) {
    if (gives.has(giftHash(key)) && !SHARED_GIFTS.some(g => g.key === key && g.targets.length))
      throw new Error("Missing gift events for " + key + ". Regenerate the local event data.");
  }
  // Magic and Songs are independent. A No Logic prize can repeat, so its
  // own item flag cannot stand in for the fountain's completion.
  if (fountainSafe !== null) for (const {key} of FOUNTAINS) {
    const item = gives.get(giftHash(key));
    if (!item || (!noLogic && !fountainSafe.includes(item))) throw new Error("Invalid fountain reward for " + key);
    if (noLogic) plan["mark_" + key] = lessonFlag(key);
    plan[key] = item;
  }
  // Dungeon rewards shuffled (rando_dungeon_rewards): each ending's own handover renamed (its file and the versioned twin
  // the game's table may pick). Only when the item moved: an ending keeping its own is left as the game has it. Prepared
  // data made before this has no rows.
  for (const key of REWARD_KEYS) {
    const item = gives.get(giftHash(key));
    if (!item) continue;
    const row = SHARED_GIFTS.find(g => g.key === key);
    if (!row?.targets.length) throw new Error("Missing reward events for " + key + ". Regenerate the local event data.");
    if (item !== row.item) plan[key] = item;
  }
  for (const [hash, key] of lessonAt) {
    if (key.startsWith("song_") ? safe === null : !instruments) continue;
    const item = gives.get(hash);
    if (!item) throw new Error(`Songs anywhere: missing reward for ${key}`);
    if (!noLogic && ASKED.has(key) && !melodies.has(item) && !safe?.includes(item)) {
      throw new Error(`Songs anywhere: ${key} cannot check ${item}`);
    }
    if (noLogic && (ASKED.has(key) || key === "song_prelude")) plan["mark_" + key] = lessonFlag(key);
    plan[key] = item;
  }
  // The Prelude's scene flag can follow its prize too, but only if that
  // prize is unique and has both flags. The lesson itself is unrestricted.
  if (safe?.includes(plan.song_prelude)) plan.preludeFlag = plan.song_prelude;
  return addPrizeEvents(plan, gives);
}

/** A gift keeping the game's own item (each item its scene names is its seed's): nothing to rename. */
const keepsOwn = (key: string, prize: string): boolean => !key.startsWith("scrub_") && !!GIFT_BY_KEY.get(key)?.olds.every(o => o === prize);

/** The shuffled gifts (in `gives`) whose seed item differs from the game's and that the prepared events have no handover
 *  for: prepared data made before every gift was handed over by its own scene (owner 2026-12-20). The fountains have
 *  rows of their own. */
export function giftEventsMissing(gives: ReadonlyMap<string, string>, rows: readonly { key: string; targets: readonly unknown[] }[] = SHARED_GIFTS): string[] {
  const have = new Set(rows.filter(r => r.targets.length).map(r => r.key));
  return [...GIFT_BY_KEY.keys()].filter(key => {
    const prize = gives.get(giftHash(key));
    return prize !== undefined && !fountainKeys.has(key) && !keepsOwn(key, prize) && !have.has(key);
  });
}

function addPrizeEvents(plan: SongPlan, gives: ReadonlyMap<string, string>): SongPlan {
  // Every shuffled gift is handed over by its own scene: its flow's handover call is renamed to the seed's item
  // (Longshot 4.2's flow op params, songPatches), so Link holds up the seed's item and the "You got" window names it
  // (owner 2026-12-20, in place of 12-11's "the scene shows the old item"). No map-wide reward rule is left, so none
  // can catch a lesson's, a scrub's or another gift's prize (#302, #310, #311, #328, #571). The giver's own prop and
  // spoken lines stay the game's. A gift keeping the game's own item is left as it is.
  const missing = giftEventsMissing(gives);
  if (missing.length) throw new Error("Missing gift events for " + missing.join(", ") + ". Regenerate the local event data.");
  for (const g of SHARED_GIFTS) {
    const prize = gives.get(giftHash(g.key));
    // The dungeon rewards' rows are renamed above, only when the ending's item moved (they are not GIFTS, so keepsOwn
    // cannot tell an ending keeping its own). The frogs' rows are GIFTS: a frog drawing a Piece of Heart keeps its own.
    if (!prize || (REWARD_KEYS as readonly string[]).includes(g.key) || keepsOwn(g.key, prize)) continue;
    plan[g.key] = prize;
  }
  return plan;
}

export function heldOcarina(key: string, item: string): boolean {
  return item.startsWith("Item_Ocarina_") && !["song_time", "fairy_ocarina", "ocarina_time", "preludeFlag"].includes(key);
}

export type SongOp = { op: "params"; event: string; set: Record<string, string | number> };

/** A fountain's price in a song plan: "price_<gift key>" (stage D, Great Fairy prices), the price as digits. */
export const PRICE = "price_";
type PriceEvent = readonly [flow: string, event: string, param: string, game: number, role: string];
/** A fountain row's price events (tools/make_song_events.py: the rupee question, "ask", and the Pay call, "pay"), or
 *  undefined in prepared data made before them. */
export const pricesOf = (row: unknown): readonly PriceEvent[] | undefined =>
  (row as { prices?: readonly PriceEvent[] }).prices;
/** The seed's Great Fairy prices by the fountains' gift keys, from a song plan: only those it changes (fairyprices.ts). */
export function planPrices(plan?: SongPlan): Map<string, number> {
  const out = new Map<string, number>();
  for (const [key, value] of Object.entries(plan ?? {})) if (key.startsWith(PRICE)) out.set(key.slice(PRICE.length), Number(value));
  return out;
}

/** Expected changes for restart verification, with the saved item copies. */
export function songChecks(plan: SongPlan, copies: readonly Pick<Copy, "item" | "id" | "from">[]) {
  const matches = (value: string | number, got: unknown): boolean => got === value;
  // Match Longshot's item() name, just as content.ts receives it. Only
  // songPatches knows which rewards (and which params) use a held copy.
  const shown = new Map<string, string>();
  for (const [key, item] of Object.entries(plan)) {
    // (Triforce Hunt's piece: the item of ours the content module declares with the hunt)
    if (item === TRIFORCE_ITEM) shown.set(item, `Item_${modWord(MOD_ID)}_${PIECE_ID}`);
    if (!heldOcarina(key, item)) continue;
    const copy = copies.find(c => c.item === item);
    if (!copy) return { error: `${key}: missing held copy of ${item}`, patches: [], matches };
    shown.set(item, `${copy.from.split("_")[0]}_${modWord(MOD_ID)}_${copy.id}`);
  }
  return { error: "", patches: songPatches(plan, shown), matches };
}

type SongPatch = { target: string; flow: SongOp[] } |
  { target: string; ops: { op: "set"; path: string; value: string }[] };

export function songPatches(plan?: SongPlan, shown: ReadonlyMap<string, string> = new Map()): SongPatch[] {
  if (!plan) return [];
  const flows = new Map<string, SongOp[]>(), patches: SongPatch[] = [];
  for (const { key, item, targets } of [...LESSONS, ...FOUNTAINS, ...SHARED_GIFTS]) {
    // (bug 612: no scene hands over our piece, so a piece's scene is a green rupee's in every part, what it asks too;
    //  checkspage.tsx ticks the piece's gift by that rupee)
    const prize = plan[key] === TRIFORCE_ITEM ? PIECE_GIFT : plan[key];
    const marker = plan["mark_" + key];
    if (!prize || (prize === item && !marker && !GIFT_BY_KEY.has(key))) continue;
    const name = LESSON_NAMES[prize] ?? prize;
    const song = melodies.has(prize);
    for (const [flow, event, param, prefix, role] of targets) {
      // Way 1's song_words: only the eight restricted lessons guarantee
      // a unique item flag. A song always has both flags.
      if (!marker && role === "ask" && !song && !fountainKeys.has(key) && !ASKED.has(key) && plan.preludeFlag !== prize) continue;
      // Learning adds a song independently of the reward scene. Use Way 1's
      // green rupee for non-songs so a unique prize isn't added twice.
      if (marker && role === "ask" && param === "ActorName") continue; // routed by lessonRoutes
      const value = marker && role === "ask" ? marker : role === "play" ? (song ? prize : "Obj_Rupee_Green")
        : role === "ask" ? prefix + name
        : role === "give" && heldOcarina(key, prize) ? shown.get(prize) ?? prize : prize;
      const target = `Event/EventFlow/${flow}.bfevfl.zs`;
      const ops = flows.get(target) ?? [];
      const set: SongOp["set"] = { [param]: value };
      if (key.startsWith("scrub_") && plan.cheapScrubs === "1") set.Price = 10;
      ops.push({ op: "params", event, set });
      flows.set(target, ops);
    }
    if (key === "song_sun") for (const i of [1, 2]) patches.push({
      target: `Component/AIScheduleParam/Obj_Graveyard_Tombstone_A_0${i}.game__component__AIScheduleParam.bgyml`,
      ops: [{ op: "set", path: "ConditionalSchedule/0/ConditionFlag", value: marker ?? "IsGet." + name }],
    });
  }
  // Great Fairy prices (stage D): the question asks the seed's price and the Pay call passes minus it, in the same flow
  // patch as a Magic fountain's own changes (other events)
  for (const row of FOUNTAINS) {
    const price = Number(plan[PRICE + row.key]);
    if (!price) continue;
    const events = pricesOf(row);
    if (!events) throw new Error("Missing fairy price events for " + row.key + ". Regenerate the local event data.");
    for (const [flow, event, param, , role] of events) {
      const target = `Event/EventFlow/${flow}.bfevfl.zs`;
      const ops = flows.get(target) ?? [];
      ops.push({ op: "params", event, set: { [param]: role === "pay" ? -price : price } });
      flows.set(target, ops);
    }
  }
  for (const [target, flow] of flows) patches.push({ target, flow });
  return patches;
}
