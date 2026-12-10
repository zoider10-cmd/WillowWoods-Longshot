// The item tests, lying Pieces of Heart (2026-12-08, the owner: every item a lying Piece of Heart can hold, how it looks
// and what it does). Run on the item test seed 777001 (F:\Games\longshot-ww-test\rando-pins\test_pins.txt) from a new
// game (--saves F:\Games\longshot-ww-test\items-empty-saves). Each piece: Link taken to it and put on it, the get scene
// pictured, then what he holds, the Checks page's mark, what the item should do, and that no piece or heart came too.
// pins: HyruleField|(-157.2, 150.9, 266.4) = Item_GlassTruth
// pins: GerudoValley|(4.9, 59.2, -78.2) = Item_BombBundle_Small
// pins: ZoraRiver|(-4.0, 111.4, -34.3) = TBox_DekuNutBundle
// saves: empty (items-empty-saves: tools/overnight.py runs it from them)
// within: 600
import { age, control, quiet, go, press, near as around, holdings, judges, note, put, shot, soft, wait, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face: [number, number, number] };
const ALL = {{checks}} as Check[];
const PINS: [string, [number, number, number], string][] = [
  ["HyruleField", [-157.2, 150.9, 266.4], "Item_GlassTruth"],
  ["GerudoValley", [4.9, 59.2, -78.2], "Item_BombBundle_Small"],
  ["ZoraRiver", [-4.0, 111.4, -34.3], "TBox_DekuNutBundle"],
];
const near = (a: [number, number, number] | undefined, p: [number, number, number]) => !!a && Math.hypot(a[0] - p[0], a[1] - p[1], a[2] - p[2]) < 0.3;
const at = (folder: string, p: [number, number, number]) =>
  ALL.find((c) => c.folder === folder && (near(c.face, p) || near(c.at, p)));

function piece(folder: string, p: [number, number, number], item: string): Step[] {
  const c = at(folder, p);
  const label = `piece ${folder} ${p.join(",")} (${item})`;
  if (!c) return [note(`${label}: NO CHECK AT THIS PLACE`, () => null)];
  let before: Holdings | null = null;
  return [
    note(`== ${label}`, () => c.name),
    { say: `${label}: what Link holds before`, done: () => { before = holdings(); return true; } },
    soft(go(c.name, c.folder, c.at, c.ages)),
    wait(1), shot(`${item}-lying`),
    soft(put(p, "on the piece")),
    note(`${label}: near`, () => around(8)),
    wait(1), press("A"),
    wait(3), shot(`${item}-get`),
    soft(control(2, 40)),
    wait(2), shot(`${item}-after`),
    ...judges(label, item, c.id, () => before, true),
  ];
}

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  ...PINS.flatMap(([f, q, i]) => piece(f, q, i)),
];
export default steps;
