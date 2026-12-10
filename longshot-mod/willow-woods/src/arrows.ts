// A magic arrow's "got" flag (IsGet.Pouch_Range_BowAndArrow_<kind>) set while Link has no such arrow put the arrow on the
// Items page with the Bow (the owner, 2026-12-08, a new game of seed 1305684517: "the ice arrows were given with the
// bow", bug 252). Seeds before placement 64 borrowed those flags as a new game's own (new_game_flag.txt, true in a new
// game) and as shelves' "still for sale" (tools/rando/rando_seed.py SHELF_ARROWS_FROM). Here such a flag is put out while
// the pouch holds none of its arrow, unless a shelf of the seed still uses it (put out, the shelf would be sold). Through
// Longshot's mod API (by the MagicBeanDev team and Longshot's contributors).

import { flags, state, update } from "longshot/game";
import { held } from "longshot/items";
import log from "longshot/log";
import { keptDoorFlag } from "./bosses.ts";

export const ARROWS: readonly [string, string][] = [
  ["IsGet.Pouch_Range_BowAndArrow_Fire", "Item_Arrow_Fire"],
  ["IsGet.Pouch_Range_BowAndArrow_Ice", "Item_Arrow_Ice"],
  ["IsGet.Pouch_Range_BowAndArrow_Light", "Item_Arrow_Light"],
];

/** The arrow flags to put out: set, none of their arrow held (0, not unknown), and no shelf's. */
export function strayArrows(isSet: (flag: string) => boolean | null, count: (item: string) => number | null,
                            shelfFlags: ReadonlySet<string>): string[] {
  return ARROWS.filter(([flag, item]) => !shelfFlags.has(flag) && isSet(flag) === true && count(item) === 0).map(([f]) => f);
}

let frame = 0;
let shelves: ReadonlySet<string> = new Set();

function step(): void {
  if (++frame % 60) return;   // (once a second)
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  const isSet = (f: string): boolean | null => { try { return flags.has(f) ? flags.get(f) !== 0 : null; } catch { return null; } };
  const count = (i: string): number | null => { try { return held(i); } catch { return null; } };
  // (bug 288, 2026-12-10: Boss shuffle's door flag is a borrowed arrow flag (Light); while bosses.ts keeps it set in the
  //  room Link was sent to, putting it out each second fought it, 1,632 times in one run, and for that frame the room's
  //  request could send him on, bug 228's kind. So the kept flag is left.)
  const keptFlag = keptDoorFlag();
  const leave = keptFlag ? new Set([...shelves, keptFlag]) : shelves;
  for (const f of strayArrows(isSet, count, leave)) {
    try { flags.set(f, 0); log.info(`arrows: ${f} put out (no such arrow held: a seed's borrowed flag)`); } catch { /* (next second) */ }
  }
}

/** Starts it, with the seed's shelves' flags (those are left). */
export function startArrows(shelfFlags: readonly string[]): void {
  shelves = new Set(shelfFlags);
  update.on(step);
  log.info("arrows: a magic arrow's got flag with no such arrow held is put out");
}
