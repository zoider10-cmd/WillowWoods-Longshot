// Do voices get stuck at area changes at a 240 fps cap? (bug 257, Longshot's sound going mostly silent: the player's
// 4.1.0 session lost its sound around Goron City and Death Mountain Trail; on 2026-12-08 at 21:09 the game's audio stats
// showed about 7 voices "started" with no buffers for good after a moment the game clock ran 2.7 times real speed at
// 229 fps, which Longshot's high_fps.rs says leaks the game's voices.) Young Link goes round Goron City, Death Mountain
// Trail, Kakariko and the Lost Woods six times, 15 s in each, with no hang involved (the scenes our mod skips at Goron
// City's door are not crossed: each move is the Checks page's Go there). Run with HOS_AUDIO_STATS=1 HOS_FPS_LOG=1 and
// read each "leak-test: in <area>" line against the "audio: N voices started (M with buffers" lines (N - M stuck).
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 1500
import log from "longshot/log";
import { age, control, go, wait, type Step } from "./scn_lib.ts";

const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });

const steps: Step[] = [control(), age("child"), control()];
for (let round = 1; round <= 6; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(go(name, folder, at, "C"), control(1, 30), mark(`in ${name}, round ${round}`), wait(15));
  }
}
steps.push(mark("end"));
export default steps;
