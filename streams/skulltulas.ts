// The Gold Skulltulas' and the Pieces of Heart's mixes of seeds before placement 12 (SHUFFLED_FROM; from 12 they take
// part in place() as chests do): rando_seed.py mix_skulltulas and gate_skulltulas (ef7532a2). main() seeds them
// "skulltulas:<draw>:<a.skulltulas>:<len(able)>", "skulltulas gated:<draw>:<a.skulltulas>:<len(able)>" and
// "hearts gated:<draw>:<len(pieces)>" (gate_skulltulas again, token Obj_Heart_Piece).
//
// gate_skulltulas asks the logic (collect: the spheres a list of (rule, item) gives) after each move: it is passed in
// here (`collect`), the logic port's to give. Exact with Python's collect only once that is ported.

import { PyRandom } from "../rng/random.ts";
import { type Hash, sortedTexts } from "./util.ts";

export const TOKEN = "Item_Token_Gold";
export const HEART = "Obj_Heart_Piece";
export const SHUFFLED_FROM = 12;
export const SKULLTULA_GATING_SHARE = 0.35;
export const SKULLTULA_ITEMS = ["Item_ScrubBusinessSeed", "Item_BombBundle_Small", "Item_BombchuBundle_Small", "TBox_DekuNutBundle",
  "Item_DekuStickBundle_Small", "TBox_ArrowBundle_Medium", "TBox_ArrowBundle_Large", "Tbox_MagicJar_Large"];

/** mix_skulltulas(rng, gives, skulls, token): [what the chests give now, {a Skulltula's hash: the item it drops}] */
export function mixSkulltulas(rng: PyRandom, gives: Map<Hash, string>, skulls: readonly Hash[], token = TOKEN,
                              items: readonly string[] = SKULLTULA_ITEMS): [Map<Hash, string>, Map<Hash, string>] {
  if (!skulls.length) return [new Map(gives), new Map()];
  const chestsIn = [...gives].filter(([, i]) => items.includes(i)).map(([h]) => h);
  const pool = chestsIn.map((h) => gives.get(h)!).concat(skulls.map(() => token));
  rng.shuffle(pool);
  const now = new Map(gives), drops = new Map<Hash, string>();
  chestsIn.concat(skulls).forEach((h, k) => {
    const item = pool[k];
    if (gives.has(h)) now.set(h, item);
    else if (item !== token) drops.set(h, item);
  });
  return [now, drops];
}

/** a rule as the logic takes it: opaque here (the caller's collect reads it) */
export type Need = unknown;
/** collect(placed): the spheres, lists of items */
export type Collect = (placed: [Need, string][]) => string[][];

/** gate_skulltulas(rng, gives, drops, skulls, needs, skull_needs, fixed, share, never, token, keep, progression, collect):
 *  [what the chests give, what the Skulltulas drop, the spheres, how many moved]. progression: main's PROGRESSION
 *  (the global, changed by the settings). */
export function gateSkulltulas(rng: PyRandom, gives0: Map<Hash, string>, drops0: Map<Hash, string>, skulls: readonly Hash[],
                               needs: Map<Hash, Need>, skullNeeds: Map<Hash, Need>, fixed: [Need, string][],
                               progression: ReadonlySet<string>, collect: Collect, share = SKULLTULA_GATING_SHARE,
                               never: Iterable<string> = [], token = TOKEN, keep: Iterable<Hash> = []): [Map<Hash, string>, Map<Hash, string>, string[][], number] {
  const gives = new Map(gives0), drops = new Map(drops0);
  const neverSet = new Set(never), keepSet = new Set(keep);
  const where = new Map<string, [boolean, Hash]>();   // item -> [on a Skulltula, the hash]; the last chest of an item wins
  for (const [h, i] of gives) if (progression.has(i)) where.set(i, [false, h]);
  const get = (m: Map<Hash, Need>, h: Hash): Need => { if (!m.has(h)) throw new Error("KeyError: " + h); return m.get(h); };
  const placed = (): [Need, string][] => fixed.concat(sortedTexts(where.keys()).map((i) => {
    const [onSkull, h] = where.get(i)!;
    return [get(onSkull ? skullNeeds : needs, h), i] as [Need, string];
  }));
  const want = new Set<string>(fixed.map(([, i]) => i).concat([...where.keys()]));
  const free = skulls.filter((h) => !drops.has(h));
  rng.shuffle(free);
  let order = sortedTexts(where.keys());
  rng.shuffle(order);
  order = order.filter((i) => !neverSet.has(i) && !keepSet.has(where.get(i)![1]));
  let moved = 0;
  for (const item of order) {
    if (!free.length || rng.random() >= share) continue;
    const chest = where.get(item)![1];
    where.set(item, [true, free[free.length - 1]]);
    const got = new Set<string>();
    for (const sphere of collect(placed())) for (const i of sphere) got.add(i);
    if ([...want].every((i) => got.has(i))) {
      drops.set(free.pop()!, item);
      gives.set(chest, token);
      moved++;
    } else {
      where.set(item, [false, chest]);
    }
  }
  return [gives, drops, collect(placed()), moved];
}

