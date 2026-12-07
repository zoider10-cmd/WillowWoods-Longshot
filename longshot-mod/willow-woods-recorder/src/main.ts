// The input recorder (a test tool for the test copy, the owner's ask of 2026-12-06/07): click both sticks (or F9) to
// start recording the controller and again to stop; the recording is kept in the mod's storage (global, 16 MB). A
// recording is played back through `mod eval --id willowwoods/recorder`: globalThis.recorder.play(name?) (the newest
// when no name), .stop(), .list(). Playback puts the recorded buttons and sticks in place of the controller's, by
// time since the playback began, until its end. The gyro is not recorded and still reaches the game during playback:
// the controller should lie still then.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { after, state, update } from "longshot/game";
import { action, pad, rumble } from "longshot/input";
import { global as store } from "longshot/storage";
import { now } from "longshot/time";
import log from "longshot/log";
import { add, at, BUTTONS, held, stepOf, type Step, type Tape } from "./tape.ts";

const INDEX = "tapes";          // (the names of the recordings kept, oldest first)
const KEEP = 20;                // (the most kept: the oldest goes)
let recording: { steps: Step[]; start: number; name: string; map: string | null } | null = null;
let playing: { tape: Tape; start: number; i: number; sub: { remove(): void } | null } | null = null;

function names(): string[] {
  try { const v = store.get(INDEX); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function startRecording(): void {
  if (playing) return;
  let map: string | null = null;
  try { map = state().map; } catch { /* (no game yet) */ }
  recording = { steps: [], start: now(), name: `rec-${stamp()}`, map };
  rumble({ strength: 0.6, seconds: 0.15 });
  log.info(`recorder: recording ${recording.name} in ${map}`);
}

function stopRecording(): void {
  if (!recording) return;
  const r = recording;
  recording = null;
  const tape: Tape = { name: r.name, map: r.map, started: r.name.slice(4), seconds: (now() - r.start) / 1000, steps: r.steps };
  const list = names().filter((n) => n !== tape.name);
  list.push(tape.name);
  while (list.length > KEEP) { const gone = list.shift()!; try { store.set(`tape:${gone}`, null); } catch { /* (gone already) */ } }
  try {
    store.set(`tape:${tape.name}`, tape as unknown as never);
    store.set(INDEX, list as unknown as never);
    log.info(`recorder: kept ${tape.name}: ${tape.seconds.toFixed(1)} s, ${tape.steps.length} changes, from ${tape.map}`);
  } catch (e) { log.warn(`recorder: ${tape.name} not kept: ${e}`); }
  rumble({ strength: 0.6, seconds: 0.12 });
  after(0.25, () => rumble({ strength: 0.6, seconds: 0.12 }));
}

function play(name?: string): string {
  if (recording || playing) return "busy";
  const list = names();
  const which = name ?? list[list.length - 1];
  if (!which) return "no recordings";
  let tape: Tape | null = null;
  try { tape = store.get(`tape:${which}`) as unknown as Tape; } catch { tape = null; }
  if (!tape?.steps?.length) return `no recording ${which}`;
  const p = { tape, start: now(), i: 0, sub: null as { remove(): void } | null };
  p.sub = pad.intercept((draft) => {
    const t = (now() - p.start) / 1000;
    p.i = at(p.tape.steps, t, p.i);
    const s = p.i >= 0 ? p.tape.steps[p.i] : null;
    const d = draft as unknown as { buttons: Record<string, boolean>; left: { x: number; y: number }; right: { x: number; y: number } };
    for (const b of BUTTONS) d.buttons[b] = s ? held(s, b) : false;
    d.left.x = s?.lx ?? 0; d.left.y = s?.ly ?? 0; d.right.x = s?.rx ?? 0; d.right.y = s?.ry ?? 0;
  }, { exclusive: true }) as unknown as { remove(): void };
  playing = p;
  log.info(`recorder: playing ${which} (${tape.seconds.toFixed(1)} s, from ${tape.map})`);
  return `playing ${which}`;
}

function stopPlaying(why: string): void {
  if (!playing) return;
  try { playing.sub?.remove(); } catch { /* (gone with a reload) */ }
  log.info(`recorder: ${playing.tape.name} ${why}`);
  playing = null;
}

(globalThis as Record<string, unknown>).recorder = {
  play, stop: () => stopPlaying("stopped"), list: () => names(),
  record: () => { if (!recording) startRecording(); return recording?.name ?? null; }, finish: () => stopRecording(),
  playing: () => playing?.tape.name ?? null, recording: () => recording?.name ?? null,
};

const toggle = action("record");
toggle.pressed.on(() => { if (recording) stopRecording(); else startRecording(); });

update.on(() => {
  if (recording) {
    try {
      const s = pad.state();
      add(recording.steps, stepOf((now() - recording.start) / 1000, s as never));
    } catch (e) { log.warn(`recorder: ${e}`); }
  }
  if (playing && (now() - playing.start) / 1000 > playing.tape.seconds + 0.1) stopPlaying("played to its end");
});
log.info(`recorder: ready, ${names().length} recordings kept; both sticks (or F9) start and stop one`);
