// Gohma's room by boss shuffle (bug 228, the owner 2026-12-07: "looking up at her" sometimes sent Link back to Dodongo's
// Cavern): Link taken to her by the Debug tab's Go there, then for 4 minutes each change of the boss doors' flag, the
// map, the game's mode and the events shown said in the log (GOHMA lines), while the owner looks up at her. Left running.
// within: 330
import { state, update, flags } from "longshot/game";
import log from "longshot/log";
import player from "longshot/player";
import { BOSS_GO, goToBoss } from "./src/bosses.ts";
import { age, until, wait, type Step } from "./scn_lib.ts";

const FLAG = "IsGet.Pouch_Range_BowAndArrow_Light";   // (the test seed's bossFlag, data/seed.json)
const GOHMA = BOSS_GO.find((b) => b.boss === "Gohma")!;
let asked = false, watching = false, last = "";
function look(): void {
  const st = state();
  let f: unknown = "?";
  try { f = FLAG && flags.has(FLAG) ? flags.get(FLAG) : "none"; } catch (e) { f = `${e}`; }
  const now = `flag ${f}, ${st.mode}${st.loading ? " loading" : ""} in ${st.map}, life ${player.state()?.life ?? "?"}`;
  if (now !== last) { last = now; log.info(`GOHMA ${now}`); }
}

const steps: Step[] = [
  age("child"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "watch the flag", done: () => { if (!watching) { watching = true; update.on(look); } return true; } },
  { say: "Go there: Gohma", done: () => { if (!asked) { asked = true; goToBoss(GOHMA); } return true; } },
  wait(300),
];
export default steps;
