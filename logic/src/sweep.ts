// The sweep: what Link can reach and get, given where the items are. Port of rando_seed.py's collect() (the seed
// maker's accept sweep: a seed is kept only when it gets every gating item) and reach() (the fill's question: what
// Link gets from here with these items, asked once per item placed), frozen at Hookshot ef7532a2.
//
// `placed` is Python's [(what the check asks for, its item)]: here a list of { rule, item } with the item a word's
// number. Both functions follow Python's steps one for one, so that a round, a sphere and the order inside a sphere
// come out as Python's (a sphere is sorted by name, as Python's sorted() of str: by UTF-16 code units, which is the
// same order for the game's ASCII names).

import { type Have, met, type Rule, type World, countedAs } from "./rules.ts";

export interface Placed {
  rule: Rule;
  item: number;
}

export interface Round {
  /** the gating items got this round, sorted by name (Python: a sphere) */
  new: string[];
  /** the token words reached this round, sorted (they are not in the spheres) */
  marks: string[];
  /** the places (index into placed) first reached this round */
  opened: number[];
}

export interface Collected {
  spheres: string[][];
  rounds: Round[];
  /** every place reached at the end (index into placed), in index order */
  reachable: number[];
  /** what Link has at the end: the gating items and the token words */
  have: Have;
}

const byName = (vocab: { names: string[] }) => (a: number, b: number): number => {
  const x = vocab.names[a], y = vocab.names[b];
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Python's token_marks(count): the token words `count` tokens hold. */
function marksOf(world: World, count: number, into: number[]): void {
  for (let k = 0; k < world.tokenCounts.length; k++) if (world.tokenCounts[k] <= count) into.push(world.tokenMarks[k]);
}

/** Python's collect(placed): rounds of opening every place Link can reach, until a round adds nothing. */
export function collect(world: World, placed: readonly Placed[], trace = true, onFirstReach?: (item: number) => number): Collected {
  const n = world.vocab.size;
  const have: Have = new Uint8Array(n);
  const seen: Have = new Uint8Array(n);
  const opened = new Uint8Array(placed.length);
  const order = byName(world.vocab);
  const spheres: string[][] = [];
  const rounds: Round[] = [];
  const prog = world.progression;
  const isNew = new Uint8Array(n);
  for (;;) {
    countedAs(world, have, seen);
    const now: number[] = [];
    const fresh: number[] = [];
    let tokens = 0;
    for (let k = 0; k < placed.length; k++) {
      const p = placed[k];
      if (!met(p.rule, seen)) continue;
      if (opened[k] === 0) now.push(k);
      // Only the hero proof resolves progressive copies. Already-opened
      // locations still count for token thresholds, never for a second tier.
      if (onFirstReach && opened[k] && p.item !== world.token) continue;
      const item = onFirstReach ? onFirstReach(p.item) : p.item;
      if (prog[item] === 1 && have[item] === 0 && isNew[item] === 0) {
        isNew[item] = 1;
        fresh.push(item);
      }
      if (item === world.token) tokens++;
    }
    for (const k of now) opened[k] = 1;
    const marks: number[] = [];
    marksOf(world, tokens, marks);
    const newMarks = marks.filter((m) => have[m] === 0);
    if (fresh.length === 0 && newMarks.length === 0) {
      const reachable: number[] = [];
      for (let k = 0; k < placed.length; k++) if (opened[k] === 1) reachable.push(k);
      return { spheres, rounds, reachable, have };
    }
    fresh.sort(order);
    newMarks.sort(order);
    for (const i of fresh) {
      have[i] = 1;
      isNew[i] = 0;
    }
    for (const m of newMarks) have[m] = 1;
    const names = fresh.map((i) => world.vocab.names[i]);
    if (trace) rounds.push({ new: names, marks: newMarks.map((m) => world.vocab.names[m]), opened: now });
    if (fresh.length > 0) spheres.push(names);
  }
}

/** Python's reach(have, placed): `start` (a list: each token in it counts) and every item then got from the places of
 *  placed, with the token words held. Returns the flags (a word's number: 1 held). */
export function reach(world: World, start: readonly number[], placed: readonly Placed[]): Have {
  const n = world.vocab.size;
  const base: Have = new Uint8Array(n);
  let count = 0;
  for (const i of start) {
    base[i] = 1;
    if (i === world.token) count++;
  }
  const marks: number[] = [];
  marksOf(world, count, marks);
  for (const m of marks) base[m] = 1;
  const have: Have = new Uint8Array(n);
  countedAs(world, base, have);
  const tmp: Have = new Uint8Array(n);
  const got = new Uint8Array(placed.length);
  let grew = true;
  while (grew) {
    grew = false;
    for (let k = 0; k < placed.length; k++) {
      if (got[k] === 1) continue;
      const p = placed[k];
      if (!met(p.rule, have)) continue;
      got[k] = 1;
      if (p.item === world.token) count++;
      if (have[p.item] === 0) {
        have[p.item] = 1;
        countedAs(world, have, tmp);   // (have |= counted_as(have))
        have.set(tmp);
        grew = true;
      }
    }
    marks.length = 0;
    marksOf(world, count, marks);
    for (const m of marks) {
      if (have[m] === 0) {
        have[m] = 1;
        grew = true;
      }
    }
  }
  return have;
}

/** The words a Have holds, sorted by name. */
export function haveNames(world: World, have: Have): string[] {
  const out: string[] = [];
  for (let i = 0; i < have.length && i < world.vocab.size; i++) if (have[i] === 1) out.push(world.vocab.names[i]);
  return out.sort();
}
