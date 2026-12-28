// "shelf N" of a shop as the player sees it (bug 1085): the upper board from left to right is 1 to 4, the lower one 5 to
// 8, in every shop. The seed's files number the shelves in the order the seed maker deals them, and stay as they are: only
// the words shown change, so no seed, id, price or bought mark can.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import * as checks from "../src/checks.ts";
import { tablesOf } from "./checks.test.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";

const { byArea, readChecks } = checks;
/** (absent before the cure: the text as the seed has it) */
const numberedShelves = (checks as { numberedShelves?: typeof checks.numberedShelves }).numberedShelves ?? ((text: string | null | undefined) => text);

type Shop = { f: { key: string; name: string; slots: [number, string][]; rest: [number, string][] } };
/** The game's places of a shop from left to right, the upper board then the lower: read from the eight shops' own maps
 *  (each ware's place against the way its keeper looks), the same in all of them, for a child and an adult. */
const LIE = [0, 1, 4, 5, 2, 3, 6, 7];
const SHIELD = 6;

/** Each shop's shelves as the seed maker names them (logic/src/needs.ts), with their places in the game. */
function dealt(every: boolean, shield: boolean): { shop: string; name: string; place: number }[] {
  const consts = (tablesOf(NEW_PLACEMENT) as unknown as { consts: { SHOPS: Shop[]; SHOPS_JOINT: { m: [string, Shop][] }; SHIELD_SHELF: [string, number, string] } }).consts;
  if (consts.SHIELD_SHELF[1] !== SHIELD) throw new Error("the shield's place moved");
  const shops = new Map([...consts.SHOPS, ...consts.SHOPS_JOINT.m.map(([, s]) => s)].map((s) => [s.f.key === "bombchu" ? "the Bombchu Shop (at night)" : s.f.name, s.f] as const));
  return [...shops].flatMap(([shop, f]) => [...f.slots, ...(every ? f.rest : []), ...(shield && f.key === "kokiri" ? [[SHIELD, ""] as const] : [])]
    .map(([place], i) => ({ shop, name: `${shop}: shelf ${i + 1}, ${10 * (i + 1)} rupees`, place })));
}
const big = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const numberIn = (s: string): number => Number(/: shelf (\d+), /.exec(s)![1]);

const CASES = [[false, false], [false, true], [true, false], [true, true]] as const;

export default {
  "bug 1085: a shop's shelves are numbered as they lie, from left to right, in every shop and with every way of shuffling them": (_game, assert) => {
    for (const [every, shield] of CASES) {
      const all = dealt(every, shield);
      assert.equal(new Set(all.map((x) => x.shop)).size, 8, "eight shops");
      const files = { "checks.txt": all.map((x) => `Town|${big(x.name)}|Town|CA|0.0 0.0 0.0|-|-|Item_Bottle`).join("\n"),
        "shelf_flags.txt": all.map((x, i) => `${big(x.name)}|${(i + 1).toString(16).padStart(8, "0")}|Flag_${i}`).join("\n") };
      const cs = readChecks(files);
      assert.equal(cs.length, all.length);
      cs.forEach((c, i) => {
        const x = all[i];
        assert.equal(numberIn(c.name), LIE.indexOf(x.place) + 1, `${x.name}, place ${x.place}, shown ${c.name}`);
        // (nothing but the number: the shop, its price, its id and its flag are the seed's)
        assert.equal(c.name.replace(/shelf \d+/, ""), big(x.name).replace(/shelf \d+/, ""));
        assert.deepEqual([c.id, c.shelf], [`shelf-${(i + 1).toString(16).padStart(8, "0")}`, { flag: `Flag_${i}`, item: "Item_Bottle", price: 10 * (numberIn(x.name)) }]);
      });
      // (listed in that order in an area)
      const shown = byArea(cs)[0].checks;
      for (const shop of new Set(all.map((x) => big(x.shop)))) {
        const ns = shown.filter((c) => c.name.startsWith(shop + ": ")).map((c) => numberIn(c.name));
        assert.deepEqual(ns, [...ns].sort((a, b) => a - b), shop);
      }
      assert.deepEqual(new Set(shown), new Set(cs), "the same checks");
      // the spoiler's lines: the same shelf by the same number, the rest of the text as it is
      const spoiler = ["seed 7, chests 3", "Town", ...all.map((x) => `  shop                   ${x.name} TBox_Rupee_Red             -> Item_Bottle`), "  1. Item_Bottle"].join("\r\n");
      const told = checks.shelvesInOrder(numberedShelves(spoiler, files["checks.txt"]))!;
      const rows = told.split("\r\n"), mine = rows.filter((l) => /shelf/.test(l));
      assert.deepEqual(new Set(mine.map((l) => big(l.trim().replace(/^shop +/, "").replace(/ TBox_Rupee_Red .*$/, "")))), new Set(cs.map((c) => c.name)));
      assert.deepEqual([rows[0], rows[1], rows.at(-1), rows.length], ["seed 7, chests 3", "Town", "  1. Item_Bottle", all.length + 3], "the rest as it was, each in its place");
      // (a shop's lines in the order of their numbers, the shops one after another as before)
      const shopOf = (l: string): string => /shop +(.*): shelf/.exec(l)![1];
      assert.deepEqual(mine.map(shopOf), all.map((x) => x.shop));
      for (const shop of new Set(all.map((x) => x.shop))) {
        const ns = mine.filter((l) => shopOf(l) === shop).map(numberIn);
        assert.deepEqual(ns, [...ns].sort((a, b) => a - b), `${shop}'s lines`);
      }
    }
    log.info("[measure] eight shops, four ways");
  },
  "bug 1085: a shop the game does not have, and a number no shelf has, stay as written": (_game, assert) => {
    for (const s of ["The shop: shelf 1, 40 rupees", "The Bazaar: shelf 9, 40 rupees", "The Bazaar: shelf 0, 40 rupees", "On a shelf 3 of the Bazaar", "", null, undefined])
      assert.equal(numberedShelves(s, "a|" + s), s);
  },
} satisfies Tests;
