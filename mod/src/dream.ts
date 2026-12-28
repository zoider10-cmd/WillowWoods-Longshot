// Whether Link is in a boss dream: asleep in his bed he can fight an old boss again (the game's DreamWorld maps). The
// game lends him a bag for the fight and gives his own back after it, so nothing he holds, gets or loses there is the
// seed's. One answer for every module; most ask it through seedplay.ts (mayWrite, seedUpdate, seedGranted), which gives,
// takes and learns nothing while he dreams.
//
// Told by the map alone. Every map of Banc/DreamWorld, and none of any other folder, is the museum the dream starts in,
// the room between two fights, or an arena named "<foe>Stage" (read in the game's files, 2026-12-23). Both exchanges of
// the bag are made in those maps: lent before the arena is entered, given back before the map change out of it. The game
// saves by itself in the museum, where the bag is still Link's own, so a save can be loaded there. In an arena or the room
// between, the bag is the lent one (bagIsLent). Shuffle bosses leads to the dungeons' own boss rooms, never to an arena,
// though its flow is the dream's (doors.ts).

import { state } from "longshot/game";

/** Whether `map` (as state().map names it) is one of the dream's. */
export const isDreamMap = (map: string | null | undefined): boolean => !!map && /^(DreamWorld|EnemyMuseum|BossRushIntervalRoom)|Stage$/.test(map);

/** Whether Link is in a dream now (a map that cannot be read: no). `frame`: the game's frame it is asked in, where that is
 *  known: asked of the game once in it, however many ask (seedplay.ts: some 30 listeners). */
let askedIn = -1, dreaming = false;
export function inDream(frame?: number): boolean {
  if (frame !== undefined && frame === askedIn) return dreaming;
  try { dreaming = isDreamMap(state().map); } catch { dreaming = false; }
  askedIn = frame ?? -1;
  return dreaming;
}

/** Whether the bag Link holds now is the dream's: in it, and not in the museum. */
export function bagIsLent(): boolean {
  try { const map = state().map; return isDreamMap(map) && map !== "EnemyMuseum"; } catch { return false; }
}

/** Longshot's reasons for the exchange itself: a thing lent for a fight, and Link's own given back. */
export const DREAM_REASONS: readonly string[] = ["museumTrade", "museumReturn"];

/** Whether a thing got is the dream's: lent, given back, or handed over by the game while Link dreams (between two
 *  fights a scene of its own gives him the Light Arrows, with the reason a character's gift has). A mod's grant is not. */
export function fromDream(e: { mod: string | null; reason: string }): boolean {
  return !e.mod && (DREAM_REASONS.includes(e.reason) || inDream());
}
