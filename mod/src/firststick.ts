// The first Deku Stick from a pot (bug 901). Read in the game's files on this PC and seen in the game 2026-12-25.
//
// Four pots of the child's world are laid to give a stick. Goron City's on the ledge (pots.ts LEDGE_STICK_POT) names the
// stick itself in its map and gives it to any child, the small bag with it. The other three name the game's stick table
// instead, and the table puts a green rupee in the stick's place while Link can hold no more: a child who never held one
// has no bag, can hold 0 of 0, and got the rupee.
//   So while no stick bag is held, a reward by place gives the three the stick itself, as the ledge's pot has it (Longshot
// writes a reward's item where the game keeps a map's own Drop__DropActor). With a bag the rule is gone and the table
// decides as ever: a stick where there is room, a green rupee where there is none. The stick itself, with a full bag,
// would lie there untaken.
//   The table is shared (two bushes in the Deku Tree, the adult's own two pots at Zora's Domain and River) and is not
// changed: only these three, which stand in the child's maps alone. No declaration, no permission, nothing of a seed.
//   A pot takes its drop as its map is loaded: the rules are there from the mod's start, and a bag got in the area counts
// from the next one. A pot that holds an item of the seed (Pot shuffle, potplay.ts) is left to it until that is taken; the
// ordinary pot that stands in its place from then on has the stick from its map's patch (potpairs.ts filePatch), as no
// reward by place reaches it.

import { held } from "longshot/items";
import log from "longshot/log";
import { STICK_BAGS } from "./holders.ts";
import { FIRST_STICK_POTS, STICK_DROP } from "./pots.ts";
import { addReward, seedLoaded, seedUpdate } from "./seedplay.ts";

const EVERY = 10;   // (frames between two looks)

/** Whether Link holds a stick bag of any size; null: the game cannot say now. */
export function stickBag(have: (item: string) => number | null): boolean | null {
  const counts = STICK_BAGS.map((b) => { try { return have(b); } catch { return null; } });
  return counts.some((n) => (n ?? 0) > 0) ? true : counts.includes(null) ? null : false;
}

let started = false;
/** Starts it with the mod, for a seed in play: before any map is loaded. `seeds`: whether a pot's drop is the seed's now.
 *  Once a session. */
export function startFirstStick(seeds: (id: string) => boolean): void {
  if (started) return;
  started = true;
  const rules = new Map<string, { remove(): boolean }>();
  let bag = false, failed = 0, frame = 0;
  const sync = (): void => {
    let changed = 0;
    for (const id of FIRST_STICK_POTS) {
      const want = !bag && !seeds(id), rule = rules.get(id);
      if (want === !!rule) continue;
      if (rule) { rule.remove(); rules.delete(id); changed++; continue; }
      try { rules.set(id, addReward({ where: { location: id }, give: { item: STICK_DROP } })); changed++; }
      catch (e) { if (failed++ < 3) log.warn(`first stick: ${id}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (changed) log.info(`first stick: ${rules.size} pots give the stick itself (${bag ? "a stick bag is held" : "no stick bag"})`);
  };
  sync();
  // (a load: with nothing known of its bag, as a child without one: a stick too many is no harm)
  seedLoaded.on(() => { bag = stickBag(held) ?? false; sync(); });
  seedUpdate.on(() => {
    if (++frame % EVERY) return;
    bag = stickBag(held) ?? bag;
    sync();
  });
}
