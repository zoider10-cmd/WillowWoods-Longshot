// Python's values and rule algebra, as the rule making uses them (rando_seed.py at Hookshot ef7532a2).
//
// A frozenset of words is an FS (sorted, no repeats: its key is its identity); an Either is its ways, in order, no
// repeats. A rule is an FS, an Either, or null (Python's None: "everything", or no rule). Hashes (the game's 64-bit ids,
// and gift_hash's) are 16-digit hex text. A Python dict is a PyMap: keys as text (a hash its hex, a tuple its parts
// joined by "|", a small int its digits), insertion order kept.
//
// decode() reads the JSON logic/tools/pyjson.py writes.

export class FS {
  readonly a: readonly string[];
  private k: string | undefined;
  constructor(items: Iterable<string>, sorted = false) {
    this.a = sorted ? (items as string[]) : [...new Set(items)].sort(cmpStr);
  }
  get key(): string {
    if (this.k === undefined) this.k = this.a.join("\u0001");
    return this.k;
  }
  get size(): number {
    return this.a.length;
  }
  has(x: string): boolean {
    // (binary search: the words are sorted)
    let lo = 0, hi = this.a.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, v = this.a[m];
      if (v === x) return true;
      if (v < x) lo = m + 1;
      else hi = m - 1;
    }
    return false;
  }
  /** Python's self >= other: every word of other is here */
  sup(o: FS): boolean {
    if (o.a.length > this.a.length) return false;
    for (const x of o.a) if (!this.has(x)) return false;
    return true;
  }
  /** Python's self < other: a proper subset */
  lt(o: FS): boolean {
    return this.a.length < o.a.length && o.sup(this);
  }
  or(o: FS | Iterable<string>): FS {
    const b = o instanceof FS ? o.a : [...o];
    if (b.length === 0) return this;
    return new FS([...this.a, ...b]);
  }
  minus(o: FS | Iterable<string>): FS {
    const b = o instanceof FS ? o : new FS(o);
    if (b.a.length === 0) return this;
    return new FS(this.a.filter((x) => !b.has(x)), true);
  }
  and(o: FS | Iterable<string>): FS {
    const b = o instanceof FS ? o : new FS(o);
    return new FS(this.a.filter((x) => b.has(x)), true);
  }
  /** Python's bool(self & other) */
  meets(o: FS | Iterable<string>): boolean {
    for (const x of o instanceof FS ? o.a : o) if (this.has(x)) return true;
    return false;
  }
  eq(o: FS): boolean {
    return this.key === o.key;
  }
}

export const NONE_FS = new FS([]);
export const fs = (...items: string[]): FS => new FS(items);

/** Python's str ordering: by code point (UTF-16 order for the game's ASCII words) */
export function cmpStr(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Python's comparison of two lists of words */
export function cmpList(x: readonly string[], y: readonly string[]): number {
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const c = cmpStr(x[i], y[i]);
    if (c) return c;
  }
  return x.length - y.length;
}

export class Either {
  readonly ways: readonly FS[];
  constructor(ways: Iterable<FS>) {
    const seen = new Set<string>(), out: FS[] = [];
    for (const w of ways) {
      if (!seen.has(w.key)) {
        seen.add(w.key);
        out.push(w);
      }
    }
    if (out.length === 0) throw new Error("a rule with no way");
    this.ways = out;
  }
}

export type Rule = FS | Either;
export const isEither = (r: unknown): r is Either => r instanceof Either;
/** a rule's ways: an Either's, or the plain rule alone */
export const waysOf = (r: Rule): readonly FS[] => (r instanceof Either ? r.ways : [r]);

/** Python's either(ways): a plain rule when one way, nothing when one asks for nothing */
export function either(ways: Iterable<FS>): FS | Either {
  const list = [...ways];
  if (list.some((w) => w.size === 0)) return NONE_FS;
  const e = new Either(list);
  return e.ways.length > 1 ? e : e.ways[0];
}

/** Python's each(step, need): the step of each way of an Either, or of a plain rule */
export function each(step: (w: FS) => Rule, need: Rule): Rule {
  if (!(need instanceof Either)) return step(need);
  const ways: FS[] = [];
  for (const w of need.ways) ways.push(...waysOf(step(w)));
  return either(ways);
}

/** Python's undominated(ways) */
export function undominated(ways: Iterable<FS>): FS[] {
  const seen = new Set<string>(), list: FS[] = [];
  for (const w of ways) {
    if (!seen.has(w.key)) {
      seen.add(w.key);
      list.push(w);
    }
  }
  return list.filter((w) => !list.some((o) => o.lt(w)));
}

/** Python's and_rules(*rules) */
export function andRules(...rules: Rule[]): Rule {
  let ways: FS[] = [NONE_FS];
  for (const r of rules) {
    const next: FS[] = [];
    for (const w of ways) for (const x of waysOf(r)) next.push(w.or(x));
    ways = undominated(next);
  }
  return either(ways);
}

/** Python's with_way(need, way) */
export function withWay(need: Rule | null, way: Rule | null): Rule | null {
  if (need === null || way === null) return need;
  return each((w) => each((v) => w.or(v), way), need);
}

/** Python's rule_weight(need) as [fewest, most] */
export function ruleWeight(need: Rule | null): [number, number] {
  if (need === null) return [1 << 30, 1 << 30];
  const ws = waysOf(need);
  return [Math.min(...ws.map((w) => w.size)), Math.max(...ws.map((w) => w.size))];
}

export const cmpTuple = (x: readonly number[], y: readonly number[]): number => {
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};

/** Python's min(xs, key=f): the first of the least */
export function minBy<T>(xs: readonly T[], cmp: (a: T, b: T) => number): T {
  let best = xs[0];
  for (let i = 1; i < xs.length; i++) if (cmp(xs[i], best) < 0) best = xs[i];
  return best;
}

/** A Python dict: text keys, in insertion order. */
export class PyMap<V = unknown> extends Map<string, V> {}

/** A Python namedtuple: its fields. */
export type Rec = Record<string, unknown> & { $t?: string };

export function keyOf(k: unknown): string {
  if (typeof k === "string") return k;
  if (typeof k === "number") return String(k);
  if (Array.isArray(k)) return k.map(keyOf).join("|");
  if (k instanceof FS) return k.key;
  if (k === null) return "None";
  throw new Error("a key of a kind not known: " + JSON.stringify(k));
}

/** Decode pyjson's JSON. */
export function decode(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(decode);
  const o = v as Record<string, unknown>;
  if ("h" in o) return o.h as string;
  if ("s" in o) return new FS((o.s as unknown[]).map((x) => {
    const d = decode(x);
    return typeof d === "number" ? String(d) : (d as string);
  }));
  if ("e" in o) return new Either((o.e as unknown[]).map((x) => decode(x) as FS));
  if ("t" in o) {
    const f = o.f as Record<string, unknown>, out: Rec = { $t: o.t as string };
    for (const k of Object.keys(f)) out[k] = decode(f[k]);
    return out;
  }
  if ("m" in o) {
    const m = new PyMap();
    for (const [k, x] of o.m as Array<[unknown, unknown]>) m.set(keyOf(decode(k)), decode(x));
    return m;
  }
  throw new Error("pyjson: an object of a kind not known");
}

/** a rule as text that compares two rules as sets of ways (the order of an Either's ways left out) */
export function ruleKey(r: Rule | null | undefined): string {
  if (r === null || r === undefined) return "None";
  return waysOf(r).map((w) => "{" + w.a.join(",") + "}").sort().join(" | ");
}
