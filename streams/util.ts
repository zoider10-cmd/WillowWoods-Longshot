// Small exact pieces of Python the streams need: round() (halves to even), zlib.crc32, and Python's sort orders.

/** Python's round(x) of a float to an int: halves go to the even neighbour (round(2.5) == 2, round(3.5) == 4), where
 *  JS's Math.round goes up. Exact for |x| < 2^52 (x - floor(x) is exact there). */
export function pyRound(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

let CRC_TABLE: Uint32Array | null = null;

/** zlib.crc32(bytes) (start 0): an unsigned 32-bit number */
export function crc32(bytes: ArrayLike<number>, start = 0): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = (start ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = (CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
}

/** an ASCII text's bytes (str.encode("ascii"): a character past 127 throws, as Python's UnicodeEncodeError) */
export function ascii(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 127) throw new RangeError("not ASCII: " + JSON.stringify(text));
    out.push(c);
  }
  return out;
}

/** Python's order of two texts: by code point (JS's < compares UTF-16 units, which differs past U+FFFF) */
export function cmpText(a: string, b: string): number {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; ) {
    const x = a.codePointAt(i)!, y = b.codePointAt(i)!;
    if (x !== y) return x < y ? -1 : 1;
    i += x > 0xffff ? 2 : 1;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

/** sorted(texts), Python's order */
export function sortedTexts(xs: Iterable<string>): string[] {
  return Array.from(xs).sort(cmpText);
}

/** A placement's hash (a Python int, up to 2^64: a chest's actor hash, or gift_hash's 0xF1F7...) is kept as its
 *  decimal text: a JS number loses its last bits. Python sorts the ints by value, so these sort by BigInt, never as
 *  texts ("9" > "10" as texts). */
export type Hash = string;

export function cmpHash(a: Hash, b: Hash): number {
  const x = BigInt(a), y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function sortedHashes(xs: Iterable<Hash>): Hash[] {
  return Array.from(xs).sort(cmpHash);
}

/** "%d" % n for a Python int (a safe-integer number or a bigint) */
export function pyD(n: number | bigint): string {
  if (typeof n === "number" && !Number.isSafeInteger(n)) throw new RangeError("not a safe integer: " + n);
  return n.toString();
}
