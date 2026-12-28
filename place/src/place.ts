// The fill: rando_seed.py's place() (13195-13430), place_stays() (13176) and holds_match() (12716), frozen at Hookshot
// ef7532a2, at placement 64. Step for step, draw for draw: the same arguments and the same generator state give the same
// gives (in the same order), the same stays, the same spheres and the same generator state after.
//
// What Python's order rests on, and how it is kept here:
// - Dicts keep insertion order: `spots`, `only`, `gives`, `placed` are Maps (a hash is 16-digit hex text, never a JS
//   number: logic/src/py.ts), and every list is built in the order Python builds it.
// - Sorted lists: strings by code point (cmpStr); `gating` and fill_only's `mine` sort item names; the `even` fallback
//   sorts hashes by (not a fussy spot, str(hash)), the hash's DECIMAL text (on purpose, as Python's key does);
//   holds_match sorts its sets by (len, sorted(set)), element by element. Array.prototype.sort is stable, as Python's.
// - Sets of frozensets (holds_short's kinds) only feed a max(): their order changes nothing.
// - Python's `and`/`or` short circuits are kept where a call draws or costs (holds_short only when asked).

import { FAMILIES, familyOf, level } from "../../mod/src/families.ts";
import type { PyRandom } from "../../rng/random.ts";
import { cmpList, cmpStr, Either, FS, NONE_FS, PyMap, type Rule as PyRule, waysOf } from "../../logic/src/py.ts";
import { compileWorld, countedAs, met, type Rule as CRule, Vocab, type World } from "../../logic/src/rules.ts";
import { collect, type Placed, reach } from "../../logic/src/sweep.ts";
import type { Made } from "../../logic/src/needs.ts";

/** place()'s spot: (area, item, a dungeon's chest (null: a gift, of neither kind), why it stays or null) */
export type PlaceSpot = readonly [string, string, boolean | null, string | null];

/** the module state place() reads (globals in Python), at the time of the call */
export interface PlaceState {
  progression: FS;            // PROGRESSION (main has added every gating item, the key tags and the moved Boss Keys)
  masterShuffled: boolean;    // MASTER_SHUFFLED
  kingZora: PyRule | null;    // KING_ZORA[0]
  token: string;              // TOKEN
  triforceItem: string;       // TRIFORCE_ITEM
  dungeonItems: readonly string[];   // DUNGEON_ITEMS
  tokenCounts: readonly number[];    // TOKEN_COUNTS
  tokenWord: string;          // TOKEN_WORD ("Tokens:%d")
  countsAs: ReadonlyMap<string, string>;   // COUNTS_AS
  ruto: string;               // RUTO
}

export interface PlaceArgs {
  /** Optional output for hero hints, populated only after accepting a logic fill. */
  required?: Set<string>;
  /** Way 2's Triforce Hunt (first update): the seed is won by `need` of the pieces (`item`), which replaces beating
   *  Ganon as the goal the hero hints prove against (proveHero). Absent: the game's own goal. */
  goal?: { item: string; need: number };
  /** Output with `goal`: the pieces the logic reaches with every item placed (proveHero), -1 when it cannot say (a piece
   *  where the logic has no rule). */
  goalReached?: number;
  /** Explicit No Logic at placement 69+. A missing reachability graph alone is not enough. */
  unrestricted?: boolean;
  /** With `unrestricted`: the few checks that hold only these items even so (the tables' JUNK_ONLY: a chest that may be
   *  out of reach for good, and what counts as junk). `holds` itself does not bind a No Logic seed. */
  junkOnly?: PyMap<FS>;
  /** Way 2's Exclude checks (pipeline/src/exclude.ts): the spots a player excluded, each kept to junk by `holds`. Read
   *  by No Logic's fill alone, which reads no `holds`: the fill with the logic keeps to `holds` itself. */
  excluded?: Set<string>;
  /** Way 2: groups of spots that never hold two upgrades of one family (one shop's shelves: bought in one visit, whose
   *  second can come as the first again). Absent: nothing is asked, drawn or moved. */
  familyOnce?: readonly (readonly string[])[];
  tightTokens?: boolean;
  spots: PyMap<PlaceSpot>;
  which: number;
  keysMode: number;
  needs: PyMap<PyRule | null> | null;           // null: no logic
  bound: Array<[FS, FS]> | null;                // [(items, hashes)]: each a group of its own
  only: PyMap<[FS, FS]> | null;
  apart: FS;                                    // hashes
  holds: PyMap<FS> | null;
  counted: boolean;
  fixedLight?: PyRule;
  fixedMore: Array<[PyRule | null, string]>;
  loose: FS;
  even: FS;
  onlyMisses: boolean;
}

export interface PlaceResult {
  gives: PyMap<string>;
  stays: Map<string, number>;
  spheres: string[][] | null;
  /** what happened inside, for the tests and the README: the logic's tries (1 = the first arrangement kept), the
   *  `even` items that took another spot (holds_fill) or were left over, the shared fallback of the fussy spots,
   *  only_misses' spares and songs sent, and the Light Arrows that traded places */
  trace: { attempts: number; evenMoved: number; evenLeft: number; sharedFill: boolean; onlyMissSpare: number; onlyMissSongs: number; lightMoved: number };
}

/** Python's ValueError out of place() (main turns it into SeedRetry or a stop) */
export class PlaceError extends Error {}

/** place()'s 400 tries cut over calls (failTries: tests only, that many first tries made to fail) (Way 2's mod: a worker message has 10 s, a failing arrangement takes ~37 s): with
 *  a deadline, a try that would start after it throws PlaceSlow with the try's number and the generator's state; a
 *  later call made the same way up to place() goes on from them (`from`). The same tries, the same seed. */
export const placeBudget: { deadline: number | null; clock: () => number; from: { attempt: number; state: unknown } | null; failTries: number } =
  { deadline: null, clock: () => Date.now(), from: null, failTries: 0 };
export class PlaceSlow extends Error {
  constructor(readonly attempt: number, readonly state: unknown) { super(`place(): try ${attempt} not started before the deadline`); }
}

/** place_stays(spots, which, keys_mode, loose): (the spots that take part, how many stay for each reason) */
export function placeStays(spots: PyMap<PlaceSpot>, which: number, keysMode: number, loose: FS, dungeonItems: readonly string[]):
    [string[], Map<string, number>] {
  const stays = new Map<string, number>();
  const pool: string[] = [];
  for (const [h, s] of spots) {
    const [, item, dungeon] = s;
    let why = s[3];
    if (!why && dungeon !== null && ((which === 1 && dungeon) || (which === 2 && !dungeon))) why = "not this Chests setting's";
    // Anywhere keys are tagged before this pass. Untagged Boss Keys and maps
    // still belong in their original chests unless their own setting moves them.
    if (!why && keysMode !== 1 && dungeonItems.includes(item) && !loose.has(item)) why = "a dungeon item kept in its original chest";
    if (why) stays.set(why, (stays.get(why) ?? 0) + 1);
    else pool.push(h);
  }
  return [pool, stays];
}

/** a Counter of frozensets: key -> [the set, how many] (insertion order kept) */
export type SetCounter = Map<string, [FS, number]>;
const countSets = (sets: Iterable<FS>): SetCounter => {
  const out: SetCounter = new Map();
  for (const s of sets) {
    const e = out.get(s.key);
    if (e) e[1]++;
    else out.set(s.key, [s, 1]);
  }
  return out;
};

/** holds_match(kinds, items) (12716): {a set's key: {item: how many of its spots take it}} when every fussy spot can be
 *  given an item it may hold at once, else null. A flow found by breadth-first ways, exactly as Python walks them. */
export function holdsMatch(kinds: SetCounter, items: readonly string[]): Map<string, Map<string, number>> | null {
  const stock = new Map<string, number>();
  for (const i of items) stock.set(i, (stock.get(i) ?? 0) + 1);
  const sets = [...kinds.values()].sort((x, y) => x[0].size - y[0].size || cmpList(x[0].a, y[0].a));
  const names = [...stock.keys()].sort(cmpStr);
  // (a set's node is "s" and its number here, not its key: long keys made by concatenation were not found again in
  //  QuickJS's Map, seen 2026-12-11; an item's node is "i" and its name)
  const need = new Map<string, number>();
  const setOf = new Map<string, FS>();
  const keyOf = new Map<string, string>();
  for (const [k, n] of sets) {
    if (n > 0) {
      const id = String(setOf.size);
      need.set(id, n);
      setOf.set(id, k);
      keyOf.set(id, k.key);
    }
  }
  const flow = new Map<string, Map<string, number>>();
  for (const k of need.keys()) flow.set(k, new Map());
  const left = new Map(stock);
  for (const k of need.keys()) {
    while (need.get(k)! > 0) {
      // (nodes: "s" + a set's key, "i" + an item)
      const came = new Map<string, string | null>([["s" + k, null]]);
      const queue: string[] = ["s" + k];
      let qi = 0;
      let end: string | null = null;
      while (qi < queue.length && end === null) {
        const node = queue[qi++];
        if (node[0] === "s") {
          const set = setOf.get(node.slice(1))!;
          for (const i of names) {
            if (set.has(i) && !came.has("i" + i)) {
              came.set("i" + i, node);
              if (left.get(i)! > 0) {
                end = "i" + i;
                break;
              }
              queue.push("i" + i);
            }
          }
        } else {
          const item = node.slice(1);
          for (const [other, given] of flow) {
            if ((given.get(item) ?? 0) > 0 && !came.has("s" + other)) {
              came.set("s" + other, node);
              queue.push("s" + other);
            }
          }
        }
      }
      if (end === null) return null;
      const endItem = end.slice(1);
      left.set(endItem, left.get(endItem)! - 1);
      let node = end;
      while (came.get(node) !== null) {
        const before = came.get(node)!;
        if (node[0] === "i") {
          const g = flow.get(before.slice(1))!, i = node.slice(1);
          g.set(i, (g.get(i) ?? 0) + 1);
        } else {
          const g = flow.get(node.slice(1))!, i = before.slice(1);
          g.set(i, (g.get(i) ?? 0) - 1);
        }
        node = before;
      }
      need.set(k, need.get(k)! - 1);
    }
  }
  const out = new Map<string, Map<string, number>>();
  for (const [k, given] of flow) out.set(keyOf.get(k)!, new Map([...given].filter(([, n]) => n > 0)));
  return out;
}

/** the decimal text of a hash (Python's str(int)) */
export const decimal = (h: string): string => BigInt("0x" + h).toString();

const removeFirst = <T>(xs: T[], x: T): void => {
  const k = xs.indexOf(x);
  if (k < 0) throw new Error("list.remove(x): x not in list");
  xs.splice(k, 1);
};

/** The sweep's compiled world for these rules: every word interned first. */
class Sweep {
  readonly vocab = new Vocab();
  readonly world: World;
  private readonly cache = new Map<PyRule, CRule>();
  constructor(st: PlaceState, rules: Iterable<PyRule | null>, items: Iterable<string>) {
    for (const r of rules) if (r !== null) this.compile(r);
    for (const i of items) this.vocab.id(i);
    for (const i of st.progression.a) this.vocab.id(i);
    this.vocab.id("Item_Bottle");
    const kz = st.kingZora === null ? null : this.compile(st.kingZora);
    this.world = compileWorld({
      progression: [...st.progression.a], token: st.token, tokenCounts: [...st.tokenCounts], tokenWord: st.tokenWord,
      countsAs: Object.fromEntries(st.countsAs), ruto: st.ruto, bottle: "Item_Bottle", kingZora: kz === null ? null : 0,
    }, kz === null ? [] : [kz], this.vocab);
  }
  compile(r: PyRule | null): CRule {
    if (r === null) throw new Error("TypeError: a rule of None asked (Python's met(None) fails)");
    let c = this.cache.get(r);
    if (c === undefined) {
      c = waysOf(r).map((w) => Int32Array.from(w.a, (x) => this.vocab.id(x)));
      this.cache.set(r, c);
    }
    return c;
  }
}

/** The spots of the first group that holds two of one family: those that hold them, in the group's order. */
export function familyTwice(groups: readonly (readonly string[])[], at: (h: string) => string | undefined): string[] | null {
  for (const group of groups) for (const h of group) {
    const f = familyOf(at(h) ?? "");
    const own = f < 0 ? [] : group.filter((x) => familyOf(at(x) ?? "") === f);
    if (own.length > 1) return own;
  }
  return null;
}

/** PlaceArgs.familyOnce put right in a finished fill: while a group holds two of one family, one that no rule counts
 *  changes places with an item of no family, both drawn from the spots that hold nothing a rule counts (`free`); `may`:
 *  whether a spot can hold an item. The logic's own items stay where they are, so the way through the seed is the same. */
function partFamilies(groups: readonly (readonly string[])[], gives: PyMap<string>, free: ReadonlySet<string>,
                      may: (h: string, item: string) => boolean, rng: PyRandom): void {
  const grouped = new Set(groups.flat());
  for (let two = familyTwice(groups, (h) => gives.get(h)); two; two = familyTwice(groups, (h) => gives.get(h))) {
    const h = two.filter((x) => free.has(x)).pop();
    const item = h === undefined ? "" : gives.get(h)!;
    const to = h === undefined ? [] : [...free].filter((x) => !grouped.has(x) && familyOf(gives.get(x)!) < 0 && may(x, item) && may(h, gives.get(x)!));
    if (h === undefined || !to.length) throw new PlaceError("two upgrades of one family have no place but one shop's or scrub's");
    const other = rng.choice(to);
    gives.set(h, gives.get(other)!);
    gives.set(other, item);
  }
}

/** place(rng, spots, which, keys_mode, needs, bound, only, apart, holds, counted, fixed_more, loose, even, only_misses) */
export function place(rng: PyRandom, args: PlaceArgs, st: PlaceState): PlaceResult {
  const { spots, which, keysMode, needs, apart, counted, loose, even, onlyMisses } = args;
  const holds = args.holds && args.holds.size ? args.holds : null;   // (Python: `holds or None`, and `if holds:`)
  const only = args.only ?? new PyMap<[FS, FS]>();
  const PROG = st.progression, TOKEN = st.token, DI = st.dungeonItems;
  const trace = { attempts: 0, evenMoved: 0, evenLeft: 0, sharedFill: false, onlyMissSpare: 0, onlyMissSongs: 0, lightMoved: 0 };
  const late = (i: string): boolean => (counted && i === TOKEN) || i === st.triforceItem;
  const groups = (args.bound ?? []).filter((g) => g);
  const bound = groups.length > 0;
  const boundItems = new Set<string>(), boundSpots = new Set<string>();
  for (const [items, hashes] of groups) {
    for (const i of items.a) boundItems.add(i);
    for (const h of hashes.a) boundSpots.add(h);
  }
  const groupOfItem = (item: string): number => groups.findIndex(([items]) => items.has(item));
  const groupOfSpot = (h: string): number => groups.findIndex(([, hashes]) => hashes.has(h));
  const fits = (item: string, h: string): boolean =>
    groupOfItem(item) === groupOfSpot(h) && (!only.has(h) || only.get(h)![0].has(item) || only.get(h)![1].has(item));

  const fillOnly = (spotsLeft: readonly string[], itemsLeft: readonly string[]): PyMap<string> | null => {
    const out = new PyMap<string>(), left = [...itemsLeft];
    for (const h of spotsLeft.filter((x) => only.has(x))) {
      let mine: string[] = [];
      for (const kind of only.get(h)!) {
        mine = [...new Set(left.filter((i) => kind.has(i)))].sort(cmpStr);
        if (mine.length) break;
      }
      if (!mine.length) return null;
      out.set(h, rng.choice(mine));
      removeFirst(left, out.get(h)!);
    }
    return out;
  };
  // (holds_short: counted by each distinct set, not each spot; a set's subsets and the items in it cached: the same
  //  answer, as Python's sums are of the same spots and items)
  const supCache = new Map<string, boolean>();
  const inKind = new Map<string, number>();
  let inKindOf: readonly string[] | null = null;
  const holdsShort = (spotsLeft: readonly string[], itemsLeft: readonly string[]): number => {
    const bySet = new Map<string, [FS, number]>();
    for (const h of spotsLeft) {
      const k = holds!.get(h);
      if (k === undefined) continue;
      const e = bySet.get(k.key);
      if (e) e[1]++;
      else bySet.set(k.key, [k, 1]);
    }
    if (inKindOf !== itemsLeft) {
      inKind.clear();
      inKindOf = itemsLeft;
    }
    let short = 0;
    for (const [kind] of [...bySet.values()].sort((x, y) => x[0].size - y[0].size)) {
      let a = 0;
      for (const [set, n] of bySet.values()) {
        const ck = kind.key + "\u0002" + set.key;
        let sup = supCache.get(ck);
        if (sup === undefined) supCache.set(ck, (sup = kind.sup(set)));
        if (sup) a += n;
      }
      let b = inKind.get(kind.key);
      if (b === undefined) {
        b = 0;
        for (const i of itemsLeft) if (kind.has(i)) b++;
        inKind.set(kind.key, b);
      }
      short = Math.max(short, a - b);
    }
    return short;
  };

  const [pool, stays] = placeStays(spots, which, keysMode, loose, DI);
  if (args.unrestricted) {
    // Keep every enabled copy, including duplicates and tagged dungeon items. No location
    // gets priority and an item can land behind itself or at its original location.
    // Only a chest that may be out of reach for good (junkOnly) trades what is no junk with a spot that has some, drawn
    // after the shuffle: every other spot, and a seed with junk there already, stays as the shuffle left it.
    const items = pool.map((h) => spots.get(h)![1]);
    rng.shuffle(items);
    if (args.excluded?.size && holds) {
      // (Exclude checks: an excluded spot that drew what it may not hold trades with the first spot, not excluded, that
      //  drew something it may; no draw is made, so the other spots keep theirs)
      for (let i = 0; i < pool.length; i++) {
        const may = args.excluded.has(pool[i]) ? holds.get(pool[i]) : undefined;
        if (!may || may.has(items[i])) continue;
        const k = items.findIndex((item, j) => !args.excluded!.has(pool[j]) && may.has(item));
        if (k < 0) throw new PlaceError("an excluded check has nothing left that it may hold: more checks are excluded than rupees and ammo take part");
        [items[i], items[k]] = [items[k], items[i]];
      }
    }
    const gives = new PyMap<string>();
    pool.forEach((h, i) => gives.set(h, items[i]));
    for (const [h, junk] of args.junkOnly ?? []) {
      if (!gives.has(h) || junk.has(gives.get(h)!)) continue;
      // (never an excluded check's: it would be left with what it may not hold)
      const from = pool.filter((x) => !args.junkOnly!.has(x) && !args.excluded?.has(x) && junk.has(gives.get(x)!));
      if (!from.length) throw new PlaceError(`No rupees or ammo left for ${h}`);
      const other = rng.choice(from), was = gives.get(h)!;
      gives.set(h, gives.get(other)!);
      gives.set(other, was);
    }
    if (args.familyOnce) partFamilies(args.familyOnce, gives, new Set(pool.filter((h) => !args.excluded?.has(h))), (h, i) => !args.junkOnly?.has(h) || args.junkOnly.get(h)!.has(i), rng);
    return { gives, stays, spheres: null, trace };
  }
  const poolSet = new Set(pool);
  const gives = new PyMap<string>();
  // a dungeon's keys, map and compass first, among that dungeon's own chests
  const byArea = new Map<string, string[]>();
  for (const h of pool) {
    const area = spots.get(h)![0];
    (byArea.get(area) ?? byArea.set(area, []).get(area)!).push(h);
  }
  for (let [, here] of byArea) {
    const own = here.map((h) => spots.get(h)![1]).filter((i) => DI.includes(i) && !loose.has(i));
    if (bound || apart.size) here = here.filter((h) => !boundSpots.has(h) && !apart.has(h));
    if (holds) {
      const ownSet = new FS(own);
      here = here.filter((h) => !holds.has(h) || holds.get(h)!.sup(ownSet));
    }
    if (own.length > here.length) throw new PlaceError("Sample larger than population or is negative");
    const picked = rng.sample(here, own.length);
    picked.forEach((h, k) => gives.set(h, own[k]));
  }
  let rest = pool.filter((h) => !gives.has(h));
  let items = pool.map((h) => spots.get(h)![1]).filter((i) => !DI.includes(i) || loose.has(i));
  let spheres: string[][] | null = null;
  let held: PyMap<string> | null = null;
  if (needs !== null) {
    const need = (h: string): PyRule | null => {
      if (!needs.has(h)) throw new Error("KeyError: " + h);
      return needs.get(h)!;
    };
    const gating = items.filter((i) => PROG.has(i)).sort(cmpStr);
    const tokensIn = items.filter(late);
    const fixed: Array<[PyRule | null, string]> = [];
    for (const [h, s] of spots) {
      if (!poolSet.has(h) && (PROG.has(s[1]) || (counted && s[1] === TOKEN))) fixed.push([need(h), s[1]]);
    }
    fixed.push(...args.fixedMore);
    const plainItems = items.filter((i) => !PROG.has(i) && !late(i));
    // (the sweep's words: every rule and item, compiled once)
    const sw = new Sweep(st, [...fixed.map(([r]) => r), ...rest.map((h) => needs.get(h) ?? null), args.fixedLight ?? null], [...items, ...fixed.map(([, i]) => i)]);
    const id = (i: string): number => sw.vocab.id(i);
    const lightGoal = args.fixedLight ? sw.compile(args.fixedLight) : null;
    const fixedPlaced: Placed[] = fixed.map(([r, i]) => ({ rule: sw.compile(r), item: id(i) }));
    const ruleOf = new Map<string, CRule>();   // (compiled when first asked, as Python reads needs[h] then: KeyError, TypeError)
    const restRule = { get: (h: string): CRule => ruleOf.get(h) ?? ruleOf.set(h, sw.compile(need(h))).get(h)! };
    // (the free scan by index over `rest`, which the tries do not change: its rules, holds and placed flags in arrays,
    //  and met() once per distinct rule a step: the same answers, in the same order)
    const restRules: Array<CRule | undefined> = new Array(rest.length);
    const restHolds = rest.map((h) => (holds ? holds.get(h) ?? null : null));
    const restGroup = rest.map(groupOfSpot), restOnly = rest.map((h) => only.get(h) ?? null);
    const onlyKinds = [...only.values()];
    const first = (i: string): boolean => onlyKinds.some((k) => k[0].has(i));
    let placed = new PyMap<string>();
    let attempt0 = 0;
    if (placeBudget.from) {
      attempt0 = placeBudget.from.attempt;
      rng.setstate(placeBudget.from.state as never);
      placeBudget.from = null;
    }
    for (let attempt = attempt0; attempt < 400; attempt++) {
      if (placeBudget.deadline !== null && attempt > attempt0 && placeBudget.clock() > placeBudget.deadline) throw new PlaceSlow(attempt, rng.getstate());
      trace.attempts = attempt + 1;
      const order = [...gating];
      rng.shuffle(order);
      order.push(...tokensIn);
      placed = new PyMap<string>();
      const taken = new Uint8Array(rest.length);
      let ok = true;
      let short = 0, songsIn = 0, spare = 0;
      if (only.size) {
        const plain = items.filter((i) => !PROG.has(i));
        const spotsOnly = rest.filter((h) => only.has(h)).length;
        const nFirst = items.filter(first).length;
        const nSecond = plain.filter((i) => !first(i) && onlyKinds.some((k) => k[1].has(i))).length;
        short = Math.max(0, spotsOnly - plain.filter(first).length);
        songsIn = Math.max(0, spotsOnly - nFirst - nSecond);
        spare = Math.max(0, nFirst + nSecond - spotsOnly);
      }
      const placedList: Placed[] = [...fixedPlaced];
      const orderIds = order.map(id);
      for (let k = 0; k < order.length; k++) {
        const item = order[k];
        // Link with every gating item still to be placed, and what the chests filled so far then give him
        const have = reach(sw.world, orderIds.slice(k + 1), placedList);
        const metOf = new Map<CRule, boolean>();
        const itemGroup = groupOfItem(item);   // (fits(item, h), by index)
        let free: string[] = [];
        for (let i = 0; i < rest.length; i++) {
          if (taken[i]) continue;
          const rule = restRules[i] ?? (restRules[i] = restRule.get(rest[i]));
          let m = metOf.get(rule);
          if (m === undefined) metOf.set(rule, (m = met(rule, have)));
          if (!m) continue;
          const h = rest[i];
          if (bound || only.size) {
            if (itemGroup !== restGroup[i]) continue;
            const o = restOnly[i];
            if (o !== null && !o[0].has(item) && !o[1].has(item)) continue;
          }
          const hs = restHolds[i];
          if (hs !== null && !hs.has(item)) continue;
          free.push(h);
        }
        if (short && free.some((h) => only.has(h) && only.get(h)![0].has(item))) {
          free = free.filter((h) => only.has(h) && only.get(h)![0].has(item));
          short -= 1;
        } else if (onlyMisses && only.size && short && first(item)) {   // (no such spot open for it: made up for)
          if (spare) {
            spare -= 1;
            trace.onlyMissSpare++;
          } else {
            songsIn += 1;
            trace.onlyMissSongs++;
          }
        } else if (only.size && !first(item) && songsIn && free.some((h) => only.has(h))) {
          free = free.filter((h) => only.has(h));
          songsIn -= 1;
        } else if (only.size && !first(item) && free.some((h) => !only.has(h))) {
          free = free.filter((h) => !only.has(h));
        }
        if (holds && counted && item === TOKEN && free.some((h) => holds.has(h)) &&
            holdsShort(rest.filter((h) => !placed.has(h)), plainItems)) {
          free = free.filter((h) => holds.has(h));
          // Shops Off only. Preserve eligibility and RNG draw count. When
          // filler runs short, reserve flexible locations for other items.
          if (args.tightTokens) {
            const smallest = Math.min(...free.map(h => holds.get(h)!.size));
            free = free.filter(h => holds.get(h)!.size === smallest);
          }
        }
        if (!free.length) {
          ok = false;
          break;
        }
        const h = rng.choice(free);
        placed.set(h, item);
        taken[rest.indexOf(h)] = 1;
        placedList.push({ rule: restRule.get(h)!, item: id(item) });
      }
      if (ok && args.familyOnce && familyTwice(args.familyOnce, (h) => placed.get(h))) ok = false;   // (two the logic counts: another try)
      if (attempt < placeBudget.failTries) ok = false;   // (tests only: the first tries made to fail, the slow path tried)
      if (ok && only.size) {
        held = fillOnly(rest.filter((h) => !placed.has(h)), items.filter((i) => !PROG.has(i) && !late(i)));
        ok = held !== null;
      }
      if (ok && holds) {
        const leftItems = [...plainItems];
        for (const i of (held ?? new PyMap<string>()).values()) removeFirst(leftItems, i);
        ok = !holdsShort(rest.filter((h) => !placed.has(h) && !(held && held.has(h))), leftItems);
        if (ok && holdsMatch(countSets(rest.filter((h) => holds.has(h) && !placed.has(h) && !(held && held.has(h)) && !boundSpots.has(h))
          .map((h) => holds.get(h)!)), leftItems.filter((i) => !boundItems.has(i))) === null) ok = false;
      }
      if (ok) {
        const c = collect(sw.world, placedList, false);
        spheres = c.spheres;
        const got = new Set(spheres.flat());
        const want = new Set([...fixed.filter(([, i]) => PROG.has(i)).map(([, i]) => i), ...gating]);
        if ([...want].every((i) => got.has(i)) &&
            (!lightGoal || met(lightGoal, countedAs(sw.world, c.have, new Uint8Array(sw.vocab.size))))) break;
      }
      spheres = null;
    }
    if (spheres === null) throw new PlaceError("no arrangement the logic accepts was found: fewer chests take part than it needs");
    for (const [h, i] of placed) gives.set(h, i);
    rest = rest.filter((h) => !placed.has(h));
    items = items.filter((i) => !PROG.has(i) && !late(i));
  } else if (only.size) {
    held = fillOnly(rest, items);
    if (held === null) throw new PlaceError("a lesson has nothing left that it may hold");
  }
  if (held && held.size) {
    for (const [h, i] of held) gives.set(h, i);
    rest = rest.filter((h) => !held!.has(h));
    for (const item of held.values()) removeFirst(items, item);
  }
  for (const [groupItems, groupSpots] of groups) {   // (the songs that are left, among the lessons that are left; and so each group)
    const mine = rest.filter((h) => groupSpots.has(h)), theirs = items.filter((i) => groupItems.has(i));
    rng.shuffle(theirs);
    for (let k = 0; k < Math.min(mine.length, theirs.length); k++) gives.set(mine[k], theirs[k]);
    rest = rest.filter((h) => !groupSpots.has(h));
    items = items.filter((i) => !groupItems.has(i));
  }
  // everything else among the chests that are left, wherever they are
  const last = args.familyOnce ? new Set(rest) : null;
  rng.shuffle(items);
  const holdsFill = (spot: string, item: string): boolean => {
    const left = [...items];
    removeFirst(left, item);
    return holdsMatch(countSets(rest.filter((x) => holds!.has(x) && x !== spot).map((x) => holds!.get(x)!)), left) !== null;
  };
  for (const item of items.filter((i) => even.has(i))) {
    const free = rest.filter((h) => !holds || !holds.has(h) || holds.get(h)!.has(item));
    if (!free.length) {   // (none: left to the filling below, which says so)
      trace.evenLeft++;
      continue;
    }
    let h: string | undefined = rng.choice(free);
    if (holds && !holdsFill(h, item)) {
      const chosen = h;
      const others = free.filter((x) => x !== chosen).map((x) => ({ x, k: [!holds.has(x), decimal(x)] as [boolean, string] }))
        .sort((p, q) => (p.k[0] === q.k[0] ? cmpStr(p.k[1], q.k[1]) : p.k[0] ? 1 : -1)).map((p) => p.x);   // (key (x not in holds, str(x)))
      h = others.find((x) => holdsFill(x, item));
      if (h === undefined) {
        trace.evenLeft++;
        continue;   // (left to the filling below)
      }
      trace.evenMoved++;
    }
    gives.set(h, item);
    removeFirst(rest, h);
    removeFirst(items, item);
  }
  if (holds) {   // (a spot of `holds` first: the first of the shuffled items it may hold; the others take the rest)
    const order = rest.filter((h) => holds.has(h));
    if (st.masterShuffled || loose.size) order.sort((x, y) => holds.get(x)!.size - holds.get(y)!.size);
    let took: PyMap<string> | null = new PyMap<string>();
    let pile = [...items];
    for (const h of order) {
      const k = pile.findIndex((i) => holds.get(h)!.has(i));
      if (k < 0) {
        took = null;
        break;
      }
      took.set(h, pile.splice(k, 1)[0]);
    }
    if (took === null) {
      trace.sharedFill = true;
      const shared = holdsMatch(countSets(order.map((h) => holds.get(h)!)), items);
      if (shared === null) throw new PlaceError("a Gold Skulltula or a Piece of Heart has nothing left that it may hold");
      took = new PyMap<string>();
      pile = [...items];
      for (const h of order) {
        const mine = shared.get(holds.get(h)!.key)!;
        const item = rng.choice([...mine].filter(([, n]) => n > 0).map(([i]) => i).sort(cmpStr));
        mine.set(item, mine.get(item)! - 1);
        took.set(h, item);
        removeFirst(pile, item);
      }
    }
    for (const [h, i] of took) gives.set(h, i);
    items = pile;
    rest = rest.filter((h) => !holds.has(h));
  }
  for (let k = 0; k < Math.min(rest.length, items.length); k++) gives.set(rest[k], items[k]);
  if (last) partFamilies(args.familyOnce!, gives, new Set([...last].filter((h) => gives.has(h))), (h, i) => !holds?.has(h) || holds.get(h)!.has(i), rng);
  // The Light Arrows are no gating item: they may have come to a check that asks them itself (up the tower of Ganon's
  // Castle, past the lights they put out). Then they trade places with one plain item of another check. No other seed
  // draws anything here.
  const LIGHT = "Item_Arrow_Light";
  const behindLight = (h: string): boolean => {
    const r = needs?.get(h);
    return r != null && waysOf(r).every((w) => w.has(LIGHT));
  };
  for (const h of pool) {
    if (gives.get(h) !== LIGHT || !behindLight(h)) continue;
    const may = (spot: string, item: string): boolean => !holds || !holds.has(spot) || holds.get(spot)!.has(item);
    const from = pool.filter((x) => {
      const item = gives.get(x);
      return item !== undefined && item !== LIGHT && !PROG.has(item) && !late(item) && !DI.includes(item) && !boundSpots.has(x) && !only.has(x) && !apart.has(x) &&
        needs!.get(x) != null && !behindLight(x) && may(x, LIGHT) && may(h, item);
    });
    if (!from.length) throw new PlaceError("the Light Arrows have no check left outside the lights they put out");
    const other = rng.choice(from);
    gives.set(h, gives.get(other)!);
    gives.set(other, LIGHT);
    trace.lightMoved++;
  }
  return { gives, stays, spheres, trace };
}

export function proveHero(args: PlaceArgs, st: PlaceState, gives: PyMap<string>,
                          progressive: boolean, start: FS): void {
  const { spots, needs, counted } = args;
  const PROG = st.progression, TOKEN = st.token;
  if (args.required && needs) {
    const families = new Map<string, number>();
    if (progressive) FAMILIES.forEach((tiers, f) => {
      if (tiers.some(t => t.some(i => PROG.has(i))))
        for (const tier of tiers) for (const name of tier) families.set(name, f);
    });
    // A successful fill asks for every progression item, including side quests.
    // Prove necessity only by losing a mandatory endgame condition. The final
    // fight has no check of its own, so this deliberately misses some routes.
    const checks: Array<[string, PyRule, string]> = [];
    const light: PyRule[] = args.fixedLight ? [args.fixedLight] : [];
    for (const [h, s] of spots) {
      // The fill conservatively ignores the second instrument. In play
      // either ocarina satisfies the same song requirements.
      const reward = gives.get(h) ?? s[1], rule = needs.get(h);
      const item = reward === "Item_Ocarina_Time" ? "Item_Ocarina_Fairy" : reward;
      if (item === "Item_Arrow_Light" && !args.goal) {
        if (!rule) { light.length = 0; break; }
        light.push(rule);
      }
      if (rule && (PROG.has(item) || families.has(item) || (counted && item === TOKEN))) checks.push([h, rule, item]);
    }
    if (args.goal) {   // (Triforce Hunt: a check is required when without its item `need` pieces cannot all be reached)
      provePieces(args, st, gives, checks, families, start);
      return;
    }
    if (light.length && PROG.has("Item_Range_Bow")) {
      const all = [...checks, ...args.fixedMore.map(([rule, item]) => ["", rule, item] as const)];
      const sw = new Sweep(st, [...light, ...all.map(v => v[1])], [...all.map(v => v[2]), ...families.keys()]);
      const family = sw.vocab.names.map(name => families.get(name));
      const tiers = FAMILIES.map(group => group.map(t => sw.vocab.find(t[0])));
      const initial = FAMILIES.map((_, f) => level(f, name => Number(start.has(name))));
      const list = all.map(([, rule, item]) => ({ rule: sw.compile(rule), item: sw.vocab.id(item) }));
      const arrows = light.map(r => sw.compile(r)), bow = sw.vocab.find("Item_Range_Bow");
      const canUseLightArrows = (xs: Placed[]) => {
        const copies = initial.slice();
        const got = collect(sw.world, xs, false, item => {
          const f = family[item];
          if (f === undefined) return item;
          return tiers[f][Math.min(copies[f]++, tiers[f].length - 1)];
        });
        const seen = countedAs(sw.world, got.have, new Uint8Array(sw.vocab.size));
        return !!seen[bow] && arrows.some(r => met(r, seen));
      };
      if (canUseLightArrows(list)) checks.forEach(([h, , item], i) => {
        if (item !== TOKEN && !canUseLightArrows(list.filter((_, j) => i !== j))) args.required!.add(h);
      });
    }
  }
}

/** The way out of the falling castle, which no check's rule names (bug 910; seen in the game 2026-12-25): one target 16.1 m
 *  away, the Longshot's; then a room shut by cracked walls, the Hammer's or bombs' (bombs by the wall's damage list, not
 *  seen). Any one of each row. It feeds the hints alone, by finishesWithout: whether a seed ends without an area. No item
 *  is placed by it and no seed refused, nor do the hero's hints (proveHero) read it. The castle's rule asks all three today,
 *  by the Fire and the Water Trial, so it changes no hint either; it is here for the day those trials ask less. */
const ESCAPE: readonly (readonly string[])[] = [["Item_Longshot"], ["Item_Hammer", "Item_BombBag_Small"]];

/** What the ending asks beside the items every rule asks for, by the seed's settings. */
export interface EndingAsks {
  /** Ganon's bridge: 0 the game's own (after Zelda's Light Arrows scene, `arrowsAfter`), 1 open, 2 after `medallions`, adult Link's own among them */
  bridge: number; medallions: number;
  /** the dungeons' rewards are shuffled: a medallion is the item, else its boss */
  rewards: boolean;
  medals: ReadonlySet<string>; temples: readonly string[];
  /** beaten before anything ends: Gohma, with the forest shut */
  first: readonly string[];
  /** the check past the six trials, whose rule is the castle's; the bosses Zelda's Light Arrows scene waits for, shuffled or not */
  tower: string; arrowsAfter: readonly string[];
  /** Ganon's Boss Key, when it is an item */
  bossKey: string | null;
}

/** Whether a seed still ends by the maker's own rules when some of its checks are never taken (`never`) and some bosses
 *  never beaten (`unbeaten`), with all that waits for them: his ending, a lesson, a gift, the later maps, the stones' door,
 *  the bridge (Waits). Returns the question; null when the rules do not reach the ending with everything either (No Logic
 *  asks them nothing). It is not asked again with every item taken for had: that called bosses needless who must be beaten
 *  to come to those items (bug 1234). */
export function finishesWithout(args: PlaceArgs, st: PlaceState, made: Made, gives: PyMap<string>, progressive: boolean, start: FS,
                                asks: EndingAsks): ((never: ReadonlySet<string>, unbeaten: ReadonlySet<string>) => boolean) | null {
  const W = made.waits, PROG = st.progression, LIGHT = "Item_Arrow_Light", BOW = "Item_Range_Bow";
  const families = new Map<string, number>();
  if (progressive) FAMILIES.forEach((tiers, f) => {
    if (tiers.some((t) => t.some((i) => PROG.has(i)))) for (const tier of tiers) for (const name of tier) families.set(name, f);
  });
  const counts = (item: string): boolean => PROG.has(item) || families.has(item) || (made.counted && item === st.token) || item === LIGHT ||
    asks.medals.has(item) || item === asks.bossKey || item === args.goal?.item || ESCAPE.some((row) => row.includes(item));
  // ---- the checks that hold something, each by its rule as the fill has it and by the same with its marks ----
  type Entry = { h: string; rule: PyRule; marked: PyRule; item: string; after: readonly string[]; castle: boolean };
  const list: Entry[] = [];
  const add = (h: string, rule: PyRule | null | undefined, item0: string, castle = false): void => {
    const item = item0 === "Item_Ocarina_Time" ? "Item_Ocarina_Fairy" : item0;   // (proveHero)
    if (rule && counts(item)) list.push({ h, rule, marked: W.marked.get(h) ?? rule, item, after: W.after.get(h) ?? [], castle });
  };
  for (const [h, s] of args.spots) add(h, made.needs.get(h), gives.get(h) ?? s[1], s[0] === "InsideGanonCastle");
  made.fixedQuests.forEach(([rule, item], i) => add(W.quests[i], rule, item));
  made.keptTokens.forEach(([rule, item], i) => add(made.keptTokens.length === W.tokens.length ? W.tokens[i] : "", rule, item));
  if (made.fixedLight) add(W.light, made.fixedLight, LIGHT);
  else if (!list.some((e) => e.item === LIGHT)) list.push({ h: "", rule: NONE_FS, marked: NONE_FS, item: LIGHT, after: asks.arrowsAfter, castle: false });
  const tower = made.needs.get(asks.tower);
  if (!args.goal && !tower) return null;
  const beaten = (d: string): string => "@beaten:" + d, fights = [...W.fights].flatMap(([d, f]) => (f.rule ? [{ d, rule: f.rule, after: f.after }] : []));
  const sw = new Sweep(st, [...list.flatMap((e) => [e.rule, e.marked]), ...fights.map((f) => f.rule), ...(tower ? [tower, W.marked.get(asks.tower) ?? tower] : [])],
    [...list.map((e) => e.item), ...families.keys(), ...[...W.fights.keys()].map(beaten), ...W.marks.keys(), BOW, LIGHT, ...ESCAPE.flat()]);
  const V = sw.vocab, id = (word: string): number => V.id(word), ids = (ds: readonly string[]): number[] => ds.map((d) => id(beaten(d)));
  const places = list.map((e) => ({ h: e.h, rule: sw.compile(e.rule), marked: sw.compile(e.marked), item: id(e.item), f: families.get(e.item), after: ids(e.after), castle: e.castle }));
  const bosses = fights.map((f) => ({ d: f.d, rule: sw.compile(f.rule), after: ids(f.after), beaten: id(beaten(f.d)) }));
  const marks = [...W.marks].map(([mark, ds]) => ({ mark: id(mark), of: ids(ds) }));
  const medals = [...asks.medals].map(id), temples = ids(asks.temples), scene = ids(asks.arrowsAfter), first = ids(asks.first), bow = id(BOW), light = id(LIGHT), token = V.find(st.token);
  const end = tower ? [sw.compile(tower), sw.compile(W.marked.get(asks.tower) ?? tower)] : [], key = asks.bossKey === null ? -1 : id(asks.bossKey);
  const tiers = FAMILIES.map((group) => group.map((t) => V.find(t[0]))), initial = FAMILIES.map((_, f) => level(f, (name) => Number(start.has(name))));
  const escape = ESCAPE.filter((row) => !row.some((i) => start.has(i))).map((row) => row.map(id));
  const words = sw.world.tokenMarks, piece = args.goal ? V.find(args.goal.item) : -1;
  const ends = (never: ReadonlySet<string>, unbeaten: ReadonlySet<string>): boolean => {
    const have = new Uint8Array(V.size), seen = new Uint8Array(V.size), got = new Uint8Array(places.length), copies = initial.slice();
    let tokens = 0, pieces = 0, more = true;
    const has = (xs: readonly number[]): boolean => xs.every((x) => have[x] === 1);
    const bridge = (): boolean => asks.bridge === 1 || (asks.bridge === 2
      ? (asks.rewards ? medals : temples).filter((x) => have[x] === 1).length + 1 >= asks.medallions : has(scene));
    const hold = (x: number): void => { if (have[x] === 0) { have[x] = 1; more = true; } };
    while (more) {
      more = false;
      countedAs(sw.world, have, seen);
      const open = bridge();
      places.forEach((p, k) => {
        if (got[k] || never.has(p.h) || !met(p.rule, seen) || !met(p.marked, seen) || !has(p.after) || (p.castle && !open)) return;
        got[k] = 1;
        if (p.item === token) tokens++;
        if (p.item === piece) pieces++;
        hold(p.f === undefined ? p.item : tiers[p.f][Math.min(copies[p.f]++, tiers[p.f].length - 1)]);
      });
      sw.world.tokenCounts.forEach((n, k) => { if (n <= tokens) hold(words[k]); });
      for (const b of bosses) if (!unbeaten.has(b.d) && has(b.after) && met(b.rule, seen)) hold(b.beaten);
      for (const m of marks) if (has(m.of)) hold(m.mark);
      if (!more) countedAs(sw.world, have, seen);
    }
    if (!has(first)) return false;
    if (args.goal) return pieces >= args.goal.need;
    return bridge() && end.every((r) => met(r, seen)) && have[bow] === 1 && have[light] === 1 && (key < 0 || have[key] === 1) &&
      escape.every((row) => row.some((x) => seen[x] === 1));
  };
  return ends(new Set(), new Set()) ? ends : null;
}

/** proveHero for Triforce Hunt's goal: the same sweep as the Light Arrows' (progressive copies resolved by first reach),
 *  the goal met when `need` of the pieces' spots are reached. A piece whose spot the logic has no rule for: no proof (no
 *  check is called required), as a Light Arrows' spot without a rule. */
function provePieces(args: PlaceArgs, st: PlaceState, gives: PyMap<string>, checks: Array<[string, PyRule, string]>,
                     families: Map<string, number>, start: FS): void {
  const { item, need } = args.goal!, needs = args.needs!, TOKEN = st.token;
  const pieces: PyRule[] = [];
  args.goalReached = -1;
  for (const [h, s] of args.spots) {
    if ((gives.get(h) ?? s[1]) !== item) continue;
    const rule = needs.get(h);
    if (!rule) return;
    pieces.push(rule);
  }
  args.goalReached = 0;
  if (pieces.length < need || need <= 0) return;
  const all = [...checks, ...args.fixedMore.map(([rule, it]) => ["", rule, it] as const)];
  const sw = new Sweep(st, [...pieces, ...all.map(v => v[1])], [...all.map(v => v[2]), ...families.keys()]);
  const family = sw.vocab.names.map(name => families.get(name));
  const tiers = FAMILIES.map(group => group.map(t => sw.vocab.find(t[0])));
  const initial = FAMILIES.map((_, f) => level(f, name => Number(start.has(name))));
  const list = all.map(([, rule, it]) => ({ rule: sw.compile(rule), item: sw.vocab.id(it) }));
  const found = pieces.map(r => sw.compile(r));
  const reached = (xs: Placed[]): number => {
    const copies = initial.slice();
    const got = collect(sw.world, xs, false, it => {
      const f = family[it];
      if (f === undefined) return it;
      return tiers[f][Math.min(copies[f]++, tiers[f].length - 1)];
    });
    const seen = countedAs(sw.world, got.have, new Uint8Array(sw.vocab.size));
    let n = 0;
    for (const r of found) if (met(r, seen)) n++;
    return n;
  };
  const wins = (xs: Placed[]): boolean => reached(xs) >= need;
  args.goalReached = reached(list);
  if (args.goalReached >= need) checks.forEach(([h, , it], i) => {
    if (it !== TOKEN && !wins(list.filter((_, j) => i !== j))) args.required!.add(h);
  });
}

export { Either };
