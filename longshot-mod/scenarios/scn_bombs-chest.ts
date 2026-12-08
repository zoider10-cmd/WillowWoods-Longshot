// A chest that held bombs, opened with no Bomb Bag, gives no Bomb Bag and no bombs (Willow Woods's bug 42; the owner on
// Longshot, 2026-12-08: "the game gave me 20/20 bombs"). The game adds its own filled bag with a chest's bombs before a
// mod's rule applies, so the seed maker puts no bombs in a chest (tools/rando/rando_seed.py bombs_out_of_chests).
// Written for the test copy's seed 458894: Gerudo Valley's small chest (dc0cbd0ac9f0b18a) drew bombs there before that
// change; another seed: SKIP.
// within: 240
import { state } from "longshot/game";
import { held, remove } from "longshot/items";
import { age, done, flag, go, note, press, skipIf, turn, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; face: [number, number, number] };
const C = ({{checks}} as Check[]).find((c) => c.id === "dc0cbd0ac9f0b18a");
const BAGS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
const bags = () => BAGS.reduce((n, b) => n + (held(b) ?? 0), 0);

const steps: Step[] = C ? [
  skipIf("this save opened it already", () => done(C.id) === true || flag(`IsTreasureBoxOpen.${BigInt("0x" + C.id).toString()}`) === 1),
  age(C.ages.includes("C") ? "child" : "adult"),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  { say: "no Bomb Bag, no bombs", done: () => {
    for (const b of BAGS) { const n = held(b) ?? 0; if (n > 0) remove(b, { count: n }); }
    const bombs = held("Item_Bomb") ?? 0; if (bombs > 0) remove("Item_Bomb", { count: bombs });
    return bags() === 0;
  }, within: 5 },
  go(C.name, C.folder, C.at, C.ages), turn(C.face),
  wait(1), press("A"),
  wait(8), ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(() => [press("A"), wait(1.5)]),
  until("back in play", () => state().mode === "play", 30, true),
  wait(3),
  note("Bomb Bags and bombs held after", () => [bags(), held("Item_Bomb")]),
  until("no Bomb Bag held (none given with the bombs)", () => bags() === 0, 10),
] : [skipIf("not the seed this was written for: Gerudo Valley's big chest is not dc0cbd0ac9f0b18a", () => true)];
export default steps;
