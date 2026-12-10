// Can Link travel out of the Haunted Wasteland by the Checks page's Go there? (scn_visit-all, 2026-12-09: young Link gone
// there, every later teleport was dropped by the game, "request sent, result 0x0 ... dropped by the game", and Go there
// said "another teleport is still in progress" for the rest of the run.) Each age: gone to the Wasteland's first check,
// then to Hyrule Field's Lon Lon chest; where he is after is noted. Young Link is refused the trip since bug 279.
// within: 400
import { state } from "longshot/game";
import player from "longshot/player";
import { goThere } from "./src/goto.ts";
import { age, control, quiet, go, judge, note, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const ALL = {{checks}} as Check[];
const where = () => { const p = player.state()?.position; return [state().mode, state().map, p ? [p.x, p.y, p.z].map((v) => +v.toFixed(0)) : null]; };

function trip(who: "C" | "A"): Step[] {
  const w = ALL.find((c) => c.folder === "HountedWasteland" && c.ages.includes(who));
  const f = ALL.find((c) => c.folder === "HyruleField" && /Lon Lon Ranch/.test(c.name) && c.ages.includes(who))!;
  const label = who === "C" ? "child" : "adult";
  if (!w) return [note(`${label}: no Wasteland check for this age`, () => null)];
  // (bug 279, 52a2ea49: young Link is not taken to the Wasteland, as he could not travel out; Go there says to change age.
  //  So a child's trip is the refusal: tried, and he stays out of the Wasteland)
  if (who === "C") return [
    note(`${label}: the Wasteland's check, its ages`, () => [w.name, w.ages]),
    wait(4),
    { say: `${label}: the Checks page's Go there to the Wasteland (to be refused)`, done: () => { goThere({ name: w.name, folder: w.folder, ages: w.ages, at: w.at }); return true; } },
    wait(10),
    note(`${label}: after the refused trip`, where),
    judge(`${label}: not taken to the Wasteland`, () => (/HountedWasteland/.test(state().map ?? "") ? `in ${state().map}` : true)),
  ];
  return [
    note(`${label}: the Wasteland's check, its ages`, () => [w.name, w.ages]),
    wait(4),
    soft(go(w.name, w.folder, w.at, w.ages)),
    soft(control(1, 30)),
    note(`${label}: in the Wasteland`, where),
    wait(10),
    soft(go(f.name, f.folder, f.at, f.ages)),
    soft(control(1, 30)),
    note(`${label}: after going to Hyrule Field`, where),
    judge(`${label}: out of the Wasteland`, () => (/HyruleField/.test(state().map ?? "") ? true : `still in ${state().map}`)),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("adult"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  ...trip("A"),
  age("child"),
  control(),
  ...trip("C"),
];
export default steps;
