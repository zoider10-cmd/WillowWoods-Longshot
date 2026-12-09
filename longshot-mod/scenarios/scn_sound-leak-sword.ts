// Bug 257, the quick recipe with the sword (the owner, 2026-12-08: "start a fresh game with the kokiri sword, repeat
// every step that has caused the silent bug, swing the sword at every step"). The Kokiri Sword is given, then the
// run waits (up to 5 min) for the owner to put it on B in the menu (the mod API cannot equip it). Then sound-leak-fast:
// fast forward held throughout (tools/hold_f2.ps1, from FF-ON), Goron City -> Death Mountain Trail -> Kakariko -> the
// Lost Woods, with two swings (B) on arrival in each, marked "leak-test: SWING". Run with HOS_AUDIO_STATS=1.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.
// within: 3000
import { flags } from "longshot/game";
import log from "longshot/log";
import { age, control, go, press, wait, type Step } from "./scn_lib.ts";

const ROUNDS = 12;
const PLACES: [string, string, [number, number, number]][] = [
  ["Goron City", "GoronCity", [-50.9, 94.8, 32.0]],
  ["Death Mountain Trail", "DeathMountainTrail", [-29.4, 120.3, 44.4]],
  ["Kakariko", "KakarikoVillage", [-40.5, 79.7, 11.8]],
  ["the Lost Woods", "LostWood", [-48.2, 104.5, 71.5]],
];
const mark = (words: string): Step => ({ say: words, done: () => { log.info(`leak-test: ${words}`); return true; }, anyMode: true });
let seen = "";
const equipped = (): boolean => {
  let v: unknown = "none";
  try { v = flags.has("PlayerStatus.EquipWeapon") ? flags.get("PlayerStatus.EquipWeapon") : "none"; } catch (e) { v = `${e}`; }
  const t = JSON.stringify(v);
  if (t !== seen) { seen = t; log.info(`leak-test: EquipWeapon is ${t}`); }
  return /Sword/i.test(t) || (typeof v === "number" && v > 0);
};
const swing = (): Step[] => [mark("SWING"), press("B", 8), wait(0.8), press("B", 8), wait(0.8)];

const steps: Step[] = [control(), age("child"), control(),
  wait(1),

  // (the equip wait is gone: PlayerStatus.EquipWeapon does not exist; the owner equips by hand before the run)
  wait(2), ...swing(), mark("FF-ON"), wait(1)];
for (let round = 1; round <= ROUNDS; round++) {
  for (const [name, folder, at] of PLACES) {
    steps.push(go(name, folder, at, "C"), wait(3), control(1, 30), ...swing(), mark(`in ${name}, round ${round}`));
  }
}
steps.push(mark("FF-OFF"), ...swing(), mark("end"));
export default steps;
