// Bug 257, the quickest way to the broken sound (the owner, 2026-12-08: "i want to re-create the sound bug quickly"):
// fast forward held for the whole run (tools/hold_f2.ps1, one FF-ON at the start), and the four areas that leaked most
// (Goron City first: leaving it for the trail gave the biggest jumps), with short stays. Run with HOS_AUDIO_STATS=1
// (and --keep); "audio: N voices started (M with buffers", N - M stuck. Link went silent at about 24.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 3000
import log from "longshot/log";
import { age, control, go, wait, type Step } from "./scn_lib.ts";

const ROUNDS = 40;
const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });

const steps: Step[] = [control(), age("child"), control(), mark("FF-ON"), wait(1)];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(go(name, folder, at, "C"), wait(4), control(1, 30), mark(`in ${name}, round ${round}`));
  }
}
steps.push(mark("FF-OFF"), mark("end"));
export default steps;
