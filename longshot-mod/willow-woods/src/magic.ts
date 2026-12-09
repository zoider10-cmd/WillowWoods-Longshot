// Magic and the fairies' gifts (Willow Woods's rando_magic, host/hos_main.c oot_magic_give and oot_magic_meter): magic is
// the Gift of Doubled Magic twice in the shuffle, and no other item gives magic (the seed takes the meter off them). The
// first one found is the first meter (PlayerStatus.MPMax 240, in tenths), the second the doubled one (480).
// Willow Woods gave the first as an item of the seed's own, Item_MagicMeter (the gift's model, its own words). Longshot
// cannot: a mod's grant of a magic item waits while Link has no meter ("no room", a run of the test copy 2026-12-06),
// and a give rule changed into another item has dropped it (the Longshot). So the gift is given as itself, and the mod
// watches the meter instead: the game's own add of the gift makes it 480 and fills it (the same run). The meter is
// made what the pouch's count of the gift says (meterFor): one, 240 (the game's 480 cut); two, 480 (raised where the
// game did not: the pouch holds two of it, the meter still 240), filled with the game's large magic jars (written directly, the meter shows it and is the game's again the next frame: Willow
// Woods's tests, 2026-11-20). The first find's words are the gift's ("Doubled Magic"), not Willow Woods's own.
import { flags, state, update } from "longshot/game";
import { grant, held } from "longshot/items";
import log from "longshot/log";

export const MAGIC_ITEM = "Item_MagicMeter";   // (the Tracker's name for magic: the meter says, hasMagic)
export const MAGIC_DOUBLE = "Item_FairyBless_MPDouble";
export const MPMAX = "PlayerStatus.MPMax";
export const MP = "PlayerStatus.MP";
export const FIRST = 240;     // (the first meter, in tenths)
export const DOUBLED = 480;   // (the doubled meter)
export const JAR = 120;       // (what a large magic jar fills)
const JAR_ITEM = "Tbox_MagicJar_Large";
const EVERY = 20;             // (frames between two reads)

/** What the meter should be now: by how many Gifts of Doubled Magic the pouch holds (null: unknown), one the first
 *  meter, two the doubled one; `now` the meter. Null: leave it (none held, or unknown, or already so). Was: by the
 *  meter's rises (a first rise from none cut to the first meter, a later one kept as the second gift); the game works the
 *  meter out again from the pouch at another item's add (the Doubled Magic's row says 48), and that rise was kept as a
 *  second gift: double magic with one (the owner, 2026-12-08: the Gold Skulltula's, then the Great Fairy's spin gift
 *  bought; bug 254). */
export function meterFor(now: number, gifts: number | null): number | null {
  if (gifts === null || gifts <= 0) return null;
  const want = gifts >= 2 ? DOUBLED : FIRST;
  return now === want ? null : want;
}

/** How many large jars fill the meter from `now` to `most`. */
export function jarsFor(now: number, most: number): number {
  return now < most ? Math.ceil((most - now) / JAR) : 0;
}

/** Whether Link has magic, for the Tracker (no item is kept for it: the meter says). */
export function hasMagic(most: number | null): boolean {
  return (most ?? 0) >= FIRST;
}

let jars = 0;
let frame = 0;
let done: () => number = () => 0;

// (bug 276, 2026-12-09: two Gifts of Doubled Magic got from a chest and a pot, the pouch's count stayed 1 and the game's
//  doubled meter was cut back to the first for good: the pouch holds one of it. The gifts got are the seed's Doubled
//  Magic checks done; the pouch's count still says one is held when no check is known done, a save's own.)
/** How many Gifts of Doubled Magic Link has got: the most of the pouch's count (null: unknown) and the checks done. */
export function giftsNow(pouch: number | null, checksDone: number): number | null {
  if (pouch === null && checksDone <= 0) return null;
  return Math.max(pouch ?? 0, checksDone);
}

function read(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

function step(): void {
  frame++;
  if (frame % EVERY) return;
  const st = state();
  if (st.mode !== "play" || st.loading) return;
  if (jars > 0) {   // (filling: one jar a read)
    grant(JAR_ITEM, { count: 1 }).catch((e) => log.warn(`magic: a jar: ${e}`));
    jars--;
  }
  const now = read(MPMAX);
  if (now === null) return;
  let gifts: number | null = null;
  try { gifts = giftsNow(held(MAGIC_DOUBLE), done()); } catch { gifts = null; }
  const want = meterFor(now, gifts);
  if (want !== null && want !== now) {
    const ok = flags.set(MPMAX, want);
    log.info(`magic: ${gifts} Doubled Magic held, ${want === FIRST ? "the first meter" : "the doubled meter"}: ${MPMAX} ${now} -> ${want}${ok ? "" : " (refused)"}`);
    jars = jarsFor(Math.min(read(MP) ?? 0, want), want);   // (cut or raised: filled to the meter it is now)
    if (jars) log.info(`magic: ${jars} large magic jar(s) to fill it`);
    return;
  }
}

/** Starts it for a seed made with Magic and the fairies' gifts. giftsDone: how many of the seed's Doubled Magic checks
 *  are done (and start items): the pouch holds only one. */
export function startMagic(giftsDone: () => number = () => 0): void {
  done = giftsDone;
  update.on(step);
  log.info("magic: on (the first Doubled Magic found is the first meter)");
}
