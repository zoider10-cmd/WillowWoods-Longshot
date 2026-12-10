// Longshot #3718 (2026-12-10): a save from the pause menu keeps a mod's storage.save. A key of the scenario's own
// (not one of records.ts's, which the mod's restart mend puts back: so nothing of ours hides the result) set in play,
// the game saved by the pause menu (System, Save, Up to Save over the preselected Cancel), then loaded by the menu
// (System, Load, the top save, Up to Yes) and the key read: on Longshot 4.1 and main @ aa910cb it is gone (the menu
// save's new slot taken as a new game: storage emptied, then the empty data committed); with the fix it is kept.
// within: 400
import { state } from "longshot/game";
import { save } from "longshot/storage";
import { age, control, judge, note, press, pressUntil, quiet, shot, until, wait, type Step } from "./scn_lib.ts";

const KEY = "scnMenuSaveProbe";
const STAMP = `probe-${Date.now() % 1000000}`;
const read = () => { try { return [save.slot(), save.get(KEY)]; } catch (e) { return String(e); } };
const menuTo = (label: string, downs: number): Step[] => [
  press("Plus"), wait(2), press("R"), wait(1.2), press("R"), wait(1.2), shot(`${label}-system`),
  ...Array.from({ length: downs }, () => [press("Down"), wait(0.6)]).flat(),
  press("A"), wait(2), shot(`${label}-asked`),
];

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "the probe key set", done: () => { save.set(KEY, STAMP); return true; } },
  note("before the save (slot, key)", read),
  ...menuTo("save", 0),
  press("Up"), wait(0.8), shot("save-confirm"),
  press("A"), wait(4), shot("save-done"),
  pressUntil("back in play after the save", ["B"], () => state().mode === "play", 2, 20),
  wait(3),
  note("after the save (slot, key)", read),
  judge("the key still there after the menu save", () => save.get(KEY) === STAMP ? true : `read ${JSON.stringify(save.get(KEY))}`),
  ...menuTo("load", 1),
  press("A"), wait(1.5), press("Up"), wait(0.8), press("A"), wait(2),
  until("the load begun", () => state().mode !== "paused" || state().loading, 20, true),
  pressUntil("the slot loaded, in play", ["A"], () => state().mode === "play" && !state().loading, 3, 60),
  wait(4), shot("loaded"),
  note("after the load (slot, key)", read),
  judge("the key kept by the menu save's slot", () => save.get(KEY) === STAMP ? true : `read ${JSON.stringify(save.get(KEY))}`),
];
export default steps;
