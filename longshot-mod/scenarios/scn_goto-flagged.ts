// The three checks the "Go there" sweep flagged (2026-12-09, scn_goto-all-child, paused at 71 of 725): the Bottom of the
// Well's room 5 Gold Skulltula (a scene after Link was put), its Pot #1 (Link 59 m from it), the Death Mountain Crater's
// Gold Skulltula by the trail exit (a scene). Young Link, a new game: each gone to twice, from the area before it and from
// the check before it as the sweep did; where he is, the mode and a picture 1, 4 and 10 s after.
// within: 600
import { state } from "longshot/game";
import player from "longshot/player";
import { age, control, quiet, go, note, shot, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number] };
const ALL = {{checks}} as Check[];
const find = (folder: string, name: string) => ALL.find((c) => c.folder === folder && c.name === name)!;
const where = () => { const st = state(), p = player.state()?.position; return [st.mode, st.map, p ? [p.x, p.y, p.z].map((v) => +v.toFixed(1)) : null]; };

function visit(label: string, c: Check, before?: Check): Step[] {
  return [
    ...(before ? [soft(go(before.name, before.folder, before.at, before.ages)), soft(control(1, 30)), wait(2)] : []),
    note(`${label}: put at`, () => c.at),
    soft({ ...go(c.name, c.folder, c.at, c.ages), within: 40 }),
    wait(1), note(`${label}: 1 s`, where), shot(`${label}-1s`),
    wait(3), note(`${label}: 4 s`, where), shot(`${label}-4s`),
    wait(6), note(`${label}: 10 s`, where), shot(`${label}-10s`),
    soft(control(1, 40)),
  ];
}

const sk5 = find("BottomOfTheWell", "Gold Skulltula, room 5");
const pot1 = find("BottomOfTheWell", "Pot #1");
const crater = find("DeathMountainCrater", "Gold Skulltula, by the Death Mountain Trail exit");
const wellFirst = ALL.filter((c) => c.folder === "BottomOfTheWell" && c.ages.includes("C"))[0];
const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  ...visit("well-skull5-a", sk5),
  ...visit("well-pot1-a", pot1, sk5),
  ...visit("well-pot1-b", pot1, wellFirst),
  ...visit("crater-skull-a", crater),
  ...visit("well-skull5-b", sk5, wellFirst),
];
export default steps;
