// Stage F in play: the boss doors' flag and the mod's BossRooms flag, kept by the entry each frame (src/doors.ts says what
// they do in the rematches' flow). As the willow-woods mod's bosses.ts keeps Python's flag (its watchDoor, bug 228):
//  - BossRooms set while Link is in the dungeon of a boss room that leads elsewhere (declared set, so it is set at a
//    load; put out in every other map, where the rematches are the game's own);
//  - the boss doors' flag (a game flag, kept in the save): after a load that came from a moved room's dungeon into the
//    dungeon of the boss fought from it, with the flag set ("sent here"), it is kept set while Link stays there (every ask
//    of the room's request is "here": put out by the flow, set again here); after any other load a set flag is put out;
//  - Gohma's room's shut-in flag set when he is sent there (its scene, which sets it, does not play: bosses.ts SHUT_IN).

import { flags, state, update } from "longshot/game";
import log from "longshot/log";
import { BOSS_ROOMS_FLAG, SHUT_IN, inDungeon, sentHere, type DoorsPlan } from "./doors.ts";

let plan: DoorsPlan | null = null;
let kept: string | null = null;      // (the dungeon he was sent to, while he stays: the flag kept set)
let lastMap: string | null = null;   // (the map before the load)
let loading = false;
let roomsNow: boolean | null = null;
let said = "";

const get = (name: string): boolean | null => (flags.has(name) ? !!flags.get(name) : null);

function watch(): void {
  if (!plan?.bf || !plan.bm.length) return;
  const st = state();
  if (st.loading || st.mode !== "play") { if (st.loading) loading = true; return; }
  const flag = plan.bf;
  try {
    const rooms = plan.bm.some(([room]) => inDungeon(st.map, room));
    if (roomsNow !== rooms || get(`:${BOSS_ROOMS_FLAG}`) !== rooms) {
      if (flags.set(`:${BOSS_ROOMS_FLAG}`, rooms ? 1 : 0)) roomsNow = rooms;
    }
    const on = get(flag);
    if (on === null) { if (said !== "noflag") { said = "noflag"; log.warn(`boss doors: the game has no flag ${flag}`); } return; }
    if (loading || lastMap === null) {
      loading = false;
      // (a load in the room he was sent to, the flag still set: a Try Again there, Link died in its fight: still sent)
      kept = sentHere(lastMap, st.map, on, plan.bm) ?? (kept && on && inDungeon(st.map, kept) ? kept : null);
      if (kept) log.info(`boss doors: sent to ${kept}'s boss from ${lastMap}: ${flag} kept set while Link is there`);
      else if (on && flags.set(flag, 0)) log.info(`boss doors: ${flag} put out (left set, in ${st.map})`);
    } else if (kept && !on && inDungeon(st.map, kept) && flags.set(flag, 1)) {
      log.info(`boss doors: ${flag} set again in ${kept}'s boss room (its request put it out)`);
    }
    const shut = kept ? SHUT_IN[kept] : undefined;
    if (shut && inDungeon(st.map, kept!) && get(shut) === false && flags.set(shut, 1)) log.info(`boss doors: ${shut} set (its scene did not play)`);
  } catch (e) {
    if (said !== "error") { said = "error"; log.warn(`boss doors: ${e instanceof Error ? e.message : String(e)}`); }
  }
  lastMap = st.map;
}

/** Starts keeping the flags for a seed with boss rooms led elsewhere (once). */
export function startBossDoors(dr: DoorsPlan | undefined): void {
  if (plan || !dr?.bf || !dr.bm.length) return;
  plan = dr;
  update.on(watch);
  log.info(`boss doors: ${dr.bm.length} rooms led elsewhere, the flag ${dr.bf}`);
}
