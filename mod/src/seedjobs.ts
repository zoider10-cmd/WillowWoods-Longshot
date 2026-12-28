// One seed-maker worker at a time. A mod's 64 MB is shared by
// its entry and all its workers, and a seed worker holds 20-22 MB of tables before it makes anything: two at once (the
// entry's make and the Checks page's remake, or a 64 and a 65) can pass it with the owner's settings. Every seed job
// (main.ts make, checkspage.tsx remake, the tests') goes through `seedJob`: it waits for the job before it, runs in a
// worker of its own, stops it once its seed is made, and holds the lock FREE_FRAMES frames more, because terminate()
// only marks a worker stopped: its interpreter is freed at the next frame's together step (Longshot worker.rs
// frame()/stop_and_remove), and a start() before that is allowed while the old one still holds its memory.

import { start as startWorker, type Worker } from "longshot/worker";
import time from "longshot/time";
import log from "longshot/log";

/** Frames a stopped worker is given to be freed before the next job starts (its together step comes at the next). */
export const FREE_FRAMES = 2;

/** The next frame (time.after(0): called at the next frame); a test's runner, whose frames are its game's, sets its own
 *  (setFrameWait: game.frames(1)) */
let nextFrame = (): Promise<void> => new Promise<void>((resolve) => { time.after(0, resolve); });

/** Tests: how a frame is waited for (`mod test`'s runner gets no time.after while it waits: its game's frames(1)). */
export function setFrameWait(wait: () => Promise<unknown>): void {
  nextFrame = async () => { await wait(); };
}

let held = false, alive = 0, most = 0, started = 0;
/** The jobs waiting for the lock, as they were asked */
const queue: { rank: () => number; go: () => void }[] = [];
function next(): void {
  if (held || !queue.length) return;
  // (a rank that throws, or is no number, is the lowest: its entry must not keep every later job from the lock)
  const ranks = queue.map((q) => { try { const r = q.rank(); return r === r ? r : -Infinity; } catch { return -Infinity; } });
  held = true;
  queue.splice(ranks.indexOf(Math.max(...ranks)), 1)[0].go();
}

/** What the lock has seen in this runtime: workers alive now (stopped but not yet given their frames count), the most at
 *  once, jobs started, jobs waiting for the lock. */
export function seedJobs(): { alive: number; most: number; started: number; waiting: number } {
  return { alive, most, started, waiting: queue.length };
}

/**
 * Runs `job` with a fresh worker of `file`, after the one under way and every seed job asked before it. The worker is
 * stopped as soon as the job settles (its answer is the caller's at once); the next job waits FREE_FRAMES frames more for
 * its memory. `rank`: of the jobs waiting the highest is next, asked as the lock comes free, the first asked of two alike:
 * a seed's before every picture's, the picture on show's before the others' (mapload.ts; bug 1216).
 */
export function seedJob<T>(file: string, job: (worker: Worker) => Promise<T>, rank: () => number = () => 2): Promise<T> {
  const release = (): void => { held = false; next(); };
  const turn = new Promise<void>((go) => { queue.push({ rank, go }); });
  next();
  return turn.then(async () => {
    let w: Worker;
    try { w = startWorker(file); } catch (e) { release(); throw e; }
    alive++;
    started++;
    most = Math.max(most, alive);
    try {
      return await job(w);
    } finally {
      try { w.terminate(); } catch { /* (gone) */ }
      void (async () => {
        try { for (let k = 0; k < FREE_FRAMES; k++) await nextFrame(); } finally {
          alive--;
          release();   // (first: the next job never waits on the log)
          log.info(`seed job: ${file}'s worker stopped and given ${FREE_FRAMES} frames (${alive} alive, at most ${most} at once)`);
        }
      })();
    }
  });
}

/** `fn` after `seconds` in which frames ran, and two frames more: the game standing still (bug 689) is no slow worker, and
 *  Longshot calls a frame's timers before it hands over an answer that waits. */
export function patient(seconds: number, fn: () => void, t: Pick<typeof time, "after" | "every"> = time): { off(): void } {
  let left = seconds;
  let sub: { off(): void } = t.every(1, () => {   // (one late by many seconds is called once)
    if (--left > 0) return;
    sub.off();
    sub = t.after(0, () => { sub = t.after(0, fn); });
  });
  return { off: () => sub.off() };
}

/** One message to the worker and its answer (its fault as { error }). */
export function ask(w: Worker, value: unknown,
    schedule: (seconds: number, fn: () => void) => { off(): void } = patient): Promise<Record<string, unknown>> {
  return new Promise<Record<string, unknown>>((resolve) => {
    const subs: { off(): void }[] = [];
    const finish = (answer: Record<string, unknown>) => {
      for (const s of subs.splice(0)) s.off();
      resolve(answer);
    };
    try {
      subs.push(w.message.on(m => finish(m as Record<string, unknown>)));
      subs.push(w.error.on(e => finish({ error: e.message })));
      subs.push(schedule(60, () => finish({ error: "Worker timed out after 60 seconds" })));
      w.post(value as never);
    } catch (err) {
      finish({ error: String(err) });
    }
  });
}
