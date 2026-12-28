// Starting age (src/fixed.ts startsAdult, src/adultstart.ts): the row's settings and Seed ID
// (the two-letter group ZA after the other branches' W-Z), Random from the seed, the forced Child, the Seed tab's line,
// the adult start's own machine on a made-up game, and the pedestal not counting the start's switch as its trip. No game.

import type { FakeGame, Tests } from "longshot/testing";
import { DEFAULT_CODE, NEW_PLACEMENT, STARTING_AGE_CHOICES, adultAllowed, chosenSettings, encodeOptions, normOptions, presetLabel, presetRows,
  readPastedSeedId, rowsFromSettings, savedSettings, seedIdOf, seedSummary, settingsStamp, startingAgeLine, startsAdult,
  validOptions } from "../src/fixed.ts";
import { ADULT_MARKET, AGAIN, AdultStart, BEFORE, FRONT_ROOM, PLACED, RETURNED, SWITCHED, SWORD_ITEM,
  houseDoor,
  type AdultStartIo } from "../src/adultstart.ts";
import { Pedestal, type PedestalIo } from "../src/pedestal.ts";
import { ADULT_AGAIN } from "../src/wayback.ts";
import { BOSS_ROOMS, WAIT, warpStepper, type WarpIO } from "../src/warp.ts";
import { LIGHT, begin, given, go } from "./rauru.test.ts";

/** A Custom menu's settings, from a seed's settings and the row (main.ts nextSettings with preset Custom). */
function menuOf(s: Readonly<Record<string, number | string>>, age: number | undefined, preset = 0) {
  const rows: Record<string, unknown> = { ...rowsFromSettings(s), preset, startingAge: age };
  return chosenSettings((id) => rows[id], !!s.rando_no_logic);
}
const BASE = savedSettings(NEW_PLACEMENT, false, DEFAULT_CODE);
/** The owner's kind of world: Open Forest, the door by the song, songs and ocarinas shuffled. */
const OPEN = menuOf({ ...BASE, rando_open_forest: 1, rando_open_door: 2, rando_songs: 1, rando_ocarinas: 1 }, 0);
const sorted = (s: Record<string, unknown>) => Object.fromEntries(Object.keys(s).sort().map((k) => [k, s[k]]));

type St = { mode: string; loading: boolean; map: string | null; age: string | null };
const PLAY = (map: string, age: string): St => ({ mode: "play", loading: false, map, age });
const LOADING: St = { mode: "loading", loading: true, map: null, age: null };

/** A made-up game for the adult start: its state, the save's record, and what was asked of it. */
function madeUp(mark = 0, swords = 0) {
  const g = {
    st: PLAY("KokiriForest_Child", "child") as St, mark, swords, at: null as { x: number; z: number } | null,
    ages: 0, travels: [] as string[], puts: 0, gives: [] as [string, string][], doors: 0, song: false,
    ageAnswer: { done: true, why: null as string | null },
    shut: true, opened: 0, takes: true,   // (Link's house, and whether the flags take)
  };
  const io: AdultStartIo = {
    state: () => g.st,
    mark: () => g.mark,
    setMark: (n) => { g.mark = n; },
    setAge: () => { g.ages++; return Promise.resolve(g.ageAnswer); },
    travel: (map) => { g.travels.push(map); return Promise.resolve({ done: true }); },
    where: () => g.at,
    put: (spot) => { g.puts++; g.at = { x: spot.x, z: spot.z }; },
    give: (item, key) => { g.gives.push([item, key]); return Promise.resolve("given"); },
    swords: () => g.swords,
    takeDoor: () => { g.doors++; },
    holdsSong: () => g.song,
    houseShut: () => g.shut,
    openHouse: () => { g.opened++; if (g.takes) g.shut = false; },
  };
  return { g, io };
}
const DT = 1 / 30;
/** `seconds` of frames in `st`, with the promises' answers let in between. */
async function run(a: AdultStart, g: { st: St }, st: St, seconds: number): Promise<void> {
  g.st = st;
  for (let t = 0; t < seconds; t += DT) { a.step(DT); await Promise.resolve(); }
}

/** The two bosses whose blue warp leads to the child's map whatever Link's age (bug 919), and that map. */
const CHILD_WARPS = [["InsideTheDekuTree", "KokiriForest"], ["InsideJabuJabuBelly", "ZoraFountain"]] as const;
/** The adult start's machine and the bosses' warps (warp.ts, the two dungeons' doors swapped) on one made-up game: an
 *  adult who never used the pedestal beats `boss` and rides his warp. `ride` ends with him a child in the warp's map;
 *  `after` plays on in whatever map the warp's own answers put him. */
function warpGame(boss: string, out: string, mark: number = PLACED) {
  const { g, io } = madeUp(mark, 1);
  const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: true });
  const [x, y, z] = BOSS_ROOMS[boss]!;
  let room = true;
  const said: string[] = [];
  const maps = ["KokiriForest", "ZoraFountain"].map((f) => ({ child: `${f}_Child`, adult: `${f}_Adult` }));
  const warp = warpStepper({ dm: [["InsideTheDekuTree", "InsideJabuJabuBelly"], ["InsideJabuJabuBelly", "InsideTheDekuTree"]], bm: [] }, {
    look: (now) => ({ now, mode: g.st.mode, loading: g.st.loading, map: g.st.map, age: g.st.age as "child" | "adult" | null,
      at: room ? { x, y, z } : null, alive: true }),
    travel: (map) => { g.st = PLAY(map, g.st.age!); return Promise.resolve({ done: true, why: null }); },
    setAge: (age) => { g.st = PLAY(g.st.map!.replace(/_(Child|Adult)$/, age === "child" ? "_Child" : "_Adult"), age); return Promise.resolve({ done: true, why: null }); },
    setPosition: () => true, dests: () => maps, say: (t) => { said.push(t); }, tell: () => {}, won: () => true,
  } satisfies WarpIO);
  const after = async (seconds: number) => {
    for (let t = 0; t < seconds; t += DT) { warp(DT); a.step(DT); for (let k = 0; k < 4; k++) await Promise.resolve(); }
  };
  const ride = async () => {
    g.st = PLAY(boss, "adult"); await after(2);
    g.st = { ...g.st, mode: "movie" }; await after(2);
    room = false;
    g.st = LOADING; await after(1);
    g.st = PLAY(`${out}_Child`, "child"); await after(1);
  };
  return { g, a, ride, after, said, warp };
}
/** Whether the Door of Time is being kept away in a Market map. */
async function doorAway(a: AdultStart, g: { st: St; doors: number }, st: St): Promise<boolean> {
  const was = g.doors;
  await run(a, g, st, 3);
  return g.doors > was;
}

const lightTests: Tests = {};
for (const door of [1, 2]) {
  lightTests[`Rauru's item: Door ${door}, an adult start, then child, then adult gives the Light Medallion exactly once`] = {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, door, { rando_starting_age: 1 });
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("adult start: a new game: Link turned")), 600);
      await go(game, "Market_Adult", "adult", 60);
      await game.waitFor(() => given(game, SWORD_ITEM).length > 0, 12000);   // (the fake game refuses the switch and the move into the room first)
      await game.frames(200);
      assert.deepEqual(given(game, LIGHT), [], "nothing at the start (the owner, 12-21)");
      await go(game, "Market_Child", "child", 120);
      assert.deepEqual(given(game, LIGHT), [], "nothing for going back to child");
      await go(game, "Market_Adult", "adult", 300);
      assert.deepEqual(given(game, LIGHT), ["rauru:6"], "the first real trip gives it");
      await go(game, "Market_Child", "child", 120);
      await go(game, "Market_Adult", "adult", 300);
      assert.equal(given(game, LIGHT).length, 1, "once");
    },
  };
}

/** Try Again in the finale, as seen in a game (12-25): a load, eleven frames that read as the title, and Link in play. */
export async function tryAgain(game: FakeGame, map: string, frames = 900): Promise<void> {
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setState({ mode: "title", map: null }); await game.frames(11);
  game.enterMap(map, { age: "adult" }).setState({ mode: "play" });
  await game.frames(frames);
}

const finaleTests: Tests = {
  "Adult start: in the whole mod, a death in the escape leaves Link there, and a new game after it is turned an adult again (bug 1035)": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const count = (text: string) => game.logs.filter((l) => l.text.startsWith("adult start: " + text)).length;
      await begin(game, 1, { rando_starting_age: 1 });
      await game.waitFor(() => count("a new game: Link turned") > 0, 600);
      await go(game, "Market_Adult", "adult", 60);
      await game.waitFor(() => given(game, SWORD_ITEM).length > 0, 12000);
      await go(game, "CrumblingGanonCastle", "adult", 300);
      const was = game.logs.length;
      for (const map of ["CrumblingGanonCastle", "FinalBattleField"]) await tryAgain(game, map);
      assert.deepEqual(game.logs.slice(was).map((l) => l.text).filter((t) => t.startsWith("adult start")), [], "Link is left where he is");
      game.toTitle(); await game.frames(120);
      game.enterMap("KokiriForest_Child", { age: "child" }).setState({ mode: "play" });
      await game.frames(300);
      assert.equal(count("a new game: Link turned"), 2, "a real new game gets its start");
    },
  },
};

export default {
  "Starting age: Random is the same whatever the settings that act during a game are": (_game, assert) => {
    const s = menuOf(OPEN, 2);
    const live = ["rando_ammo_pickups", "rando_rupee_fill", "rando_infinite_ammo", "rando_fast_crawl"];
    let adults = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const age = startsAdult(seed, s);
      if (age) adults++;
      for (const key of live) for (const on of [0, 1])
        assert.equal(startsAdult(seed, { ...s, [key]: on }), age, `seed ${seed}, ${key} ${on}`);
    }
    assert.ok(adults > 10 && adults < 50, `both ages come up: ${adults} of 60`);
  },
  ...lightTests,
  ...finaleTests,
  "Starting age: Child adds no key, no Seed ID digit and no summary line; every preset fills in Child": (_game, assert) => {
    assert.deepEqual(STARTING_AGE_CHOICES, ["Child", "Adult", "Random"]);
    const plain = menuOf(OPEN, undefined);
    assert.deepEqual(menuOf(OPEN, 0), plain, "the row at Child is the row left out");
    assert.ok(!("rando_starting_age" in plain));
    assert.equal(encodeOptions(menuOf(OPEN, 0)), encodeOptions(plain));
    assert.equal(settingsStamp(menuOf(OPEN, 0)), settingsStamp(plain));
    assert.deepEqual(seedSummary(5, "x", plain), seedSummary(5, "x", menuOf(OPEN, 0)));
    assert.ok(!seedSummary(5, "x", plain).some((l) => l.startsWith("Starting age")));
    assert.equal(startingAgeLine(5, plain), null);
    for (const preset of [1, 2, 3, 4] as const) {   // (a preset fills in Child; the row stays changeable under it, owner 2026-12-20)
      assert.equal(presetRows(preset).startingAge, 0, `preset ${preset} fills in Child`);
      assert.ok(!("rando_starting_age" in menuOf(OPEN, 0, preset)), `preset ${preset}, Child`);
      for (const age of [1, 2]) assert.equal(menuOf(OPEN, age, preset).rando_starting_age, age, `preset ${preset}, changed`);
    }
    assert.equal(DEFAULT_CODE[0], "R", "the Default preset's code is as before");
    assert.throws(() => menuOf(OPEN, 3)); assert.throws(() => menuOf(OPEN, true as never)); assert.throws(() => menuOf(OPEN, 1.5));
  },
  "Starting age: Adult and Random take the two-letter group ZA after W-Z, read back, and paste": (_game, assert) => {
    const child = encodeOptions(OPEN);
    for (const age of [1, 2]) {
      const s = menuOf(OPEN, age);
      assert.equal(s.rando_starting_age, age);
      const code = encodeOptions(s);
      assert.equal(code.slice(0, 2), "ZA", "the group");
      assert.equal(code.slice(2, child.length + 1), child.slice(1), "today's code after the group");
      assert.equal(code.length, 51);
      assert.equal(normOptions(code).norm.slice(45), "0000" + age, "W-Z at 0, then the age");
      assert.deepEqual(normOptions(code), { norm: "Z" + code.slice(2), last: 27 });
      assert.ok(validOptions(code));
      assert.deepEqual(sorted(savedSettings(NEW_PLACEMENT, false, code)), sorted(s), "reads back");
      assert.notEqual(settingsStamp(s), settingsStamp(OPEN), "another seed's stamp");
      const id = seedIdOf(77, s), pasted = readPastedSeedId(id);
      assert.ok(pasted.ok, "pasted " + id);
      if (pasted.ok) { assert.equal(pasted.rows.startingAge, age); assert.deepEqual(sorted(pasted.settings), sorted(s)); }
      // W to Z are the hunt's, its need's, Pot shuffle's and the adult doors' digits beside ZA: their choices read, others refused
      const n = normOptions(code).norm;
      const digit = (k: number, d: string) => validOptions("ZA" + (n.slice(1, k) + d + n.slice(k + 1)));
      for (let k = 45; k < 49; k++) assert.equal(digit(k, "1"), k !== 46, `W-Z digit ${k}`);   // (X, the need, needs the hunt)
      assert.ok(digit(45, "5") && !digit(45, "6") && !digit(47, "2") && !digit(48, "2"), "no other choice");
      // refused: a code ending at the default, a row past ZA, a short or long code
      assert.ok(!validOptions(code.slice(0, -1) + "0"), "ZA ending at Child refused");
      assert.ok(!validOptions(code.slice(0, -1) + "3"), "no fourth choice");
      assert.ok(!validOptions("ZB" + code.slice(2) + "1"), "ZB: a row this version does not know");
      assert.ok(!validOptions(code.slice(0, -1)) && !validOptions(code + "0"), "the length is the group's");
      assert.ok(!readPastedSeedId(id.replace("ZA", "ZB")).ok);
    }
    for (const letter of ["W", "X", "Y", "Z"]) assert.ok(!validOptions(letter + child.slice(1)), letter + " without its digits");
    // older codes read as before
    for (const old of [DEFAULT_CODE, "R2100000010211111111111311111111011121000", "R1001114111211111111111311111111011121000", child]) {
      assert.ok(validOptions(old), old);
      assert.deepEqual(normOptions(old).norm, old);
      assert.ok(!("rando_starting_age" in savedSettings(NEW_PLACEMENT, false, old)), "no age in " + old);
    }
  },
  "Starting age: Adult only with Open Forest and the Door of Time Open or by the song; Random from the seed": (_game, assert) => {
    for (const door of [0, 1, 2]) for (const forest of [0, 1]) {
      const s = { ...OPEN, rando_open_door: door, rando_open_forest: forest, rando_starting_age: 1 };
      const ok = forest === 1 && door !== 0;
      assert.equal(adultAllowed(s), ok, `door ${door} forest ${forest}`);
      assert.equal(startsAdult(9, s), ok);
      assert.equal(startingAgeLine(9, s), ok ? "Starting age — Adult" : "Starting age — Child (Adult is not possible with these settings)");
      for (let seed = 1; seed < 40; seed++) if (!ok) assert.equal(startsAdult(seed, { ...s, rando_starting_age: 2 }), false, "Random gives Child");
    }
    const random = menuOf(OPEN, 2);
    let adults = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const a = startsAdult(seed, random);
      assert.equal(startsAdult(seed, { ...random }), a, "the same seed and settings, the same age");
      assert.equal(startingAgeLine(seed, random), `Starting age — Random (${a ? "Adult" : "Child"})`);
      assert.ok(seedSummary(seed, "x", random).includes(startingAgeLine(seed, random)!));
      const pasted = readPastedSeedId(seedIdOf(seed, random));
      assert.ok(pasted.ok && startsAdult(seed, pasted.settings) === a, "a Seed ID gives the same age");
      if (a) adults++;
    }
    assert.ok(adults > 160 && adults < 240, `about half of Random's seeds start adult (${adults} of 400)`);
    assert.equal(startsAdult(9, OPEN), false, "Child");
    assert.equal(startsAdult(9, menuOf({ ...OPEN, rando_no_logic: 1 }, 1)), true, "No Logic too");
  },
  "Starting age: a changed row under a named preset is told, as every row's": (_game, assert) => {
    const rows: Record<string, unknown> = { ...rowsFromSettings(BASE), preset: 4, startingAge: 0 };
    assert.equal(presetLabel((id) => rows[id], false), "Default");
    rows.startingAge = 1;
    assert.equal(presetLabel((id) => rows[id], false), "Default (changed)");
  },
  "Adult start: a new game turns Link an adult, puts him in the front room and gives the Master Sword once, nothing else":
    async (_game, assert) => {
      const { g, io } = madeUp();
      const a = new AdultStart(io, { seed: "77", sword: true, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Child", "child"), BEFORE / 2);
      assert.equal(g.ages, 0, "not before a moment in play");
      await run(a, g, PLAY("KokiriForest_Child", "child"), BEFORE);
      assert.equal(g.ages, 1, "the switch asked once");
      assert.equal(g.mark, SWITCHED);
      assert.ok(a.busy(), "the pedestal counts no trip now");
      await run(a, g, LOADING, 2);
      await run(a, g, PLAY(ADULT_MARKET, "adult"), 7);
      assert.equal(g.ages, 1);
      assert.ok(g.puts >= 1, "put in the front room");
      assert.deepEqual(g.at, { x: FRONT_ROOM.x, z: FRONT_ROOM.z });
      assert.deepEqual(g.gives.map(([i]) => i), [SWORD_ITEM], "only the Master Sword: no Light Medallion (owner 12-21: Rauru's item comes at the first real trip)");
      assert.ok(g.gives.every(([, k]) => k.startsWith("adultstart:77:")), "keyed grants");
      assert.equal(g.mark, PLACED);
      assert.ok(!a.busy());
      await run(a, g, PLAY("HyruleField_Adult", "adult"), 20);
      assert.equal(g.ages + g.gives.length, 2, "nothing again");
      // a save of it loaded again: nothing
      a.loaded();
      await run(a, g, PLAY("HyruleField_Adult", "adult"), 20);
      assert.equal(g.ages + g.gives.length + g.travels.length, 2);
    },
  // (bug 1035. Seen in a game, 12-25: Try Again there reads as eleven frames of the title out of a load, save.loaded with no
  //  slot, and the save's notes are empty for the rest of the finale, with Link in play in the castle he died in)
  "Adult start: a Try Again in the escape or at Ganon, which empties the notes, is no new game; a real one after it gets its start":
    async (_game, assert) => {
      const TITLE: St = { mode: "title", loading: false, map: null, age: null };
      for (const map of ["CrumblingGanonCastle", "FinalBattleField", "Demo_ShootingLocation_Tapestry_ED"]) for (const age of ["adult", "child"]) {
        const { g, io } = madeUp(PLACED, 1);
        const a = new AdultStart(io, { seed: "77", sword: true, keepDoor: true });
        await run(a, g, PLAY("InsideGanonCastle", "adult"), 3);
        for (let death = 0; death < 2; death++) {
          await run(a, g, LOADING, 1);
          g.mark = 0; a.loaded(); await run(a, g, TITLE, 11 * DT); a.loaded();
          await run(a, g, PLAY(map, age), 40);
        }
        assert.deepEqual([g.ages, g.travels, g.puts, g.gives, g.mark], [0, [], 0, [], 0], `${map}, ${age}: Link stays`);
        assert.ok(!a.busy(), `${map}: nothing under way`);
        // the title, and a new game: its start, whole
        g.swords = 0; g.at = null; a.loaded(); await run(a, g, TITLE, 2); a.loaded();
        await run(a, g, PLAY("KokiriForest_Child", "child"), BEFORE + 2 * DT);
        assert.equal(g.ages, 1, `${map}: the new game's switch, no later than ever`);
        await run(a, g, PLAY("KokiriForest_Adult", "adult"), 6);
        assert.deepEqual(g.travels, [ADULT_MARKET]);
        await run(a, g, PLAY(ADULT_MARKET, "adult"), 7);
        assert.deepEqual([g.mark, g.gives.map(([i]) => i)], [PLACED, [SWORD_ITEM]], `${map}: the new game's start`);
      }
    },
  "Adult start: Link's house, whose door the opening's scene opens, is opened once he is an adult, and only when it is shut":
    async (_game, assert) => {
      const { g, io } = madeUp();
      const a = new AdultStart(io, { seed: "77", sword: true, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Child", "child"), BEFORE / 2);
      assert.equal(g.opened, 0, "the child's own opening is left alone");
      await run(a, g, PLAY("KokiriForest_Child", "child"), BEFORE);
      await run(a, g, LOADING, 2);
      assert.equal(g.opened, 0, "nothing written while a map loads");
      await run(a, g, PLAY(ADULT_MARKET, "adult"), 20);
      assert.deepEqual([g.shut, g.opened], [false, 1], "once");
      a.loaded();
      await run(a, g, PLAY("HyruleField_Adult", "adult"), 20);
      assert.equal(g.opened, 1, "open in the save: nothing more");
      // a save from before this, long past the start; the flags refused at first
      const o = madeUp(PLACED, 1);
      o.g.takes = false;
      const b = new AdultStart(o.io, { seed: "77", sword: true, keepDoor: false });
      await run(b, o.g, PLAY("HyruleField_Adult", "adult"), 5);
      assert.ok(o.g.opened >= 2 && o.g.opened <= 6, `asked about once a second: ${o.g.opened}`);
      o.g.takes = true;
      await run(b, o.g, PLAY("HyruleField_Adult", "adult"), 2);
      assert.equal(o.g.shut, false);
      // Skip the opening on: open from the start, nothing written
      const s = madeUp(); s.g.shut = false;
      const c = new AdultStart(s.io, { seed: "77", sword: true, keepDoor: false });
      await run(c, s.g, PLAY("KokiriForest_Child", "child"), 2);
      await run(c, s.g, PLAY(ADULT_MARKET, "adult"), 20);
      assert.equal(s.g.opened, 0);
    },
  // (the house's logic, Land_Kokiri_House_A_Prefab_5d58: the door opens by its own flag alone; the opening's
  //  "After_Near_End" is a signal it answers with a scene of Saria's and puts out at once, so it never reads up)
  "Adult start: Link's house: the door's flag alone is asked and put up, never the opening's signal, which the game puts out again":
    async (_game, assert) => {
      const up = new Set<string>(), sets: string[] = [];
      const door = houseDoor({
        has: () => true, get: (n: string) => (up.has(n) ? 1 : 0),
        set: (n: string) => { sets.push(n); if (n === "KokiriForest_LinkHouseDoor_Open") up.add(n); return true; },
      });
      const { g, io } = madeUp(PLACED, 1);
      const a = new AdultStart({ ...io, ...door }, { seed: "77", sword: true, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Adult", "adult"), 20);
      assert.deepEqual(sets, ["KokiriForest_LinkHouseDoor_Open"], "one write, once");
      a.loaded();
      await run(a, g, PLAY("KokiriForest_Adult", "adult"), 20);
      assert.equal(sets.length, 1, "nothing more after a load");
      assert.equal(houseDoor({ has: () => false, get: () => 0, set: () => true }).houseShut(), false, "a game without the flag is left alone");
    },
  "Adult start: the sword shuffled gives none; a sword held gives none; elsewhere he travels to the Temple first": async (_game, assert) => {
    {
      const { g, io } = madeUp();
      const a = new AdultStart(io, { seed: "1", sword: false, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Child", "child"), 2);
      await run(a, g, PLAY("KokiriForest_Adult", "adult"), 6);
      assert.deepEqual(g.travels, [ADULT_MARKET], "to the Temple of Time");
      await run(a, g, PLAY(ADULT_MARKET, "adult"), 7);
      assert.deepEqual(g.gives, [], "nothing at all when the sword is shuffled");
    }
    {
      const { g, io } = madeUp(0, 1);
      const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Child", "child"), 2);
      await run(a, g, PLAY(ADULT_MARKET, "adult"), 7);
      assert.deepEqual(g.gives, [], "the sword the game gave is not given twice, and nothing else is given");
    }
  },
  "Adult start: a refused switch is asked again; a save between the switch and the room is given, not moved": async (_game, assert) => {
    {
      const { g, io } = madeUp();
      g.ageAnswer = { done: false, why: "busy" };
      const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: false });
      await run(a, g, PLAY("KokiriForest_Child", "child"), 2);
      assert.equal(g.ages, 1); assert.equal(g.mark, 0);
      await run(a, g, PLAY("KokiriForest_Child", "child"), AGAIN / 2);
      assert.equal(g.ages, 1, "not at once");
      g.ageAnswer = { done: true, why: null };
      await run(a, g, PLAY("KokiriForest_Child", "child"), AGAIN);
      assert.equal(g.ages, 2); assert.equal(g.mark, SWITCHED);
    }
    {
      const { g, io } = madeUp(SWITCHED);
      const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: false });
      await run(a, g, PLAY("HyruleField_Adult", "adult"), 3);
      assert.equal(g.ages + g.puts + g.travels.length, 0);
      assert.deepEqual(g.gives.map(([i]) => i), [SWORD_ITEM]); assert.equal(g.mark, PLACED);
    }
  },
  "Adult start, the door by the song: kept away in the Market until he is first a child outside it": async (_game, assert) => {
    const { g, io } = madeUp();
    const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: true });
    await run(a, g, PLAY("KokiriForest_Child", "child"), 2);
    assert.equal(g.doors, 0, "not outside the Market");
    await run(a, g, PLAY(ADULT_MARKET, "adult"), 7);
    const first = g.doors;
    assert.ok(first >= 5, "taken in the Market, each second");
    await run(a, g, PLAY("HyruleField_Adult", "adult"), 5);
    await run(a, g, PLAY("Market_Child", "child"), 3);
    assert.ok(g.doors > first, "still kept away for the child in the Market");
    assert.equal(g.mark, PLACED);
    await run(a, g, PLAY("HyruleField_Child", "child"), 1);
    assert.equal(g.mark, RETURNED);
    const then = g.doors;
    await run(a, g, PLAY("Market_Child", "child"), 5);
    assert.equal(g.doors, then, "the door follows the song from now");
    // with the door Open nothing is kept
    const o = madeUp();
    const b = new AdultStart(o.io, { seed: "1", sword: true, keepDoor: false });
    await run(b, o.g, PLAY(ADULT_MARKET, "adult"), 9);
    assert.equal(o.g.doors, 0);
  },
  "Adult start, the door by the song: a boss's warp that makes him a child for some seconds does not shut the door (bug 919)": async (_game, assert) => {
    for (const [boss, out] of CHILD_WARPS) {
      const { g, a, ride, after, said } = warpGame(boss, out);
      await ride();
      assert.equal(g.st.age, "child", `${boss}: the warp made him a child`);
      await after(WAIT + 10);
      assert.equal(g.st.age, "adult", `${boss}: an adult again: ${said.join(" | ")}`);
      await run(a, g, PLAY("HyruleField_Adult", "adult"), 5);
      assert.ok(await doorAway(a, g, PLAY(ADULT_MARKET, "adult")), `${boss}: the way to the pedestal is open to the adult`);
      // the pedestal: the child stands behind the door's place, and walks out; from then it follows the song
      assert.ok(await doorAway(a, g, PLAY("Market_Child", "child")), `${boss}: and to the child who comes back from it`);
      await run(a, g, PLAY("HyruleField_Child", "child"), 1);
      assert.ok(!await doorAway(a, g, PLAY("Market_Child", "child")), `${boss}: then the door follows the song`);
    }
  },
  "Adult start, the door by the song: a save already hit by bug 919 is healed, loaded anywhere": async (_game, assert) => {
    for (const map of ["HyruleField_Adult", "FireTemple", ADULT_MARKET]) {
      const { g, io } = madeUp(RETURNED, 1);
      const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: true });
      a.loaded();
      await run(a, g, PLAY(map, "adult"), 8);
      assert.ok(await doorAway(a, g, PLAY(ADULT_MARKET, "adult")), `${map}: the adult gets to the pedestal`);
      assert.ok(await doorAway(a, g, PLAY("Market_Child", "child")), `${map}: the child gets out`);
      assert.equal(g.gives.length + g.ages + g.travels.length + g.puts, 0, "nothing of the start is done again");
    }
    // loaded beside the sword, which he pulls at once: the child is not shut in
    const { g, io } = madeUp(RETURNED, 1);
    const a = new AdultStart(io, { seed: "1", sword: true, keepDoor: true });
    a.loaded();
    await run(a, g, PLAY(ADULT_MARKET, "adult"), BEFORE + 0.2);
    assert.ok(await doorAway(a, g, PLAY("Market_Child", "child")), "a quick pull: the child gets out");
  },
  "Adult start, the door by the song: a save, a load or a death in the warp's seconds as a child (bug 919)": async (_game, assert) => {
    for (const [boss, out] of CHILD_WARPS) {
      // saved and loaded in them: warp.ts forgets the ride, so he stays a child, as a child start's Link: the door is the song's
      const l = warpGame(boss, out);
      await l.ride();
      l.a.loaded(); l.warp.loaded(1);
      await l.after(20);
      assert.equal(l.g.st.age, "child", `${boss}: loaded, he stays a child`);
      assert.ok(!await doorAway(l.a, l.g, PLAY("Market_Child", "child")), `${boss}: no door opened to a child start's Link`);
      // died in them: the scenes and the load end, he is made an adult again, and the way to the pedestal is open
      const d = warpGame(boss, out);
      await d.ride();
      d.g.st = { ...d.g.st, mode: "movie" }; await d.after(5);
      d.g.st = LOADING; await d.after(2);
      d.g.st = PLAY(`${out}_Child`, "child"); await d.after(WAIT + 10);
      assert.equal(d.g.st.age, "adult", `${boss}: an adult again after a death`);
      assert.ok(await doorAway(d.a, d.g, PLAY(ADULT_MARKET, "adult")), `${boss}: the way is open after a death`);
    }
  },
  "Adult start, the door by the song: who has been back in childhood keeps his record with the song, as a child, with the door Open, and through a boss's warp that makes him an adult for some seconds": async (_game, assert) => {
    assert.ok(ADULT_AGAIN > WAIT + 1, "longer than the warp's own age lasts");
    const from = (song: boolean, keepDoor: boolean) => {
      const { g, io } = madeUp(RETURNED, 1);
      g.song = song;
      return { g, a: new AdultStart(io, { seed: "1", sword: true, keepDoor }) };
    };
    const same = async (what: string, { g, a }: ReturnType<typeof from>, plays: [St, number][]) => {
      for (const [st, seconds] of plays) await run(a, g, st, seconds);
      assert.equal(g.mark, RETURNED, `${what}: the record`);
      assert.equal(g.doors, 0, `${what}: the door is not touched`);
    };
    const adult: [St, number][] = [[PLAY("HyruleField_Adult", "adult"), 60], [PLAY(ADULT_MARKET, "adult"), 30]];
    await same("the song held", from(true, true), adult);
    await same("the door Open", from(false, false), adult);
    await same("a child", from(false, true), [[PLAY("HyruleField_Child", "child"), 60], [PLAY("Market_Child", "child"), 30]]);
    // (Phantom Ganon's warp, ridden as a child behind a moved door: an adult until warp.ts has made him a child again; twice)
    const warped: [St, number][] = [[PLAY("SacredForestMeadow_Adult", "adult"), WAIT + 1], [LOADING, 2], [PLAY("SacredForestMeadow_Child", "child"), 5]];
    await same("a child warped", from(false, true), [...warped, ...warped, [PLAY("Market_Child", "child"), 30]]);
    // an answer the game does not give: nothing is written
    const { g, io } = madeUp(RETURNED, 1);
    const a = new AdultStart({ ...io, holdsSong: () => { throw new Error("not now"); } }, { seed: "1", sword: true, keepDoor: true });
    await run(a, g, PLAY("HyruleField_Adult", "adult"), 20);
    assert.equal(g.mark, RETURNED);
  },
  "Pedestal: the adult start's switch is no trip; his first real trip from child to adult is": (_game, assert) => {
    let st: St = PLAY("KokiriForest_Child", "child"), record = false, starting = true;
    const gives: string[] = [];
    const io: PedestalIo = {
      state: () => st, load: () => record, keep: () => { record = true; },
      give: (item) => { gives.push(item); return Promise.resolve("given"); },
      startSwitch: () => starting,
    };
    const p = new Pedestal("1", "Item_Bottle", io);
    const frames = (s: St, n: number) => { st = s; for (let k = 0; k < n; k++) p.step(); };
    frames(PLAY("KokiriForest_Child", "child"), 5);
    frames(LOADING, 5);
    frames(PLAY(ADULT_MARKET, "adult"), 200);
    starting = false;
    frames(PLAY(ADULT_MARKET, "adult"), 200);
    assert.deepEqual(gives, [], "the start's switch gives nothing");
    frames(PLAY("Market_Child", "child"), 5);
    frames(PLAY(ADULT_MARKET, "adult"), 200);
    assert.deepEqual(gives, ["Item_Bottle"], "the first trip gives the pedestal's item");
    frames(PLAY("Market_Child", "child"), 5);
    frames(PLAY(ADULT_MARKET, "adult"), 200);
    assert.deepEqual(gives, ["Item_Bottle"], "once");
  },
  "Pedestal, door closed: after the adult start, the first real trip is the Sage Room's (Rauru's scene), and gives once":
    (_game, assert) => {
      let st: St = PLAY("KokiriForest_Child", "child"), record = false, starting = true;
      const gives: string[] = [];
      const p = new Pedestal("1", "Item_Bottle", {
        state: () => st, load: () => record, keep: () => { record = true; },
        give: (item) => { gives.push(item); return Promise.resolve("given"); },
        startSwitch: () => starting,
      });
      const frames = (s: St, n: number) => { st = s; for (let k = 0; k < n; k++) p.step(); };
      frames(PLAY("KokiriForest_Child", "child"), 5);
      frames(PLAY(ADULT_MARKET, "adult"), 200);
      starting = false;
      frames(PLAY(ADULT_MARKET, "adult"), 200);
      assert.deepEqual(gives, [], "the start's switch is not Rauru's trip");
      frames(PLAY("Market_Child", "child"), 5);
      frames({ mode: "movie", loading: false, map: "SageRoom", age: "adult" }, 200);
      frames(PLAY(ADULT_MARKET, "adult"), 200);
      assert.deepEqual(gives, ["Item_Bottle"], "the first real trip, through the Sage Room, gives once");
    },
} satisfies Tests;
