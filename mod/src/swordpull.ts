// Give the game first refusal at the pedestal. Before the story unlocks the sword, ask
// Longshot for the regular time-travel scene without advancing the story. Older runtimes
// only have the debug age switch and need the delayed return to the pedestal.

import { has } from "longshot";
import { list } from "longshot/actors";
import { clearPedestal, MEETING_END } from "./sheik.ts";
import * as playerApi from "longshot/player";
import { flags, state, update } from "longshot/game";
import { pad } from "longshot/input";
import player, { setAge, setPosition } from "longshot/player";
import log from "longshot/log";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
/** Seconds in play on the map after a map change before Link is put (the willow-woods mod's goto.ts SETTLE_TRAVEL). */
export const SETTLE_TRAVEL = 5;

/** The sword in the Temple of Time, both ages' Market (Obj_TimeTemple_MasterSword_A_01, its x and z). */
export const SWORD = { x: 137.6, z: -34.0 };
/** Where the pull is made: the map's own marker for it, west of the sword (DestinationAnchor Dm_TimeTemple_Start). */
export const PULL_SPOT = { x: 136.8, y: 106.4, z: -34.0 };
export const REACH = 1.6;     // (metres from the sword, on the ground, where "Grab" shows: Link at 0.8 m saw it)
export const ANSWER = 1.0;    // (seconds the game is given to answer the press with its own scene)

/** Whether Link stands at the sword: in a Market map, within reach of it. */
export function atSword(map: string | null, x: number, z: number): boolean {
  return !!map && map.startsWith("Market") && Math.hypot(x - SWORD.x, z - SWORD.z) <= REACH;
}

/** What to do after a press at the sword: "wait" for the game's answer, "cancel" (it answered: its scene began, or
 *  Link left), or "switch" (no answer in ANSWER seconds: the age switched). */
export function afterPress(since: number, mode: string, near: boolean): "wait" | "cancel" | "switch" {
  if (mode !== "play" || !near) return "cancel";
  return since >= ANSWER ? "switch" : "wait";
}

/** The save files read (save.loaded with a slot), handed to the step once: `take` says whether one was read since. */
export class Loads {
  private seen = false;
  /** save.loaded's listener: a slot read (no slot: the title or a new game, not a save file). */
  onLoaded(e: { slot?: number | null }): void { if (e.slot !== null && e.slot !== undefined) this.seen = true; }
  /** Whether a save file was read since the last take; cleared. */
  take(): boolean { const was = this.seen; this.seen = false; return was; }
}

/** Whether a map is the age's own (Market_Adult for "adult"): the age's flag is set before its map is loaded. */
export function ageMap(map: string | null, age: string): boolean {
  return !!map && map.includes(age === "adult" ? "_Adult" : "_Child");
}

/** Whether a map is the age's Market, where the switch takes him. */
const ageMarket = (map: string | null, age: string): boolean => ageMap(map, age) && !!map?.startsWith("Market");

/** Link's way back to the sword after the switch. Its clocks count seconds: `waited` toward the minute's limit, `settled`
 * in play on the age's Market map. Out of play once loaded (the pause menu, a text box, a scene) neither moves. */
export interface PutBack { age: string; loaded: boolean; waited: number; settled: number; next: number;
  /** he was in play in the age's Market: another map after it is one he went to by himself */
  there?: boolean }
export const PUT_BACK_MOST = 60;     // (seconds of loading and play to get him there)

export function putBackFor(age: string): PutBack { return { age, loaded: false, waited: 0, settled: 0, next: 0 }; }

/** One frame of the way back: "wait", "put" (settled in long enough: put him at the sword), "give up", or "drop": a
 * he has gone on by himself (`left`, SwordPull.left), a save file was read (`slotLoaded`, save.loaded with a slot: maybe another save, where Link is not to be moved; the age
 * switch itself is a map change and reads none) or the game reads "title". Longshot reads "title" only once Link has
 * not been updated for 90 s (game-core state.rs IN_MAP_NS), "paused" before: so a quick quit is caught by the save
 * read, and a pause or scene over 90 s drops the way back too (nothing out of play holds it longer). A frame out of
 * play once the map has loaded (a pause after the trip) holds both clocks where they are; until 2026-12-11 it set the
 * settle clock back to 0 while the minute ran on, so a pause or two ran out the minute ("Link not put back at the sword
 * in a minute", 10 of the 2026-12-08..10 runs). */
export function putBackStep(pb: PutBack, dt: number, st: { mode: string; loading: boolean; map: string | null; slotLoaded?: boolean; left?: boolean }): "wait" | "put" | "give up" | "drop" {
  if (st.slotLoaded || st.left || st.mode === "title") return "drop";
  if (st.loading) pb.loaded = true;
  if (pb.loaded && !st.loading && st.mode !== "play") return "wait";
  pb.waited += dt;
  if (pb.waited > PUT_BACK_MOST) return "give up";
  const settledIn = pb.loaded && st.mode === "play" && !st.loading && ageMarket(st.map, pb.age);
  if (!settledIn) { pb.settled = 0; return "wait"; }
  pb.settled += dt;
  // (the map's own arrival puts him at the Market's gate after the load: seen 2026-12-07, a put at once was undone.
  // So the map is given Go there's wait after a map change, then he is put, again each second until he stands there)
  return pb.settled >= SETTLE_TRAVEL ? "put" : "wait";
}

function where(): { x: number; z: number } | null {
  try { const p = player.state()?.position; return p ? { x: p.x, z: p.z } : null; } catch { return null; }
}

/** What the sword pull reads of the game each frame (Longshot's `state`; a test's own). */
type Travel = () => Promise<{ done: boolean; why: string | null }>;
export interface SwordGame {
  state(): { mode: string; loading: boolean; map: string | null; age?: string | null };
  travel?: Travel;
  storyStep?(): string | null;
  /** whether a Return home or a Go there is on its way (goto.ts; left out: no) */
  going?(): boolean;
}

/** The sword pull: its listeners, its frame and what it waits on. One is made by startSwordPull; a test makes its own
 * with a game of its own and its own listeners (test/swordpull.test.ts), so the real frame and wiring are what it runs. */
export class SwordPull {
  now = 0;
  wasDown = false;
  pressed: { at: number; age: string; map: string } | null = null;
  private requested: { age: string; until: number } | null = null;
  putBack: PutBack | null = null;
  readonly loads = new Loads();
  constructor(private readonly game: SwordGame) {}

  /** Its listeners: each frame, and each save loaded. */
  listen(onUpdate: (fn: (f: { dt: number }) => void) => void, onSaveLoaded: (fn: (e: { slot?: number | null }) => void) => void): void {
    onUpdate((f) => this.step(f));
    onSaveLoaded((e) => this.loads.onLoaded(e));
  }

  /** Whether he has gone on by himself since the switch: in play in another map after the age's Market (bug 792), or a
   *  Return home asked, an adult's being to the Temple itself (bug 797). */
  private left(pb: PutBack, st: ReturnType<SwordGame["state"]>): boolean {
    if (this.game.going?.()) return true;
    if (!pb.loaded || st.mode !== "play" || st.loading || !st.map) return false;
    if (ageMarket(st.map, pb.age)) pb.there = true;
    return !!pb.there && !ageMarket(st.map, pb.age);
  }

  step(f: { dt: number }): void {
    this.now += f.dt;
    let st;
    try { st = this.game.state(); } catch { this.pressed = null; this.wasDown = true; return; }   // (a throw here leaves a save read for the next frame)
    const loadedNow = this.loads.take();   // (taken each frame, so a load seen with no way back pending is not kept for the next)
    const putBack = this.putBack;
    if (putBack) {   // (after the switch: once the other age's map has settled in play, Link put at the sword)
      const way = putBackStep(putBack, f.dt, { mode: st.mode, loading: st.loading, map: st.map, slotLoaded: loadedNow, left: this.left(putBack, st) });
      if (way === "give up") { log.warn("sword: Link not put back at the sword in a minute"); this.putBack = null; return; }
      if (way === "drop") {
        log.info("sword: the way back to the sword dropped: Link went on by himself, a save loaded, or the game went to the title"); this.putBack = null; return;
      }
      if (way === "wait") return;
      const p = where();
      if (p && Math.hypot(p.x - PULL_SPOT.x, p.z - PULL_SPOT.z) < 1) {
        log.info(`sword: Link put back at the sword as ${putBack.age}`); this.putBack = null; return;
      }
      if (this.now >= putBack.next) { setPosition(PULL_SPOT); putBack.next = this.now + 1; }
      return;
    }
    let down;
    try { down = pad.state().buttons.a; }
    catch { this.pressed = null; this.wasDown = true; return; }
    const edge = down && !this.wasDown;
    this.wasDown = down;
    if (loadedNow || st.mode === "title" || st.loading) {
      this.pressed = null;
      this.requested = null;
      return;
    }
    // Acceptance is not arrival. Wait for the transition, with a timeout if the game drops it.
    if (this.requested) {
      if (st.age === this.requested.age && this.now < this.requested.until) return;
      this.requested = null;
    }
    const p = where();
    if (st.mode !== "play" || !p || !st.map || !atSword(st.map, p.x, p.z)
        || (st.age !== "child" && st.age !== "adult")) {
      this.pressed = null;
      return;
    }
    // Never take the story's first press or carry it across completion.
    // Read only near the sword and fail closed if a save is changing.
    if (this.game.storyStep && (edge || this.pressed)) {
      let step: string | null = null;
      try { step = this.game.storyStep(); } catch { /* no usable story state */ }
      if (step !== "Complete") { this.pressed = null; return; }
    }
    if (edge && !this.pressed) this.pressed = { at: this.now, age: st.age, map: st.map };
    const press = this.pressed;
    if (!press) return;
    if (press.age !== st.age || press.map !== st.map) { this.pressed = null; return; }
    if (afterPress(this.now - press.at, st.mode, true) === "wait") return;
    this.pressed = null;
    if (this.game.travel) {
      const request = { age: st.age, until: this.now + 15 };
      this.requested = request;
      const refused = (why: string) => {
        if (this.requested === request) this.requested = null;
        log.warn(`sword: scene request refused: ${why}`);
      };
      log.info(`sword: pressed at the sword with no answer from the game: requesting scene as ${st.age}`);
      try {
        this.game.travel().then(r => {
          if (!r.done) refused(r.why ?? "?");
          else log.info("sword: scene request accepted");
        }, e => refused(String(e)));
      } catch (e) { refused(String(e)); }
      return;
    }
    const to = st.age === "adult" ? "child" : "adult";
    log.info(`sword: pressed at the sword with no answer from the game: ${to} by Longshot's age switch`);
    const mine = putBackFor(to);
    this.putBack = mine;
    const refused = (why: string) => { if (this.putBack === mine) this.putBack = null; log.warn(`sword: the age switch was refused: ${why}`); };
    setAge(to).then((r) => { if (!r.done) refused(r.why ?? "?"); }, (e) => refused(`${e}`));
  }
}

/** Starts watching the sword (every seed: when the game answers the press itself, nothing is done). `going`: SwordGame's. */
export function startSwordPull(closed: boolean, going: () => boolean): void {
  let travel: Travel | undefined;
  try {
    if (has("player.travelThroughTime" as never)) {
      travel = (playerApi as { travelThroughTime?: Travel }).travelThroughTime;
    }
  } catch {
    // Older hosts may reject an unknown capability. Keep the setAge fallback.
  }
  const storyStep = closed ? () => flags.enumValue("Step_DoorOfTime") : undefined;
  if (storyStep) {
    let wait = 0, moved = false;
    seedLoaded.on(() => { moved = false; wait = 0; });
    seedUpdate.on(({ dt }) => {
      try {
        const st = state();
        if (st.loading || st.map !== "Market_Adult" || st.age !== "adult") { moved = false; wait = 0; return; }
        if (moved || st.mode !== "play" || (wait -= dt) > 0) return;
        wait = 0.5;
        moved = clearPedestal(st, storyStep, () => list({ near: { position: MEETING_END, within: 1 } }));
        if (moved) log.info("sword: moved Sheik aside after the meeting");
      } catch { /* The actor or flags may disappear on a transition. */ }
    });
  }
  new SwordPull({ state, travel, storyStep, going }).listen((fn) => seedUpdate.on(fn), (fn) => seedLoaded.on(fn));
  log.info(`sword: a press the game does not answer uses ${travel ? "the time-travel scene" : "Longshot's age switch"}`);
}
