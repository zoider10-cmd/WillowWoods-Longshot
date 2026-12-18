// Python's text of numbers, as the seed's text files have them: '%.1f' (and round(x, 1)), repr() of a float and of a
// tuple of floats, '%-Ns', '%016x', MurmurHash3 and UTF-8. JS's toFixed rounds an exact half up (0.25 -> "0.3"); Python
// rounds the exact binary value half to even (0.25 -> "0.2", 0.75 -> "0.8"), and keeps the sign of -0.0 ("-0.0").

/** '%.1f' % x */
export function f1(x: number): string {
  if (!isFinite(x)) return isNaN(x) ? "nan" : x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const m = Math.abs(x);
  let s: string;
  if (Number.isInteger(m * 4) && !Number.isInteger(m * 2)) {   // (an exact half at the tenths: .25 or .75, half to even)
    const tenths = Math.floor(m * 10);                           // (exact: m * 10 is k + 0.5)
    const n = tenths % 2 === 0 ? tenths : tenths + 1;
    s = (n / 10).toFixed(1);
  } else {
    s = m.toFixed(1);
  }
  return (neg ? "-" : "") + s;
}

/** round(x, 1): the float nearest the decimal '%.1f' gives */
export const round1 = (x: number): number => Number(f1(x));

/** repr(x) of a float (Python 3: shortest round-trip digits; scientific below 1e-4 and from 1e16) */
export function floatRepr(x: number): string {
  if (isNaN(x)) return "nan";
  if (!isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const sign = x < 0 ? "-" : "";
  const [mant, ex] = Math.abs(x).toExponential().split("e");
  const digits = mant.replace(".", "");
  const e = Number(ex);
  if (e < -4 || e >= 16) {
    const m = digits.length > 1 ? digits[0] + "." + digits.slice(1) : digits;
    return sign + m + "e" + (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");
  }
  if (e < 0) return sign + "0." + "0".repeat(-e - 1) + digits;
  if (digits.length <= e + 1) return sign + digits + "0".repeat(e + 1 - digits.length) + ".0";
  return sign + digits.slice(0, e + 1) + "." + digits.slice(e + 1);
}

/** str(v) of a position as the spoiler writes it: a tuple of floats "(x, y, z)", or a text as it is */
export function posRepr(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    const parts = v.map((x) => (typeof x === "number" ? floatRepr(x) : String(x)));
    return parts.length === 1 ? `(${parts[0]},)` : `(${parts.join(", ")})`;
  }
  if (v === null || v === undefined) return "None";
  return String(v);
}

/** '%-Ns' % s (Python counts code points) */
export function padRight(s: string, n: number): string {
  const len = [...s].length;
  return len >= n ? s : s + " ".repeat(n - len);
}

/** UTF-8 bytes of a text */
export function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** murmur3(data) (4991): MurmurHash3, 32 bits, seed 0, of a text's UTF-8 bytes */
export function murmur3(text: string, seed = 0): number {
  const data = utf8Bytes(text);
  const c1 = 0xcc9e2d51, c2 = 0x1b873593;
  let h = seed >>> 0;
  const whole = data.length & ~3;
  const word = (i: number, n: number): number => {
    let k = 0;
    for (let j = 0; j < n; j++) k |= data[i + j] << (8 * j);
    return k >>> 0;
  };
  for (let i = 0; i < whole; i += 4) {
    let k = Math.imul(word(i, 4), c1);
    k = Math.imul((k << 15) | (k >>> 17), c2);
    h ^= k;
    h = (Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64) >>> 0;
  }
  if (data.length > whole) {
    let k = Math.imul(word(whole, data.length - whole), c1);
    h ^= Math.imul((k << 15) | (k >>> 17), c2);
  }
  h ^= data.length;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** '%08x' % n */
export const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, "0");

/** a hash (16-digit hex text) ^ k */
export const hashXor = (h: string, k: number): string => (BigInt("0x" + h) ^ BigInt(k)).toString(16).padStart(16, "0");

// ---- distances as CPython's math.hypot and math.dist have them (correctly rounded, nearly always) ----

const SPLIT = 134217729;
function twoProd(a: number, b: number): [number, number] {
  const p = a * b;
  let t = SPLIT * a;
  const ah = t - (t - a), al = a - ah;
  t = SPLIT * b;
  const bh = t - (t - b), bl = b - bh;
  return [p, ((ah * bh - p) + ah * bl + al * bh) + al * bl];
}
function twoSum(a: number, b: number): [number, number] {
  const s = a + b, bb = s - a;
  return [s, (a - (s - bb)) + (b - bb)];
}
/** the length of a vector: sqrt of the exact sum of squares, corrected once */
export function norm(...xs: number[]): number {
  let hi = 0, lo = 0, nonzero = 0, last = 0;
  for (const v of xs) {
    const x = Math.abs(v);
    if (!isFinite(x)) return Infinity;
    if (x === 0) continue;
    nonzero++;
    last = x;
    const [p, e] = twoProd(x, x);
    const [s, t] = twoSum(hi, p);
    hi = s;
    lo += t + e;
  }
  if (nonzero === 0) return 0;
  if (nonzero === 1) return last;
  const [s, t] = twoSum(hi, lo);
  hi = s;
  lo = t;
  const h = Math.sqrt(hi + lo);
  const [hh, he] = twoProd(h, h);
  return h + (((hi - hh) - he) + lo) / (2 * h);
}
export const hypot = (x: number, y: number): number => norm(x, y);
export const dist = (p: readonly number[], q: readonly number[]): number => norm(...p.map((v, i) => v - q[i]));
