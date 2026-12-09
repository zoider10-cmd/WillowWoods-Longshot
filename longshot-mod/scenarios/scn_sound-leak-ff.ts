// Do voices get stuck when fast forward is held across area changes at a 240 fps cap? (bug 257: the player holds ZR
// for fast forward at 4x; in their 2026-12-08 21:09 session the game's audio stats showed about 7 voices stuck for good
// after a stretch at 4x, and their 4.1.0 session that lost its sound had the same fast-forward stretches around Goron
// City and Death Mountain Trail; scn_sound-leak, the same moves without fast forward, left none stuck.) Fast forward is
// the test profile's F2 key, which the runner cannot press: a helper outside the game (tools/hold_f2.ps1 -Log <test copy>/scenario-runs/game.log, started beside the runner) holds the key from
// each "leak-test: FF-ON" to the next "FF-OFF". Young Link goes round Goron City, Death Mountain Trail, Kakariko and the
// Lost Woods three times, fast forward held from before each move until 10 s after it. Run with HOS_AUDIO_STATS=1
// HOS_FPS_LOG=1 and read each "leak-test: in <area>" line against "audio: N voices started (M with buffers" (N - M stuck).
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 1200
import log from "longshot/log";
import { age, control, give, go, press, wait, type Step } from "./scn_lib.ts";

const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const ROUNDS = 5;   // (5 rounds: enough stuck voices to hear the difference; 3 left 6)
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });

// (the owner, 2026-12-08: "swing the sword at every load": a sound the player starts, after each move; "leak-test:
// SWING" marks it in the log, and the audio line after it says whether a voice started)
const swing = (): Step[] => [mark("SWING"), press("B", 8), wait(1.5), press("B", 8), wait(1.5)];
const steps: Step[] = [control(), age("child"), control(), give("Weapon_Sword_Kokiri"), wait(1), ...swing()];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(mark("FF-ON"), wait(2), go(name, folder, at, "C"), wait(10), mark("FF-OFF"), control(1, 30),
      mark(`in ${name}, round ${round}`), ...swing(), wait(7));
  }
}
steps.push(mark("FF-OFF"), mark("end"));
export default steps;
