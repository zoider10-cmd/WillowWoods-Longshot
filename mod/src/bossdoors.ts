// Stage F in play: the boss doors' flag and the mod's three boss rooms' flags, kept by the entry each frame (src/doors.ts
// says what they do in the rematches' flow and the blue warps'). As the willow-woods mod's bosses.ts keeps Python's
// flag (its watchDoor, bug 228):
//  - BossRooms set while Link is in the dungeon of a boss room that leads elsewhere and the boss behind it is not known
//    beaten (declared set, so it is set at a load; put out in every other map, where the rematches are the game's own);
//    the five others in its place by what the game says of that boss and of the room's own (bug 621: BossWarps, the
//    room's own blue warp leads on; BossBack and BossWarpBack, to a beaten boss whose warp is still to ride; BossOwn
//    and BossQuiet, nothing to lead to). What each is in a map: doors.ts roomFlags, from the game's own flags and
//    questions, never guessed. Where the room's own blue warp leads on, the player is told as he comes into the room (a notice, once a visit);
//  - the boss doors' flag (a game flag, kept in the save): after a load that came from a moved room's dungeon into the
//    dungeon of the boss fought from it, with the flag set ("sent here"), it is kept set while Link stays there (every ask
//    of the room's request is "here": put out by the flow, set again here); after any other load a set flag is put out.
//    A save slot's load is judged by the save's own flag, once it has settled (bug 712: `fresh` below);
//  - Gohma's room's shut-in flag set when he is sent there (its scene, which sets it, does not play: bosses.ts SHUT_IN),
//    and put out again outside her dungeon while she is moved and not beaten (bug 1023: `unshut` below).

import { flags, state, update } from "longshot/game";
import log from "longshot/log";
import { notify } from "longshot/ui";
import {
  BOSS_BACK_FLAG, BOSS_OWN_FLAG, BOSS_QUIET_FLAG, BOSS_ROOMS_FLAG, BOSS_WARPS_FLAG, BOSS_WARP_BACK_FLAG, BOSS_WON, SHUT_IN, bossFlags, inDungeon,
  roomFlags, sentAtStart, sentHere, untold, warpLeadsOn, warpLeadsWords, type DoorsPlan,
} from "./doors.ts";
import player from "longshot/player";
import { giveBossDoors, homeLeaves, homeTook } from "./goto.ts";
import { nearWarp } from "./warp.ts";
import { SETTLE } from "./paidchecks.ts";
import { ticks } from "./playclock.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedLoaded, seedUpdateAsleepToo } from "./seedplay.ts";

let plan: DoorsPlan | null = null;
let kept: string | null = null;      // (the dungeon he was sent to, while he stays: the flag kept set)
let lastMap: string | null = null;   // (the map before the load)
let loading = false;
/** A slot's save just loaded: whether Link was sent to the boss whose dungeon he is in is what its own flag says. It was
 *  put out before (the load came from no boss's room), and he came out at the boss's own door. But a save loaded from the
 *  pause menu has its flags written in play, after its map's load, so for a while the flag is the game before's: kept
 *  then, a room walked into would lead nowhere. So in such a dungeon nothing is written until SETTLE of play (`played`,
 *  in `map`), or until a scene has played with the flag set before it (`on`): his room's request, which puts it out. (That
 *  early it could still be the game before's; a Try Again in his room is by far the likelier.) */
let fresh: { map: string | null; played: number; on: boolean; scene: boolean } | null = null;
const FRESH = { map: null, played: 0, on: false, scene: false };
/** The save's record: the dungeon a Return home was taking Link to as it was saved ("": none). */
const HOMEWARD_KEY = "homeward";
let homeward = "";
/** Less play than this before a load screen: it was still the game before's map. */
const STILL_BEFORE = 30;
const kept3: Record<string, boolean | null> = {};
let declared: ReadonlySet<string> = new Set();
let said = "";
let saidRooms = "";
let toldWarp = false;

const get = (name: string): boolean | null => (flags.has(name) ? !!flags.get(name) : null);
/** One of the game's flags or questions (a name ending in _Exp) now; null when it cannot be told. */
function is(name: string): boolean | null {
  try { return name.endsWith("_Exp") ? flags.evaluate(name) : get(name); } catch { return null; }
}

/** The flag for the save just loaded, its first seconds; false: another load came, and it is judged as any other. */
function judgeFresh(flag: string, map: string | null, on: boolean, t: number): boolean {
  if (loading && fresh!.map !== null) {
    if (fresh!.played >= STILL_BEFORE) { lastMap = fresh!.map; fresh = null; return false; }
    fresh = { ...FRESH };
  }
  loading = false;
  const f = fresh!;
  f.map = map;
  // (saved as a Return home brought him here, before the flag could be put out: he came by no boss door)
  const boss = homeward && inDungeon(map, homeward) ? null : sentAtStart(map, true, plan!.bm);
  const sent = boss !== null && f.scene && f.on;
  f.scene = false;
  f.on = on;
  f.played += t;
  if (boss === null && on && flags.set(flag, 0)) log.info(`boss doors: ${flag} put out (left set in the save loaded, in ${map})`);
  if (!sent && f.played < SETTLE) return true;
  fresh = null;
  lastMap = map;
  kept = sent || on ? boss : null;
  if (boss) log.info(`boss doors: the save loaded in ${map}: ${flag} ${kept ? "set: sent there, kept set while Link is there" : "out: walked in"}${sent ? " (set before a scene)" : ""}`);
  return true;
}

/** Link gave a moved boss up (a death, then Return home) and is out of the dungeon: the shut-in flag set for him as he was
 *  sent there is saved, and with it that room asks for no boss at all, so it would not send him on to the one behind it.
 *  Never inside the dungeon, where her fight hangs on it; nor once she is beaten or it cannot be told: the game's own then.
 *  A write that is refused (Longshot throws) or changes nothing is warned of once a start, and nothing else waits for it. */
function unshut(map: string | null): void {
  if (!map) return;
  for (const [boss, shut] of Object.entries(SHUT_IN)) {
    if (inDungeon(map, boss) || get(shut) !== true) { unshutAsked = false; continue; }
    if (!plan!.bm.some(([, b]) => b === boss) || is(BOSS_WON[boss]) !== false) continue;
    let why = unshutAsked ? "written, and still set" : "";
    try {
      if (!flags.set(shut, 0)) why ||= "not taken";
      else if (!unshutAsked) { unshutAsked = true; log.info(`boss doors: ${shut} put out (its boss not beaten, Link in ${map})`); }
    } catch (e) { why = e instanceof Error ? e.message : String(e); }
    if (why && !unshutWarned) { unshutWarned = true; warn(`boss doors: ${shut} cannot be put out in ${map}: ${why}`); }
  }
}
/** the write was taken in the frame before; its failure was told; and where that goes (a test's own) */
let unshutAsked = false, unshutWarned = false, warn = (text: string): void => { log.warn(text); };

function watch(f?: { dt?: number }): void {
  if (!plan?.bf || !plan.bm.length) return;
  const st = state();
  if (st.loading || st.mode !== "play") {
    if (st.loading) loading = true;
    else if (st.mode === "movie" && fresh) fresh.scene = true;
    return;
  }
  const flag = plan.bf;
  try {
    const fixed = !!plan.b?.wf;
    const now = roomFlags(st.map, plan.bm, is, fixed);
    for (const [name, value] of [[BOSS_ROOMS_FLAG, now.rooms], [BOSS_BACK_FLAG, now.back], [BOSS_OWN_FLAG, now.own], [BOSS_QUIET_FLAG, now.quiet],
      [BOSS_WARPS_FLAG, now.warps], [BOSS_WARP_BACK_FLAG, now.warpBack]] as const) {
      if (!declared.has(name)) continue;   // (a plan made before bug 621's fix declares BossRooms alone)
      if (kept3[name] !== value || get(`:${name}`) !== value) {
        if (flags.set(`:${name}`, value ? 1 : 0)) kept3[name] = value;
      }
    }
    const room = plan.bm.find(([r]) => inDungeon(st.map, r));
    const by = (request: boolean, warp: boolean): string => [request ? "by its request" : "", warp ? "by its own blue warp" : ""].filter(Boolean).join(" and ");
    const text = !room ? ""
      : now.rooms || now.warps ? `${room[0]}'s room leads to ${room[1]}'s boss, ${by(now.rooms, now.warps)}`
      : now.back || now.warpBack ? `${room[0]}'s room leads to ${room[1]}'s room, his boss beaten and his warp not ridden, ${by(now.back, now.warpBack)}`
      : now.own ? `${room[0]}'s room is its own boss's (${room[1]}'s boss is finished)`
      : `${room[0]}'s room is quiet (its own boss is beaten${now.quiet ? "" : ", nothing told"})`;
    if (text !== saidRooms) {
      saidRooms = text;
      if (text) log.info(`boss doors: ${text}`);

      // (a question the game does not answer: nothing is done on it, and it is said, once each time the room's state is)
      const mute = fixed ? untold(st.map, plan.bm, is) : [];
      if (mute.length) log.warn(`boss doors: the game does not answer ${mute.join(", ")} in ${st.map}: nothing is done on what is not told (the room leads on as far as the rest says)`);
    }
    // (the room's own blue warp leads on: said on screen as Link comes near it at its height, before he steps into it;
    //  once a visit; never where the warp is the game's own)
    const at = room && warpLeadsOn(now) ? player.state()?.position : null;
    const inRoom = !!(room && at && nearWarp(room[0], at));
    if (inRoom && !toldWarp) { try { notify(warpLeadsWords(room![1]), { key: "willow-woods:bosswarp", seconds: 8 }); } catch { /* (no HUD now) */ } }
    toldWarp = inRoom;
    const on = get(flag);
    if (on === null) { if (said !== "noflag") { said = "noflag"; log.warn(`boss doors: the game has no flag ${flag}`); } return; }
    if (fresh && judgeFresh(flag, st.map, on, ticks(f?.dt)) && fresh) return;   // (not judged yet: nothing written, the save's own is still to come)
    unshut(st.map);
    // (his trip home over, or let go: the save says nothing of it any more. Not before the flag is out)
    if (homeward && !homeLeaves(st.map) && !(on && homeTook(st.map))) { homeward = ""; keepRecord(HOMEWARD_KEY, ""); }
    if (loading && homeTook(st.map)) {
      // (come by a Return home, by no boss door: the flag out before anything here asks it)
      if (on && !flags.set(flag, 0)) return;
      if (on) log.info(`boss doors: ${flag} put out (Return home took Link to ${st.map})`);
      loading = false;
      kept = null;
    } else if (loading || lastMap === null) {
      loading = false;
      // (a load in the room he was sent to, the flag still set: a Try Again there, Link died in its fight: still sent)
      // (the session's first look with the flag set in a moved boss's dungeon: sent there before the game was closed,
      //  the save kept the flag: still sent, so his room's request does not send him on before his fight)
      kept = sentHere(lastMap, st.map, on, plan.bm) ?? (kept && on && inDungeon(st.map, kept) ? kept : null)
        ?? (lastMap === null ? sentAtStart(st.map, on, plan.bm) : null);
      if (kept) log.info(`boss doors: sent to ${kept}'s boss from ${lastMap}: ${flag} kept set while Link is there`);
      else if (on && flags.set(flag, 0)) log.info(`boss doors: ${flag} put out (left set, in ${st.map})`);
    } else if (kept && !on && inDungeon(st.map, kept) && flags.set(flag, 1)) {
      log.info(`boss doors: ${flag} set again in ${kept}'s boss room (its request put it out)`);
    }
    const shut = kept ? SHUT_IN[kept] : undefined;
    // (not for a boss already beaten, Link sent to his room only to ride his warp: nothing there to shut in)
    if (shut && inDungeon(st.map, kept!) && is(BOSS_WON[kept!]) !== true && get(shut) === false && flags.set(shut, 1)) log.info(`boss doors: ${shut} set (its scene did not play)`);
  } catch (e) {
    if (said !== "error") { said = "error"; log.warn(`boss doors: ${e instanceof Error ? e.message : String(e)}`); }
  }
  lastMap = st.map;
}

/** For Return home (goto.ts). In a moved boss's dungeon with the flag set, Link was sent there, by the boss door the seed's
 *  pairs name; with it out he walked in by that dungeon's own door. While he is still there the flag stays as it is: his
 *  room's request would read "walked in" and send him on, and the travel may never come. It is put out in his first frame of
 *  play where he is taken (the game's flags are written in play alone, not in the load). A save made before that frame has
 *  it set, in a dungeon that may be a moved boss's too, so the save's own record says where he was being taken. */
const forHome = {
  behind(): string | null {
    const map = state().map ?? null, row = plan!.bm.find(([, boss]) => inDungeon(map, boss));
    return row && (inDungeon(map, kept ?? "-") || get(plan!.bf!) !== false) ? row[0] : null;
  },
  unsure: (): boolean => fresh !== null && plan!.bm.some(([, boss]) => inDungeon(state().map ?? null, boss)),
  leave(to: string): void { homeward = to; keepRecord(HOMEWARD_KEY, to); },
};

/** Starts keeping the flags for a seed with boss rooms led elsewhere (once). `warned`: a test's own ear for unshut's warning. */
export function startBossDoors(dr: DoorsPlan | undefined, warned = warn): void {
  if (plan || !dr?.bf || !dr.bm.length) return;
  warn = warned;
  plan = dr;
  declared = new Set(bossFlags(dr).map(([id]) => id));
  seedUpdateAsleepToo.on(watch);
  giveBossDoors(forHome);
  try { seedLoaded.on((e) => { fresh = e.slot === null ? null : { ...FRESH }; if (fresh) { kept = null; lastMap = null; loading = false; }
    homeward = String(recordOf(HOMEWARD_KEY) ?? ""); }); }
  catch (e) { log.warn(`boss doors: loads are not told: ${e instanceof Error ? e.message : String(e)}`); }
  log.info(`boss doors: ${dr.bm.length} rooms led elsewhere, the flag ${dr.bf}`);
}
