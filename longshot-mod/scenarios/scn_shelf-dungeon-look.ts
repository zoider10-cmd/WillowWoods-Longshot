// How dungeon items stand on a shop's shelf (placement 64, the owner 2026-12-09: "check their sizes"): the Kokiri shop's
// shelves pictured from the counter. Made with the seed maker's test switches in the environment (RANDO_TEST_SHOPS: the
// items on the Kokiri shop's first shelves; RANDO_TEST_TURNS, RANDO_TEST_SCALES, RANDO_TEST_LIFTS: tried values), the
// seed's folder under scenario-seeds deleted first so it is made again.
// needs: placement=64 rando_shops=3 rando_keyrings=0 rando_keys=2 rando_boss_keys=1 rando_maps=1
// within: 200
import { state } from "longshot/game";
import { age, control, quiet, go, near, note, press, pressUntil, put, shot, soft, turn, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; at: [number, number, number]; shelf?: { flag: string; item: string } };
const SHELVES = ({{checks}} as Check[]).filter((c) => c.shelf && c.name.startsWith("The Kokiri shop:"));
const SHOP = SHELVES[0]?.at;
let keeper: [number, number, number] | null = null;
const counter = (): [number, number, number] | null => {
  const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1]));
  if (!k || !SHOP) return null;
  keeper = [k[2], k[3], k[4]];
  const dx = SHOP[0] - keeper[0], dz = SHOP[2] - keeper[2], n = Math.hypot(dx, dz) || 1;
  return [keeper[0] + (dx / n) * 2, SHOP[1] - 0.5, keeper[2] + (dz / n) * 2];
};

const steps: Step[] = [
  control(),
  ...quiet(),
  age("child"),
  control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  note("the shelves", () => SHELVES.map((c) => [c.name.slice(17, 24), c.shelf!.item])),
  go("The Kokiri shop", "KokiriForest", SHOP!, "C"),
  soft(control(1, 30)),
  put(counter, "2 m from the shopkeeper"),
  turn(() => keeper, "the shopkeeper"),
  wait(1),
  press("A"), wait(3.5),
  shot("shelves"),
  press("A"), wait(3),      // (browse: the cursor's shelf, close)
  shot("browse1"),
  press("RIGHT"), wait(1.5), shot("browse2"),
  press("DOWN"), wait(1.5), shot("browse3"),
  press("LEFT"), wait(1.5), shot("browse4"),
  pressUntil("back in play", ["B"], () => state().mode === "play" && !state().loading, 2.5, 40),
];
export default steps;
