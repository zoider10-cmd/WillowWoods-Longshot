// Python's `random` module, bit for bit (CPython 3.15, Lib/random.py and Modules/_randommodule.c): the Mersenne
// Twister MT19937, its seeding by int, str and bytes (version 2: the text's UTF-8 bytes with their SHA-512 appended),
// and the methods built on it. The same seed gives the same numbers as Python, so a seed number gives the same seed
// in the Python seed maker and in this port. Plain ES2023 with BigInt; no TextEncoder, no crypto (QuickJS may lack
// them). What is exact and what the caller must keep exact itself: README.md beside this file.

/** A Python int: a JS number (a safe integer) or a bigint. */
export type PyInt = number | bigint;

const N = 624;
const M = 397;
const TWO32 = 4294967296;

// ---- SHA-512 (FIPS 180-4), on 32-bit halves ----

const K512 = [
  0x428a2f98, 0xd728ae22, 0x71374491, 0x23ef65cd, 0xb5c0fbcf, 0xec4d3b2f, 0xe9b5dba5, 0x8189dbbc, 0x3956c25b, 0xf348b538,
  0x59f111f1, 0xb605d019, 0x923f82a4, 0xaf194f9b, 0xab1c5ed5, 0xda6d8118, 0xd807aa98, 0xa3030242, 0x12835b01, 0x45706fbe,
  0x243185be, 0x4ee4b28c, 0x550c7dc3, 0xd5ffb4e2, 0x72be5d74, 0xf27b896f, 0x80deb1fe, 0x3b1696b1, 0x9bdc06a7, 0x25c71235,
  0xc19bf174, 0xcf692694, 0xe49b69c1, 0x9ef14ad2, 0xefbe4786, 0x384f25e3, 0x0fc19dc6, 0x8b8cd5b5, 0x240ca1cc, 0x77ac9c65,
  0x2de92c6f, 0x592b0275, 0x4a7484aa, 0x6ea6e483, 0x5cb0a9dc, 0xbd41fbd4, 0x76f988da, 0x831153b5, 0x983e5152, 0xee66dfab,
  0xa831c66d, 0x2db43210, 0xb00327c8, 0x98fb213f, 0xbf597fc7, 0xbeef0ee4, 0xc6e00bf3, 0x3da88fc2, 0xd5a79147, 0x930aa725,
  0x06ca6351, 0xe003826f, 0x14292967, 0x0a0e6e70, 0x27b70a85, 0x46d22ffc, 0x2e1b2138, 0x5c26c926, 0x4d2c6dfc, 0x5ac42aed,
  0x53380d13, 0x9d95b3df, 0x650a7354, 0x8baf63de, 0x766a0abb, 0x3c77b2a8, 0x81c2c92e, 0x47edaee6, 0x92722c85, 0x1482353b,
  0xa2bfe8a1, 0x4cf10364, 0xa81a664b, 0xbc423001, 0xc24b8b70, 0xd0f89791, 0xc76c51a3, 0x0654be30, 0xd192e819, 0xd6ef5218,
  0xd6990624, 0x5565a910, 0xf40e3585, 0x5771202a, 0x106aa070, 0x32bbd1b8, 0x19a4c116, 0xb8d2d0c8, 0x1e376c08, 0x5141ab53,
  0x2748774c, 0xdf8eeb99, 0x34b0bcb5, 0xe19b48a8, 0x391c0cb3, 0xc5c95a63, 0x4ed8aa4a, 0xe3418acb, 0x5b9cca4f, 0x7763e373,
  0x682e6ff3, 0xd6b2b8a3, 0x748f82ee, 0x5defb2fc, 0x78a5636f, 0x43172f60, 0x84c87814, 0xa1f0ab72, 0x8cc70208, 0x1a6439ec,
  0x90befffa, 0x23631e28, 0xa4506ceb, 0xde82bde9, 0xbef9a3f7, 0xb2c67915, 0xc67178f2, 0xe372532b, 0xca273ece, 0xea26619c,
  0xd186b8c7, 0x21c0c207, 0xeada7dd6, 0xcde0eb1e, 0xf57d4f7f, 0xee6ed178, 0x06f067aa, 0x72176fba, 0x0a637dc5, 0xa2c898a6,
  0x113f9804, 0xbef90dae, 0x1b710b35, 0x131c471b, 0x28db77f5, 0x23047d84, 0x32caab7b, 0x40c72493, 0x3c9ebe0a, 0x15c9bebc,
  0x431d67c4, 0x9c100d4c, 0x4cc5d4be, 0xcb3e42b6, 0x597f299c, 0xfc657e2a, 0x5fcb6fab, 0x3ad6faec, 0x6c44198c, 0x4a475817,
];

/** SHA-512 of bytes: its 64-byte digest. */
export function sha512(msg: Uint8Array): Uint8Array {
  const h = new Int32Array([
    0x6a09e667, 0xf3bcc908, 0xbb67ae85, 0x84caa73b, 0x3c6ef372, 0xfe94f82b, 0xa54ff53a, 0x5f1d36f1,
    0x510e527f, 0xade682d1, 0x9b05688c, 0x2b3e6c1f, 0x1f83d9ab, 0xfb41bd6b, 0x5be0cd19, 0x137e2179,
  ]);
  const len = msg.length;
  const blocks = Math.floor((len + 16) / 128) + 1;
  const buf = new Uint8Array(blocks * 128);
  buf.set(msg);
  buf[len] = 0x80;
  // the length in bits, as 128 bits big-endian (a message under 2^53 bits: the top 64 bits are 0)
  const bits = len * 8;
  const end = buf.length;
  const hiBits = Math.floor(bits / TWO32);
  buf[end - 8] = hiBits >>> 24; buf[end - 7] = hiBits >>> 16; buf[end - 6] = hiBits >>> 8; buf[end - 5] = hiBits;
  buf[end - 4] = bits >>> 24; buf[end - 3] = bits >>> 16; buf[end - 2] = bits >>> 8; buf[end - 1] = bits;
  const w = new Int32Array(160);
  for (let off = 0; off < buf.length; off += 128) {
    for (let i = 0; i < 32; i++) {
      const p = off + i * 4;
      w[i] = (buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3];
    }
    for (let i = 16; i < 80; i++) {
      // s0 = rotr(x,1) ^ rotr(x,8) ^ (x >>> 7), on w[i-15]
      let xh = w[(i - 15) * 2], xl = w[(i - 15) * 2 + 1];
      const s0h = ((xh >>> 1) | (xl << 31)) ^ ((xh >>> 8) | (xl << 24)) ^ (xh >>> 7);
      const s0l = ((xl >>> 1) | (xh << 31)) ^ ((xl >>> 8) | (xh << 24)) ^ ((xl >>> 7) | (xh << 25));
      // s1 = rotr(x,19) ^ rotr(x,61) ^ (x >>> 6), on w[i-2]
      xh = w[(i - 2) * 2]; xl = w[(i - 2) * 2 + 1];
      const s1h = ((xh >>> 19) | (xl << 13)) ^ ((xl >>> 29) | (xh << 3)) ^ (xh >>> 6);
      const s1l = ((xl >>> 19) | (xh << 13)) ^ ((xh >>> 29) | (xl << 3)) ^ ((xl >>> 6) | (xh << 26));
      // w[i] = s1 + w[i-7] + s0 + w[i-16]
      let lo = (s1l >>> 0) + (w[(i - 7) * 2 + 1] >>> 0) + (s0l >>> 0) + (w[(i - 16) * 2 + 1] >>> 0);
      const hi = s1h + w[(i - 7) * 2] + s0h + w[(i - 16) * 2] + Math.floor(lo / TWO32);
      lo >>>= 0;
      w[i * 2] = hi; w[i * 2 + 1] = lo;
    }
    let ah = h[0], al = h[1], bh = h[2], bl = h[3], ch = h[4], cl = h[5], dh = h[6], dl = h[7];
    let eh = h[8], el = h[9], fh = h[10], fl = h[11], gh = h[12], gl = h[13], hh = h[14], hl = h[15];
    for (let i = 0; i < 80; i++) {
      // S1 = rotr(e,14) ^ rotr(e,18) ^ rotr(e,41)
      const S1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
      const S1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
      const chh = (eh & fh) ^ (~eh & gh);
      const chl = (el & fl) ^ (~el & gl);
      // t1 = h + S1 + ch + K[i] + w[i]
      let t1l = (hl >>> 0) + (S1l >>> 0) + (chl >>> 0) + K512[i * 2 + 1] + (w[i * 2 + 1] >>> 0);
      let t1h = hh + S1h + chh + K512[i * 2] + w[i * 2] + Math.floor(t1l / TWO32);
      t1l >>>= 0; t1h |= 0;
      // S0 = rotr(a,28) ^ rotr(a,34) ^ rotr(a,39)
      const S0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
      const S0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
      const mjh = (ah & bh) ^ (ah & ch) ^ (bh & ch);
      const mjl = (al & bl) ^ (al & cl) ^ (bl & cl);
      let t2l = (S0l >>> 0) + (mjl >>> 0);
      const t2h = S0h + mjh + Math.floor(t2l / TWO32);
      t2l >>>= 0;
      hh = gh; hl = gl; gh = fh; gl = fl; fh = eh; fl = el;
      let nl = (dl >>> 0) + t1l;
      eh = (dh + t1h + Math.floor(nl / TWO32)) | 0; el = nl | 0;
      dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
      nl = t1l + t2l;
      ah = (t1h + t2h + Math.floor(nl / TWO32)) | 0; al = nl | 0;
    }
    const add = (k: number, xh: number, xl: number) => {
      const lo = (h[k + 1] >>> 0) + (xl >>> 0);
      h[k] = h[k] + xh + Math.floor(lo / TWO32);
      h[k + 1] = lo;
    };
    add(0, ah, al); add(2, bh, bl); add(4, ch, cl); add(6, dh, dl);
    add(8, eh, el); add(10, fh, fl); add(12, gh, gl); add(14, hh, hl);
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const v = h[i];
    out[i * 4] = v >>> 24; out[i * 4 + 1] = v >>> 16; out[i * 4 + 2] = v >>> 8; out[i * 4 + 3] = v;
  }
  return out;
}

/** A text's UTF-8 bytes, as Python's str.encode() gives them (a lone surrogate is an error there, and here). */
export function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdfff) {
      const d = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (c > 0xdbff || d < 0xdc00 || d > 0xdfff) throw new RangeError("a lone surrogate at " + i + ": Python's str.encode() would refuse it");
      c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
      i++;
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

// ---- Python ints as JS values ----

function isInt(x: unknown): x is PyInt {
  return typeof x === "bigint" || (typeof x === "number" && Number.isSafeInteger(x));
}

function index(x: PyInt, what: string): bigint {
  if (typeof x === "bigint") return x;
  if (typeof x === "number" && Number.isSafeInteger(x)) return BigInt(x);
  throw new TypeError(what + " must be an integer (a safe-integer number or a bigint), not " + String(x));
}

/** a result as the caller's kind: a bigint when any argument was one, else a number (which must be safe) */
function back(v: bigint, big: boolean): PyInt {
  if (big) return v;
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new RangeError("the result " + v + " is not a safe integer: pass bigints");
  return n;
}

function back1(v: number): number {
  if (!Number.isSafeInteger(v)) throw new RangeError("the result " + v + " is not a safe integer: pass bigints");
  return v;
}

function bitLength(n: bigint): number {
  return n === 0n ? 0 : n.toString(2).length;
}

/** the 32-bit words of a non-negative bigint, least significant first; [0] for 0 (CPython's random_seed) */
function wordsOf(n: bigint): number[] {
  const key: number[] = [];
  while (n > 0n) {
    key.push(Number(n & 0xffffffffn));
    n >>= 32n;
  }
  return key.length ? key : [0];
}

/** the same for a big-endian byte string read as a number (int.from_bytes(b, "big")) */
function wordsOfBytes(b: Uint8Array): number[] {
  let start = 0;
  while (start < b.length && b[start] === 0) start++;
  const key: number[] = [];
  for (let end = b.length; end > start; end -= 4) {
    let w = 0;
    for (let p = Math.max(start, end - 4); p < end; p++) w = w * 256 + b[p];
    key.push(w);
  }
  return key.length ? key : [0];
}

function bisectRight(a: ArrayLike<number>, x: number, lo: number, hi: number): number {
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x < a[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** sample()'s size of a small set: 21, plus 4 ** ceil(log(3k, 4)) when k > 5 (3k is never a power of 4) */
export function sampleSetSize(k: number): number {
  let size = 21;
  if (k > 5) {
    let p = 1;
    while (p < k * 3) p *= 4;
    size += p;
  }
  return size;
}

/** Python's state tuple, as getstate() gives it: [3, [624 words, the index], gauss_next] */
export type PyState = [3, number[], number | null];

export class PyRandom {
  private mt = new Uint32Array(N);
  private mti = N + 1;
  /** gauss()'s spare (not ported: always null here; kept for getstate/setstate's shape) */
  gaussNext: number | null = null;

  /** random.Random(x). x: an int (number or bigint), a str or bytes; no seed (the OS's randomness) is not offered. */
  constructor(x: PyInt | string | Uint8Array) {
    this.seed(x);
  }

  /** Random.seed(a, version=2) for int, str, bytes. A JS number is taken as a Python int (a float seed is not offered). */
  seed(a: PyInt | string | Uint8Array, version = 2): void {
    if (version !== 2) throw new RangeError("only version 2 seeding is ported");
    let key: number[];
    if (typeof a === "string" || a instanceof Uint8Array) {
      const bytes = typeof a === "string" ? utf8(a) : a;
      const all = new Uint8Array(bytes.length + 64);
      all.set(bytes);
      all.set(sha512(bytes), bytes.length);
      key = wordsOfBytes(all);
    } else if (typeof a === "number") {
      if (!Number.isSafeInteger(a)) throw new TypeError("a number seed must be a safe integer (a float seed hashes in Python: not ported)");
      const n = Math.abs(a);
      key = n < TWO32 ? [n] : [n % TWO32, Math.floor(n / TWO32)];
    } else if (typeof a === "bigint") {
      key = wordsOf(a < 0n ? -a : a);
    } else {
      throw new TypeError("the seed must be an int, a str or bytes");
    }
    this.initByArray(key);
    this.gaussNext = null;
  }

  private initGenrand(s: number): void {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < N; i++) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
    }
    this.mti = N;
  }

  private initByArray(key: number[]): void {
    const mt = this.mt;
    const len = key.length;
    this.initGenrand(19650218);
    let i = 1, j = 0;
    for (let k = N > len ? N : len; k; k--) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(prev, 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
      if (j >= len) j = 0;
    }
    for (let k = N - 1; k; k--) {
      const prev = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(prev, 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    mt[0] = 0x80000000;
  }

  /** genrand_uint32: the next 32-bit output */
  private next32(): number {
    const mt = this.mt;
    if (this.mti >= N) {
      let kk = 0, y: number;
      for (; kk < N - M; kk++) {
        y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = mt[kk + M] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      for (; kk < N - 1; kk++) {
        y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      y = (mt[N - 1] & 0x80000000) | (mt[0] & 0x7fffffff);
      mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      this.mti = 0;
    }
    let y = mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  /** random(): a float in [0, 1), 53 bits from two outputs */
  random(): number {
    const a = this.next32() >>> 5, b = this.next32() >>> 6;
    return (a * 67108864 + b) * (1 / 9007199254740992);
  }

  /** getrandbits(k): k random bits as a bigint (k = 0: 0) */
  getrandbits(k: number): bigint {
    if (!Number.isSafeInteger(k) || k < 0) throw new RangeError("number of bits must be non-negative");
    if (k === 0) return 0n;
    if (k <= 32) return BigInt(this.next32() >>> (32 - k));
    let out = 0n, shift = 0n;
    for (; k > 0; k -= 32, shift += 32n) {
      let r = this.next32();
      if (k < 32) r >>>= 32 - k;
      out |= BigInt(r) << shift;
    }
    return out;
  }

  /** getrandbits(k) as a number, for 1 <= k <= 53 (the same outputs drawn) */
  private bitsNum(k: number): number {
    if (k <= 32) return this.next32() >>> (32 - k);
    const lo = this.next32();
    const hi = this.next32() >>> (64 - k);
    return hi * TWO32 + lo;
  }

  /** _randbelow(n) (_randbelow_with_getrandbits): an int in [0, n), n > 0, of n's kind */
  randbelow(n: number): number;
  randbelow(n: bigint): bigint;
  randbelow(n: PyInt): PyInt;
  randbelow(n: PyInt): PyInt {
    if (typeof n === "number") {
      if (!Number.isSafeInteger(n) || n <= 0) throw new RangeError("randbelow needs a positive safe integer, not " + n);
      const kk = n < TWO32 ? 32 - Math.clz32(n) : 64 - Math.clz32(Math.floor(n / TWO32));
      let r = this.bitsNum(kk);
      while (r >= n) r = this.bitsNum(kk);
      return r;
    }
    if (n <= 0n) throw new RangeError("randbelow needs a positive int");
    const k = bitLength(n);
    if (k <= 53) return BigInt(this.randbelow(Number(n)));
    let r = this.getrandbits(k);
    while (r >= n) r = this.getrandbits(k);
    return r;
  }

  /** randrange(stop) or randrange(start, stop[, step]) */
  randrange(start: PyInt, stop?: PyInt | null, step: PyInt = 1): PyInt {
    const big = typeof start === "bigint" || typeof stop === "bigint" || typeof step === "bigint";
    if (stop === undefined || stop === null) {
      if (step !== 1) throw new TypeError("Missing a non-None stop argument");
      const s = index(start, "start");
      if (s > 0n) return back(this.randbelow(s), big);
      throw new RangeError("empty range for randrange()");
    }
    // the common case in numbers, as Python's fast path
    if (!big && step === 1 && isInt(start) && isInt(stop)) {
      const width = (stop as number) - (start as number);
      if (Number.isSafeInteger(width)) {
        if (width > 0) return back1((start as number) + this.randbelow(width));
        throw new RangeError("empty range in randrange(" + start + ", " + stop + ")");
      }
    }
    const istart = index(start, "start"), istop = index(stop, "stop"), istep = index(step, "step");
    const width = istop - istart;
    if (istep === 1n) {
      if (width > 0n) return back(istart + this.randbelow(width), big);
      throw new RangeError("empty range in randrange(" + start + ", " + stop + ")");
    }
    let n: bigint;
    if (istep > 0n) n = floorDiv(width + istep - 1n, istep);
    else if (istep < 0n) n = floorDiv(width + istep + 1n, istep);
    else throw new RangeError("zero step for randrange()");
    if (n <= 0n) throw new RangeError("empty range in randrange(" + start + ", " + stop + ", " + step + ")");
    return back(istart + istep * this.randbelow(n), big);
  }

  /** randint(a, b): an int in [a, b] */
  randint(a: PyInt, b: PyInt): PyInt {
    const big = typeof a === "bigint" || typeof b === "bigint";
    if (!big && isInt(a) && isInt(b)) {
      const width = (b as number) - (a as number) + 1;
      if (Number.isSafeInteger(width)) {
        if (width <= 0) throw new RangeError("empty range in randint(" + a + ", " + b + ")");
        return back1((a as number) + this.randbelow(width));
      }
    }
    const ia = index(a, "a"), ib = index(b, "b");
    if (ib < ia) throw new RangeError("empty range in randint(" + a + ", " + b + ")");
    return back(ia + this.randbelow(ib - ia + 1n), big);
  }

  /** choice(seq) */
  choice<T>(seq: ArrayLike<T>): T {
    if (!seq.length) throw new RangeError("Cannot choose from an empty sequence");
    return seq[this.randbelow(seq.length)];
  }

  /** shuffle(x): in place, from the end down (Python's order) */
  shuffle<T>(x: T[]): void {
    for (let i = x.length - 1; i > 0; i--) {
      const j = this.randbelow(i + 1);
      const t = x[i]; x[i] = x[j]; x[j] = t;
    }
  }

  /** sample(population, k, counts=None): k picks without repeats, in pick order. Python takes a sequence only (a set
   *  or a dict is a TypeError since 3.11): pass an array in the order Python's sequence has. */
  sample<T>(population: ArrayLike<T>, k: number, counts?: ArrayLike<number> | null): T[] {
    const n = population.length;
    if (counts !== undefined && counts !== null) {
      if (counts.length !== n) throw new RangeError("The number of counts does not match the population");
      const cum: number[] = [];
      let total = 0;
      for (let i = 0; i < n; i++) {
        if (!Number.isSafeInteger(counts[i])) throw new TypeError("Counts must be integers");
        total += counts[i];
        cum.push(total);
      }
      cum.pop();
      if (total < 0) throw new RangeError("Counts must be non-negative");
      const picks = this.sampleIndices(total, k);
      return picks.map((s) => population[bisectRight(cum, s, 0, cum.length)]);
    }
    return this.sampleIndices(n, k).map((j) => population[j]);
  }

  /** sample(range(n), k): the indices picked */
  private sampleIndices(n: number, k: number): number[] {
    if (!Number.isSafeInteger(k) || k < 0 || k > n) throw new RangeError("Sample larger than population or is negative");
    const result = new Array<number>(k);
    if (n <= sampleSetSize(k)) {
      const pool: number[] = [];
      for (let i = 0; i < n; i++) pool.push(i);
      for (let i = 0; i < k; i++) {
        const j = this.randbelow(n - i);
        result[i] = pool[j];
        pool[j] = pool[n - i - 1];
      }
    } else {
      const selected = new Set<number>();
      for (let i = 0; i < k; i++) {
        let j = this.randbelow(n);
        while (selected.has(j)) j = this.randbelow(n);
        selected.add(j);
        result[i] = j;
      }
    }
    return result;
  }

  /** choices(population, weights=None, *, cum_weights=None, k=1): k picks with repeats */
  choices<T>(population: ArrayLike<T>, weights?: ArrayLike<number> | null, cumWeights?: ArrayLike<number> | null, k = 1): T[] {
    const n = population.length;
    const out: T[] = [];
    if (cumWeights === undefined || cumWeights === null) {
      if (weights === undefined || weights === null) {
        for (let i = 0; i < k; i++) out.push(population[Math.floor(this.random() * n)]);
        return out;
      }
      const acc: number[] = [];
      let s = 0;
      for (let i = 0; i < weights.length; i++) { s = i ? s + weights[i] : weights[i]; acc.push(s); }
      cumWeights = acc;
    } else if (weights !== undefined && weights !== null) {
      throw new TypeError("Cannot specify both weights and cumulative weights");
    }
    if (cumWeights.length !== n) throw new RangeError("The number of weights does not match the population");
    const total = cumWeights[n - 1] + 0.0;
    if (!(total > 0.0)) throw new RangeError("Total of weights must be greater than zero");
    if (!Number.isFinite(total)) throw new RangeError("Total of weights must be finite");
    const hi = n - 1;
    for (let i = 0; i < k; i++) out.push(population[bisectRight(cumWeights, this.random() * total, 0, hi)]);
    return out;
  }

  /** uniform(a, b): a + (b - a) * random() */
  uniform(a: number, b: number): number {
    return a + (b - a) * this.random();
  }

  /** randbytes(n): getrandbits(n * 8).to_bytes(n, "little") */
  randbytes(n: number): Uint8Array {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("negative argument not allowed");
    const out = new Uint8Array(n);
    let k = n * 8;
    for (let p = 0; k > 0; k -= 32) {
      let r = this.next32();
      if (k < 32) r >>>= 32 - k;
      for (let b = 0; b < 4 && p < n; b++, p++) out[p] = (r >>> (8 * b)) & 255;
    }
    return out;
  }

  /** getstate(): [3, [the 624 words, the index], gauss_next], as Python's tuple */
  getstate(): PyState {
    return [3, [...this.mt, this.mti], this.gaussNext];
  }

  /** setstate(state): version 3 as getstate() gives it; version 2's signed words are taken mod 2^32 as Python does */
  setstate(state: readonly [number, readonly PyInt[], number | null]): void {
    const [version, internal, gauss] = state;
    if (version !== 3 && version !== 2) throw new RangeError("state with version " + version + " passed to Random.setstate() of version 3");
    if (internal.length !== N + 1) throw new RangeError("state vector is the wrong size");
    const words = internal.map((x) => {
      let v = index(x, "a state word");
      if (version === 2) v = ((v % TWO32N) + TWO32N) % TWO32N;
      if (v < 0n || v >= TWO32N) throw new RangeError("a state word is out of range");
      return Number(v);
    });
    const idx = words[N];
    if (idx < 0 || idx > N) throw new RangeError("invalid state");
    this.mt.set(words.slice(0, N));
    this.mti = idx;
    this.gaussNext = gauss;
  }
}

const TWO32N = 4294967296n;

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return (a % b !== 0n) && ((a < 0n) !== (b < 0n)) ? q - 1n : q;
}
