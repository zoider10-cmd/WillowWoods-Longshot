// The sword pull's way back (src/swordpull.ts putBackStep): Link put at the sword after Longshot's age switch, frame by
// frame over the states the game goes through. Its own file, so branches that change test/main.test.ts merge with it.
import type { Tests } from "longshot/testing";
import { Loads, PUT_BACK_MOST, putBackFor, SwordPull, putBackStep, type PutBack, type SwordGame } from "../src/swordpull.ts";

const DT = 1 / 30;
type St = { mode: string; loading: boolean; map: string | null; slotLoaded?: boolean };
const LOAD: St = { mode: "loading", loading: true, map: null };
/** A save file read (save.loaded with a slot): the load's first frame. */
const SLOT_READ: St = { ...LOAD, slotLoaded: true };
/** Longshot reads "title" only once Link has not been updated for 90 s (game-core state.rs IN_MAP_NS): "paused" before. */
const TITLE_AFTER = 90;
const PLAY: St = { mode: "play", loading: false, map: "Market_Adult_Field" };
const PAUSE: St = { mode: "paused", loading: false, map: "Market_Adult_Field" };
const TITLE: St = { mode: "title", loading: false, map: null };
const ELSEWHERE: St = { mode: "play", loading: false, map: "HyruleField_Adult" };

/** Runs `seconds` of frames in `st`; the first answer that is not "wait", or "wait". */
function run(pb: PutBack, st: St, seconds: number): string {
  for (let t = 0; t < seconds; t += DT) {
    const r = putBackStep(pb, DT, st);
    if (r !== "wait") return r;
  }
  return "wait";
}

/** `seconds` out of play as the game reports it after a quit: "paused" for up to TITLE_AFTER seconds, then "title". */
function quit(pb: PutBack, seconds: number): string {
  const r = run(pb, PAUSE, Math.min(seconds, TITLE_AFTER));
  return r !== "wait" || seconds <= TITLE_AFTER ? r : run(pb, TITLE, seconds - TITLE_AFTER);
}

export default {
  "Closed door: only a fresh press after story completion can trigger travel": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("Market_Child", { age: "child" });
      game.setPlayer({ position: { x: 136.8, y: 106.4, z: -34 } });
      let step = "Step06", count = 0;
      const st = { mode: "play", age: "child", loading: false, map: "Market_Child" };
      const pull = new SwordPull({state: () => st, storyStep: () => step, travel: async () => {
        count++;
        return {done:true, why:null};
      }});
      const tick = async (a: boolean) => {
        game.input.setPad({ buttons: { a } });
        await game.frames(1);
        pull.step({dt:1.1});
      };
      await tick(true);
      await tick(true);
      step = "Complete";
      await tick(true);
      assert.equal(count, 0, "first pull belongs to the story");
      st.age = "adult"; st.map = "Market_Adult";
      await tick(false); await tick(true); await tick(false);
      assert.equal(count, 1);
    },
  },
  "sword: native travel only for unanswered presses, never a second switch": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("Market_Child", { age: "child" });
      game.setPlayer({ position: { x: 136.8, y: 106.4, z: -34 } });
      let count = 0;
      const st = { mode: "play", age: "child", loading: false, map: "Market_Child" };
      const pull = new SwordPull({ state: () => st, travel: async () => {
        count++;
        return { done: count === 2, why: count === 1 ? "busy" : null };
      } });
      const tick = async (a: boolean, dt = DT) => {
        game.input.setPad({ buttons: { a } });
        await game.frames(1);
        pull.step({ dt });
      };
      await tick(true);
      st.mode = "movie";
      await tick(false);
      st.mode = "play";
      await tick(false, 2);
      await tick(true);
      pull.loads.onLoaded({ slot: 1 });
      await tick(false, 2);
      assert.equal(count, 0, "no request after a scene or save load");
      assert.equal(pull.putBack, null, "no debug age switch after a load");
      await tick(true);
      await tick(true, 1.1);
      await tick(true, 2);
      assert.equal(count, 1, "one request even when held");
      assert.equal(pull.putBack, null, "a refusal never triggers the debug switch");
      await tick(false);
      st.age = "adult";
      st.map = "Market_Adult";
      await tick(true);
      await tick(false, 1.1);
      await tick(true);
      await tick(false, 2);
      assert.equal(count, 2, "allow the reverse trip but ignore repeated presses after acceptance");
      assert.equal(pull.putBack, null, "the scene handles arrival");
    },
  },
  "sword: settled in play after the switch, Link is put back": (_game, assert) => {
    const pb = putBackFor("adult");
    assert.equal(run(pb, LOAD, 2), "wait", "loading");
    assert.equal(run(pb, PLAY, 10), "put");
  },

  "sword: pauses after the trip hold the settle clock, they do not run out the minute (2026-12-11 logs)": (_game, assert) => {
    const pb = putBackFor("adult");
    run(pb, LOAD, 2);
    let r = "wait";
    for (let i = 0; i < 20 && r === "wait"; i++) {   // (3 s of play, then 4 s in the pause menu, over and over)
      r = run(pb, PLAY, 3);
      if (r === "wait") r = run(pb, PAUSE, 4);
    }
    assert.equal(r, "put", "6 s of play in all, in pieces: put back (it gave up after the minute, the clock set back by each pause)");
    const long = putBackFor("child");
    run(long, LOAD, 2);
    assert.equal(run(long, { ...PAUSE, map: "Market_Child_Field" }, 80), "wait", "80 s paused: still waiting");
    assert.equal(run(long, { ...PLAY, map: "Market_Child_Field" }, 10), "put");
  },

  "sword: another map in play still sets the settle clock back, and the limits hold": (_game, assert) => {
    const pb = putBackFor("adult");
    run(pb, LOAD, 2);
    let r = "wait";
    for (let i = 0; i < 30 && r === "wait"; i++) { r = run(pb, PLAY, 3); if (r === "wait") r = run(pb, ELSEWHERE, 1); }
    assert.equal(r, "give up", `the Market left again and again: given up after ${PUT_BACK_MOST} s`);
    const stuck = putBackFor("adult");
    run(stuck, LOAD, 2);
    assert.equal(quit(stuck, 600), "drop", "out of play past 90 s reads as the title: dropped");
  },
  "sword: a quit to the title drops the way back, so another save's Market is left alone (verified-14, case F)": (_game, assert) => {
    const pb = putBackFor("adult");
    run(pb, LOAD, 2);
    assert.equal(run(pb, PLAY, 3), "wait");
    assert.equal(quit(pb, 300), "drop", "five minutes out (paused 90 s, then the title): dropped (it was held, then put in the next save)");
    const movie = putBackFor("adult");
    run(movie, LOAD, 2);
    assert.equal(run(movie, { ...PAUSE, mode: "movie" }, 30), "wait", "a scene after the trip: still held");
    assert.equal(run(movie, PLAY, 10), "put");
  },
  "sword: a quick quit and another save loaded drop the way back, before the title is ever read (verified-14, case F2)": (_game, assert) => {
    const pb = putBackFor("adult");
    run(pb, LOAD, 2);
    assert.equal(run(pb, PLAY, 3), "wait");
    assert.equal(quit(pb, 40), "wait", "40 s out reads paused, never title");
    let r: string = putBackStep(pb, DT, SLOT_READ);   // (another save, its Link in the Market as an adult too)
    if (r === "wait") r = run(pb, LOAD, 2);
    if (r === "wait") r = run(pb, PLAY, 10);
    assert.equal(r, "drop", "a save file read: dropped (Link was put at the sword in the other save's Market)");
  },
  "sword: save.loaded's listener, its flag and the step together: a slot read drops the way back once": (_game, assert) => {
    const loads = new Loads();
    const pb = putBackFor("adult");
    const frame = (st: St) => putBackStep(pb, DT, { ...st, slotLoaded: loads.take() });
    frame(LOAD);
    assert.equal(frame(PLAY), "wait");
    loads.onLoaded({ slot: null });   // (the title or a new game: no save file)
    assert.equal(frame(PAUSE), "wait", "no slot: not a save read");
    loads.onLoaded({ slot: 2 });
    assert.equal(frame(LOAD), "drop", "slot 2 read: dropped at the next frame");
    assert.ok(!loads.take(), "taken once: a later way back is not dropped by it");
    const later = putBackFor("child");
    loads.onLoaded({ slot: 0 });
    loads.take();   // (a frame with no way back pending takes it too)
    assert.equal(putBackStep(later, DT, { ...LOAD, slotLoaded: loads.take() }), "wait", "the old read is not kept");
  },
  "sword: the real frame and listeners: a save read on a frame whose state() throws still drops the way back": (_game, assert) => {
    let now: St & { age: string } = { ...LOAD, age: "adult" };
    let throwing = false;
    const sp = new SwordPull({ state: () => { if (throwing) throw new Error("no state this frame"); return now; } });
    const updates: ((f: { dt: number }) => void)[] = [], loaded: ((e: { slot?: number | null }) => void)[] = [];
    sp.listen((fn) => { updates.push(fn); }, (fn) => { loaded.push(fn); });
    assert.equal(updates.length, 1, "a frame listener");
    assert.equal(loaded.length, 1, "a save.loaded listener");
    const frame = () => updates.forEach((fn) => fn({ dt: DT }));
    sp.putBack = putBackFor("adult");
    frame();
    now = { ...PAUSE, age: "adult" };
    frame();
    assert.ok(sp.putBack, "pending, paused after the load");
    loaded.forEach((fn) => fn({ slot: 1 }));   // (another save read...)
    throwing = true;
    frame();                                   // (...on a frame whose state() throws)
    throwing = false;
    now = { ...LOAD, age: "adult" };
    frame();
    assert.equal(sp.putBack, null, "dropped at the next frame that reads the state (it was lost with take() before state())");
  },
  // (bug 792: out by the town gate and back within the minute; bug 797 d: Return home, for an adult the Temple itself, where
  //  no map is left: five seconds after it he was taken from there to the sword)
  "sword: Link gone on by himself after the switch, on foot or by a Return home, is not taken back to the sword": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.enterMap("Market_Adult", { age: "adult" });
      game.setPlayer({ position: { x: 0, y: 100, z: 0 } });   // (the town gate: the fake game does not move him by a put)
      for (const how of ["stays", "on foot", "Return home"]) {
        let now: St & { age: string } = { ...LOAD, age: "adult" }, going = false;
        const sp = new SwordPull({ state: () => now, going: () => going } as SwordGame);
        const run = async (st: St, seconds: number) => {
          now = { ...st, age: "adult" };
          for (let t = 0; t < seconds; t += 0.1) { sp.step({ dt: 0.1 }); await game.frames(1); }
        };
        const way = sp.putBack = putBackFor("adult");
        await run(LOAD, 2);
        await run(PLAY, 2);
        assert.equal(sp.putBack, way, "on his way");
        if (how === "on foot") { await run(LOAD, 2); await run(ELSEWHERE, 3); await run(LOAD, 2); }
        if (how === "Return home") { going = true; await run(PLAY, 1.5); going = false; }
        await run(PLAY, 10);
        assert.equal(way.next > 0, how === "stays", `${how}: ${way.next > 0 ? "" : "not "}put at the sword`);
        assert.equal(sp.putBack, how === "stays" ? way : null, how);
      }
    },
  },
} satisfies Tests;
