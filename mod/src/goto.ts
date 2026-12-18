// Go there: Link taken to a check, from the tracker's Checks and Map tabs (the willow-woods mod's goto.ts, ported: the
// check's map for his age, then the place the seed keeps for it, rando_seed.py's "where Link is put"). The world's travel
// first when he is in another map (the game's own map change), then player.setPosition once he is in that map in play,
// with no load, for a moment (SETTLE_SAME, or SETTLE_TRAVEL after a map change), asked again each frame until it takes
// (refused while a menu is open). Then he is turned to face the check for half a second. As drive.ts does: the game
// takes one travel every 8 s, so a travel refused for another one still in progress is asked again 9 s on.
//
// The decisions are a small machine (GoThere) with the game's calls given to it, so the checks drive it with no game;
// goThere and startGoThere are the mod's, on longshot's own calls.

import { update } from "longshot/game";
import { trackerState as state } from "./trackerpause.ts";
import { setPosition } from "longshot/player";
import { destinations, travel } from "longshot/world";
import { list, setRotation } from "longshot/actors";
import { notify } from "longshot/ui";
import log from "longshot/log";
import type { Check } from "./checks.ts";

type V3 = [number, number, number];
export interface Place {
  name: string; folder: string; ages: string;
  at: V3;
  face?: V3;   // (the check itself, which he is turned to)
}

/** A check's Go there place: where the seed puts Link for it (its `at`), or null when it has none. */
export function placeOf(c: Check): Place | null {
  const ok = (p: readonly number[] | undefined): p is V3 => !!p && p.length === 3 && p.every(Number.isFinite);
  if (!ok(c.at) || !c.folder) return null;
  return { name: c.name, folder: c.folder, ages: c.ages, at: [c.at[0], c.at[1], c.at[2]], face: ok(c.face) ? [c.face[0], c.face[1], c.face[2]] : undefined };
}

/** The yaw (degrees) that turns Link at `from` to face `to`; null when they are the same spot on the ground. */
export function yawTo(from: readonly number[], to: readonly number[]): number | null {
  const dx = to[0] - from[0], dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 0.05) return null;
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

/** Whether a map (KokiriForest_Child) is one of a folder's (KokiriForest). */
export function inFolder(map: string | null | undefined, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

export type Dest = { child: string | null; adult: string | null };
/** The map travel takes Link to for a folder at his age, from Longshot's destinations; null when it has none. */
export function mapFor(folder: string, age: "child" | "adult", dests: readonly Dest[]): string | null {
  for (const d of dests) {
    const m = age === "child" ? d.child : d.adult;
    if (m && inFolder(m, folder)) return m;
  }
  return null;
}

// (bug 279 in Willow Woods: young Link taken to the Haunted Wasteland could not travel out again: the game dropped every
// map change from HountedWasteland_Child. A child never comes there in the game; the adult travels in and out.)
export const NO_WAY_BACK: Readonly<Record<string, "child" | "adult">> = { HountedWasteland: "child" };
/** Whether Link of this age, taken to this folder's map, could not travel out of it again. */
export function strands(folder: string, age: "child" | "adult"): boolean {
  return NO_WAY_BACK[folder] === age;
}

// (seconds in the map, in play, with no load, before he is put: in his own map Willow Woods's second and a half; after a
// map change five, so the map's own first scene has begun and ended first (a dungeon's, asked by a trigger past its door:
// Link put away from it early left the screen black, the owner 2026-12-06); an event meanwhile starts the count again)
export const SETTLE_SAME = 1.5;
export const SETTLE_TRAVEL = 5;
export const GIVE_UP = 60;     // (seconds from the press: not there by then, said and dropped)
export const RETRY = 9;        // (seconds: a travel refused while another is in progress (one every 8 s) is asked again)
const TURN = 0.5;              // (seconds he is turned to the check each frame after he is put)

/** What the machine reads and does in the game (the mod's: longshot's own calls; the checks': their own). */
export interface GoDeps {
  state(): { mode: string; loading: boolean; map: string | null; age: "child" | "adult" | null };
  destinations(): readonly Dest[];
  travel(map: string): Promise<{ done: boolean; why: string | null }>;
  setPosition(p: V3): boolean;
  turn(yaw: number): void;
  say(text: string): void;
}

/** Where the game is, for a give-up's words */
function st0(d: GoDeps): string { const s = d.state(); return `${s.map ?? "no map"}, ${s.mode}${s.loading ? ", loading" : ""}`; }

/** Whether a travel was refused for another one (the game's one every 8 s, or one not taken yet): asked again then */
export function busyTravel(why: string | null): boolean {
  return !!why && /in progress|another|8 s|replaced/i.test(why);
}

/** How a Go there ended: put (ok, the seconds from the press) or not (the words said) */
export type GoEnd = { name: string; ok: boolean; seconds: number; why: string | null };

export class GoThere {
  now = 0;   // (seconds, from the frames' dt)
  /** Told how each Go there on its way ended (the game run's drive over every check: goalldrive.ts) */
  ended: ((e: GoEnd) => void) | null = null;
  private end(ok: boolean, why: string | null): void {
    const g = this.going;
    this.going = null;
    if (g && this.ended) { try { this.ended({ name: g.place.name, ok, seconds: this.now - g.asked, why }); } catch (e) { log.warn(`go there: ${e}`); } }
  }
  going: { place: Place; asked: number; settled: number; travelled: boolean; retryAt: number | null; trying: boolean } | null = null;
  private facing: { yaw: number; until: number } | null = null;
  constructor(private readonly d: GoDeps) {}

  /** Why Link can't be taken there now (said to the player), or null: he can. */
  whyNot(place: Place | null, name: string): string | null {
    if (!place) return `${name}: the seed keeps no place to put Link for this check.`;
    const st = this.d.state();
    if (st.mode === "title" || !st.age) return "Load a save first.";
    if (this.going) return `Already on the way to ${this.going.place.name}: wait for it (up to a minute).`;
    if (st.mode === "movie") return "A scene is playing: try again when it ends.";
    if (st.loading || st.mode === "loading") return "The game is loading: try again in a moment.";
    const age = st.age;
    if (!place.ages.includes(age === "child" ? "C" : "A")) return `${place.name}: not there for ${age === "child" ? "young" : "adult"} Link. Change age first.`;
    if (inFolder(st.map, place.folder)) return null;
    if (strands(place.folder, age)) return `${place.name}: ${age === "child" ? "young" : "adult"} Link could not travel out of there again. Change age first.`;
    if (!mapFor(place.folder, age, this.d.destinations())) return `${place.name}: no map to travel to for ${place.folder} (the game has no way there for ${age === "child" ? "young" : "adult"} Link).`;
    return null;
  }

  /** Takes Link to the place, or says why not. True when he is on his way. */
  go(place: Place | null, name: string): boolean {
    const why = this.whyNot(place, name);
    if (why) { this.d.say(why); return false; }
    const p = place!, st = this.d.state();
    this.going = { place: p, asked: this.now, settled: 0, travelled: false, retryAt: null, trying: false };
    if (inFolder(st.map, p.folder)) { this.d.say(`Going to ${p.name}: close the menu if one is open.`); return true; }
    this.going.travelled = true;
    this.d.say(`Going to ${p.name}: travelling there (close the menu if one is open).`);
    this.ask(p);
    return true;
  }

  private ask(p: Place): void {
    const st = this.d.state(), map = st.age ? mapFor(p.folder, st.age, this.d.destinations()) : null;
    if (!map) { this.d.say(`${p.name}: no map to travel to.`); this.end(false, "no map to travel to"); return; }
    this.d.travel(map).then((r) => {
      if (r.done || this.going?.place !== p) return;
      if (busyTravel(r.why)) {
        this.going.retryAt = this.now + RETRY;
        this.d.say(`${p.name}: another travel is still in progress (the game takes one every 8 s): trying again in ${RETRY} s.`);
      } else { this.d.say(`${p.name}: could not travel: ${r.why ?? "the game said no"}.`); this.end(false, `could not travel: ${r.why ?? "the game said no"}`); }
    }, (e) => { if (this.going?.place === p) { this.d.say(`${p.name}: could not travel: ${e instanceof Error ? e.message : String(e)}.`); this.end(false, `could not travel: ${e}`); } });
  }

  /** A frame: the turn, then the wait and Link put. */
  step(dt: number): void {
    this.now += dt;
    if (this.facing) {
      if (this.now > this.facing.until) this.facing = null;
      else { try { this.d.turn(this.facing.yaw); } catch (e) { log.warn(`go there: not turned: ${e}`); this.facing = null; } }
    }
    const g = this.going;
    if (!g) return;
    if (this.now - g.asked > GIVE_UP) { this.d.say(`${g.place.name}: Link did not get there (was a menu left open?).`); this.end(false, `not there in ${GIVE_UP} s (in ${st0(this.d)})`); return; }
    const st = this.d.state();
    // (at the title, a Go there not done is the save before's: the next save loaded is not moved by it)
    if (st.mode === "title") { log.info(`go there: ${g.place.name}: let go at the title`); this.end(false, "the title"); return; }
    if (g.retryAt !== null && this.now >= g.retryAt) { g.retryAt = null; if (!inFolder(st.map, g.place.folder)) { this.ask(g.place); if (!this.going) return; } }
    if (st.mode !== "play" || st.loading || !inFolder(st.map, g.place.folder)) { g.settled = 0; return; }
    if (!g.settled) { g.settled = this.now; return; }
    if (this.now - g.settled < (g.travelled ? SETTLE_TRAVEL : SETTLE_SAME)) return;
    if (!g.trying) { g.trying = true; log.info(`go there: ${g.place.name}: in play ${(this.now - g.settled).toFixed(1)} s, putting Link`); }
    // (refused while a menu is open: asked again each frame until it takes, up to GIVE_UP from the press)
    if (this.d.setPosition(g.place.at)) {
      log.info(`go there: ${g.place.name} at ${g.place.at.join(" ")}`);
      const yaw = g.place.face ? yawTo(g.place.at, g.place.face) : null;
      if (yaw !== null) this.facing = { yaw, until: this.now + TURN };
      this.end(true, null);
    }
  }
}

// ---- the mod's: on longshot's own calls ----

function say(text: string): void {
  log.info(`go there: ${text}`);
  try { notify(text, { key: "willow-woods-way2:go-there", seconds: 5 }); } catch { /* (no HUD now) */ }
}

const machine = new GoThere({
  state: () => { const s = state(); return { mode: s.mode, loading: !!s.loading, map: s.map ?? null, age: s.age ?? null }; },
  destinations: () => destinations(),
  travel: (m) => travel(m),
  setPosition: (p) => setPosition({ x: p[0], y: p[1], z: p[2] }),
  turn: (yaw) => { const me = list({ type: "Player", limit: 1 })[0]; if (me) setRotation(me.actor, { yaw, pitch: 0, roll: 0 }); },
  say,
});

let started = false;
/** Watches for Link's arrival (once, from the tracker's start). */
export function startGoThere(): void {
  if (started) return;
  started = true;
  update.on((f: { dt: number }) => machine.step(f.dt));
}

/** Takes Link to a check (the tracker's Go there): true when he is on his way, else the reason was said. */
export function goThere(c: Check): boolean {
  return machine.go(placeOf(c), c.name);
}

/** The game run's drive: told how each Go there ended */
export function onGoEnd(f: ((e: GoEnd) => void) | null): void { machine.ended = f; }

/** Whether a Go there is on its way (the button's words) */
export function goingTo(): string | null {
  return machine.going?.place.name ?? null;
}
