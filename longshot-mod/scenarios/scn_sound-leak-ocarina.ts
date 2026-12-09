// Does the ocarina under fast forward leak voices faster? (bug 257, the owner's idea list, 2026-12-08: their 4.1.0 session
// that lost its sound played the ocarina about 20 times, other sessions 0 or 1; Longshot's high_fps.rs holds the song
// playbacks' note module to 60 Hz on its own rule.) In each of Goron City, Death Mountain Trail, Kakariko and the Lost
// Woods, fast forward held (the test profile's F2, by tools/hold_f2.ps1 from "leak-test: FF-ON" to "FF-OFF"): the
// ocarina taken out (D-pad left), eight notes played (the Switch 2 layout: A, X, Y, L, R), put away (B), then the move
// to the next area with fast forward still held. Run with HOS_AUDIO_STATS=1 HOS_FPS_LOG=1 (and --keep): "leak-test:
// OCARINA" marks each playing; "audio: N voices started (M with buffers" lines, N - M stuck.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 1500
import log from "longshot/log";
import { age, control, give, go, has, press, wait, type Step } from "./scn_lib.ts";

const ROUNDS = 5;
const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });
const NOTES = ["A", "X", "Y", "L", "R", "A", "X", "Y"];
const ocarina = (): Step[] => [mark("OCARINA"), press("LEFT", 8), wait(1.5),
  ...NOTES.flatMap((n) => [press(n, 8), wait(0.3)]), wait(1), press("B", 8), wait(1.5)];

const steps: Step[] = [control(), age("child"), control(),
  ...(has("Item_Ocarina_Fairy") || has("Item_Ocarina_Time") ? [] : [give("Item_Ocarina_Fairy"), wait(1)])];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(mark("FF-ON"), wait(1), ...ocarina(), go(name, folder, at, "C"), wait(6), mark("FF-OFF"), control(1, 30),
      mark(`in ${name}, round ${round}`), wait(2));
  }
}
steps.push(mark("FF-OFF"), mark("end"));
export default steps;
