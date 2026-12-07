// A recording of the controller: the state at each change, with the seconds since the recording began. Kept small:
// a state is written only when it differs from the one before (the sticks to two decimals, so their noise is not a
// change each frame). Played back by time, not by frames: a game at another frame rate reads the same input at the
// same moments.

export const BUTTONS = ["a", "b", "x", "y", "l", "r", "zl", "zr", "plus", "minus", "ls", "rs", "dpadLeft", "dpadUp", "dpadRight", "dpadDown"] as const;
export type Button = typeof BUTTONS[number];

/** One state: the buttons held as bits (BUTTONS' order), and the sticks. */
export interface Step { t: number; b: number; lx: number; ly: number; rx: number; ry: number }
export interface Tape { name: string; map: string | null; started: string; seconds: number; steps: Step[] }

export interface Pad {
  buttons: Readonly<Record<Button, boolean>>;
  left: { x: number; y: number };
  right: { x: number; y: number };
}

const round = (v: number): number => Math.round(v * 100) / 100;

/** A pad state as a step at time t (seconds). */
export function stepOf(t: number, pad: Pad): Step {
  let b = 0;
  BUTTONS.forEach((name, i) => { if (pad.buttons[name]) b |= 1 << i; });
  return { t: Math.round(t * 1000) / 1000, b, lx: round(pad.left.x), ly: round(pad.left.y), rx: round(pad.right.x), ry: round(pad.right.y) };
}

/** Whether two steps hold the same input. */
export function same(a: Step, b: Step): boolean {
  return a.b === b.b && a.lx === b.lx && a.ly === b.ly && a.rx === b.rx && a.ry === b.ry;
}

/** Adds a step to a recording when it differs from the last one; true when it was added. */
export function add(steps: Step[], step: Step): boolean {
  const last = steps[steps.length - 1];
  if (last && same(last, step)) return false;
  steps.push(step);
  return true;
}

/** The step in force at time t (the last one at or before it), or null before the first. `from`: an index to search
 * from (the last answer's), as playback goes forward. */
export function at(steps: readonly Step[], t: number, from = 0): number {
  let i = Math.max(0, Math.min(from, steps.length - 1));
  if (i < steps.length && steps[i].t > t) i = 0;
  while (i + 1 < steps.length && steps[i + 1].t <= t) i++;
  return i < steps.length && steps[i].t <= t ? i : -1;
}

/** Whether a button is held in a step. */
export function held(step: Step, button: Button): boolean {
  return (step.b & (1 << BUTTONS.indexOf(button))) !== 0;
}
