// Saving by the pause menu, as a player does (for the save-and-reload test, 2026-12-09: the mod's records are kept with
// the slot and committed only when the game writes its save, and no API asks the game to save). The menu opened, R to
// its System page, each step pictured; then A on the first option, pictured.
// within: 120
import { state } from "longshot/game";
import { save } from "longshot/storage";
import { age, control, quiet, note, press, shot, until, wait, type Step } from "./scn_lib.ts";
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("the slot before", () => save.slot()),
  press("Plus"), wait(2), shot("p0"),
  press("R"), wait(1.2), shot("p1"),
  press("R"), wait(1.2), shot("p2"),
  press("R"), wait(1.2), shot("p3"),
  press("R"), wait(1.2), shot("p4"),
  press("A"), wait(2), shot("a1"),
  note("mode", () => state().mode),
];
export default steps;
