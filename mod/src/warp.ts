// Stage F in play: a boss's blue warp with Dungeon entrances or Boss shuffle, ported from the willow-woods mod's warp.ts
// (Way 1, Hookshot-longshot-mod/longshot-mod/willow-woods/src/warp.ts; Willow Woods: host/hos_main.c oot_warp_out; the
// owner, 2026-11-28: "have it send to the actual dungeon you entered"). Everything after a fight is the boss's own: its
// scenes, its reward, and where its warp puts Link, in front of the boss's own dungeon. That is not where he came in: he
// walked through a door (Dungeon entrances: maybe another dungeon's) into a dungeon and into its boss's room (Boss
// shuffle: maybe another boss's). So once the warp's scenes are over he is taken on to the outside of the door he came in
// by: the boss's room's dungeon (the plan's boss rooms, `bm`), then the door that dungeon is behind (the plan's doors,
// `dm`), then that door's arrival point outside (DOOR_OUTSIDE). His own door: the game's own place, nothing is done.
//
// A warp is told from any other way out of a boss's dungeon by the last look in it: in the boss's room (BOSS_ROOMS), a
// scene playing (the ride), Link alive (a death's scenes are not a warp). The warp's scenes after it are scenes and map
// changes, so the move waits WAIT seconds in play outside every dungeon; GIVE_UP without, and it is let go. And his
// age: a warp's scenes are in the map of the age the game made the dungeon for, which makes Link that age, so when the
// scenes are over and he is the other age he is made the age he rode the warp at first (player.setAge), then taken to
// the door, in that age's map.
//
// Known to be loose, as Way 1's (its review of 2026-12-11, finding 5): ANY scene in the boss's room with Link alive
// counts, so a boss's intro followed by a quick way out (a warp song played there, if the game runs it as a scene) is
// taken for the ride. It moves him only when the seed moved his door or boss room, or his age changed.
//
// Permissions: state.read (state, player.state, world.destinations), state.write (world.travel, player.setAge,
// player.setPosition), ui.hud (notify): all held already (mod.toml). No prompt more.
//
// The two tables are Way 1's (its doors.ts BOSS_ROOMS, from Willow Woods's oot_boss_rooms; its warp.ts DOOR_OUTSIDE,
// read 2026-12-06), places in metres: no file of the game's. Pure but for `startWarp` and its IO.

import { state, update } from "longshot/game";
import player, { setAge, setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { notify } from "longshot/ui";
import log from "longshot/log";
import { inDungeon, type DoorsPlan } from "./doors.ts";

type Age = "child" | "adult";
type V3 = { x: number; y: number; z: number };
type Pairs = readonly (readonly [string, string])[];

/** Where Link is put: an overworld folder, the ages it is for (C, A), a point in it. */
export interface Place { name: string; folder: string; ages: string; at: [number, number, number] }

/** Each dungeon door's outside: its overworld folder and the arrival point the game puts Link at when he walks out of it
 *  (Way 1's, the StartPos of the door's NextStartPosName in the overworld's map files, read 2026-12-06). The adult's
 *  Zora's Fountain point is the child's (bug 291: 22 m off for an adult; Jabu-Jabu's door is the child's pool's). */
export const DOOR_OUTSIDE: Readonly<Record<string, { folder: string; name: string; ages: string; at: [number, number, number] }>> = {
  InsideTheDekuTree: { folder: "KokiriForest", name: "the Deku Tree", ages: "CA", at: [90.04, 115.48, -27.9] },
  DodongoCavern: { folder: "DeathMountainTrail", name: "Dodongo's Cavern", ages: "CA", at: [-44.3, 109.72, -17.63] },
  InsideJabuJabuBelly: { folder: "ZoraFountain", name: "Jabu-Jabu", ages: "CA", at: [11.04, 102.99, -24.48] },
  BottomOfTheWell: { folder: "KakarikoVillage", name: "the well", ages: "CA", at: [-5.78, 85.19, 44.2] },
  ForestTemple: { folder: "SacredForestMeadow", name: "the Forest Temple", ages: "CA", at: [-6.98, 119.19, -116.94] },
  FireTemple: { folder: "DeathMountainCrater", name: "the Fire Temple", ages: "CA", at: [0.6, 113.03, -30.75] },
  IceCavern: { folder: "ZoraFountain", name: "the Ice Cavern", ages: "CA", at: [47.22, 107.61, -62.71] },
  WaterTemple: { folder: "HyruleField", name: "the Water Temple", ages: "CA", at: [-183.1, 103.5, 496.21] },
  ShadowTemple: { folder: "Graveyard", name: "the Shadow Temple", ages: "CA", at: [72.78, 108.5, 2.56] },
  SpiritTemple: { folder: "DesertColossus", name: "the Spirit Temple", ages: "CA", at: [-159.28, 96.18, 10.28] },
  GerudoTrainingGround: { folder: "GerudoFortress", name: "the Gerudo Training Ground", ages: "A", at: [7.84, 110.34, 0.05] },
};

/** Each boss's room's start point in its dungeon's map (Way 1's doors.ts, Willow Woods's oot_boss_rooms); Link within
 *  BOSS_NEAR of it stands in the room (the rooms 20 to 40 m across, no other room of a dungeon so near). */
export const BOSS_ROOMS: Readonly<Record<string, [number, number, number]>> = {
  InsideTheDekuTree: [6.7, 47.0, 67.6], DodongoCavern: [24.0, 73.4, -77.6], InsideJabuJabuBelly: [42.4, 102.0, -98.1],
  ForestTemple: [-6.0, 74.7, -66.0], FireTemple: [-64.5, 102.5, 0.0], WaterTemple: [-4.5, 131.4, -75.3],
  ShadowTemple: [-138.3, -11.5, 22.0], SpiritTemple: [0.0, 135.0, -121.3], InsideGanonCastle: [0.0, 171.1, -11.3],
};
const BOSS_NEAR = 30;

/** Whether Link at `at` stands in `dungeon`'s boss's room. */
export function inBossRoom(dungeon: string, at: V3): boolean {
  const p = BOSS_ROOMS[dungeon];
  if (!p) return false;
  return (p[0] - at.x) ** 2 + (p[1] - at.y) ** 2 + (p[2] - at.z) ** 2 < BOSS_NEAR * BOSS_NEAR;
}

/** The boss's dungeon a map is in, or null. */
export function bossDungeon(map: string | null): string | null {
  return Object.keys(BOSS_ROOMS).find((d) => inDungeon(map, d)) ?? null;
}

/** The door Link came in by to fight `boss`'s boss: the boss's room's dungeon (`bm`: [room's dungeon, boss's]), then the
 *  door that dungeon is behind (`dm`: [door's dungeon, the dungeon behind it]); `boss` itself with neither. */
export function warpOutDoor(boss: string, dm: Pairs, bm: Pairs): string {
  const room = bm.find(([, b]) => b === boss)?.[0] ?? boss;
  return dm.find(([, behind]) => behind === room)?.[0] ?? room;
}

/** Where a warp out of `boss`'s fight takes Link: the outside of the door he came in by, or null for the game's own place
 *  (his own door, at the age he rode it at). */
export function warpOutPlace(boss: string, aged: boolean, dm: Pairs, bm: Pairs): Place | null {
  const door = warpOutDoor(boss, dm, bm);
  if (door === boss && !aged) return null;
  const out = DOOR_OUTSIDE[door];
  if (!out) return null;
  return { name: `outside ${out.name}`, folder: out.folder, ages: out.ages, at: out.at };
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
export interface Look { now: number; mode: string; loading: boolean; map: string | null; age: Age | null; at: V3 | null; alive: boolean }
/** What the watch asks for: Link taken to `place` (first made `age` again when `aged`). */
export interface WarpMove { boss: string; door: string; place: Place; age: Age | null; aged: boolean }

export const WAIT = 3;        // (seconds in play, out of every dungeon, before he is taken)
// (seconds: the warp's scenes not over by then, he is left where he is. Gohma's, in the game (w2d14): play came back
//  491 s after the ride, the Great Deku Tree's death and the Kokiri Emerald)
export const GIVE_UP = 900;

/** The watch: fed a look each frame, it says what it saw (`said`, log lines) and, once a ride's scenes are over, the
 *  move (or null: his own door, nothing to do). Pure: the frames' glue is startWarp's. */
export class WarpWatch {
  private atBoss: string | null = null;
  private sceneAt: number | null = null;
  private age: Age | null = null;
  private pending: { boss: string; age: Age | null; since: number; out: string | null; titled: boolean } | null = null;
  private settled = 0;
  private lastSaid = "";
  constructor(private readonly dm: Pairs, private readonly bm: Pairs) {}

  step(l: Look): { said: string[]; move: WarpMove | null } {
    const said: string[] = [];
    // (the title: a ride's scenes may read as it a while (Kokiri Forest's after Gohma's warp: 28 s, w2d14), so a ride
    //  waiting is kept until the next map tells: the one it came out into, its scenes go on; another, a save loaded)
    if (l.mode === "title") { this.atBoss = null; this.sceneAt = null; if (this.pending) this.pending.titled = true; return { said, move: null }; }
    if (this.pending && !this.pending.out && !this.pending.titled && l.map && !bossDungeon(l.map)) this.pending.out = l.map;   // (out by a load with no map yet)
    if (this.pending?.titled && l.map) {
      if (l.map === this.pending.out) this.pending.titled = false;
      else {
        said.push(`warp: ${this.pending.boss}'s warp's scenes left for the title, then ${l.map}: Link is left where he is`);
        this.pending = null;
      }
    }
    const dungeon = bossDungeon(l.map);
    if (dungeon) {
      const inRoom = !!l.at && inBossRoom(dungeon, l.at);
      ({ atBoss: this.atBoss, sceneAt: this.sceneAt } = look({ atBoss: this.atBoss, sceneAt: this.sceneAt }, dungeon, l.mode, inRoom, l.alive, l.now));
      if (l.age) this.age = l.age;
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
      this.pending = { boss: this.atBoss, age: this.age, since: l.now, out: l.map, titled: false };
      this.settled = 0;
      said.push(`warp: ${this.atBoss}'s boss's warp ridden${this.age ? ` as ${this.age === "child" ? "a child" : "an adult"}` : ""}`);
    }
    this.atBoss = null;
    this.sceneAt = null;
    if (!this.pending) return { said, move: null };
    if (l.now - this.pending.since > GIVE_UP) {
      said.push(`warp: ${this.pending.boss}'s warp's scenes did not end in fifteen minutes: Link is left where he is`);
      this.pending = null;
      return { said, move: null };
    }
    if (l.mode !== "play" || l.loading) { this.settled = 0; return { said, move: null }; }
    if (!this.settled) { this.settled = l.now; return { said, move: null }; }
    if (l.now - this.settled < WAIT) return { said, move: null };
    const { boss, age: rodeAge } = this.pending;
    this.pending = null;
    const aged = rodeAge !== null && l.age !== null && l.age !== rodeAge;
    const place = warpOutPlace(boss, aged, this.dm, this.bm);
    const door = warpOutDoor(boss, this.dm, this.bm);
    if (!place) { said.push(`warp: ${boss}'s boss was fought by its own door: Link stays where the game put him`); return { said, move: null }; }
    said.push(`warp: ${boss}'s boss was fought by the door of ${door}${aged ? `, and the warp made Link ${l.age === "child" ? "a child" : "an adult"}: ${rodeAge} again` : ""}: to ${place.name}`);
    return { said, move: { boss, door, place, age: rodeAge, aged } };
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
}

const GAME: WarpIO = {
  look: (now) => {
    const st = state();
    const p = player.state();
    return { now, mode: st.mode, loading: !!st.loading, map: st.map ?? null, age: (st.age as Age | null) ?? null,
      at: p?.position ? { x: p.position.x, y: p.position.y, z: p.position.z } : null, alive: (p?.life ?? 0) > 0 };
  },
  travel: (map) => travel(map),
  setAge: (age) => setAge(age),
  setPosition: (at) => setPosition(at),
  dests: () => destinations(),
  say: (text, warn) => (warn ? log.warn(text) : log.info(text)),
  tell: (text) => { try { notify(text, { key: "willow-woods-way2:warp", seconds: 5 }); } catch { /* (no HUD now) */ } },
};

const SETTLE = 5;       // (seconds in the place's map, in play, before he is put: a map's own first scene has begun and ended)
const PUT_GIVE_UP = 60; // (seconds: a travel not done by then is said and dropped)
const AGAIN = 2;        // (seconds before a travel turned down for now is asked again)

/** The frames' glue: the watch's move made (setAge first when aged, then travel, then the point once in play there). */
export function warpStepper(dr: Pick<DoorsPlan, "dm" | "bm">, io: WarpIO): (dt: number) => void {
  const watch = new WarpWatch(dr.dm, dr.bm);
  let now = 0;
  let going: { place: Place; asked: number; settled: number; map: string; again: number } | null = null;
  const ask = (g: NonNullable<typeof going>): void => {
    g.again = 0;
    io.travel(g.map).then((r) => {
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
    going = { place, asked: now, settled: 0, map, again: 0 };
    io.tell(`The blue warp takes you ${place.name}.`);
    ask(going);
  };
  return (dt: number) => {
    now += dt;
    const l = io.look(now);
    if (going) {
      if (now - going.asked > PUT_GIVE_UP) { io.say(`warp: ${going.place.name}: Link did not get there`, true); going = null; }
      else if (going.again && now >= going.again) ask(going);
      else if (l.mode !== "play" || l.loading || !inDungeon(l.map, going.place.folder)) going.settled = 0;
      else if (!going.settled) going.settled = now;
      else if (now - going.settled >= SETTLE) {
        const [x, y, z] = going.place.at;
        if (io.setPosition({ x, y, z })) { io.say(`warp: Link put ${going.place.name} at ${x} ${y} ${z} in ${l.map}`); going = null; }
      }
      return;
    }
    const { said, move } = watch.step(l);
    for (const s of said) io.say(s);
    if (!move) return;
    const age = move.age ?? l.age;
    if (!age) { io.say("warp: Link's age not known: he stays", true); return; }
    if (move.aged) {
      io.setAge(age).then((r) => {
        if (r.done) go(move.place, age); else io.say(`warp: Link's age could not be put back: ${r.why ?? "the game said no"}`, true);
      }, (e) => io.say(`warp: Link's age could not be put back: ${e}`, true));
    } else go(move.place, age);
  };
}

let started = false;
/** Starts watching for a boss's warp, for a seed in force that moves a door or a boss room (once a session). */
export function startWarp(dr: DoorsPlan | undefined, io: WarpIO = GAME): boolean {
  if (started || !dr || (!dr.dm.length && !dr.bm.length)) return false;
  started = true;
  const step = warpStepper(dr, io);
  update.on((f: { dt: number }) => step(f.dt));
  io.say(`warp: watching the bosses' warps (${dr.dm.length} doors, ${dr.bm.length} boss rooms led elsewhere)`);
  return true;
}
