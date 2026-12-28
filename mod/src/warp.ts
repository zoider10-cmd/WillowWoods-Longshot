// Stage F in play: a boss's blue warp with Dungeon entrances or Boss shuffle, ported from the willow-woods mod's warp.ts
// (Way 1, willow-woods/src/warp.ts; Willow Woods: host/hos_main.c oot_warp_out; the
// owner, 2026-11-28: "have it send to the actual dungeon you entered"). Everything after a fight is the boss's own: its
// scenes, its reward, and where its warp puts Link, in front of the boss's own dungeon. That is not where he came in: he
// walked through a door (Dungeon entrances: maybe another dungeon's) into a dungeon and into its boss's room (Boss
// shuffle: maybe another boss's). So once the warp's scenes are over he is taken on to the outside of the door he came in
// by: the boss's room's dungeon (the plan's boss rooms, `bm`), then the door that dungeon is behind (the plan's doors,
// `dm`), then that door's arrival point outside (DOOR_OUTSIDE). His own door: the game's own place, nothing is done.
//
// A warp is told from any other way out of a boss's dungeon by the last look in it: in the boss's room (BOSS_ROOMS), a
// scene playing (the ride), Link alive (a death's scenes are not a warp). The warp's scenes after it are scenes and map
// changes, so the move waits WAIT seconds in play outside every dungeon. And his
// age: a warp's scenes are in the map of the age the game made the dungeon for, which makes Link that age, so when the
// scenes are over and he is the other age he is made the age he rode the warp at first (player.setAge), then taken to
// the door, in that age's map.
//
// Known to be loose, as Way 1's (its review of 2026-12-11, finding 5): ANY scene in the boss's room with Link alive
// counts, so a boss's intro followed by a quick way out (a warp song played there, if the game runs it as a scene) is
// taken for the ride. It moves him only when the seed moved his door or boss room, or his age changed; and never while the
// game says the boss is not beaten (WarpIO.won, bug 757; Barinade's is not asked).
//
// Permissions: state.read (state, player.state, world.destinations), state.write (world.travel, player.setAge,
// player.setPosition), ui.hud (notify): all held already (mod.toml). No prompt more.
//
// The two tables are Way 1's (its doors.ts BOSS_ROOMS, from Willow Woods's oot_boss_rooms; its warp.ts DOOR_OUTSIDE,
// read 2026-12-06), places in metres: no file of the game's. Pure but for `startWarp` and its IO.

import { flags, state, update } from "longshot/game";
import player, { setAge, setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { notify } from "longshot/ui";
import log from "longshot/log";
import { BOSS_WON, inDungeon, type DoorsPlan } from "./doors.ts";
import { goingFolder, homeTook } from "./goto.ts";
import { menuMode } from "./holdgame.ts";
import { mayWrite, seedLoaded, seedUpdate } from "./seedplay.ts";
import { putLink } from "./shutroom.ts";

type Age = "child" | "adult";
type V3 = { x: number; y: number; z: number };
type Pairs = readonly (readonly [string, string])[];

/** Where Link is put: an overworld folder, the ages it is for (C, A), a point in it (`child`: a child's, where the
 *  place has another for him). */
export interface Place { name: string; folder: string; ages: string; at: [number, number, number]; child?: [number, number, number] }

/** Each dungeon door's outside: its overworld folder and the arrival point the game puts Link at when he walks out of it
 *  (Way 1's, the StartPos of the door's NextStartPosName in the overworld's map files, read 2026-12-06). The adult's
 *  Zora's Fountain point is the child's (bug 291: 22 m off for an adult; Jabu-Jabu's door is the child's pool's).
 *  `child`: where a child is put instead. The Forest Temple's start point is on the ledge before its door, and the
 *  child's map has a wall there that keeps the player off it (FldObj_AirWall_Player_Unridable; the adult's has none):
 *  put there, a child was at once taken into the dungeon behind the door (bug 624, seen in the game, Loop660,
 *  2026-12-23). His point is where the game's own way out of the temple leaves a child standing, on the meadow's
 *  ground before the ledge (measured in that run: -10.513 114.50 -112.77).
 *  The Fire Temple's ledge has two such walls in the child's map alone (FldObj_AirWall_Player, over its start point; bug
 *  776, read in the files, not seen in the game). A child's point is the game's own for the Bolero of Fire (its StartPos
 *  FireBolero, the same in both maps), on the crater's side of them. Whether a child can walk on from that
 *  platform is not known (bug 700: by the map it leads on foot only to the temple's door, which these walls shut to him):
 *  he may need a warp song or the Tracker's Warp here to leave it.
 *  The Ice Cavern's mouth is filled in the child's map alone by boulders that nothing breaks (Land_ZoraFountain_Rock_A_03),
 *  and the adult's point lies in a closed pocket among them (bug 839, measured in the files, not seen in the game). A
 *  child's point is that map's own start point from Zora's Domain (ZoraFountain_FromZoraDomain): by the map's collision
 *  he can walk from it both back to the Domain, 8 m off, and on into the fountain. */
export const DOOR_OUTSIDE: Readonly<Record<string, { folder: string; name: string; ages: string; at: [number, number, number]; child?: [number, number, number] }>> = {
  InsideTheDekuTree: { folder: "KokiriForest", name: "the Deku Tree", ages: "CA", at: [90.04, 115.48, -27.9] },
  DodongoCavern: { folder: "DeathMountainTrail", name: "Dodongo's Cavern", ages: "CA", at: [-44.3, 109.72, -17.63] },
  InsideJabuJabuBelly: { folder: "ZoraFountain", name: "Jabu-Jabu", ages: "CA", at: [11.04, 102.99, -24.48] },
  BottomOfTheWell: { folder: "KakarikoVillage", name: "the well", ages: "CA", at: [-5.78, 85.19, 44.2] },
  ForestTemple: { folder: "SacredForestMeadow", name: "the Forest Temple", ages: "CA", at: [-6.98, 119.19, -116.94], child: [-10.51, 114.5, -112.77] },
  FireTemple: { folder: "DeathMountainCrater", name: "the Fire Temple", ages: "CA", at: [0.6, 113.03, -30.75], child: [0.39, 111.84, -8.63] },
  IceCavern: { folder: "ZoraFountain", name: "the Ice Cavern", ages: "CA", at: [47.22, 107.61, -62.71], child: [-11, 101.63, -24.53] },
  WaterTemple: { folder: "HyruleField", name: "the Water Temple", ages: "CA", at: [-183.1, 103.5, 496.21] },
  ShadowTemple: { folder: "Graveyard", name: "the Shadow Temple", ages: "CA", at: [72.78, 108.5, 2.56] },
  SpiritTemple: { folder: "DesertColossus", name: "the Spirit Temple", ages: "CA", at: [-159.28, 96.18, 10.28] },
  GerudoTrainingGround: { folder: "GerudoFortress", name: "the Gerudo Training Ground", ages: "A", at: [7.84, 110.34, 0.05] },
};

/** Each boss's room's start point in its dungeon's map (Way 1's doors.ts, Willow Woods's oot_boss_rooms); Link within
 *  BOSS_NEAR of it, or of the room's blue warp (WARP_PADS), stands in the room: inBossRoom. */
export const BOSS_ROOMS: Readonly<Record<string, [number, number, number]>> = {
  InsideTheDekuTree: [6.7, 47.0, 67.6], DodongoCavern: [24.0, 73.4, -77.6], InsideJabuJabuBelly: [42.4, 102.0, -98.1],
  ForestTemple: [-6.0, 74.7, -66.0], FireTemple: [-64.5, 102.5, 0.0], WaterTemple: [-4.5, 131.4, -75.3],
  ShadowTemple: [-138.3, -11.5, 22.0], SpiritTemple: [0.0, 135.0, -121.3], InsideGanonCastle: [0.0, 171.1, -11.3],
};
const BOSS_NEAR = 30;

/** Whether Link at `at` stands in `dungeon`'s boss's room. */
/** Each boss room's blue warp, where it stands (the game's placements, read 2026-12-23), in metres. */
export const WARP_PADS: Readonly<Record<string, [number, number, number]>> = {
  InsideTheDekuTree: [21.0, 47.1, 67.6], DodongoCavern: [24.0, 73.2, -63.0], ForestTemple: [0.0, 74.7, -62.5],
  FireTemple: [-80.2, 102.5, 0.1], WaterTemple: [-4.5, 124.5, -91.8], ShadowTemple: [-138.3, -11.5, 30.1],
  SpiritTemple: [0.0, 142.2, -157.9],
};
/** Whether Link at `at` stands in `dungeon`'s boss's room: within BOSS_NEAR of its start point, or of its blue warp
 *  (a ride starts on the warp, and the Spirit Temple's is 37 m from the room's start point, by its door: a ride from
 *  it was not seen as one, and Link not taken to the door he came in by). */
export function inBossRoom(dungeon: string, at: V3): boolean {
  const p = BOSS_ROOMS[dungeon];
  if (!p) return false;
  const near = (q: readonly [number, number, number]): boolean => (q[0] - at.x) ** 2 + (q[1] - at.y) ** 2 + (q[2] - at.z) ** 2 < BOSS_NEAR * BOSS_NEAR;
  return near(p) || (!!WARP_PADS[dungeon] && near(WARP_PADS[dungeon]));
}

const PAD_NEAR = 25, PAD_HIGH = 9;
/** Whether Link at `at` is near `dungeon`'s boss room's blue warp and about at its height: within PAD_NEAR m on the
 *  ground and PAD_HIGH m up or down (the Water Temple's door ledge is 7 m over the drained pool's warp; the floor
 *  over King Dodongo's room 19 m over his, the drop into Bongo Bongo's 22 m). For the notice of a warp that leads on. */
export function nearWarp(dungeon: string, at: V3): boolean {
  const p = WARP_PADS[dungeon];
  if (!p) return false;
  return (p[0] - at.x) ** 2 + (p[2] - at.z) ** 2 < PAD_NEAR * PAD_NEAR && Math.abs(p[1] - at.y) < PAD_HIGH;
}

/** The boss's dungeon a map is in, or null. */
export function bossDungeon(map: string | null): string | null {
  return Object.keys(BOSS_ROOMS).find((d) => inDungeon(map, d)) ?? null;
}

/** The door Link came in by to ride `boss`'s warp: the dungeon of the room he was sent from (`from`: the watch saw
 *  him come from that room's dungeon straight into the boss's, a pair of `bm`: [room's dungeon, boss's]), else the
 *  boss's own dungeon (he walked into it: its own boss fought in his own room, or a cleared room's warp ridden again;
 *  bug 621's review: a moved boss is not always reached from the room that leads to him); then the door that dungeon
 *  is behind (`dm`: [door's dungeon, the dungeon behind it]). */
export function warpOutDoor(boss: string, dm: Pairs, bm: Pairs, from: string | null = null): string {
  const room = from !== null && bm.some(([r, b]) => r === from && b === boss) ? from : boss;
  return dm.find(([, behind]) => behind === room)?.[0] ?? room;
}

/** Where a warp out of `boss`'s room takes Link: the outside of the door he came in by, or null for the game's own place
 *  (his own door, at the age he rode it at). */
export function warpOutPlace(boss: string, aged: boolean, dm: Pairs, bm: Pairs, from: string | null = null): Place | null {
  const door = warpOutDoor(boss, dm, bm, from);
  if (door === boss && !aged) return null;
  const out = DOOR_OUTSIDE[door];
  if (!out) return null;
  return { name: `outside ${out.name}`, folder: out.folder, ages: out.ages, at: out.at, ...(out.child ? { child: out.child } : {}) };
}

const RIDE_WITHIN = 60;   // (seconds: a scene in the boss's room this long before Link leaves the dungeon from it)

/** What the watch keeps from a look in a boss's dungeon: whether Link stands in the boss's room, and when a scene last
 *  played there with him alive (the ride; Way 1's owner run, 2026-12-06: the ride's scene, then a moment in play in the
 *  room, then the load). In a load or the pause, what it had (the warp's fade and load are still in the dungeon's map). */
export function look(was: { atBoss: string | null; sceneAt: number | null }, dungeon: string, mode: string, inRoom: boolean,
                     alive: boolean, now: number): { atBoss: string | null; sceneAt: number | null } {
  if (mode === "play") return inRoom ? { atBoss: dungeon, sceneAt: was.atBoss === dungeon ? was.sceneAt : null } : { atBoss: null, sceneAt: null };
  if (mode === "movie" && inRoom && alive) return { atBoss: dungeon, sceneAt: now };
  return was;
}

/** Whether leaving the dungeon now, after `kept`, was a warp's ride: from the boss's room, a scene there not long before. */
export function rodeOut(kept: { atBoss: string | null; sceneAt: number | null }, now: number): boolean {
  return kept.atBoss !== null && kept.sceneAt !== null && now - kept.sceneAt <= RIDE_WITHIN;
}

/** One look at the game, for the watch. `now` in seconds. */
export interface Look {
  now: number; mode: string; loading: boolean; map: string | null; age: Age | null; at: V3 | null; alive: boolean;
  /** the boss doors' flag now (left out: not known, or no boss room moved) */
  flag?: boolean;
  /** a Go there is on its way: a ride waits for its end */
  waits?: boolean;
  /** he is in the map of the place that Go there takes him to */
  there?: boolean;
  /** he came to this map by a Return home, by no boss door (goto.ts) */
  home?: boolean;
  /** the seconds the save has been played (PlayReport_PlaySecond; null, or left out: not known) */
  clock?: number | null;
}
/** The other thing it asks for: Link made the age he rode at, where he is. */
export interface WarpAge { boss: string; age: Age; titled: boolean }
/** What the watch asks for: Link taken to `place` (first made `age` again when `aged`). */
export interface WarpMove { boss: string; door: string; place: Place; age: Age | null; aged: boolean;
  /** its scenes read as the title a while */
  titled: boolean }

export const WAIT = 3;        // (seconds in play, out of every dungeon, before he is taken)
// (seconds IN PLAY: the last net, for a ride that nothing ended. Scenes, text boxes and the pause do not count: Gohma's alone
//  take 475 s (w2d14), and whoever left the PC in them came back to a ride let go, a child at the wrong door (bug 926).
//  What ends a ride: its move; another dungeon; a save loaded (warpStepper.loaded); the title, then another map; and
//  a game whose seconds played are fewer than at the ride, a new one begun without the title read)
export const GIVE_UP = 900;
/** Seconds in play a ride waits for a Go there (its travel turned down is asked again after 9): longer, he plays on. */
const PLAYED_ON = 12;

/** The watch: fed a look each frame, it says what it saw (`said`, log lines) and, once a ride's scenes are over, the
 *  move (or null: his own door, nothing to do). Pure: the frames' glue is startWarp's. */
export class WarpWatch {
  private atBoss: string | null = null;
  private sceneAt: number | null = null;
  private age: Age | null = null;
  private pending: { boss: string; from: string | null; age: Age | null; out: string | null; titled: boolean; wasTitle: boolean;
    /** waiting for a Go there: the seconds in play so far, and the map they began in */
    played: number; map: string | null;
    /** the seconds in play since the ride (GIVE_UP), and the save's seconds played at it */
    idle: number; clock: number | null;
    /** he is where he went by himself: not taken to the door, his age alone put right */
    stays: boolean } | null = null;
  private last = 0;
  /** the dungeon Link is in, and the room's dungeon he was sent from into it (null: he came in from outside, or the
   *  mod was started with him already inside: then he is taken to be there by its own door, where a reload puts him) */
  private inside: string | null = null;
  private from: string | null = null;
  /** a look with a map was had: a later first look inside a dungeon is not a session's start */
  private seen = false;
  /** he was inside at a session's or a loaded save's first look: whether he was sent is what the flag says. Read at each
   *  look in play, the last standing: a save loaded from the pause menu has its flags written in play, after its map's load
   *  (Longshot's reference/items.md), so for a while it is the game before's */
  private byFlag = false;
  private settled = 0;
  private lastSaid = "";
  /** the save's seconds played, last read in a boss's dungeon */
  private clock: number | null = null;
  constructor(private readonly dm: Pairs, private readonly bm: Pairs) {}

  step(l: Look): { said: string[]; move: WarpMove | null; aged?: WarpAge } {
    const said: string[] = [];
    const past = l.now - this.last;
    this.last = l.now;
    // (the title: a ride's scenes may read as it a while (Kokiri Forest's after Gohma's warp: 28 s, w2d14), so a ride
    //  waiting is kept until the next map tells: the one it came out into, its scenes go on; another, a save loaded)
    if (l.mode === "title") { this.atBoss = null; this.sceneAt = null; if (this.pending) this.pending.titled = this.pending.wasTitle = true; return { said, move: null }; }
    if (this.pending && !this.pending.out && !this.pending.titled && l.map && !bossDungeon(l.map)) this.pending.out = l.map;   // (out by a load with no map yet)
    if (this.pending?.titled && l.map) {
      if (l.map === this.pending.out) this.pending.titled = false;
      else {
        said.push(`warp: ${this.pending.boss}'s warp's scenes left for the title, then ${l.map}: Link is left where he is`);
        this.pending = null;
      }
    }
    const dungeon = bossDungeon(l.map);
    if (dungeon && dungeon !== this.inside) {
      // (straight from a moved room's dungeon into the dungeon of the boss behind it: sent, by its request or its warp)
      this.from = !l.home && this.inside !== null && this.bm.some(([r, b]) => r === this.inside && b === dungeon) ? this.inside : null;
      this.byFlag = !this.seen;
      if (this.from) said.push(`warp: into ${dungeon} from ${this.from}'s boss room`);
      this.inside = dungeon;
    }
    // (the boss doors' flag still set in the save: he was sent here before the game was closed, doors.ts sentAtStart, from
    //  the room that leads to this dungeon's boss)
    if (dungeon && this.byFlag && l.flag !== undefined && (!this.seen || (l.mode === "play" && !l.loading))) {
      const from = l.flag ? this.bm.find(([, b]) => b === dungeon)?.[0] ?? null : null;
      if (from !== this.from) said.push(from ? `warp: into ${dungeon} from ${from}'s boss room (the save's flag)` : `warp: walked into ${dungeon} (the save's flag is out)`);
      this.from = from;
    }
    if (l.map) this.seen = true;
    if (dungeon) {
      const inRoom = !!l.at && inBossRoom(dungeon, l.at);
      ({ atBoss: this.atBoss, sceneAt: this.sceneAt } = look({ atBoss: this.atBoss, sceneAt: this.sceneAt }, dungeon, l.mode, inRoom, l.alive, l.now));
      if (l.age) this.age = l.age;
      if (typeof l.clock === "number") this.clock = l.clock;
      this.pending = null;
      const riding = rodeOut({ atBoss: this.atBoss, sceneAt: this.sceneAt }, l.now);
      const text = `${l.map} ${l.mode}${inRoom ? ", in the boss's room" : ""}${riding ? ", a scene there just now" : ""}`;
      if (text !== this.lastSaid && (inRoom || riding)) said.push(`warp: ${text}`);
      this.lastSaid = text;
      return { said, move: null };
    }
    const rode = rodeOut({ atBoss: this.atBoss, sceneAt: this.sceneAt }, l.now);
    if (this.lastSaid) { said.push(`warp: out of the dungeon into ${l.map ?? "no map"} (${l.mode})${rode ? ", after a ride" : ""}`); this.lastSaid = ""; }
    if (this.atBoss && rode) {
      this.pending = { boss: this.atBoss, from: this.from, age: this.age, out: l.map, titled: false, wasTitle: false, played: 0, map: null, idle: 0, clock: this.clock, stays: false };
      this.settled = 0;
      said.push(`warp: ${this.atBoss}'s boss's warp ridden${this.age ? ` as ${this.age === "child" ? "a child" : "an adult"}` : ""}`);
    }
    this.atBoss = null;
    this.sceneAt = null;
    // (come where a Go there takes him, by it or by the warp: he is where he asked to be. A ride before it still has his
    //  age to put right)
    if (l.there && this.pending) this.pending.stays = true;
    if (l.map) { this.inside = null; this.from = null; }   // (out in a map: the next dungeon is walked into)
    if (!this.pending) return { said, move: null };
    if (l.mode !== "play" || l.loading) { this.settled = 0; return { said, move: null }; }
    const fewer = typeof l.clock === "number" && this.pending.clock !== null && l.clock < this.pending.clock;
    if (fewer || (this.pending.idle += past) > GIVE_UP) {
      said.push(`warp: ${this.pending.boss}'s warp: ${fewer ? `${this.pending.clock} s played at the ride, now ${l.clock}: another game` : "not over in fifteen minutes of play"}: Link is left where he is`);
      this.pending = null;
      return { said, move: null };
    }
    if (l.waits) {
      const p = this.pending;
      this.settled = 0;
      if ((p.played += past) >= WAIT) p.map ??= l.map;
      if (!p.stays && (p.played > PLAYED_ON || (p.map !== null && l.map !== p.map))) {
        p.stays = true;
        said.push(`warp: ${p.boss}'s warp ridden while a Go there waited, and Link has gone on from it: he is not taken to the door`);
      }
      return { said, move: null };
    }
    if (!this.settled) { this.settled = l.now; return { said, move: null }; }
    if (l.now - this.settled < WAIT) return { said, move: null };
    const { boss, age: rodeAge, from, wasTitle, stays } = this.pending;
    this.pending = null;
    const aged = rodeAge !== null && l.age !== null && l.age !== rodeAge;
    if (stays) {
      if (!aged) return { said, move: null };
      said.push(`warp: ${boss}'s boss's warp made Link ${l.age === "child" ? "a child" : "an adult"}: ${rodeAge} again, where he is`);
      return { said, move: null, aged: { boss, age: rodeAge, titled: wasTitle } };
    }
    const place = warpOutPlace(boss, aged, this.dm, this.bm, from);
    const door = warpOutDoor(boss, this.dm, this.bm, from);
    if (!place) { said.push(`warp: ${boss}'s boss was fought by its own door: Link stays where the game put him`); return { said, move: null }; }
    said.push(`warp: ${boss}'s boss was fought by the door of ${door}${aged ? `, and the warp made Link ${l.age === "child" ? "a child" : "an adult"}: ${rodeAge} again` : ""}: to ${place.name}`);
    return { said, move: { boss, door, place, age: rodeAge, aged, titled: wasTitle } };
  }
}

/** The map travel takes Link to for a folder at his age, from Longshot's destinations; null when it has none. */
export function mapFor(folder: string, age: Age, dests: readonly { child: string | null; adult: string | null }[]): string | null {
  for (const d of dests) {
    const m = age === "child" ? d.child : d.adult;
    if (m && inDungeon(m, folder)) return m;
  }
  return null;
}

// ---- in play ----

/** What startWarp does in the game (the tests give their own). */
export interface WarpIO {
  look(now: number): Look;
  travel(map: string): Promise<{ done: boolean; why: string | null }>;
  setAge(age: Age): Promise<{ done: boolean; why: string | null }>;
  setPosition(at: V3): boolean;
  dests(): readonly { child: string | null; adult: string | null }[];
  say(text: string, warn?: boolean): void;
  tell(text: string): void;
  /** seedplay.ts mayWrite (left out: yes): asked when the age's answer comes, before the travel */
  mayWrite?(): boolean;
  /** the folder a Go there on its way takes Link to (goto.ts; null, or left out: none) */
  goingThere?(): string | null;
  /** whether the game says the boss is beaten (null, or left out: not known) */
  won?(boss: string): boolean | null;
}

/** The save's seconds played, the game's own count (standstill.ts reads it too). */
const CLOCK = "PlayReport_PlaySecond";
/** The game's side, for a plan's boss doors' flag (null: no boss room moved). */
export const gameIO = (bf: string | null): WarpIO => ({
  look: (now) => {
    const st = state();
    const p = player.state();
    let flag: boolean | undefined;
    try { if (bf && flags.has(bf)) flag = !!flags.get(bf); } catch { /* (not known now) */ }
    let clock: number | null = null;
    try { const s = flags.has(CLOCK) ? flags.get(CLOCK) : null; if (typeof s === "number") clock = s; } catch { /* (not known now) */ }
    return { now, mode: menuMode(st.mode), loading: !!st.loading, map: st.map ?? null, age: (st.age as Age | null) ?? null,
      at: p?.position ? { x: p.position.x, y: p.position.y, z: p.position.z } : null, alive: (p?.life ?? 0) > 0, flag, home: homeTook(st.map ?? null), clock };
  },
  travel: (map) => travel(map),
  setAge: (age) => setAge(age),
  mayWrite,
  goingThere: () => goingFolder(),
  won: (boss) => {
    const name = BOSS_WON[boss];
    if (!name) return null;
    try { return name.endsWith("_Exp") ? flags.evaluate(name) : flags.has(name) ? !!flags.get(name) : null; } catch { return null; }
  },
  setPosition: (at) => putLink(at, (p) => setPosition(p)),
  dests: () => destinations(),
  say: (text, warn) => (warn ? log.warn(text) : log.info(text)),
  tell: (text) => { try { notify(text, { key: "willow-woods:warp", seconds: 5 }); } catch { /* (no HUD now) */ } },
});

const SETTLE = 5;       // (seconds in the place's map, in play, before he is put: a map's own first scene has begun and ended)
const PUT_GIVE_UP = 60; // (seconds of play: a travel not done by then is said and dropped)
const AGAIN = 2;        // (seconds before a travel turned down for now is asked again)
const SCENE = 3;        // (seconds: a door's own map change is an event too, and shorter)
const TAKEN_ON = 12;    // (seconds after a put: another map within them, he was taken on; Loop660's was 6.6 s after)

/** The frames' glue: the watch's move made (setAge first when aged, then travel, then the point once in play there). */
export function warpStepper(dr: Pick<DoorsPlan, "dm" | "bm">, io: WarpIO): ((dt: number) => void) & { loaded(slot?: number | null): void } {
  let watch = new WarpWatch(dr.dm, dr.bm);
  /** a slot's save was loaded and is not played yet: its looks are the game before's still, or the load's */
  let loading = false;
  let now = 0;
  let going: { place: Place; age: Age; asked: number; settled: number; map: string; again: number;
    /** the travel was taken; since then he was in play in the place's map; and the seconds of a scene there since that play */
    taken: boolean; there: boolean; scene: number } | null = null;
  // (after a put, bug 624: a point in a door's way takes him into the dungeon with no walking. Said in the log, no
  //  more: a player who walks in within TAKEN_ON is said too, and nothing is done about either)
  let put: { place: Place; at: string; when: number; scene: number | null } | null = null;
  /** (in a frame Link steps in alone, goto.ts `steps`: asked in a load or a menu it would outlive a save loaded, bug 981) */
  const ask = (g: NonNullable<typeof going>): void => {
    g.again = 0;
    io.travel(g.map).then((r) => {
      if (r.done) g.taken = true;
      if (r.done || going !== g) { io.say(`warp: travel to ${g.map}: ${JSON.stringify(r)}`); return; }
      // (turned down for now, as another teleport in the last 8 s, seen in the game: asked again in a while, until
      // PUT_GIVE_UP)
      io.say(`warp: travel to ${g.map} not made yet: ${r.why ?? "the game said no"}: asked again in ${AGAIN} s`);
      g.again = now + AGAIN;
    }, (e) => { if (going === g) going = null; io.say(`warp: could not travel: ${e}`, true); });
  };
  const go = (place: Place, age: Age): void => {
    const map = mapFor(place.folder, age, io.dests());
    if (!map) { io.say(`warp: no way to travel to ${place.folder}`, true); return; }
    if (!place.ages.includes(age === "child" ? "C" : "A")) { io.say(`warp: ${place.name} is not there for ${age === "child" ? "young" : "adult"} Link: he stays`, true); return; }
    going = { place, age, asked: now, settled: 0, map, again: now, taken: false, there: false, scene: 0 };   // (asked by the step, below)
    io.tell(`The blue warp takes you ${place.name}.`);
  };
  /** rides begun before the last load are over: an answer that comes late does nothing */
  let load = 0;
  /** the age change a ride asked, turned down for now (the travel's queue: one map change every 8 s) and to be asked again */
  let aging: { age: Age; place: Place | null; asked: number; again: number } | null = null;
  const turn = (a: NonNullable<typeof aging>): void => {
    const from = load;
    const drop = (): void => { if (aging === a) aging = null; };
    a.again = 0;
    io.setAge(a.age).then((r) => {
      // (the answer comes frames later: another save may be loaded by then, or the seed may no longer write)
      if (from !== load || io.mayWrite?.() === false) { drop(); io.say(`warp: ${a.place?.name ?? "his age"}: the ride is dropped (another save, or play is held)`); return; }
      if (!r.done) { a.again = now + AGAIN; aging = a; io.say(`warp: Link's age not put back yet: ${r.why ?? "the game said no"}: asked again in ${AGAIN} s`); return; }
      drop();
      if (a.place) go(a.place, a.age);
    }, (e) => { drop(); io.say(`warp: Link's age could not be put back: ${e}`, true); });
  };
  /** A frame while an age change waits to be asked again. */
  const ageAgain = (a: NonNullable<typeof aging>, l: Look, dt: number): void => {
    if (!a.again) return;   // (asked, its answer to come)
    const there = (io.goingThere?.() ?? null) !== null;
    if (there) a.place = null;   // (he has asked to be taken elsewhere since: his age alone is put right, once he is there)
    if (there || l.mode !== "play" || l.loading) { a.asked += dt; return; }
    if (bossDungeon(l.map)) { aging = null; io.say(`warp: Link went into ${l.map} before his age was put back: he stays as he is`, true); }
    else if (now - a.asked > PUT_GIVE_UP) { aging = null; io.say("warp: Link's age could not be put back in a minute", true); }
    else if (now >= a.again) turn(a);
  };
  /** the boss's dungeon whose last scene seen in it played with him beaten: a ride's is one, a flight's from his fight not */
  let beaten: string | null = null;
  const step = (dt: number): void => {
    now += dt;
    const l = io.look(now);
    const fought = l.mode === "movie" ? bossDungeon(l.map) : null;
    if (fought) beaten = io.won?.(fought) === true ? fought : null;
    if (put) {
      if (now - put.when > TAKEN_ON) put = null;
      else if (l.mode === "movie" && put.scene === null) put.scene = now - put.when;
      else if (l.map && !inDungeon(l.map, put.place.folder)) {
        io.say(`warp: ${put.place.name}: the game took him on into ${l.map} ${(now - put.when).toFixed(1)} s after Link was put at ${put.at}` +
          `${put.scene === null ? "" : ` (a scene began ${put.scene.toFixed(1)} s after)`}: is the point in the door's way?`, true);
        put = null;
      }
    }
    if (going && (io.goingThere?.() ?? null) !== null) {
      // (none was on its way when the ride was asked, so this one is the player's later wish: a Return home most of all)
      io.say(`warp: ${going.place.name}: let go: Link has asked to be taken elsewhere since`);
      going = null;
      return;
    }
    if (going) {
      const g = going, inPlay = l.mode === "play" && !l.loading && l.alive, here = inDungeon(l.map, g.place.folder);
      // (gone on from the door's map by himself: over, he is not moved when he comes back (bug 1130). Not by a scene there,
      //  Saria's on the forest's bridge (bug 822): the move a moved door needs is kept. Nor while the travel is still to be
      //  taken: he can have come out in that very map)
      if (inPlay && !here && g.there && g.scene < SCENE) {
        io.say(`warp: ${g.place.name}: let go: Link was there and has gone on to ${l.map} by himself`);
        going = null;
        return;
      }
      if (here && g.taken) {
        if (inPlay) { g.there = true; g.scene = 0; } else if (l.mode === "movie") g.scene += dt;
      }
      if (l.mode !== "play") going.asked += dt;
      if (now - going.asked > PUT_GIVE_UP) { io.say(`warp: ${going.place.name}: Link did not get there`, true); going = null; }
      else if (l.mode !== "play" || l.loading || !l.alive) going.settled = 0;
      else if (going.again) { if (now >= going.again) ask(going); }
      else if (!inDungeon(l.map, going.place.folder)) going.settled = 0;
      else if (!going.settled) going.settled = now;
      else if (now - going.settled >= SETTLE) {
        const [x, y, z] = going.age === "child" && going.place.child ? going.place.child : going.place.at;
        if (io.setPosition({ x, y, z })) {
          io.say(`warp: Link put ${going.place.name} at ${x} ${y} ${z} in ${l.map}`);
          put = { place: going.place, at: `${x} ${y} ${z}`, when: now, scene: null };
          going = null;
        }
      }
      return;
    }
    if (loading && (l.mode !== "play" || l.loading)) return;
    loading = false;
    if (aging) ageAgain(aging, l, dt);
    // (a Go there on its way: a ride waits for its end, up to a minute with its travel turned down)
    const to = io.goingThere?.() ?? null;
    const { said, move, aged } = watch.step(to === null ? l : { ...l, waits: true, there: inDungeon(l.map, to) });
    for (const s of said) io.say(s);
    const asks = move ?? aged;
    if (!asks) return;
    // (the title was read since the ride, and a New Game may have opened in the very map it came out into: there the boss
    //  is not beaten, and after any ride of his warp he is)
    // (and with him not beaten there was no blue light: Link fled the fight by a song or Farore's Wind, which the game
    //  allows in Volvagia's when he is behind another boss's room, bug 757. Beaten at the ride's own scene, it was one,
    //  though the scenes after it put his quest back)
    if (io.won?.(asks.boss) === false && (asks.titled || beaten !== asks.boss)) {
      io.say(`warp: ${asks.boss}'s boss is not beaten ${asks.titled ? "in this game: a new one," : "yet: no ride of his warp,"} Link stays`);
      return;
    }
    const age = asks.age ?? l.age;
    if (!age) { io.say("warp: Link's age not known: he stays", true); return; }
    if (aged || move?.aged) turn({ age, place: move?.place ?? null, asked: now, again: 0 });
    else if (move) go(move.place, age);
  };
  /** save.loaded: a ride under way was the last save's. Link is not put in the one loaded, and what the watch saw is
   *  forgotten: a scene in a boss's room, then a load out of it, looked like a ride (bug 697). Not for a load of no
   *  slot, the title's: a ride's own scenes read as the title a while (Gohma's, 28 s), and the watch sees to that. */
  return Object.assign(step, { loaded: (slot: number | null = null): void => {
    load++; going = null; put = null; aging = null;
    if (slot !== null) beaten = null;
    if (slot !== null) { watch = new WarpWatch(dr.dm, dr.bm); loading = true; }
  } });
}

let started = false;
/** Starts watching for a boss's warp, for a seed in force that moves a door or a boss room (once a session). */
export function startWarp(dr: DoorsPlan | undefined, io: WarpIO = gameIO(dr?.bf ?? null)): boolean {
  if (started || !dr || (!dr.dm.length && !dr.bm.length)) return false;
  started = true;
  const step = warpStepper(dr, io);
  seedUpdate.on((f: { dt: number }) => step(f.dt));
  try { seedLoaded.on((e) => step.loaded(e.slot)); } catch (e) { log.warn(`warp: loads are not told: ${e instanceof Error ? e.message : String(e)}`); }
  io.say(`warp: watching the bosses' warps (${dr.dm.length} doors, ${dr.bm.length} boss rooms led elsewhere)`);
  return true;
}
