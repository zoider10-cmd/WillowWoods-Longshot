// Magic and the fairies' gifts (Willow Woods's rando_magic, host/hos_main.c oot_magic_give and oot_magic_meter): magic is
// the Gift of Doubled Magic twice in the shuffle, and no other item gives magic (the seed takes the meter off them). The
// first one found is the first meter (PlayerStatus.MPMax 240, in tenths), the second the doubled one (480).
// Willow Woods gave the first as an item of the seed's own, Item_MagicMeter (the gift's model, its own words). Longshot
// cannot: a mod's grant of a magic item waits while Link has no meter ("no room", a run of the test copy 2026-12-06),
// and a give rule changed into another item has dropped it (the Longshot). So the gift is given as itself, and the mod
// watches the meter instead: the game's own add of the gift makes it 480 and fills it (the same run). Risen from none
// to more than the first meter in play: the first magic, cut to 240. Risen from the first: the second, kept. A second
// gift the game does not raise the meter for (the pouch holds two of it, the meter still 240): made 480 and filled with
// the game's large magic jars (written directly, the meter shows it and is the game's again the next frame: Willow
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

/** What the meter should be now: `was` at the last read in play (null: none, a load), `now`, and how many gifts the
 *  pouch holds. Null: leave it. */
export function meterFor(was: number | null, now: number, gifts: number): number | null {
  if (was !== null && was < FIRST && now > FIRST) return FIRST;          // (the first gift: the game made it doubled)
  if (now >= FIRST && now < DOUBLED && gifts >= 2) return DOUBLED;      // (a second the game did not raise it for)
  return null;
}

/** How many large jars fill the meter from `now` to `most`. */
export function jarsFor(now: number, most: number): number {
  return now < most ? Math.ceil((most - now) / JAR) : 0;
}

/** Whether Link has magic, for the Tracker (no item is kept for it: the meter says). */
export function hasMagic(most: number | null): boolean {
  return (most ?? 0) >= FIRST;
}

let was: number | null = null;
let jars = 0;
let frame = 0;

function read(name: string): number | null {
  try { return flags.has(name) ? flags.get(name) : null; } catch { return null; }
}

function step(): void {
  frame++;
  if (frame % EVERY) return;
  const st = state();
  if (st.mode !== "play" || st.loading) { if (st.mode !== "movie") was = null; return; }   // (a load or the title: no jump)
  if (jars > 0) {   // (filling: one jar a read)
    grant(JAR_ITEM, { count: 1 }).catch((e) => log.warn(`magic: a jar: ${e}`));
    jars--;
  }
  const now = read(MPMAX);
  if (now === null) return;
  let gifts = 0;
  try { gifts = held(MAGIC_DOUBLE) ?? 0; } catch { gifts = 0; }
  const want = meterFor(was, now, gifts);
  if (want !== null && want !== now) {
    const ok = flags.set(MPMAX, want);
    log.info(`magic: ${want === FIRST ? "the first magic" : "the second magic"}: ${MPMAX} ${now} -> ${want}${ok ? "" : " (refused)"}`);
    jars = jarsFor(Math.min(read(MP) ?? 0, want), want);   // (cut or raised: filled to the meter it is now)
    if (jars) log.info(`magic: ${jars} large magic jar(s) to fill it`);
    was = want;
    return;
  }
  was = now;
}

/** Starts it for a seed made with Magic and the fairies' gifts. */
export function startMagic(): void {
  update.on(step);
  log.info("magic: on (the first Doubled Magic found is the first meter)");
}
