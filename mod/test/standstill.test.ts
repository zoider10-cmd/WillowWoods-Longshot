// The game stands still for over 90 s with no pause of its own (Longshot's "Pause in background", a PC asleep): bugs 688
// to 690. Longshot 4.3 and nightly 1867 take the first frame after it for the title and empty the mods' save data
// (game-core state.rs mode_of, api storage.rs frame). The fake game has Longshot's own storage, so it empties it here too.
import type { FakeGame, Tests } from "longshot/testing";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";
import { begin, go } from "./rauru.test.ts";
import type { Worker } from "longshot/worker";
import * as jobs from "../src/seedjobs.ts";
import { state } from "longshot/game";
import { granted, held } from "longshot/items";
import { save } from "longshot/storage";
import { putSave } from "../src/saveseed.ts";
import { mayWrite, seedChecked, seedLoaded } from "../src/seedplay.ts";
import type { PlanBuilder } from "../src/plan.ts";
import * as standstill from "../src/standstill.ts";
import { PIECE as HEART_PIECE } from "../src/maxlife.ts";
import { BOSS_ROOMS, warpStepper, type Look } from "../src/warp.ts";
import { MAP_A, plan, setUp, texts } from "./main.test.ts";

type Assert = Parameters<Extract<Tests[string], { run: unknown }>["run"]>[1];
const SEED = 77, MAP = "InsideTheDekuTree_Boss", OTHER = "KokiriForest_Child";
const ID = identityOf(SEED);
/** The game's flag that its title's graph runs. */
const OPENED = "UI_Debug_IsOpenedTitle";
/** One key of every shape, and one that no module knows. */
const RECORDS = {
  seedOf: { seed: ID }, gifts: { seed: ID, v: ["00000000000000a1"] }, heard: { seed: ID, v: ["Stone_1"] },
  heartDebt: { seed: ID, v: 3 }, keyChests: { seed: SEED, ids: ["00000000000000a2"] }, notYetMade: [1, { two: "2" }],
};
type Kept = Record<string, unknown> | null;
const now = (game: FakeGame): Kept => game.storedData("save") as Kept;
const has = (kept: Kept): string[] => Object.keys(RECORDS).filter((k) => JSON.stringify(kept?.[k]) === JSON.stringify(RECORDS[k as keyof typeof RECORDS]));
const ALL = Object.keys(RECORDS);
/** Frames in which Link is there again before the signs have agreed long enough and the records are back. */
const BACK = 150;
/** All the save's records but the time played, which goes on. */
const rest = (kept: Kept): Kept => { const { playSecond: _, ...others } = kept ?? {}; return others; };
const lines = (game: FakeGame): string[] => game.logs.map((l) => l.text).filter((t) => t.startsWith("standstill:"));
const told = (game: FakeGame): number => lines(game).filter((t) => / \d+ records of the save put back/.test(t)).length;

/** The seed's one chest: open in every save played here, so shut in a new game. */
const CHEST = "00000000000000a1", FLAG = `IsTreasureBoxOpen.${BigInt("0x" + CHEST)}`;
const chest = (game: FakeGame, open: boolean): void => { game.setFlag(FLAG, open ? 1 : 0, { kind: "bool" }); };

async function start(game: FakeGame, more: (plan: PlanBuilder) => void = () => {}): Promise<void> {
  game.contentData({
    placements: { TestMapA_Child: [{ id: CHEST, actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
    maps: { TestMapA_Child: "TestMapA" },
  });
  keepSeed(game, SEED, (plan) => { plan.chest("Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs", CHEST, "Item_TestOne", "Item_TestOne"); more(plan); });
  chest(game, true);
  game.seedStorage("save", RECORDS as never, { slot: 0 });
  await game.start(); await game.frames(SAID);
  game.loadSlot(0);
  game.setState({ mode: "loading" }); await game.frames(20);
  game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
  game.enterMap(MAP).setState({ mode: "play" });
  await game.frames(600);   // (ten seconds played, by the fake game's own count)
}
/** `seconds` with no frame, then `titles` frames that read as the title. */
async function still(game: FakeGame, seconds = 95, titles = 1): Promise<void> {
  game.setState({ mode: "title", map: null });
  await game.frames(1, { dt: seconds });
  if (titles > 1) await game.frames(titles - 1);
}
async function play(game: FakeGame, map = MAP, mode: "play" | "movie" = "play", frames = BACK): Promise<void> {
  game.setState({ mode, map });
  await game.frames(frames);
}

/** `start`, and standstill.ts started by this file too, with records in this file's own store (a check has one apart from
 *  the mod's). `count` stands for the game's count of the seconds played: the fake game's never starts again at 0 for a
 *  new game. What is said comes back. */
async function alone(game: FakeGame, count: { now: number | null }): Promise<string[]> {
  const said: string[] = [];
  await start(game);
  standstill.startStandstill([FLAG], () => count.now, (text) => { said.push(text); });
  for (const [key, v] of Object.entries(RECORDS)) putSave(key, v);
  game.saveGame(0); await play(game);
  return said;
}
const mine = (): string[] => ALL.filter((k) => JSON.stringify(save.get(k)) === JSON.stringify(RECORDS[k as keyof typeof RECORDS]));

export default {
  "standstill: 95 s in play or in a scene: every record of the save is there again, and what came after the last save too": {
    fake: true, run: async (game, assert) => {
      await start(game);
      assert.deepEqual(has(now(game)), ALL, "before");
      for (const mode of ["play", "movie"] as const) {
        await play(game, MAP, mode);
        const was = now(game);
        await still(game);
        assert.equal(save.slot(), null, "Longshot emptied it");
        await play(game, MAP, mode);
        assert.deepEqual(rest(now(game)), rest(was), `after a standstill in ${mode}`);
        game.loadSlot(0); await play(game, MAP, mode);
      }
      assert.equal(told(game), 2);
      assert.deepEqual(game.faults, []);
    },
  },
  "standstill: a starting item used up is not given again when the game goes on after it (it is no New Game, bug 1134)": {
    fake: true, run: async (game, assert) => {
      const item = "Item_Hookshot", given = (): number => game.grants.filter((g) => g.item === item).length;
      await start(game, (plan) => { plan.si = [[item, null, 0]]; });
      assert.equal(given(), 1);
      game.setHeld(item, 0).setHeld("Weapon_Range_Hookshot", 0);
      await still(game); await play(game);
      assert.deepEqual([told(game), given()], [1, 1], lines(game).join(" / "));
    },
  },
  "standstill: read as the title for a few frames, or for minutes (a video, in which Link does not update): all there": {
    fake: true, timeout: 7200, run: async (game, assert) => {
      await start(game);
      await game.frames(1200);
      const was = now(game);
      for (const titles of [2, 5, 120, 1200]) {
        await still(game, 95, titles);
        await play(game);
        assert.deepEqual(rest(now(game)), rest(was), `${titles} frames of the title`);
        assert.ok(lines(game).some((t) => t.includes(` ${titles} title frame`)), `said: ${lines(game).join(" | ")}`);
      }
      assert.deepEqual(has(was), ALL);
    },
  },
  "standstill: what is written while Link's first frames are waited for is kept, with what was there": {
    fake: true, run: async (game, assert) => {
      await alone(game, { now: 3600 });
      const tick = (id: string): void => { putSave("ticks", [...((save.get("ticks") as unknown as string[] | null) ?? []), id]); };
      tick("a");
      await still(game); tick("b");
      await game.frames(2); tick("c");
      await play(game);
      assert.deepEqual(save.get("ticks"), ["a", "b", "c"]);
      assert.deepEqual(mine(), ALL);
    },
  },
  "standstill: a module of the seed that starts only after it is told of the save, as of a load": {
    fake: true, run: async (game, assert) => {
      await alone(game, { now: 3600 });
      await still(game); await play(game);
      assert.deepEqual(mine(), ALL);
      const heard: (number | null)[] = [];
      seedLoaded.on((e) => { heard.push(e.slot); });
      assert.deepEqual(heard, [null], "with no slot, as Longshot has it now");
    },
  },
  "video: read as the title for a while with no standstill, ended in the same map, in another, or after 80 s: all there": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const was = now(game);
      for (const [map, dt] of [[MAP, 1 / 60], [OTHER, 1 / 60], [OTHER, 95], [MAP, 80]] as [string, number][]) {
        await play(game, MAP, "movie");
        await still(game, dt, 100);
        await play(game, map, "movie");
        assert.deepEqual(has(now(game)), ALL, `${dt} s, then ${map}`);
        await play(game, map);
        assert.deepEqual(has(now(game)), ALL);
        assert.deepEqual(now(game)?.seedOf, was?.seedOf);
        await play(game);
      }
      assert.equal(told(game), 4);
      assert.deepEqual(game.faults, []);
    },
  },
  "video: the game saves while the title is read: all there, and in that save's file once it saves again": {
    fake: true, run: async (game, assert) => {
      await start(game);
      await play(game, MAP, "movie");
      await still(game, 1 / 60, 20);
      assert.deepEqual(has(now(game)), [], "in memory only: it may be the real title");
      game.saveGame(0); await game.frames(20);
      assert.equal(save.slot(), 0, "a slot, though no save was loaded");
      assert.deepEqual(has(game.storedData("save", 0) as Kept), [], "nor in a save made there: a new game's, for all that is known");
      await play(game, OTHER);
      assert.deepEqual(has(now(game)), ALL);
      game.saveGame(0); await play(game, OTHER);
      assert.deepEqual(has(game.storedData("save", 0) as Kept), ALL, "the file");
      game.loadSlot(0); await play(game, OTHER);
      assert.deepEqual(has(now(game)), ALL, "loaded");
    },
  },
  "video: Gohma's ride as w2d14 had it, 126 s of scene, 28 s read as the title, 320 s of scene; the log says each": {
    fake: true, run: async (game, assert) => {
      const count = { now: 500 }, said = await alone(game, count);
      const pass = async (mode: "movie" | "title", seconds: number): Promise<void> => {
        for (let k = 0; k < seconds; k++) { count.now++; game.setState({ mode, map: mode === "title" ? null : OTHER }); await game.frames(1, { dt: 1 }); }
      };
      await pass("movie", 126); await pass("title", 28); await pass("movie", 320); await pass("title", 28); await pass("movie", 5);
      await play(game, OTHER);
      assert.deepEqual(mine(), ALL);
      assert.ok(said.some((t) => t.includes(`movie for 126 s in ${OTHER}, then title`)), said.join(" | "));
      assert.ok(said.some((t) => t.includes(`movie for 320 s in ${OTHER}, then title`)), said.join(" | "));
    },
  },
  "video: a scene, then a real title and a new game: nothing of the save left comes along": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const count = { now: 3600 }, said = await alone(game, count);
      const cases: [string, () => Promise<unknown>][] = [
        ["a new game", async () => { await still(game, 1 / 60, 60); count.now = 0; }],
        // (back to the title and into the new game's opening before Longshot's 90 s are over: only that reads as the title)
        ["a new game begun before the title is read", async () => { count.now = 60; await play(game, OTHER, "movie"); await still(game, 1 / 60, 60); count.now = 61; }],
        ["the same, then a standstill the count takes in", async () => { count.now = 60; await play(game, OTHER, "movie"); await still(game, 3600, 60); count.now = 3700; }],
        ["the game's own title seen, whatever the count says", async () => { await still(game, 1 / 60, 30); game.setFlag(OPENED, 1, { kind: "bool" }); await game.frames(30); game.setFlag(OPENED, 0, { kind: "bool" }); }],
        ["the chests open before shut, whatever the count says", async () => { await still(game, 1 / 60, 30); chest(game, false); }],
        ["no chest open to know the save by", async () => { chest(game, false); await play(game); await play(game, MAP, "movie"); await still(game, 1 / 60, 30); }],
        ["a title out of a load", async () => { game.setState({ mode: "loading" }); await game.frames(5); await still(game, 1 / 60, 60); }],
      ];
      for (const map of [MAP, OTHER]) for (const [what, go] of cases) {
        count.now = 3600; chest(game, true); await play(game);
        assert.deepEqual(mine(), ALL, `before: ${what}`);
        await play(game, MAP, "movie");
        await go(); await play(game, map);
        assert.deepEqual(mine(), [], `${what}, in ${map}`);
        assert.ok(said.some((t) => /not (put back|held)/.test(t)), `${what}: said: ${said.join(" | ")}`);
        assert.ok(said.some((t) => /no save loaded: \d+ s played, title flag .*, \d of 1 chests open/.test(t)), `a new game's signs: ${said.join(" | ")}`);
        said.length = 0;
        game.loadSlot(0); await play(game);
      }
    },
  },
  // (seen in the game 2026-12-24: at a new game's first playable frame the count is 157 with the whole opening watched, 4 with
  //  it skipped. So a young save's count need not fall, and the chests have to tell)
  "video: a save of 100 s of play, one chest open, then a new game whose count is 157 after its opening: nothing goes back, and the log says why": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const count = { now: 100 }, said = await alone(game, count), hold: boolean[] = [];
      for (const out of ["movie", "play"] as const) for (const mode of ["play", "movie"] as const) for (const late of [0, 30]) {
        const what = `the title out of ${out}, the new game in ${mode}, its chests read ${late} frames late`;
        count.now = 100; chest(game, true); await play(game); await play(game, MAP, out);
        assert.deepEqual(mine(), ALL, `before: ${what}`);
        said.length = 0;
        await still(game, out === "play" ? 95 : 1 / 60, 300);
        assert.ok(said.some((t) => t.includes("records held, 100 s played, 1 chests open")), `held: ${said.join(" | ")}`);
        count.now = 157; if (!late) chest(game, false);
        await play(game, OTHER, mode, 1 + late); hold.push(mayWrite());
        chest(game, false); await play(game, OTHER, mode);
        assert.deepEqual(mine(), [], what);
        assert.ok(said.some((t) => /records not put back: 1 of its 1 open chests shut: a new game/.test(t)), `${what}: said: ${said.join(" | ")}`);
        assert.equal(mayWrite(), true, "and the new game is played");
        game.loadSlot(0); await play(game);
      }
      assert.deepEqual(hold, [true, false, true, false, true, false, true, false], "with the chests shut from the start, held back for no frame");
      assert.deepEqual(game.faults, []);
    },
  },
  "video: a new game's own opening, over 90 s of it with Link not there: nothing is held, held back or put back": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const count = { now: 3600 }, said = await alone(game, count);
      game.setState({ mode: "paused" }); await game.frames(10);   // (the title by the menu)
      await still(game, 1 / 60, 120);
      count.now = 0; chest(game, false); said.length = 0;
      const heard: string[] = [], free: boolean[] = [];
      seedChecked.on((e) => { heard.push(e.id.split("/").pop()!); });
      const look = async (mode: "play" | "movie" | "title", seconds: number, id: string) => {
        game.setState({ mode, map: mode === "title" ? null : OTHER });
        game.checkPlace(id, { map: OTHER }); await game.frames(3);
        free.push(mayWrite());
        assert.deepEqual(heard.at(-1), id, `heard at once, in ${mode}`);
        for (let k = 0; k < seconds; k++) { count.now++; await game.frames(10, { dt: 0.1 }); free.push(mayWrite()); }
      };
      await look("movie", 90, "00000000000000e1");
      await look("title", 40, "00000000000000e2");   // (as Longshot reads a scene in which Link has not moved for 90 s)
      await look("movie", 27, "00000000000000e3");
      await look("play", 10, "00000000000000e4");
      assert.equal(count.now, 167);
      assert.ok(free.every((x) => x), "never held back");
      assert.deepEqual(heard.length, 4);
      assert.ok(said.some((t) => t.includes("the save's records are not held: whose they are is not known")), said.join(" | "));
      assert.ok(!said.some((t) => / records held|put back/.test(t)), said.join(" | "));
      assert.deepEqual(game.faults, []);
    },
  },
  "video: the copy is dropped at once when the title flag turns on or the count falls": {
    fake: true, run: async (game, assert) => {
      const count = { now: 3600 }, said = await alone(game, count);
      for (const go of [() => { game.setFlag(OPENED, 1, { kind: "bool" }); }, () => { count.now = 5; }]) {
        await play(game, MAP, "movie"); await still(game, 1 / 60, 30);
        said.length = 0;
        go(); await game.frames(2);
        assert.ok(said.some((t) => t.includes("not put back")), `said on the title: ${said.join(" | ")}`);
        game.setFlag(OPENED, 0, { kind: "bool" }); count.now = 3700;
        await game.frames(2); await play(game);
        assert.deepEqual(mine(), [], "nor when the signs agree again");
        count.now = 3600; game.loadSlot(0); await play(game);
      }
    },
  },
  "video: records written while the title was read join those before it: lists whole, nothing written over": (_game, assert) => {
    const joined = standstill.joined;
    const of = (o: Record<string, unknown>): [string, unknown][] => Object.entries(o);
    const mark = { seed: "7|a", id: "X" }, other = { seed: "8|a" };
    assert.deepEqual(joined(of({ seedOf: mark, gifts: { seed: "7|a", v: ["a", "b"] }, heartDebt: { seed: "7|a", v: 3 }, x: 1 }),
      of({ seedOf: { seed: "7|a" }, gifts: { seed: "7|a", v: ["b", "c"] }, heartDebt: { seed: "7|a", v: 1 }, y: 2 })),
    of({ seedOf: mark, gifts: { seed: "7|a", v: ["a", "b", "c"] }, heartDebt: { seed: "7|a", v: 3 }, x: 1, y: 2 }));
    // (two are kept as text: the pick-ups waiting to be paid, the pots done; and the merged branches' own records)
    const text = (v: unknown): string => JSON.stringify(v), row = (name: string) => ({ name, item: "Item_Bow", source: "" });
    assert.deepEqual(joined(of({ waitingPickups: text({ seed: "7", rows: [row("a")] }), potsDone: text({ seed: "7", ids: ["1", "2"] }), pickupNames: "zed" }),
      of({ waitingPickups: text({ seed: "7", rows: [row("a"), row("b")] }), potsDone: text({ seed: "7", ids: ["2", "3"] }), pickupNames: "obj" })),
    of({ waitingPickups: text({ seed: "7", rows: [row("a"), row("b")] }), potsDone: text({ seed: "7", ids: ["1", "2", "3"] }), pickupNames: "zed" }));
    assert.deepEqual(joined(of({ potsDone: text({ seed: "8", ids: ["1"] }) }), of({ potsDone: text({ seed: "7", ids: ["3"] }) })), of({ potsDone: text({ seed: "8", ids: ["1"] }) }));
    assert.deepEqual(joined(of({ playSecond: 900, upgradesOpened: { seed: "7|a", v: ["a"] }, wornGear: { seed: "7|a", v: { age: "child", child: { weapon: "x" }, adult: {} } } }),
      of({ playSecond: 3, upgradesOpened: { seed: "7|a", v: ["b"] }, wornGear: { seed: "7|a", v: { age: "adult", child: {}, adult: { weapon: "y" } } } })),
    of({ playSecond: 900, upgradesOpened: { seed: "7|a", v: ["a", "b"] }, wornGear: { seed: "7|a", v: { age: "child", child: { weapon: "x" }, adult: { weapon: "y" } } } }));
    // (one seed under two stamps: a mod update added a setting, so the save's mark has the settings' hash from before, and
    //  what was written while the title was read has the one of now. The number and the plan's hash are the same)
    const before = "7|p82-aaaaaaaa+0a1b2c3d", since = "7|p82-bbbbbbbb+0a1b2c3d", elsewhere = "7|p82-bbbbbbbb+4e5f6071";
    assert.deepEqual(joined(of({ seedOf: { seed: before }, gifts: { seed: before, v: ["a"] } }), of({ seedOf: { seed: since }, gifts: { seed: since, v: ["b"] }, y: 1 })),
      of({ seedOf: { seed: before }, gifts: { seed: before, v: ["a", "b"] }, y: 1 }));
    assert.deepEqual(joined(of({ seedOf: { seed: before }, gifts: { seed: before, v: ["a"] } }), of({ seedOf: { seed: elsewhere }, gifts: { seed: elsewhere, v: ["b"] }, y: 1 })),
      of({ seedOf: { seed: before }, gifts: { seed: before, v: ["a"] } }), "the same number with other items is another seed");
    // (a save of another seed, or of none: what this seed's modules took for a new game's is not its own)
    for (const was of [{ seedOf: other, gifts: { seed: "8|a", v: ["a"] } }, { gifts: ["a"] }]) {
      assert.deepEqual(joined(of(was), of({ seedOf: mark, gifts: { seed: "7|a", v: ["c"] }, y: 1 })), of(was));
    }
    assert.deepEqual(joined(of({ gifts: { seed: "8|a", v: ["a"] } }), of({ gifts: { seed: "7|a", v: ["c"] } })), of({ gifts: { seed: "8|a", v: ["a"] } }));
  },
  // (bug 912's list, leftgifts.ts: Longshot forgot the slot and with it the keys, so asked again there it came twice)
  "standstill: the note of a gift that came, in the save read before it: it is not given again, whatever is saved and loaded after": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await start(game);
      const KEY = "pedestal:77", ITEM = "Item_Boomerang", note = { giftsOnWay: { seed: ID, v: [{ key: KEY, item: ITEM }] } };
      let came = 0;
      granted.on((e) => { if (e.item === ITEM && e.mod) came++; });
      game.seedStorage("save", { ...now(game), ...note } as never, { slot: 1 });
      game.loadSlot(1); await play(game);
      assert.equal(came, 1, "asked for after the load, as it never came");
      game.saveGame(1); await game.frames(5);
      game.seedStorage("save", { ...now(game), ...note } as never, { slot: 1 });   // (a save made in the moment it came)
      game.loadSlot(0); await play(game); game.loadSlot(1); await play(game, MAP, "play", 20);
      assert.ok(JSON.stringify(now(game)).includes(KEY), "its note is in the save");
      await still(game); await play(game, MAP, "play", 400);
      assert.equal(told(game), 1, lines(game).join(" | "));
      assert.equal(save.slot(), null);
      assert.equal(came, 1, "with no slot");
      game.saveGame(1); await play(game, MAP, "play", 400);
      assert.equal(came, 1, "saved");
      game.loadSlot(1); await play(game, MAP, "play", 400);
      assert.equal(came, 1, "loaded");
      assert.deepEqual(game.faults, []);
    },
  },
  "standstill: twice in a row, one frame of play between": {
    fake: true, run: async (game, assert) => {
      await start(game);
      const was = now(game);
      await still(game); await play(game, MAP, "play", 1);
      await still(game, 200); await play(game);
      assert.deepEqual(rest(now(game)), rest(was));
      assert.deepEqual(has(was), ALL);
    },
  },
  "standstill: the records go back only once the signs have agreed for two seconds, and never when they stop agreeing": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const count = { now: 3600 as number | null }, said = await alone(game, count);
      const heard: string[] = [], loads: string[][] = [];
      seedChecked.on((e) => { heard.push(e.id); });
      seedLoaded.on(() => { loads.push(mine()); });
      for (const [mode, place] of [["play", "00000000000000b1"], ["movie", "00000000000000b2"]] as const) {
        await still(game); loads.length = heard.length = 0;
        await play(game, MAP, mode, 90);
        assert.deepEqual(mine(), [], `${mode}: a second and a half`);
        assert.equal(mayWrite(), false, "nothing is given, taken or set meanwhile");
        game.checkPlace(place, { map: MAP }); await game.frames(2);
        assert.deepEqual(heard, [], "nor heard yet");
        await play(game, MAP, mode, 60);
        assert.deepEqual(mine(), ALL, `${mode}: two seconds`);
        assert.equal(mayWrite(), true);
        assert.deepEqual(heard.map((id) => id.split("/").pop()), [place], `${mode}: what happened meanwhile, once`);
        assert.deepEqual(loads.at(-1), ALL, "and the modules read the save again, before it");
        await play(game);
      }
      // (a title and a new game whose first frames still show the game before's: its count, its chests)
      for (const [what, go, undo] of [
        ["the count falls", () => { count.now = 1; }, () => { count.now = 3600; }],
        ["the chests shut", () => { chest(game, false); }, () => { chest(game, true); }],
        ["the count can't be read", () => { count.now = null; }, () => { count.now = 3600; }],
        ["the title's flag comes on", () => { game.setFlag(OPENED, 1, { kind: "bool" }); }, () => { game.setFlag(OPENED, 0, { kind: "bool" }); }],
      ] as const) for (const mode of ["play", "movie"] as const) {
        await play(game, MAP, "movie"); await still(game, 1 / 60, 60);
        await play(game, OTHER, mode, 70);
        said.length = 0;
        go(); await play(game, OTHER, mode);
        assert.deepEqual(mine(), [], `${what}, in ${mode}`);
        assert.ok(said.some((t) => t.includes("not put back")), `${what}: said: ${said.join(" | ")}`);
        assert.equal(mayWrite(), true, "the new game is played");
        undo(); await play(game);
        assert.deepEqual(mine(), [], `${what}, then not: the copy is gone`);
        game.loadSlot(0); await play(game);
        assert.deepEqual(mine(), ALL);
      }
      // (another save loaded in those two seconds: its own)
      await still(game); await play(game, MAP, "play", 30);
      game.loadSlot(0); await play(game, MAP, "play", 2);
      assert.equal(mayWrite(), true);
      assert.deepEqual(mine(), ALL);
      assert.deepEqual(game.faults, []);
    },
  },
  "standstill: a record written since the last save, by the mod itself, is kept": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, 1, { rando_starting_age: 1 });
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("adult start: a new game: Link turned")), 600);
      await go(game, "Market_Adult", "adult", 60);
      await game.waitFor(() => (now(game)?.adultStart as { v?: number } | undefined)?.v === 2, 12000);
      chest(game, true);
      await go(game, "Market_Child", "child", 200);
      const was = now(game), turned = () => game.logs.filter((l) => l.text.startsWith("adult start: a new game")).length;
      const before = turned();   // (more than one: the fake game refuses the switch first)
      await still(game);
      await play(game, "Market_Child", "play", 1200);
      assert.equal(turned(), before, "no new game: Link stays a child where he is");
      assert.deepEqual(now(game)?.adultStart, was?.adultStart);
      assert.deepEqual(now(game)?.seedOf, was?.seedOf);
    },
  },
  "standstill: a real title after it, then a new game in the same map: nothing of the save left comes along": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const count = { now: 3600 as number | null };
      const said = await alone(game, count);
      // ([the seconds played on the save left, the title's frames, the new game's seconds as Link first moves]: a new
      //  game's can't be more than have passed: a long opening's, a young save's. Where they are more, the chests tell: the test of a count of 157)
      for (const [old, titles, fresh] of [[3600, 2, 0], [3600, 300, 0], [3600, 300, 2], [20, 1500, 24], [3600, 1, 3599], [1, 1, 1], [null, 1, null]]) {
        const what = `${old} s played, ${titles} frames of the title, then ${fresh} s`;
        count.now = old; await play(game);
        assert.deepEqual(mine(), ALL, `before: ${what}`);
        await still(game, 95, titles!);
        count.now = fresh; await play(game);
        assert.deepEqual(mine(), [], what);
        assert.ok(said.slice(-2).join().includes("not put back"), `${what}: said: ${said.slice(-2).join(" | ")}`);
        game.loadSlot(0); await play(game);
      }
    },
  },
  "standstill: played on after it, then the title by the menu and a new game: nothing of the save left comes along": {
    fake: true, run: async (game, assert) => {
      await start(game);
      // (played on after a standstill, then the title and a new game)
      await still(game); await play(game);
      assert.deepEqual(has(now(game)), ALL);
      game.setState({ mode: "paused" }); await game.frames(10);
      await still(game, 1 / 60, 300); await play(game);
      assert.deepEqual(has(now(game)), [], "the title by the menu, then a new game");
      assert.equal(told(game), 1);
    },
  },
  "standstill: one frame of the title, then a save's own data: not written over": {
    fake: true, run: async (game, assert) => {
      await start(game);
      game.seedStorage("save", { seedOf: { seed: ID }, heartDebt: { seed: ID, v: 1 } } as never, { slot: 1 });
      await still(game); game.loadSlot(1); await play(game);
      assert.deepEqual((now(game)?.heartDebt as { v: number }).v, 1, "the save loaded");
      assert.equal(now(game)?.notYetMade, undefined);
      assert.equal(told(game), 0);
    },
  },
  "standstill: under the pause menu, after another pause, at the title: nothing is done; in a map's load: the records go back": {
    fake: true, run: async (game, assert) => {
      await start(game);
      // (Longshot's own reading, not one set here: the pause menu's pause is what keeps it from saying title)
      for (const menu of [true, false]) {
        game.setGamePaused(menu).setState({ mode: "paused" }); await game.frames(5);
        await game.frames(1, { dt: 95 });
        assert.equal(state().mode, menu ? "paused" : "title", `the game's pause ${menu ? "on" : "off"}`);
        await game.frames(5);
        game.setGamePaused(false); await play(game);
        assert.deepEqual(has(now(game)), menu ? ALL : [], `the game's pause ${menu ? "on" : "off"}`);
        game.loadSlot(0); await play(game);
      }
      game.setState({ mode: "paused" }); await game.frames(5);
      await still(game); await play(game);
      assert.deepEqual(has(now(game)), [], "the title after a pause: a player's own way to it");
      assert.ok(lines(game).some((t) => t.includes("out of paused") && t.includes("not held")), `said: ${lines(game).join(" | ")}`);
      game.loadSlot(0); await play(game);
      game.setState({ mode: "loading" }); await game.frames(5);
      await still(game); await play(game);
      // (none was read in it: a map's own load, bug 927. Until 2026-12-25 this check wanted none back, "whose data comes is
      //  not known": a save that comes is told, and has its own, loadagain.test.ts)
      assert.deepEqual(has(now(game)), ALL, "a load that stood still, the signs those of the same game");
      assert.equal(told(game), 1);
      game.loadSlot(0); await play(game);
      game.toTitle(); await game.frames(30);
      await still(game); await play(game);
      assert.deepEqual(has(now(game)), [], "the title");
      assert.equal(told(game), 1);
      assert.deepEqual(game.faults, []);
    },
  },
  "standstill: 95 s with no frame while a seed is made, twice: the seed is made": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      setUp(game, 41);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => texts(game, "play held: the seed is being made").length > 0, 600);
      await game.frames(1, { dt: 95 });
      await game.frames(1, { dt: 200 });
      await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 3000);
      assert.deepEqual(texts(game, "no seed:"), []);
      assert.equal(plan(game)?.seed, 41);
    },
  },
  "standstill: a worker's answer that waits through one is taken; a worker silent for a minute of frames is given up": {
    // (a test's own time.after is not called while it waits for frames: Longshot's timers made here, time.rs timers_step)
    fake: true, run: async (_game, assert) => {
      let clock = 0, live = 0, answer: ((m: unknown) => void) | null = null;
      const timers = new Set<{ due: number; period: number; fn: () => void }>();
      const add = (s: number, period: number, fn: () => void) => { const t = { due: clock + s, period, fn }; timers.add(t); return { off: () => { timers.delete(t); } }; };
      const T = { after: (s: number, fn: () => void) => add(s, 0, fn), every: (s: number, fn: () => void) => add(s, s, fn) };
      // (without `patient`, ask's own timer was time.after)
      const patient = (jobs as { patient?: typeof jobs.patient }).patient;
      const wait = (s: number, fn: () => void) => (patient ? patient(s, fn, T as never) : T.after(s, fn));
      const frames = async (n: number, dt: number, message?: unknown): Promise<void> => {
        for (let k = 0; k < n; k++) {
          clock += dt;
          for (const t of [...timers]) if (t.due <= clock) {
            if (t.period) t.due = t.due + t.period <= clock ? clock + t.period : t.due + t.period; else timers.delete(t);
            t.fn();
          }
          await Promise.resolve();
          if (message) answer?.(message);   // (the workers' messages come at the frame's end, after the timers)
          await Promise.resolve();
        }
      };
      const sub = () => { live++; return { off: () => { live--; } }; };
      const w = { message: { on: (fn: (m: unknown) => void) => { answer = fn; return sub(); } }, error: { on: sub }, post() {} } as unknown as Worker;
      let got: Record<string, unknown> | null = null;
      const send = () => { got = null; void jobs.ask(w, {}, wait).then((r) => { got = r; }); };
      for (const before of [0.5, 30, 59.9]) {
        send();
        await frames(Math.round(before * 10), 0.1);
        await frames(1, 95, { made: before });
        assert.deepEqual(got, { made: before }, `${before} s, then a standstill`);
        assert.equal(timers.size, 0);
      }
      send();
      await frames(590, 0.1);
      assert.equal(got, null, "59 s");
      await frames(20, 0.1);
      assert.match(String((got as unknown as { error: string } | null)?.error), /timed out/);
      assert.equal(live + timers.size, 0, "nothing listens on");
    },
  },
  // (not a standstill: play waits with a text open, which Longshot calls a scene, and there `remove` takes nothing)
  "standstill: a get-item text left open for 95 s: the game's own item is still taken back, the seed's given once; one never seen: given all the same": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      const NEVER = "00000000000000b3", PIECE = "00000000000000b2", ITEM = "Item_GlassTruth", KEY = `swap:${SEED}:${PIECE}`;
      keepSeed(game, SEED, (b) => { b.dp = { s: [], k: [], l: [], c: [], w: [PIECE, NEVER].map((id) => [id, 0, b.item(ITEM), "InsideTheDekuTree", [0, 0, 0]]) } as never; });
      game.seedStorage("save", { seedOf: { seed: ID } } as never, { slot: 0 });
      await game.start(); await game.frames(SAID);
      game.loadSlot(0);
      game.setState({ mode: "loading" }); await game.frames(20);
      game.setPlayer({ life: 12, maxLife: 12, position: { x: 0, y: 0, z: 0 } });
      game.setHeld(HEART_PIECE, 0);
      game.enterMap(MAP).setState({ mode: "play" });
      await game.frames(300);
      game.checkPlace(PIECE, { map: MAP }); game.setHeld(HEART_PIECE, 1);
      const said = () => game.logs.map((l) => l.text).filter((t) => t.startsWith("swaps:")).join(" / ");
      const paid = () => (now(game)?.swapsPaid as { v?: string[] } | undefined)?.v ?? [];
      const given = () => game.grants.filter((g) => g.key === KEY).length;
      await game.frames(3);
      game.setState({ mode: "movie" }); await game.frames(95 * 60);
      assert.equal(given(), 0, `under the text: ${said()}`);
      assert.deepEqual(paid(), [], "not marked paid");
      game.setState({ mode: "play" }); await game.frames(120);
      assert.equal(held(HEART_PIECE), 0, `the game's piece: ${said()}`);
      assert.equal(given(), 1);
      assert.deepEqual(paid(), [PIECE]);
      game.checkPlace(NEVER, { map: MAP }); await game.frames(88 * 60);
      assert.deepEqual(paid(), [PIECE], "waited for");
      await game.frames(4 * 60);
      assert.deepEqual(paid(), [PIECE, NEVER], "the last resort, after 90 s of play");
    },
  },
  ...Object.fromEntries([30, 60, 120, 240].map((fps) => [`title word: it comes as long after the start, and after a later title's, at ${fps} frames a second`, {
    fake: true, timeout: 60000, run: async (game: FakeGame, assert: Assert) => {
      const there = () => game.ui.findAll({ kind: "Image" }).some((n) => n.surface === "hud");
      const comes = async (most: number): Promise<number> => {
        for (let n = 0; n < most * fps; n += fps / 10) { if (there()) return n / fps; await game.frames(fps / 10, { dt: 1 / fps }); }
        return most;
      };
      await game.start();
      const first = await comes(60);
      assert.ok(first > 26.4 && first < 27.2, `${first} s after the start`);
      game.enterMap(OTHER); await game.frames(30, { dt: 1 / fps });
      assert.equal(there(), false);
      game.toTitle();
      const later = await comes(60);
      assert.ok(later > 14.8 && later < 15.6, `${later} s into a later title`);
    },
  }])),
  "warp: 100 s in a menu is not the minute a ride has to get there; a minute of play is": async (game, assert) => {
    const calls: string[] = [], said: string[] = [];
    let l = {} as Look;
    const at = (map: string, mode: string, o: Partial<Look> = {}): void => { l = { now: 0, mode, loading: false, map, age: "child", at: null, alive: true, ...o }; };
    const run = async (n: number): Promise<void> => { for (let k = 0; k < n; k++) { step(0.5); await game.frames(1); } };
    let step = (_dt: number): void => {};
    const ride = async (): Promise<void> => {
      calls.length = said.length = 0;
      step = warpStepper({ dm: [], bm: [] }, {
        look: (now) => ({ ...l, now }), travel: async (map) => { calls.push(map); return { done: true, why: null }; },
        setAge: async () => ({ done: true, why: null }), setPosition: () => { calls.push("put"); return true; },
        dests: () => [{ child: "SacredForestMeadow_Child", adult: "SacredForestMeadow_Adult" }], say: (t) => said.push(t), tell: () => {},
      });
      const [x, y, z] = BOSS_ROOMS.ForestTemple!;
      at("ForestTemple", "play", { at: { x, y, z } }); await run(2);
      at("ForestTemple", "movie", { at: { x, y, z } }); await run(2);
      at("ForestTemple", "loading", { loading: true }); await run(1);
      at("KokiriForest_Adult", "play", { age: "adult" }); await run(10);
      assert.deepEqual(calls, ["SacredForestMeadow_Child"], said.join(" | "));
    };
    await ride();
    at("SacredForestMeadow_Child", "play"); await run(4);
    at("SacredForestMeadow_Child", "paused"); await run(200);
    at("SacredForestMeadow_Child", "play"); await run(14);
    assert.deepEqual(calls, ["SacredForestMeadow_Child", "put"], said.join(" | "));
    await ride();
    await run(130);
    assert.ok(said.some((t) => /did not get there/.test(t)), said.join(" | "));
    at("SacredForestMeadow_Child", "play"); await run(14);
    assert.deepEqual(calls, ["SacredForestMeadow_Child"], "given up");
  },
} satisfies Tests;
