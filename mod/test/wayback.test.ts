// The way back to childhood for a child start's Link whom the game made an adult without the pedestal (bug 922): the way out
// by the Gerudo Training Ground's door leads to GerudoFortress_Adult whatever his age, and that map makes him an adult.
// The whole mod on the fake game: a new game as a child, then the maps he walks through.

import type { FakeGame, Tests } from "longshot/testing";
import { AFTER, AGE_KEY, PEDESTAL_KEY, TRIP_KEY } from "../src/pedestal.ts";
import { RAURU_KEY } from "../src/rauru.ts";
import { DOOR_ACTOR } from "../src/timedoor.ts";
import { ADULT_AGAIN, AGAIN, AT_DOOR, DOOR_TICKS, DoorAway, ShutDoor, wayBackWanted } from "../src/wayback.ts";
import { LIGHT, SWORD, begin, given, go } from "./rauru.test.ts";

const STEP = "Step_DoorOfTime";
/** Dungeon entrances and Shuffle bosses on: a moved boss can put a child in a dungeon behind the Training Ground's door. */
const MOVED = { rando_entrances: 3, rando_entrances_mix: 1, rando_boss_shuffle: 1 };
const told = (game: FakeGame, text: string): number => game.logs.filter((l) => l.text.includes(text)).length;
const AWAY = "the Door of Time kept away", CHILD = "a child again";
/** How often the game was asked for an age switch: its own log's line. (The fake game takes the ask and never answers: his
 *  age stays; a game that answers is in the test of the machine alone.) */
const switches = (game: FakeGame): number => game.hostLogs.filter((l) => l.text.includes("asked for an age switch")).length;
/** In play in a map as this age for some seconds, the Door of Time standing in the Market's: how often the mod took it. */
async function play(game: FakeGame, map: string, age: "child" | "adult", frames: number, x = 100.6): Promise<number> {
  const was = told(game, AWAY);
  game.setPlayer({ position: { x, y: 104, z: -34 } });
  game.setActor("door", { file: DOOR_ACTOR, position: { x: 118.4, y: 104.9, z: -34 } });   // (the fake game keeps a key's first file)
  await go(game, map, age, frames);
  return told(game, AWAY) - was;
}
/** The Door of Time's quest at a step of the game's. */
function quest(game: FakeGame, step: string): void {
  game.setGameDataList({ enums: { [STEP]: ["NotReady", "Ready", "Step05", "Step06", "Complete"] } });
  game.setFlag(STEP, step as never, { kind: "enum" });
}

export default {
  "Way back (bug 922), the door by the song: a child whom the Fortress made an adult gets to the pedestal, and out again as a child": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 2, MOVED);
      assert.equal(await play(game, "Market_Child", "child", 300), 0, "a child start's child: the door stands");
      await play(game, "DodongoCavern", "child", 120);
      await play(game, "GerudoFortress_Adult", "adult", 200);
      await play(game, "GerudoValley_Adult", "adult", 300);
      assert.ok(await play(game, "Market_Adult", "adult", 300) > 0, "the adult without the song gets to the pedestal");
      assert.ok(await play(game, "Market_Child", "child", 300) > 0, "the child behind the door gets out");
      await play(game, "HyruleField_Child", "child", 120);
      assert.equal(await play(game, "Market_Child", "child", 300), 0, "from then on the door stands again");
    },
  },
  "Way back (bug 922), the door Closed: the adult at the shut door is made a child again, and the story's door is not touched": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 0, MOVED);
      quest(game, "Ready");
      await play(game, "GerudoFortress_Adult", "adult", 300);
      await play(game, "Market_Adult", "adult", 300);
      assert.equal(switches(game), 0, "not in the front room: he walks to the door first");
      await play(game, "Market_Adult", "adult", 300, 117);
      assert.equal(switches(game), 1, "at the shut door");
      assert.equal(told(game, CHILD), 1, "and the log says so");
      assert.equal(told(game, AWAY), 0, "the door stands");
    },
  },
  "Way back, the door Closed: the story's own pull leaves the adult beside the sword, and he stays an adult, whatever the quest reads": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      await begin(game, 0, MOVED);
      quest(game, "Step06");
      const stays = async (what: string) => {
        await play(game, "Market_Adult", "adult", 900, 137);
        assert.equal(switches(game), 0, what);
      };
      await play(game, "Market_Child", "child", 120, 137);
      await stays("the sword just pulled, the quest not over yet");
      await play(game, "Market_Child", "child", 120, 137);
      await play(game, "SageRoom", "adult", 200, 0);
      game.setHeld(LIGHT, 1);
      await stays("by the Chamber of Sages");
      await play(game, "HyruleField_Adult", "adult", 200);
      await stays("come in from the field, the quest fallen back");
      quest(game, "Complete");
      await stays("the quest over");
    },
  },
  "Way back, the door Closed: a save loaded beside the sword: any one sign of a pull keeps him an adult, and none at all makes him a child": {
    fake: true, timeout: 180000, run: async (game, assert) => {
      await begin(game, 0, MOVED);
      quest(game, "Step06");
      await play(game, "GerudoFortress_Adult", "adult", 300);
      game.saveGame(1); await game.frames(5);
      const kept = game.storedData("save", 1)!, seen = kept[AGE_KEY] as unknown as { v: unknown };
      assert.equal(seen.v, "adult", "a save whose only note is his age");
      let slot = 1;
      const loaded = async (sign: string | null) => {
        const was = switches(game);
        game.setState({ mode: "loading" });
        game.seedStorage("save", (sign && sign !== LIGHT ? { ...kept, [sign]: { ...seen, v: true } } : kept) as typeof kept, { slot: ++slot });
        game.loadSlot(slot); await game.frames(1);
        game.setHeld(LIGHT, sign === LIGHT ? 1 : 0);
        for (const key of [PEDESTAL_KEY, TRIP_KEY, RAURU_KEY]) assert.equal(key in game.storedData("save")!, key === sign, `${sign}: the save's ${key}`);
        await play(game, "Market_Adult", "adult", 480, 137);
        return switches(game) - was;
      };
      // (the medallion alone: a save that lost the mod's notes, bug 921)
      for (const sign of [LIGHT, PEDESTAL_KEY, TRIP_KEY, RAURU_KEY]) assert.equal(await loaded(sign), 0, `${sign} alone`);
      assert.equal(await loaded(null), 1, "no sign: he never pulled it");
    },
  },
  "Way back, the door Closed: a save made in the Chamber of Sages and loaded into the Market: the trip is noted before the door is asked": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 0, MOVED);
      quest(game, "Step06");
      await play(game, "Market_Child", "child", 120, 137);
      game.saveGame(1); await game.frames(5);
      game.setState({ mode: "loading" });
      game.loadSlot(1);
      await play(game, "Market_Adult", "adult", 900, 137);
      assert.equal(switches(game), 0);
      assert.equal(given(game, SWORD).length, 1, "his trip was seen");
    },
  },
  "Way back, the door Closed: the switch makes a child of him outside the door, and that is the end of it": async (_game, assert) => {
    const st = { mode: "play", loading: false, map: "Market_Adult", age: "adult" }, ages: string[] = [];
    const d = new ShutDoor({ where: () => ({ x: 117, y: 104, z: -34 }), storyStep: () => "Step05", pulled: () => false,
      setAge: (age) => { ages.push(age); st.age = age; st.map = "Market_Child"; return Promise.resolve({ done: true }); } });
    for (let k = 0; k < 60 * 30; k++) { d.step(1 / 30, st); await Promise.resolve(); }
    assert.equal(st.age, "child"); assert.deepEqual(ages, ["child"], "asked once");
    st.age = "adult"; st.map = "Market_Adult";
    for (let k = 0; k < 60 * 30; k++) { d.step(1 / 30, st); await Promise.resolve(); }
    assert.equal(st.age, "adult", "then he pulls the sword, and stays");
  },
  "Way back, the door Closed: after a load the trip's note comes first, on a slow PC too": (_game, assert) => {
    // (the note is counted in frames, AFTER of them at 60 a second and at any slower pace: playclock.ts)
    for (const fps of [60, 30, 15, 10]) {
      let frame = 0, asked = 0;
      const d = new ShutDoor({ where: () => ({ x: 137, y: 106.4, z: -34 }), storyStep: () => "Step06", pulled: () => frame >= AFTER + 30, setAge: () => { asked++; return Promise.resolve({ done: true }); } });
      d.loaded();
      for (; frame < 20 * fps; frame++) d.step(1 / fps, { mode: "play", loading: false, map: "Market_Adult", age: "adult" });
      assert.equal(asked, 0, `${fps} frames a second, the note half a second late`);
    }
    assert.ok(AT_DOOR >= 3 && DOOR_TICKS >= 2 * AFTER, `${AT_DOOR} s, ${DOOR_TICKS} ticks`);
  },
  "Way back, with no door or boss moved: Go there takes a child into the Training Ground, whose own way out makes him an adult": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 2, { rando_entrances: 0, rando_boss_shuffle: 0 });
      await play(game, "GerudoTrainingGround", "child", 200);
      await play(game, "GerudoFortress_Adult", "adult", 300);
      assert.ok(await play(game, "Market_Adult", "adult", 300) > 0, "he gets to the pedestal");
    },
  },
  "Way back, the door by the song: an adult who holds the song and an ocarina sees nothing of it, and nothing is noted in his save": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 2, MOVED);
      game.setHeld("Item_Melody_TimeSong", 1); game.setHeld("Item_Ocarina_Fairy", 1);
      await play(game, "HyruleField_Adult", "adult", 600);
      await play(game, "Market_Adult", "adult", 300);
      assert.equal(told(game, "way back: Link an adult"), 0, "the song held: no note in the save");
      assert.equal(told(game, AWAY), 0, "the door is timedoor.ts's");
    },
  },
  "Way back: started for a child start with a door that can be shut, and for no other seed": (_game, assert) => {
    for (const door of [0, 1, 2]) for (const doors of [0, 1, 2, 3, 4]) for (const bosses of [0, 1]) for (const adult of [false, true]) {
      const want = adult || door === 1 ? null : door === 2 ? "song" : "closed";
      assert.equal(wayBackWanted({ rando_open_door: door, rando_entrances: doors, rando_boss_shuffle: bosses }, adult), want, `${door} ${doors} ${bosses} ${adult}`);
    }
    assert.equal(wayBackWanted({}, false), null, "no such row");
  },
  "Way back, the door by the song: a child whose age came late after a boss's warp is noted for an adult, and the note goes with his age": (_game, assert) => {
    let away = false; const notes: string[] = [], doors: string[] = [];
    let map = "", age = "";
    const d = new DoorAway({ away: () => away, setAway: (on, m) => { away = on; notes.push(`${on} ${m}`); }, holdsSong: () => false, takeDoor: () => { doors.push(`${map} ${age}`); } });
    const run = (m: string, a: string, seconds: number) => { map = m; age = a; for (let t = 0; t < seconds; t += 1 / 30) d.step(1 / 30, { mode: "play", loading: false, map, age }); };
    run("KokiriForest_Adult", "adult", ADULT_AGAIN - 1);
    run("KokiriForest_Child", "child", 1);
    assert.deepEqual(notes, [], "asked again in time: nothing noted");
    run("KokiriForest_Adult", "adult", 50);
    assert.deepEqual(notes, ["true KokiriForest_Adult"], "refused for longer: noted once");
    run("KokiriForest_Child", "child", 10);
    run("Market_Child", "child", 30);
    assert.deepEqual(notes, ["true KokiriForest_Adult", "false KokiriForest_Child"], "his age right again: the note gone");
    assert.deepEqual(doors, [], "and the door never taken");
  },
  "Way back, the door by the song: a save that takes no note is asked once, not every few seconds, and again after a load": (_game, assert) => {
    let asked = 0;
    const d = new DoorAway({ away: () => false, setAway: () => { asked++; }, holdsSong: () => false, takeDoor: () => { assert.ok(false, "no note, no door"); } });
    const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 30) d.step(1 / 30, { mode: "play", loading: false, map: "HyruleField_Adult", age: "adult" }); };
    run(60); assert.equal(asked, 1);
    d.loaded(); run(60); assert.equal(asked, 2, "another save");
  },
  "Way back, the door Closed: never an adult who may have pulled the sword; a save read beside the door goes by the save's own signs": async (_game, assert) => {
    let pulled: boolean | null = false, asked = 0;
    const io = { where: () => ({ x: 137, y: 106.4, z: -34 }), storyStep: () => "Step06", pulled: () => pulled, setAge: () => { asked++; return Promise.resolve({ done: true }); } };
    const run = (d: ShutDoor, map: string, age: string, mode = "play", seconds = 30) => { for (let t = 0; t < seconds; t += 1 / 30) d.step(1 / 30, { mode, loading: false, map, age }); };
    const market = (d: ShutDoor) => { asked = 0; run(d, "Market_Adult", "adult", "play", AT_DOOR + 0.5); return asked; };
    assert.equal(market(new ShutDoor(io)), 1, "a save read there, no sign of a pull");
    pulled = true; assert.equal(market(new ShutDoor(io)), 0, "a save read there, with one");
    pulled = null; assert.equal(market(new ShutDoor(io)), 0, "not known");
    pulled = false;
    let d = new ShutDoor(io); run(d, "Market_Child", "child"); assert.equal(market(d), 0, "a child in the Temple a moment ago");
    d.loaded(); assert.equal(market(d), 1, "a save read since");
    d = new ShutDoor(io); run(d, "HyruleField_Adult", "adult"); run(d, "SageRoom", "adult", "movie"); assert.equal(market(d), 0, "from the Chamber of Sages");
    run(d, "HyruleField_Adult", "adult"); assert.equal(market(d), 1, "come in from the field as an adult");
    pulled = true; assert.equal(market(d), 0, "but with a sign of a pull never");
  },
  "Way back, the door Closed: only an adult who stands at the shut door before the story's own pull is over; refused, asked again": async (_game, assert) => {
    let at = { x: 117, y: 104, z: -34 }, step: string | null = "Step05", asked = 0, done = true;
    const io = { where: () => at, storyStep: () => step, pulled: () => false, setAge: () => { asked++; return Promise.resolve({ done, why: "busy" }); } };
    const make = () => new ShutDoor(io);
    const run = async (d: ShutDoor, seconds: number, st: { map?: string; age?: string; mode?: string; loading?: boolean } = {}) => {
      for (let t = 0; t < seconds; t += 1 / 30) { d.step(1 / 30, { mode: "play", loading: false, map: "Market_Adult", age: "adult", ...st }); await Promise.resolve(); }
    };
    const none = async (what: string, st = {}) => { await run(make(), 30, st); assert.equal(asked, 0, what); };
    await none("a child", { map: "Market_Child", age: "child" });
    await none("another map", { map: "HyruleField_Adult" });
    await none("a scene", { mode: "movie" });
    at = { x: 112, y: 104, z: -34 }; await none("at the altar, where the door's song is played");
    at = { x: 117, y: 104, z: 40 }; await none("elsewhere in the Market");
    at = { x: 137, y: 106.4, z: -34 };
    step = "Complete"; await none("the story's pull over: the pedestal answers him");
    step = null; await none("the quest not known");
    step = "Step06"; await run(make(), AT_DOOR + 0.2); assert.equal(asked, 1, "in the sword's room, whose sword does not answer yet");
    asked = 0; done = false;
    const d = make();
    await run(d, AT_DOOR + AGAIN - 1); assert.equal(asked, 1);
    await run(d, AT_DOOR + 2); assert.equal(asked, 2, "asked again");
    d.loaded(); await run(d, AT_DOOR - 0.2); assert.equal(asked, 2, "a save read: he has to stand there anew");
  },
} satisfies Tests;
