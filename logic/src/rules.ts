// The rules' evaluator: a check's rule and whether what Link has meets it. Port of tools/rando/rando_seed.py (frozen at
// Hookshot ef7532a2): Either, either(), met(), the token words (tokens, token_marks, token_count) and counted_as().
//
// A rule is a list of ways, any one of them enough; a way is a list of words, all of them asked for. Python's plain
// rule (a frozenset) is one way; its Either is its ways. A way with no words asks for nothing. Words are interned
// into small numbers (Vocab), and what Link has is a flag per word (Have), so met() is a few array reads: no strings
// and no Sets in the hot loop, which keeps it fast in QuickJS as well as in Node.

/** A rule as the export writes it (logic/tools/export_sweep.py): a plain rule, or an Either's ways. */
export type NeedJson = { all: string[] } | { any: string[][] };

/** Words (item names, the token words, stand-ins) as small numbers, in the order first seen. */
export class Vocab {
  readonly names: string[] = [];
  private readonly ids = new Map<string, number>();

  id(word: string): number {
    let k = this.ids.get(word);
    if (k === undefined) {
      k = this.names.length;
      this.ids.set(word, k);
      this.names.push(word);
    }
    return k;
  }

  /** the word's number, or -1 when it was never seen (so nothing can hold it) */
  find(word: string): number {
    const k = this.ids.get(word);
    return k === undefined ? -1 : k;
  }

  get size(): number {
    return this.names.length;
  }
}

/** A compiled rule: its ways, each the words' numbers. */
export type Rule = Int32Array[];

/** A rule from its JSON form, its ways as written: the export writes Python's rule as made (either() has dropped
 *  duplicate ways, and a way asking for nothing made it NONE, already), so nothing is dropped or changed here. */
export function compileNeed(need: NeedJson, vocab: Vocab): Rule {
  const ways = "all" in need ? [need.all] : need.any;
  if (ways.length === 0) throw new Error("a rule with no way");
  return ways.map((w) => Int32Array.from(w, (word) => vocab.id(word)));
}

/** What Link has: a flag per word of the vocabulary (1 held). Grows with the vocabulary. */
export type Have = Uint8Array;

export function newHave(vocab: Vocab, extra = 16): Have {
  return new Uint8Array(vocab.size + extra);
}

/** Python's met(need, have): every word of one of the rule's ways is held. */
export function met(rule: Rule, have: Have): boolean {
  for (let w = 0; w < rule.length; w++) {
    const way = rule[w];
    let ok = true;
    for (let i = 0; i < way.length; i++) {
      if (have[way[i]] !== 1) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/** The globals the sweep reads (rando_seed.py PROGRESSION, TOKEN, TOKEN_COUNTS, TOKEN_WORD, COUNTS_AS, RUTO,
 *  KING_ZORA): set by main() from the settings, so they come with the rules. */
export interface WorldJson {
  progression: string[];
  token: string;
  tokenCounts: number[];
  tokenWord: string;           // "Tokens:%d"
  countsAs: Record<string, string>;
  ruto: string;
  bottle: string;
  kingZora: number | null;     // a rule's index in the rule table, or null: no way known
}

/** The world compiled against a vocabulary. */
export interface World {
  vocab: Vocab;
  progression: Uint8Array;     // a flag per word: a gating item
  token: number;
  tokenCounts: number[];
  tokenMarks: number[];        // the word of each count, tokenWord with the count
  countsAs: Array<[number, number]>;
  ruto: number;
  bottle: number;
  kingZora: Rule | null;
}

/** Python's tokens(n): the word a rule asks for n tokens by. */
export function tokenWord(format: string, n: number): string {
  return format.replace("%d", String(n));
}

/** Python's token_count(word): N of "Tokens:N", or null for an item. */
export function tokenCount(word: string): number | null {
  const at = word.indexOf(":");
  const head = at < 0 ? word : word.slice(0, at);
  const n = at < 0 ? "" : word.slice(at + 1);
  return head === "Tokens" && /^[0-9]+$/.test(n) ? Number(n) : null;
}

export function compileWorld(w: WorldJson, rules: Rule[], vocab: Vocab): World {
  const token = vocab.id(w.token);
  const tokenMarks = w.tokenCounts.map((n) => vocab.id(tokenWord(w.tokenWord, n)));
  const countsAs = Object.keys(w.countsAs).map((k) => [vocab.id(k), vocab.id(w.countsAs[k])] as [number, number]);
  const ruto = vocab.id(w.ruto);
  const bottle = vocab.id(w.bottle);
  const progWords = w.progression.map((p) => vocab.id(p));
  const progression = new Uint8Array(vocab.size + 1024);
  for (const p of progWords) progression[p] = 1;
  return { vocab, progression, token, tokenCounts: w.tokenCounts.slice(), tokenMarks, countsAs, ruto, bottle,
    kingZora: w.kingZora === null ? null : rules[w.kingZora] };
}

/** Python's counted_as(have): have with what its gating items count as (Talon's milk a bottle; Ruto's Letter a bottle
 *  once King Zora can be reached). Writes into `out` (sized as have) and returns it. */
export function countedAs(world: World, have: Have, out: Have): Have {
  out.set(have);
  const prog = world.progression;
  for (const [from, to] of world.countsAs) if (have[from] === 1 && prog[from] === 1) out[to] = 1;
  if (have[world.ruto] === 1 && prog[world.ruto] === 1 && world.kingZora !== null && met(world.kingZora, out)) {
    out[world.bottle] = 1;
  }
  return out;
}
