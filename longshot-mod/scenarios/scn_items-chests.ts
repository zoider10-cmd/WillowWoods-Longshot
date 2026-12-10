// The item tests, chests (2026-12-08, the owner: every item a chest can hold, how it looks and what it does). Run on
// the item test seed 777001 (F:\Games\longshot-ww-test\rando-pins\test_pins.txt) from a new game
// (--saves F:\Games\longshot-ww-test\items-empty-saves). Each chest: Link taken to it, the chest opened, the get scene
// pictured, then what he holds, the Checks page's mark, and what the item should do (scn_lib.ts didWhat). A miss is
// noted and the next chest tried; the run fails at the end naming every miss.
// pins: KokiriForest|(-54.2, 112.3, -40.9) = Item_FairyBless_MPDouble
// pins: KokiriForest|(-53.2, 112.3, -42.1) = Item_Hookshot
// pins: KokiriForest|(-49.3, 112.3, -40.9) = TBox_DekuNutBundle
// pins: KokiriForest|(-50.3, 112.3, -42.0) = Item_Melody_SunSong
// pins: KakarikoVillage|(-41.7, 79.7, 11.4) = Item_Boomerang
// saves: empty (items-empty-saves: tools/overnight.py runs it from them)
// within: 600
import { state } from "longshot/game";
import { age, control, quiet, go, put, holdings, judges, note, press, pressUntil, shot, soft, turn, until, wait, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face: [number, number, number] };
const ALL = {{checks}} as Check[];
// (the pins: the chest's place, its item; the first Doubled Magic before any other, the Hookshot first of its family)
const PINS: [string, [number, number, number], string][] = [
  ["KokiriForest", [-54.2, 112.3, -40.9], "Item_FairyBless_MPDouble"],
  ["KokiriForest", [-53.2, 112.3, -42.1], "Item_Hookshot"],
  ["KokiriForest", [-49.3, 112.3, -40.9], "TBox_DekuNutBundle"],
  ["KokiriForest", [-50.3, 112.3, -42.0], "Item_Melody_SunSong"],
  ["KakarikoVillage", [-41.7, 79.7, 11.4], "Item_Boomerang"],
];
const at = (folder: string, p: [number, number, number]) =>
  ALL.find((c) => c.folder === folder && c.face && Math.hypot(c.face[0] - p[0], c.face[1] - p[1], c.face[2] - p[2]) < 0.3);

function chest(folder: string, p: [number, number, number], item: string): Step[] {
  const c = at(folder, p);
  const label = `chest ${folder} ${p.join(",")} (${item})`;
  if (!c) return [note(`${label}: NO CHECK AT THIS PLACE`, () => null)];
  let before: Holdings | null = null;
  return [
    note(`== ${label}`, () => c.name),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    soft(go(c.name, c.folder, c.at, c.ages)),
    soft(put(() => { const d = Math.hypot(c.at[0] - c.face[0], c.at[2] - c.face[2]) || 1;
      return [c.face[0] + ((c.at[0] - c.face[0]) / d) * 0.9, c.at[1], c.face[2] + ((c.at[2] - c.face[2]) / d) * 0.9]; }, "0.9 m before the chest")),
    soft(turn(c.face)),
    wait(1), press("A"),
    wait(3), shot(`${item}-get`),
    soft(control(2, 40)),
    wait(2), shot(`${item}-after`),
    ...judges(label, item, c.id, () => before),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  ...PINS.flatMap(([f, p, i]) => chest(f, p, i)),
];
export default steps;
