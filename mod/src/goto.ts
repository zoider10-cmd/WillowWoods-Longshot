// Go there: Link taken to a check, from the tracker's Checks and Map tabs (the willow-woods mod's goto.ts, ported: the
// check's map for his age, then the place the seed keeps for it, rando_seed.py's "where Link is put"). The world's travel
// first when he is in another map (the game's own map change), then player.setPosition once he is in that map in play,
// with no load, for a moment (SETTLE_SAME, or SETTLE_TRAVEL after a map change), asked again each frame until it takes
// (refused while a menu is open). Then he is turned to face the check for half a second. As drive.ts does: the game
// takes one travel every 8 s, so a travel refused for another one still in progress is asked again 9 s on.
// Never in a boss dream (dream.ts): its end gives Link's own bag back, and taken out before it he would keep the lent one.
//
// The decisions are a small machine (GoThere) with the game's calls given to it, so the checks drive it with no game;
// goThere and startGoThere are the mod's, on longshot's own calls.
//
// Return home goes the same way: the tracker's button for a player with no other way out (bugs 26, 699 and 770). No cheat:
// it leads only to where he can always be, and no seed rule, hint or logic counts on it. Outdoors home; in a dungeon to
// that dungeon's own front door, inside it, by loading its map anew (DUNGEON_ENTRANCES).

import { flags, update } from "longshot/game";
import { trackerState as state } from "./trackerpause.ts";
import player, { setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { list, setRotation } from "longshot/actors";
import { notify } from "longshot/ui";
import log from "longshot/log";
import { save } from "longshot/storage";
import { checkLabel, type Check } from "./checks.ts";
import { isDreamMap } from "./dream.ts";
import { DUNGEON_FOLDERS } from "./flags.ts";
import { menuMode } from "./holdgame.ts";
import { dungeonTitle } from "./keys.ts";
import { adultStartBusy } from "./adultstart.ts";
import { savingOff } from "./finale.ts";
import { SAVE_SEED_WORDS } from "./saveguard.ts";
import { saveIsOthers } from "./saveseed.ts";
import { mayWrite } from "./seedplay.ts";
import { putLink, roomShut, shutRoomsLoaded, startShutRooms, type Shut } from "./shutroom.ts";

type V3 = [number, number, number];
export interface Place {
  name: string; folder: string; ages: string;
  at: V3;
  face?: V3;   // (the check itself, which he is turned to)
  /** Return home's: why not from where he is now, asked at the press, before each travel and before he is put (null: he can) */
  no?(): string | null;
  /** Return home's: what is said instead when he could not be taken out of this map */
  lost?(map: string | null): string | null;
  /** Return home's: he is no more where he asked it (another dungeon, or out of his): let go with nothing said */
  stale?(map: string | null): boolean;
  /** Return home's: the words for a room that is shut, instead of ROOM_SHUT's */
  shut?: string;
  /** a dungeon's entrance: its map is loaded anew though he is in it, and whether he has come out there by that load */
  anew?(): boolean;
  /** Return home's: the boss doors are told that a map change out of the dungeon he is in is asked (bossdoors.ts) */
  leave?(): void;
}

/** Before the strip across the Temple of Time's aisle (x 84.94) where Zelda gives the Light Arrows, a few steps inside the
 *  door: Link stood here in a game run (2026-12-20). */
const BEFORE_ZELDA: V3 = [81.5, 104, -34];
/** Checks whose own place Link must not be put at (no floor under it, or past a scene he has to walk into), by id: where
 *  he is put instead, facing the check. */
const LAND: Readonly<Record<string, V3>> = {
  // (Spirit Temple, room 4's Gold Skulltula hangs on a wall over a gap: before that room's chest; bug 605)
  "9222e742b73d3d2c": [-15.3, 105, -58.4],
  // (bug 673: the Light Arrows and the Prelude of Light, gifts.ts giftHash. Both lie past Zelda's strip, and the Prelude's
  //  scene puts the Sages' quest back to before hers: no Light Arrows and no bridge for good. On foot he meets her first)
  "f1f700003f663137": BEFORE_ZELDA,
  "f1f7000074d493f9": BEFORE_ZELDA,
};

/** A check's Go there place: where the seed puts Link for it (its `at`), or null when it has none. */
export function placeOf(c: Check): Place | null {
  const ok = (p: readonly number[] | undefined): p is V3 => !!p && p.length === 3 && p.every(Number.isFinite);
  if (!ok(c.at) || !c.folder) return null;
  const face: V3 | undefined = ok(c.face) ? [c.face[0], c.face[1], c.face[2]] : undefined;
  const land = LAND[c.id];
  if (land) return { name: checkLabel(c), folder: c.folder, ages: c.ages, at: [...land], face: face ?? [c.at[0], c.at[1], c.at[2]] };
  return { name: checkLabel(c), folder: c.folder, ages: c.ages, at: [c.at[0], c.at[1], c.at[2]], face };
}

/** The yaw (degrees) that turns Link at `from` to face `to`; null when they are the same spot on the ground. */
export function yawTo(from: readonly number[], to: readonly number[]): number | null {
  const dx = to[0] - from[0], dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 0.05) return null;
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

/** Whether a map (KokiriForest_Child) is one of a folder's (KokiriForest). */
export function inFolder(map: string | null | undefined, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

/** DRAFT wording, waits for the owner (2026-12-24; no approved refusal says this; so do the words for a dream, below). */
const SAVING_OFF = "No warp during the castle's escape or the last fight: the game could not save afterwards.";
/** A room shut for a fight, a boss's too (bugs 679 and 743, shutroom.ts). `room`: DRAFT wording, waits for the owner
 *  (2026-12-24; Return home has its own, HOME_WORDS.shut); `light`: the owner's, approved 2026-12-24 (11:56). */
const ROOM_SHUT: Readonly<Record<Shut, string>> = {
  room: "No warp while this room is shut: clear it first, or load your save.",
  light: "No warp from here: step into the blue light first.",   // (the boss beaten: a load leads back to it)
};

export type Dest = { child: string | null; adult: string | null };
/** The map travel takes Link to for a folder at his age, from Longshot's destinations; null when it has none. */
export function mapFor(folder: string, age: "child" | "adult", dests: readonly Dest[]): string | null {
  for (const d of dests) {
    const m = age === "child" ? d.child : d.adult;
    if (m && inFolder(m, folder)) return m;
  }
  return null;
}

// (bug 279 in Willow Woods: young Link taken to the Haunted Wasteland could not travel out again: the game dropped every
// map change from HountedWasteland_Child. A child never comes there in the game; the adult travels in and out.)
export const NO_WAY_BACK: Readonly<Record<string, "child" | "adult">> = { HountedWasteland: "child" };
/** Whether Link of this age, taken to this folder's map, could not travel out of it again. */
export function strands(folder: string, age: "child" | "adult"): boolean {
  return NO_WAY_BACK[folder] === age;
}

// (seconds in the map, in play, with no load, before he is put: in his own map Willow Woods's second and a half; after a
// map change five, so the map's own first scene has begun and ended first (a dungeon's, asked by a trigger past its door:
// Link put away from it early left the screen black, the owner 2026-12-06); an event meanwhile starts the count again)
export const SETTLE_SAME = 1.5;
export const SETTLE_TRAVEL = 5;
export const GIVE_UP = 60;     // (seconds from the press, a menu's left out: not there by then, said and dropped)
export const RETRY = 9;        // (seconds: a travel refused while another is in progress (one every 8 s) is asked again)
const TURN = 0.5;              // (seconds he is turned to the check each frame after he is put)

/** What is said of a Go there in a boss dream. */
const dreaming = (name: string): string => `${name}: not while Link is dreaming.`;

/** What the machine reads and does in the game (the mod's: longshot's own calls; the checks': their own). */
export interface GoDeps {
  state(): { mode: string; loading: boolean; map: string | null; age: "child" | "adult" | null };
  destinations(): readonly Dest[];
  travel(map: string): Promise<{ done: boolean; why: string | null }>;
  setPosition(p: V3): boolean;
  turn(yaw: number): void;
  say(text: string): void;
  /** whether the room Link is in is shut for a fight (left out: no) */
  shut?(): Shut | null;
  /** whether he is in a fight that switches the game's saving off (inFight; left out: no) */
  fight?(): Fight;
  /** whether Link is in the middle of a minigame (left out: no) */
  minigame?(): boolean;
  /** why nothing of the seed's may be done in the save played now (held, below; left out: it may) */
  held?(): string | null;
  /** Link has no life left: "play" is still read for some frames as he falls (left out: he lives) */
  dead?(): boolean;
}

const LOADING = "The game is loading: try again in a moment.";
/** Link is not moved while seedplay.ts mayWrite says no: the save is another seed's, or play is to be held. Start lets a
 *  hold go for the game's menu, and a journey asked under it would be made in that moment. Return home's words for it. */
const held = (io: { mayWrite(): boolean; others(): boolean }): string | null =>
  io.mayWrite() ? null : io.others() ? SAVE_SEED_WORDS.other : LOADING;

/** Whether Longshot may be asked to travel now: a travel is taken at Link's next step and waits up to 30 s for it, over a
 *  save loaded meanwhile too, and nothing takes it back (bug 981). So it is asked while he steps, never in a menu, a scene
 *  or a load: kept here till then, where a load drops it. */
const steps = (st: { mode: string; loading: boolean }): boolean => st.mode === "play" && !st.loading;

/** Where the game is, for a give-up's words */
function st0(d: GoDeps): string { const s = d.state(); return `${s.map ?? "no map"}, ${s.mode}${s.loading ? ", loading" : ""}`; }

/** Whether a travel was refused for another one (the game's one every 8 s, or one not taken yet): asked again then */
export function busyTravel(why: string | null): boolean {
  return !!why && /in progress|another|8 s|replaced/i.test(why);
}

/** How a Go there ended: put (ok, the seconds from the press) or not (the words said) */
export type GoEnd = { name: string; ok: boolean; seconds: number; why: string | null };

export class GoThere {
  now = 0;   // (seconds, from the frames' dt)
  /** Told how each Go there on its way ended (the game run's drive over every check: goalldrive.ts) */
  ended: ((e: GoEnd) => void) | null = null;
  private end(ok: boolean, why: string | null): void {
    const g = this.going;
    this.going = null;
    if (g && this.ended) { try { this.ended({ name: g.place.name, ok, seconds: this.now - g.asked, why }); } catch (e) { log.warn(`go there: ${e}`); } }
  }
  going: { place: Place; asked: number; settled: number; travelled: boolean; retryAt: number | null; trying: boolean;
    /** a load was seen since it was asked (asked of an `anew` place alone) */
    loaded: boolean;
    /** he was in play in the place's map, come by the journey: gone from it since, he went by himself (bug 1130) */
    there: boolean } | null = null;
  /** The folder a Return home last took Link to by a map change, while he is there (or on his way): he came by no boss door. */
  took: string | null = null;
  private facing: { yaw: number; until: number } | null = null;
  constructor(private readonly d: GoDeps) {}

  /** save.loaded: a Go there on its way was asked in the last save. Link is not put in the one loaded. */
  loaded(): void {
    this.took = null;
    if (!this.going) return;
    this.facing = null;
    this.end(false, "another save was loaded");
  }

  /** Why Link can't be taken there now (said to the player), or null: he can. */
  whyNot(place: Place | null, name: string): string | null {
    if (!place) return `${name}: the seed keeps no place to put Link for this check.`;
    const st = this.d.state();
    if (st.mode === "title" || !st.age) return "Load a save first.";
    if (isDreamMap(st.map)) return dreaming(place.name);
    if (this.going) return `Already on the way to ${this.going.place.name}: wait for it (up to a minute).`;
    if (st.mode === "movie") return "A scene is playing: try again when it ends.";
    if (st.loading || st.mode === "loading") return LOADING;
    if (savingOff(st.map)) return SAVING_OFF;
    const no = this.no(place);
    if (no) return no;
    const shut = this.d.shut?.();
    if (shut) return this.shutWords(place, shut);
    const age = st.age;
    if (!place.ages.includes(age === "child" ? "C" : "A")) return `${place.name}: not there for ${age === "child" ? "young" : "adult"} Link. Change age first.`;
    if (inFolder(st.map, place.folder)) return null;
    if (strands(place.folder, age)) return `${place.name}: ${age === "child" ? "young" : "adult"} Link could not travel out of there again. Change age first.`;
    if (!mapFor(place.folder, age, this.d.destinations())) return `${place.name}: no map to travel to for ${place.folder} (the game has no way there for ${age === "child" ? "young" : "adult"} Link).`;
    return null;
  }

  private shutWords(p: Place, shut: Shut): string { return (shut === "room" ? p.shut : null) ?? ROOM_SHUT[shut]; }

  /** Takes Link to the place, or says why not. True when he is on his way. */
  go(place: Place | null, name: string): boolean {
    if (this.d.dead?.()) { log.info(`go there: ${name}: no: Link has no life left`); return false; }   // (no words: he falls)
    const why = this.whyNot(place, name);
    if (why) { this.d.say(why); return false; }
    const p = place!, st = this.d.state();
    this.going = { place: p, asked: this.now, settled: 0, travelled: false, retryAt: null, trying: false, loaded: false, there: false };
    if (!p.anew && inFolder(st.map, p.folder)) { this.going.there = true; this.d.say(`Going to ${p.name}: close the menu if one is open.`); return true; }
    this.going.travelled = true;
    this.d.say(`Going to ${p.name}: travelling there (close the menu if one is open).`);
    if (steps(st)) this.ask(p);
    else this.going.retryAt = this.now;   // (at his next step)
    return true;
  }

  /** What refuses a journey at the press and as it goes on: the place's own reasons, a hold, a minigame. */
  private no(p: Place): string | null {
    const fight = this.d.fight?.();
    return p.no?.() ?? this.d.held?.() ?? (fight === "unsure" ? LOADING : fight ? this.shutWords(p, "room") : this.d.minigame?.() ? HOME_WORDS.minigame : null);
  }

  /** A Go there asked before a door shut behind Link or play was held, or a Return home from where he is no more: let go, and why said. */
  private shutIn(p: Place): boolean {
    const no = this.no(p);
    if (no) { this.d.say(no); this.end(false, no); return true; }
    const shut = this.d.shut?.();
    if (!shut) return false;
    this.d.say(this.shutWords(p, shut));
    this.end(false, "the room is shut");
    return true;
  }

  private lost(p: Place): string | null { return p.lost?.(this.d.state().map) ?? null; }

  private ask(p: Place): void {
    const st = this.d.state();
    // (asked again after another travel, and Link has come into the escape since)
    if (savingOff(st.map)) { this.d.say(SAVING_OFF); this.end(false, "the game's saving is off here"); return; }
    if (this.shutIn(p)) return;
    const map = p.anew ? p.folder : st.age ? mapFor(p.folder, st.age, this.d.destinations()) : null;
    if (!map) { this.d.say(`${p.name}: no map to travel to.`); this.end(false, "no map to travel to"); return; }
    if (p.no) { this.took = p.folder; if (!inFolder(st.map, p.folder)) p.leave?.(); }
    this.d.travel(map).then((r) => {
      if (r.done || this.going?.place !== p) return;
      if (busyTravel(r.why)) {
        this.going.retryAt = this.now + RETRY;
        this.going.there = false;   // (he is not come by it yet)
        this.d.say(`${p.name}: another travel is still in progress (the game takes one every 8 s): trying again in ${RETRY} s.`);
      } else { this.d.say(this.lost(p) ?? `${p.name}: could not travel: ${r.why ?? "the game said no"}.`); this.end(false, `could not travel: ${r.why ?? "the game said no"}`); }
    }, (e) => { if (this.going?.place === p) { this.d.say(`${p.name}: could not travel: ${e instanceof Error ? e.message : String(e)}.`); this.end(false, `could not travel: ${e}`); } });
  }

  /** A frame: the turn, then the wait and Link put. */
  step(dt: number): void {
    this.now += dt;
    if (this.facing) {
      if (this.now > this.facing.until) this.facing = null;
      else { try { this.d.turn(this.facing.yaw); } catch (e) { log.warn(`go there: not turned: ${e}`); this.facing = null; } }
    }
    const g = this.going, st = this.d.state();
    if (this.took && !g && st.mode === "play" && !st.loading && st.map && !inFolder(st.map, this.took)) this.took = null;
    if (!g) return;
    if (st.mode === "paused") g.asked += dt;   // (a menu open: no part of the minute)
    // (he fell asleep on the way: over, not kept for when he wakes)
    if (isDreamMap(st.map) && st.mode !== "title") { const why = dreaming(g.place.name); this.d.say(why); this.end(false, why); return; }
    // (he was there and is in another map, or on his way into one: a wish to go on, not a journey that failed. Within the
    //  place's own map he is put wherever he has walked: the map change can end past a wall, on a ledge or far from the check)
    const left = g.there && (st.loading || !inFolder(st.map, g.place.folder));
    if (left && st.mode !== "title" && (this.now - g.asked > GIVE_UP || (st.mode === "play" && !st.loading))) {
      log.info(`go there: ${g.place.name}: let go: Link was there and has gone on (${st0(this.d)})`);
      this.end(false, `gone on to ${st.map} by himself`);
      return;
    }
    if (this.now - g.asked > GIVE_UP) { this.d.say(this.lost(g.place) ?? `${g.place.name}: Link did not get there (was a menu left open?).`); this.end(false, `not there in ${GIVE_UP} s (in ${st0(this.d)})`); return; }
    // (at the title, a Go there not done is the save before's: the next save loaded is not moved by it)
    if (st.mode === "title") { log.info(`go there: ${g.place.name}: let go at the title`); this.end(false, "the title"); return; }
    if (st.mode === "play" && !st.loading && g.place.stale?.(st.map)) {
      log.info(`go there: ${g.place.name}: let go: Link is in ${st.map} by himself`);
      this.end(false, `gone to ${st.map} by himself`);
      return;
    }
    if (st.loading || st.mode === "loading") g.loaded = true;
    if (this.d.dead?.()) { g.settled = 0; return; }   // (neither asked nor put: the load after it drops it, a fairy lets it go on)
    if (g.retryAt !== null && this.now >= g.retryAt && steps(st)) { g.retryAt = null; if (g.place.anew || !inFolder(st.map, g.place.folder)) { g.loaded = false; g.settled = 0; this.ask(g.place); if (!this.going) return; } }
    if (st.mode !== "play" || st.loading || !inFolder(st.map, g.place.folder)) { g.settled = 0; return; }
    if (g.place.anew) {
      if (g.retryAt !== null) return;
      // (the load ends where he stands when he walks in: there at once, not held for the wait and not put back to it)
      if (g.loaded && g.place.anew()) { log.info(`go there: ${g.place.name}: there, by its map loaded anew`); this.end(true, null); return; }
    }
    if (g.retryAt === null && (!g.place.anew || g.loaded)) g.there = true;
    if (!g.settled) { g.settled = this.now; return; }
    // (no load of a map asked anew within RETRY: the game dropped it, and he is put there in the map as it is)
    if (this.now - g.settled < (!g.travelled ? SETTLE_SAME : g.place.anew && !g.loaded ? RETRY : SETTLE_TRAVEL)) return;
    if (this.shutIn(g.place)) return;
    if (!g.trying) { g.trying = true; log.info(`go there: ${g.place.name}: in play ${(this.now - g.settled).toFixed(1)} s, putting Link`); }
    // (refused while a menu is open: asked again each frame until it takes, up to GIVE_UP, a menu left out)
    if (this.d.setPosition(g.place.at)) {
      log.info(`go there: ${g.place.name} at ${g.place.at.join(" ")}`);
      const yaw = g.place.face ? yawTo(g.place.at, g.place.face) : null;
      if (yaw !== null) this.facing = { yaw, until: this.now + TURN };
      this.end(true, null);
    }
  }
}

// ---- Return home ----

/** Return home's words, all of them, approved by the owner on 2026-12-24 (10:20; `ask.dungeon` and `shut` at 11:11;
 *  `back` and `moat` at 11:56), used exactly. (The guide's line is in GUIDE.md.) `go`: the yes outdoors, `back`: in a dungeon. */
export const HOME_WORDS = {
  button: "Return home",
  ask: { child: "Go home to the Kokiri Forest? Link keeps everything he has.", adult: "Go home to the Temple of Time? Link keeps everything he has.",
    dungeon: "Go back to the entrance of this dungeon? Link keeps everything he has." },
  stay: "Stay here", go: "Go home", back: "Go back",
  moat: "Not now: first pick up what Zelda threw into the moat.",
  shut: "This room has shut. Win the fight first, or load your last save.",
  tomb: "Not from inside the tomb. Walk out first. If the room has shut you in, load your last save.",
  fortress: "Not from inside the Gerudo Fortress. Walk out first.",
  minigame: "Finish the minigame first.",
  wasteland: "The desert would not let Link go. Walk back to the Desert Colossus and try again there.",
} as const;

/** Where Return home takes him in a dungeon (the owner, 2026-12-24): never out of it, but to where he stands when he walks in
 *  by its front door, so that he can walk out by it to wherever that door leads in this seed. The point the door outside
 *  names in the dungeon's own map (tools/test_door_landings.py asks the maps again).
 *  The map is loaded anew, as walking in does. Only put there, he would leave the rooms, lifts, boat and water as they
 *  stood, and a save's Try Again would lead back into the pit he was shut in. No flag of the save is touched either way.
 *  `put`: the Spirit Temple's map change ends on the ledge of its right hand, where he may never have been: there he is
 *  only put at the front door, in the map as it is. */
export const DUNGEON_ENTRANCES: Readonly<Record<string, { at: V3; put?: true }>> = {
  InsideTheDekuTree: { at: [0.22, 101, 14.71] },
  DodongoCavern: { at: [0, 102.44, 41] },
  InsideJabuJabuBelly: { at: [-0.16, 91.67, -0.78] },
  BottomOfTheWell: { at: [0, 106, 45.51] },
  ForestTemple: { at: [0.04, 101.54, 78.42] },
  FireTemple: { at: [0.05, 100, 24.68] },
  IceCavern: { at: [16.72, 102.43, 99.47] },
  WaterTemple: { at: [-4.5, 118.6, 43.61] },
  ShadowTemple: { at: [13.81, 91.14, 63.48] },
  SpiritTemple: { at: [0, 100.25, 7.66], put: true },
  GerudoTrainingGround: { at: [-1.75, 103.04, 11.88] },
  InsideGanonCastle: { at: [0.04, 110.25, 91.59] },
};
const AT_ENTRANCE = 8;   // (metres: come out of the load this near the point, he is there)
/** The dungeon a map is, or null: outdoors. */
const dungeonOf = (map: string | null | undefined): string | null => DUNGEON_FOLDERS.find((d) => inFolder(map, d)) ?? null;

/** Before the door of Link's house: the game's own point for him there (..._MeetSaria_PlayerWarpPosition). Longshot's travel
 *  ends on the bridge, past the wall that keeps a child in the closed forest. An adult's is BEFORE_ZELDA. */
const CHILD_HOME: V3 = [-36.12, 118.33, 13.18];

type Rooms = readonly (readonly [number, number, number, number, number, number])[];   // (middle and size, metres)
const inRooms = (rooms: Rooms, p: V3): boolean => rooms.some((r) => p.every((v, i) => Math.abs(v - r[i]) <= r[i + 3] / 2));
/** Dead Hand's two rooms in the Well, behind a door that is shut to whoever is inside until he is beaten: the game's own
 *  two boxes that nobody warps out of (read in its map 2026-12-24, as all here: tools/test_door_landings.py asks it again).
 *  That door does not take the lock on saving, so it is not one of shutroom.ts's. In two steps of the song's quest, the
 *  first set as Link comes through it, the game's saving is off by the quest itself, and a map change would not end that. */
const DEAD_HAND_ROOMS: Rooms = [[0.002, 96.1704, -103.9195, 24.5717, 11.6339, 23.0102], [-0.3123, 100.9492, -96.6318, 9.7, 21.3911, 15.8563]];
const DEAD_HAND_BEATEN = "BottomOfTheWell_Level_Room_06_Boss_Defeat";
/** The other fights in the middle of a dungeon, by the game's own boxes that nobody warps out of. In the box at the
 *  quest's step the game's saving is off, and a load of the map would not give it back; the step alone says nothing, since
 *  it can stay when the fight is over or left. Dark Link's room also has a flag that is set while it is shut. Ganondorf's
 *  room has no step. `ashore`: the far bank lies in the boat's box too, and there Link is out of the fight: the game
 *  puts the step back by an area on that bank, and should the step stay, nothing holds him (bug 771). (The rooms of the
 *  bosses and the doors that take the lock: shutroom.ts, by the boss it sees. In three of them there is none for a while
 *  though the step is on: before he comes, from the area inside his door on; and in the Spirit Temple Nabooru, the Iron
 *  Knuckle before Twinrova, who is no boss, bug 983. Those have their row here, by the same box.)
 *  A refusal ends with the fight: won, the step moves on; lost or loaded, the save is one from before it, for nothing
 *  saves in it; or by a way out of the box. */
const FIGHTS: readonly { dungeon: string; box: Rooms[number]; ashore?: Rooms[number]; quest?: string; step?: string; flag?: string }[] = [
  { dungeon: "InsideJabuJabuBelly", box: [-32.24, 90.8, -93.35, 30, 30, 30], quest: "Step_Get_StoneOfWater", step: "Step12" },   // Big Octo
  { dungeon: "ForestTemple", box: [-0.11, 104, -3.56, 83.65, 65, 65], quest: "Step_SageOfForest", step: "Step06_1_1" },   // Meg
  { dungeon: "WaterTemple", box: [-78.05, 128.6, -63.29, 100, 100, 100], quest: "Step_SageOfWater", step: "Step07_00", flag: "WaterTemple_DarkLinkRoom_Locked" },
  { dungeon: "WaterTemple", box: [-4.5, 133.24, -91.23, 56.99, 39.16, 55.12], quest: "Step_SageOfWater", step: "Step07_1_Safety" },   // before Morpha
  { dungeon: "ShadowTemple", box: [19.02, 54.83, -59.07, 362.99, 117.45, 112.92], quest: "Step_SageOfShadow", step: "BattleOnShip",
    ashore: [-140.3, 42, -29.67, 44.36, 4, 54.11] },
  { dungeon: "ShadowTemple", box: [-138.51, 24.17, 31.59, 28.96, 72.6, 23.66], quest: "Step_SageOfShadow", step: "BeforeBossRoom" },
  { dungeon: "SpiritTemple", box: [1.05, 160.72, -135.59, 86.04, 55.7, 124.47], quest: "Step_SageOfSpirit", step: "Step08" },   // Nabooru
  { dungeon: "SpiritTemple", box: [1.05, 160.72, -135.59, 86.04, 55.7, 124.47], quest: "Step_SageOfSpirit", step: "Step09" },   // before Twinrova
  { dungeon: "ForestTemple", box: [-0.17, 78.21, -59.37, 37.59, 42.06, 43.51], quest: "Step_SageOfForest", step: "Step07" },   // before Phantom Ganon
  { dungeon: "FireTemple", box: [-80.25, 106.5, 0, 85, 30, 85], quest: "Step_SageOfFire", step: "DefeatBoss" },   // before Volvagia
  { dungeon: "InsideGanonCastle", box: [-0.64, 177.24, -22.76, 45, 44.78, 47.05] },
];
/** Whether Link is in one of FIGHTS; "unsure": the step says so, and where he stands is not known yet. */
type Fight = "in" | "unsure" | null;
function inFight(io: Pick<HomeIo, "map" | "at" | "step" | "flag">): Fight {
  for (const f of FIGHTS) {
    if (!inFolder(io.map(), f.dungeon) || (f.quest && f.step !== io.step(f.quest) && !(f.flag && io.flag(f.flag) === true))) continue;
    const at = io.at();
    if (!at) return "unsure";
    if (inRooms([f.box], at) && !(f.ashore && inRooms([f.ashore], at))) return "in";
  }
  return null;
}
/** The royal tomb, its way in and its three rooms, under the Graveyard's own map: the graves before it are at y 104, the
 *  ledge above it at 108. */
const ROYAL_TOMB: Rooms = [[102, 97, 2.5, 116, 10, 35]];
/** The games Link is in the middle of, by their quests' steps, each in its own maps: the game lets nobody warp or save in
 *  them. A game left another way keeps its step until a load, and refuses nothing elsewhere. Dampe's digging tour has a
 *  `mark` beside its step, put up and out with it: without it the step was only left behind (by Warp here), and refuses
 *  nothing in the Graveyard either (bug 854). The mark goes at a map change and a load, the step at a load alone, by their
 *  numbers in the game's list and the game's own sequences (read, tools/test_door_landings.py; not seen in the game).
 *  A mark the game cannot tell refuses: let go wrongly, the game would save nothing more until a load, and he is not told;
 *  refused wrongly, he may again once he walks out, day comes or he loads. So the child's map alone: no day ends it in the
 *  adult's, where there is no tour. */
const MINIGAMES: Readonly<Record<string, readonly [steps: readonly string[], folders: readonly string[], mark?: string]>> = {
  Step_MiniGame_BombchuBowling: [["Playing"], ["Market"]],
  Step_MiniGame_SequentialChoiceTreasure: [["Playing"], ["Market"]],
  Step_MiniGame_DampeRace: [["Playing", "PlayingSecond"], ["Graveyard"]],
  Step_MiniGame_DiggingHole: [["PlayDiggingHole"], ["Graveyard_Child"], "GraveYard_DiggingHoleTour_Start"],
  Step_MiniGame_Diving: [["Step01"], ["ZoraDomain"]],
  Step_MiniGame_Fishing: [["Step01"], ["HyruleField"]],
  Step_MiniGame_HitTarget: [["Playing"], ["Market", "KakarikoVillage"]],
  Step_Minigame_HorsebackArchery: [["Playing"], ["GerudoFortress"]],
  Step_Minigame_FindOutCucco: [["Playing"], ["HyruleField"]],
  Step_MiniGame_HorseRace: [["Playing"], ["HyruleField"]],
  Step_MiniGame_GambleRace: [["HorseRidingPlaying", "GambleRacePlaying"], ["HyruleField"]],
  Step_Get_Epona: [["GambleRacePlaying"], ["HyruleField"]],
  Step_Market_Item_Bottle_TutorialEvent: [["Playing"], ["Market"]],
};

/** What the boss doors tell (bossdoors.ts gives it, with a seed that moves boss rooms; without one no boss is moved). */
export interface BossDoors {
  /** the dungeon whose boss door led Link to the boss's dungeon he is in, by the seed's own pairs; null: he walked in */
  behind(): string | null;
  /** a save just loaded: that cannot be told yet */
  unsure(): boolean;
  /** Return home asks its map change out of there, to the dungeon `to` */
  leave(to: string): void;
}
let bossDoors: BossDoors | null = null;
export function giveBossDoors(b: BossDoors): void { bossDoors = b; }

/** What Return home asks of the game (the mod's: longshot's own calls; the checks': their own). */
export interface HomeIo extends Partial<BossDoors> {
  map(): string | null;
  /** where he stands (null: not known), asked in the dungeons and the Graveyard only */
  at(): V3 | null;
  /** a flag (null: the game has none of the name; a fight's or Dead Hand's then refuses nothing, a minigame's mark does:
   *  MINIGAMES) */
  flag(name: string): boolean | null;
  /** a quest's step by its name (null: not known) */
  step(quest: string): string | null;
  /** seedplay.ts mayWrite; whether the save is another seed's; whether the start itself is still moving him */
  mayWrite(): boolean;
  others(): boolean;
  startBusy(): boolean;
}

/** Whether Link is in the middle of a minigame. (Go there asks it too: taken off Ingo's paid ride the step stayed set, and
 *  Epona's Song gave no Epona until a load or his "enough", bug 798.) */
const inMinigame = (io: Pick<HomeIo, "map" | "step" | "flag">): boolean =>
  Object.entries(MINIGAMES).some(([quest, [steps, folders, mark]]) => folders.some((f) => inFolder(io.map(), f)) && steps.includes(io.step(quest) ?? "")
    && !(mark && io.flag(mark) === false));

/** Why Link can't go home, or to his dungeon's entrance, from where he is now, or null. */
function homeNo(io: HomeIo): string | null {
  const map = io.map(), here = (folder: string): boolean => inFolder(map, folder);
  const fight = inFight(io);
  if (fight) return fight === "in" ? HOME_WORDS.shut : LOADING;
  if (here("BottomOfTheWell") && io.flag(DEAD_HAND_BEATEN) === false) {
    const at = io.at(), step = io.step("Step_SubEvent_GetStormSong");
    if (step === "BeforeBossRoom" || step === "step04") return HOME_WORDS.shut;
    if (!at) return LOADING;
    if (inRooms(DEAD_HAND_ROOMS, at)) return HOME_WORDS.shut;
  }
  if (here("GerudoFortress")) return HOME_WORDS.fortress;
  if (here("Graveyard")) {
    const at = io.at();
    if (!at) return LOADING;
    if (inRooms(ROYAL_TOMB, at)) return HOME_WORDS.tomb;
  }
  if (inMinigame(io)) return HOME_WORDS.minigame;
  // (from Zelda's escape until he has her ocarina the game's saving is off wherever he is, and going home changes nothing of
  //  that. The scene leaves him beside the moat, the bridge down for good, and the game turns him back when he walks off:
  //  so in that field he can fetch it, and only there it is asked of him)
  if (map === "HyruleField_Child" && io.step("Step_DoorOfTime") === "Step04") return HOME_WORDS.moat;
  if (io.unsure?.()) return LOADING;
  return held(io) ?? (io.startBusy() ? LOADING : null);
}

/** What Return home asks the player, by where Link is. */
export function homeAsk(map: string | null | undefined, age: "child" | "adult"): string {
  return HOME_WORDS.ask[dungeonOf(map) ? "dungeon" : age];
}
/** Its yes. */
export function homeGo(map: string | null | undefined): string { return dungeonOf(map) ? HOME_WORDS.back : HOME_WORDS.go; }

/** Where Return home takes him from the map he is in: his dungeon's entrance, or home at his age. Sent to a moved boss, his
 *  dungeon is the one whose boss door leads to that boss: the boss's own he may never have reached by its front door. */
export function homePlace(age: "child" | "adult", io: HomeIo): Place {
  const here = dungeonOf(io.map()), no = (): string | null => homeNo(io), shut = HOME_WORDS.shut;
  if (here) {
    const dungeon = io.behind?.() ?? here;
    const { at, put } = DUNGEON_ENTRANCES[dungeon];
    const there = (): boolean => { const p = io.at(); return !!p && Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) <= AT_ENTRANCE; };
    return {
      name: dungeonTitle(dungeon), folder: dungeon, ages: "CA", at: [...at], no, shut, stale: (map) => !!map && !inFolder(map, here) && !inFolder(map, dungeon),
      leave: () => io.leave?.(dungeon), ...(put ? null : { anew: there }),
    };
  }
  const child = age === "child";
  return {
    name: child ? "Kokiri Forest" : "Temple of Time", folder: child ? "KokiriForest" : "Market", ages: child ? "C" : "A",
    at: child ? [...CHILD_HOME] : [...BEFORE_ZELDA], no, shut, stale: (map) => dungeonOf(map) !== null,
    // (NO_WAY_BACK: the desert's map may not let a child go)
    lost: (map) => (child && inFolder(map, "HountedWasteland") ? HOME_WORDS.wasteland : null),
  };
}

/** Where Link was last seen, for a press while the tracker holds the game: he is not told then. Of the map he is in only. */
export class LastSeen {
  private last: { map: string; at: V3 } | null = null;
  step(map: string | null, loading: boolean, at: { x: number; y: number; z: number } | null): void {
    if (loading || !map) this.last = null;
    else if (at) this.last = { map, at: [at.x, at.y, at.z] };
  }
  at(map: string | null): V3 | null { return this.last && this.last.map === map ? this.last.at : null; }
  forget(): void { this.last = null; }
}

// ---- the mod's: on longshot's own calls ----

/** Who shows a refusal at the press that asked (the tracker, whose window lies over the notices: bug 821); true: there alone. */
export type Tell = (why: string) => boolean;
let asker: Tell | null = null;
/** `ask`, its refusal (it answers false, the reason said last) shown by `tell`. */
function told(tell: Tell | undefined, ask: () => boolean): boolean {
  if (!tell) return ask();
  const texts: string[] = [];
  asker = (text) => { texts.push(text); return true; };
  let ok = true;
  try { ok = ask(); } finally { asker = null; }
  for (const text of texts) if (ok || !tell(text)) notice(text);
  return ok;
}
function say(text: string): void {
  log.info(`go there: ${text}`);
  if (!asker?.(text)) notice(text);
}
function notice(text: string): void {
  try { notify(text, { key: "willow-woods:go-there", seconds: 5 }); } catch { /* (no HUD now) */ }
}

function dead(): boolean { const me = player.state(); return typeof me?.life === "number" && me.life <= 0 && (me.maxLife ?? 0) > 0; }

const machine: GoThere = new GoThere({
  state: () => { const s = state(); return { mode: menuMode(s.mode), loading: !!s.loading, map: s.map ?? null, age: s.age ?? null }; },
  destinations: () => destinations(),
  travel: (m) => travel(m),
  setPosition: (p) => putLink({ x: p[0], y: p[1], z: p[2] }, (at) => setPosition(at)),
  turn: (yaw) => { const me = list({ type: "Player", limit: 1 })[0]; if (me) setRotation(me.actor, { yaw, pitch: 0, roll: 0 }); },
  say,
  // (the game run's drive over every check is put in a boss's room with no fight won, and goes on from it)
  shut: () => (machine.ended ? null : roomShut()),
  fight: () => (machine.ended ? null : inFight(homeIo)),
  minigame: () => !machine.ended && inMinigame(homeIo),
  held: () => held(homeIo),
  dead,
});

const seen = new LastSeen();
/** A frame: where he is, in the maps it is asked for */
function look(): void {
  const st = state(), map = st.map ?? null;
  if (dungeonOf(map) || inFolder(map, "Graveyard")) seen.step(map, !!st.loading || st.mode === "loading", player.state()?.position ?? null);
  else seen.forget();
}
const homeIo: HomeIo = {
  map: () => state().map ?? null,
  at: () => seen.at(state().map ?? null),
  flag: (name) => { try { return flags.has(name) ? !!flags.get(name) : null; } catch { return null; } },
  step: (quest) => { try { return flags.has(quest) ? flags.enumValue(quest) : null; } catch { return null; } },
  mayWrite, others: saveIsOthers, startBusy: adultStartBusy,
  behind: () => bossDoors?.behind() ?? null, unsure: () => bossDoors?.unsure() ?? false, leave: (to) => bossDoors?.leave(to),
};
/** inMinigame, asked of the game (ammo.ts). */
export const minigameNow = (): boolean => inMinigame(homeIo);
const home = (): Place => homePlace(state().age === "adult" ? "adult" : "child", homeIo);
/** Whether a Return home's map change is asked and `map` not left yet; whether he came to `map` by one */
export const homeLeaves = (map: string | null): boolean => machine.took !== null && !inFolder(map, machine.took);
export const homeTook = (map: string | null): boolean => machine.took !== null && inFolder(map, machine.took);
/** The question the tracker asks now, and its yes */
export const homeGoes = (): string => homeGo(state().map);
export const homeAsks = (age: "child" | "adult"): string => homeAsk(state().map, age);
/** Whether Link can go home now; if not, why is said. */
export function mayGoHome(tell?: Tell): boolean {
  return !dead() && told(tell, () => {
    const p = home(), why = machine.whyNot(p, p.name);
    if (why) say(why);
    return !why;
  });
}
/** Takes him home (the tracker's Return home): true when he is on his way, else the reason was said. */
export function goHome(tell?: Tell): boolean {
  const p = home();
  return told(tell, () => machine.go(p, p.name));
}

let started = false;
/** Watches for Link's arrival (once, from the tracker's start). */
export function startGoThere(): void {
  if (started) return;
  started = true;
  startShutRooms();   // (first: its look at a frame before the machine's)
  update.on((f: { dt: number }) => { look(); machine.step(f.dt); });
  try { save.loaded.on((e) => { shutRoomsLoaded(e.slot); seen.forget(); machine.loaded(); }); } catch (e) { log.warn(`go there: loads are not told: ${e instanceof Error ? e.message : String(e)}`); }
}

/** Takes Link to a check (the tracker's Go there): true when he is on his way, else the reason was said. */
export function goThere(c: Check, tell?: Tell): boolean {
  return told(tell, () => machine.go(placeOf(c), checkLabel(c)));
}

/** The game run's drive: told how each Go there ended */
export function onGoEnd(f: ((e: GoEnd) => void) | null): void { machine.ended = f; }

/** The folder a Go there on its way takes Link to, or null: none is */
export function goingFolder(): string | null {
  return machine.going?.place.folder ?? null;
}

/** Whether a Go there is on its way (the button's words) */
export function goingTo(): string | null {
  return machine.going?.place.name ?? null;
}
