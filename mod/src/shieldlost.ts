// Whether Link had a Deku Shield once and has no shield left to wear (bug 703, midoway.ts). Reads only.
// Had: the save's flag of one, or a done check that held one, as the Tracker counts it (meter.ts LOST_AGAIN: whether a
// chest sets the flag is not known). Left: a shield only taken off is still in Items, so it is held; a burnt one is not.
// The Mirror Shield is not asked: a child may not wear it. What the game cannot say reads as not lost.

import { flags } from "longshot/game";
import { held } from "longshot/items";

import { foundNow } from "./checkspage.tsx";
import { LOST_AGAIN } from "./meter.ts";

const DEKU = "Weapon_Shield_Deku";

export function shieldLost(): boolean {
  try {
    if (held(DEKU) !== 0 || held("Weapon_Shield_Hylian") !== 0) return false;
    const { flag, given } = LOST_AGAIN[DEKU];
    return (flags.has(flag) && flags.get(flag) === 1) || foundNow(given);
  } catch { return false; }
}
