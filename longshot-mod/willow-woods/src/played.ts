// A scene the seed passes over inside another (tools/rando/rando_seed.py SCENE_VOICED, SCENE_NESTED: an EventTransition
// step led past) is never marked played, and a map's logic may wait for it: Saria's bridge trigger in Kokiri Forest is
// taken away only once HavePlayedEvent.Dm_Kokiri_0150 (her goodbye, cut since 2c8928d3) is set
// (Logic/KokiriForest_Child_Level_All_02_ddcd), so her gift's scene played again on every way into the forest and sent
// Link back to Hyrule Field (the owner, 2026-12-08, the Goron Bracelet at her gift: "stops me from entering kokiri
// forest ... it keeps triggering"; bug 253). Here a cut scene is marked played once the scene its flow plays after it
// is: the game marks that one itself. This also mends a save already caught. Through Longshot's mod API (by the
// MagicBeanDev team and Longshot's contributors): flags by name.

import { flags, state, update } from "longshot/game";
import log from "longshot/log";

/** [the scene passed over, the scene its flow plays next]: once the second is played, so is the first. */
export const PLAYED_WITH: readonly [string, string][] = [
  ["Dm_Kokiri_0150", "Dm_Kokiri_0155"],   // (Goto_HyruleCastle, KokiriForest_ArriveLostWood: her goodbye, then her gift)
];

/** The cut scenes to mark played now: those not played whose next scene is. */
export function dueMarks(played: (scene: string) => boolean | null): string[] {
  return PLAYED_WITH.filter(([cut, next]) => played(next) === true && played(cut) === false).map(([cut]) => cut);
}

let frame = 0;

function step(): void {
  if (++frame % 60) return;   // (once a second)
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  const played = (scene: string): boolean | null => {
    const name = `HavePlayedEvent.${scene}`;
    try { return flags.has(name) ? flags.get(name) !== 0 : null; } catch { return null; }
  };
  for (const cut of dueMarks(played)) {
    try {
      flags.set(`HavePlayedEvent.${cut}`, 1);
      log.info(`played: ${cut} marked played (passed over; the scene after it played)`);
    } catch { /* (again next second) */ }
  }
}

/** Starts it. */
export function startPlayed(): void {
  update.on(step);
  log.info("played: a scene passed over is marked played with the scene after it");
}
