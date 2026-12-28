// A room shut for a fight (bug 679): the door Link comes in by takes the game's lock on saving and warping, and only that
// door, standing open to both sides again, gives it back. Taken out of the room with it on, he plays on and can never save.
// And a boss's room (bug 743): Twinrova's left in her second half, or with her blue warp not ridden, stays empty and shut.
// Here: the tracker's Warp here in the fake game, Link led through the doors by hand (their places, their planes and the
// saved flags their two sides hang on are the game's own, read in its files 2026-12-24). What this cannot show: that the
// game's lock itself comes and goes as those files say.

import type { FakeGame, Tests } from "longshot/testing";
import { frame } from "longshot/game";
import FIXES_TYPED from "../data/fixes_typed.json" with { type: "json" };
import { setSeedPlay } from "../src/seedplay.ts";
import { DOORS, putLink, ShutRooms, type ShutIO } from "../src/shutroom.ts";
import { goThere, goingTo, startGoThere, GoThere, RETRY, SETTLE_SAME, type GoDeps, type Place } from "../src/goto.ts";

type V3 = [number, number, number];
/** A door: its place, the way it faces (degrees) and the map's name */
interface Door { map: string; at: V3; yaw: number }
const DEKU: Door = { map: "InsideTheDekuTree", at: [-10.77, 109.3, 8.64], yaw: 95 };
const DEKU_OPEN = "InsideTheDekuTree_RoomB_Cleared";
const REFUSED = /^No warp while this room is shut/;

/** A point `ahead` metres before (or behind) a door and `beside` metres to its side */
const spot = (d: Door, ahead: number, beside = 0, up = 0): { x: number; y: number; z: number } => {
  const a = (d.yaw * Math.PI) / 180;
  return { x: d.at[0] + Math.sin(a) * ahead + Math.cos(a) * beside, y: d.at[1] + up, z: d.at[2] + Math.cos(a) * ahead - Math.sin(a) * beside };
};
/** Link walks from one side of a door to the other, a third of a metre a step */
async function walk(game: FakeGame, d: Door, from: number, to: number, beside = 0): Promise<void> {
  const n = Math.max(1, Math.round(Math.abs(to - from) / 0.33));
  for (let i = 0; i <= n; i++) { game.setPlayer({ position: spot(d, from + ((to - from) * i) / n, beside) }); await game.frames(1); }
}
/** Warp here to a check of the folder: whether he may go. One on its way is let go by way of the title (goto.ts), and he
 *  is put back where he stood: play is held here with no seed, so the warp itself would wait for ever. */
async function may(game: FakeGame, folder: string): Promise<boolean> {
  const { map } = game.state(), { position, life } = game.player()!;
  let asked: boolean | null = null;
  const press = frame.on(() => { asked ??= goThere({ id: "00000000000000a1", name: "Chest", folder, ages: "CA", at: [1, 2, 3] } as never); });
  await game.frames(2);
  press.off();
  if (!asked) return false;
  game.toTitle();
  await game.waitFor(() => goingTo() === null, 60);
  game.setPlayer({ life: life ?? 12, position: position! });
  game.enterMap(map!, { age: "child" });
  await game.frames(3);
  return true;
}
async function begin(game: FakeGame, d: Door, flags: Record<string, number>, life = 12): Promise<void> {
  await game.start();
  for (const [n, v] of Object.entries(flags)) game.setFlag(n, v, { kind: "bool" });
  game.enterMap(d.map, { age: "child" });
  game.setPlayer({ life, maxLife: 12, position: spot(d, -4) });
  startGoThere();
  await game.frames(3);
}

/** Each boss's room: a place by its door inside it, one just outside, its boss (the game's names, read in its maps) and what
 *  says its blue warp has been ridden */
const ROOMS: readonly [map: string, inside: V3, outside: V3, boss: string, ridden: string][] = [
  ["InsideTheDekuTree", [6.7, 47, 67.6], [-4, 47, 68.3], "Gohma", "Get_StoneOfForest_IsCompleted_Exp"],
  ["DodongoCavern", [24, 73.4, -77.6], [24, 92, -77.6], "Dodongo", "Get_StoneOfFire_IsAfter_EscapeDungeon_Exp"],
  ["InsideJabuJabuBelly", [42.4, 102, -98.1], [42.4, 102, -86], "Barinade", "Get_StoneOfWater_IsCompleted_Exp"],
  ["ForestTemple", [-6, 74.7, -66], [-6, 74.7, -35], "PhantomGanon", "SageOfForest_IsCompleted_Exp"],
  ["FireTemple", [-64.5, 102.5, 0], [-36, 102.5, 0], "Volvagia", "SageOfFire_IsCompleted_Exp"],
  ["WaterTemple", [-4.5, 131.4, -75.3], [-4.5, 131.4, -62], "Morpha", "SageOfWater_IsCompleted_Exp"],
  ["ShadowTemple", [-138.3, -11.5, 22], [-138.5, 42, 21.2], "BongoBongo", "SageOfShadow_IsCompleted_Exp"],
  ["SpiritTemple", [0.5, 136.2, -75.9], [0.5, 136.2, -72], "Koume", "SageOfSpirit_IsCompleted_Exp"],
];
const at3 = ([x, y, z]: V3): { x: number; y: number; z: number } => ({ x, y, z });
const boss = (game: FakeGame, name: string): void => { game.setActor("boss", { type: `Enemy_DungeonBoss_${name}`, file: `Enemy_DungeonBoss_${name}`, life: 40 }); };
const light = (game: FakeGame): void => { game.setActor("warp", { file: "Obj_WarpPoint_A_01" }); };

/** One door of each shape: the flags that open it, set one at a time in this order; `opens`: after how many it is open */
const SHAPES: readonly { name: string; door: Door; flags: readonly string[]; opens: number }[] = [
  { name: "a large door", door: { map: "DodongoCavern", at: [73.53, 100.55, -61.09], yaw: 60 }, flags: ["Gimmick_DefeatEnemy_Open_DodongoCave_01"], opens: 1 },
  { name: "both sides locked", door: { map: "WaterTemple", at: [35.37, 100, -4.5], yaw: -90 }, flags: ["WaterTemple_Room17_Cleared", "WaterTemple_Room18_Cleared"], opens: 2 },
  { name: "two flags for one side", door: { map: "ShadowTemple", at: [83.96, 87.21, 13.46], yaw: 0 }, flags: ["ShadowTemple_RoomB2FB_ShutterOpen", "ShadowTemple_RoomB2FB_Cleared"], opens: 1 },
  { name: "the fight won, its scene still to end", door: { map: "FireTemple", at: [-64.04, 148.04, -6.48], yaw: 135 }, flags: ["Gimmick_DefeatEnemy_Open_FireTemple_01", "FireTemple_Room24_EventHasPlayed"], opens: 2 },
  { name: "the room of two ways", door: { map: "GerudoTrainingGround", at: [24.73, 98, -82.44], yaw: -90 }, flags: ["GerudoTrainingGround_Dungeon_Room05_DefeatEnemy", "GerudoTrainingGround_Dungeon_Room05_EyeSwitch"], opens: 1 },
  { name: "Jabu-Jabu's, with no bars", door: { map: "InsideJabuJabuBelly", at: [15.31, 94.35, -167.86], yaw: -49 }, flags: ["Insidejabujabu_Room12_Cleared"], opens: 1 },
  { name: "a tomb, in a map of his age", door: { map: "Graveyard_Child", at: [86.19, 99.93, 2.63], yaw: -90 }, flags: ["RoyalFamilyTomb_Room00_Cleared"], opens: 1 },
];
/** Every name the watch may ask the game for. All stand in the game's own flag list (read again 2026-12-24); a name that is
 *  not here fails a check, where the mod itself would take the door for open and say nothing. */
const KNOWN = new Set([
  ...["Room03_EventHasPlayed", "Room18_HammerSlipPillarIsDead", "Room24_EventHasPlayed", "BossGroundChange"].map((n) => `FireTemple_${n}`),
  ...["Room01_DefeatEnemy_A", "Room05_DefeatEnemy", "Room05_EyeSwitch", "Room07_DefeatEnemy"].map((n) => `GerudoTrainingGround_Dungeon_${n}`),
  ...["DodongoCave_01", "DodongoCave_02", "FireTemple_01", "FireTemple_03", "ForestTemple_01", "ForestTemple_02", "ForestTemple_03"].map((n) => `Gimmick_DefeatEnemy_Open_${n}`),
  ...["Room12_DefeatEnemy", "Room20_Cleared", "Room22_Cleared", "Room24_Cleared", "Room24_Unlocked"].map((n) => `InsideGanonCastle_Dungeon_${n}`),
  ...["1FC_Cleared", "1FC_ShutterOpen", "1FD_Cleared", "2FB_Cleared", "2FB_ShutterOpen", "3FB4FE_Cleared_01", "3FB4FF_DefeatKeith", "3FB4FH_Cleared",
    "3FB4F_OpenCounter"].map((n) => `ShadowTemple_RoomB${n}`),
  "IceCavern_Room04_Unlocked", "InsideJabuJabuBelly_Room09Door", "Insidejabujabu_Room12_Cleared", "Insidejabujabu_Room7_Cleared",
  "InsideTheDekuTree_RoomB_Cleared", "RoyalFamilyTomb_Room00_Cleared", "SpiritTemple_Room12_Unlocked", "SpiritTemple_Room22_Unlocked_01",
  "SpiritTemple_Room25_Unlocked", "WaterTemple_Room17_Cleared", "WaterTemple_Room18_Cleared",
  // (the bosses beaten, their blue warps ridden, and the fights with the four carpenters' guards)
  "Gohma_DefeatBoss", "DodongoCavern_BossGroundChange", "Get_StoneOfWater_IsAfter_Step13_01_Exp", "SageOfForest_IsAfter_Step08_Exp",
  "SageOfWater_IsAfter_Step07_2_Exp", "SageOfShadow_IsAfter_DefeatBoss_Exp", "SageOfSpirit_IsAfter_Step09_01_Exp", ...ROOMS.map((r) => r[4]),
  ...[13, 14, 15, 16].map((n) => `GerudoFortress_IsFightingGerudoThief_NPC_Hylia_0${n}_Adult`),
]);
/** The watch by itself, on a game made of plain values: Link walked through a door's plane by `walk`. */
class Stand {
  map = "InsideTheDekuTree"; at: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
  playing = true; seeded = false; boss: string | null = null; warp = false;
  readonly set = new Set<string>();
  readonly rooms = new ShutRooms({
    map: () => ({ map: this.map, loading: false, playing: this.playing }), link: () => ({ at: this.at, life: 12 }),
    flag: (name) => { if (!KNOWN.has(name)) throw new Error(`the game has no flag ${name}`); return this.set.has(name); },
    boss: () => ({ boss: this.boss, warp: this.warp }), seeded: () => this.seeded,
  } satisfies ShutIO);
  run(seconds: number): void { for (let t = 0; t < seconds; t += 0.1) this.rooms.step(0.1); }
  walk(d: Door, from: number, to: number): void {
    const n = Math.round(Math.abs(to - from) / 0.33);
    for (let i = 0; i <= n; i++) { this.at = spot(d, from + ((to - from) * i) / n); this.rooms.step(1 / 30); }
  }
}
/** The door every seed turns the lock off at (our own map fix): the Forest Temple's Stalfos and eye switch room */
const EYE: Door = { map: "ForestTemple", at: [-14.5, 114.5, -59.5], yaw: 90 };
const EYE_FLAG = "Gimmick_DefeatEnemy_Open_ForestTemple_03";

const folderOf = (d: Door): string => d.map.replace(/_(Child|Adult)$/, "");

export default {
  "Shut room: bug 679: no Warp here out of the Deku Tree's scrub room, nor inside the tree, until it opens": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, { [DEKU_OPEN]: 0 });
      assert.equal(await may(game, "InsideTheDekuTree"), true, "before the door: as before");
      await walk(game, DEKU, -4, 6);
      assert.equal(await may(game, "InsideTheDekuTree"), false, "in the room: refused in the same dungeon");
      game.setPlayer({ position: spot(DEKU, 12, 9, 2) });
      await game.frames(200);
      assert.equal(await may(game, "InsideTheDekuTree"), false, "anywhere in the room, however long");
      game.setFlag(DEKU_OPEN, 1, { kind: "bool" });
      await game.frames(2);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "the scrub beaten: at once");
      await walk(game, DEKU, 6, -4);
      await walk(game, DEKU, -4, 6);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "and for good");
    },
  },

  "Shut room: bug 679: each kind of door shuts its room, whichever way he comes, and its own flags open it": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, Object.fromEntries(SHAPES.flatMap((s) => s.flags.map((f) => [f, 0]))));
      for (const s of SHAPES) {
        for (const way of [1, -1]) {
          for (const f of s.flags) game.setFlag(f, 0, { kind: "bool" });
          game.setPlayer({ position: spot(s.door, -4 * way) });
          game.enterMap(s.door.map);
          await game.frames(3);
          assert.equal(await may(game, folderOf(s.door)), true, `${s.name}: before it`);
          await walk(game, s.door, -4 * way, 5 * way);
          assert.equal(await may(game, folderOf(s.door)), false, `${s.name}: in the room`);
          for (let i = 0; i < s.flags.length; i++) {
            game.setFlag(s.flags[i], 1, { kind: "bool" });
            await game.frames(2);
            assert.equal(await may(game, folderOf(s.door)), i + 1 >= s.opens, `${s.name}: ${s.flags[i]} set`);
          }
        }
      }
    },
  },

  "Shut room: a door already open, a wall beside it, a floor under it and a door never passed shut nothing": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, { [DEKU_OPEN]: 1, Gimmick_DefeatEnemy_Open_FireTemple_01: 1, FireTemple_Room24_EventHasPlayed: 0 });
      await walk(game, DEKU, -4, 6);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "the room cleared before");
      // (won in a game before, its scene never played: the door is open from the start)
      const fire = SHAPES[3].door;
      game.setPlayer({ position: spot(fire, -4) });
      game.enterMap(fire.map);
      await game.frames(2);
      await walk(game, fire, -4, 5);
      assert.equal(await may(game, "FireTemple"), true, "the Fire Temple's, won before");

      game.setFlag(DEKU_OPEN, 0, { kind: "bool" });
      game.setPlayer({ position: spot(DEKU, -4) });
      game.enterMap(DEKU.map);
      await game.frames(2);
      await walk(game, DEKU, -4, -0.6);
      await walk(game, DEKU, -0.6, -4);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "up to the door and back");
      await walk(game, DEKU, -4, 6, 4);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "past its plane, 4 m beside it");
      game.setPlayer({ position: spot(DEKU, -2, 0, -9) }); await game.frames(1);
      game.setPlayer({ position: spot(DEKU, 2, 0, -9) }); await game.frames(1);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "a floor below");
      // (put there by another warp: no door passed, no lock)
      game.setPlayer({ position: spot(DEKU, -20) }); await game.frames(1);
      game.setPlayer({ position: spot(DEKU, 8) }); await game.frames(1);
      assert.equal(await may(game, "InsideTheDekuTree"), true, "put in the room by no door");
    },
  },

  "Shut room: a save loaded, another map, a death and Dodongo's Cavern's fall end it; a fall back into the room does not": {
    fake: true, run: async (game, assert) => {
      const cave: Door = { map: "DodongoCavern", at: [110, 116.21, -15.25], yaw: 180 };
      await begin(game, DEKU, { [DEKU_OPEN]: 0, Gimmick_DefeatEnemy_Open_DodongoCave_02: 0 });
      const shut = async (d: Door): Promise<void> => {
        game.setPlayer({ life: 12, position: spot(d, -4) });
        game.enterMap(d.map);
        await game.frames(3);
        await walk(game, d, -4, 5);
        assert.equal(await may(game, d.map), false, `${d.map}: shut`);
      };
      const reload = async (d: Door, ahead: number, up = 0): Promise<void> => {
        game.setState({ mode: "loading" });
        await game.frames(5);
        game.setPlayer({ life: 12, position: spot(d, ahead, 0, up) });
        game.enterMap(d.map);
        await game.frames(5);
      };
      await shut(DEKU);
      await reload(DEKU, 3);
      assert.equal(await may(game, DEKU.map), false, "fallen, and back in the shut room");
      await reload(DEKU, -30);
      assert.equal(await may(game, DEKU.map), true, "back outside it");

      await shut(DEKU);
      game.setPlayer({ life: 0 });
      await game.frames(5);
      await reload(DEKU, 3);
      assert.equal(await may(game, DEKU.map), true, "dead, and playing on");

      await shut(DEKU);
      game.setPlayer({ life: 0 });
      await game.frames(5);
      game.setPlayer({ life: 6 });   // (a fairy)
      await game.frames(5);
      assert.equal(await may(game, DEKU.map), false, "raised by a fairy in the room");
      await reload(DEKU, 3);
      assert.equal(await may(game, DEKU.map), false, "and fallen after it");

      game.enterMap("KokiriForest_Child");
      await game.frames(3);
      assert.equal(await may(game, "KokiriForest"), true, "in another map");

      await shut(cave);
      game.setPlayer({ position: spot(cave, 8, 0, -15) });
      await game.frames(3);
      assert.equal(await may(game, "DodongoCavern"), true, "down in the room below, where the game itself lets go");

      await shut(DEKU);
      game.loadSlot(1);
      await game.frames(5);
      game.setPlayer({ life: 12, position: spot(DEKU, 5) });
      game.enterMap(DEKU.map);
      await game.frames(5);
      assert.equal(await may(game, DEKU.map), true, "a save loaded");
    },
  },

  "Shut room: a flag the game does not have never keeps Link from warping": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, {});
      await walk(game, DEKU, -4, 6);
      assert.equal(await may(game, "InsideTheDekuTree"), true);
    },
  },

  "Shut room: Warp here says why, out of the map and within it, and one asked before the door shuts is let go behind it": async (_game, assert) => {
    let shut: "room" | "light" | null = null;
    const st = { mode: "play", loading: false, map: "InsideTheDekuTree", age: "child" as const };
    const said: string[] = [], travels: string[] = [], puts: unknown[] = [];
    const deps: GoDeps = {
      state: () => st, destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }],
      travel: async (m) => { travels.push(m); return { done: false, why: "another teleport is still in progress (one every 8 s)" }; },
      setPosition: (p) => { puts.push(p); return true; }, turn: () => {}, say: (t) => { said.push(t); }, shut: () => shut,
    };
    // (each asked in the shut room: in play and with a menu open, to another map and within this one)
    const place = (folder: string): Place => ({ name: "Chest", folder, ages: "C", at: [1, 2, 3] });
    for (const mode of ["play", "paused"]) {
      for (const folder of ["InsideTheDekuTree", "KokiriForest"]) {
        const m = new GoThere(deps);
        shut = "room"; st.mode = mode; said.length = 0;
        assert.equal(m.go(place(folder), "Chest"), false, `${folder}, ${mode}: refused`);
        for (let t = 0; t < 3; t += 1 / 30) { m.step(1 / 30); await Promise.resolve(); }
        assert.deepEqual([puts.length, travels.length, m.going, said.length], [0, 0, null, 1], `${folder}, ${mode}: nothing asked`);
        assert.match(said[0], REFUSED, `${folder}, ${mode}: said why`);
      }
    }
    st.mode = "play";
    // (and asked before the door shut)
    for (const [folder, seconds, asked] of [["InsideTheDekuTree", SETTLE_SAME, 0], ["KokiriForest", RETRY, 1]] as const) {
      const m = new GoThere(deps);
      shut = null; said.length = travels.length = 0;
      assert.equal(m.go(place(folder), "Chest"), true, `${folder}: asked outside the room`);
      for (let t = 0; t < seconds / 2; t += 1 / 30) { m.step(1 / 30); await Promise.resolve(); }
      shut = "room";
      for (let t = 0; t < seconds + 1; t += 1 / 30) { m.step(1 / 30); await Promise.resolve(); }
      assert.deepEqual([puts.length, travels.length, m.going], [0, asked, null], `${folder}: not put, not asked again`);
      assert.match(said[said.length - 1], REFUSED, `${folder}: said why`);
    }
  },

  "Shut room: bug 743: no Warp here out of any of the eight bosses' rooms while the boss or the blue warp is there": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, Object.fromEntries(ROOMS.map((r) => [`Test_${r[0]}`, 0])));
      game.setGameDataList({ boolExps: Object.fromEntries(ROOMS.map((r) => [r[4], [[0, `Test_${r[0]}`]]])) });
      for (const [map, inside, outside, name, rode] of ROOMS) {
        game.setPlayer({ position: at3(outside) });
        game.enterMap(map);
        boss(game, name);
        await game.frames(3);
        assert.equal(await may(game, map), true, `${name}: outside the door`);
        game.setPlayer({ position: at3(inside) });
        await game.frames(3);
        assert.equal(await may(game, map), false, `${name}: in the fight`);
        game.removeActor("boss");
        await game.frames(3);
        assert.equal(await may(game, map), false, `${name}: just beaten, the warp still to come`);
        light(game);
        await game.frames(3);
        assert.equal(await may(game, map), false, `${name}: the warp there, not ridden`);
        game.setFlag(`Test_${map}`, 1, { kind: "bool" });
        await game.frames(2);
        assert.equal(await may(game, map), true, `${name}: come back once it was ridden (${rode})`);
        game.removeActor("warp");
        await game.frames(2);
      }
    },
  },

  "Shut room: bug 743: Twinrova's second half holds Link; her empty room never does, nor a boss where the save itself was": {
    fake: true, run: async (game, assert) => {
      await begin(game, DEKU, {});
      const [map, inside] = ROOMS[7];
      const enter = async (): Promise<void> => {
        game.setState({ mode: "loading" }); await game.frames(3);
        game.setPlayer({ position: at3(inside) }); game.enterMap(map); await game.frames(3);
      };
      await enter();
      assert.equal(await may(game, map), true, "nobody there, no warp: the way out for one who left her before");
      boss(game, "Kotake"); await game.frames(2);
      assert.equal(await may(game, map), false, "her first half");
      game.removeActor("boss"); boss(game, "Twinrova"); await game.frames(2);
      assert.equal(await may(game, map), false, "her second");

      // (a save loaded where he stands in her room: loading again only leads back here)
      game.removeActor("boss"); boss(game, "Kotake");
      game.loadSlot(1); await enter(); await game.frames(10);
      assert.equal(await may(game, map), true, "loaded in the room: the boss alone does not hold him");
      game.loadSlot(1); await enter(); await game.frames(10);
      game.removeActor("boss"); boss(game, "Twinrova"); await game.frames(2);
      assert.equal(await may(game, map), false, "but her second half does, which that load gives back");
      game.removeActor("boss"); light(game); await game.frames(2);
      assert.equal(await may(game, map), false, "and the warp, which he can ride");
    },
  },

  "Shut room: a boss's room left with neither boss nor warp there opens again after ten seconds of play": (_game, assert) => {
    let b: string | null = "Enemy_DungeonBoss_Morpha", playing = true;
    const w = new ShutRooms({ map: () => ({ map: "WaterTemple", loading: false, playing }), link: () => ({ at: at3(ROOMS[5][1]), life: 12 }),
      flag: () => null, boss: () => ({ boss: b, warp: false }), seeded: () => false });
    const run = (s: number): void => { for (let t = 0; t < s; t += 0.1) w.step(0.1); };
    run(1); b = null; run(9);
    assert.ok(w.shut(), "nine seconds");
    playing = false; run(100);
    assert.ok(w.shut(), "a menu or a scene does not count");
    playing = true; run(1.5);
    assert.ok(!w.shut(), "gone for good");
  },

  "Shut room: every door of the table, both ways: shut until each of its sides has a flag set, open for good after; each name one the game has": (_game, assert) => {
    assert.equal(DOORS.length, 43);
    for (const row of DOORS) {
      const d: Door = { map: row.folder, at: [...row.at], yaw: row.yaw }, name = `${row.folder} ${row.at.join(" ")}`;
      for (let k = 0; k < Math.max(...row.sides.map((side) => side.length)); k++) {
        for (const way of [1, -1]) {
          const s = new Stand();
          s.map = d.map;
          s.walk(d, -4 * way, -1 * way);
          assert.ok(!s.rooms.shut(), `${name}: before it`);
          s.walk(d, -1 * way, 5 * way);
          for (const side of row.sides) {
            assert.ok(s.rooms.shut(), `${name}: in the room, before ${side.join(" or ")}`);
            s.set.add(side[Math.min(k, side.length - 1)]);
            s.run(0.1);
          }
          assert.ok(!s.rooms.shut(), `${name}: open`);
          s.walk(d, 5 * way, -4 * way);
          s.walk(d, -4 * way, 5 * way);
          assert.ok(!s.rooms.shut(), `${name}: for good`);
        }
      }
      if (row.before) {
        const s = new Stand();
        s.map = d.map; s.set.add(row.before);
        s.walk(d, -4, 5);
        assert.ok(!s.rooms.shut(), `${name}: won in a game before`);
      }
    }
    // (and what is asked in the bosses' rooms and the fortress)
    for (const [map, inside, , name] of ROOMS) {
      const s = new Stand();
      s.map = map; s.at = at3(inside); s.boss = `Enemy_DungeonBoss_${name}`; s.run(1);
      assert.ok(s.rooms.shut(), name);
    }
    const s = new Stand();
    s.map = "GerudoFortress_Adult"; s.run(1);
    assert.ok(!s.rooms.shut(), "the fortress, no fight on");
  },

  "Shut room: the door our own map fix takes the lock from shuts nothing with a seed on, and is the only one of the kind": (_game, assert) => {
    for (const seeded of [false, true]) {
      const s = new Stand();
      s.map = EYE.map; s.seeded = seeded;
      s.walk(EYE, -4, 5);
      assert.equal(!!s.rooms.shut(), !seeded, seeded ? "a seed on: the game's saving stays on there" : "no seed: the game's own door");
      const other = new Stand();
      other.seeded = seeded;
      other.walk(DEKU, -4, 5);
      assert.ok(other.rooms.shut(), "any other door: with a seed or without");
    }
    // (a map fix that takes the lock from one more door fails here until the table says so)
    const fixed = (FIXES_TYPED as { target: string; placements?: { hash: string; path?: string; value?: unknown }[] }[])
      .flatMap((f) => (f.placements ?? []).filter((o) => /DisableSaveAndWarp|LockP|LockM/.test(o.path ?? "")).map((o) => [f.target, o.hash, o.path, o.value]));
    assert.deepEqual(fixed, [["Banc/ForestTemple/ForestTemple_Static.bcett.byml.zs", "0x74fb0489585fe0e2", "Dynamic/IsDisableSaveAndWarp", false]]);
  },

  "Shut room: in the game, a seed played: Warp here is not refused behind the Forest Temple's eye switch door": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.setFlag(EYE_FLAG, 0, { kind: "bool" });
      game.enterMap(EYE.map, { age: "adult" });
      game.setPlayer({ life: 12, maxLife: 12, position: spot(EYE, -4) });
      startGoThere();
      setSeedPlay({ played: () => false, held: () => false });
      await game.frames(3);
      await walk(game, EYE, -4, 5);
      assert.equal(await may(game, EYE.map), false, "none played");
      setSeedPlay({ played: () => true, held: () => false });
      await game.frames(2);
      assert.equal(await may(game, EYE.map), true, "a seed played");
    },
  },

  "Shut room: bug 743: with the boss beaten Warp here points to the blue light, while it is there and no longer": async (_game, assert) => {
    const WON: Record<string, string> = {
      InsideTheDekuTree: "Gohma_DefeatBoss", DodongoCavern: "DodongoCavern_BossGroundChange", InsideJabuJabuBelly: "Get_StoneOfWater_IsAfter_Step13_01_Exp",
      ForestTemple: "SageOfForest_IsAfter_Step08_Exp", FireTemple: "FireTemple_BossGroundChange", WaterTemple: "SageOfWater_IsAfter_Step07_2_Exp",
      ShadowTemple: "SageOfShadow_IsAfter_DefeatBoss_Exp", SpiritTemple: "SageOfSpirit_IsAfter_Step09_01_Exp",
    };
    for (const [map, inside, , name, rode] of ROOMS) {
      const s = new Stand();
      s.map = map; s.at = at3(inside); s.boss = `Enemy_DungeonBoss_${name}`; s.run(1);
      assert.equal(s.rooms.shut(), "room", `${name}: the fight`);
      s.boss = null; s.run(1);
      assert.equal(s.rooms.shut(), "room", `${name}: gone for a moment, not beaten`);
      s.set.add(WON[map]); s.run(1);
      assert.equal(s.rooms.shut(), "light", `${name}: beaten, the light about to come`);
      s.warp = true; s.run(20);
      assert.equal(s.rooms.shut(), "light", `${name}: the light there`);
      s.warp = false; s.run(0.1);
      assert.equal(s.rooms.shut(), null, `${name}: no light: nothing to step into`);
      s.warp = true; s.run(1); s.set.add(rode);
      assert.equal(s.rooms.shut(), null, `${name}: ridden`);
    }
    // (beaten in a game before, his room empty: never refused)
    const s = new Stand();
    s.map = "SpiritTemple"; s.at = at3(ROOMS[7][1]); s.set.add(WON.SpiritTemple); s.run(1);
    assert.equal(s.rooms.shut(), null, "her empty room");

    const said: string[] = [];
    const m = new GoThere({
      state: () => ({ mode: "play", loading: false, map: "InsideTheDekuTree", age: "child" }), destinations: () => [],
      travel: async () => ({ done: true, why: null }), setPosition: () => true, turn: () => {}, say: (t) => { said.push(t); }, shut: () => "light",
    });
    assert.equal(m.go({ name: "Chest", folder: "InsideTheDekuTree", ages: "C", at: [1, 2, 3] }, "Chest"), false);
    assert.deepEqual(said, ["No warp from here: step into the blue light first."]);
  },

  "Shut room: no Warp here out of a carpenter's cell in the Gerudo Fortress while its guard fights Link": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const cells = [13, 14, 15, 16], on = (n: number): string => `Test_Appear_${n}`;
      for (const n of cells) game.setFlag(on(n), 0, { kind: "bool" });
      game.setGameDataList({ boolExps: Object.fromEntries(cells.map((n) => [`GerudoFortress_IsFightingGerudoThief_NPC_Hylia_0${n}_Adult`, [[0, on(n)]]])) });
      game.enterMap("GerudoFortress_Adult", { age: "adult" });
      game.setPlayer({ life: 12, maxLife: 12, position: { x: 26, y: 102.5, z: -67 } });
      startGoThere();
      await game.frames(3);
      for (const n of cells) {
        assert.equal(await may(game, "GerudoFortress"), true, `${n}: before the fight`);
        game.setFlag(on(n), 1, { kind: "bool" });
        await game.frames(2);
        assert.equal(await may(game, "GerudoFortress"), false, `${n}: in it`);
        game.setFlag(on(n), 0, { kind: "bool" });
        await game.frames(2);
        assert.equal(await may(game, "GerudoFortress"), true, `${n}: the guard beaten, or Link taken to prison`);
      }
      game.setFlag(on(13), 1, { kind: "bool" });
      game.enterMap("GerudoValley_Adult");
      await game.frames(3);
      assert.equal(await may(game, "GerudoValley"), true, "nor in any other map");
    },
  },

  "Shut room: put across a locked door by a way of the mod's own, two frames after it asks, Link shuts no room; a put refused changes nothing": {
    fake: true, run: async (game, assert) => {
      const near = async (): Promise<void> => { game.setPlayer({ position: spot(DEKU, -2) }); game.enterMap(DEKU.map); await game.frames(5); };
      await begin(game, DEKU, { [DEKU_OPEN]: 0 });
      await near();
      const to = spot(DEKU, 3);
      assert.equal(putLink(to, () => true), true, "taken");   // (the fake game takes no put of a mod's: moved here by hand)
      await game.frames(2);
      game.setPlayer({ position: to });
      await game.frames(5);
      assert.equal(await may(game, DEKU.map), true, "past the door by no step of his");
      await near();
      putLink(to, () => true);
      await game.frames(2);
      game.setPlayer({ position: to });
      await game.frames(5);
      await walk(game, DEKU, 3, -4);
      assert.equal(await may(game, DEKU.map), false, "and then out through it on foot: it shut");

      await near();
      assert.equal(putLink(to, () => false), false, "refused");
      await walk(game, DEKU, -2, 4);
      assert.equal(await may(game, DEKU.map), false, "he walked in himself");
    },
  },
} satisfies Tests;
