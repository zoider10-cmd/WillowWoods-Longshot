// A shop shelf bought is marked and stays bought (e30608aa, src/sales.ts): its "still for sale" flag is 0 once bought
// (written when Link is back in play), and still 0 after he leaves the shop's map and comes back.
// needs: rando_shops=3
// expect-log: sales: The Kokiri shop: shelf \d+, \d+ rupees bought
// within: 240
// The way in (seen 2026-12-07): Link put 2 m from the Kokiri shopkeeper, facing him: A talks; A "I'd like to browse";
// A buys the shelf the cursor starts on (a Piece of Heart for 10 here), its words and "You got" closed by A; B and A
// leave the shelves. Which shelf is not chosen: the one whose flag goes 0 is the one bought, at the rupees paid.
// (Travel to Kokiri Forest from inside it played a Saria scene: out and back by Hyrule Field.)
import player from "longshot/player";
import { state } from "longshot/game";
import { age, flag, go, near, note, press, pressUntil, put, skipIf, turn, until, wait, type Step } from "./scn_lib.ts";

type Check = { id: string; name: string; folder: string; ages: string; at: [number, number, number]; shelf?: { flag: string; item: string; price: number } };
const ALL = {{checks}} as Check[];
const SHELVES = ALL.filter((c) => c.shelf && c.folder === "KokiriForest");
const SHOP = SHELVES[0]?.at;
const RUPEE_WORTH: Record<string, number> = { Rupee_Green: 1, Rupee_Blue: 5, Rupee_Red: 20, Rupee_Purple: 50, Rupee_Gold: 200 };
let rupees: number | null = null;
let forSale: string[] = [];
let keeper: [number, number, number] | null = null;
const out = (): Check[] => SHELVES.filter((c) => forSale.includes(c.id) && flag(c.shelf!.flag) === 0);
// (2 m from the shopkeeper, on the line from him to where Go there puts Link: A reaches him there, not from 2.7 m)
const counter = (): [number, number, number] | null => {
  const k = near(8, "NpcCommon").find((a) => /Shop/.test(a[1]));
  if (!k || !SHOP) return null;
  keeper = [k[2], k[3], k[4]];
  const dx = SHOP[0] - keeper[0], dz = SHOP[2] - keeper[2], n = Math.hypot(dx, dz) || 1;
  return [keeper[0] + (dx / n) * 2, SHOP[1] - 0.5, keeper[2] + (dz / n) * 2];
};

const steps: Step[] = SHOP ? [
  note("shelves for sale", () => (forSale = SHELVES.filter((c) => flag(c.shelf!.flag) !== 0).map((c) => c.id)).length),
  skipIf("every Kokiri shelf is bought in this save", () => forSale.length === 0),
  age("child"),
  // (a full wallet can't take a shelf's rupee: the keeper says "Actually..." and nothing is paid, the retest 2026-12-10;
  //  the wallet halved first, room for any shelf and the rupees for its price)
  { say: "room in the wallet", done: () => { const r = player.state()?.rupees ?? 0; return r <= 100 ? true : player.set({ rupees: 100 }); } },
  note("rupees", () => (rupees = player.state()?.rupees ?? null)),
  go("the Kokiri shop", "KokiriForest", SHOP, "C"),
  wait(1),
  put(counter, "2 m from the shopkeeper"),
  turn(() => keeper, "the shopkeeper"),
  wait(1),
  press("A"), wait(3),        // (the talk)
  press("A"), wait(3),        // ("I'd like to browse")
  // (the shelf under the cursor, its words, "You got": paid as the last closes)
  pressUntil("the rupees paid", ["A"], () => (player.state()?.rupees ?? rupees) !== rupees, 3, 60),
  // (what it says after, "sold out" over the shelves, the shelves left, goodbye)
  pressUntil("back in play", ["B", "A"], () => state().mode === "play" && !state().loading, 2.5, 60),
  note("rupees after", () => player.state()?.rupees),
  skipIf("no sale happened (rupees the same): the shop's screens went another way", () => player.state()?.rupees === rupees),
  until("one shelf's flag out", () => out().length === 1 || (out().length > 1 ? `${out().length} shelves out` : false), 15),
  note("the shelf bought", () => out().map((c) => `${c.name}: ${c.shelf!.item}`)),
  // (a shelf of rupees gives its own back after the price: the Red Rupee for 10, 100 -> 110, the retest 2026-12-10)
  until("its price paid", () => { const sh = out()[0]?.shelf; if (!sh) return false;
    const back = RUPEE_WORTH[sh.item.replace(/^(TBox|Item)_/, "")] ?? 0;
    return (rupees ?? 0) - (player.state()?.rupees ?? 0) === sh.price - back; }, 5),
  go("Hyrule Field (out of the shop's map)", "HyruleField", [-152.2, 162.0, 266.6], "C"),
  go("the Kokiri shop", "KokiriForest", SHOP, "C"),
  wait(3),
  until("still bought", () => out().length === 1, 5),
] : [skipIf("no Kokiri shop shelf in this seed", () => true)];
export default steps;
