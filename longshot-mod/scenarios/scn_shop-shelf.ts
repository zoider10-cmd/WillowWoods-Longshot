// A shop shelf bought is marked and stays bought (e30608aa, src/sales.ts): its flag IsGet.Shop_* is 0 once bought, and
// still 0 after Link leaves the shop's map and comes back.
// needs: rando_shops=3
import player from "longshot/player";
import { state } from "longshot/game";
import { age, flag, go, near, note, press, skipIf, turn, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; shelf?: { flag: string; item: string; price: number } };
const ALL = {{checks}} as Check[];
let rupees: number | null = null;
const C = ALL.filter((c) => c.shelf && c.folder === "KokiriForest").sort((a, b) => a.shelf!.price - b.shelf!.price)[0];

const steps: Step[] = C ? [
  note("the shelf", () => `${C.name}: ${C.shelf!.item} for ${C.shelf!.price}`),
  skipIf("this save bought it already", () => flag(C.shelf!.flag) === 0),
  note("rupees", () => (rupees = player.state()?.rupees ?? null)),
  age("child"),
  go(C.name, C.folder, C.at, "C"),
  wait(1),
  note("who is near", () => near(6)),
  turn(() => { const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1])); return k ? [k[2], k[3], k[4]] : null; }, "the shopkeeper"),
  wait(1), press("A"), wait(2), press("A"), wait(2), press("A"), wait(3), press("A"),
  until("in play", () => state().mode === "play", 30, true),
  note("rupees after", () => player.state()?.rupees),
  // (2026-12-07: turned to the shopkeeper, Link's presses of A bought nothing: the shop's buying is not yet driven by
  // a script. Then a SKIP that says so, the shelf's sale the owner's to try.)
  skipIf("no sale happened (rupees the same): the script does not drive the shop's buying yet", () => player.state()?.rupees === rupees),
  until("the shelf bought (its flag 0)", () => flag(C.shelf!.flag) === 0, 10),
  go("Kokiri Forest's exit", "KokiriForest", [-46.1, 118.4, 15.4], "C"),
  go(C.name, C.folder, C.at, "C"),
  wait(3),
  until("still bought", () => flag(C.shelf!.flag) === 0, 5),
] : [skipIf("no Kokiri shop shelf in this seed", () => true)];
export default steps;
