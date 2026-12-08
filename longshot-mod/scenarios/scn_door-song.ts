// Open Door of Time "With the Song of Time": the door opens once Link holds the song and an ocarina (84eccb50,
// src/timedoor.ts): its flags set, and its actor taken out of the Market.
// needs: rando_open_door=2
import { list } from "longshot/actors";
import { state } from "longshot/game";
import { age, flag, give, go, has, until, wait, type Step } from "./scn_lib.ts";
import { DOOR_ACTOR, DOOR_FLAGS } from "./src/timedoor.ts";

const steps: Step[] = [
  age("child"),
  ...(has("Item_Melody_TimeSong") ? [] : [give("Item_Melody_TimeSong")]),
  ...(has("Item_Ocarina_Fairy") || has("Item_Ocarina_Time") ? [] : [give("Item_Ocarina_Fairy")]),
  wait(2),
  until("the door's flags set", () => DOOR_FLAGS.every((f) => flag(f) === 1), 10),
  go("before the Door of Time", "Market", [118.4, 104.9, -28.0], "C"),
  wait(3),
  until("no door in the Temple of Time", () => (state().map ?? "").startsWith("Market") && list({ file: DOOR_ACTOR }).length === 0, 10),
];
export default steps;
