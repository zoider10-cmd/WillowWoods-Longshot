// A Heart Container bought in a shop shows its heart (bug 262; the owner, 2026-12-08: "buying a heart container from the
// shop didnt increase my max hearts", "they show now after becomeing adult": the game's most life rose at once, only the
// hearts drawn waited). A shop's 8 shelves bought (the test profile's seed 1305684517 has Obj_Heart_Container on the
// Kokiri shop's shelf 5 and the Bazaar's shelf 4, 10 rupees), as scn_items-shelves buys them; back in play a picture of the hearts, then Link's life written
// (player.set: does that redraw them?), a picture again, then a door out and in, a picture again. The pictures decide.
// within: 600
import player from "longshot/player";
import { state } from "longshot/game";
import { age, control, quiet, flag, go, near, note, press, pressUntil, put, shot, soft, turn, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; shelf?: { flag: string; item: string; price: number } };
const ALL = {{checks}} as Check[];
const SHOP_NAME = "The Kokiri shop";   // (the owner bought theirs in the Market: the Potion Shop and the Bazaar; the Kokiri shop showed it at once)
const SHELVES = ALL.filter((c) => c.shelf && c.name.startsWith(SHOP_NAME + ":"));
const HC = SHELVES.find((c) => c.shelf!.item === "Obj_Heart_Container");
const SHOP = SHELVES[0]?.at;
let keeper: [number, number, number] | null = null;
const counter = (): [number, number, number] | null => {
  const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1]));
  if (!k || !SHOP) return null;
  keeper = [k[2], k[3], k[4]];
  const dx = SHOP[0] - keeper[0], dz = SHOP[2] - keeper[2], n = Math.hypot(dx, dz) || 1;
  return [keeper[0] + (dx / n) * 2, SHOP[1] - 0.5, keeper[2] + (dz / n) * 2];
};
const HOME = ["DOWN", "LEFT", "LEFT", "LEFT"];
const MOVES = ["RIGHT", "RIGHT", "RIGHT", "UP", "LEFT", "LEFT", "LEFT"];
const most = () => player.state()?.maxLife ?? null;
let mostAtStart: number | null = null, shownAt: number | null = null;

function visit(n: number): Step[] {
  let before: number | null = null;
  return [
    { say: `shelf ${n}: before`, done: () => { before = most(); return true; }, anyMode: true },
    press("A"), wait(1.5),
    press("A"), wait(2.5),
    { say: `shelf ${n}: most life`, done: () => { if (most() !== before) { shownAt = n; } return true; }, anyMode: true },
    shot(`shelf${n}`),
    press("A"), wait(2),
    ...(n <= MOVES.length ? [press(MOVES[n - 1]), wait(1.2)] : []),
  ];
}

const steps: Step[] = SHOP && HC ? [
  control(),
  ...quiet(),
  age("child"),
  control(),
  { say: "99 rupees", done: () => player.set({ rupees: 99 }), within: 5 },
  { say: "most life at the start", done: () => { mostAtStart = most(); return mostAtStart !== null; }, within: 5 },
  note("the shelves", () => SHELVES.map((c) => [c.name, c.shelf!.item])),
  go(SHOP_NAME, SHELVES[0]?.folder ?? "Market", SHOP, "C"),
  soft(control(1, 30)),
  put(counter, "2 m from the shopkeeper"),
  turn(() => keeper, "the shopkeeper"),
  wait(1),
  press("A"), wait(3),
  press("A"), wait(3),
  press("A"), wait(3),
  ...HOME.flatMap((b) => [press(b), wait(0.6)]),
  ...Array.from({ length: 8 }, (_, i) => visit(i + 1)).flat(),
  pressUntil("back in play", ["B"], () => state().mode === "play" && !state().loading, 2.5, 60),   // (B alone: A by the shop talks to the training dummy again)
  wait(3),
  note("most life: start, now; the Heart Container's shelf bought; the visit its rise was seen at", () => [mostAtStart, most(), flag(HC.shelf!.flag) === 0, shownAt]),
  shot("hearts-in-play"),
  { say: "Link's life written (full)", done: () => { const m = most(); return m !== null && player.set({ life: m }); }, within: 5 },
  wait(2),
  shot("hearts-after-life-write"),
] : [note("no Heart Container on a shelf of that shop in this seed", () => null)];
export default steps;
