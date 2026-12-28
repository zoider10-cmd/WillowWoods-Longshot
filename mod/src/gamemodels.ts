// The game's models the content module names with modelOf() (an item copy's look, a song's, a pick-up's, a lying
// piece's). Longshot counts EVERY modelOf() call as a declaration of the mod's 1,024 (game/crates/api/src/services/
// content.rs model_of -> content::plan declare("modelOf"), nothing shared), and until 2026-12-23 the mod called it once
// an item and counted none of them: a seed with every Gold Skulltula, pot and lying piece shuffled made about 150
// declarations more than the mod's own count said. modelOf() returns the name it was given, and an item's `model`
// finds the declaration by that name (plan/declare.rs: any Model or ModelOf of the name; outputs.rs: the first), so
// one declaration a name serves every item that shows it: `modelMemo`. `gameModels` is the names a plan asks for, each
// once: the count. Pure but for the declare function handed in: the content module, the plan's count and the tests
// share it.

import { dropsByName, pickupModel, usesSkullScene } from "./drops.ts";
import { plainOf, type KeysPlan } from "./keys.ts";
import { LAKE_BOTTLE } from "./lake.ts";
import { pickupInfo } from "./models.ts";
import type { Plan } from "./plan.ts";
import { potsByName } from "./pots.ts";
import { melodies, songModel } from "./songs.ts";
import { TRIFORCE_ITEM } from "./triforce.ts";
import { pickupVisuals } from "./turns.ts";

/** modelOf, asked once a name: the same handle for each later ask of it; `names`: those asked, in order. */
export function modelMemo(declare: (name: string) => string): { of(name: string): string; names(): string[] } {
  const made = new Map<string, string>();
  return {
    of(name) {
      let handle = made.get(name);
      if (handle === undefined) made.set(name, (handle = declare(name)));
      return handle;
    },
    names: () => [...made.keys()],
  };
}

/** The game model a pick-up of `item` shows (a Gold Skulltula's drop, a pot's). */
export const pickupGameModel = (item: string): string => songModel(pickupModel(item));
/** The game model a lying piece's look shows. */
export const lookGameModel = (l: { readonly base: string; readonly item: string }): string =>
  songModel(l.base === LAKE_BOTTLE || l.item === TRIFORCE_ITEM ? pickupModel(l.item) : plainOf(l.item));
/** Whether an item's look carries its whole ModelInfo across (a rupee's or a spell's colour, the Longshot's parts: turns.ts): no modelOf beside it. */
export const carriesModelInfo = (item: string): boolean => pickupVisuals(item).add.some((a) => a.ref === "ModelInfoRef");
/** Whether a pick-up or a look of `item` names a game model: not with a model of ours (`own`: models.ts, on a Longshot
 *  with static meshes), nor with its ModelInfo carried across. A pick-up outside the token's scene always does. */
export function namesGameModel(item: string, rings: KeysPlan["r"] | undefined, own: boolean, scene: boolean): boolean {
  return !scene || !((own && !!pickupInfo(item, rings)) || carriesModelInfo(item));
}

/**
 * The game models a plan's content names, each once, in the content module's order (content.ts, declare_drops.ts).
 * `own`: whether this Longshot shows our own models (has(MODEL_FEATURE)); without them a few more items name the
 * game's, so `false` is the larger list, and the one the plan's count takes.
 */
export function gameModels(plan: Pick<Plan, "F" | "I" | "cp" | "songs" | "dp" | "pt" | "dk">, own: boolean): string[] {
  const out = new Set<string>();
  for (const cp of plan.cp) out.add(cp.model);
  const rings = plan.dk?.r;
  const drops = dropsByName(plan);
  for (const p of [...drops.pickups, ...potsByName(plan).pickups])
    if (namesGameModel(p.item, rings, own, usesSkullScene(p.item, rings))) out.add(pickupGameModel(p.item));
  for (const l of drops.looks) if (namesGameModel(l.item, rings, own, true)) out.add(lookGameModel(l));
  if (plan.songs?.song_zelda) for (const actor of melodies) out.add(songModel(actor));
  return [...out];
}
