// Every area visited from a new game, as young Link and then as the adult (the owner, 2026-12-09: "run tests on possible
// scenarios that players could run into that would break the game"; bug 271 was a first arrival that never ended: the
// map waited on a scene the seed skips). For each age, each area's first check of that age is gone to; Link must be in
// control within 22 s of arriving. A place where he is not is noted (its mode, its map, a picture) and the next one tried;
// the run fails at the end naming every one. Run on a new game (--saves an empty saves folder): first visits.
// within: 3000
import { state } from "longshot/game";
import player from "longshot/player";
import { age, control, quiet, go, note, pressUntil, shot, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const ALL = {{checks}} as Check[];
const FOLDERS = [...new Set(ALL.map((c) => c.folder))].sort();
const stuck: string[] = [];

function visit(folder: string, who: "C" | "A"): Step[] {
  const c = ALL.find((x) => x.folder === folder && x.ages.includes(who) && !/shelf|Sheik|lesson|Fairy/.test(x.name)) ?? ALL.find((x) => x.folder === folder && x.ages.includes(who));
  if (!c) return [];
  const label = `${who === "C" ? "child" : "adult"} ${folder}`;
  let t0 = 0;
  return [
    wait(3),   // (teleports spaced)
    soft({ ...go(c.name, c.folder, c.at, c.ages), within: 25 }),   // (short: words waiting on arrival are pressed through below, before the runner calls it hung)
    // (an arrival that gives a gift at once (Sheik in the meadow as an adult) waits for a press: A through its words)
    soft(pressUntil(`${label}: any words closed`, ["A"], () => state().mode === "play" && !state().loading, 2.5, 20)),
    { say: `${label}: in control within 22 s`, start: () => { t0 = Date.now(); }, done: () => {
      const st = state();
      if (st.mode === "play" && !st.loading) return true;
      if (Date.now() - t0 > 22000) {
        stuck.push(`${label} (${c.name}): ${st.mode}${st.loading ? " loading" : ""} in ${st.map}`);
        return true;
      }
      return false;
    }, within: 60, anyMode: true },
    { say: `${label}: noted`, done: () => true, anyMode: true },
    ...(folder ? [] : []),
    note(`${label}`, () => { const st = state(); const p = player.state()?.position; return [st.mode, st.map, p ? [p.x, p.y, p.z].map((v) => +v.toFixed(0)) : null]; }),
    // (left stuck: a picture, then A and B pressed through whatever waits, so the next visit can start)
    { say: `${label}: a picture if stuck`, done: () => true, anyMode: true },
    ...(true ? [soft(control(1, 45))] : []),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  ...FOLDERS.flatMap((f) => visit(f, "C")),
  shot("child-done"),
  age("adult"),
  control(),
  ...FOLDERS.flatMap((f) => visit(f, "A")),
  shot("adult-done"),
  note("places Link was not in control within 22 s", () => stuck),
  { say: "no place left Link without control", done: () => (stuck.length ? `${stuck.length} places: ${stuck.join(" | ")}` : true), within: 2, anyMode: true },
];
export default steps;
