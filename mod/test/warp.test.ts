// Stage F: a boss's blue warp leads out by the door Link came in by (src/warp.ts, Way 1's warp.ts ported). Fake game,
// no game data: the doors and boss rooms are the plan's pairs (DoorsPlan dm, bm), the places Way 1's tables.

import type { Tests } from "longshot/testing";
import { CUT_OFF, OWNER, cutSettings } from "../src/fixed.ts";
import {
  BOSS_ROOMS, DOOR_OUTSIDE, GIVE_UP, WAIT, WarpWatch, bossDungeon, inBossRoom, look, mapFor, rodeOut, warpOutDoor,
  warpOutPlace, warpStepper, type Look, type WarpIO,
} from "../src/warp.ts";

/** seed 101 of the owner's settings at placement 65 (makeSeed, this PC): the moved doors and boss rooms */
const DM = [["ForestTemple", "WaterTemple"], ["FireTemple", "GerudoTrainingGround"], ["IceCavern", "ForestTemple"], ["WaterTemple", "IceCavern"],
  ["GerudoTrainingGround", "FireTemple"], ["InsideTheDekuTree", "InsideJabuJabuBelly"], ["InsideJabuJabuBelly", "InsideTheDekuTree"]] as const;
const BM = [["ForestTemple", "WaterTemple"], ["FireTemple", "SpiritTemple"], ["WaterTemple", "FireTemple"], ["SpiritTemple", "ForestTemple"]] as const;

const ROOM = (d: string) => { const [x, y, z] = BOSS_ROOMS[d]; return { x, y, z }; };
/** a look, `now` in seconds */
const L = (now: number, map: string | null, mode: string, o: Partial<Look> = {}): Look =>
  ({ now, mode, loading: false, map, age: "adult", at: null, alive: true, ...o });

/** Morpha's room (the Water Temple's map), a fight, the ride's scene, the load, Lake Hylia in play: the watch's lines and move */
function ride(watch: WarpWatch, boss: string, out: string, o: { alive?: boolean; ageAfter?: "child" | "adult"; ageIn?: "child" | "adult" } = {}) {
  const said: string[] = [];
  let move = null;
  const at = ROOM(boss), ageIn = o.ageIn ?? "adult";
  const feed = (l: Look) => { const r = watch.step(l); said.push(...r.said); if (r.move) move = r.move; };
  feed(L(0, boss, "play", { at, age: ageIn }));
  feed(L(1, boss, "movie", { at, age: ageIn }));      // (the boss's intro)
  feed(L(100, boss, "play", { at, age: ageIn }));     // (the fight)
  feed(L(200, boss, "movie", { at, age: ageIn, alive: o.alive ?? true }));     // (the ride, or a death's scenes)
  feed(L(205, boss, "play", { at, age: ageIn }));
  feed(L(206, boss, "loading", { at: { x: 0, y: 0, z: 0 }, loading: true, age: ageIn }));
  for (let t = 207; t < 207 + 10; t += 0.5) feed(L(t, out, t < 209 ? "movie" : "play", { age: o.ageAfter ?? ageIn }));
  return { said, move: move as ReturnType<WarpWatch["step"]>["move"] };
}

export default {
  "warp: pure: the door Link came in by, its outside, the boss's room and the ride (Way 1's cases, the plan's pairs)": (_game, assert) => {
    // Way 1's own test: Morpha fought from the Fire Temple's room, the Fire Temple behind Dodongo's door
    const dm = [["DodongoCavern", "FireTemple"], ["FireTemple", "DodongoCavern"]] as const, bm = [["FireTemple", "WaterTemple"]] as const;
    assert.equal(warpOutDoor("WaterTemple", dm, bm), "DodongoCavern");
    assert.equal(warpOutDoor("DodongoCavern", dm, bm), "FireTemple", "no boss moved: the dungeon's door");
    assert.equal(warpOutDoor("ForestTemple", dm, bm), "ForestTemple", "nothing moved: its own");
    assert.equal(warpOutPlace("ForestTemple", false, dm, bm), null, "its own door, the same age: the game's place");
    assert.equal(warpOutPlace("ForestTemple", true, dm, bm)?.folder, "SacredForestMeadow", "its own door, aged: still taken");
    const p = warpOutPlace("WaterTemple", false, dm, bm);
    assert.equal(p?.folder, "DeathMountainTrail");
    assert.deepEqual(p?.at, [-44.3, 109.72, -17.63]);
    // seed 101 of the owner's settings: Morpha's room is the Forest Temple's, the Forest Temple behind the Ice Cavern's door
    assert.equal(warpOutDoor("WaterTemple", DM, BM), "IceCavern");
    assert.equal(warpOutPlace("WaterTemple", false, DM, BM)?.folder, "ZoraFountain");
    assert.equal(warpOutDoor("FireTemple", DM, BM), "ForestTemple", "Volvagia from the Water Temple's room, the Water Temple behind the Forest Temple's door");
    assert.equal(warpOutDoor("SpiritTemple", DM, BM), "GerudoTrainingGround", "Twinrova from the Fire Temple's room, the Fire Temple behind the Training Ground's door");
    assert.equal(warpOutPlace("SpiritTemple", false, DM, BM)?.ages, "A", "an adult's door alone");
    assert.equal(warpOutDoor("ShadowTemple", DM, BM), "ShadowTemple", "Bongo Bongo, nothing moved");
    assert.equal(warpOutDoor("InsideJabuJabuBelly", DM, BM), "InsideTheDekuTree", "Barinade (no boss room moved): his belly behind the Deku Tree's door");
    assert.equal(warpOutPlace("InsideJabuJabuBelly", false, DM, BM)?.folder, "KokiriForest");
    assert.equal(warpOutPlace("InsideGanonCastle", false, DM, BM), null, "Ganon's castle is in no pool");
    for (const d of Object.keys(DOOR_OUTSIDE)) assert.ok(BOSS_ROOMS[d] || ["BottomOfTheWell", "IceCavern", "GerudoTrainingGround"].includes(d), d);
    assert.equal(bossDungeon("WaterTemple_Adult"), "WaterTemple");
    assert.equal(bossDungeon("WaterTemple"), "WaterTemple");
    assert.equal(bossDungeon("KokiriForest_Child"), null);
    assert.equal(bossDungeon(null), null);
    assert.ok(inBossRoom("WaterTemple", ROOM("WaterTemple")) && !inBossRoom("WaterTemple", { x: 100, y: 131.4, z: -75.3 }));
    assert.ok(!inBossRoom("BottomOfTheWell", { x: 0, y: 0, z: 0 }), "no boss: never in its room");
    const J = "InsideJabuJabuBelly", none = { atBoss: null, sceneAt: null };
    const opening = look(look(none, J, "play", true, true, 0), J, "movie", true, true, 1);
    assert.deepEqual(opening, { atBoss: J, sceneAt: 1 }, "a scene in the room, alive");
    const fought = look(opening, J, "play", true, true, 100);
    assert.equal(rodeOut(fought, 100), false, "the opening scene long before: the fight, no ride");
    const after = look(look(look(fought, J, "movie", true, true, 200), J, "play", true, true, 205), J, "loading", false, true, 206);
    assert.equal(rodeOut(after, 207), true, "the ride's scene, a moment in play in the room, the load");
    assert.equal(rodeOut(look(after, J, "play", false, true, 210), 210), false, "back out of the room in play: no ride");
    assert.deepEqual(look(none, J, "movie", true, false, 5), none, "a death's scenes: no ride");
    const dests = [{ name: "a", child: "KokiriForest_Child", adult: "KokiriForest_Adult" }, { name: "b", child: null, adult: "ZoraFountain_Adult" }];
    assert.equal(mapFor("ZoraFountain", "adult", dests), "ZoraFountain_Adult");
    assert.equal(mapFor("ZoraFountain", "child", dests), null);
    assert.equal(mapFor("KokiriForest", "child", dests), "KokiriForest_Child");
  },

  "warp: the watch: a ride out of Morpha's room is followed to the Ice Cavern's door after WAIT in play (seed 101)": (_game, assert) => {
    const r = ride(new WarpWatch(DM, BM), "WaterTemple", "LakeHylia_Adult");
    assert.ok(r.said.includes("warp: WaterTemple play, in the boss's room"), r.said.join(" | "));
    assert.ok(r.said.includes("warp: WaterTemple's boss's warp ridden as an adult"), r.said.join(" | "));
    assert.ok(r.move, r.said.join(" | "));
    assert.equal(r.move!.door, "IceCavern");
    assert.equal(r.move!.place.folder, "ZoraFountain");
    assert.equal(r.move!.aged, false);
    assert.ok(r.said.some((s) => s === "warp: WaterTemple's boss was fought by the door of IceCavern: to outside the Ice Cavern"), r.said.join(" | "));
    assert.ok(WAIT > 0 && GIVE_UP > WAIT);
  },

  "warp: the watch: Gohma's warp as the game plays it (w2d14): Kokiri Forest's scenes read as the title a while and last 8 minutes, then the move": (_game, assert) => {
    // (seed 101: the Deku Tree behind Jabu-Jabu's door. w2d14's states after the ride, from the drive's log: loading
    //  KokiriForest_Child 15.1 s, paused 16.7, play 16.7, movie 16.8, "title, no map" 142.7, movie 170.6, play 491.4)
    const w = new WarpWatch(DM, BM), said: string[] = [];
    let move: ReturnType<WarpWatch["step"]>["move"] = null;
    const at = ROOM("InsideTheDekuTree");
    const feed = (from: number, to: number, map: string | null, mode: string, o: Partial<Look> = {}) => {
      for (let t = from; t < to; t += 0.5) { const r = w.step(L(t, map, mode, { age: "child", ...o })); said.push(...r.said); if (r.move) move = r.move; }
    };
    feed(0, 5, "InsideTheDekuTree", "play", { at });
    feed(5, 19, "InsideTheDekuTree", "movie", { at });             // (the warp's question and its ride)
    feed(19, 19.5, "InsideTheDekuTree", "play", { at });
    feed(19.5, 20, "InsideTheDekuTree", "loading", { at, loading: true });
    feed(20, 21.6, "KokiriForest_Child", "loading", { loading: true });
    feed(21.6, 21.7, "KokiriForest_Child", "paused");
    feed(21.7, 147.6, "KokiriForest_Child", "movie");               // (the Great Deku Tree's death)
    feed(147.6, 175.5, null, "title");                             // (read as the title between its scenes)
    feed(175.5, 496.3, "KokiriForest_Child", "movie");             // (the Kokiri Emerald and the rest)
    feed(496.3, 510, "KokiriForest_Child", "play", { at: { x: 38.47, y: 113.15, z: 0.59 } });
    assert.ok(said.includes("warp: InsideTheDekuTree's boss's warp ridden as a child"), said.join(" | "));
    assert.ok(move, said.join(" | "));
    assert.equal(move!.door, "InsideJabuJabuBelly");
    assert.equal(move!.place.folder, "ZoraFountain");
    assert.ok(said.includes("warp: InsideTheDekuTree's boss was fought by the door of InsideJabuJabuBelly: to outside Jabu-Jabu"), said.join(" | "));
    assert.ok(GIVE_UP > 496, `GIVE_UP ${GIVE_UP} s: the game's own scenes took 475 s after the ride`);
  },

  "warp: the watch: a ride's scenes left for the title and a save loaded elsewhere: the ride is dropped, said": (_game, assert) => {
    const w = new WarpWatch(DM, BM), said: string[] = [];
    let move: ReturnType<WarpWatch["step"]>["move"] = null;
    const at = ROOM("InsideTheDekuTree");
    const feed = (from: number, to: number, map: string | null, mode: string, o: Partial<Look> = {}) => {
      for (let t = from; t < to; t += 0.5) { const r = w.step(L(t, map, mode, { age: "child", ...o })); said.push(...r.said); if (r.move) move = r.move; }
    };
    feed(0, 5, "InsideTheDekuTree", "play", { at });
    feed(5, 19, "InsideTheDekuTree", "movie", { at });
    feed(19, 20, "InsideTheDekuTree", "loading", { at, loading: true });
    feed(20, 40, "KokiriForest_Child", "movie");
    feed(40, 60, null, "title");                                   // (the player quit to the title)
    feed(60, 62, "HyruleField", "loading", { loading: true });       // (and loaded a save made elsewhere)
    feed(62, 80, "HyruleField", "play");
    assert.equal(move, null, said.join(" | "));
    assert.ok(said.some((s) => s.startsWith("warp: InsideTheDekuTree's warp's scenes left for the title")), said.join(" | "));
  },

  "warp: the watch: a death in the boss's room is no ride; Bongo Bongo by his own door leaves Link where the game put him": (_game, assert) => {
    const dead = ride(new WarpWatch(DM, BM), "WaterTemple", "LakeHylia_Adult", { alive: false });
    assert.equal(dead.move, null);
    assert.ok(!dead.said.some((s) => s.includes("ridden")), dead.said.join(" | "));
    const own = ride(new WarpWatch(DM, BM), "ShadowTemple", "Graveyard_Adult");
    assert.equal(own.move, null);
    assert.ok(own.said.includes("warp: ShadowTemple's boss was fought by its own door: Link stays where the game put him"), own.said.join(" | "));
  },

  "warp: the watch: a warp that made Link the other age makes him the age he rode it at, then the door": (_game, assert) => {
    // (Phantom Ganon fought by young Link: Boss shuffle with a child's room, or Either age's items: the warp's scenes make him an adult)
    const r = ride(new WarpWatch([], []), "ForestTemple", "KokiriForest_Adult", { ageIn: "child", ageAfter: "adult" });
    assert.ok(r.move, r.said.join(" | "));
    assert.equal(r.move!.aged, true);
    assert.equal(r.move!.age, "child");
    assert.equal(r.move!.place.folder, "SacredForestMeadow", "his own door, aged: its outside");
    assert.ok(r.said.some((s) => s.includes("the warp made Link an adult: child again")), r.said.join(" | "));
  },

  "warp: in play: the move is made (setAge when aged, then travel, then Link put once in play there)": async (game, assert) => {
    const calls: string[] = [], said: string[] = [];
    let l: Look = L(0, "ForestTemple", "play", { at: ROOM("ForestTemple"), age: "child" });
    const io: WarpIO = {
      look: (now) => ({ ...l, now }),
      travel: async (map) => { calls.push(`travel ${map}`); return { done: true, why: null }; },
      setAge: async (age) => { calls.push(`age ${age}`); return { done: true, why: null }; },
      setPosition: (at) => { calls.push(`put ${at.x} ${at.y} ${at.z}`); return true; },
      dests: () => [{ child: "SacredForestMeadow_Child", adult: "SacredForestMeadow_Adult" }],
      say: (t) => said.push(t),
      tell: (t) => said.push(`told: ${t}`),
    };
    const step = warpStepper({ dm: [], bm: [] }, io);
    const run = async (n: number, dt: number) => { for (let k = 0; k < n; k++) { step(dt); await game.frames(1); } };
    await run(2, 0.5);
    l = { ...l, mode: "movie" }; await run(2, 0.5);
    l = { ...l, mode: "loading", loading: true, at: null }; await run(1, 0.5);
    l = L(0, "KokiriForest_Adult", "play", { age: "adult" }); await run(10, 0.5);
    assert.deepEqual(calls.slice(0, 2), ["age child", "travel SacredForestMeadow_Child"], `${calls.join(", ")} | ${said.join(" | ")}`);
    l = L(0, "SacredForestMeadow_Child", "play", { age: "child" }); await run(14, 0.5);
    assert.deepEqual(calls, ["age child", "travel SacredForestMeadow_Child", "put -6.98 119.19 -116.94"], `${calls.join(", ")} | ${said.join(" | ")}`);
    assert.ok(said.includes("told: The blue warp takes you outside the Forest Temple."), said.join(" | "));
    assert.ok(said.some((s) => s.startsWith("warp: Link put outside the Forest Temple")), said.join(" | "));
  },

  "warp: a travel the game turns down (another teleport within 8 s, seen in the game, w2d5) is asked again": async (game, assert) => {
    const calls: string[] = [], said: string[] = [];
    let l: Look = L(0, "ForestTemple", "play", { at: ROOM("ForestTemple"), age: "child" });
    let refuse = 1;
    const io: WarpIO = {
      look: (now) => ({ ...l, now }),
      travel: async (map) => {
        calls.push(`travel ${map}`);
        return refuse-- > 0 ? { done: false, why: "another teleport is still in progress (one every 8 s)" } : { done: true, why: null };
      },
      setAge: async (age) => { calls.push(`age ${age}`); return { done: true, why: null }; },
      setPosition: (at) => { calls.push(`put ${at.x} ${at.y} ${at.z}`); return true; },
      dests: () => [{ child: "SacredForestMeadow_Child", adult: "SacredForestMeadow_Adult" }],
      say: (t) => said.push(t),
      tell: (t) => said.push(`told: ${t}`),
    };
    const step = warpStepper({ dm: [], bm: [] }, io);
    const run = async (n: number, dt: number) => { for (let k = 0; k < n; k++) { step(dt); await game.frames(1); } };
    await run(2, 0.5);
    l = { ...l, mode: "movie" }; await run(2, 0.5);
    l = { ...l, mode: "loading", loading: true, at: null }; await run(1, 0.5);
    l = L(0, "KokiriForest_Adult", "play", { age: "adult" }); await run(30, 0.5);   // (aged by the ride: the move is made)
    assert.deepEqual(calls.filter((c) => c.startsWith("travel")), ["travel SacredForestMeadow_Child", "travel SacredForestMeadow_Child"], `${calls.join(", ")} | ${said.join(" | ")}`);
    l = L(0, "SacredForestMeadow_Child", "play", { age: "child" }); await run(14, 0.5);
    assert.ok(calls.includes("put -6.98 119.19 -116.94"), `${calls.join(", ")} | ${said.join(" | ")}`);
  },

  "doors on: the owner's Dungeon entrances (Both, mixed) and Boss shuffle are no longer cut": (_game, assert) => {
    for (const k of ["rando_entrances", "rando_entrances_mix", "rando_boss_shuffle"]) assert.ok(!(k in CUT_OFF), `${k} still in CUT_OFF`);
    const s = cutSettings();
    assert.equal(s.rando_entrances, OWNER.rando_entrances);
    assert.equal(s.rando_entrances, 3, "Both");
    assert.equal(s.rando_entrances_mix, 1, "mixed");
    assert.equal(s.rando_boss_shuffle, 1);
  },
} satisfies Tests;
