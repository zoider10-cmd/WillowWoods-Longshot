// What main() does with place()'s result before it writes anything (rando_seed.py at Hookshot ef7532a2, placement 64,
// lines 14937-14988 and 15069): the magic traded off a shop's shelf, the dungeon items' owners (Maps and compasses:
// Anywhere, and the keys' tags), the joined spots split back into the Gold Skulltulas', pieces' and pots' drops, and the
// chests of bombs made blue rupees. Hashes are 16-digit hex text (logic/src/py.ts), dicts PyMaps in Python's order.
//
// Not ported: the test pins (read_pins: a test file of the Python seed maker; with none, pin_swaps and pin_owners do
// nothing), the sanity stops that only say "nothing written" (they never change a value), Archipelago.

import { PyRandom } from "../../rng/random.ts";
import { dungeonOwners } from "../../streams/owners.ts";
import { pyD } from "../../streams/util.ts";
import { cmpStr, Either, FS, PyMap, type Rule } from "../../logic/src/py.ts";
import type { Spot } from "../../logic/src/needs.ts";
import type { Consts } from "./consts.ts";

/** SeedRetry (13447): main tries the next arrangement */
export class SeedRetry extends Error {}

export interface AfterInput {
  beforeSplit?: () => void;
  spots: PyMap<Spot>;                 // main's spots after place(): the joined ones too; changed in place
  gives: PyMap<string>;               // place()'s gives; changed in place
  needs: PyMap<Rule | null>;          // place()'s needs (logic on), or an empty map
  shelves: string[];                  // the shop shelves taking part, in main's order
  lessonOnly: Iterable<string>;       // lesson_only's spots
  joined: PyMap<string>;              // a joined spot's hash -> its kind ("skulltula", "piece", "pot"), in main's order
  holds: PyMap<FS>;                   // what a spot may hold
  progression: FS;                    // PROGRESSION as place() had it
  loose: FS;                          // the items place() treats as loose
  bossTags: Iterable<string>;         // the spots items_as_placed gave a Boss Key's tag
  smallTags: Iterable<string>;        // ... a small key's tag
  bosses: Set<string>; suns: Set<string>; rutos: Set<string>;   // the pieces that are a boss's container, the sun's, Ruto's
  tbox: Iterable<string>;             // the map files' chests whose actor is an Obj_TBox_ (bombs_out_of_chests)
  skullDrops?: PyMap<string>; heartDrops?: PyMap<string>; potDrops?: PyMap<string>;   // (empty at placement 64)
  magic: boolean; logic: boolean; which: number; eventChests: boolean;
  unrestricted?: boolean;
  draw: number | bigint;
}

export interface AfterOutput {
  gives: PyMap<string>;
  owners: PyMap<string>;              // a check's hash -> the dungeon its key, map or compass belongs to
  skullDrops: PyMap<string>; heartDrops: PyMap<string>; potDrops: PyMap<string>;
  spots: PyMap<Spot>;                 // without the joined ones
  bombs: string[];                    // the chests of bombs now holding CHEST_BOMBS_JUNK
}

/** the after-place step: main 14937-14988, then bombs_out_of_chests (15069) */
export function afterPlace(C: Consts, x: AfterInput): AfterOutput {
  const { spots, gives, needs } = x;
  const MAGIC_DOUBLE = C.str("MAGIC_DOUBLE"), TOKEN = C.str("TOKEN");
  const shelves = new Set(x.shelves), lessonOnly = new Set(x.lessonOnly);

  // (14938) no magic on a shop's shelf: traded with a place no harder than any of the shelf's ways
  if (x.magic && !x.unrestricted) {
    for (const h of x.shelves.filter((s) => gives.get(s) === MAGIC_DOUBLE)) {
      const need = needs.has(h) ? needs.get(h)! : new FS([]);
      const ways = need instanceof Either ? need.ways : [need as FS];
      const mate = [...gives.keys()].sort(cmpStr).find((m) => {
        if (shelves.has(m) || lessonOnly.has(m) || x.joined.has(m)) return false;
        if (x.holds.has(m) && !x.holds.get(m)!.has(MAGIC_DOUBLE)) return false;
        const item = gives.get(m)!;
        // Tokens unlock counted rewards even when they are absent from progression.
        if (item === TOKEN || x.progression.has(item) || x.loose.has(item)) return false;
        if (x.holds.has(h) && !x.holds.get(h)!.has(item)) return false;
        const n = needs.get(m);
        if (!(n instanceof FS)) return false;
        return ways.every((w) => w.sup(n));
      });
      if (mate === undefined) {
        const msg = "Magic and the fairies' gifts: magic on a shelf, and no place to trade it with";
        if (x.logic && x.which === 3 && x.eventChests) throw new SeedRetry(msg);
        throw new Error(msg);
      }
      const was = gives.get(h)!;
      gives.set(h, gives.get(mate)!);
      gives.set(mate, was);
    }
  }

  // Hero proofs need final upgrade locations and intact dungeon key tags.
  x.beforeSplit?.();

  // (14953) Maps and compasses: Anywhere: each one's dungeon (streams/owners.ts draws it; its hashes sort as ints)
  const looseMaps = [...x.loose.a].filter((i) => C.fs("MAPS_LOOSE").has(i));
  const owners = new PyMap<string>();
  if (looseMaps.length) {
    const sp = new Map<string, readonly unknown[]>(), gv = new Map<string, string>();
    for (const [h, s] of spots) sp.set("0x" + h, s);
    for (const [h, i] of gives) gv.set("0x" + h, i);
    for (const [h, d] of dungeonOwners(new PyRandom("dungeon items:" + pyD(x.draw)), sp, gv, looseMaps)) owners.set(h.slice(2), d);
  }
  // (14965) Boss Keys and small keys: Anywhere: each chest's, and the tags taken off
  for (const h of [...gives.keys()]) {
    const item = gives.get(h)!;
    if (item.includes("@")) {
      owners.set(h, item.split("@")[1].split("#")[0]);
      gives.set(h, item.split("@")[0]);
    }
  }
  for (const h of [...x.bossTags, ...x.smallTags]) spots.get(h)![1] = spots.get(h)![1].split("@")[0];

  // (14978) the joined spots out of the chests' lists again: what each gives now is a drop
  const skullDrops = x.skullDrops ?? new PyMap<string>(), heartDrops = x.heartDrops ?? new PyMap<string>(),
    potDrops = x.potDrops ?? new PyMap<string>();
  const pieceOwn = (h: string): string =>
    x.bosses.has(h) ? C.str("CONTAINER") : x.suns.has(h) ? C.str("SUN_ITEM") : x.rutos.has(h) ? C.str("RUTO") : C.str("HEART");
  for (const [h, kind] of x.joined) {
    const item = gives.get(h)!;
    gives.delete(h);
    spots.delete(h);
    if (kind === "skulltula" && item !== TOKEN) skullDrops.set(h, item);
    else if (kind === "piece" && item !== pieceOwn(h)) heartDrops.set(h, item);
    else if (kind === "pot") potDrops.set(h, item);
  }

  // (15069, bombs_out_of_chests 3742) a chest of bombs holds a blue rupee: the game gives its own Bomb Bag with them,
  // also when the mod gives them by its own reward (bug 610, seen in the game on placement 81). In every seed, No Logic
  // too (owner 2026-12-23)
  const bombs: string[] = [];
  const CHEST_BOMBS = C.list<string>("CHEST_BOMBS"), JUNK = C.str("CHEST_BOMBS_JUNK");
  for (const h of x.tbox) {
    if (gives.has(h) && CHEST_BOMBS.includes(gives.get(h)!)) {
      gives.set(h, JUNK);
      bombs.push(h);
    }
  }
  return { gives, owners, skullDrops, heartDrops, potDrops, spots, bombs };
}
