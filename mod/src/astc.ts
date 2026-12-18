// An ASTC (LDR, 2D) block decoder of our own, written from the Khronos Data Format Specification's ASTC chapter, for
// the Map tab's picture: the game's map textures are ASTC 5x5 (UI/CustomTex/Map, format 0x2f06), read from the
// player's own game at run time (src/mappic.ts), decoded here, never kept on disk or shipped.
//
// What it decodes: void-extent blocks (LDR), 1 to 4 partitions, one or two weight planes, every LDR colour endpoint
// mode (0, 1, 4, 5, 6, 8, 9, 10, 12, 13). An HDR mode, a reserved block mode or a block that does not fit gives the
// error colour (magenta), as the specification says a decoder may.

/** A block's texels, RGBA8, row by row (bw x bh x 4 bytes), written into `out`. */
export function decodeBlock(b: Uint8Array, at: number, bw: number, bh: number, out: Uint8Array): void {
  const bits = new BlockBits(b, at);
  if (!decodeInto(bits, bw, bh, out)) {
    for (let i = 0; i < bw * bh; i++) { out[i * 4] = 255; out[i * 4 + 1] = 0; out[i * 4 + 2] = 255; out[i * 4 + 3] = 255; }
  }
}

/** The 128 bits of a block, read little-endian from bit 0 up, or (for the weights) from bit 127 down. */
class BlockBits {
  readonly w: Uint32Array = new Uint32Array(4);
  constructor(b: Uint8Array, at: number) {
    for (let i = 0; i < 4; i++) this.w[i] = (b[at + i * 4] | b[at + i * 4 + 1] << 8 | b[at + i * 4 + 2] << 16 | b[at + i * 4 + 3] << 24) >>> 0;
  }
  /** `n` bits (0 to 24) from bit `pos` up */
  get(pos: number, n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const p = pos + i;
      v |= ((this.w[p >>> 5] >>> (p & 31)) & 1) << i;
    }
    return v;
  }
  /** bit `p` of the block reversed (bit 127 first) */
  rev(p: number): number {
    const q = 127 - p;
    return (this.w[q >>> 5] >>> (q & 31)) & 1;
  }
}

// ---- integer sequence encoding (BISE) ----

/** each range: [trits, quints, bits] */
const RANGES: readonly (readonly [number, number, number])[] = [
  [0, 0, 1], [1, 0, 0], [0, 0, 2], [0, 1, 0], [1, 0, 1], [0, 0, 3], [0, 1, 1], [1, 0, 2], [0, 0, 4], [0, 1, 2], [1, 0, 3],
  [0, 0, 5], [0, 1, 3], [1, 0, 4], [0, 0, 6], [0, 1, 4], [1, 0, 5], [0, 0, 7], [0, 1, 5], [1, 0, 6], [0, 0, 8],
];

/** the bits `count` values of the range `q` take */
export function iseBits(count: number, q: number): number {
  const [t, qu, n] = RANGES[q];
  return count * n + (t ? Math.ceil(count * 8 / 5) : 0) + (qu ? Math.ceil(count * 7 / 3) : 0);
}

const TRITS: number[][] = [];
const QUINTS: number[][] = [];
{
  const bit = (v: number, i: number): number => (v >> i) & 1;
  for (let T = 0; T < 256; T++) {
    let C: number, t4: number, t3: number;
    if (((T >> 2) & 7) === 7) { C = ((T >> 5) & 7) << 2 | (T & 3); t4 = 2; t3 = 2; }
    else { C = T & 31; if (((T >> 5) & 3) === 3) { t4 = 2; t3 = bit(T, 7); } else { t4 = bit(T, 7); t3 = (T >> 5) & 3; } }
    let t2: number, t1: number, t0: number;
    if ((C & 3) === 3) { t2 = 2; t1 = bit(C, 4); t0 = bit(C, 3) << 1 | (bit(C, 2) & ~bit(C, 3) & 1); }
    else if (((C >> 2) & 3) === 3) { t2 = 2; t1 = 2; t0 = C & 3; }
    else { t2 = bit(C, 4); t1 = (C >> 2) & 3; t0 = bit(C, 1) << 1 | (bit(C, 0) & ~bit(C, 1) & 1); }
    TRITS.push([t0, t1, t2, t3, t4]);
  }
  for (let Q = 0; Q < 128; Q++) {
    let q0: number, q1: number, q2: number;
    if (((Q >> 1) & 3) === 3 && ((Q >> 5) & 3) === 0) {
      q2 = bit(Q, 0) << 2 | (bit(Q, 4) & ~bit(Q, 0) & 1) << 1 | (bit(Q, 3) & ~bit(Q, 0) & 1); q1 = 4; q0 = 4;
    } else {
      let C: number;
      if (((Q >> 1) & 3) === 3) { q2 = 4; C = ((Q >> 3) & 3) << 3 | (~(Q >> 5) & 3) << 1 | bit(Q, 0); }
      else { q2 = (Q >> 5) & 3; C = Q & 31; }
      if ((C & 7) === 5) { q1 = 4; q0 = (C >> 3) & 3; } else { q1 = (C >> 3) & 3; q0 = C & 7; }
    }
    QUINTS.push([q0, q1, q2]);
  }
}

/** `count` values of the range `q`, from the bits `read(pos, n)` gives from `start` on; each [whole value, its bits'
 *  part, its trit or quint] */
function iseDecode(readAny: (pos: number, n: number) => number, start: number, count: number, q: number): { v: number[]; m: number[]; d: number[] } {
  const [t, qu, n] = RANGES[q];
  // (the sequence's bits only: a last group's bits past its end are zeros, never the bits beyond)
  const end = start + iseBits(count, q);
  const read = (pos: number, k: number): number => {
    if (pos + k <= end) return readAny(pos, k);
    const have = Math.max(0, end - pos);
    return have ? readAny(pos, have) : 0;
  };
  const v: number[] = [], m: number[] = [], d: number[] = [];
  let p = start;
  if (t) {
    for (let k = 0; k < count; k += 5) {
      const ms: number[] = [];
      let T = 0;
      const tb = [2, 2, 1, 2, 1];
      let tp = 0;
      for (let i = 0; i < 5; i++) {
        ms.push(read(p, n)); p += n;
        T |= read(p, tb[i]) << tp; p += tb[i]; tp += tb[i];
      }
      const ts = TRITS[T];
      for (let i = 0; i < 5 && k + i < count; i++) { m.push(ms[i]); d.push(ts[i]); v.push(ts[i] << n | ms[i]); }
    }
  } else if (qu) {
    for (let k = 0; k < count; k += 3) {
      const ms: number[] = [];
      let Q = 0;
      const qb = [3, 2, 2];
      let qp = 0;
      for (let i = 0; i < 3; i++) {
        ms.push(read(p, n)); p += n;
        Q |= read(p, qb[i]) << qp; p += qb[i]; qp += qb[i];
      }
      const qs = QUINTS[Q];
      for (let i = 0; i < 3 && k + i < count; i++) { m.push(ms[i]); d.push(qs[i]); v.push(qs[i] << n | ms[i]); }
    }
  } else {
    for (let k = 0; k < count; k++) { const x = read(p, n); p += n; m.push(x); d.push(0); v.push(x); }
  }
  return { v, m, d };
}

// ---- unquantising ----

/** a colour value of the range `q` as 0 to 255 */
function colorValue(q: number, m: number, d: number): number {
  const [t, qu, n] = RANGES[q];
  if (!t && !qu) {
    // bit replication to 8 bits
    let v = 0, have = 0;
    while (have < 8) { v = v << n | m; have += n; }
    return v >> (have - 8);
  }
  const bit = (i: number): number => (m >> i) & 1;
  const A = bit(0) ? 0x1ff : 0;
  let B = 0, C = 0;
  const a = bit(1);
  if (t) {
    switch (n) {
      case 1: C = 204; break;
      case 2: { const b = a; B = b << 8 | b << 4 | b << 2 | b << 1; C = 93; break; }
      case 3: { const cb = (m >> 1) & 3; B = cb << 7 | cb << 2 | cb; C = 44; break; }
      case 4: { const dcb = (m >> 1) & 7; B = dcb << 6 | dcb; C = 22; break; }
      case 5: { const edcb = (m >> 1) & 15; B = edcb << 5 | (edcb >> 2); C = 11; break; }
      case 6: { const fedcb = (m >> 1) & 31; B = fedcb << 4 | (fedcb >> 4); C = 5; break; }
    }
  } else {
    switch (n) {
      case 1: C = 113; break;
      case 2: { const b = a; B = b << 8 | b << 3 | b << 2; C = 54; break; }
      case 3: { const cb = (m >> 1) & 3; B = cb << 7 | cb << 1 | (cb >> 1); C = 26; break; }
      case 4: { const dcb = (m >> 1) & 7; B = dcb << 6 | (dcb >> 1); C = 13; break; }
      case 5: { const edcb = (m >> 1) & 15; B = edcb << 5 | (edcb >> 3); C = 6; break; }
    }
  }
  let T = d * C + B;
  T ^= A;
  return (A & 0x80) | (T >> 2);
}

/** a weight of the range `q` as 0 to 64 */
function weightValue(q: number, m: number, d: number): number {
  const [t, qu, n] = RANGES[q];
  let r: number;
  if (!t && !qu) {
    let v = 0, have = 0;
    while (have < 6) { v = v << n | m; have += n; }
    r = v >> (have - 6);
  } else if (n === 0) {
    r = t ? [0, 32, 63][d] : [0, 16, 32, 47, 63][d];
  } else {
    const A = m & 1 ? 0x7f : 0;
    let B = 0, C = 0;
    const b = (m >> 1) & 1;
    if (t) {
      if (n === 1) C = 50;
      else if (n === 2) { B = b << 6 | b << 2 | b; C = 23; }
      else { const cb = (m >> 1) & 3; B = cb << 5 | cb; C = 11; }
    } else {
      if (n === 1) C = 28;
      else { B = b << 6 | b << 1; C = 13; }
    }
    let T = d * C + B;
    T ^= A;
    r = (A & 0x20) | (T >> 2);
  }
  return r > 32 ? r + 1 : r;
}

// ---- endpoints ----

const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
function bts(a: number, b: number): [number, number] {
  b >>= 1; b |= a & 0x80; a >>= 1; a &= 0x3f;
  if (a & 0x20) a -= 0x40;
  return [a, b];
}
const blue = (r: number, g: number, b: number, a: number): number[] => [(r + b) >> 1, (g + b) >> 1, b, a];

/** a partition's two endpoints, RGBA, for its mode and values (null: an HDR mode) */
function endpoints(mode: number, v: number[]): [number[], number[]] | null {
  switch (mode) {
    case 0: return [[v[0], v[0], v[0], 255], [v[1], v[1], v[1], 255]];
    case 1: { const l0 = (v[0] >> 2) | (v[1] & 0xc0), l1 = Math.min(255, l0 + (v[1] & 0x3f)); return [[l0, l0, l0, 255], [l1, l1, l1, 255]]; }
    case 4: return [[v[0], v[0], v[0], v[2]], [v[1], v[1], v[1], v[3]]];
    case 5: {
      const [a1, b0] = bts(v[1], v[0]), [a3, b2] = bts(v[3], v[2]);
      return [[b0, b0, b0, b2], [clamp(b0 + a1), clamp(b0 + a1), clamp(b0 + a1), clamp(b2 + a3)]];
    }
    case 6: return [[(v[0] * v[3]) >> 8, (v[1] * v[3]) >> 8, (v[2] * v[3]) >> 8, 255], [v[0], v[1], v[2], 255]];
    case 8: case 12: {
      const a0 = mode === 12 ? v[6] : 255, a1 = mode === 12 ? v[7] : 255;
      if (v[1] + v[3] + v[5] >= v[0] + v[2] + v[4]) return [[v[0], v[2], v[4], a0], [v[1], v[3], v[5], a1]];
      return [blue(v[1], v[3], v[5], a1), blue(v[0], v[2], v[4], a0)];
    }
    case 9: case 13: {
      const [r1, r0] = bts(v[1], v[0]), [g1, g0] = bts(v[3], v[2]), [b1, b0] = bts(v[5], v[4]);
      let a0 = 255, a1 = 0;
      if (mode === 13) { const [x1, x0] = bts(v[7], v[6]); a0 = x0; a1 = x1; }
      const e1a = mode === 13 ? clamp(a0 + a1) : 255;
      if (r1 + g1 + b1 >= 0) return [[r0, g0, b0, a0], [clamp(r0 + r1), clamp(g0 + g1), clamp(b0 + b1), e1a]];
      return [blue(clamp(r0 + r1), clamp(g0 + g1), clamp(b0 + b1), e1a).map(clamp), blue(r0, g0, b0, a0)];
    }
    case 10: return [[(v[0] * v[3]) >> 8, (v[1] * v[3]) >> 8, (v[2] * v[3]) >> 8, v[4]], [v[0], v[1], v[2], v[5]]];
    default: return null;
  }
}

// ---- partitions ----

function hash52(p: number): number {
  p >>>= 0;
  p ^= p >>> 15; p = (p - (p << 17)) >>> 0; p = (p + (p << 7)) >>> 0; p = (p + (p << 4)) >>> 0;
  p ^= p >>> 5; p = (p + (p << 16)) >>> 0; p ^= p >>> 7; p ^= p >>> 3; p = (p ^ (p << 6)) >>> 0; p ^= p >>> 17;
  return p >>> 0;
}

/** the partition of the texel (x, y) */
export function partitionOf(seed: number, x: number, y: number, count: number, small: boolean): number {
  if (small) { x <<= 1; y <<= 1; }
  const z = 0;
  seed += (count - 1) * 1024;
  const r = hash52(seed);
  const s = [r & 15, (r >>> 4) & 15, (r >>> 8) & 15, (r >>> 12) & 15, (r >>> 16) & 15, (r >>> 20) & 15, (r >>> 24) & 15, (r >>> 28) & 15,
    (r >>> 18) & 15, (r >>> 22) & 15, (r >>> 26) & 15, ((r >>> 30) | (r << 2)) & 15].map((v) => v * v);
  let sh1: number, sh2: number;
  if (seed & 1) { sh1 = seed & 2 ? 4 : 5; sh2 = count === 3 ? 6 : 5; } else { sh1 = count === 3 ? 6 : 5; sh2 = seed & 2 ? 4 : 5; }
  const sh3 = seed & 0x10 ? sh1 : sh2;
  const t = [s[0] >> sh1, s[1] >> sh2, s[2] >> sh1, s[3] >> sh2, s[4] >> sh1, s[5] >> sh2, s[6] >> sh1, s[7] >> sh2, s[8] >> sh3, s[9] >> sh3, s[10] >> sh3, s[11] >> sh3];
  let a = (t[0] * x + t[1] * y + t[10] * z + (r >>> 14)) & 0x3f;
  let b = (t[2] * x + t[3] * y + t[11] * z + (r >>> 10)) & 0x3f;
  let c = (t[4] * x + t[5] * y + t[8] * z + (r >>> 6)) & 0x3f;
  let d = (t[6] * x + t[7] * y + t[9] * z + (r >>> 2)) & 0x3f;
  if (count < 4) d = 0;
  if (count < 3) c = 0;
  if (a >= b && a >= c && a >= d) return 0;
  if (b >= c && b >= d) return 1;
  if (c >= d) return 2;
  return 3;
}

// ---- the block ----

function blockMode(m: number): { gw: number; gh: number; q: number; dual: boolean } | null {
  let A = (m >> 5) & 3, gw = 0, gh = 0, D = (m >> 10) & 1, H = (m >> 9) & 1;
  let base = (m >> 4) & 1;
  if (m & 3) {
    base |= (m & 3) << 1;
    let B = (m >> 7) & 3;
    switch ((m >> 2) & 3) {
      case 0: gw = B + 4; gh = A + 2; break;
      case 1: gw = B + 8; gh = A + 2; break;
      case 2: gw = A + 2; gh = B + 8; break;
      default:
        B &= 1;
        if (m & 0x100) { gw = B + 2; gh = A + 2; } else { gw = A + 2; gh = B + 6; }
    }
  } else {
    base |= ((m >> 2) & 3) << 1;
    if (((m >> 2) & 3) === 0) return null;
    const B = (m >> 9) & 3;
    switch ((m >> 7) & 3) {
      case 0: gw = 12; gh = A + 2; break;
      case 1: gw = A + 2; gh = 12; break;
      case 2: gw = A + 6; gh = B + 6; D = 0; H = 0; break;
      default:
        A = (m >> 5) & 3;
        if (A === 0) { gw = 6; gh = 10; } else if (A === 1) { gw = 10; gh = 6; } else return null;
    }
  }
  return { gw, gh, q: base - 2 + 6 * H, dual: D !== 0 };
}

function decodeInto(bits: BlockBits, bw: number, bh: number, out: Uint8Array): boolean {
  const n = bw * bh;
  // a void-extent block: one colour
  if (bits.get(0, 9) === 0x1fc) {
    if (bits.get(9, 1)) return false;   // (HDR)
    const c = [bits.get(64, 16) >> 8, bits.get(80, 16) >> 8, bits.get(96, 16) >> 8, bits.get(112, 16) >> 8];
    for (let i = 0; i < n; i++) out.set(c, i * 4);
    return true;
  }
  const mode = blockMode(bits.get(0, 11));
  if (!mode) return false;
  const { gw, gh, q, dual } = mode;
  if (gw > bw || gh > bh) return false;
  const parts = bits.get(11, 2) + 1;
  if (dual && parts === 4) return false;
  const wcount = gw * gh * (dual ? 2 : 1);
  if (wcount > 64) return false;
  const wbits = iseBits(wcount, q);
  if (wbits < 24 || wbits > 96) return false;
  let below = 128 - wbits;
  const cems: number[] = [];
  let seed = 0, start: number;
  if (parts === 1) { cems.push(bits.get(13, 4)); start = 17; }
  else {
    seed = bits.get(13, 10);
    start = 29;
    const high = 3 * parts - 4;
    below -= high;
    const enc = bits.get(23, 6) | (bits.get(below, high) << 6);
    const base = enc & 3;
    if (base === 0) { for (let i = 0; i < parts; i++) cems.push((enc >> 2) & 15); below += high; }
    else {
      let p = 2;
      for (let i = 0; i < parts; i++) { cems.push((((enc >> p) & 1) + base - 1) << 2); p++; }
      for (let i = 0; i < parts; i++) { cems[i] |= (enc >> p) & 3; p += 2; }
    }
  }
  let plane2 = -1;
  if (dual) { below -= 2; plane2 = bits.get(below, 2); }
  const colorBits = below - start;
  let values = 0;
  for (const c of cems) values += ((c >> 2) + 1) * 2;
  if (values > 18 || colorBits < 0) return false;
  let cq = -1;
  for (let k = 20; k >= 0; k--) if (iseBits(values, k) <= colorBits) { cq = k; break; }
  if (cq < 4) return false;   // (fewer bits than the smallest colour range the specification allows: an error block)
  const cv = iseDecode((p, k) => bits.get(p, k), start, values, cq);
  const colors = cv.m.map((m, i) => colorValue(cq, m, cv.d[i]));
  const eps: [number[], number[]][] = [];
  let at = 0;
  for (const c of cems) {
    const k = ((c >> 2) + 1) * 2;
    const e = endpoints(c, colors.slice(at, at + k));
    if (!e) return false;
    eps.push(e);
    at += k;
  }
  // the weights, read from bit 127 down
  const wv = iseDecode((p, k) => { let v = 0; for (let i = 0; i < k; i++) v |= bits.rev(p + i) << i; return v; }, 0, wcount, q);
  const weights = wv.m.map((m, i) => weightValue(q, m, wv.d[i]));
  // each texel's weight from the grid (the specification's infill)
  const Ds = Math.floor((1024 + (bw >> 1)) / (bw - 1)), Dt = Math.floor((1024 + (bh >> 1)) / (bh - 1));
  const planes = dual ? 2 : 1;
  const small = n < 31;
  for (let t = 0; t < bh; t++) {
    for (let s = 0; s < bw; s++) {
      const gs = (Ds * s * (gw - 1) + 32) >> 6, gt = (Dt * t * (gh - 1) + 32) >> 6;
      const js = gs >> 4, fs = gs & 15, jt = gt >> 4, ft = gt & 15;
      const w11 = (fs * ft + 8) >> 4, w10 = ft - w11, w01 = fs - w11, w00 = 16 - fs - ft + w11;
      const v0 = js + jt * gw;
      const wt = (pl: number): number => {
        const g = (i: number): number => weights[i * planes + pl] ?? 0;
        return (g(v0) * w00 + (w01 ? g(v0 + 1) * w01 : 0) + (w10 ? g(v0 + gw) * w10 : 0) + (w11 ? g(v0 + gw + 1) * w11 : 0) + 8) >> 4;
      };
      const w0 = wt(0), w1 = dual ? wt(1) : w0;
      const part = parts > 1 ? partitionOf(seed, s, t, parts, small) : 0;
      const [e0, e1] = eps[part];
      const o = (t * bw + s) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const w = ch === plane2 ? w1 : w0;
        const c0 = e0[ch] << 8 | 0x80, c1 = e1[ch] << 8 | 0x80;   // (sRGB textures: the low byte 0x80)
        out[o + ch] = ((c0 * (64 - w) + c1 * w + 32) >> 6) >> 8;
      }
    }
  }
  return true;
}
