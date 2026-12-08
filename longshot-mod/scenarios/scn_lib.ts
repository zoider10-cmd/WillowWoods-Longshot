// Scenarios: a change seen working in the game by a script, step by step (tools/scenario_run.py runs them in the test
// copy; the owner, 2026-12-07: "improve our testing"). A scenario is a list of steps, each started once in play and
// done when its test says so; the first step that fails ends it. Every line goes to the game's log as
// "SCN <run> <words>", which the runner reads: STEP, PASS, FAIL, SKIP, PRESS (a button the runner holds for the
// scenario: a mod cannot press), and SEE once a second (where Link is, for the runner's hang and game-over checks).
// Copied into the dev mod's folder as scn_lib.ts, beside the mod's src/.

import { flags, state, update } from "longshot/game";
import player, { setAge, setPosition } from "longshot/player";
import { grant, held } from "longshot/items";
import { list, setRotation } from "longshot/actors";
import log from "longshot/log";
import camera from "longshot/camera";
import type { CameraOverride } from "longshot";
import { goThere } from "./src/goto.ts";

export interface Step {
  say: string;
  /** started once, in play (`anyMode`: in a scene or a talk too) */
  start?: () => unknown;
  /** done (true), failed (a string: why), or not yet (false); none: done at once */
  done?: () => boolean | string;
  /** seconds it may take (20) */
  within?: number;
  anyMode?: boolean;
}

let RUN = "";
const say = (s: string): void => log.info(`SCN ${RUN} ${s}`);
const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
export const flag = (name: string): number | null => safe(() => (flags.has(name) ? flags.get(name) : null), null);
export const has = (item: string): number => safe(() => held(item) ?? 0, 0);
export const done = (id: string): boolean | null => safe(() => flags.placement(id), null);

/** a step that waits `s` seconds */
export function wait(s: number): Step {
  let until = 0;
  return { say: `wait ${s} s`, start: () => { until = now + s; }, done: () => now >= until, within: s + 5, anyMode: true };
}

/** a step done when `test` is true (a string from it: failed, why); `anyMode`: started in a scene or a talk too */
export function until(words: string, test: () => boolean | string, within = 20, anyMode = false): Step {
  return { say: words, done: test, within, anyMode };
}

/** whether Link holds any of these */
export const hasAny = (names: readonly string[]): boolean => names.some((n) => has(n) > 0);

/** a check now: failed with `words` when false */
export function expect(words: string, test: () => boolean): Step {
  return { say: `expect ${words}`, done: () => (safe(test, false) ? true : `not so: ${words}`), within: 1 };
}

/** the scenario ends here, neither passed nor failed, when `test` is true (it cannot be tried on this save) */
export function skipIf(words: string, test: () => boolean): Step {
  return { say: `skip if ${words}`, done: () => { if (safe(test, false)) skip(words); return true; }, within: 1 };
}

/** something written to the log for the report: `what()`'s value */
export function note(words: string, what: () => unknown): Step {
  return { say: `note ${words}`, done: () => { say(`NOTE ${words}: ${JSON.stringify(safe(what, "?"))}`); return true; } };
}

/** an item given (the Debug tab's way: the game's own give) */
export function give(item: string, count = 1): Step {
  let r: string | null = null;
  return {
    say: `give ${item}${count > 1 ? ` x${count}` : ""}`,
    start: () => grant(item, { count }).then((x) => { r = "ok"; return x; }, (e) => { r = `refused: ${e}`; }),
    done: () => (r === null ? false : r === "ok" ? true : r),
  };
}

/** a flag set */
export function setFlag(name: string, value: number): Step {
  return { say: `flag ${name} = ${value}`, start: () => flags.set(name, value), done: () => flag(name) === value, within: 5 };
}

/** Link made this age (and the teleport's limit waited out after it) */
export function age(to: "child" | "adult"): Step {
  let r: string | null = null, until = 0;
  return {
    say: `age ${to}`,
    start: () => {
      if (state().age === to) { r = "ok"; return; }
      setAge(to).then((x) => { r = x.done ? "ok" : `refused: ${x.why}`; until = now + 8.5; }, (e) => { r = `refused: ${e}`; });
    },
    done: () => (r === null ? false : r !== "ok" ? r : now >= until),
    within: 40,
  };
}

/** Link taken to a place (the Checks page's Go there): retried while the game refuses, up to 4 times. Done once he
 *  stands there (Go there's `arrive` is said just before he is put). */
export function go(name: string, folder: string, at: [number, number, number], ages = "CA"): Step {
  let arrived = false, tries = 0, from: string | null = null, retry = 0, loaded = false;
  const once = (): void => {
    tries++; from = state().map; retry = now + 8; loaded = false;
    goThere({ name, folder, ages, at }, { travel: true, arrive: () => { arrived = true; } });
  };
  return {
    say: `go to ${name}`,
    start: once,
    done: () => {
      const st = state();
      if (st.loading) loaded = true;   // (the travel began: no retry, Go there waits for the map's scenes)
      if (arrived) {
        const p = safe(() => player.state()?.position, null);
        return !!p && Math.hypot(p.x - at[0], p.z - at[2]) < 2;
      }
      if (!loaded && now >= retry && st.mode === "play" && !st.loading && st.map === from) {
        if (tries >= 4) return "the game refused the teleport 4 times";
        once();
      }
      return false;
    },
    within: 90,
  };
}

/** Link turned to face a point (a check's `face`: the chest, the pedestal, the counter): the game's own turn
 *  (actors.setRotation; the dev copy's mod.toml is given actors.write by the runner) */
export function turn(point: [number, number, number] | (() => [number, number, number] | null), words?: string): Step {
  let until = 0, yaw: number | null = null;
  return {
    say: `turn to ${words ?? (typeof point === "function" ? "?" : point.join(","))}`,
    start: () => { until = now + 0.5; },
    done: () => {   // (turned again each frame for half a second: the game's own controller may turn him back once)
      const me = list({ type: "Player", limit: 1 })[0];
      const p = player.state()?.position;
      if (!me || !p) return false;
      if (yaw === null) {
        const to = typeof point === "function" ? point() : point;
        if (!to) return "nothing to turn to";
        yaw = (Math.atan2(to[0] - p.x, to[2] - p.z) * 180) / Math.PI;
        say(`NOTE turned to yaw ${yaw.toFixed(0)}`);
      }
      setRotation(me.actor, { yaw, pitch: 0, roll: 0 });
      return now >= until;
    },
    within: 5,
  };
}

/** Link put at a point of the map he is in (player.setPosition; asked again until he stands there) */
export function put(at: [number, number, number] | (() => [number, number, number] | null), words?: string): Step {
  let to: [number, number, number] | null = null;
  return {
    say: `put at ${words ?? (typeof at === "function" ? "?" : at.join(","))}`,
    done: () => {
      to ??= typeof at === "function" ? at() : at;
      if (!to) return "nowhere to put him";
      const p = player.state()?.position;
      if (p && Math.hypot(p.x - to[0], p.z - to[2]) < 0.5) return true;
      setPosition({ x: to[0], y: to[1], z: to[2] });
      return false;
    },
    within: 5,
  };
}

/** the actors within `within` metres of Link, nearest first: [type, file, x, y, z] (for a note, or a turn) */
export function near(within = 6, type?: string): [string, string, number, number, number][] {
  const p = player.state()?.position;
  if (!p) return [];
  return list({ ...(type ? { type } : {}), near: { position: p, within }, nearest: true, limit: 12 })
    .filter((a) => a.type !== "Player" && a.position)
    .map((a) => [a.type, a.file, +a.position!.x.toFixed(1), +a.position!.y.toFixed(1), +a.position!.z.toFixed(1)]);
}

/** buttons pressed in turn, one every `every` seconds, until `test` is true (screens whose count of presses varies) */
export function pressUntil(words: string, buttons: readonly string[], test: () => boolean, every = 2.5, within = 40): Step {
  let next = 0, n = 0;
  return {
    say: `press ${buttons.join("/")} until ${words}`,
    done: () => {
      if (safe(test, false)) return true;
      if (now >= next) { say(`PRESS ${buttons[n++ % buttons.length]} 6`); next = now + every; }
      return false;
    },
    within, anyMode: true,
  };
}

/** the camera put `back` metres from a thing (and `up` above it), on Link's side, looking at it, until release():
 *  a picture of something Link's own camera does not face (camera.write: the runner gives it to the test copy only) */
let view: CameraOverride | null = null;
export function look(at: () => [number, number, number] | null, words: string, back = 2.5, up = 1.2): Step {
  return {
    say: `camera on ${words}`,
    done: () => {
      const p = at();
      if (!p) return false;
      const me = player.state()?.position;
      const dx = me ? me.x - p[0] : 1, dz = me ? me.z - p[2] : 0, d = Math.hypot(dx, dz) || 1;
      try {
        view ??= camera.override();
        view.setPosition({ x: p[0] + (dx / d) * back, y: p[1] + up, z: p[2] + (dz / d) * back });
        view.setTarget({ x: p[0], y: p[1], z: p[2] });
      } catch (e) { return `the camera could not be moved: ${e}`; }
      return true;
    },
    within: 5, anyMode: true,
  };
}

/** the camera given back to the game */
export function release(): Step {
  return { say: "the camera given back", done: () => { try { view?.release(); } catch { /* (gone) */ } view = null; return true; }, anyMode: true };
}

/** a picture taken by the runner (scenario-runs/<time>/<scenario>-<label>.png), then a moment for it */
export function shot(label: string): Step {
  let until = 0;
  return { say: `picture ${label}`, start: () => { say(`SHOT ${label}`); until = now + 1.5; }, done: () => now >= until, anyMode: true };
}

/** buttons held by the runner (`mod press`), then a moment for the game to answer */
export function press(buttons: string, frames = 6): Step {
  let until = 0;
  return { say: `press ${buttons}`, start: () => { say(`PRESS ${buttons} ${frames}`); until = now + 1.5; }, done: () => now >= until, anyMode: true };
}

let now = 0;
let ended = false;
function skip(why: string): void { if (!ended) { ended = true; say(`SKIP ${why}`); } }

/** the scenario run: its steps one after another, its verdict in the log */
export function run(id: string, steps: readonly Step[]): void {
  RUN = id;
  let i = -1, started = false, deadline = 0, beat = 0;
  say(`START ${steps.length} steps`);
  const fail = (why: string): void => { if (!ended) { ended = true; say(`FAIL step ${i + 1} (${steps[i]?.say}): ${why}`); } };
  const next = (): void => { i++; started = false; if (i >= steps.length && !ended) { ended = true; say("PASS"); } };
  next();
  update.on((f: { dt: number }) => {
    if (ended) return;
    now += f.dt;
    const st = state();
    if (now >= beat) {
      beat = now + 1;
      const p = safe(() => player.state(), null);
      const q = p?.position;
      say(`SEE ${st.mode} ${st.loading ? "loading" : "-"} ${st.map} ${st.age} ${q ? [q.x, q.y, q.z].map((v) => v.toFixed(1)).join(",") : "?"} ${p?.life ?? "?"}`);
    }
    const s = steps[i];
    if (!s) return;
    if (!started) {
      if (!s.anyMode && (st.mode !== "play" || st.loading)) return;
      started = true;
      deadline = now + (s.within ?? 20);
      say(`STEP ${i + 1} ${s.say}`);
      try { s.start?.(); } catch (e) { fail(`threw: ${e}`); return; }
    }
    let r: boolean | string = true;
    try { r = s.done ? s.done() : true; } catch (e) { r = `threw: ${e}`; }
    if (ended) return;   // (a skip)
    if (typeof r === "string") fail(r);
    else if (r) next();
    else if (now > deadline) fail(`not done in ${s.within ?? 20} s`);
  });
}
