// The item tests' start (2026-12-08): a new game on the item test seed (777001, F:\Games\longshot-ww-test\rando-pins),
// begun from an empty saves folder (--saves F:\Games\longshot-ww-test\items-empty-saves): where Link is, what he holds.
// saves: empty (items-empty-saves: tools/overnight.py runs it from them)
// within: 120
import { state } from "longshot/game";
import player from "longshot/player";
import { has, note, shot, until, wait, type Step } from "./scn_lib.ts";

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 60),
  wait(2),
  note("the map and place", () => [state().map, player.state()?.position]),
  note("sword, shield, ocarina, bottle", () => [has("Weapon_Sword_Kokiri"), has("Item_Shield_Deku"), has("Item_Ocarina_Fairy"), has("Item_Bottle")]),
  shot("start"),
];
export default steps;
