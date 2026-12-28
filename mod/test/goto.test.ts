// Go there (goto.ts): the machine driven frame by frame with the game's calls stood in for (the map, the mode, the
// travel and its answer, setPosition refused while a menu is open), each reason it says no, and the tracker's button
// in the fake game.

import type { Tests } from "longshot/testing";
import { frame } from "longshot/game";
import log from "longshot/log";
import { goOrder } from "../src/goalldrive.ts";
import { GIVE_UP, GoThere, RETRY, SETTLE_SAME, SETTLE_TRAVEL, busyTravel, inFolder, mapFor, placeOf, strands, yawTo, type GoDeps, type GoEnd, type Place } from "../src/goto.ts";
import * as goto from "../src/goto.ts";
import type { Check } from "../src/checks.ts";
import { SAVE_SEED_WORDS } from "../src/saveguard.ts";
import { giftHash } from "../src/gifts.ts";
import { keepSeed } from "./seedinforce.ts";
import { gameIO } from "../src/warp.ts";
import { startPlayHold } from "../src/holdgame.ts";

type St = ReturnType<GoDeps["state"]>;
/** A stand-in game: its state set by the check, travel answered as it says, setPosition taken when `menu` is shut */
function stand(st: St, answer: (map: string) => { done: boolean; why: string | null } = () => ({ done: true, why: null })) {
  const said: string[] = [], travels: string[] = [], puts: number[][] = [], turns: number[] = [];
  const g = { st, menu: false, said, travels, puts, turns };
  const m = new GoThere({
    state: () => g.st,
    destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: null, adult: "HyruleCastle_Adult" },
      { child: "KakarikoVillage_Child", adult: "KakarikoVillage_Adult" }],
    travel: (map) => { travels.push(map); return Promise.resolve(answer(map)); },
    setPosition: (p) => { if (g.menu) return false; puts.push([...p]); return true; },
    turn: (yaw) => { turns.push(yaw); },
    say: (t) => { said.push(t); },
  });
  return { g, m };
}
const kak: Place = { name: "Kakariko's chest", folder: "KakarikoVillage", ages: "CA", at: [1, 2, 3], face: [1, 2, 5] };
const castle: Place = { name: "The castle's tree", folder: "HyruleCastle", ages: "CA", at: [0, 0, 0] };
/** `s` seconds of frames */
const run = async (m: GoThere, s: number): Promise<void> => {
  for (let t = 0; t < s; t += 1 / 30) { m.step(1 / 30); await Promise.resolve(); }
};

// ---- Return home ----

type V3 = [number, number, number];
/** What Return home asks of the game (goto.ts HomeIo), here plain values */
interface HomeGame { map: string | null; at: V3 | null; flags: Set<string>; steps: Record<string, string>; write: boolean; others: boolean; busy: boolean;
  /** the dungeon whose boss door led him to where he is (none: null), and whether that cannot be told yet */
  behind: string | null; unsure: boolean; left: number;
  /** the flags the game does not know now */
  dark?: Set<string> }
/** (asked of the module by name, so that a build without them fails these checks alone) */
const home = goto as unknown as {
  HOME_WORDS: { button: string; ask: Record<"child" | "adult" | "dungeon", string>; stay: string; go: string; back: string; moat: string; shut: string; tomb: string; fortress: string; minigame: string; wasteland: string };
  DUNGEON_ENTRANCES: Readonly<Record<string, { at: V3; put?: true }>>;
  homePlace(age: "child" | "adult", io: object): Place;
  homeGo(map: string | null): string;
  LastSeen: new () => { step(map: string | null, loading: boolean, at: { x: number; y: number; z: number } | null): void; at(map: string | null): V3 | null; forget(): void };
};
const DEFEAT = "BottomOfTheWell_Level_Room_06_Boss_Defeat", QUEST = "Step_SubEvent_GetStormSong";
const SHUT = "This room has shut. Win the fight first, or load your last save.";
const LIGHT = "No warp from here: step into the blue light first.";
const LOADING = "The game is loading: try again in a moment.";
const CHILD_HOME: V3 = [-36.12, 118.33, 13.18], ADULT_HOME: V3 = [81.5, 104, -34];
const SPOT: V3 = [0, 100, 0];
/** The twelve dungeons, each with where Link stands when he walks in by its front door (read in the maps:
 *  tools/test_door_landings.py asks them again) */
const ENTRANCES: Record<string, V3> = {
  InsideTheDekuTree: [0.22, 101, 14.71], DodongoCavern: [0, 102.44, 41], InsideJabuJabuBelly: [-0.16, 91.67, -0.78], BottomOfTheWell: [0, 106, 45.51],
  ForestTemple: [0.04, 101.54, 78.42], FireTemple: [0.05, 100, 24.68], IceCavern: [16.72, 102.43, 99.47], WaterTemple: [-4.5, 118.6, 43.61],
  ShadowTemple: [13.81, 91.14, 63.48], SpiritTemple: [0, 100.25, 7.66], GerudoTrainingGround: [-1.75, 103.04, 11.88], InsideGanonCastle: [0.04, 110.25, 91.59],
};
const NO_FIGHT: V3 = [0, 140, 60];   // (in none of the boxes that refuse, in any of them)
/** Link at `at` in `map` at his age, everything else quiet: what stands in his way set by the check in `h` */
function homeStand(map: string, age: "child" | "adult", at: V3 | null = SPOT, answer?: (map: string) => { done: boolean; why: string | null }) {
  const h: HomeGame = { map, at, flags: new Set(), steps: {}, write: true, others: false, busy: false, behind: null, unsure: false, left: 0 };
  const said: string[] = [], travels: string[] = [], puts: number[][] = [];
  const g = { st: { mode: "play", loading: false, map, age } as St, said, travels, puts, h, shut: null as "room" | "light" | null };
  const m = new GoThere({
    state: () => g.st,
    destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: "Market_Child", adult: "Market_Adult" },
      ...Object.keys(ENTRANCES).map((d) => ({ child: d, adult: d }))],
    travel: (to) => { travels.push(to); return Promise.resolve(answer ? answer(to) : { done: true, why: null }); },
    setPosition: (p) => { puts.push([...p]); return true; },
    turn: () => {}, say: (t) => { said.push(t); }, shut: () => g.shut,
  });
  const place = (): Place => home.homePlace(age, {
    map: () => g.st.map, at: () => h.at, flag: (n: string) => (h.dark?.has(n) ? null : h.flags.has(n)), step: (n: string) => h.steps[n] ?? "Ready",
    mayWrite: () => h.write, others: () => h.others, startBusy: () => h.busy, behind: () => h.behind, unsure: () => h.unsure, leave: () => { h.left++; },
  });
  return { g, h, m, go: () => { const p = place(); return m.go(p, p.name); }, to: (to: string | null, mode = "play") => { g.st = { ...g.st, map: to, mode, loading: mode === "loading" } as St; } };
}
/** Refused now with these words, nothing asked and nothing done after it */
async function refused(assert: { equal(a: unknown, b: unknown, m?: string): void; deepEqual(a: unknown, b: unknown, m?: string): void }, x: ReturnType<typeof homeStand>, words: string, why: string): Promise<void> {
  x.g.said.length = 0;
  assert.equal(x.go(), false, `${why}: refused`);
  assert.deepEqual(x.g.said, [words], `${why}: its words`);
  await run(x.m, 1);
  assert.deepEqual([x.g.travels, x.g.puts, x.m.going], [[], [], null], `${why}: nothing done`);
}
/** The fights that switch the game's saving off: the map, the quest, its step, in the room, out of it */
const FIGHTS: [string, string, string, V3, V3][] = [
  ["InsideJabuJabuBelly", "Step_Get_StoneOfWater", "Step12", [-32, 91, -93], [0, 92, -20]],
  ["ForestTemple", "Step_SageOfForest", "Step06_1_1", [0, 104, -4], [0, 101.5, 70]],
  ["WaterTemple", "Step_SageOfWater", "Step07_00", [-78, 128.6, -63], [-4.5, 118, 30]],
  ["WaterTemple", "Step_SageOfWater", "Step07_1_Safety", [-4.5, 133, -80], [-4.5, 118, 30]],
  ["ShadowTemple", "Step_SageOfShadow", "BattleOnShip", [50, 50, -60], [106, 75.4, 60]],
  ["ShadowTemple", "Step_SageOfShadow", "BeforeBossRoom", [-138.5, 30, 31], [106, 75.4, 60]],
  // (bug 983: Nabooru, the Iron Knuckle before Twinrova; and three bosses' rooms from inside their door on, where the game
  //  puts the step before the boss is there)
  ["SpiritTemple", "Step_SageOfSpirit", "Step08", [0, 135, -90], [0, 100.3, 7]],
  ["SpiritTemple", "Step_SageOfSpirit", "Step09", [0, 135, -122], [0, 100.3, 7]],
  ["ForestTemple", "Step_SageOfForest", "Step07", [-0.3, 59.5, -42.6], [0, 101.5, 70]],
  ["FireTemple", "Step_SageOfFire", "DefeatBoss", [-42.5, 105, 0], [0, 100, 24]],
];
const BUSY = { done: false, why: "another teleport is still in progress (one every 8 s)" };
/** The Well's two pits where a child without bombs is shut in (bug 770, stood in in a game run) */
const PITS: readonly V3[] = [[-16.2, 87, -21.6], [23.8, 87.9, -12.4]];

export default {
  "Return home: a child to his house in the Kokiri Forest, an adult to the Temple of Time, from any place outdoors": async (_game, assert) => {
    for (const [from, age, map, at] of [["DesertColossus_Child", "child", "KokiriForest_Child", CHILD_HOME], ["HountedWasteland_Adult", "adult", "Market_Adult", ADULT_HOME],
      ["HyruleField_Child", "child", "KokiriForest_Child", CHILD_HOME], ["KokiriForest_Adult", "adult", "Market_Adult", ADULT_HOME], ["Market_Child", "child", "KokiriForest_Child", CHILD_HOME]] as const) {
      const x = homeStand(from, age);
      assert.equal(x.go(), true, `${from}: on his way`);
      await run(x.m, 0.2);
      assert.deepEqual(x.g.travels, [map]);
      x.to(map, "loading"); await run(x.m, 2);
      x.to(map); await run(x.m, SETTLE_TRAVEL - 0.3);
      assert.deepEqual(x.g.puts, [], "not before the map has settled");
      await run(x.m, 0.6);
      assert.deepEqual(x.g.puts, [at], `${from}: put at home, never left where the map change ends (the forest's: its bridge)`);
      assert.equal(x.m.going, null);
    }
    // (Zelda's strip in the Temple of Time: bug 673; the wall that keeps a child in the closed forest: x -82)
    assert.ok(ADULT_HOME[0] < 84.94 - 2.47 && CHILD_HOME[0] > -81);
  },
  "Return home: in the home's own map he is only put there, with no map change; a scene on the way is waited for": async (_game, assert) => {
    for (const [map, age, at] of [["KokiriForest_Child", "child", CHILD_HOME], ["Market_Adult", "adult", ADULT_HOME]] as const) {
      const x = homeStand(map, age);
      assert.equal(x.go(), true);
      x.to(map, "movie"); await run(x.m, 5);
      assert.deepEqual(x.g.puts, []);
      x.to(map); await run(x.m, SETTLE_SAME + 0.2);
      assert.deepEqual([x.g.travels, x.g.puts], [[], [at]]);
    }
  },
  "Return home: in each of the twelve dungeons, at both ages, to its own entrance, where he stands when he walks in, never home": async (_game, assert) => {
    assert.deepEqual(Object.fromEntries(Object.entries(home.DUNGEON_ENTRANCES).map(([d, e]) => [d, e.at])), ENTRANCES);
    assert.deepEqual(Object.keys(ENTRANCES).filter((d) => home.DUNGEON_ENTRANCES[d].put), ["SpiritTemple"], "the one whose map change ends elsewhere: on the hand's ledge");
    for (const [map, at] of Object.entries(ENTRANCES)) for (const age of ["child", "adult"] as const) {
      const x = homeStand(map, age, NO_FIGHT);
      assert.equal(x.go(), true, `${map}, ${age}`);
      if (map === "SpiritTemple") {
        await run(x.m, SETTLE_SAME + 0.2);
        assert.deepEqual([x.g.travels, x.g.puts, x.m.going], [[], [at], null], "put at its front door, with no map change");
        continue;
      }
      await run(x.m, 0.5);
      assert.deepEqual([x.g.travels, x.g.puts], [[map], []], `${map}: its own map loaded anew`);
      x.to(map, "loading"); x.h.at = null; await run(x.m, 4);
      assert.ok(x.m.going, "still loading");
      x.to(map); x.h.at = [at[0] + 0.3, at[1], at[2] - 0.4]; await run(x.m, 0.2);
      assert.deepEqual([x.g.puts, x.m.going], [[], null], `${map}: there by the game's own arrival, free to walk at once`);
      await run(x.m, RETRY + 5);
      assert.deepEqual([x.g.travels, x.g.puts], [[map], []], "and nothing after it");
    }
  },
  "Return home: bug 770: out of both pits of the Well; past the Shadow Temple's drop and its boat; the Water Temple at any level": async (_game, assert) => {
    for (const [map, age, spots] of [
      ["BottomOfTheWell", "child", [...PITS, [0, 106, 30], [-40, 100, -18], [0, 102.2, -87]]],
      // (bug 789: the drop at x 106 z 11; bug 771: the far bank of the boat's river, and the rooms past it)
      ["ShadowTemple", "adult", [[106, 75.4, 11], [106, 79.6, 11], [118.4, 52, 0], [-165, 41, -20], [-181.8, 41.3, -35]]],
      // (bug 790: the low floors of the great room, the tablet's ledge, the entrance's own pool)
      ["WaterTemple", "adult", [[-4.5, 91, -4.5], [40, 121, -4.5], [36.8, 119.5, -4.5], [-4.5, 115, 30], [-78, 128.6, -20]]],
    ] as [string, "child" | "adult", V3[]][]) for (const at of spots) {
      const x = homeStand(map, age, at);
      assert.equal(x.go(), true, `${map} at ${at.join(" ")}`);
      await run(x.m, 0.2);
      assert.deepEqual(x.g.travels, [map]);
    }
  },
  "Return home: the dungeon's map not loaded anew after all: he is put at its entrance; a load that leaves him elsewhere too": async (_game, assert) => {
    const x = homeStand("BottomOfTheWell", "child", PITS[0]);
    x.go();
    await run(x.m, RETRY - 0.5);
    assert.deepEqual(x.g.puts, [], "the load may still come");
    await run(x.m, 1);
    assert.deepEqual([x.g.puts, x.m.going], [[ENTRANCES.BottomOfTheWell], null]);
    const y = homeStand("BottomOfTheWell", "child", PITS[0]);
    y.go();
    y.to("BottomOfTheWell", "loading"); await run(y.m, 2);
    y.to("BottomOfTheWell"); await run(y.m, SETTLE_TRAVEL - 0.3);
    assert.deepEqual(y.g.puts, []);
    await run(y.m, 0.6);
    assert.deepEqual([y.g.puts, y.m.going], [[ENTRANCES.BottomOfTheWell], null], "(dead on the way: loaded back into the pit)");
    // (another travel in progress: asked again, and not put meanwhile)
    let busy = true;
    const z = homeStand("BottomOfTheWell", "child", PITS[0], () => (busy ? BUSY : { done: true, why: null }));
    z.go();
    await run(z.m, RETRY - 0.5);
    busy = false;
    await run(z.m, 1);
    assert.deepEqual([z.g.travels, z.g.puts], [["BottomOfTheWell", "BottomOfTheWell"], []]);
    z.to("BottomOfTheWell", "loading"); await run(z.m, 2);
    z.to("BottomOfTheWell"); z.h.at = ENTRANCES.BottomOfTheWell; await run(z.m, 0.2);
    assert.deepEqual([z.g.puts, z.m.going], [[], null]);
  },
  "Return home: gone from where he asked before he is taken, it is let go: out of the dungeon by himself, or into one": async (_game, assert) => {
    for (const [from, to] of [["WaterTemple", "LakeHylia_Adult"], ["SpiritTemple", "DesertColossus_Adult"], ["WaterTemple", "ForestTemple"], ["HyruleField_Adult", "ForestTemple"]] as const) {
      const x = homeStand(from, "adult", NO_FIGHT, () => BUSY);
      assert.equal(x.go(), true);
      await run(x.m, 0.5);
      const asked = x.g.travels.length;
      x.to(to, "loading"); await run(x.m, 1);
      x.to(to); await run(x.m, RETRY + 6);
      assert.deepEqual([x.g.travels.length, x.g.puts, x.m.going], [asked, [], null], `${from}, then ${to}`);
    }
  },
  // (the seed's own pairs, bossdoors.ts: a moved boss stands behind another dungeon's boss door, and his own dungeon's front
  //  door may never have been reached)
  "Return home: sent through a dungeon's boss door to another dungeon's boss, he goes back to the entrance of the dungeon with that door": async (_game, assert) => {
    const bosses = ["InsideTheDekuTree", "DodongoCavern", "ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple"];
    for (const boss of bosses) for (const door of bosses) {
      if (boss === door) continue;
      const x = homeStand(boss, "adult", NO_FIGHT);
      x.h.behind = door;
      assert.equal(x.go(), true, `${boss}'s boss behind ${door}'s door`);
      assert.equal(x.h.left, 1, "the boss doors are told he goes, before the travel");
      await run(x.m, 0.5);
      assert.deepEqual([x.g.travels, x.g.puts], [[door], []]);
      assert.equal((x.m as unknown as { took: string | null }).took, door);
      x.to(door, "loading"); x.h.at = null; x.h.behind = null; await run(x.m, 3);
      x.to(door);
      if (door === "SpiritTemple") {   // (its map change ends on the hand's ledge: put from there to its front door)
        x.h.at = [-55.75, 132.12, 39.25];
        await run(x.m, SETTLE_TRAVEL + 0.3);
        assert.deepEqual([x.g.puts, x.m.going], [[ENTRANCES.SpiritTemple], null]);
      } else {
        x.h.at = ENTRANCES[door];
        await run(x.m, 0.2);
        assert.deepEqual([x.g.puts, x.m.going], [[], null]);
      }
    }
    // (walked in by its own door, or no boss moved: its own entrance, and nobody told)
    const y = homeStand("ForestTemple", "adult", NO_FIGHT);
    y.go();
    await run(y.m, 0.5);
    assert.deepEqual([y.g.travels, y.h.left], [["ForestTemple"], 0]);
    // (a save's first seconds: whose door it was cannot be told yet)
    const z = homeStand("ForestTemple", "adult", NO_FIGHT);
    z.h.unsure = true;
    await refused(assert, z, LOADING, "not told yet");
  },
  "Return home: not out of Dead Hand's rooms in the Well while their door is shut; once he is beaten, yes": async (_game, assert) => {
    // (the room behind the door at z -89.05, and the pit he waits in: read in the Well's map)
    for (const at of [[0, 102.2, -90], [0, 102.2, -95], [0, 92.4, -96], [10, 92.4, -110], [-10, 92.4, -100]] as V3[]) {
      const x = homeStand("BottomOfTheWell", "child", at);
      await refused(assert, x, SHUT, `at ${at.join(" ")}`);
      x.h.flags.add(DEFEAT);
      assert.equal(x.go(), true, `at ${at.join(" ")}, beaten`);
    }
    // (from these two steps of the song's quest on the game's own saving is off, wherever he stands)
    for (const step of ["BeforeBossRoom", "step04"]) {
      const x = homeStand("BottomOfTheWell", "child", PITS[0]);
      x.h.steps[QUEST] = step;
      await refused(assert, x, SHUT, step);
      x.h.flags.add(DEFEAT);
      assert.equal(x.go(), true, `${step}, beaten: never refused for good`);
    }
    const y = homeStand("BottomOfTheWell", "child", null);
    await refused(assert, y, LOADING, "where he stands is not known yet");
  },
  "Return home: a dungeon's shut room or boss refuses, in the owner's words; the blue light to step into has its own": async (_game, assert) => {
    for (const map of Object.keys(ENTRANCES)) {
      const x = homeStand(map, "adult", NO_FIGHT);
      x.g.shut = "room";
      await refused(assert, x, SHUT, map);
      x.g.shut = "light";
      await refused(assert, x, LIGHT, map);
    }
    // (asked again later, or about to be put: the door has shut behind him since)
    const x = homeStand("SpiritTemple", "adult", NO_FIGHT);
    assert.equal(x.go(), true);
    x.g.said.length = 0; x.g.shut = "room";
    await run(x.m, SETTLE_SAME + 1);
    assert.deepEqual([x.g.puts, x.g.said, x.m.going], [[], [SHUT], null]);
  },
  "Return home: the fights in the middle of a dungeon that switch the game's saving off: refused in their room at their step, nowhere else": async (_game, assert) => {
    for (const [map, quest, step, inside, outside] of FIGHTS) {
      const x = homeStand(map, "adult", inside);
      x.h.steps[quest] = step;
      await refused(assert, x, SHUT, `${map}, ${step}`);
      x.h.at = null;
      await refused(assert, x, LOADING, `${map}, ${step}: where he stands is not known yet`);
      x.h.at = outside;
      assert.equal(x.go(), true, `${map}, ${step}: elsewhere in it`);
      const y = homeStand(map, "adult", inside);
      assert.equal(y.go(), true, `${map}: in the room with no fight on`);
    }
    // (the boat: refused all along its way, x 137 to -135; not on the far bank, where the game's own area puts the step back
    //  as he comes ashore, bug 771)
    for (const x0 of [130, 60, 0, -32, -34, -60, -90, -115, -130]) {
      const x = homeStand("ShadowTemple", "adult", [x0, 46, -62.2]);
      x.h.steps.Step_SageOfShadow = "BattleOnShip";
      await refused(assert, x, SHUT, `on the boat at x ${x0}`);
    }
    for (const at of [[-119, 42, -50], [-125, 42, -55], [-138.5, 42, -34.6], [-150, 42.5, -20], [-158, 42, -43.5], [-138.3, 42, -13], [-162, 42, -40], [-140, 42, -4]] as V3[]) {
      const x = homeStand("ShadowTemple", "adult", at);
      x.h.steps.Step_SageOfShadow = "BattleOnShip";
      assert.equal(x.go(), true, `on the far bank at ${at.join(" ")}`);
    }
    // (Dark Link's room, shut by its own flag whatever the quest's step)
    const d = homeStand("WaterTemple", "adult", [-78, 128.6, -63]);
    d.h.flags.add("WaterTemple_DarkLinkRoom_Locked");
    await refused(assert, d, SHUT, "Dark Link's room locked");
    d.h.at = [-4.5, 118, 30];
    assert.equal(d.go(), true);
    // (Ganondorf's room: shutroom.ts does not cover it)
    const g = homeStand("InsideGanonCastle", "adult", [0, 177, -22]);
    await refused(assert, g, SHUT, "Ganondorf's room");
    g.h.at = [0, 143, -20];
    assert.equal(g.go(), true, "his tower's stairs");
  },
  "Return home: refused in the royal tomb, the Gerudo Fortress and a minigame, each with its words": async (_game, assert) => {
    const W = home.HOME_WORDS;
    for (const map of ["GerudoFortress_Child", "GerudoFortress_Adult"]) await refused(assert, homeStand(map, "adult"), W.fortress, map);
    for (const map of ["Graveyard_Child", "Graveyard_Adult"] as const) {
      // (its way in, its three rooms, both sides of both doors)
      for (const at of [[52, 96.5, 2.6], [59.4, 97.1, 2.7], [63, 97.3, 2.6], [75, 97.3, 12], [75, 97.3, -7], [85, 99.9, 2.6], [88, 99.9, 2.6], [111, 97.3, 10], [145, 97.2, 2.6], [153, 98.1, 2.6]] as V3[])
        await refused(assert, homeStand(map, "child", at), W.tomb, `${map} at ${at.join(" ")}`);
      // (the graves before it, the ledge above it, Dampe's own grave, the holes)
      for (const at of [[42.4, 104.8, 2.6], [47, 104.6, 6], [64.6, 109, 2.5], [72.8, 108.5, 2.6], [-36.5, 98, 8.5], [21.5, 88, 11.2], [60, 85, 35]] as V3[])
        assert.equal(homeStand(map, "child", at).go(), true, `${map} at ${at.join(" ")}: outside it`);
      await refused(assert, homeStand(map, "child", null), LOADING, "where he stands is not known yet");
    }
    const GAMES: Record<string, [steps: readonly string[], maps: readonly string[]]> = {   // (each game's steps, and the maps it is in)
      Step_MiniGame_BombchuBowling: [["Playing"], ["Market_Child"]], Step_MiniGame_SequentialChoiceTreasure: [["Playing"], ["Market_Child"]],
      Step_MiniGame_DampeRace: [["Playing", "PlayingSecond"], ["Graveyard_Adult"]], Step_MiniGame_Diving: [["Step01"], ["ZoraDomain_Child"]],
      Step_MiniGame_Fishing: [["Step01"], ["HyruleField_Child", "HyruleField_Adult"]], Step_MiniGame_HitTarget: [["Playing"], ["Market_Child", "KakarikoVillage_Adult"]],
      Step_Minigame_FindOutCucco: [["Playing"], ["HyruleField_Child"]], Step_MiniGame_HorseRace: [["Playing"], ["HyruleField_Adult"]],
      Step_MiniGame_GambleRace: [["HorseRidingPlaying", "GambleRacePlaying"], ["HyruleField_Adult"]], Step_Get_Epona: [["GambleRacePlaying"], ["HyruleField_Adult"]],
      Step_Market_Item_Bottle_TutorialEvent: [["Playing"], ["Market_Child"]],
    };
    for (const [quest, [steps, maps]] of Object.entries(GAMES)) {
      for (const step of steps) {
        for (const map of maps) {
          const x = homeStand(map, map.endsWith("Child") ? "child" : "adult", [-36.5, 98, 8.5]);
          x.h.steps[quest] = step;
          await refused(assert, x, W.minigame, `${quest} ${step} in ${map}`);
        }
        // (left another way, its step stays until a load: nowhere else is he in the game)
        for (const map of ["DesertColossus_Adult", "WaterTemple", "KokiriForest_Adult"]) {
          const x = homeStand(map, "adult", NO_FIGHT);
          x.h.steps[quest] = step;
          assert.equal(x.go(), true, `${quest} ${step} left behind, in ${map}`);
        }
      }
      const x = homeStand(maps[0], "adult", [-36.5, 98, 8.5]);
      x.h.steps[quest] = "Complete";
      assert.equal(x.go(), true, `${quest} over`);
    }
  },
  // (the tour's step turns the game's saving off and outlives a map change; the mark beside it goes at one, and at a load. The
  //  game's own ways out put both back: Dampe's words, the end of the ground, the warp songs, the Sun's Song, the day)
  "Return home: refused on Dampe's digging tour, never by a tour left behind (bug 854)": async (_game, assert) => {
    const TOUR = "Step_MiniGame_DiggingHole", ON = "GraveYard_DiggingHoleTour_Start";
    const stand = (step: string, on: boolean, map = "Graveyard_Child") => {
      const x = homeStand(map, map.endsWith("Adult") ? "adult" : "child", [-36.5, 98, 8.5]);
      x.h.steps[TOUR] = step;
      if (on) x.h.flags.add(ON);
      return x;
    };
    await refused(assert, stand("PlayDiggingHole", true), home.HOME_WORDS.minigame, "on the tour");
    for (const step of ["Ready", "Wait"]) assert.equal(stand(step, false).go(), true, `${step}: no tour`);
    assert.equal(stand("PlayDiggingHole", false).go(), true, "its step left behind, back in the Graveyard: he is on no tour");
    for (const map of ["KokiriForest_Child", "KakarikoVillage_Child", "HyruleField_Adult"]) assert.equal(stand("PlayDiggingHole", false, map).go(), true, `${map}: a tour left behind`);
    // (the mark not known: refused where the tour can be, as a child. Let go wrongly, the game would save nothing until a load;
    //  refused wrongly, he walks out, or day comes, and he may. An adult is on no tour, and no day ends its step for him)
    const dark = (map: string) => { const x = stand("PlayDiggingHole", false, map); x.h.dark = new Set([ON]); return x; };
    await refused(assert, dark("Graveyard_Child"), home.HOME_WORDS.minigame, "the mark not known, in the child's Graveyard");
    for (const map of ["Graveyard_Adult", "KakarikoVillage_Child", "KokiriForest_Child"]) assert.equal(dark(map).go(), true, `the mark not known, in ${map}`);
    // (begun while he was on his way: not put)
    const x = homeStand("Graveyard_Child", "child", [-36.5, 98, 8.5], () => BUSY);
    assert.equal(x.go(), true);
    await run(x.m, 1);
    x.g.said.length = 0;
    x.h.steps[TOUR] = "PlayDiggingHole"; x.h.flags.add(ON);
    await run(x.m, RETRY + 1);
    assert.deepEqual([x.g.travels.length, x.g.said, x.m.going], [1, [home.HOME_WORDS.minigame], null], "not asked again");
  },
  // (the escape's scene sets this step with the bridge down and Link beside the moat; the game turns him back when he walks
  //  off, and keeps saving off until he has it, wherever he is: DoorOfTime's flow)
  "Return home: with Zelda's ocarina still in the moat, refused in the child's field alone, where he can walk to it": async (_game, assert) => {
    const stand = (map: string, age: "child" | "adult") => { const x = homeStand(map, age, NO_FIGHT); x.h.steps.Step_DoorOfTime = "Step04"; return x; };
    await refused(assert, stand("HyruleField_Child", "child"), home.HOME_WORDS.moat, "the field");
    for (const map of [...Object.keys(ENTRANCES), "Market_Child", "DesertColossus_Child", "KakarikoVillage_Child"]) assert.equal(stand(map, "child").go(), true, map);
    assert.equal(stand("HyruleField_Adult", "adult").go(), true, "an adult: it lies in the child's field");
  },
  "Return home: refused as Warp here is, and in a save that is not this seed's or while the start still moves Link": async (_game, assert) => {
    const { g, m } = stand({ mode: "title", loading: false, map: null, age: null });
    assert.equal(m.go(home.homePlace("child", { map: () => null }), "home"), false);
    assert.deepEqual(g.said, ["Load a save first."]);
    for (const [map, mode, words] of [["GohmaStage", "play", /not while Link is dreaming/], ["HyruleField_Child", "movie", /^A scene is playing: try again when it ends\.$/],
      ["HyruleField_Child", "loading", /^The game is loading/], ["CrumblingGanonCastle", "play", /castle's escape/], ["FinalBattleField", "play", /last fight/]] as const) {
      const x = homeStand(map, "child");
      x.to(map, mode);
      assert.equal(x.go(), false, `${map}, ${mode}`);
      assert.ok(x.g.said.length === 1 && words.test(x.g.said[0]), `${map}, ${mode}: ${x.g.said.join(" | ")}`);
      await run(x.m, 1);
      assert.deepEqual([x.g.travels, x.g.puts], [[], []]);
    }
    const a = homeStand("HyruleField_Child", "child");
    a.h.write = false; a.h.others = true;
    await refused(assert, a, SAVE_SEED_WORDS.other, "another seed's save");
    a.h.others = false;
    await refused(assert, a, LOADING, "play held");
    a.h.write = true; a.h.busy = true;
    await refused(assert, a, LOADING, "the adult start's own trip");
    a.h.busy = false;
    a.g.shut = "room";
    await refused(assert, a, SHUT, "a room shut (shutroom.ts)");
    a.g.shut = null;
    assert.equal(a.go(), true);
    assert.equal(a.go(), false, "one on its way");
  },
  "Return home: asked again after another travel, or about to be put, he is refused where he is by then": async (_game, assert) => {
    for (const [map, set, words] of [["GerudoFortress_Adult", () => {}, "fortress"],
      ["HyruleField_Adult", (h: HomeGame) => { h.steps.Step_MiniGame_HorseRace = "Playing"; }, "minigame"]] as const) {
      const x = homeStand("HyruleField_Adult", "adult", SPOT, () => BUSY);
      assert.equal(x.go(), true);
      await run(x.m, 1);
      x.g.said.length = 0;
      x.to(map); set(x.h);
      await run(x.m, RETRY + 1);
      assert.deepEqual([x.g.travels.length, x.g.said, x.m.going], [1, [home.HOME_WORDS[words]], null], `${map}: not asked again`);
    }
    const x = homeStand("Market_Adult", "adult");
    x.go();
    x.g.said.length = 0;
    x.h.steps.Step_MiniGame_HitTarget = "Playing";
    await run(x.m, SETTLE_SAME + 1);
    assert.deepEqual([x.g.puts, x.g.said, x.m.going], [[], [home.HOME_WORDS.minigame], null], "not put");
  },
  "Return home: a save loaded on the way drops it": async (_game, assert) => {
    const x = homeStand("DesertColossus_Child", "child");
    x.go();
    await run(x.m, 1);
    x.m.loaded();
    x.to("KokiriForest_Child");
    await run(x.m, 20);
    assert.deepEqual([x.g.puts, x.m.going], [[], null]);
  },
  "Return home: a child the Haunted Wasteland does not let go is told to walk back to the Desert Colossus": async (_game, assert) => {
    for (const why of [null, "the game said no"]) {
      const x = homeStand("HountedWasteland_Child", "child", SPOT, () => ({ done: why === null, why }));
      assert.equal(x.go(), true, "tried all the same");
      x.g.said.length = 0;
      await run(x.m, GIVE_UP + 0.5);
      assert.deepEqual([x.g.said, x.m.going], [[home.HOME_WORDS.wasteland], null]);
    }
    const x = homeStand("DesertColossus_Child", "child");
    x.go();
    await run(x.m, GIVE_UP + 0.5);
    assert.match(x.g.said.at(-1)!, /^Kokiri Forest: Link did not get there/, "anywhere else: as Warp here says it");
  },
  "Return home: where Link stands is kept through a pause, and for the map he was seen in alone": (_game, assert) => {
    const seen = new home.LastSeen();
    assert.equal(seen.at("BottomOfTheWell"), null);
    seen.step("BottomOfTheWell", false, { x: 1, y: 2, z: 3 });
    seen.step("BottomOfTheWell", false, null);   // (the tracker holds the game: the player is not told)
    assert.deepEqual(seen.at("BottomOfTheWell"), [1, 2, 3]);
    assert.equal(seen.at("Graveyard_Child"), null);
    seen.step("BottomOfTheWell", true, null);
    assert.equal(seen.at("BottomOfTheWell"), null, "a load: not known until he stands there again");
    seen.step("BottomOfTheWell", false, { x: 1, y: 2, z: 3 });
    seen.forget();
    assert.equal(seen.at("BottomOfTheWell"), null);
  },
  // (word for word as approved by the owner, 2026-12-24 10:20; `ask.dungeon` and `shut` 11:11; `back`, `moat` and the blue light's 11:56)
  "Return home: its approved words, each short enough for a notice": (_game, assert) => {
    assert.deepEqual(home.HOME_WORDS, {
      button: "Return home",
      ask: { child: "Go home to the Kokiri Forest? Link keeps everything he has.", adult: "Go home to the Temple of Time? Link keeps everything he has.",
        dungeon: "Go back to the entrance of this dungeon? Link keeps everything he has." },
      stay: "Stay here", go: "Go home", back: "Go back",
      moat: "Not now: first pick up what Zelda threw into the moat.",
      shut: SHUT,
      tomb: "Not from inside the tomb. Walk out first. If the room has shut you in, load your last save.",
      fortress: "Not from inside the Gerudo Fortress. Walk out first.",
      minigame: "Finish the minigame first.",
      wasteland: "The desert would not let Link go. Walk back to the Desert Colossus and try again there.",
    });
    for (const map of Object.keys(ENTRANCES)) assert.equal(home.homeGo(map), "Go back", map);
    for (const map of ["KokiriForest_Child", "GerudoFortress_Adult", null]) assert.equal(home.homeGo(map), "Go home", String(map));
    for (const w of Object.values(home.HOME_WORDS)) if (typeof w === "string") assert.ok(w.length <= 150 && !/cheat/i.test(w), w);
  },
  // (bugs 1102 and 1130: Link can walk for SETTLE_TRAVEL seconds before he is put. Whoever walks on into another map in them
  //  had the journey kept for the rest of the minute: moved when he came back, told he never got there, refused a new one)
  "Return home and Go there (bug 1130): there, and gone on into another map by himself, the journey is over with nothing said; he may ask again at once": async (_game, assert) => {
    const field = (age: string) => `HyruleField_${age === "child" ? "Child" : "Adult"}`;
    for (const [age, map, at] of [["child", "KokiriForest_Child", CHILD_HOME], ["adult", "Market_Adult", ADULT_HOME]] as const) {
      const x = homeStand("DesertColossus_Adult", age), ends: GoEnd[] = [];
      x.m.ended = (e) => { ends.push(e); };
      assert.equal(x.go(), true);
      await run(x.m, 0.5);
      x.to(map, "loading"); await run(x.m, 2);
      x.to(map); await run(x.m, 2);
      x.g.said.length = 0;
      x.to(field(age), "loading"); await run(x.m, 2);
      assert.ok(x.m.going, "a load says nothing yet");
      x.to(field(age)); await run(x.m, 0.1);
      assert.deepEqual([x.m.going, ends.map((e) => e.ok), x.g.said], [null, [false], []], `${age}: over, and quietly`);
      x.to(map); await run(x.m, SETTLE_TRAVEL + 3);
      assert.deepEqual([x.g.puts, x.g.said], [[], []], `${age}: back there on foot, he is not moved`);
      x.to(field(age)); await run(x.m, GIVE_UP + 5);
      assert.deepEqual(x.g.said, [], `${age}: not told that he did not get there`);
      // (asked again the moment he is out: a new journey, all the way)
      const y = homeStand("DesertColossus_Adult", age);
      y.go(); await run(y.m, 0.5);
      y.to(map); await run(y.m, 2);
      y.to(field(age)); await run(y.m, 0.1);
      assert.equal(y.go(), true, `${age}: Return home works again at once: ${y.g.said.join(" | ")}`);
      await run(y.m, 0.5);
      assert.deepEqual(y.g.travels, [map, map]);
      y.to(map, "loading"); await run(y.m, 1);
      y.to(map); await run(y.m, SETTLE_TRAVEL + 0.3);
      assert.deepEqual([y.g.puts, y.m.going], [[at], null], `${age}: and puts him home`);
    }
    // (asked in the home's own map, no map change: gone on before the second and a half)
    const h = homeStand("KokiriForest_Child", "child");
    h.go(); await run(h.m, 0.5);
    h.g.said.length = 0;
    h.to("HyruleField_Child"); await run(h.m, 0.1);
    assert.deepEqual([h.m.going, h.g.said, h.g.puts], [null, [], []]);
    // (Go there, to a check)
    const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St);
    assert.ok(m.go(kak, kak.name));
    await run(m, 0.5);
    g.st = { ...g.st, map: "KakarikoVillage_Child" }; await run(m, 3);
    g.said.length = 0;
    g.st = { ...g.st, map: "Graveyard_Child" }; await run(m, 0.1);
    assert.deepEqual([m.going, g.said, g.puts], [null, [], []]);
  },
  "Return home (bug 1130): the minute running out in the load after he walked on says nothing either": async (_game, assert) => {
    const x = homeStand("DesertColossus_Child", "child");
    x.go(); await run(x.m, 0.5);
    x.to("KokiriForest_Child", "loading"); await run(x.m, GIVE_UP - 3);
    x.to("KokiriForest_Child"); await run(x.m, 1);
    x.g.said.length = 0;
    x.to("HyruleField_Child", "loading"); await run(x.m, 4);
    x.to("HyruleField_Child"); await run(x.m, 1);
    assert.deepEqual([x.m.going, x.g.said, x.g.puts], [null, [], []]);
  },
  // (what must stay: where the map change ends can be the wrong side of a wall, or not the check at all, so in the map itself
  //  he is always put, wherever he has walked; and a scene or a talk is waited for, then the whole wait again)
  "Return home (bug 1130): still in that map, he is put as ever, after a walk and after a talk; the count begins again when the talk ends": async (_game, assert) => {
    const x = homeStand("HyruleField_Child", "child");
    x.go(); await run(x.m, 0.5);
    x.to("KokiriForest_Child", "loading"); await run(x.m, 2);
    x.to("KokiriForest_Child"); await run(x.m, 3);
    x.to("KokiriForest_Child", "movie"); await run(x.m, 12);
    assert.deepEqual(x.g.puts, [], "not in the talk");
    x.to("KokiriForest_Child"); await run(x.m, SETTLE_TRAVEL - 0.3);
    assert.deepEqual(x.g.puts, []);
    await run(x.m, 0.6);
    assert.deepEqual([x.g.puts, x.m.going], [[CHILD_HOME], null]);
  },
  "Return home (bug 1130): a map change still to be asked again is asked, though he walked through the home's map meanwhile": async (_game, assert) => {
    let busy = true;
    const x = homeStand("HyruleField_Child", "child", SPOT, () => (busy ? BUSY : { done: true, why: null }));
    x.go(); await run(x.m, 0.5);
    x.to("KokiriForest_Child"); await run(x.m, 2);
    x.to("HyruleField_Child"); await run(x.m, 2);
    assert.ok(x.m.going, "the travel he asked for has not been made yet");
    busy = false;
    await run(x.m, RETRY);
    assert.equal(x.g.travels.length, 2);
    x.to("KokiriForest_Child"); await run(x.m, SETTLE_TRAVEL + 0.3);
    assert.deepEqual([x.g.puts, x.m.going], [[CHILD_HOME], null]);
  },
  "Go there: time in a menu is not the minute he has to get there; a minute of play is": async (_game, assert) => {
    const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St);
    assert.ok(m.go(kak, kak.name));
    g.st = { mode: "paused", loading: false, map: "KakarikoVillage_Child", age: "child" };
    await run(m, 2 * GIVE_UP);
    assert.ok(m.going, "still on his way after two minutes of the menu");
    g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
    await run(m, SETTLE_TRAVEL + 0.2);
    assert.equal(g.puts.length, 1, "and there once it is shut");
    for (const mode of ["play", "loading", "movie"]) {
      const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St);
      assert.ok(m.go(kak, kak.name));
      g.st = { mode, loading: mode === "loading", map: "KokiriForest_Child", age: "child" } as St;
      await run(m, GIVE_UP + 0.5);
      assert.equal(m.going, null, `given up after a minute of ${mode}`);
    }
  },
  // (the tracker's Go there is the player's own act in the save played: with another save loaded while he is on his
  //  way, Link was put at the check's place in that one)
  "Go there: a save loaded while Link is on his way drops it: he is not put in the save loaded": async (_game, assert) => {
    const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St);
    assert.equal(m.go(kak, "Kakariko's chest"), true);
    await run(m, 1);
    assert.deepEqual(g.travels, ["KakarikoVillage_Child"]);
    (m as unknown as { loaded?(): void }).loaded?.();   // (save.loaded)
    g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" } as St;
    await run(m, 20);
    assert.deepEqual(g.puts, [], "nothing put");
    assert.equal(m.going, null, "and the way is over");
  },
  // (a boss dream lends Link a bag and gives his own back at its end: carried out of it he would keep the lent one)
  "Go there in a boss dream: refused in every one of its maps, nothing asked, and not done after he wakes": async (_game, assert) => {
    for (const map of ["EnemyMuseum", "BossRushIntervalRoom", "GohmaStage"]) for (const mode of ["play", "paused", "movie"]) {
      const { g, m } = stand({ mode, loading: false, map, age: "child" } as St);
      assert.equal(m.go(kak, kak.name), false, `${map}, ${mode}`);
      assert.deepEqual(g.said, ["Kakariko's chest: not while Link is dreaming."]);
      await run(m, 1);
      g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" } as St;
      await run(m, 20);
      assert.deepEqual([g.travels, g.puts, g.said.length], [[], [], 1], "awake: the press is over");
    }
  },
  "Go there on its way when Link falls asleep is dropped: his travel is not asked again in the dream, nor after it": async (_game, assert) => {
    const busy = () => ({ done: false, why: "another teleport is still in progress (one every 8 s)" });
    const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St, busy);
    const ends: GoEnd[] = [];
    m.ended = (e) => ends.push(e);
    assert.equal(m.go(kak, kak.name), true);
    await run(m, 5);
    assert.equal(g.travels.length, 1);
    // (the map's load, the retry's 9 s over in it: a travel asked there waits for Link's first step in the new map)
    g.st = { mode: "loading", loading: true, map: "KokiriForest_Child", age: "child" } as St;
    await run(m, 6);
    assert.equal(g.travels.length, 1, "no travel asked while a map loads");
    g.said.length = 0;
    g.st = { mode: "play", loading: false, map: "EnemyMuseum", age: "child" } as St;
    await run(m, 20);
    assert.equal(g.travels.length, 1, "none in the dream");
    assert.deepEqual(g.said, ["Kakariko's chest: not while Link is dreaming."]);
    assert.deepEqual(ends.map((e) => [e.ok, e.why]), [[false, "Kakariko's chest: not while Link is dreaming."]]);
    g.st = { mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St;
    await run(m, 20);
    assert.deepEqual([g.travels.length, g.puts, m.going], [1, [], null], "nor after it");
  },
  "Go there: a retry due while a map loads is asked once the load is over": async (_game, assert) => {
    let busy = true;
    const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" } as St,
      () => (busy ? { done: false, why: "another teleport is still in progress (one every 8 s)" } : { done: true, why: null }));
    m.go(kak, kak.name);
    await run(m, 5);
    busy = false;
    g.st = { mode: "loading", loading: true, map: "KokiriForest_Child", age: "child" } as St;
    await run(m, 6);
    g.st = { mode: "play", loading: false, map: "HyruleField", age: "child" } as St;
    await run(m, 0.1);
    assert.equal(g.travels.length, 2);
  },
  "Go there uses both round labels for horseback archery": (_game, assert) => {
    for (const [score, prize] of [[1000, 1], [1500, 2]]) {
      const c = { ...kak, folder: "GerudoFortress", name: `Horseback archery: ${score} points`, area: "Fortress", id: "t", rule: "" } as Check;
      assert.equal(placeOf(c)?.name, `Horseback archery — finish a round (prize ${prize})`);
    }
  },
  "pure: Go there's pieces: a check's place, its map for the age, the turn, a stranding map, a busy travel's words": {
    fake: true, run: async (_game, assert) => {
      const c = { name: "A chest", folder: "KokiriForest", ages: "C", at: [1, 2, 3], face: [1, 2, 4] } as unknown as Check;
      assert.deepEqual(placeOf(c), { name: "A chest", folder: "KokiriForest", ages: "C", at: [1, 2, 3], face: [1, 2, 4] });
      assert.equal(placeOf({ ...c, at: [] } as Check), null, "no place kept: none");
      assert.equal(placeOf({ ...c, at: [1, NaN, 3] } as Check), null);
      assert.equal(placeOf({ ...c, face: [] } as Check)!.face, undefined, "no face: not turned");
      // (bug 605: a Gold Skulltula on a wall over a gap: Link before the chest of its room, facing it)
      const spider = placeOf({ ...c, id: "9222e742b73d3d2c", at: [-9.6, 107.4, -56], face: [] } as unknown as Check)!;
      assert.deepEqual([spider.at, spider.face], [[-15.3, 105, -58.4], [-9.6, 107.4, -56]]);
      const dests = [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: null, adult: "HyruleCastle_Adult" }];
      assert.equal(mapFor("KokiriForest", "adult", dests), "KokiriForest_Adult");
      assert.equal(mapFor("HyruleCastle", "child", dests), null, "no map for the child");
      assert.ok(inFolder("KokiriForest_Child", "KokiriForest") && !inFolder("KokiriForestX_Child", "KokiriForest") && !inFolder(null, "KokiriForest"));
      assert.equal(yawTo([0, 0, 0], [0, 5, 1]), 0, "north (+z) is yaw 0");
      assert.equal(yawTo([0, 0, 0], [1, 0, 0]), 90);
      assert.equal(yawTo([0, 0, 0], [0.01, 3, 0]), null, "the same spot on the ground: not turned");
      assert.ok(strands("HountedWasteland", "child") && !strands("HountedWasteland", "adult"));
      assert.ok(busyTravel("another teleport is still in progress (one every 8 s)") && busyTravel("replaced by a later travel"));
      assert.ok(!busyTravel("an event playing") && !busyTravel(null));
    },
  },

  // (Zelda gives the Light Arrows in a strip across the Temple of Time's aisle, middle x 84.94, 2.47 wide or twice that;
  //  the Prelude's scene waits past it, by the pedestal, and puts the Sages' quest back to before hers: Link put past
  //  the strip never met her, and the seed had no Light Arrows and no bridge for good. Read in the game's files 2026-12-23)
  "Bug 673: Warp here to the Light Arrows or the Prelude puts Link before Zelda's strip in the Temple of Time": (_game, assert) => {
    for (const [key, at] of [["light_arrows", [108, 103.9, -34]], ["song_prelude", [134, 106.4, -34]]] as const) {
      const p = placeOf({ ...kak, name: key, folder: "Market", ages: "A", id: giftHash(key), at: [...at], face: [], area: "Market", rule: "" } as unknown as Check)!;
      assert.ok(p.at[0] < 84.94 - 2.47 && p.at[0] > 76, `${key}: at x ${p.at[0]}, inside the door and before the strip`);
      assert.ok(Math.abs(p.at[2] + 34) < 1 && Math.abs(p.at[1] - 104) < 0.5, `${key}: in the aisle, at the floor's height`);
      assert.equal(yawTo(p.at, p.face!), 90, `${key}: looking up the aisle, to the strip and the check`);
    }
    // (any other check of the Market stays where the seed puts him)
    const other = placeOf({ ...kak, folder: "Market", id: giftHash("master_sword"), at: [137.6, 105.1, -32.3], face: [] } as unknown as Check)!;
    assert.deepEqual(other.at, [137.6, 105.1, -32.3]);
  },
  // (from the escape on the game keeps a save of its own and answers every other one with no; no map change ends that:
  //  only a load, a death or the title. Read in the game's files and program 2026-12-23)
  "Bug 674: no Warp here out of the castle's escape or the last fight, where the game's saving is off": async (_game, assert) => {
    for (const map of ["CrumblingGanonCastle", "FinalBattleField"]) {
      for (const mode of ["play", "paused"]) {
        const { g, m } = stand({ mode, loading: false, map, age: "adult" } as St);
        assert.equal(m.go(kak, kak.name), false, `${map}, ${mode}: refused`);
        assert.equal(g.said.length, 1, "and said why");
        await run(m, 1);
        assert.deepEqual([g.travels, g.puts, m.going], [[], [], null], "nothing asked");
      }
    }
    // (asked before the escape, the game busy with another travel, and asked again only once he is in it)
    const { g, m } = stand({ mode: "play", loading: false, map: "InsideGanonCastle", age: "adult" } as St,
      () => ({ done: false, why: "another teleport is still in progress (one every 8 s)" }));
    assert.equal(m.go(kak, kak.name), true, "in the castle itself he can");
    await run(m, 1);
    g.st = { mode: "play", loading: false, map: "CrumblingGanonCastle", age: "adult" } as St;
    await run(m, RETRY + 1);
    assert.equal(g.travels.length, 1, "not asked again in the escape");
    assert.equal(m.going, null, "let go");
    for (const map of ["GanonCastle", "InsideGanonCastle"]) {
      const x = stand({ mode: "play", loading: false, map, age: "adult" } as St);
      assert.equal(x.m.go(kak, kak.name), true, `${map}: as before`);
    }
  },
  // (Link's own bag is set aside in memory only while the game lends him one, and no saved flag says so)
  "Bug 680: no Warp here in any of the game's 27 dream maps; every other map as before": async (_game, assert) => {
    const DREAM = [
      "BarinadeStage", "BigOctoStage", "BongoBongoStage", "BossRushIntervalRoom", "DarkLinkStage", "DeadHandStage", "DinolfosStage",
      "DodongoStage", "EnemyMuseum", "FlareDancerStage", "GanonStage", "GanondorfStage", "GerudoThiefStage", "GohmaStage",
      "IronKnuckleBlackStage", "IronKnuckleWhiteStage", "LizalfosStage", "MegStage", "MorphaStage", "NaboruStage", "PhantomGanonStage",
      "StalfosStage", "StalfosWeakStage", "TwinrovaStage", "VolvagiaStage", "WolfosStage", "WolfosWhiteStage",
    ];
    assert.equal(DREAM.length, 27);
    for (const map of DREAM) {
      const { g, m } = stand({ mode: "play", loading: false, map, age: "adult" } as St);
      assert.equal(m.go(kak, kak.name), false, `${map}: refused`);
      await run(m, 1);
      assert.deepEqual([g.travels, g.puts, m.going, g.said.length], [[], [], null, 1], `${map}: nothing asked, and said why`);
    }
    for (const map of ["ShadowTemple", "InsideTheDekuTree", "GerudoFortress_Adult", "KakarikoVillage_Child"]) {
      const { m } = stand({ mode: "play", loading: false, map, age: "adult" } as St);
      assert.equal(m.go(kak, kak.name), true, `${map}: as before`);
    }
  },
  "pure: Go there says why it can't: no save, no place, the age, no map, a scene, a load, one already on its way": {
    fake: true, run: async (_game, assert) => {
      const { g, m } = stand({ mode: "title", loading: false, map: null, age: null });
      const no = (p: Place | null, words: RegExp, why: string): void => {
        g.said.length = 0;
        g.travels.length = 0;
        assert.equal(m.go(p, p?.name ?? "A check"), false, why);
        assert.match(g.said.join(" | "), words, why);
        assert.equal(g.travels.length, 0, `${why}: no travel asked`);
      };
      no(kak, /Load a save first/, "at the title");
      g.st = { mode: "play", loading: false, map: "KokiriForest_Child", age: "child" };
      no(null, /A check: the seed keeps no place/, "no place");
      no({ ...kak, ages: "A" }, /not there for young Link\. Change age first/, "the adult's only");
      no(castle, /no map to travel to for HyruleCastle/, "no map for his age");
      no({ ...castle, name: "The wasteland's chest", folder: "HountedWasteland" }, /could not travel out of there again/, "a child stranded");
      g.st = { mode: "movie", loading: false, map: "KokiriForest_Child", age: "child" };
      no(kak, /A scene is playing: try again when it ends/, "in an event");
      g.st = { mode: "play", loading: true, map: "KokiriForest_Child", age: "child" };
      no(kak, /loading/, "in a load");
      g.st = { mode: "paused", loading: false, map: "KokiriForest_Child", age: "child" };
      assert.equal(m.go(kak, kak.name), true, "paused (a menu open): on his way");
      no(castle, /Already on the way to Kakariko's chest/, "another Go there on its way");
      log.info(`[measure] said: ${g.said.join(" | ")}`);
    },
  },

  "pure: Go there to another map: travel, the map settled 5 s in play, put each frame until a menu lets it, turned to the check": {
    fake: true, run: async (_game, assert) => {
      const { g, m } = stand({ mode: "paused", loading: false, map: "KokiriForest_Child", age: "child" });
      const ends: GoEnd[] = [];
      m.ended = (e) => ends.push(e);
      assert.ok(m.go(kak, kak.name));
      await run(m, 0.1);
      assert.deepEqual(g.travels, [], "the window he asked in is open: nothing asked of the game (bug 981)");
      g.st = { mode: "play", loading: false, map: "KokiriForest_Child", age: "child" };
      await run(m, 0.1);
      assert.deepEqual(g.travels, ["KakarikoVillage_Child"], "the child's map of the folder");
      assert.match(g.said[0], /Going to Kakariko's chest: travelling there/);
      // (the load, then a scene on arrival: nothing put meanwhile, the count started again after it)
      g.st = { mode: "loading", loading: true, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 2);
      g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 3);
      g.st = { mode: "movie", loading: false, map: "KakarikoVillage_Child", age: "child" };
      await run(m, 2);
      g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
      g.menu = true;
      await run(m, SETTLE_TRAVEL - 0.2);
      assert.equal(g.puts.length, 0, "not before 5 s in play after the scene");
      await run(m, 1);
      assert.equal(g.puts.length, 0, "a menu open: refused, asked again");
      assert.ok(m.going, "still on his way");
      g.menu = false;
      await run(m, 0.1);
      assert.deepEqual(g.puts, [[1, 2, 3]], "put once, when the menu shut");
      assert.equal(ends.length, 1);
      assert.ok(ends[0].ok && ends[0].name === kak.name && ends[0].seconds > SETTLE_TRAVEL, `its end told: ${JSON.stringify(ends[0])}`);
      assert.equal(m.going, null);
      await run(m, 1);
      assert.ok(g.turns.length > 5 && g.turns.every((y) => y === 0), "turned to the check (north of him) for half a second");
      const n = g.turns.length;
      await run(m, 1);
      assert.equal(g.turns.length, n, "then left alone");
    },
  },

  "pure: Go there in his own map waits 1.5 s; a travel refused for another in progress is asked again 9 s on; one refused otherwise said and dropped; a minute gives up": {
    fake: true, run: async (_game, assert) => {
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" });
        assert.ok(m.go(kak, kak.name));
        await run(m, SETTLE_SAME - 0.2);
        assert.equal(g.puts.length, 0);
        await run(m, 0.4);
        assert.equal(g.puts.length, 1, "his own map: no travel, put after 1.5 s");
        assert.equal(g.travels.length, 0);
      }
      {
        let busy = true;
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" },
          () => (busy ? { done: false, why: "another teleport is still in progress (one every 8 s)" } : { done: true, why: null }));
        assert.ok(m.go(kak, kak.name));
        await run(m, 0.2);
        assert.match(g.said.join(" | "), /another travel is still in progress .* trying again in 9 s/);
        assert.ok(m.going, "kept: asked again");
        busy = false;
        await run(m, RETRY - 1);
        assert.equal(g.travels.length, 1, "not before 9 s");
        await run(m, 1.2);
        assert.equal(g.travels.length, 2, "asked again 9 s on");
        g.st = { mode: "play", loading: false, map: "KakarikoVillage_Child", age: "child" };
        await run(m, SETTLE_TRAVEL + 0.2);
        assert.equal(g.puts.length, 1, "then there");
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" }, () => ({ done: false, why: "an event playing" }));
        assert.ok(m.go(kak, kak.name));
        await run(m, 0.2);
        assert.match(g.said.join(" | "), /could not travel: an event playing/);
        assert.equal(m.going, null, "dropped");
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" });
        const ends: GoEnd[] = [];
        m.ended = (e) => ends.push(e);
        assert.ok(m.go(kak, kak.name));
        await run(m, GIVE_UP + 0.5);
        assert.ok(ends.length === 1 && !ends[0].ok && /not there in 60 s \(in KokiriForest_Child, play\)/.test(ends[0].why ?? ""), `its end told: ${JSON.stringify(ends)}`);
        assert.match(g.said.join(" | "), /Link did not get there/);
        assert.equal(m.going, null);
        assert.equal(g.puts.length, 0);
      }
      {
        const { g, m } = stand({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" });
        assert.ok(m.go(kak, kak.name));
        g.st = { mode: "title", loading: false, map: null, age: null };
        await run(m, 0.1);
        assert.equal(m.going, null, "let go at the title");
      }
    },
  },

  // (bug 983: taken out of one the game saves nothing more until a load, the same as by Return home)
  "Warp here and Go there: refused in the fights that switch the game's saving off, at their step and in their room, and no longer": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const quests: Record<string, string[]> = {};
      for (const [, quest, step] of FIGHTS) (quests[quest] ??= ["Ready"]).push(step);
      for (const steps of Object.values(quests)) steps.push("Won");
      game.setGameDataList({ enums: quests });
      await game.start();
      goto.startGoThere();
      const ROOM = "No warp while this room is shut: clear it first, or load your save.";
      const may = async (map: string, quest: string, step: string, at: V3, folder: string): Promise<[boolean | null, string[]]> => {
        game.setFlag(quest, step as never, { kind: "enum" });
        game.enterMap(map, { age: "adult" });
        game.setPlayer({ life: 12, maxLife: 12, position: { x: at[0], y: at[1], z: at[2] } });
        await game.frames(3);
        let went: boolean | null = null;
        const words: string[] = [];
        const ask = frame.on(() => { went ??= goto.goThere({ id: "00000000000000a1", name: "Chest", folder, ages: "CA", at: [1, 2, 3] } as never, (t) => { words.push(t); return true; }); });
        await game.frames(2);
        ask.off();
        game.toTitle();
        await game.waitFor(() => goto.goingTo() === null, 60);
        game.setFlag(quest, "Ready" as never, { kind: "enum" });
        return [went, words];
      };
      for (const [map, quest, step, inside, outside] of FIGHTS) {
        const why = `${map}, ${step}`;
        assert.deepEqual(await may(map, quest, step, inside, map), [false, [ROOM]], `${why}: Warp here`);
        assert.deepEqual(await may(map, quest, step, inside, "KakarikoVillage"), [false, [ROOM]], `${why}: Go there`);
        assert.equal((await may(map, quest, step, outside, map))[0], true, `${why}: out of the room`);
        assert.equal((await may(map, quest, "Won", inside, map))[0], true, `${why}: the fight won, its step gone on`);
        assert.equal((await may(map, quest, "Ready", inside, map))[0], true, `${why}: a save from before it loaded`);
      }
    },
  },
  // (bug 798: taken off Ingo's paid ride the game's step stays, and Epona's Song gives no Epona until a load or his "enough")
  "Go there: refused in a minigame, in the minigame's own maps alone": {
    fake: true, run: async (game, assert) => {
      const steps = ["Ready", "HorseRidingPlaying", "GambleRacePlaying", "Complete"], quest = "Step_MiniGame_GambleRace";
      game.setGameDataList({ enums: { [quest]: steps } });
      await game.start();
      goto.startGoThere();
      const may = async (map: string, step: string, folder: string): Promise<string> => {
        game.setFlag(quest, step as never, { kind: "enum" });
        game.enterMap(map, { age: "adult" });
        game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 100, z: 0 } });
        await game.frames(3);
        let went: boolean | null = null;
        const ask = frame.on(() => { went ??= goto.goThere({ id: "00000000000000a1", name: "Chest", folder, ages: "CA", at: [1, 2, 3] } as never); });
        await game.frames(2);
        ask.off();
        game.toTitle();
        await game.waitFor(() => goto.goingTo() === null, 60);
        return `${step} in ${map}, to ${folder}: ${went ? "goes" : "refused"}`;
      };
      const field = "HyruleField_Adult", forest = "KokiriForest_Adult";
      for (const step of ["Ready", "Complete"]) assert.equal(await may(field, step, "HyruleField"), `${step} in ${field}, to HyruleField: goes`);
      assert.equal(await may(forest, "HorseRidingPlaying", "KokiriForest"), `HorseRidingPlaying in ${forest}, to KokiriForest: goes`, "a step left behind refuses nothing elsewhere");
      for (const step of ["HorseRidingPlaying", "GambleRacePlaying"]) assert.equal(await may(field, step, "HyruleField"), `${step} in ${field}, to HyruleField: refused`);
    },
  },
  "Go there: refused on Dampe's digging tour, never by a tour left behind (bug 854)": {
    fake: true, run: async (game, assert) => {
      const quest = "Step_MiniGame_DiggingHole";
      game.setGameDataList({ enums: { [quest]: ["Ready", "Wait", "PlayDiggingHole"] } });
      await game.start();
      goto.startGoThere();
      for (const [step, on, goes] of [["Wait", false, true], ["PlayDiggingHole", true, false], ["PlayDiggingHole", false, true]] as const) {
        game.setFlag(quest, step as never, { kind: "enum" });
        game.setFlag("GraveYard_DiggingHoleTour_Start", (on ? 1 : 0) as never, { kind: "bool" });
        game.enterMap("Graveyard_Child", { age: "child" });
        game.setPlayer({ life: 12, maxLife: 12, position: { x: -36.5, y: 98, z: 8.5 } });
        await game.frames(3);
        let went: boolean | null = null;
        const ask = frame.on(() => { went ??= goto.goThere({ id: "00000000000000a1", name: "Chest", folder: "Graveyard", ages: "CA", at: [1, 2, 3] } as never); });
        await game.frames(2);
        ask.off();
        assert.equal(went, goes, `${step}, the tour ${on ? "on" : "off"}`);
        game.toTitle();
        await game.waitFor(() => goto.goingTo() === null, 60);
      }
    },
  },
  // (Return home asked it from the start; the cheat did not, and Start's let-go of a hold then took Link through another
  //  seed's save: hunt38-our-holds.md D)
  "Warp here: refused while nothing of the seed's may be written, in Return home's words; a hold begun on the way lets it go": async (_game, assert) => {
    for (const words of [SAVE_SEED_WORDS.other, LOADING]) for (const to of [kak, { ...kak, folder: "KokiriForest" }]) for (const begun of [false, true]) {
      const said: string[] = [], travels: string[] = [], puts: number[][] = [], why = `${to.folder}, ${begun ? "begun on the way" : "at the press"}`;
      let held: string | null = begun ? null : words;
      const m = new GoThere({
        state: () => ({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" }) as St,
        destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: "KakarikoVillage_Child", adult: "KakarikoVillage_Adult" }],
        travel: (map: string) => { travels.push(map); return Promise.resolve({ done: false, why: BUSY.why }); },
        setPosition: (p: readonly number[]) => { puts.push([...p]); return true; },
        turn: () => {}, say: (t: string) => { said.push(t); }, held: () => held,
      } as GoDeps);
      assert.equal(m.go(to, to.name), begun, why);
      await run(m, 0.2);
      held = words;
      const asked = travels.length;
      await run(m, RETRY + 1);
      assert.equal(said[said.length - 1], words, `${why}: its words`);
      assert.deepEqual([puts, travels.length, m.going], [[], asked, null], `${why}: not put, not asked again`);
      held = null;
      assert.equal(m.go(to, to.name), true, `${why}: the hold over, he may`);
    }
  },
  // (the mode goes on reading "play" for a quarter of a second after the menu opened; here it is kept so for longer)
  "warp: from the frame the game's own menu is told up it counts as paused, whatever the mode still reads": {
    fake: true, run: async (game, assert) => {
      keepSeed(game, 5);   // (with none the mod itself holds play)
      await game.start();
      startPlayHold();
      game.enterMap("KokiriForest_Child", { age: "child" });
      game.setPlayer({ life: 12, maxLife: 12, position: { x: 9, y: 100, z: 9 } });
      await game.frames(150);
      await game.waitFor(() => !game.paused, 600);   // (the start's check over)
      await game.frames(20);
      const mode = (): string => gameIO(null).look(0).mode;
      assert.equal(mode(), "play");
      game.setGamePaused(true);
      await game.frames(2);
      assert.deepEqual([game.state().mode, mode()], ["play", "paused"]);
      await game.frames(110);
      assert.equal(mode(), "paused");
      game.setGamePaused(false);
      await game.frames(2);
      assert.equal(mode(), "play");
    },
  },
  // (bug 981: Longshot takes a travel at Link's next step and keeps the ask up to 30 s, over a load too, and has no call
  //  that takes it back: asked under the pause menu, "Load" chosen in it, the save loaded was travelled)
  "Go there (bug 981): the travel is asked at Link's next step, never in a menu, a scene or a load; a save loaded before it drops it": async (_game, assert) => {
    const at = (mode: string): St => ({ mode, loading: mode === "loading", map: "KokiriForest_Child", age: "child" }) as St;
    for (const load of [true, false]) {
      const { g, m } = stand(at("paused"));
      assert.equal(m.go(kak, kak.name), true, "asked with a menu open: on his way");
      await run(m, 3);
      assert.deepEqual(g.travels, [], "nothing is asked of the game yet");
      if (load) { g.st = at("loading"); await run(m, 1); m.loaded(); }
      g.st = at("play");
      await run(m, RETRY + 1);
      assert.deepEqual([g.travels, g.puts], [load ? [] : ["KakarikoVillage_Child"], []], load ? "dropped by the load" : "the menu closed: asked");
    }
    // (turned down for another travel, and asked again)
    for (const mode of ["paused", "movie", "loading"]) {
      const { g, m } = stand(at("play"), () => BUSY);
      m.go(kak, kak.name);
      await run(m, 0.3);
      assert.equal(g.travels.length, 1);
      g.st = at(mode);
      await run(m, RETRY + 2);
      assert.equal(g.travels.length, 1, `not asked again in ${mode}`);
      g.st = at("play");
      await run(m, 0.3);
      assert.equal(g.travels.length, 2, `asked again after ${mode}`);
    }
  },
  // (as he falls "play" is read for some fifteen frames more: hunt39-game-over.md)
  "Go there, Warp here and Return home: refused without words while Link has no life left, and one on its way waits": async (_game, assert) => {
    for (const to of [kak, { ...kak, folder: "KokiriForest" }]) {
      let dead = true;
      const did: string[] = [];
      const m = new GoThere({
        state: () => ({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" }) as St,
        destinations: () => [{ child: "KakarikoVillage_Child", adult: "KakarikoVillage_Adult" }],
        travel: (map: string) => { did.push(map); return Promise.resolve(BUSY); }, setPosition: () => { did.push("put"); return true; },
        turn: () => {}, say: (t: string) => { did.push(t); }, dead: () => dead,
      } as GoDeps);
      assert.equal(m.go(to, to.name), false);
      assert.deepEqual(did, [], "no words, nothing asked");
      dead = false;
      assert.equal(m.go(to, to.name), true);
      await run(m, 0.2);
      dead = true; did.length = 0;
      await run(m, RETRY + 2);
      assert.deepEqual(did, [], `${to.folder}: neither asked again nor put`);
      assert.ok(m.going, "kept for a fairy");
      m.loaded(); dead = false; did.length = 0;
      await run(m, RETRY + 2);
      assert.deepEqual([did, m.going], [[], null], "the load after it drops it");
    }
  },
  "Go there, Warp here and Return home: in the game they ask for his life": {
    fake: true, run: async (game, assert) => {
      await game.start();
      goto.startGoThere();
      game.enterMap("KokiriForest_Child", { age: "child" });
      game.setPlayer({ life: 0, maxLife: 12, position: { x: 0, y: 100, z: 0 } });
      await game.frames(5);
      const ask = async (press: () => boolean): Promise<[boolean | null, string[]]> => {
        let went: boolean | null = null;
        const told: string[] = [];
        const on = frame.on(() => { went ??= press(); });
        await game.frames(2);
        on.off();
        return [went, told];
      };
      const tell = (words: string[]) => (t: string): boolean => { words.push(t); return true; }, words: string[] = [];
      const chest = { id: "00000000000000a1", name: "Chest", folder: "KokiriForest", ages: "CA", at: [1, 2, 3] } as never;
      const all = [() => goto.goThere(chest, tell(words)), () => goto.goHome(tell(words)), () => goto.mayGoHome(tell(words))];
      for (const press of all) assert.equal((await ask(press))[0], false);
      assert.deepEqual(words, []);
      game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 100, z: 0 } });
      await game.frames(2);
      assert.equal((await ask(all[2]))[0], true, "alive: he may");
      assert.equal((await ask(all[0]))[0], true);
    },
  },
  "Go there: a minigame's refusal has Return home's words, and one begun on the way lets it go": {
    fake: true, run: async (_game, assert) => {
      for (const to of [kak, { ...kak, folder: "KokiriForest" }]) for (const begun of [false, true]) {
        const said: string[] = [], travels: string[] = [], puts: number[][] = [];
        let playing = !begun;
        const m = new GoThere({
          state: () => ({ mode: "play", loading: false, map: "KokiriForest_Child", age: "child" }) as St,
          destinations: () => [{ child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { child: "KakarikoVillage_Child", adult: "KakarikoVillage_Adult" }],
          travel: (map: string) => { travels.push(map); return Promise.resolve({ done: false, why: BUSY.why }); },
          setPosition: (p: readonly number[]) => { puts.push([...p]); return true; },
          turn: () => {}, say: (t: string) => { said.push(t); }, minigame: () => playing,
        } as GoDeps);
        assert.equal(m.go(to, to.name), begun, `${to.folder}: ${begun ? "on his way" : "refused"}`);
        await run(m, 0.2);
        playing = true;
        const asked = travels.length;
        await run(m, RETRY + 1);
        assert.equal(said[said.length - 1], home.HOME_WORDS.minigame, `${to.folder}: its words`);
        assert.deepEqual([puts, travels.length, m.going], [[], asked, null], `${to.folder}: not put, not asked again`);
      }
    },
  },

  "pure: the game run's Go there drive: an age's checks with a place, map by map, Link's map first": {
    fake: true, run: async (_game, assert) => {
      const c = (name: string, folder: string, ages: string, at: number[] = [0, 0, 0]): Check => ({ name, folder, ages, at, face: [], area: folder, id: name, rule: "" }) as Check;
      const cs = [c("a1", "A", "C"), c("b1", "B", "CA"), c("a2", "A", "A"), c("k1", "K", "C"), c("b2", "B", "C"), c("none", "B", "C", [])];
      assert.deepEqual(goOrder(cs, "child", "K_Child").map((x) => x.name), ["k1", "a1", "b1", "b2"], "Link's map first, then by map; no place left out");
      assert.deepEqual(goOrder(cs, "adult", null).map((x) => x.name), ["a2", "b1"]);
    },
  },
} satisfies Tests;
