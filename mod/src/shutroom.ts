// The rooms shut for a fight, and when they open (bugs 679 and 743): the shutter doors' rooms, and the eight bosses'.
//
// THE DOORS. 45 of the game's shutter doors (IsDisableSaveAndWarp in the maps) take the game's lock on saving and warping
// as Link goes through one with either of its sides locked, and give it back only as that same door stands there with
// both sides open. A map change does not: Link taken out of such a room by Warp here plays on and can save nowhere until
// he loads. So the mod's own ways are refused (goto.ts) while one is shut.
//
// The lock itself is not told to mods, but all it hangs on is: each side of a door is locked until one of its flags is
// set, and those flags are the save's own, never put back (read 2026-12-24 in the doors' own AI, the rooms' logic and the
// game's flag list). So: SHUT from the step that takes Link across the plane of a door that is locked, OPEN at the frame
// each side has a flag set. Also open, as the game has it: another map, a save loaded, a death; and Dodongo's Cavern's
// upper room left by its fall, where the game lets go by itself. A fall that puts him back into the room is no way out.
//
// Its error: the second or so the door takes to open, the lock on and Link not yet across, is not seen (a scene is
// refused already). A flag this game does not have counts as set: a refusal must never stay for ever.
//
// Of our own map fixes one touches these doors: every seed takes the lock off the Forest Temple's eye switch door
// (EYE_DOOR below; tools/make_fixes.py), so with a seed played that one shuts nothing. None moves one of the doors or
// changes how another's flags are set (all our fixes compared 2026-12-24).
//
// THE BOSSES. In their rooms the game forbids saving and warping by itself, by a box around each (NoEscapeArea in the
// maps, ending at the door). Left in her fight's second half, or after it with the blue warp not ridden, Twinrova's room
// can stay empty and shut for good. The others can be fought again, but one rule is for all: refused in the box while a
// boss or the blue warp stands there, until that warp has been ridden once. So a refusal always has a way on: the fight,
// or the light. With neither there (her room already empty) nothing is refused: Warp here is the only way out of it. And
// with a save loaded in the room itself, where loading again leads nowhere, a boss alone holds nobody, but for Twinrova's
// second half: the load gives that back. Once he is beaten the way on is the light, and the refusal says so ("light").
//
// THE CARPENTERS' GUARDS in the Gerudo Fortress take the same lock, in their scene and with no door. The game has a
// question of its own for each cell (GUARDS): it is yes from that scene, before the lock, and no once the guard is beaten
// (the lock given back just before), once she has thrown Link in prison (the same), and whenever he is out of the cell.
//
// Not covered: Ganondorf's room, and Longshot's own travel. Pure but for what stands under "the mod's" at the end.
// Reads only (state.read, actors.read).

import { flags, update } from "longshot/game";
import { list } from "longshot/actors";
import player from "longshot/player";
import log from "longshot/log";
import { BOSS_WON, WARPS } from "./doors.ts";
import { seedPlayed } from "./seedplay.ts";
import { trackerState } from "./trackerpause.ts";

/** A door: its map's folder, its middle (metres), the way it faces (degrees; which of the two does not matter), and for
 *  each side that locks the flags of which one opens it. `before`: a flag that opens every side when it is set as Link
 *  comes (the fight won in a game before); in the fight itself the door waits for the scene after it. `floor`: under
 *  this height he has left the room. `noSeed`: it takes the lock only with no seed played. */
interface Door { folder: string; at: readonly [number, number, number]; yaw: number; sides: readonly (readonly string[])[]; before?: string; floor?: number; noSeed?: true }
const door = (folder: string, x: number, y: number, z: number, yaw: number, ...sides: string[][]): Door => ({ folder, at: [x, y, z], yaw, sides });

const KD = "Gimmick_DefeatEnemy_Open_", GTG = "GerudoTrainingGround_Dungeon_Room", IGC = "InsideGanonCastle_Dungeon_Room", SHT = "ShadowTemple_RoomB";
const FIRE3 = [["FireTemple_Room03_EventHasPlayed", KD + "FireTemple_03"], ["FireTemple_Room18_HammerSlipPillarIsDead"]];
// (the training ground's room of two ways: whichever of its doors opens first, the room's logic ends the lock)
const GTG5 = [GTG + "05_DefeatEnemy", GTG + "05_EyeSwitch"];
// (placement 0x74fb0489585fe0e2; its fight and its eye switch: our fix sets IsDisableSaveAndWarp false)
const EYE_DOOR: Door = { ...door("ForestTemple", -14.5, 114.5, -59.5, 90, [KD + "ForestTemple_03"]), noSeed: true };
export const DOORS: readonly Door[] = [
  door("InsideTheDekuTree", -10.77, 109.3, 8.64, 95, ["InsideTheDekuTree_RoomB_Cleared"]),
  door("DodongoCavern", 73.53, 100.55, -61.09, 60, [KD + "DodongoCave_01"]),
  door("DodongoCavern", 92.5, 100.55, -32, 0, [KD + "DodongoCave_01"]),
  { ...door("DodongoCavern", 110, 116.21, -15.25, 0, [KD + "DodongoCave_02"]), floor: 110 },
  { ...door("DodongoCavern", 95.95, 116.41, -23.49, 98, [KD + "DodongoCave_02"]), floor: 110 },
  door("InsideJabuJabuBelly", -18.4, 94.42, -131.68, 91, ["Insidejabujabu_Room7_Cleared"], ["InsideJabuJabuBelly_Room09Door"]),
  door("InsideJabuJabuBelly", 15.31, 94.35, -167.86, 131, ["Insidejabujabu_Room12_Cleared"]),
  door("ForestTemple", -58.5, 107, -26.5, 90, [KD + "ForestTemple_02"]),
  door("ForestTemple", -0.03, 105.5, -46.99, 0, [KD + "ForestTemple_01"]),
  EYE_DOOR,
  door("FireTemple", 3.46, 100.04, -33.28, 90, ...FIRE3),
  door("FireTemple", -7.01, 100.04, -21.55, 0, ...FIRE3),
  { ...door("FireTemple", -64.04, 148.04, -6.48, 135, ["FireTemple_Room24_EventHasPlayed"]), before: KD + "FireTemple_01" },
  door("IceCavern", -46.3, 109.57, 25.83, 0, ["IceCavern_Room04_Unlocked"]),
  door("WaterTemple", 35.37, 100, -4.5, 90, ["WaterTemple_Room17_Cleared"], ["WaterTemple_Room18_Cleared"]),
  door("Graveyard", 86.19, 99.93, 2.63, 90, ["RoyalFamilyTomb_Room00_Cleared"]),
  door("Graveyard", 64.32, 97.31, 2.63, 90, ["RoyalFamilyTomb_Room00_Cleared"]),
  door("ShadowTemple", 2.63, 90.42, -17.13, 0, [SHT + "1FC_ShutterOpen", SHT + "1FC_Cleared"]),
  door("ShadowTemple", -61.74, 90.43, -10.12, 90, [SHT + "1FD_Cleared"]),
  door("ShadowTemple", 83.96, 87.21, 13.46, 0, [SHT + "2FB_ShutterOpen", SHT + "2FB_Cleared"]),
  door("ShadowTemple", 118.4, 52.01, 6.36, 90, [SHT + "3FB4FH_Cleared"]),
  door("ShadowTemple", -181.81, 41.31, -25.81, 0, [SHT + "3FB4F_OpenCounter"]),
  door("ShadowTemple", 44.15, 52.51, 33.08, 90, [SHT + "3FB4FF_DefeatKeith"], [SHT + "3FB4FE_Cleared_01"]),
  door("SpiritTemple", -55.8, 132.1, 34.2, 0, ["SpiritTemple_Room12_Unlocked"]),
  door("SpiritTemple", -55.8, 132.1, 8.38, 0, ["SpiritTemple_Room12_Unlocked"]),
  door("SpiritTemple", 55.8, 132.1, 8.46, 0, ["SpiritTemple_Room25_Unlocked"]),
  door("SpiritTemple", 55.8, 132.1, 34.2, 0, ["SpiritTemple_Room25_Unlocked"]),
  door("SpiritTemple", 48.31, 130, -17.5, 90, ["SpiritTemple_Room22_Unlocked_01"]),
  door("SpiritTemple", 29.34, 130, -28.3, 90, ["SpiritTemple_Room22_Unlocked_01"]),
  door("GerudoTrainingGround", 44.4, 98.01, -18, 0, [GTG + "07_DefeatEnemy"]),
  door("GerudoTrainingGround", 24.8, 98.01, -5.4, 90, [GTG + "07_DefeatEnemy"]),
  door("GerudoTrainingGround", 43.28, 98, -72.25, 0, GTG5),
  door("GerudoTrainingGround", 24.73, 98, -82.44, 90, GTG5),
  door("GerudoTrainingGround", -28.39, 98, -5.39, 90, [GTG + "01_DefeatEnemy_A"]),
  door("GerudoTrainingGround", -47.42, 98, -18.6, 0, [GTG + "01_DefeatEnemy_A"]),
  door("InsideGanonCastle", -33.05, 99.74, -21, 90, [IGC + "12_DefeatEnemy"]),
  door("InsideGanonCastle", -48, 99.74, -21, 90, [IGC + "12_DefeatEnemy"]),
  door("InsideGanonCastle", -15.18, 136.25, -24.62, 90, [IGC + "20_Cleared"]),
  door("InsideGanonCastle", 15.18, 137.25, -24.64, 90, [IGC + "20_Cleared"]),
  door("InsideGanonCastle", 0, 143.99, -9.46, 0, [IGC + "22_Cleared"]),
  door("InsideGanonCastle", 0, 142.97, -39.82, 0, [IGC + "22_Cleared"]),
  door("InsideGanonCastle", 15.19, 149.65, -24.64, 90, [IGC + "24_Cleared", IGC + "24_Unlocked"]),
  door("InsideGanonCastle", -15.55, 150.64, -24.63, 90, [IGC + "24_Cleared", IGC + "24_Unlocked"]),
];

/** The bosses' rooms: the game's own boxes that nobody leaves by warping (its middle and its size along x, y and z, metres;
 *  read 2026-12-24 in the maps), by dungeon. */
export const BOSS_BOXES: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
  InsideTheDekuTree: [22.3, 52.8, 68.2, 48.1, 17.2, 52.7], DodongoCavern: [24, 79.5, -60.5, 50, 20, 50],
  InsideJabuJabuBelly: [41.8, 108.7, -112.6, 44, 20, 47], ForestTemple: [-0.2, 78.2, -59.4, 37.6, 42.1, 43.5],
  FireTemple: [-80.2, 106.5, 0, 85, 30, 85], WaterTemple: [-4.5, 133.2, -91.2, 57, 39.2, 55.1],
  ShadowTemple: [-139, -40.8, 28.4, 196.9, 111.3, 187.9], SpiritTemple: [1, 160.7, -135.6, 86, 55.7, 124.5],
};
const inBox = (dungeon: string, p: V3): boolean => {
  const [x, y, z, w, h, d] = BOSS_BOXES[dungeon];
  return Math.abs(p.x - x) <= w / 2 && Math.abs(p.y - y) <= h / 2 && Math.abs(p.z - z) <= d / 2;
};
/** Whether a boss's blue warp has been ridden: the game's own question (doors.ts; Barinade's is the same of his quest) */
const ridden = (dungeon: string): string => WARPS[dungeon]?.[1] ?? "Get_StoneOfWater_IsCompleted_Exp";
/** Whether a boss is beaten: what his room's own logic makes the blue light by (doors.ts; Barinade's of the same kind) */
const won = (dungeon: string): string => BOSS_WON[dungeon] ?? "Get_StoneOfWater_IsAfter_Step13_01_Exp";
const GUARDS = [13, 14, 15, 16].map((n) => `GerudoFortress_IsFightingGerudoThief_NPC_Hylia_0${n}_Adult`);
const TWINROVA = "Enemy_DungeonBoss_Twinrova";   // (the joined one, her second half; before it, Kotake and Koume)
const BETWEEN = 10;   // (seconds in play with neither boss nor warp there: between two of its forms, or before the warp comes)
const LOADED = 5;     // (seconds in play after a save's load that where Link stands is where it put him)

const WIDE = 2.5, DEEP = 5, HIGH = 3;   // (metres: how near its middle Link passes a door: to its side, before it, up or down)
const EDGE = 0.2;                       // (metres of a door's plane that are neither of its sides)
const PUT_AT = 1, PUT_FOR = 1;          // (metres, seconds: Link put somewhere is there; at the latest)
const BACK = 35, BACK_HIGH = 8;         // (metres: after a fall, still in the shut room when put this near its door, inside)

type V3 = { x: number; y: number; z: number };
/** Why Link's room is shut: "room", until its fight is won (or a save loaded); "light", until he rides the blue light. */
export type Shut = "room" | "light";
/** What the watch reads of the game (the mod's: longshot's own calls; the checks': their own). */
export interface ShutIO {
  map(): { map: string | null; loading: boolean; playing: boolean };
  /** where Link is, and his life (null: not told); asked only in a map with such doors */
  link(): { at: V3 | null; life: number | null };
  /** a flag's or a question's (_Exp) value; null: the game has none of the name */
  flag(name: string): boolean | null;
  /** the boss there now (its type; null: none) and whether the blue warp is; asked only in a boss's room */
  boss(): { boss: string | null; warp: boolean };
  /** whether a seed is played: its map fixes are in the game */
  seeded(): boolean;
}

/** Where a point is from a door: before (or behind) its plane, to its side, above it */
function from(d: Door, p: V3): { ahead: number; beside: number; up: number } {
  const a = (d.yaw * Math.PI) / 180, x = p.x - d.at[0], z = p.z - d.at[2];
  return { ahead: x * Math.sin(a) + z * Math.cos(a), beside: x * Math.cos(a) - z * Math.sin(a), up: p.y - d.at[1] };
}

export class ShutRooms {
  private map: string | null = null;
  private doors: readonly Door[] = [];
  private dungeon: string | null = null;
  /** the side of each door near him that Link was last seen on */
  private readonly side = new Map<Door, number>();
  /** the doors that shut behind him, and the side he came in to */
  private readonly behind = new Map<Door, number>();
  private loading = false;
  private dead = false;
  /** the boss's room he is in: what stood there last, and the seconds in play until it is held to be gone */
  private fight: { dungeon: string; boss: string | null; warp: boolean; left: number } | null = null;
  /** seconds in play a save's load is still looked at; and whether it put him in the boss's room he is in */
  private fresh = 0;
  private put = false;
  /** where the mod itself is putting him, and the seconds until he is held to be there */
  private going: { to: V3; left: number } | null = null;
  constructor(private readonly io: ShutIO) {}

  /** Whether the room he is in is shut, and why (null: it is not): the game's saving and warping are off until it opens.
   *  Read now: a menu may have been open since the last step. */
  shut(): Shut | null {
    this.open();
    return this.behind.size > 0 || this.guarded() ? "room" : this.bossHolds();
  }
  private guarded(): boolean {
    return !!this.map?.startsWith("GerudoFortress_") && GUARDS.some((g) => this.io.flag(g) === true);
  }
  private bossHolds(): Shut | null {
    const f = this.fight;
    if (!f || f.left <= 0 || this.io.flag(ridden(f.dungeon)) === true) return null;
    if (f.warp) return "light";
    if (this.put && f.boss !== TWINROVA) return null;
    return this.io.flag(won(f.dungeon)) === true ? "light" : "room";
  }

  /** The mod puts Link at a place in his map: a door between is passed by no step of his, and takes no lock. */
  moved(to: V3): void { this.side.clear(); this.going = { to, left: PUT_FOR }; }

  /** save.loaded of a slot: the lock is the last game's. (Not of none, the title's: a long scene can read as the title for
   *  a while, warp.ts. After a true title a slot is loaded, or a new game's own map comes.) */
  loaded(): void { this.forget(); this.fresh = LOADED; }
  private forget(): void { this.side.clear(); this.behind.clear(); this.dead = false; this.fight = null; this.put = false; this.going = null; }

  private locked(d: Door): boolean {
    if (d.noSeed && this.io.seeded()) return false;
    return d.sides.some((side) => side.every((f) => this.io.flag(f) === false));
  }
  private open(): void {
    for (const d of this.behind.keys()) if (!this.locked(d)) { this.behind.delete(d); log.info(`shut room: ${d.sides[0][0]}: open`); }
  }

  /** A frame of `dt` seconds. */
  step(dt: number): void {
    const { map, loading, playing } = this.io.map();
    if (map && map !== this.map) {
      this.map = map;
      this.doors = DOORS.filter((d) => map === d.folder || map.startsWith(d.folder + "_"));
      this.dungeon = Object.keys(BOSS_BOXES).find((d) => map === d || map.startsWith(d + "_")) ?? null;
      this.forget();
    }
    if (!this.doors.length) return;   // (each boss's dungeon has such a door)
    if (loading) { this.loading = true; this.side.clear(); this.fight = null; this.put = false; return; }
    const l = this.io.link();
    if (!l.at) return;
    if (this.dungeon) this.inBossRoom(this.dungeon, l.at, playing ? dt : 0);
    if (this.loading) {   // (put back in the same map: after a death the game starts afresh; after a fall only elsewhere)
      this.loading = false;
      for (const [d, inside] of this.behind) {
        const p = from(d, l.at);
        if (this.dead || Math.sign(p.ahead) !== inside || Math.hypot(p.ahead, p.beside) > BACK || Math.abs(p.up) > BACK_HIGH) this.behind.delete(d);
      }
    }
    if (l.life !== null) this.dead = l.life <= 0;
    if (this.going) {   // (the game moves him a frame or two after it is asked: where he stands until then says nothing)
      const { to } = this.going;
      this.going.left -= dt;
      if (this.going.left > 0 && Math.hypot(l.at.x - to.x, l.at.z - to.z) > PUT_AT) { this.open(); return; }
      this.going = null;
    }
    for (const d of this.doors) {
      const p = from(d, l.at);
      if (d.floor !== undefined && l.at.y < d.floor) this.behind.delete(d);
      if (Math.abs(p.beside) > WIDE || Math.abs(p.ahead) > DEEP || Math.abs(p.up) > HIGH) { this.side.delete(d); continue; }
      if (Math.abs(p.ahead) < EDGE) continue;
      const now = Math.sign(p.ahead), was = this.side.get(d);
      this.side.set(d, now);
      if (was === undefined || was === now || !this.locked(d) || (d.before && this.io.flag(d.before))) continue;
      this.behind.set(d, now);
      log.info(`shut room: ${d.sides[0][0]}: shut behind Link`);
    }
    this.open();
  }

  private inBossRoom(dungeon: string, at: V3, dt: number): void {
    const here = inBox(dungeon, at);
    if (this.fresh > 0) { this.fresh -= dt; this.put = here; }
    if (!here) { this.fight = null; this.put = false; return; }
    const now = this.io.boss();
    if (now.boss || now.warp) this.fight = { dungeon, ...now, left: BETWEEN };
    else if (this.fight?.warp) this.fight = null;   // (the light was there and is not: nothing to step into)
    else if (this.fight) this.fight.left -= dt;
  }
}

// ---- the mod's: on longshot's own calls ----

const watch = new ShutRooms({
  map: () => { const s = trackerState(); return { map: s.map ?? null, loading: !!s.loading || s.mode === "loading", playing: s.mode === "play" }; },
  link: () => { const p = player.state(); return { at: p?.position ?? null, life: p?.life ?? null }; },
  flag: (name) => { try { return name.endsWith("_Exp") || GUARDS.includes(name) ? flags.evaluate(name) : flags.has(name) ? !!flags.get(name) : null; } catch { return null; } },
  boss: () => ({ boss: list({ typePrefix: "Enemy_DungeonBoss_", limit: 1 })[0]?.type ?? null, warp: list({ file: "Obj_WarpPoint_A_01", limit: 1 }).length > 0 }),
  seeded: seedPlayed,
});

/** Whether Link is in a room shut for a fight, or a boss's with a way on, and why: no warp of the mod's out of it. */
export function roomShut(): Shut | null { return watch.shut(); }

/** Link put at a place in the map he is in by a way of the mod's own, its `set` (player.setPosition): whether the game
 *  took it. */
export function putLink(at: V3, set: (at: V3) => boolean): boolean {
  const taken = set(at);
  if (taken) watch.moved(at);
  return taken;
}

let started = false;
/** Watches the doors Link goes through (once, from goto.ts, with or without a seed). */
export function startShutRooms(): void {
  if (started) return;
  started = true;
  update.on((f: { dt: number }) => watch.step(f.dt));
}
/** save.loaded, told by goto.ts: a slot's (null: the title's, none). */
export function shutRoomsLoaded(slot: number | null | undefined): void { if ((slot ?? null) !== null) watch.loaded(); }
