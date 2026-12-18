// Reading the rule tables and a seed's placed items as the export writes them (logic/tools/export_sweep.py), into the
// evaluator's compiled form. Plain JSON values in, no file access: the caller reads the file (Node's fs in the tests,
// longshot/files or a JSON module in the mod).

import { compileNeed, compileWorld, type NeedJson, type Rule, Vocab, type World, type WorldJson } from "./rules.ts";
import type { Placed } from "./sweep.ts";

/** [the rule's index in the table, the item] */
export type PlacedJson = Array<[number, string]>;

export interface Tables {
  vocab: Vocab;
  rules: Rule[];
}

/** The rule table compiled. Every word the caller will use should be interned (vocab.id) before a World is made, so
 *  that the flags of a World and of a Have cover them all: internWords does that for a seed's items. */
export function compileTables(needs: NeedJson[], vocab = new Vocab()): Tables {
  return { vocab, rules: needs.map((n) => compileNeed(n, vocab)) };
}

export function internWords(t: Tables, words: Iterable<string>): void {
  for (const w of words) t.vocab.id(w);
}

export function world(t: Tables, w: WorldJson): World {
  return compileWorld(w, t.rules, t.vocab);
}

export function placedOf(t: Tables, placed: PlacedJson): Placed[] {
  return placed.map(([r, item]) => ({ rule: t.rules[r], item: t.vocab.id(item) }));
}
