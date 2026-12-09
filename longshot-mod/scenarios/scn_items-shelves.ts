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

const MOVES = ["LEFT", "LEFT", "LEFT", "UP", "RIGHT", "RIGHT", "RIGHT", "DOWN"];   // (a snake over the 2 rows of 4)
let start: Holdings | null = null, sales = 0;
const rose = (b: Holdings, a: Holdings) => Object.keys(a.n).filter((k) => (a.n[k] ?? 0) !== (b.n[k] ?? 0)).map((k) => `${k} ${b.n[k]}->${a.n[k]}`)
  .concat(a.maxLife !== b.maxLife ? [`most life ${b.maxLife}->${a.maxLife}`] : [], a.mp !== b.mp ? [`magic ${b.mp}->${a.mp}`] : [],
    a.levels.join() !== b.levels.join() ? [`levels ${b.levels.join("")}->${a.levels.join("")}`] : []);

function visit(n: number): Step[] {
  let before: Holdings | null = null, rupees: number | null = null;
  const paid = () => (player.state()?.rupees ?? rupees) !== rupees;
  return [
    { say: `shelf ${n}: before`, done: () => { before = holdings(); rupees = player.state()?.rupees ?? null; return true; }, anyMode: true },
    soft(pressUntil(`shelf ${n}: bought`, ["A"], paid, 2, 9)),
    wait(1.5), shot(`shelf${n}-get`),
    { say: `shelf ${n}: what came`, done: () => {
      if (paid()) { sales++; say2(`sale ${sales} at visit ${n}: paid ${(rupees ?? 0) - (player.state()?.rupees ?? 0)}, ${before ? rose(before, holdings()).join(", ") || "nothing watched rose" : "?"}`); }
      return true; }, anyMode: true },
    press("A"), wait(2), shot(`shelf${n}-closed`),   // (the "Thank you" or "sold out" closed)
    press(MOVES[(n - 1) % MOVES.length]), wait(1.2),
  ];
}
const say2 = (w: string): void => { try { notes.push(w); } catch { /* */ } };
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
  press("A"), wait(3), shot("browse"),   // ("I'd like to browse")
  { say: "Link's holdings at the start", done: () => { start = holdings(); return true; }, anyMode: true },
  ...Array.from({ length: 16 }, (_, i) => visit(i + 1)).flat(),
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
