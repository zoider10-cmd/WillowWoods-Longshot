// The item tests, shop shelves (2026-12-08, the owner: "i also want shelves added to these tests. Note any item that looks
// weird or doesnt function properly when bought. Set the prices to affordable so you can buy out all 8 items each
// test"). The seed rolls each shelf's price (rando_seed.py shop_price): none is set cheap, so Link is given the largest
// wallet and filled (rupee fill on: a green rupee fills it) before each sale. The Kokiri shop's 8 shelves are bought in
// turn: A through the talk, the browse and the sale; the shelf whose "for sale" flag goes 0 is the one bought, its item
// and price noted, a picture of each sale, what Link holds before and after judged (scn_lib.ts didWhat); then RIGHT
// moves the cursor on. Run on any seed with Shops on (the item test seed 777001: shops 1, shelves all).
// within: 900
import player from "longshot/player";
import { state } from "longshot/game";
import { age, control, quiet, didWhat, flag, give, go, holdings, near, note, press, pressUntil, put, shot, soft, turn, wait, judge, type Holdings, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; shelf?: { flag: string; item: string; price: number } };
const ALL = {{checks}} as Check[];
const SHELVES = ALL.filter((c) => c.shelf && c.folder === "KokiriForest");
const SHOP = SHELVES[0]?.at;
let keeper: [number, number, number] | null = null;
let out = new Set<string>();
const sold = () => SHELVES.filter((c) => flag(c.shelf!.flag) === 0 && !out.has(c.id));
const counter = (): [number, number, number] | null => {
  const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1]));
  if (!k || !SHOP) return null;
  keeper = [k[2], k[3], k[4]];
  const dx = SHOP[0] - keeper[0], dz = SHOP[2] - keeper[2], n = Math.hypot(dx, dz) || 1;
  return [keeper[0] + (dx / n) * 2, SHOP[1] - 0.5, keeper[2] + (dz / n) * 2];
};

// (the cursor starts on a shelf of the bottom row, the third from the left with this seed: so it is first taken to the
// bottom-left corner, LEFT 3 and DOWN, which reach it from any shelf since a press at an edge does nothing (no wrap,
// 2026-12-08: the old snake, LEFT 3 from there, visited the bottom-left twice); then each shelf once, a snake over
// the 2 rows of 4)
const HOME = ["DOWN", "LEFT", "LEFT", "LEFT"];
const MOVES = ["RIGHT", "RIGHT", "RIGHT", "UP", "LEFT", "LEFT", "LEFT"];
let start: Holdings | null = null, sales = 0;
const rose = (b: Holdings, a: Holdings) => Object.keys(a.n).filter((k) => (a.n[k] ?? 0) !== (b.n[k] ?? 0)).map((k) => `${k} ${b.n[k]}->${a.n[k]}`)
  .concat(a.maxLife !== b.maxLife ? [`most life ${b.maxLife}->${a.maxLife}`] : [], a.mp !== b.mp ? [`magic ${b.mp}->${a.mp}`] : [],
    a.levels.join() !== b.levels.join() ? [`levels ${b.levels.join("")}->${a.levels.join("")}`] : []);

function visit(n: number): Step[] {
  let before: Holdings | null = null, rupees: number | null = null;
  const paid = () => (player.state()?.rupees ?? rupees) !== rupees;
  return [
    { say: `shelf ${n}: before`, done: () => { before = holdings(); rupees = player.state()?.rupees ?? null; return true; }, anyMode: true },
    // (the sale's presses, exactly: A, "That'll cost N rupees" and its choices; A, "I'll buy!": bought, or the owner's
    // "Sorry, but your bag's full" (a rupee with the wallet full); A below closes either. Pressing A until paid went
    // round the same shelf again and again, and a move made with the "bag's full" line still up was lost, so the
    // cursor stayed on one shelf: the owner saw both, 2026-12-08)
    press("A"), wait(1.5), shot(`shelf${n}-price`),
    press("A"), wait(2.5), shot(`shelf${n}-get`),
    { say: `shelf ${n}: what came`, done: () => {
      if (paid()) { sales++; say2(`sale ${sales} at visit ${n}: paid ${(rupees ?? 0) - (player.state()?.rupees ?? 0)}, ${before ? rose(before, holdings()).join(", ") || "nothing watched rose" : "?"}`); }
      else say2(`visit ${n}: couldn't buy (rupees ${player.state()?.rupees} of ${player.state()?.maxRupees}): left`);
      return true; }, anyMode: true },
    press("A"), wait(2), shot(`shelf${n}-closed`),   // (the "Thank you" or the "bag's full" closed)
    ...(n <= MOVES.length ? [press(MOVES[n - 1]), wait(1.2)] : []),
  ];
}
const say2 = (w: string): void =>{ try { notes.push(w); } catch { /* */ } };
const notes: string[] = [];

const steps: Step[] = SHOP ? [
  control(),
  ...quiet(),
  age("child"),
  control(),
  note("the Kokiri shelves", () => SHELVES.map((c) => [c.name, c.shelf!.item, c.shelf!.price])),
  note("rupees, most", () => [player.state()?.rupees, player.state()?.maxRupees]),
  go("the Kokiri shop", "KokiriForest", SHOP, "C"),
  soft(control(1, 30)),
  put(counter, "2 m from the shopkeeper"),
  turn(() => keeper, "the shopkeeper"),
  wait(1),
  press("A"), wait(3), shot("talk"),     // (the talk)
  press("A"), wait(3), shot("browse"),   // (the line that brings up the choices)
  press("A"), wait(3), shot("browsing"),   // ("I'd like to browse" chosen: the old route's first A did it, by luck; the
                                           // corner moves below, first now, moved the choice to "Let's chat", 2026-12-08)
  { say: "Link's holdings at the start", done: () => { start = holdings(); return true; }, anyMode: true },
  ...HOME.flatMap((b) => [press(b), wait(0.6)]),
  ...Array.from({ length: 8 }, (_, i) => visit(i + 1)).flat(),
  note("the sales", () => notes),
  pressUntil("back in play", ["B", "A"], () => state().mode === "play" && !state().loading, 2.5, 60),
  wait(2),
  note("shelves bought", () => SHELVES.filter((c) => flag(c.shelf!.flag) === 0).map((c) => [c.name, c.shelf!.item])),
  note("shelves left for sale", () => SHELVES.filter((c) => flag(c.shelf!.flag) !== 0).map((c) => [c.name, c.shelf!.item])),
  note("what rose in all", () => (start ? rose(start, holdings()) : "?")),
  ...SHELVES.map((c) => judge(`${c.name} (${c.shelf!.item}): bought and did what it should`, () => {
    if (flag(c.shelf!.flag) !== 0) return "not bought";
    return start ? didWhat(c.shelf!.item, start, holdings()) : "no holdings"; })),
] : [note("no Kokiri shop shelf in this seed", () => null)];
export default steps;
