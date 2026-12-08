// The run's stats count a death (35a1d07e, src/stats.ts): Link's life to 0, the game over, Try Again (the runner
// presses A at a game over), and the mod's line for it.
// expect-log: stats: a death \(
// within: 120
import player from "longshot/player";
import { state } from "longshot/game";
import { until, wait, type Step } from "./scn_lib.ts";

const steps: Step[] = [
  until("in play", () => state().mode === "play" && !state().loading, 30),
  wait(2),
  { say: "Link defeated", done: () => { player.kill(); return true; } },
  until("his life at 0", () => player.state()?.life === 0, 10, true),
  wait(8),
  until("back in play after the game over", () => state().mode === "play" && !state().loading && (player.state()?.life ?? 0) > 0, 90, true),
];
export default steps;
