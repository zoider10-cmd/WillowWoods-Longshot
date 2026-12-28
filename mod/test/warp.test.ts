// Stage F: a boss's blue warp leads out by the door Link came in by (src/warp.ts, Way 1's warp.ts ported). Fake game,
// no game data: the doors and boss rooms are the plan's pairs (DoorsPlan dm, bm), the places Way 1's tables.

import type { Tests } from "longshot/testing";
import { CUT_OFF, OWNER, cutSettings } from "../src/fixed.ts";
import { goThere, startGoThere } from "../src/goto.ts";
import * as warp from "../src/warp.ts";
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
function ride(watch: WarpWatch, boss: string, out: string, o: { alive?: boolean; ageAfter?: "child" | "adult"; ageIn?: "child" | "adult"; from?: string } = {}) {
  const said: string[] = [];
  let move = null;
  const at = ROOM(boss), ageIn = o.ageIn ?? "adult";
  const feed = (l: Look) => { const r = watch.step(l); said.push(...r.said); if (r.move) move = r.move; };
  // (sent from another room: the watch sees that room's dungeon first, then the boss's with no map between)
  if (o.from) feed(L(-5, o.from, "movie", { at: ROOM(o.from), age: ageIn }));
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
  // (a ride under way is the save's that was played: a load drops it; and the age put back is answered frames later,
  //  when the seed may no longer write: it asks before it travels. seedplay.ts)
  "warp: a save loaded during a ride drops it, and the age's answer asks before it travels": {
    fake: true, run: async (game, assert) => {
      for (const what of ["a load", "the answer"] as const) {
        const calls: string[] = [], said: string[] = [];
        let may = true, answer: ((r: { done: boolean; why: string | null }) => void) | null = null;
        let l: Look = L(0, "ForestTemple", "play", { at: ROOM("ForestTemple"), age: "adult" });
        const io = {
          look: (now: number) => ({ ...l, now }),
          travel: async (map: string) => { calls.push(`travel ${map}`); return { done: true, why: null }; },
          setAge: (a: string) => { calls.push(`age ${a}`); return what === "the answer" ? new Promise<{ done: boolean; why: string | null }>((ok) => { answer = ok; }) : Promise.resolve({ done: true, why: null }); },
          setPosition: (at: { x: number; y: number; z: number }) => { calls.push(`put ${at.x} ${at.y} ${at.z}`); return true; },
          dests: () => [{ child: "SacredForestMeadow_Child", adult: "SacredForestMeadow_Adult" }],
          say: (t: string, warn?: boolean) => said.push(warn ? `warn: ${t}` : t),
          tell: (t: string) => said.push(`told: ${t}`),
          mayWrite: () => may,
        } as unknown as WarpIO;
        const step = warpStepper({ dm: [], bm: [] }, io);
        const run = async (n: number, dt: number) => { for (let k = 0; k < n; k++) { step(dt); await game.frames(1); } };
        await run(2, 0.5);
        l = { ...l, mode: "movie" }; await run(2, 0.5);
        l = { ...l, mode: "loading", loading: true, at: null }; await run(1, 0.5);
        l = L(0, "KokiriForest_Child", "play", { age: "child" }); await run(10, 0.5);
        assert.ok(calls.includes("age adult"), `${what}: the ride asks for Link's age back: ${calls.join(", ")} / ${said.join(" | ")}`);
        if (what === "the answer") {
          may = false;   // (another seed's save, or a hold, by the time the game answers)
          answer!({ done: true, why: null });
          await run(10, 0.5);
          assert.deepEqual(calls.filter((c) => c.startsWith("travel")), [], "no travel where the seed may not write");
        } else {
          assert.ok(calls.some((c) => c.startsWith("travel")), "on his way");
          (step as unknown as { loaded?(): void }).loaded?.();   // (save.loaded)
          l = L(0, "SacredForestMeadow_Adult", "play", { age: "adult" });
          await run(40, 0.5);
          assert.deepEqual(calls.filter((c) => c.startsWith("put")), [], "not put in the save loaded");
        }
      }
    },
  },
  "warp: pure: the door Link came in by, its outside, the boss's room and the ride (Way 1's cases, the plan's pairs)": (_game, assert) => {
    // Way 1's own test: Morpha fought from the Fire Temple's room, the Fire Temple behind Dodongo's door
    const dm = [["DodongoCavern", "FireTemple"], ["FireTemple", "DodongoCavern"]] as const, bm = [["FireTemple", "WaterTemple"]] as const;
    assert.equal(warpOutDoor("WaterTemple", dm, bm, "FireTemple"), "DodongoCavern");
    assert.equal(warpOutDoor("DodongoCavern", dm, bm), "FireTemple", "no boss moved: the dungeon's door");
    assert.equal(warpOutDoor("ForestTemple", dm, bm), "ForestTemple", "nothing moved: its own");
    assert.equal(warpOutPlace("ForestTemple", false, dm, bm), null, "its own door, the same age: the game's place");
    assert.equal(warpOutPlace("ForestTemple", true, dm, bm)?.folder, "SacredForestMeadow", "its own door, aged: still taken");
    const p = warpOutPlace("WaterTemple", false, dm, bm, "FireTemple");
    assert.equal(p?.folder, "DeathMountainTrail");
    assert.deepEqual(p?.at, [-44.3, 109.72, -17.63]);
    // seed 101 of the owner's settings: Morpha's room is the Forest Temple's, the Forest Temple behind the Ice Cavern's door
    assert.equal(warpOutDoor("WaterTemple", DM, BM, "ForestTemple"), "IceCavern");
    assert.equal(warpOutPlace("WaterTemple", false, DM, BM, "ForestTemple")?.folder, "ZoraFountain");
    assert.equal(warpOutDoor("FireTemple", DM, BM, "WaterTemple"), "ForestTemple", "Volvagia from the Water Temple's room, the Water Temple behind the Forest Temple's door");
    assert.equal(warpOutDoor("SpiritTemple", DM, BM, "FireTemple"), "GerudoTrainingGround", "Twinrova from the Fire Temple's room, the Fire Temple behind the Training Ground's door");
    assert.equal(warpOutPlace("SpiritTemple", false, DM, BM, "FireTemple")?.ages, "A", "an adult's door alone");
    assert.equal(warpOutDoor("ShadowTemple", DM, BM), "ShadowTemple", "Bongo Bongo, nothing moved");
    // (bug 621's review) the room that leads to a boss counts only when Link was sent from it; a room that does not lead to him never
    assert.equal(warpOutDoor("WaterTemple", DM, BM), "ForestTemple", "Morpha in her own room: the Water Temple, behind the Forest Temple's door");
    assert.equal(warpOutDoor("WaterTemple", DM, BM, "SpiritTemple"), "ForestTemple", "not the room that leads to her");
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
    const r = ride(new WarpWatch(DM, BM), "WaterTemple", "LakeHylia_Adult", { from: "ForestTemple" });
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

  "warp: the watch: a player away from the PC in the scenes after the ride, for minutes or hours, is still taken to his door and age (bug 926)": (_game, assert) => {
    for (const away of [0, 8 * 60, 3 * 3600]) {
      const w = new WarpWatch(DM, BM), said: string[] = [];
      let move: ReturnType<WarpWatch["step"]>["move"] = null, t = 0;
      const at = ROOM("InsideTheDekuTree");
      const feed = (seconds: number, map: string | null, mode: string, o: Partial<Look> = {}) => {
        for (const end = t + seconds; t < end; t += 0.5) { const r = w.step(L(t, map, mode, { age: "child", ...o })); said.push(...r.said); if (r.move) move = r.move; }
      };
      feed(5, "InsideTheDekuTree", "play", { at, age: "adult" });
      feed(14, "InsideTheDekuTree", "movie", { at, age: "adult" });
      feed(1, "InsideTheDekuTree", "loading", { at, age: "adult", loading: true });
      feed(126, "KokiriForest_Child", "movie");
      feed(28, null, "title");
      feed(160 + away, "KokiriForest_Child", "movie");
      feed(away, "KokiriForest_Child", "paused");
      feed(160, "KokiriForest_Child", "movie");
      feed(10, "KokiriForest_Child", "play", { at: { x: 38.47, y: 113.15, z: 0.59 } });
      assert.ok(move, `${away} s away: ${said.join(" | ")}`);
      assert.equal(move!.place.folder, "ZoraFountain");
      assert.equal(move!.aged, true); assert.equal(move!.age, "adult");
    }
  },

  "warp: the watch: with no limit on its scenes, a ride is no other game's: a new game with fewer seconds played, minutes later or at once; the last net is time in play": (_game, assert) => {
    const ridden = (clock: number | null, after: (feed: (seconds: number, map: string | null, mode: string, o?: Partial<Look>) => void) => void) => {
      const w = new WarpWatch(DM, BM), said: string[] = [];
      let move: ReturnType<WarpWatch["step"]>["move"] = null, t = 0;
      const at = ROOM("InsideTheDekuTree");
      const feed = (seconds: number, map: string | null, mode: string, o: Partial<Look> = {}) => {
        for (const end = t + seconds; t < end; t += 0.5) { const r = w.step(L(t, map, mode, { age: "child", ...o })); said.push(...r.said); if (r.move) move = r.move; }
      };
      feed(5, "InsideTheDekuTree", "play", { at, clock }); feed(14, "InsideTheDekuTree", "movie", { at, clock });
      feed(1, "InsideTheDekuTree", "loading", { at, clock, loading: true });
      feed(60, "KokiriForest_Child", "movie", { clock });
      after(feed);
      return { move, said: said.join(" | ") };
    };
    for (const wait of [0, 3600]) {
      const r = ridden(7200, (feed) => { feed(wait, "KokiriForest_Child", "paused", { clock: 7300 }); feed(300, "KokiriForest_Child", "movie", { clock: 200 }); feed(20, "KokiriForest_Child", "play", { clock: 320 }); });
      assert.equal(r.move, null, `a new game ${wait} s later: ${r.said}`);
      assert.ok(r.said.includes("7200 s played at the ride, now 320: another game"), r.said);
    }
    // the same game, its count gone on, or not known at either end: the ride
    for (const [clock, later] of [[7200, 7300], [7200, 7200], [null, 7300], [7200, null]] as const) {
      const r = ridden(clock, (feed) => { feed(3600, "KokiriForest_Child", "movie", { clock: later }); feed(10, "KokiriForest_Child", "play", { clock: later }); });
      assert.ok(r.move, `${clock} ${later}: ${r.said}`);
    }
    // play that never lasts WAIT seconds at once: let go after GIVE_UP seconds of it, scenes between not counted
    const r = ridden(7200, (feed) => { for (let k = 0; k < GIVE_UP; k++) { feed(1.5, "KokiriForest_Child", "play"); feed(5, "KokiriForest_Child", "movie"); } feed(20, "KokiriForest_Child", "play"); });
    assert.equal(r.move, null); assert.ok(r.said.includes("not over in fifteen minutes of play"), r.said);
  },

  "warp: in play: an age change the game turns down for now is asked again, as the travel is (bug 926's branch)": async (_game, assert) => {
    /** Gohma beaten as an adult, her door Jabu-Jabu's: `refuse` age changes turned down; what `then` does after the first. */
    const ridden = async (refuse: number, then?: (g: { l: Look; there: string | null; step: ReturnType<typeof warpStepper>; run(n: number): Promise<void> }) => Promise<void> | void) => {
      const calls: string[] = [], said: string[] = [];
      const g = { l: L(0, "InsideTheDekuTree", "play", { at: ROOM("InsideTheDekuTree") }), there: null as string | null,
        step: null as unknown as ReturnType<typeof warpStepper>, run: async (n: number) => { for (let k = 0; k < n; k++) { g.step(0.5); for (let j = 0; j < 4; j++) await Promise.resolve(); } } };
      g.step = warpStepper({ dm: DM, bm: BM }, {
        look: (now) => ({ ...g.l, now }), travel: async (map) => { calls.push(`travel ${map}`); return { done: true, why: null }; },
        setAge: async (age) => {
          calls.push(`age ${age}`);
          if (refuse-- > 0) return { done: false, why: "another teleport is still in progress (one every 8 s)" };
          g.l = L(0, "KokiriForest_Adult", "play", { age }); return { done: true, why: null };
        },
        setPosition: () => true, dests: () => [{ child: "ZoraFountain_Child", adult: "ZoraFountain_Adult" }],
        say: (t) => { said.push(t); }, tell: () => {}, goingThere: () => g.there,
      } satisfies WarpIO);
      await g.run(4);
      g.l = { ...g.l, mode: "movie" }; await g.run(10);
      g.l = L(0, "KokiriForest_Child", "play", { age: "child" }); await g.run(8);
      await then?.(g);
      await g.run(200);
      return { calls, said: said.join(" | ") };
    };
    const once = await ridden(1);
    assert.deepEqual(once.calls, ["age adult", "age adult", "travel ZoraFountain_Adult"], once.said);
    const never = await ridden(1e9);
    assert.ok(never.calls.length > 5 && never.calls.length <= 32, `about a minute, then let go: ${never.calls.length}`);
    assert.ok(never.said.includes("Link's age could not be put back"), never.said);
    const other = await ridden(1, (g) => { g.step.loaded(1); });
    assert.deepEqual(other.calls, ["age adult"], "another save: nothing of the ride is done in it");
    const elsewhere = await ridden(1, async (g) => { g.there = "HyruleField"; await g.run(10); g.there = null; });
    assert.deepEqual(elsewhere.calls, ["age adult", "age adult"], `a Go there asked since: his age, and he stays where he went: ${elsewhere.said}`);
    const inside = await ridden(1, (g) => { g.l = L(0, "InsideTheDekuTree", "play", { age: "child", at: { x: 0, y: 0, z: 0 } }); });
    assert.deepEqual(inside.calls, ["age adult"], "gone into a dungeon: he plays on there as he is");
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
    // (a child: on the meadow's ground before the door, where the game's own way out leaves him: bug 624)
    assert.deepEqual(calls, ["age child", "travel SacredForestMeadow_Child", "put -10.51 114.5 -112.77"], `${calls.join(", ")} | ${said.join(" | ")}`);
    assert.ok(said.includes("told: The blue warp takes you outside the Forest Temple."), said.join(" | "));
    assert.ok(said.some((s) => s.startsWith("warp: Link put outside the Forest Temple")), said.join(" | "));
  },

  // (bug 981: an ask Longshot has is taken in the save loaded meanwhile, and nothing takes it back)
  "warp (bug 981): the ride's travel is asked at Link's next step alone, not in a load, a menu or with no life; a save loaded before it drops it": async (game, assert) => {
    for (const mode of ["loading", "paused", "dead"]) for (const how of ["aged", "aged at the second asking", "turned down"]) for (const load of [true, false]) {
      const g = played(game, { dm: [], bm: [] }), why = `${how}, ${mode}, ${load ? "a save loaded" : "gone on"}`;
      let aged: () => void = () => {}, asks = 0, turns = how === "aged at the second asking" ? 1 : 0;
      g.io.setAge = (a) => {
        g.calls.push(`age ${a}`);
        if (turns-- > 0) return Promise.resolve({ done: false, why: "another teleport is still in progress (one every 8 s)" });
        return new Promise((r) => { aged = () => r({ done: true, why: null }); });
      };
      if (how === "turned down") g.io.travel = async (map) => { g.calls.push(`travel ${map}`); return asks++ ? { done: true, why: null } : { done: false, why: "another in the last 8 s" }; };
      await g.ride("ForestTemple", { age: "child" });
      await g.look(5, "KokiriForest_Adult", "play");
      assert.deepEqual(g.calls, ["age child"], why);
      if (how === "aged at the second asking") await g.look(12, "KokiriForest_Adult", "play");
      if (how === "turned down") { aged(); await game.frames(2); await g.look(0.5, "KokiriForest_Adult", "play"); }
      const before = [...g.calls];
      assert.equal(before.length, how === "aged" ? 1 : 2, why);
      if (mode === "dead") g.set("KokiriForest_Adult", "play", { alive: false }); else g.set("KokiriForest_Adult", mode, { loading: mode === "loading" });
      g.step(0.01);
      aged(); await game.frames(2);
      for (let k = 0; k < 20; k++) { g.step(0.5); await game.frames(1); }
      assert.deepEqual(g.calls, before, `${why}: nothing asked in it`);
      if (load) (g.step as unknown as { loaded(slot: number): void }).loaded(0);
      await g.look(5, "KokiriForest_Adult", "play");
      assert.deepEqual(g.calls, load ? before : [...before, "travel SacredForestMeadow_Child"], `${why}: ${g.said.join(" | ")}`);
    }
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
    assert.ok(calls.includes("put -10.51 114.5 -112.77"), `${calls.join(", ")} | ${said.join(" | ")}`);
  },

  "doors on: the owner's Dungeon entrances (Both, mixed) and Boss shuffle are no longer cut": (_game, assert) => {
    for (const k of ["rando_entrances", "rando_entrances_mix", "rando_boss_shuffle"]) assert.ok(!(k in CUT_OFF), `${k} still in CUT_OFF`);
    const s = cutSettings();
    assert.equal(s.rando_entrances, OWNER.rando_entrances);
    assert.equal(s.rando_entrances, 3, "Both");
    assert.equal(s.rando_entrances_mix, 1, "mixed");
    assert.equal(s.rando_boss_shuffle, 1);
  },
  "warp (bug 621's review): a ride leads out by the door Link really came in by: sent from a room, that room's dungeon's; walked in, the dungeon's own (child and adult)": (_game, assert) => {
    // (looks fed in order: [seconds from the last, map, mode, in the boss's room]; the lines said and the move)
    type Step = [number, string, string, boolean?];
    const run = (watch: WarpWatch, age: "child" | "adult", steps: Step[]) => {
      const said: string[] = [];
      let move: ReturnType<WarpWatch["step"]>["move"] = null, now = 0;
      for (const [dt, map, mode, room] of steps) {
        now += dt;
        const d = bossDungeon(map);
        const r = watch.step(L(now, map, mode, { age, at: room && d ? ROOM(d) : { x: 900, y: 0, z: 900 } }));
        said.push(...r.said);
        if (r.move) move = r.move;
      }
      return { said, move };
    };
    const fightAndRide = (dungeon: string, out: string): Step[] => [[1, dungeon, "play", true], [1, dungeon, "movie", true], [60, dungeon, "play", true],
      [60, dungeon, "movie", true], [3, dungeon, "play", true], ...Array.from({ length: 20 }, (): Step => [0.5, out, "play"])];
    for (const [age, bm, field, a, aOut, b, bOut, aName] of [
      ["child", [["InsideTheDekuTree", "DodongoCavern"], ["DodongoCavern", "InsideTheDekuTree"]], "HyruleField_Child", "InsideTheDekuTree", "KokiriForest_Child", "DodongoCavern", "DeathMountainTrail_Child", "outside the Deku Tree"],
      ["adult", [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]], "HyruleField_Adult", "ForestTemple", "SacredForestMeadow_Adult", "ShadowTemple", "Graveyard_Adult", "outside the Forest Temple"],
    ] as const) {
      // sent from A's room to B's boss (by its request or its warp: the map changes from A's dungeon straight to B's)
      const sent = run(new WarpWatch([], bm), age, [[1, field, "play"], [5, a, "play"], [30, a, "movie", true], ...fightAndRide(b, bOut)]);
      assert.ok(sent.move, `${age}: sent: ${sent.said.join(" | ")}`);
      assert.deepEqual([sent.move!.boss, sent.move!.door, sent.move!.place.name], [b, a, aName], `${age}: sent from ${a}'s room: out by ${a}'s door`);
      // B's own boss fought in B's own room (the boss behind it finished, or met before): B's own door, the game's place
      const own = run(new WarpWatch([], bm), age, [[1, field, "play"], [5, b, "play"], ...fightAndRide(b, bOut)]);
      assert.equal(own.move, null, `${age}: walked into ${b}, its own boss's warp: ${own.said.join(" | ")}`);
      assert.ok(own.said.includes(`warp: ${b}'s boss was fought by its own door: Link stays where the game put him`), own.said.join(" | "));
      // sent once, then later walked into B and rode its warp again (a cleared room's own warp): B's own door
      const again = new WarpWatch([], bm);
      run(again, age, [[1, field, "play"], [5, a, "play"], [30, a, "movie", true], ...fightAndRide(b, bOut)]);
      const later = run(again, age, [[100, field, "play"], [5, b, "play"], [20, b, "play", true], [5, b, "movie", true], [3, b, "play", true],
        ...Array.from({ length: 20 }, (): Step => [0.5, bOut, "play"])]);
      assert.equal(later.move, null, `${age}: a cleared room's warp ridden again, walked in: ${later.said.join(" | ")}`);
      // the mod started with Link already inside B (a full restart: what was seen is lost): taken as walked in, B's own
      // door, where a reload puts him and he could walk out anyway
      const lost = run(new WarpWatch([], bm), age, fightAndRide(b, bOut));
      assert.equal(lost.move, null, `${age}: started inside ${b}: ${lost.said.join(" | ")}`);
      // with B's dungeon behind another door, a walked-in ride still leads out by that door (the doors' part, as before)
      const behind = run(new WarpWatch([["IceCavern", b]], bm), age, [[1, field, "play"], [5, b, "play"], ...fightAndRide(b, bOut)]);
      assert.equal(behind.move?.door, "IceCavern", `${age}: ${b} behind the Ice Cavern's door`);
    }
  },
  "warp (bug 621, second review): a full restart inside the boss's dungeon with the boss doors' flag still set in the save: Link was sent, the ride leads out by the room's door": (_game, assert) => {
    const bm = [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]] as const;
    const at = ROOM("ShadowTemple");
    const run = (flag: boolean | undefined, first?: Look) => {
      const w = new WarpWatch([], bm);
      let move: ReturnType<WarpWatch["step"]>["move"] = null;
      const looks: Look[] = [...(first ? [first] : []), L(1, "ShadowTemple", "play", { flag } as Partial<Look>), L(40, "ShadowTemple", "play", { at }), L(41, "ShadowTemple", "movie", { at }),
        L(100, "ShadowTemple", "play", { at }), L(160, "ShadowTemple", "movie", { at }), L(163, "ShadowTemple", "play", { at }),
        ...Array.from({ length: 20 }, (_x, i) => L(164 + i / 2, "Graveyard_Adult", "play"))];
      for (const l of looks) { const r = w.step(l); if (r.move) move = r.move; }
      return move as ReturnType<WarpWatch["step"]>["move"];
    };
    assert.equal(run(true)?.door, "ForestTemple", "the flag set at the first look inside: sent from the Forest Temple's room");
    assert.equal(run(true)?.place.name, "outside the Forest Temple");
    assert.equal(run(false), null, "the flag out: walked in, its own door");
    assert.equal(run(undefined), null, "the flag not known: walked in");
    // (seen outside first, then walking in: a set flag there is not a restart's, and bossdoors puts it out)
    assert.equal(run(true, L(0, "Graveyard_Adult", "play")), null, "walked in from outside in this session");
  },
  "warp (bug 621, second review): the notice's place: near the room's blue warp and at its height, not a floor above it": (_game, assert) => {
    const near = (warp as { nearWarp?: (dungeon: string, at: { x: number; y: number; z: number }) => boolean }).nearWarp;
    assert.ok(near, "warp.ts tells Link near a room's warp");
    // Dodongo's Cavern as walked in the game (bug 621's run): above the cracked floor, then landed in King Dodongo's room
    assert.equal(near!("DodongoCavern", { x: 24.03, y: 92.01, z: -78.03 }), false, "a floor above: no warp in view");
    assert.equal(near!("DodongoCavern", { x: 26.12, y: 73.47, z: -77.42 }), true, "landed in the room");
    assert.equal(near!("WaterTemple", { x: -4.5, y: 131.4, z: -75.3 }), true, "the door's ledge over Morpha's drained pool");
    assert.equal(near!("ShadowTemple", { x: -137.1, y: 10.7, z: 36.6 }), false, "the drop above Bongo Bongo's drum");
    assert.equal(near!("ShadowTemple", { x: -138.3, y: -11.5, z: 22 }), true);
    assert.equal(near!("SpiritTemple", { x: 0, y: 142.2, z: -150 }), true, "Twinrova's platform, 30 m and more past the room's door");
    assert.equal(near!("SpiritTemple", { x: 0, y: 135, z: -121.3 }), false, "the door: the warp is not in reach yet");
    for (const d of ["InsideTheDekuTree", "ForestTemple", "FireTemple"]) { const [x, y, z] = BOSS_ROOMS[d]; assert.equal(near!(d, { x, y, z }), true, d); }
    assert.equal(near!("BottomOfTheWell", { x: 0, y: 0, z: 0 }), false);
  },
  "warp (bug 621, third note): a ride is seen from every room's blue warp where it really stands (Twinrova's is 37 m from her room's start point)": (_game, assert) => {
    // each room's blue warp, as the game's maps place it (read 2026-12-23), written out here
    const PADS: Record<string, [number, number, number]> = {
      InsideTheDekuTree: [21.0, 47.1, 67.6], DodongoCavern: [24.0, 73.2, -63.0], ForestTemple: [0.0, 74.7, -62.5], FireTemple: [-80.2, 102.5, 0.1],
      WaterTemple: [-4.5, 124.5, -91.8], ShadowTemple: [-138.3, -11.5, 30.1], SpiritTemple: [0.0, 142.2, -157.9],
    };
    const far = Math.hypot(PADS.SpiritTemple[0] - BOSS_ROOMS.SpiritTemple[0], PADS.SpiritTemple[1] - BOSS_ROOMS.SpiritTemple[1], PADS.SpiritTemple[2] - BOSS_ROOMS.SpiritTemple[2]);
    assert.ok(far > 30, `Twinrova's warp is ${far.toFixed(1)} m from the start point`);
    const out: Record<string, string> = { InsideTheDekuTree: "KokiriForest_Child", DodongoCavern: "DeathMountainTrail_Child", ForestTemple: "SacredForestMeadow_Adult",
      FireTemple: "DeathMountainCrater_Adult", WaterTemple: "HyruleField_Adult", ShadowTemple: "Graveyard_Adult", SpiritTemple: "DesertColossus_Adult" };
    for (const [d, [x, y, z]] of Object.entries(PADS)) {
      assert.ok(inBossRoom(d, { x, y, z }), `${d}: standing on its warp is in the boss's room`);
      assert.ok(inBossRoom(d, ROOM(d)), `${d}: its start point still is`);
      // a ride from the warp itself, the dungeon behind the Ice Cavern's door: Link is taken there
      const w = new WarpWatch([["IceCavern", d]], []);
      let move: ReturnType<WarpWatch["step"]>["move"] = null;
      const at = { x, y, z };
      const looks = [L(0, d, "play", { at }), L(1, d, "movie", { at }), L(4, d, "play", { at }), L(5, d, "loading", { at: { x: 0, y: 0, z: 0 }, loading: true }),
        ...Array.from({ length: 20 }, (_x, i) => L(6 + i / 2, out[d], "play"))];
      for (const l of looks) { const r = w.step(l); if (r.move) move = r.move; }
      assert.equal((move as ReturnType<WarpWatch["step"]>["move"])?.door, "IceCavern", `${d}: the ride from its warp is seen`);
    }
    // not the rest of the dungeon: 60 m from both
    assert.ok(!inBossRoom("SpiritTemple", { x: 0, y: 135, z: -60 }));
    assert.ok(!inBossRoom("DodongoCavern", { x: 80, y: 73, z: -63 }));
  },
  // ---- bug 624: where Link is put outside a door ----
  // What the game's own map files on this PC say stands at each door (mod/tools/test_door_landings.py reads them
  // again and compares these numbers): the area that takes Link into the dungeon (the Area beside the door's
  // FieldAndDungeonEntranceEventRequestActor in its group of Common_FieldDungeonEntranceSet: Translate, Scale,
  // Rotate), and the unseen walls the game keeps the player off a place with (FldObj_AirWall_Player and its like).
  "warp (bug 624): no door's landing point lies in or within 1.5 m of its own door's entry area, or inside a wall the game keeps Link off a place with, at any age it is for": (_game, assert) => {
    for (const [door, age, why] of landingFaults()) assert.fail(`${door} (${age}): ${why}`);
    // every door of the table has its area here, and each age the place is for was looked at
    assert.deepEqual(Object.keys(ENTRY).sort(), Object.keys(DOOR_OUTSIDE).filter((d) => d !== "InsideJabuJabuBelly").sort());
    // the measured point (Loop660, 2026-12-23: where the game's own way out of the temple leaves a child, standing)
    assert.deepEqual(landing("ForestTemple", "child"), [-10.51, 114.5, -112.77]);
    // an adult's is the game's own start point on the ledge: the wall is in the child's map alone
    assert.deepEqual(landing("ForestTemple", "adult"), [-6.98, 119.19, -116.94]);
    // bug 776: the Fire Temple's too: a child's is the game's own start point for the Bolero of Fire, in the crater
    assert.deepEqual(landing("FireTemple", "child"), [0.39, 111.84, -8.63]);
    assert.deepEqual(landing("FireTemple", "adult"), [0.6, 113.03, -30.75]);
  },

  "warp (bug 624): every other door's point is the one it was, for both ages (only a child's Forest Temple moved)": (_game, assert) => {
    const WAS: Record<string, [number, number, number]> = {
      InsideTheDekuTree: [90.04, 115.48, -27.9], DodongoCavern: [-44.3, 109.72, -17.63], InsideJabuJabuBelly: [11.04, 102.99, -24.48],
      BottomOfTheWell: [-5.78, 85.19, 44.2], ForestTemple: [-6.98, 119.19, -116.94], FireTemple: [0.6, 113.03, -30.75],
      IceCavern: [47.22, 107.61, -62.71], WaterTemple: [-183.1, 103.5, 496.21], ShadowTemple: [72.78, 108.5, 2.56],
      SpiritTemple: [-159.28, 96.18, 10.28], GerudoTrainingGround: [7.84, 110.34, 0.05],
    };
    assert.deepEqual(Object.keys(DOOR_OUTSIDE).sort(), Object.keys(WAS).sort());
    for (const d of Object.keys(WAS)) {
      assert.deepEqual(DOOR_OUTSIDE[d].at, WAS[d], d);
      assert.deepEqual(landing(d, "adult"), WAS[d], `${d}, an adult`);
      // (since bug 776 a child's Fire Temple too, since bug 839 his Ice Cavern)
      if (d !== "ForestTemple" && d !== "FireTemple" && d !== "IceCavern") assert.deepEqual(landing(d, "child"), WAS[d], `${d}, a child`);
    }
    // and the place a ride asks for is the table's, with nothing more on it for a door that has one point
    assert.deepEqual(warpOutPlace("WaterTemple", false, DM, BM, "ForestTemple"),
      { name: "outside the Ice Cavern", folder: "ZoraFountain", ages: "CA", at: [47.22, 107.61, -62.71], child: [-11, 101.63, -24.53] });
    assert.deepEqual(warpOutPlace("InsideJabuJabuBelly", false, DM, BM),
      { name: "outside the Deku Tree", folder: "KokiriForest", ages: "CA", at: [90.04, 115.48, -27.9] });
  },

  "warp (bug 624): an adult's ride to the Forest Temple's door puts him on the ledge, the game's own start point": async (game, assert) => {
    const { calls, said } = await rideToMeadow(game, "adult", []);
    assert.deepEqual(calls.filter((c) => c.startsWith("put")), ["put -6.98 119.19 -116.94"], `${calls.join(", ")} | ${said.join(" | ")}`);
    assert.ok(!said.some((s) => s.includes("took him on")), said.join(" | "));
  },

  "warp (bug 624): Link put and at once taken on into a dungeon with no walking is said plainly in the log; a put he stays at says nothing more": async (game, assert) => {
    // (as the game played it, Loop660: put, a scene 0.4 s on, the load, Dodongo's Cavern 6.6 s after the put)
    const taken = await rideToMeadow(game, "child", [[0.4, "SacredForestMeadow_Child", "movie"], [2.6, "SacredForestMeadow_Child", "loading"], [6.6, "DodongoCavern", "play"]]);
    const line = taken.said.filter((s) => s.includes("took him on"));
    assert.equal(line.length, 1, taken.said.join(" | "));
    assert.match(line[0], /^warn: warp: outside the Forest Temple: the game took him on into DodongoCavern 6\.\d s after Link was put at -10\.51 114\.5 -112\.77 \(a scene began 0\.\d s after\): is the point in the door's way\?/);
    // he stays: nothing; and a walk into the door long after is his own
    const stays = await rideToMeadow(game, "child", [[5, "SacredForestMeadow_Child", "play"], [14, "SacredForestMeadow_Child", "movie"], [20, "DodongoCavern", "play"]]);
    assert.ok(!stays.said.some((s) => s.includes("took him on")), stays.said.join(" | "));
    // nothing is told to the player about it
    assert.ok(!taken.said.some((s) => s.startsWith("told:") && !s.startsWith("told: The blue warp takes you")), taken.said.join(" | "));
  },

  "warp (bug 776): a child's ride to the Fire Temple's door puts him in the crater, in no unseen wall; an adult's on the ledge as ever": async (game, assert) => {
    const child = await rideToMeadow(game, "child", [], "FireTemple", "DeathMountainCrater");
    assert.deepEqual(child.calls.filter((c) => c.startsWith("put")), ["put 0.39 111.84 -8.63"], `${child.calls.join(", ")} | ${child.said.join(" | ")}`);
    const adult = await rideToMeadow(game, "adult", [], "FireTemple", "DeathMountainCrater");
    assert.deepEqual(adult.calls.filter((c) => c.startsWith("put")), ["put 0.6 113.03 -30.75"], `${adult.calls.join(", ")} | ${adult.said.join(" | ")}`);
  },

  "warp (bug 839): a child's ride to the Ice Cavern's door puts him where Zora's Domain lets him out, not among the boulders that fill the cavern's mouth for him; an adult's before the cavern as ever": async (game, assert) => {
    const child = await rideToMeadow(game, "child", [], "IceCavern", "ZoraFountain", "ForestTemple");
    const at = landing("IceCavern", "child");
    // the child's map alone: five boulders that nothing breaks (Land_ZoraFountain_Rock_A_03), a closed heap round the
    // adult's point, 1.9 to 6.3 m from it to their middles
    for (const rock of ICE_ROCKS) assert.ok(Math.hypot(...rock.map((x, k) => x - at[k])) > 10, `a child is put at ${at.join(" ")}, ${Math.hypot(...rock.map((x, k) => x - at[k])).toFixed(1)} m from a boulder at ${rock.join(" ")}`);
    // the map's own start point from Zora's Domain, clear of the area that takes him back there
    assert.deepEqual(child.calls.filter((c) => c.startsWith("put")), ["put -11 101.63 -24.53"], `${child.calls.join(", ")} | ${child.said.join(" | ")}`);
    assert.ok(outside(TO_DOMAIN, at).flat > 5, "clear of the way back to Zora's Domain");
    const adult = await rideToMeadow(game, "adult", [], "IceCavern", "ZoraFountain", "ForestTemple");
    assert.deepEqual(adult.calls.filter((c) => c.startsWith("put")), ["put 47.22 107.61 -62.71"], `${adult.calls.join(", ")} | ${adult.said.join(" | ")}`);
  },

  // ---- bug 697: a load is no ride ----
  "warp (bug 697): a save loaded within a minute of a scene in a boss's room moves nobody and leaves his age, for every boss; a ride after it is followed": async (game, assert) => {
    for (const d of Object.keys(BOSS_ROOMS)) {
      const g = played(game, { dm: [["IceCavern", d]], bm: [] });
      await g.look(3, d, "play", { at: ROOM(d) });
      await g.look(5, d, "movie", { at: ROOM(d) });                       // (the boss's intro)
      await g.look(10, d, "play", { at: ROOM(d) });
      g.step.loaded(1);                                                   // (another slot, from the pause menu)
      await g.look(0.5, d, "movie", { at: ROOM(d) });                     // (the game before's still, for a moment)
      await g.look(1, "HyruleField_Child", "loading", { loading: true, age: "child" });
      await g.look(20, "HyruleField_Child", "play", { age: "child" });
      assert.deepEqual(g.calls, [], `${d}: ${g.said.join(" | ")}`);
      assert.ok(!g.said.some((t) => t.includes("ridden") || t.startsWith("told:")), `${d}: ${g.said.join(" | ")}`);
      // (the watch goes on in the save loaded)
      await g.ride(d);
      await g.look(10, "HyruleField_Adult", "play");
      assert.deepEqual(g.calls, ["travel ZoraFountain_Adult"], `${d}: ${g.said.join(" | ")}`);
    }
  },

  "warp (bug 697): a save loaded in the middle of a ride's scenes is not moved, in the map the ride came out into either": async (game, assert) => {
    for (const map of ["KokiriForest_Child", "HyruleField_Child"]) {
      const g = played(game, { dm: DM, bm: BM }), child = { age: "child" } as const;
      await g.ride("InsideTheDekuTree", child);
      await g.look(100, "KokiriForest_Child", "movie", child);            // (the Great Deku Tree's death: the ride waits)
      assert.ok(g.said.includes("warp: InsideTheDekuTree's boss's warp ridden as a child"), g.said.join(" | "));
      g.step.loaded(0);
      await g.look(2, map, "loading", { loading: true, ...child });
      await g.look(20, map, "play", child);
      assert.deepEqual(g.calls, [], `${map}: ${g.said.join(" | ")}`);
    }
  },

  "warp (bug 697): Gohma's ride keeps through the title its scenes read as, which tells a load of no slot (w2d14)": async (game, assert) => {
    const g = played(game, { dm: DM, bm: BM }), child = { age: "child" } as const;
    await g.ride("InsideTheDekuTree", child);
    await g.look(126, "KokiriForest_Child", "movie", child);
    g.step.loaded(null);
    await g.look(28, null, "title", child);
    g.step.loaded(null);                                                  // (the title left with no slot read: told again)
    await g.look(321, "KokiriForest_Child", "movie", child);
    await g.look(10, "KokiriForest_Child", "play", child);
    assert.deepEqual(g.calls, ["travel ZoraFountain_Child"], g.said.join(" | "));
  },

  "warp (bug 697): a death in the boss's room: Try Again there is still sent, its ride out by the room's door; the save's place elsewhere is no ride": async (game, assert) => {
    const bm = [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]] as const, at = ROOM("ShadowTemple");
    for (const where of ["there", "elsewhere"]) {
      const g = played(game, { dm: [], bm });
      await g.look(1, "HyruleField_Adult", "play");
      await g.look(5, "ForestTemple", "play", { flag: false });
      await g.look(5, "ShadowTemple", "movie", { at, flag: true });
      await g.look(20, "ShadowTemple", "play", { at, flag: true });
      await g.look(8, "ShadowTemple", "movie", { at, flag: true, alive: false });
      g.step.loaded(0);
      await g.look(1, "ShadowTemple", "loading", { at, flag: true, loading: true });
      if (where === "there") {
        await g.look(100, "ShadowTemple", "play", { at, flag: true });
        await g.ride("ShadowTemple", { flag: true });
        await g.look(10, "Graveyard_Adult", "play");
        assert.deepEqual(g.calls, ["travel SacredForestMeadow_Adult"], g.said.join(" | "));
      } else {
        await g.look(20, "KakarikoVillage_Child", "play", { age: "child" });
        assert.deepEqual(g.calls, [], g.said.join(" | "));
      }
    }
  },

  // ---- bug 757: a flight from a fight is no ride ----
  "warp (bug 757): Volvagia behind another boss's room, fled in his fight by a warp song or Farore's Wind: Link stays where it leads": async (game, assert) => {
    // (the Fire Temple's quest not under way: the game then forbids neither saving nor warping in this one fight)
    const dr = { dm: [], bm: [["ForestTemple", "FireTemple"], ["FireTemple", "ForestTemple"]] } as const, at = ROOM("FireTemple");
    for (const [won, to] of [[false, "HyruleField_Adult"], [false, "DeathMountainCrater_Adult"], [true, "HyruleField_Adult"], [null, "HyruleField_Adult"]] as const) {
      const g = played(game, dr);
      g.won = won;
      await g.look(5, "ForestTemple", "play", { at: ROOM("ForestTemple") });
      await g.look(1, "ForestTemple", "loading", { loading: true });
      await g.look(12, "FireTemple", "movie", { at });    // (his opening scene)
      await g.look(20, "FireTemple", "play", { at });
      await g.look(4, "FireTemple", "movie", { at });     // (the song, or the wind)
      await g.look(1, null, "loading", { loading: true });
      await g.look(10, to, "play");
      // (beaten, or not known: followed as before)
      assert.deepEqual(g.calls, won === false ? [] : ["travel SacredForestMeadow_Adult"], `${won}, to ${to}: ${g.said.join(" | ")}`);
      assert.equal(g.said.some((s) => s.startsWith("told:")), won !== false, g.said.join(" | "));
    }
  },
  "warp (bug 757): a boss seen beaten as his warp was ridden: his quest put back before play comes does not lose the ride": async (game, assert) => {
    const g = played(game, { dm: [], bm: [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]] });
    await g.look(5, "ForestTemple", "play", { at: ROOM("ForestTemple") });
    await g.look(1, "ForestTemple", "loading", { loading: true });
    await g.ride("ShadowTemple");
    g.won = false;
    await g.look(10, "Graveyard_Adult", "play");
    assert.deepEqual(g.calls, ["travel SacredForestMeadow_Adult"], g.said.join(" | "));
    // (that is told of this ride alone: the next fight fled is no ride. The first trip ends first: he is put at the door)
    await g.look(12, "SacredForestMeadow_Adult", "play");
    assert.equal(g.calls.filter((c) => c.startsWith("put")).length, 1, g.said.join(" | "));
    g.calls.length = 0;
    await g.look(5, "ForestTemple", "play", { at: ROOM("ForestTemple") });
    await g.look(1, "ForestTemple", "loading", { loading: true });
    await g.ride("ShadowTemple");
    await g.look(10, "Graveyard_Adult", "play");
    assert.deepEqual(g.calls, [], g.said.join(" | "));
  },

  "warp (bug 697): the mod's own watch hears the load": {
    fake: true, run: async (game, assert) => {
      const g = played(game, { dm: [["IceCavern", "ForestTemple"]], bm: [] });
      await game.start();
      game.enterMap("SomeMap_Adult");
      warp.startWarp({ dm: [["IceCavern", "ForestTemple"]], bm: [] } as never, g.io);
      game.saveGame(1); await game.frames(5);
      const at = ROOM("ForestTemple");
      g.set("ForestTemple", "play", { at }); await game.frames(30);
      g.set("ForestTemple", "movie", { at }); await game.frames(60);
      g.set("ForestTemple", "play", { at }); await game.frames(30);
      game.loadSlot(1);
      g.set("HyruleField_Adult", "loading", { loading: true }); await game.frames(30);
      g.set("HyruleField_Adult", "play"); await game.frames(600);
      assert.deepEqual(g.calls, [], g.said.join(" | "));
      // (the control: the watch runs, and a ride in the save loaded is followed)
      g.set("ForestTemple", "play", { at }); await game.frames(30);
      g.set("ForestTemple", "movie", { at }); await game.frames(60);
      g.set("HyruleField_Adult", "loading", { loading: true }); await game.frames(30);
      g.set("HyruleField_Adult", "play"); await game.frames(300);
      assert.deepEqual(g.calls, ["travel ZoraFountain_Adult"], g.said.join(" | "));
    },
  },

  "warp (bug 697): the boss doors' flag read after a load is the game before's for a while: the ride leads out by what it says as it settles": async (game, assert) => {
    const bm = [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]] as const, d = "ShadowTemple";
    for (const [first, settled, door] of [[false, true, "SacredForestMeadow_Adult"], [true, false, null]] as const) {
      const g = played(game, { dm: [], bm });
      await g.look(5, "HyruleField_Adult", "play", { flag: first });
      g.step.loaded(1);
      await g.look(1, d, "loading", { loading: true, flag: first });
      await g.look(2, d, "play", { flag: first });
      await g.look(30, d, "play", { flag: settled });
      await g.ride(d, { flag: settled });
      await g.look(10, "Graveyard_Adult", "play", { flag: false });
      assert.deepEqual(g.calls, door ? [`travel ${door}`] : [], `${first} then ${settled}: ${g.said.join(" | ")}`);
    }
    // (walked in from outside in this play: the flag says nothing, as before)
    const g = played(game, { dm: [], bm });
    await g.look(5, "Graveyard_Adult", "play", { flag: true });
    await g.ride(d, { flag: true });
    await g.look(10, "Graveyard_Adult", "play");
    assert.deepEqual(g.calls, [], g.said.join(" | "));
  },

  "warp (bug 697): a ride's scenes left for the title and a New Game that opens in the same map: its boss is not beaten there, and Link stays": async (game, assert) => {
    const child = { age: "child" } as const;
    for (const won of [false, true, null]) {
      const g = played(game, { dm: DM, bm: BM });
      await g.ride("InsideTheDekuTree", child);
      await g.look(100, "KokiriForest_Child", "movie", child);
      g.step.loaded(null);
      await g.look(28, null, "title", child);
      g.step.loaded(null);
      g.won = won;
      await g.look(60, "KokiriForest_Child", "movie", child);
      await g.look(10, "KokiriForest_Child", "play", child);
      // (not known: as before, a real ride is not lost for it)
      assert.deepEqual(g.calls, won === false ? [] : ["travel ZoraFountain_Child"], `${won}: ${g.said.join(" | ")}`);
    }
  },

  ...Object.fromEntries((["LakeHylia", "InsideTheDekuTree"] as const).map((to) => [`warp (bug 697): a warp ridden while a Go there still waits (to ${to}): it is followed once that is given up, at the age he rode it`, async (game, assert) => {
    const g = played(game, { dm: DM, bm: BM });
    g.going = to;                                                         // (its travel turned down, or he steps on the warp in the second before he is put)
    await g.ride("InsideTheDekuTree", { age: "child" });
    await g.look(40, "KokiriForest_Adult", "movie");
    await g.look(10, "KokiriForest_Adult", "play");
    assert.deepEqual(g.calls, [], `not while it waits: ${g.said.join(" | ")}`);
    g.going = null;                                                       // (a minute from the press: given up)
    await g.look(10, "KokiriForest_Adult", "play");
    assert.deepEqual(g.calls, ["age child", "travel ZoraFountain_Child"], g.said.join(" | "));
  }] satisfies [string, Tests[string]])),

  "warp (bug 697): a ride that waited for a Go there puts nobody at a door who has gone on by himself, or played on a while: his age alone": async (game, assert) => {
    for (const how of ["gone on", "played on"]) for (const aged of [true, false]) {
      const g = played(game, { dm: DM, bm: BM }), out = { age: aged ? "adult" : "child" } as const, A = aged ? "Adult" : "Child";
      g.going = "LakeHylia";
      await g.ride("InsideTheDekuTree", { age: "child" });
      await g.look(20, `KokiriForest_${A}`, "movie", out);
      await g.look(4, `KokiriForest_${A}`, "play", out);
      if (how === "gone on") {
        await g.look(1, `HyruleField_${A}`, "loading", { loading: true, ...out });
        await g.look(4, `HyruleField_${A}`, "play", out);
      } else await g.look(30, `KokiriForest_${A}`, "play", out);
      g.going = null;                                                     // (its minute over: given up)
      await g.look(20, `${how === "gone on" ? "HyruleField" : "KokiriForest"}_${A}`, "play", out);
      assert.deepEqual(g.calls, aged ? ["age child"] : [], `${how}: ${g.said.join(" | ")}`);
      assert.ok(!g.said.some((t) => t.startsWith("told:")), g.said.join(" | "));
    }
  },

  "warp (bug 697): a Go there to the very place a ride comes out in: he stays there, at the age he rode it": async (game, assert) => {
    const g = played(game, { dm: DM, bm: BM });
    g.going = "KokiriForest";
    await g.ride("InsideTheDekuTree", { age: "child" });
    await g.look(20, "KokiriForest_Adult", "movie");
    await g.look(6, "KokiriForest_Adult", "play");
    g.going = null;
    await g.look(20, "KokiriForest_Adult", "play");
    assert.deepEqual(g.calls, ["age child"], g.said.join(" | "));
  },

  "warp (bug 697): Go there out of a boss's room, or during a ride's end, is no ride: Link stays where he asked to be": async (game, assert) => {
    for (const d of Object.keys(BOSS_ROOMS)) {
      const g = played(game, { dm: [["IceCavern", d]], bm: [] });
      await g.look(5, d, "movie", { at: ROOM(d) });
      await g.look(10, d, "play", { at: ROOM(d) });
      g.going = "LakeHylia";                                              // (asked: the travel, then five seconds in play)
      await g.look(1, d, "loading", { at: ROOM(d), loading: true });
      await g.look(6, "LakeHylia_Adult", "play");
      g.going = null;
      await g.look(20, "LakeHylia_Adult", "play");
      assert.deepEqual(g.calls, [], `${d}: ${g.said.join(" | ")}`);
    }
    // (asked in the seconds of play after the ride's last scene, before he is taken on)
    const g = played(game, { dm: DM, bm: BM });
    await g.ride("InsideTheDekuTree", { age: "child" });
    await g.look(100, "KokiriForest_Child", "movie", { age: "child" });
    await g.look(1, "KokiriForest_Child", "play", { age: "child" });
    g.going = "KokiriForest";
    await g.look(5, "KokiriForest_Child", "play", { age: "child" });
    g.going = null;
    await g.look(20, "KokiriForest_Child", "play", { age: "child" });
    assert.deepEqual(g.calls, [], g.said.join(" | "));
  },

  "warp (bug 697): Go there inside the boss's dungeon forgets no door: the ride after it leads out by the room Link was sent from": async (game, assert) => {
    const bm = [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]] as const;
    const g = played(game, { dm: [], bm });
    await g.look(1, "HyruleField_Adult", "play");
    await g.look(5, "ForestTemple", "play");
    await g.look(5, "ShadowTemple", "movie", { at: ROOM("ShadowTemple") });
    g.going = "ShadowTemple";
    await g.look(3, "ShadowTemple", "play", { at: { x: 900, y: 0, z: 900 } });
    g.going = null;
    await g.ride("ShadowTemple");
    await g.look(10, "Graveyard_Adult", "play");
    assert.deepEqual(g.calls, ["travel SacredForestMeadow_Adult"], g.said.join(" | "));
  },

  // (the other way round of bug 697's: the ride is asked already, or he is there and in the seconds before he is put)
  "warp (bug 797): a Return home asked once the ride's travel is under way: he is not put at the door after it, nor sent again": async (game, assert) => {
    for (const when of ["there", "before the load", "turned down"] as const) for (const home of ["ZoraFountain", "KokiriForest"]) {
      const g = played(game, { dm: DM, bm: BM }), child = { age: "child" } as const;
      if (when === "turned down") g.io.travel = async (map) => { g.calls.push(`travel ${map}`); return { done: false, why: "another in the last 8 s" }; };
      await g.ride("InsideTheDekuTree", child);
      await g.look(5, "KokiriForest_Child", "movie", child);
      await g.look(4.5, "KokiriForest_Child", "play", child);
      if (when === "there") { await g.look(1, null, "loading", { loading: true, ...child }); await g.look(2, "ZoraFountain_Child", "play", child); }
      const asked = [...g.calls];
      assert.ok(asked.length > 0 && asked.every((c) => c === "travel ZoraFountain_Child"), `${when}: ${g.said.join(" | ")}`);
      g.going = home;
      await g.look(8, when === "there" ? "ZoraFountain_Child" : "KokiriForest_Child", "play", child);
      await g.look(1, null, "loading", { loading: true, ...child });
      await g.look(6, `${home}_Child`, "play", child);
      g.going = null;
      await g.look(20, `${home}_Child`, "play", child);
      await g.look(20, "ZoraFountain_Child", "play", child);               // (and on foot to that place later)
      assert.deepEqual(g.calls, asked, `${when}, to ${home}: ${g.said.join(" | ")}`);
    }
    // (with none asked he is put, as ever)
    const g = played(game, { dm: DM, bm: BM }), child = { age: "child" } as const;
    await g.ride("InsideTheDekuTree", child);
    await g.look(5, "KokiriForest_Child", "movie", child);
    await g.look(4.5, "KokiriForest_Child", "play", child);
    await g.look(8, "ZoraFountain_Child", "play", child);
    assert.deepEqual(g.calls, ["travel ZoraFountain_Child", "put 11.04 102.99 -24.48"], g.said.join(" | "));
  },

  "warp (bug 697): the mod's own watch knows a Go there on its way": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("KokiriForest_Child", { age: "child" });
      game.setPlayer({ position: { x: 0, y: 0, z: 0 } });
      const io = (warp as unknown as { gameIO: (bf: string | null) => { goingThere?(): string | null } }).gameIO(null);
      startGoThere();
      await game.frames(5);
      assert.equal(io.goingThere?.(), null);
      assert.equal(goThere({ id: "00000000000000a1", name: "Chest", folder: "KokiriForest", ages: "C", at: [1, 2, 3] } as never), true);
      assert.equal(io.goingThere?.(), "KokiriForest");
      game.toTitle();   // (let go there: goto.ts)
      await game.waitFor(() => io.goingThere?.() === null, 300);
    },
  },
  // (goto.ts: from a moved boss's room to the dungeon whose boss door led there. Where two dungeons' bosses are exchanged,
  //  that load looks like the other way's boss door)
  // (bug 1130: as goto.ts's: taken to the door's map, he can walk for SETTLE seconds before he is put)
  "warp (bug 1130): taken to the door's map and gone on from it by himself, he is not moved when he comes back": async (game, assert) => {
    const adult = { age: "adult" } as const, g = played(game, { dm: [["IceCavern", "ForestTemple"]], bm: [] });
    await g.look(1, "HyruleField_Adult", "play", adult);
    await g.ride("ForestTemple", adult);
    await g.look(4, "SacredForestMeadow_Adult", "play", adult);
    assert.deepEqual(g.calls, ["travel ZoraFountain_Adult"]);
    await g.look(2, "ZoraFountain_Adult", "loading", { ...adult, loading: true });
    await g.look(2, "ZoraFountain_Adult", "play", adult);
    await g.look(1, "ZoraDomain_Adult", "loading", { ...adult, loading: true });
    await g.look(3, "ZoraDomain_Adult", "play", adult);
    await g.look(20, "ZoraFountain_Adult", "play", adult);
    assert.deepEqual(g.calls, ["travel ZoraFountain_Adult"], g.said.join(" | "));
    assert.ok(!g.said.some((s) => /did not get there/.test(s)), g.said.join(" | "));
    // (he stays in the map, a talk in between: put as ever)
    const s = played(game, { dm: [["IceCavern", "ForestTemple"]], bm: [] });
    await s.look(1, "HyruleField_Adult", "play", adult);
    await s.ride("ForestTemple", adult);
    await s.look(4, "SacredForestMeadow_Adult", "play", adult);
    await s.look(3, "ZoraFountain_Adult", "play", adult);
    await s.look(10, "ZoraFountain_Adult", "movie", adult);
    await s.look(6, "ZoraFountain_Adult", "play", adult);
    assert.deepEqual(s.calls, ["travel ZoraFountain_Adult", "put 47.22 107.61 -62.71"], s.said.join(" | "));
  },
  "warp (bug 1130): the move a moved door needs is kept: its travel turned down though he was in the door's map already, or a scene there that took him elsewhere": async (game, assert) => {
    const child = { age: "child" } as const, dr = { dm: [["InsideTheDekuTree", "ForestTemple"]] as const, bm: [] };
    // (come out in the very map the door is in, the travel turned down for now, and walked out before it is asked again)
    const g = played(game, dr);
    let refuse = 1;
    g.io.travel = async (map) => { g.calls.push(`travel ${map}`); return refuse-- > 0 ? { done: false, why: "another teleport" } : { done: true, why: null }; };
    await g.look(1, "HyruleField_Child", "play", child);
    await g.ride("ForestTemple", child);
    await g.look(3.5, "KokiriForest_Child", "play", child);
    assert.deepEqual(g.calls, ["travel KokiriForest_Child"], g.said.join(" | "));
    await g.look(1, "KokiriForest_Child", "play", child);
    await g.look(4, "HyruleField_Child", "play", child);
    await g.look(6, "KokiriForest_Child", "play", child);
    assert.deepEqual(g.calls, ["travel KokiriForest_Child", "travel KokiriForest_Child", "put 90.04 115.48 -27.9"], g.said.join(" | "));
    // (bug 822: Saria's scene on the forest's bridge, where the travel ends, leaves a child in Hyrule Field)
    const s = played(game, dr);
    await s.look(1, "HyruleField_Child", "play", child);
    await s.ride("ForestTemple", child);
    await s.look(4, "SacredForestMeadow_Child", "play", child);
    await s.look(1, "KokiriForest_Child", "play", child);
    await s.look(40, "KokiriForest_Child", "movie", child);
    await s.look(1, "HyruleField_Child", "loading", { ...child, loading: true });
    await s.look(5, "HyruleField_Child", "play", child);
    await s.look(6, "KokiriForest_Child", "play", child);
    assert.deepEqual(s.calls, ["travel KokiriForest_Child", "put 90.04 115.48 -27.9"], s.said.join(" | "));
  },
  "warp: come by Return home from a boss's dungeon into another, he walked in there: its own boss's warp leaves by its own door": (_game, assert) => {
    for (const home of [false, true]) {
      const w = new WarpWatch([], [["ForestTemple", "ShadowTemple"], ["ShadowTemple", "ForestTemple"]]);
      const said: string[] = [];
      let t = 0;
      const see = (map: string, o: Partial<Look> = {}): void => { for (let k = 0; k < 6; k++) said.push(...w.step(L(t += 0.5, map, "play", { flag: false, ...o })).said); };
      see("HyruleField_Adult"); see("ForestTemple"); see("ShadowTemple"); see("ForestTemple", { home } as Partial<Look>);
      assert.equal(said.filter((x) => /into ForestTemple from ShadowTemple's boss room/.test(x)).length, home ? 0 : 1);
      assert.equal((w as unknown as { from: string | null }).from, home ? null : "ShadowTemple");
    }
  },
} satisfies Tests;

/** warpStepper on a game the test tells: a look held for some seconds, a boss's warp ridden, what it asked for. */
function played(game: { frames(n: number): Promise<unknown> }, dr: { dm: readonly (readonly [string, string])[]; bm: readonly (readonly [string, string])[] }) {
  const calls: string[] = [], said: string[] = [];
  /** `going`: the folder a Go there on its way takes Link to; `won`: what the game says of the boss beaten */
  const g: { going: string | null; won: boolean | null } = { going: null, won: true };
  let l: Look = L(0, null, "loading", { loading: true });
  const io: WarpIO = {
    look: (now) => ({ ...l, now }),
    travel: async (map) => { calls.push(`travel ${map}`); return { done: true, why: null }; },
    setAge: async (a) => { calls.push(`age ${a}`); return { done: true, why: null }; },
    setPosition: (at) => { calls.push(`put ${at.x} ${at.y} ${at.z}`); return true; },
    dests: () => Object.values(DOOR_OUTSIDE).map((o) => ({ child: `${o.folder}_Child`, adult: `${o.folder}_Adult` })),
    say: (t, warn) => said.push(warn ? `warn: ${t}` : t),
    tell: (t) => said.push(`told: ${t}`),
    goingThere: () => g.going,
    won: () => g.won,
  };
  const step = warpStepper(dr, io);
  const set = (map: string | null, mode: string, o: Partial<Look> = {}): void => { l = L(0, map, mode, o); };
  const look = async (seconds: number, map: string | null, mode: string, o: Partial<Look> = {}): Promise<void> => {
    set(map, mode, o);
    for (let k = 0; k < seconds * 2; k++) step(0.5);
    await game.frames(1);
    step(0.001);
  };
  /** In `d`'s boss's room: the ride's scene, a moment in play, the fade. */
  const ride = async (d: string, o: Partial<Look> = {}): Promise<void> => {
    const at = ROOM(d);
    await look(3, d, "play", { at, ...o });
    await look(5, d, "movie", { at, ...o });
    await look(0.5, d, "play", { at, ...o });
    await look(0.5, d, "loading", { at, loading: true, ...o });
  };
  return Object.assign(g, { io, calls, said, step, set, look, ride });
}

type P3 = [number, number, number];
/** Each door's entry area in its outside's map files (both ages' the same; the Ice Cavern's is in the adult's alone):
 *  its middle, its Scale, its Rotate. Jabu-Jabu has none: he takes Link in for a fish, by his own logic. */
const ENTRY: Readonly<Record<string, { at: P3; scale: P3; rotate: P3; ages: string }>> = {
  InsideTheDekuTree: { at: [97.8932, 114.6018, -28.8011], scale: [5.6245, 7.7447, 4.4], rotate: [0, -1.3788, 0], ages: "CA" },
  DodongoCavern: { at: [-54.109, 108.3261, -25.1201], scale: [5, 5, 5], rotate: [0, 0.8727, 0], ages: "CA" },
  BottomOfTheWell: { at: [-0.1276, 84.1941, 44.8607], scale: [3, 5, 3], rotate: [0, -1.5708, 0], ages: "CA" },
  ForestTemple: { at: [-6.977, 119.4, -123.1928], scale: [3, 3, 4], rotate: [0, 0, 0], ages: "CA" },
  FireTemple: { at: [0.7, 114.8267, -46.75], scale: [2, 2, 2], rotate: [0, 0, 0], ages: "CA" },
  IceCavern: { at: [48.521, 106.9475, -70.5456], scale: [11.1294, 3.0451, 4.5], rotate: [0, 0, 0], ages: "A" },
  WaterTemple: { at: [-187.3627, 103.5, 500.196], scale: [3, 2.5, 1.5], rotate: [0, -0.7275, 0], ages: "CA" },
  ShadowTemple: { at: [77.9047, 107.179, 2.5522], scale: [2.7498, 3.5085, 3.0317], rotate: [0, -1.5708, 0], ages: "CA" },
  SpiritTemple: { at: [-163.9131, 95.4187, 10.4467], scale: [3, 3, 3], rotate: [-1.6232, 1.5565, -1.5708], ages: "CA" },
  GerudoTrainingGround: { at: [0.3689, 106.5078, 10.0727], scale: [3, 4.4349, 3], rotate: [3.1416, -1.014, 3.1416], ages: "A" },
};
/** The unseen walls that keep the player off a place with a side within 8 m of a door's point, at their real size: every
 *  kind of FldObj_AirWall_Player (WALL), and the two that stop everything (`cube`: FldObj_AirWall_All and _Common_Cube,
 *  CUBE). Each counts as always there, for the ages it is for: what may switch a wall off in play is not looked at, so
 *  a point inside one fails here even if the wall can go. The child's Sacred Forest Meadow and Death Mountain Crater have them over the
 *  temples' ledges, where a child cannot stand; the adult's maps have none there. */
const KEPT_OFF: readonly { door: string; ages: string; at: P3; scale: P3; rotate: P3; cube?: true }[] = [
  { door: "DodongoCavern", ages: "CA", at: [-57.3897, 111.3937, -9.0531], scale: [2, 7, 15], rotate: [0, -0.3491, 0] },
  { door: "InsideJabuJabuBelly", ages: "C", at: [20.2769, 96.4045, -24.363], scale: [1, 1.5, 1], rotate: [3.1416, -0.0439, 3.1416] },
  { door: "ForestTemple", ages: "C", at: [-6.9448, 118.4879, -117.5982], scale: [1.4649, 2.8748, 2.8748], rotate: [0, 0, 0] },
  { door: "ForestTemple", ages: "C", at: [-8.6679, 122.8666, -128.8285], scale: [7.5, 7.5, 7.5], rotate: [0.2618, 0, 0] },
  { door: "FireTemple", ages: "C", at: [-0.009, 111.6978, -24.0894], scale: [2, 1.5, 4], rotate: [0, 0, 0] },
  { door: "FireTemple", ages: "C", at: [2.533, 111.6978, -24.9917], scale: [2, 1.5, 4], rotate: [0, -0.3608, 0] },
  { door: "FireTemple", ages: "C", at: [-4.8544, 106.5209, -24.2852], scale: [1, 2.8, 4], rotate: [0, 0.3491, 0] },
  { door: "FireTemple", ages: "C", at: [2.2493, 106.4509, -21.6297], scale: [1, 1.3, 2], rotate: [0, -0.1396, 0] },
  { door: "IceCavern", ages: "A", at: [51.2191, 107.5265, -64.4624], scale: [4.4145, 4.4145, 4.4145], rotate: [3.1416, -0.0008, 3.1416], cube: true },
  { door: "IceCavern", ages: "A", at: [50.8757, 107.527, -61.3808], scale: [2.5802, 4.414, 3.2068], rotate: [3.1416, -0.4484, 3.1416], cube: true },
  { door: "IceCavern", ages: "A", at: [43.2787, 107.6816, -62.2018], scale: [2.5802, 4.414, 3.0834], rotate: [3.1416, 0.8707, 3.1416], cube: true },
  { door: "IceCavern", ages: "C", at: [-21.9666, 95.8431, -21.4365], scale: [11.7322, 12.5323, 1.4545], rotate: [3.1416, 0, 3.1416], cube: true },
  { door: "IceCavern", ages: "C", at: [-21.9666, 95.8431, -27.6565], scale: [11.7322, 12.5323, 1.4545], rotate: [3.1416, 0, 3.1416], cube: true },
  { door: "WaterTemple", ages: "CA", at: [-184.02, 108.5347, 497.2968], scale: [1.5, 1.5, 1.5], rotate: [0, -0.7275, 0], cube: true },
];
/** The boulders in the Ice Cavern's mouth, in the child's Zora's Fountain alone (Land_ZoraFountain_Rock_A_03: 97aef69a,
 *  c0e2a0a4, b6dd73a7, c2a5eff3, 906752d0), and the area there that takes Link to Zora's Domain (12746c1f). */
const ICE_ROCKS: readonly P3[] = [[47.1523, 108.3161, -64.5856], [48.0931, 105.9313, -62.3629], [43.0052, 107.4404, -64.4682],
  [53.4898, 106.806, -62.2841], [50.8205, 108.777, -64.0739]];
const TO_DOMAIN = { at: [-27.6031, 92.8784, -24.6444] as P3, scale: [4, 8.0286, 8.603] as P3, rotate: [0, 1.5708, 0] as P3 };
const NEAR_AREA = 1.5;   // (metres)
/** A box's reach from its place, times its Scale. An area's size is not in the files: the larger reading is taken, Scale
 *  as the half of each side. A wall's is its collision's (measured over all of the overworld's), from its foot, where it
 *  is placed: twice its Scale to each side and four times up; a cube's half to each side and once up. */
const AREA = { side: 1, down: 1, up: 1 }, WALL = { side: 2, down: 0, up: 4 }, CUBE = { side: 0.5, down: 0, up: 1 };
const BODY = 0.4;        // (metres: Link's own half width)

/** `p` in a box's own frame: how far outside it on the ground and in height (0, 0: inside). */
function outside(box: { at: P3; scale: P3; rotate: P3 }, p: P3, size = AREA): { flat: number; high: number } {
  let v = [p[0] - box.at[0], p[1] - box.at[1], p[2] - box.at[2]];
  const [rx, ry, rz] = box.rotate.map((a) => -a);
  const c = Math.cos, s = Math.sin;
  v = [c(rz) * v[0] - s(rz) * v[1], s(rz) * v[0] + c(rz) * v[1], v[2]];
  v = [c(ry) * v[0] + s(ry) * v[2], v[1], -s(ry) * v[0] + c(ry) * v[2]];
  v = [v[0], c(rx) * v[1] - s(rx) * v[2], s(rx) * v[1] + c(rx) * v[2]];
  const [w, h, l] = box.scale;
  return { flat: Math.hypot(Math.max(0, Math.abs(v[0]) - w * size.side), Math.max(0, Math.abs(v[2]) - l * size.side)),
    high: Math.max(0, v[1] - h * size.up, -v[1] - h * size.down) };
}

/** Where a ride's end puts Link outside `door` at `age`: what warpStepper puts him at. */
function landing(door: string, age: "child" | "adult"): P3 {
  const o = DOOR_OUTSIDE[door] as { at: P3; child?: P3 };
  return age === "child" && o.child ? o.child : o.at;
}

/** [door, age, what is wrong] for every landing point in its door's way. */
function landingFaults(): [string, string, string][] {
  const faults: [string, string, string][] = [];
  for (const [door, out] of Object.entries(DOOR_OUTSIDE)) {
    for (const age of ["child", "adult"] as const) {
      const letter = age === "child" ? "C" : "A";
      if (!out.ages.includes(letter)) continue;
      const p = landing(door, age);
      const area = ENTRY[door];
      if (area?.ages.includes(letter)) {
        const g = outside(area, p);
        if (g.flat < NEAR_AREA && g.high < 3) faults.push([door, age, `${p.join(" ")} is ${g.flat.toFixed(2)} m from the area that leads into the dungeon`]);
      }
      for (const w of KEPT_OFF) {
        if (w.door !== door || !w.ages.includes(letter)) continue;
        const g = outside(w, p, w.cube ? CUBE : WALL);
        if (g.flat < BODY && g.high === 0) faults.push([door, age, `${p.join(" ")} is inside a wall that keeps the player off the place`]);
      }
    }
  }
  return faults;
}

/** A ride out of the Forest Temple's boss's room that made Link the other age, to the temple's own door at `age`
 *  (the in-play test's steps); then the looks `after` the put: [seconds after it, map, mode]. Or out of `door`'s, whose
 *  door is in `field`; or out of the boss's room of `temple`, that stands behind `door`. */
async function rideToMeadow(game: { frames(n: number): Promise<unknown> }, age: "child" | "adult",
                            after: [number, string, string][], door = "ForestTemple", field = "SacredForestMeadow", temple = door): Promise<{ calls: string[]; said: string[] }> {
  const calls: string[] = [], said: string[] = [];
  const other = age === "child" ? "adult" : "child", Age = age === "child" ? "Child" : "Adult";
  let l: Look = L(0, temple, "play", { at: ROOM(temple), age });
  const io: WarpIO = {
    look: (now) => ({ ...l, now }),
    travel: async (map) => { calls.push(`travel ${map}`); return { done: true, why: null }; },
    setAge: async (a) => { calls.push(`age ${a}`); return { done: true, why: null }; },
    setPosition: (at) => { calls.push(`put ${at.x} ${at.y} ${at.z}`); return true; },
    dests: () => [{ child: `${field}_Child`, adult: `${field}_Adult` }],
    say: (t, warn) => said.push(warn ? `warn: ${t}` : t),
    tell: (t) => said.push(`told: ${t}`),
  };
  const step = warpStepper({ dm: temple === door ? [] : [[door, temple]], bm: [] }, io);
  const run = async (n: number, dt: number) => { for (let k = 0; k < n; k++) { step(dt); await game.frames(1); } };
  await run(2, 0.5);
  l = { ...l, mode: "movie" }; await run(2, 0.5);
  l = { ...l, mode: "loading", loading: true, at: null }; await run(1, 0.5);
  l = L(0, `KokiriForest_${other === "child" ? "Child" : "Adult"}`, "play", { age: other }); await run(10, 0.5);
  l = L(0, `${field}_${Age}`, "play", { age });
  for (let k = 0; k < 40 && !calls.some((c) => c.startsWith("put")); k++) await run(1, 0.5);
  let ticks = 0;   // (fifths of a second after the put)
  for (const [at, map, mode] of after) {
    for (; ticks < Math.round(at * 5); ticks++) await run(1, 0.2);
    l = L(0, map, mode, { age, loading: mode === "loading" });
  }
  await run(100, 0.2);   // (20 s more: nothing is said late)
  return { calls, said };
}
