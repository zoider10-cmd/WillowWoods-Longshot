// @way2-check suite=library needs=none why="the check node.ts and rng.test.ts share"
// The differential check: every output of fixture.json (CPython's own, make_fixture.py) made again by PyRandom and
// compared, value for value. Runs in Node (node.ts) and in Longshot's QuickJS (rng.test.ts, `mod test`).

import { PyRandom, sha512, utf8, type PyInt } from "../random.ts";

type J = number | string | null | { i: string } | { b: string } | J[];
export type Op = [string, ...J[]];
export interface Fixture {
  python: string;
  scripts: Record<string, Op[]>;
  cases: { seed: { int?: J; str?: string; bytes?: string }; script: string; out: J[] }[];
  setstate: { state: [3, J[], null]; signed: [2, J[], null]; random: number[]; shuffle: number[] };
  sha512: { text: string; utf8: string; sha512: string }[];
}

const SAFE = Number.MAX_SAFE_INTEGER;

function dec(v: J): any {
  if (v !== null && typeof v === "object" && !Array.isArray(v)) {
    if ("i" in v) return BigInt(v.i);
  }
  return v;
}

function hex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += (x < 16 ? "0" : "") + x.toString(16);
  return s;
}

function unhex(s: string): Uint8Array {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}

/** a result in the fixture's form: an int past the safe range as {i}, bytes as {b} */
function enc(v: unknown): J {
  if (typeof v === "bigint") return v >= -BigInt(SAFE) && v <= BigInt(SAFE) ? Number(v) : { i: v.toString() };
  if (v instanceof Uint8Array) return { b: hex(v) };
  if (Array.isArray(v)) return v.map(enc);
  return v as J;
}

function same(a: J, b: J): boolean {
  if (typeof a === "number" && typeof b === "number") return Object.is(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, k) => same(x, b[k]));
  if (a && b && typeof a === "object" && typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

function range(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

export function runOp(r: PyRandom, op: Op): unknown {
  const name = op[0];
  const a = op.slice(1).map(dec);
  switch (name) {
    case "random": return r.random();
    case "getrandbits": return r.getrandbits(a[0]);
    case "randrange": return r.randrange(a[0] as PyInt, a[1] as PyInt | undefined, a.length > 2 ? a[2] as PyInt : 1);
    case "randint": return r.randint(a[0], a[1]);
    case "choice": return r.choice(range(a[0]));
    case "choice_str": return r.choice(a[0] as string[]);
    case "shuffle": { const x = range(a[0]); r.shuffle(x); return x; }
    case "shuffle_str": { const x = [...(a[0] as string[])]; r.shuffle(x); return x; }
    case "sample": return r.sample(range(a[0]), a[1]);
    case "sample_str": return r.sample(a[0] as string[], a[1]);
    case "sample_counts": return r.sample(a[0] as string[], a[2], a[1] as number[]);
    case "choices": return r.choices(range(a[0]), null, null, a[1]);
    case "choices_w": return r.choices(range(a[0].length), a[0], null, a[1]);
    case "choices_cw": return r.choices(range(a[0].length), null, a[0], a[1]);
    case "uniform": return r.uniform(a[0], a[1]);
    case "randbytes": return r.randbytes(a[0]);
    case "getstate": return r.getstate();
    case "seed": r.seed(a[0]); return null;
  }
  throw new Error("unknown op " + name);
}

function seedOf(s: { int?: J; str?: string; bytes?: string }): PyInt | string | Uint8Array {
  if (s.int !== undefined) return dec(s.int);
  if (s.str !== undefined) return s.str;
  return unhex(s.bytes!);
}

export interface Result { compared: number; bad: string[] }

/** every output of the fixture made again and compared; bad: the first 50 differences */
export function checkAll(fx: Fixture): Result {
  const bad: string[] = [];
  let compared = 0;
  const miss = (what: string) => { if (bad.length < 50) bad.push(what); };
  for (const c of fx.cases) {
    const script = fx.scripts[c.script];
    let r: PyRandom;
    try {
      r = new PyRandom(seedOf(c.seed));
    } catch (e) {
      miss(JSON.stringify(c.seed) + ": " + e);
      continue;
    }
    for (let k = 0; k < script.length; k++) {
      compared++;
      let got: J;
      try {
        got = enc(runOp(r, script[k]));
      } catch (e) {
        miss(JSON.stringify(c.seed) + " op " + k + " " + JSON.stringify(script[k]) + ": threw " + e);
        break;
      }
      if (!same(got, c.out[k])) {
        miss(JSON.stringify(c.seed) + " op " + k + " " + JSON.stringify(script[k]) + ": got " +
             JSON.stringify(got).slice(0, 200) + ", Python " + JSON.stringify(c.out[k]).slice(0, 200));
        break;   // (the rest of this seed's stream follows from it)
      }
    }
  }
  for (const st of [fx.setstate.state, fx.setstate.signed]) {
    const r = new PyRandom(0);
    r.setstate([st[0], (st[1] as J[]).map(dec), st[2]]);
    const rs = range(10).map(() => r.random());
    const x = range(30);
    r.shuffle(x);
    compared += 2;
    if (!same(rs, fx.setstate.random)) miss("setstate v" + st[0] + ": random() differs");
    if (!same(x, fx.setstate.shuffle)) miss("setstate v" + st[0] + ": shuffle differs");
  }
  {   // getstate then setstate in a new generator: the same stream
    const a = new PyRandom("round trip");
    a.random();
    const b = new PyRandom(1);
    b.setstate(a.getstate());
    compared++;
    if (!same(range(700).map(() => a.random()), range(700).map(() => b.random()))) miss("getstate/setstate round trip differs");
  }
  for (const s of fx.sha512) {
    compared += 2;
    const bytes = utf8(s.text);
    if (hex(bytes) !== s.utf8) miss("utf8 of " + JSON.stringify(s.text.slice(0, 20)));
    if (hex(sha512(bytes)) !== s.sha512) miss("sha512 of " + JSON.stringify(s.text.slice(0, 20)) + " (" + s.text.length + ")");
  }
  {   // a lone surrogate: Python's str.encode() refuses it, so the seed must too
    compared++;
    let threw = false;
    try { new PyRandom("a\ud800b"); } catch { threw = true; }
    if (!threw) miss("a lone surrogate was taken as a seed");
  }
  return { compared, bad };
}

/** rough speeds, in this engine: [what, ms] */
export function bench(now: () => number): [string, number][] {
  const out: [string, number][] = [];
  const time = (what: string, f: () => void) => { const t = now(); f(); out.push([what, now() - t]); };
  time("seed by text x100 (SHA-512 + init_by_array)", () => { for (let i = 0; i < 100; i++) new PyRandom("stage2:" + i + ":3:1:events:logic"); });
  const r = new PyRandom("bench");
  time("random() x1,000,000", () => { let s = 0; for (let i = 0; i < 1e6; i++) s += r.random(); if (s < 0) throw 0; });
  time("randbelow(1000) x1,000,000", () => { let s = 0; for (let i = 0; i < 1e6; i++) s += r.randbelow(1000); if (s < 0) throw 0; });
  time("choice(1,600) x1,000,000", () => { const a = range(1600); let s = 0; for (let i = 0; i < 1e6; i++) s += r.choice(a); if (s < 0) throw 0; });
  time("shuffle(1,600) x1,000", () => { const a = range(1600); for (let i = 0; i < 1000; i++) r.shuffle(a); });
  time("sample(1,600, 50) x10,000", () => { const a = range(1600); for (let i = 0; i < 10000; i++) r.sample(a, 50); });
  time("randint(1, 2**40) x100,000", () => { for (let i = 0; i < 1e5; i++) r.randint(1, 2 ** 40); });
  time("getrandbits(128) x100,000 (bigint)", () => { for (let i = 0; i < 1e5; i++) r.getrandbits(128); });
  return out;
}
