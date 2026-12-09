// Does the music go at night? (the owner, 2026-12-08, bug 257: the sound "most of it dissapeared, but some sound randomly
// showed up" in a 240 fps session; their guess: the day and night cycle. The day-clock mod lets the clock run before
// Zelda's escape, when the game would hold it at 15:00, so night comes early in a run.) Young Link stands in Hyrule
// Field, whose music plays by day, while the clock runs; the clock is logged every 5 s ("night-test: clock"), Link's life
// kept full (Stalchildren come at night), until day turns to night (or night to day), then a minute more. Read the run
// with the game's sound numbers: run it with HOS_AUDIO_STATS=1 (the environment), and compare the "audio: N voices
// started ... mixes: 0F(... eX)" lines either side of the turn.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 1800
import player from "longshot/player";
import { state } from "longshot/game";
import log from "longshot/log";
import { age, control, go, note, wait, type Step } from "./scn_lib.ts";

const isNight = (h: number): boolean => h >= 18 || h < 6;
let startNight: boolean | null = null, turnedAt = -1, lastLog = 0, lastFill = 0, endAt = 0;
const clock = (): number | null => { try { return state().timeOfDay ?? null; } catch { return null; } };

const waitTurn: Step = {
  say: "the clock runs until day and night swap (logged every 5 s)",
  done: () => {
    const h = clock(), t = Date.now() / 1000;
    if (h === null) return false;
    if (startNight === null) startNight = isNight(h);
    if (t - lastFill > 2) {
      lastFill = t;
      try { const s = player.state(); if (s && s.life < s.maxLife) player.set({ life: s.maxLife }); } catch { /* */ }
    }
    if (t - lastLog >= 5) { lastLog = t; log.info(`night-test: clock ${h.toFixed(2)} (${isNight(h) ? "night" : "day"})`); }
    if (isNight(h) !== startNight) {
      turnedAt = h;
      log.info(`night-test: TURNED to ${isNight(h) ? "night" : "day"} at clock ${h.toFixed(2)}`);
      return true;
    }
    return false;
  },
  within: 1700,
};

const afterTurn: Step = {
  say: "a minute after the turn (logged every 5 s)",
  start: () => { lastLog = 0; endAt = Date.now() / 1000 + 60; },
  done: () => {
    const h = clock(), t = Date.now() / 1000;
    if (t - lastFill > 2) {
      lastFill = t;
      try { const s = player.state(); if (s && s.life < s.maxLife) player.set({ life: s.maxLife }); } catch { /* */ }
    }
    if (h !== null && t - lastLog >= 5) { lastLog = t; log.info(`night-test: clock ${h.toFixed(2)} (${isNight(h) ? "night" : "day"})`); }
    return t >= endAt;
  },
  within: 70,
};

const steps: Step[] = [
  control(),
  age("child"),
  control(),
  go("Hyrule Field", "HyruleField", [-152.2, 162.0, 266.6], "C"),
  control(1, 30),
  note("the clock at the start", () => clock()),
  wait(20),
  note("the clock after 20 s", () => clock()),
  waitTurn,
  note("turned at", () => turnedAt),
  afterTurn,
  note("the clock at the end", () => clock()),
];
export default steps;
