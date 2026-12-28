// The mod's one hold of play (src/playhold.ts), given the game: its pause, the pad's Start, the game's own
// pause as the `paused` event tells it. main.ts starts it before anything that wants a hold, so that its step is the
// first of the frame's.

import { pause, paused, state, update } from "longshot/game";
import { pad } from "longshot/input";
import log from "longshot/log";
import { save } from "longshot/storage";
import time from "longshot/time";
import { PlayHold } from "./playhold.ts";

let gamePaused = false, atOnce: () => boolean = () => false;
/** main.ts, once: whether play is held for what may not wait for the picture after a load (playhold.ts THE WAIT). */
export function holdAtOnce(when: () => boolean): void { atOnce = when; }
export const playHold = new PlayHold({
  pause,
  state,
  menuButton: () => pad.state().buttons.plus,
  gameMenu: () => gamePaused,
  atOnce: () => atOnce(),
  now: () => time.now(),
  log: (text) => log.info(text),
});

/** state()'s mode, "paused" from the frame the game's own menu is told: state() goes on reading "play" for a quarter of
 *  a second after Link's last step. */
export const menuMode = (mode: string): string => mode === "play" && playHold.menuUp ? "paused" : mode;

let started = false;
export function startPlayHold(): void {
  if (started) return;
  started = true;
  try { paused.on((e) => { gamePaused = e.game === true; }); } catch (e) { log.warn(`play hold: the game's pause is not told: ${e instanceof Error ? e.message : String(e)}`); }
  try { save.loaded.on(() => playHold.loaded()); } catch (e) { log.warn(`play hold: loads are not told: ${e instanceof Error ? e.message : String(e)}`); }
  update.on(() => playHold.step());
}
