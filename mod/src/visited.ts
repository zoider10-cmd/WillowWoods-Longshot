// An area's minimap shows once the save marks it visited (IsVisitLocation.<location>), which its first-visit scene sets
// (each Dm_<area>_0000 runs EventTriggerOpenLocationUI; RSDB Location: IsShowLocationUIFirstTimeInDemo). With Skip
// cutscenes those scenes are skipped, marked played, or passed over (the owl's in Hyrule Field), so the area never
// counted as visited and had no minimap (the owner, 2026-12-08, the Longshot port, and 2026-12-13 in Way 2: "the mini-map randomly not showing";
// Hyrule Field, then the Graveyard; bug 251). Willow Woods's game code marked the location Link is in visited once a
// second (host/hos_main.c, "An area's minimap shows once the area is visited"); here the same through Longshot's mod
// API (by the MagicBeanDev team and Longshot's contributors): flags.set by the flag's name.

import { flags, state } from "longshot/game";
import player from "longshot/player";
import log from "longshot/log";
import { SETTLE } from "./paidchecks.ts";
import { ticks } from "./playclock.ts";
import { inRanch } from "./port/hints/src/ranch.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

/** The locations with a visited flag (Willow Woods's list: every area and dungeon). */
export const LOCATIONS: readonly string[] = [
  "KokiriForest", "KakarikoVillage", "LonLonRanch", "Market", "GoronCity", "ZoraDomain", "GerudoFortress", "LostWood",
  "SacredForestMeadow", "HyruleField", "HyruleCastle", "Graveyard", "DeathMountainTrail", "DeathMountainCrater", "ZoraRiver",
  "ZoraFountain", "LakeHylia", "GerudoValley", "HountedWasteland", "DesertColossus",
  "BottomOfTheWell", "DodongoCavern", "FireTemple", "ForestTemple", "GerudoTrainingGround", "IceCavern", "InsideGanonCastle",
  "InsideJabuJabuBelly", "InsideTheDekuTree", "ShadowTemple", "SpiritTemple", "WaterTemple"];

// (Hyrule Field's map holds Lake Hylia, a sphere of 199 m about its centre, and Lon Lon Ranch inside its walls: Willow
//  Woods's Minimap checks row, the owner's screenshots 2026-11-24)
const LAKE: [number, number, number] = [-205.4, 559.2, 199];

/** The location Link is in: his map's folder (the name before "_"), Ganon's Castle's grounds Hyrule Castle's, and in
 *  Hyrule Field's map Lake Hylia or Lon Lon Ranch by where he stands. Null: none known. */
export function locationOf(map: string | null, x: number | null, z: number | null): string | null {
  if (!map) return null;
  const folder = map.split("_")[0];
  let at = folder === "GanonCastle" ? "HyruleCastle" : folder;
  if (folder === "HyruleField" && x !== null && z !== null) {
    at = Math.hypot(x - LAKE[0], z - LAKE[1]) <= LAKE[2] ? "LakeHylia" : inRanch(x, z) ? "LonLonRanch" : "HyruleField";
  }
  return LOCATIONS.includes(at) ? at : null;
}

let frame = 0, lastMap: string | null = null;
const marked = new Set<string>();   // (marked, or found set, in this map: read again at the next map, and after a load)
/**
 * Play since the last load, in ticks (playclock.ts). A save loaded in the same map (Try Again) may be from before the mark
 * (bug 816), so a load forgets what was marked. Nothing is read or written before SETTLE of play after it: Link may still
 * be shown where he was before the load, and a save loaded from the pause menu has its flags written in play, after its
 * map's load (paidchecks.ts): until then they are the game before's.
 */
let settled = SETTLE;

function step(dt?: number): void {
  if (settled < SETTLE) {
    let st;
    try { st = state(); } catch { return; }
    if (st.loading) settled = 0;
    else if (st.mode === "play") settled += ticks(dt);
    return;
  }
  if (++frame % 60) return;   // (once a second)
  let st;
  try { st = state(); } catch { return; }
  if (st.mode !== "play" || st.loading) return;
  if (st.map !== lastMap) { lastMap = st.map; marked.clear(); }
  const p = player.state()?.position;
  const at = locationOf(st.map, p?.x ?? null, p?.z ?? null);
  if (!at || marked.has(at)) return;
  const name = `IsVisitLocation.${at}`;
  try {
    if (!flags.has(name)) { marked.add(at); return; }
    if (flags.get(name) === 0) {
      flags.set(name, 1);
      log.info(`visited: ${at} marked visited (${name}): its minimap shows`);
    }
    marked.add(at);
  } catch { /* (asked again next second) */ }
}

/** Starts it. (seedUpdate: never in a save of another seed, nor while play is to be held.) */
export function startVisited(): void {
  seedLoaded.on(() => { marked.clear(); settled = 0; });
  seedUpdate.on(({ dt }) => step(dt));
  log.info("visited: the area Link is in counts as visited, for its minimap (its first-visit scene is skipped)");
}
