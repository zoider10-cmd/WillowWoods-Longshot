// "Go there" to every check of the seed as the child, area by area (the owner, 2026-12-09: "scenarios that players could
// run into that would break the game"): after each, 4 s later, is Link in play within 6 m of where he was put? One that
// leaves him elsewhere (fallen out of the map and brought back, in a wall, a scene that never ends) is listed; the run
// goes on. Shop shelves share a place: one per shop. From a new game (--saves an empty saves folder).
// within: 9000
import { flags, state } from "longshot/game";
import player from "longshot/player";
import log from "longshot/log";
import { age, control, quiet, go, note, pressUntil, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const WHO = "C";
const seenAt = new Set<string>();
const ALL = ({{checks}} as Check[]).filter((c) => c.ages.includes(WHO) && !(WHO === "C" && c.folder === "HountedWasteland"))
  .filter((c) => { const k = c.folder + c.at.join(","); if (seenAt.has(k)) return false; seenAt.add(k); return true; })
  .sort((a, b) => (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0));
const bad: string[] = [];
// (Link kept alive: his hearts refilled before and after each trip (a mod may not raise his most life:
//  PlayerStatus.MaxLife is on Longshot's deny list). Enemies by a check and the crater's heat killed him
//  in the first sweep, 2026-12-09, and each death was listed as the check's)
const heal: Step = { say: "hearts full", done: () => { try { player.set({ life: flags.get("PlayerStatus.MaxLife") }); } catch { /* (not in play) */ } return true; }, anyMode: true };

function one(c: Check, first: boolean): Step[] {
  return [
    ...(first ? [wait(6)] : []),   // (a new area: the teleports spaced; within it Link is put at once)
    heal,
    soft({ ...go(c.name, c.folder, c.at, c.ages), within: 25 }),
    soft(pressUntil(`${c.folder} ${c.name}: any words closed`, ["A"], () => state().mode === "play" && !state().loading, 2.5, 20)),
    heal,
    wait(4),
    { say: `${c.folder} ${c.name}: where Link is`, done: () => {
      const st = state(), p = player.state()?.position;
      const d = p ? Math.hypot(p.x - c.at[0], p.y - c.at[1], p.z - c.at[2]) : -1;
      if (st.mode !== "play" || st.loading || d < 0 || d > 6) {
        const s = `${c.folder} | ${c.name} | ${st.mode}${st.loading ? " loading" : ""} in ${st.map} | ${d < 0 ? "no place" : d.toFixed(1) + " m off"} | put ${c.at.join(" ")} | at ${p ? [p.x, p.y, p.z].map((v) => v.toFixed(1)).join(" ") : "?"}`;
        bad.push(s); log.info(`GOTO-BAD ${s}`);
      }
      return true;
    }, within: 3, anyMode: true },
    soft(control(1, 30)),
  ];
}

const steps: Step[] = [
  control(), ...quiet(), age(WHO === "C" ? "child" : "adult"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("checks to go to", () => ALL.length),
  ...ALL.flatMap((c, i) => one(c, i === 0 || ALL[i - 1].folder !== c.folder)),
  note("checks that left Link elsewhere", () => bad),
  { say: "every Go there left Link at the check", done: () => (bad.length ? `${bad.length} did not` : true), within: 2, anyMode: true },
];
export default steps;
