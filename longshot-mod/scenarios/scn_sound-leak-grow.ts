// Make the fast-forward voice leak grow (the owner, 2026-12-08: "lets make that leak grow"): young Link goes back and
// forth between Goron City and Death Mountain Trail, the move that leaked in scn_sound-leak-ff, fast forward (the test
// profile's F2, held by tools/hold_f2.ps1 from each "leak-test: FF-ON" to the next "FF-OFF") held from before each
// move until 8 s after it, 6 rounds of the four areas (Kakariko and the Lost Woods added). Run with HOS_AUDIO_STATS=1 HOS_FPS_LOG=1 (and --keep to listen after):
// "audio: N voices started (M with buffers" lines, N - M stuck, against each "leak-test: in <area>" line.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 1500
import log from "longshot/log";
import { press, age, control, go, wait, type Step } from "./scn_lib.ts";

const ROUNDS = 20;
// (the owner, 2026-12-08, after the two areas alone stalled at 5 stuck for 8 rounds: "Add the other areas to the mix")
const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });

const steps: Step[] = [control(), age("child"), control()];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(mark("FF-ON"), wait(2), go(name, folder, at, "C"), wait(8), mark("FF-OFF"), control(1, 30),
      mark(`in ${name}, round ${round}`), wait(1),
      // (the owner, 2026-12-08: "it wasn't until I took control it was noticed": a roll each move, Link's own sound,
      // the one that went silent; ROLL to ROLL-END is the window the log is read in for a new voice)
      mark("ROLL"), press("LUP+A", 12), wait(1.5), mark("ROLL-END"), press("B", 8), wait(0.5), press("B", 8), wait(1));
  }
}
steps.push(mark("FF-OFF"), mark("end"));
export default steps;
