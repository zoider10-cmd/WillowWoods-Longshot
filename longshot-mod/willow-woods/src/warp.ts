// A boss's blue warp with Dungeon entrances or Boss shuffle (Willow Woods: host/hos_main.c oot_warp_out; the owner,
// 2026-11-28: "have it send to the actual dungeon you entered"). Everything after a fight is the boss's own: its scenes,
// its reward, and where its warp puts Link, in front of the boss's own dungeon. That is not where he came in: he walked
// through a door (Dungeon entrances: maybe another dungeon's) into a dungeon and into its boss's room (Boss shuffle: maybe
// another boss's). So once the warp's scenes are over he is taken on to the outside of the door he came in by: the boss's
// room's dungeon (the seed's boss rooms), then the door that dungeon is behind (the seed's doors), then that door's
// arrival point outside (DOOR_OUTSIDE). His own door: the game's own place, nothing is done.
// A warp is told from any other way out of a boss's dungeon by the last look in it: in the boss's room (doors.ts
// inBossRoom), a scene playing (the ride), Link alive (a death's scenes are not a warp). The warp's scenes after it are
// scenes and map changes, so the move waits for WAIT seconds in play outside every dungeon; GIVE_UP without, and it is
// let go. And his age: a warp's scenes are in the map of the age the game made the dungeon for, which makes Link that age,
// so when the scenes are over and he is the other age he is made the age he rode the warp at first (player.setAge), then
// taken to the door, in that age's map.

import { state, update } from "longshot/game";
import player, { setAge } from "longshot/player";
import log from "longshot/log";
import { BOSS_ROOMS, inBossRoom, type Door } from "./doors.ts";
import { goThere, inFolder, type Place } from "./goto.ts";

/** Each dungeon door's outside: its overworld folder and the arrival point the game puts Link at when he walks out of
 *  it (the StartPos of the door's NextStartPosName in the overworld's map files, read 2026-12-06; tools/rando/rando_seed.py
 *  DUNGEON_DOORS names them). The adult's Zora's Fountain has no Jabu-Jabu: the child's point, as Willow Woods put an
 *  adult by that door (host/hos_main.c oot_jabu_adult). */
export const DOOR_OUTSIDE: Record<string, { folder: string; name: string; ages: string; at: [number, number, number] }> = {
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

/** The door Link came in by to fight the boss of `boss`'s dungeon: the boss's room's dungeon (the boss rooms), then the
 *  door that dungeon is behind (the doors); `boss` itself with neither. By the door's own dungeon. */
export function warpOutDoor(boss: string, doors: readonly Door[], bosses: readonly Door[]): string {
  const room = bosses.find((b) => b.to === boss)?.from ?? boss;
  return doors.find((d) => d.to === room)?.from ?? room;
}

/** Where a warp out of `boss`'s fight takes Link: the outside of the door he came in by, or null for the game's own
 *  place (his own door, at the age he rode it at). */
export function warpOutPlace(boss: string, aged: boolean, doors: readonly Door[], bosses: readonly Door[]): Place | null {
  const door = warpOutDoor(boss, doors, bosses);
  if (door === boss && !aged) return null;
  const out = DOOR_OUTSIDE[door];
  if (!out) return null;
  return { name: `outside ${out.name}`, folder: out.folder, ages: out.ages, at: out.at };
}

const WAIT = 3;        // (seconds in play, out of every dungeon, before he is taken)
const GIVE_UP = 300;   // (seconds: the warp's scenes not over by then, he is left where he is)

let doors: readonly Door[] = [];
let bosses: readonly Door[] = [];
let now = 0;
let atBoss: string | null = null;   // (the dungeon whose boss's room Link stood in at the last look in a dungeon)
let sceneAt: number | null = null;  // (when a scene last played there, Link alive: the ride's)
let age: "child" | "adult" | null = null;
let pending: { boss: string; age: "child" | "adult" | null; since: number } | null = null;
let settled = 0;

/** The boss's dungeon a map is in, or null. */
export function bossDungeon(map: string | null): string | null {
  return Object.keys(BOSS_ROOMS).find((d) => inFolder(map, d)) ?? null;
}

let lastSaid = "";

const RIDE_WITHIN = 60;   // (seconds: a scene in the boss's room this long before Link leaves the dungeon from it)

/** What the watch keeps from a look in a boss's dungeon, `now` in seconds: whether Link stands in the boss's room, and
 *  when a scene last played there with him alive (the warp's ride; the owner's run, 2026-12-06: the ride's scene, then
 *  a moment in play in the room, then the load). In a load or the pause, what it had (the warp's fade and load are
 *  still in the dungeon's map). */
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

function step(f: { dt: number }): void {
  now += f.dt;
  const st = state();
  if (st.mode === "title") { atBoss = null; sceneAt = null; pending = null; return; }
  const dungeon = bossDungeon(st.map);
  if (dungeon) {
    const p = player.state();
    const inRoom = !!p && inBossRoom(dungeon, p.position);
    ({ atBoss, sceneAt } = look({ atBoss, sceneAt }, dungeon, st.mode, inRoom, (p?.life ?? 0) > 0, now));
    if (st.age) age = st.age;
    pending = null;
    const riding = rodeOut({ atBoss, sceneAt }, now);
    const said = `${st.map} ${st.mode}${inRoom ? ", in the boss's room" : ""}${riding ? ", a scene there just now" : ""}`;
    if (said !== lastSaid && (inRoom || riding)) log.info(`warp: ${said}`);
    lastSaid = said;
    return;
  }
  const rode = rodeOut({ atBoss, sceneAt }, now);
  if (lastSaid) { log.info(`warp: out of the dungeon into ${st.map ?? "no map"} (${st.mode})${rode ? ", after a ride" : ""}`); lastSaid = ""; }
  if (atBoss && rode) {
    pending = { boss: atBoss, age, since: now };
    settled = 0;
    log.info(`warp: ${atBoss}'s boss's warp ridden${age ? ` as ${age === "child" ? "a child" : "an adult"}` : ""}`);
  }
  atBoss = null;
  sceneAt = null;
  if (!pending) return;
  if (now - pending.since > GIVE_UP) {
    log.warn(`warp: ${pending.boss}'s warp's scenes did not end in five minutes: Link is left where he is`);
    pending = null;
    return;
  }
  if (st.mode !== "play" || st.loading) { settled = 0; return; }
  if (!settled) { settled = now; return; }
  if (now - settled < WAIT) return;
  const { boss, age: rodeAge } = pending;
  pending = null;
  const aged = rodeAge !== null && st.age !== null && st.age !== rodeAge;
  const place = warpOutPlace(boss, aged, doors, bosses);
  if (!place) { log.info(`warp: ${boss}'s boss was fought by its own door: Link stays where the game put him`); return; }
  log.info(`warp: ${boss}'s boss was fought by the door of ${warpOutDoor(boss, doors, bosses)}${aged ? `, and the warp made Link ${st.age === "child" ? "a child" : "an adult"}: ${rodeAge} again` : ""}: to ${place.name}`);
  const go = (): void => goThere(place, { words: `The blue warp takes you ${place.name}.`, travel: true });
  if (aged && rodeAge) {
    setAge(rodeAge).then((r) => {
      if (r.done) go(); else log.warn(`warp: Link's age could not be put back: ${r.why ?? "the game said no"}`);
    }, (e) => log.warn(`warp: Link's age could not be put back: ${e}`));
  } else go();
}

/** Starts watching for a boss's warp: the seed's doors and boss rooms (none: only his age is put back). */
export function startWarp(seedDoors: readonly Door[], seedBosses: readonly Door[]): void {
  doors = seedDoors;
  bosses = seedBosses;
  update.on(step);
}
