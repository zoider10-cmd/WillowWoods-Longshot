// Bug 257, the leak grown over more of the world (the owner, 2026-12-08: "Add more stops to other maps for the test"):
// sound-leak-grow's moves with fast forward held (tools/hold_f2.ps1 holds F2 from "leak-test: FF-ON" to "FF-OFF"),
// through ten areas, ending each round in the Lost Woods, where the owner takes over (the silence was first heard after
// walking from there into Hyrule Field). No roll: the A press opened chests at the check spots. Run with
// HOS_AUDIO_STATS=1 HOS_FPS_LOG=1 (and --keep); "audio: N voices started (M with buffers", N - M stuck.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 3000
import log from "longshot/log";
import { age, control, go, wait, type Step } from "./scn_lib.ts";

const ROUNDS = 8;
const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Graveyard", "Graveyard", [-4.7, 82.5, 77.7]],
  ["the Market", "Market", [17.4, 102.1, 58.4]],
  ["Zora's River", "ZoraRiver", [-16.3, 74.9, 28.5]],
  ["Zora's Domain", "ZoraDomain", [27.5, 100.4, -4.9]],
  ["Gerudo Valley", "GerudoValley", [-8.2, 90.4, 35.0]],
  ["Kokiri Forest", "KokiriForest", [-81.8, 122.3, 34.0]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });

const steps: Step[] = [control(), age("child"), control()];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(mark("FF-ON"), wait(2), go(name, folder, at, "C"), wait(8), mark("FF-OFF"), control(1, 30),
      mark(`in ${name}, round ${round}`), wait(2));
  }
}
steps.push(mark("FF-OFF"), mark("end"));
export default steps;
