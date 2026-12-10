// Each supply a pot can hold, broken out of a pot with its holder held and room in it (scn_pot-nuts-bag, 2026-12-09: a nut
// pot with the nut bag held dropped a green rupee). Market pots #1-#5 pinned to nuts, sticks, seeds, bombs and arrows; the
// holders given first, then room made in each; for each pot: the new actors near it and the count before and after.
// pins: Market: Pot #1 = TBox_DekuNutBundle
// pins: Market: Pot #2 = Item_DekuStickBundle_Small
// pins: Market: Pot #3 = Item_ScrubBusinessSeed
// pins: Market: Pot #4 = Item_BombBundle_Small
// pins: Market: Pot #5 = TBox_ArrowBundle_Medium
// within: 400
import { damage, list } from "longshot/actors";
import { state } from "longshot/game";
import { held, remove } from "longshot/items";
import player from "longshot/player";
import { age, control, quiet, give, go, judge, note, soft, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; potActor?: string };
const ALL = {{checks}} as Check[];
const POTS: [string, string, string][] = [["Pot #1", "Item_DekuNut", "Nut"], ["Pot #2", "Item_DekuStick", "Stick"], ["Pot #3", "Item_DekuSeed", "Seed"],
  ["Pot #4", "Item_Bomb", "Bomb"], ["Pot #5", "Item_Arrow_Normal", "Arrow"]];

function one(name: string, counted: string, word: string): Step[] {
  const C = ALL.find((c) => c.folder === "Market" && c.name === name)!;
  const at = { x: C.at[0], y: C.at[1], z: C.at[2] };
  const near = () => list({ near: { position: at, within: 8 }, nearest: true, limit: 128 });
  let seen = new Set<string>(), n0 = 0;
  return [
    wait(4),
    go(C.name, C.folder, C.at, C.ages), soft(control(1, 30)), wait(2),
    // (a holder given comes full (seeds 30, bombs 20, arrows 30): room made first, else the pot's supply can't come;
    //  the overnight run 2026-12-09 saw 30 -> 30)
    { say: `${name}: room made in the holder`, done: () => { for (let i = 0; i < 10 && (held(counted) ?? 0) > 0; i++) remove(counted); return true; } },
    { say: `${name}: what is near noted`, done: () => { seen = new Set(near().map((a) => a.key)); n0 = held(counted) ?? 0; return true; } },
    soft({ say: `${name}: hit until it breaks`, done: () => {
      const q = near().find((a) => a.file === C.potActor), m = list({ type: "Player", limit: 1 })[0];
      if (!q) return true;
      if (m) damage(q.actor, 10, m.actor);
      return false;
    }, within: 15, anyMode: true }),
    wait(4),
    soft(control(1, 30)),   // (a first bag's "You got" words wait for A: the retest 2026-12-10 hung on the stick bag's)
    note(`${name} (${word}): new actors near, ${counted} before and after`, () => [near().filter((a) => !seen.has(a.key)).map((a) => a.file), n0, held(counted)]),
    judge(`${name}: the pot's ${word} came`, () => ((held(counted) ?? 0) > n0 || near().some((a) => !seen.has(a.key) && new RegExp(word).test(a.file ?? "")) ? true : `${counted} ${n0} -> ${held(counted)}, none lying`)),
  ];
}

const steps: Step[] = [
  control(), ...quiet(), age("child"), control(),
  until("in play", () => state().mode === "play" && !state().loading, 30),
  give("Item_NutBag_Small"), give("Item_StickBag_Small"), give("Item_Range_SlingShot"), give("Item_BombBag_Small"), give("Item_Range_Bow"),
  wait(4),
  note("held at the start", () => ["Item_DekuNut", "Item_DekuStick", "Item_DekuSeed", "Item_Bomb", "Item_Arrow_Normal", "Item_BulletBag_Small", "Item_Quiver_Small"].map((i) => [i, held(i)])),
  ...POTS.flatMap(([n, c, w]) => one(n, c, w)),
];
export default steps;
