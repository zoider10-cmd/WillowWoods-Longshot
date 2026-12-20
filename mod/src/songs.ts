import { FOUNTAINS, ASKED, LESSON_NAMES, LESSONS, SHARED_GIFTS } from "./lessonEvents.ts";
import { GIFT_BY_KEY, SCRUBS, giftHash } from "./gifts.ts";
import type { Copy } from "./plan.ts";
import { MOD_ID } from "./fixed.ts";
import { modWord, type RacePlan } from "./race.ts";
import type { Flow } from "./evflread.ts";

// Store the prizes, not the expanded patches. Always start from the original event
// targets, even when the preceding seed changed these same events.
export type SongPlan = Record<string, string>;
export const lessonAt = new Map(LESSONS.map(l => [giftHash(l.key), l.key] as const));
export const melodies = new Set<string>(LESSONS.filter(l => l.key.startsWith("song_")).map(l => l.item));
export const songModel = (item: string): string => melodies.has(item) ? "Item_Harp_Sheik" : item;

const fountainKeys = new Set<string>(FOUNTAINS.map(f => f.key));
export const lessonId = (key: string): string => fountainKeys.has(key)
  ? "Fairy" + key[6].toUpperCase() + key.slice(7) : "Lesson" + key.slice(5);
const lessonFlag = (key: string): string => modWord(MOD_ID) + "." + lessonId(key);
type LessonPlan = { songs?: SongPlan; lessonMarks?: LessonMarks; nl?: boolean };

export function needsLessonChecks(plan: LessonPlan): boolean {
  return plan.nl === true && Object.keys(plan.songs ?? {}).some(k => k.startsWith("mark_"));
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
  fountainSafe: readonly string[] | null = null, instruments = safe !== null): SongPlan {
  const plan: SongPlan = {};
  for (const sale of SCRUBS) {
    if (!gives.has(giftHash(sale.key))) continue;
    if (!SHARED_GIFTS.some(g => g.key === sale.key && g.targets.length)) {
      throw new Error("Missing sale events for " + sale.key + ". Regenerate the local event data.");
    }
    if (cheapScrubs) plan.cheapScrubs = "1";
  }
  // Magic and Songs are independent. A No Logic prize can repeat, so its
  // own item flag cannot stand in for the fountain's completion.
  if (fountainSafe !== null) for (const {key} of FOUNTAINS) {
    const item = gives.get(giftHash(key));
    if (!item || (!noLogic && !fountainSafe.includes(item))) throw new Error("Invalid fountain reward for " + key);
    if (noLogic) plan["mark_" + key] = lessonFlag(key);
    plan[key] = item;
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

function addPrizeEvents(plan: SongPlan, gives: ReadonlyMap<string, string>): SongPlan {
  // A rule keyed by map and original prize also matches a lesson giving
  // that prize. Patch just those gifts directly, following chains until
  // no directly awarded item can trigger another replacement.
  const direct = new Set([...LESSONS, ...FOUNTAINS].filter(l => plan[l.key]).map(l => l.area + "/" + plan[l.key]));
  // CheckHeart reads the handover's actor before the reward rule can correct
  // the piece count (#302, #311). Forest Stage shares both bag tiers with the
  // scrubs, so a map-wide rule would replace their sale too (#310).
  for (const g of SHARED_GIFTS) {
    const prize = gives.get(giftHash(g.key));
    if (!prize) continue;
    const heart = "Obj_Heart_Piece";
    const changeHeart = g.item === heart ? prize !== heart
      : (g.key === "rolling_goron" || g.key === "bowling_bag" || g.key === "archery_quiver") && prize === heart;
    // Bug 571: the fishing prize shares the Gold Scale with scripted pickups
    // across Hyrule Field. Change only the fishing handover and its model.
    if (!g.key.startsWith("scrub_") && !changeHeart && g.key !== "forest_stage_skull" && g.key !== "forest_stage_truth" && g.key !== "fishing_adult") continue;
    plan[g.key] = prize;
    direct.add(g.area + "/" + prize);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const g of SHARED_GIFTS) {
      if (plan[g.key] || !GIFT_BY_KEY.get(g.key)?.olds.some(o => direct.has(g.area + "/" + o))) continue;
      const item = gives.get(giftHash(g.key));
      if (!item) continue;
      plan[g.key] = item;
      direct.add(g.area + "/" + item);
      changed = true;
    }
  }
  return plan;
}

export function heldOcarina(key: string, item: string): boolean {
  return item.startsWith("Item_Ocarina_") && !["song_time", "fairy_ocarina", "ocarina_time", "preludeFlag"].includes(key);
}

export type SongOp = { op: "params"; event: string; set: Record<string, string | number> };

/** Expected changes for restart verification, with the saved item copies. */
export function songChecks(plan: SongPlan, copies: readonly Pick<Copy, "item" | "id" | "from">[]) {
  const matches = (value: string | number, got: unknown): boolean => got === value;
  // Match Longshot's item() name, just as content.ts receives it. Only
  // songPatches knows which rewards (and which params) use a held copy.
  const shown = new Map<string, string>();
  for (const [key, item] of Object.entries(plan)) {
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
    const prize = plan[key];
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
  for (const [target, flow] of flows) patches.push({ target, flow });
  return patches;
}
