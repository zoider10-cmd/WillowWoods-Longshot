// Tests only: Longshot's texts with tags as a UTF-8 message file's bytes, both ways, as Longshot's content crate does it
// (game/crates/content/src/text/tags.rs, `tagged_text` and `encode`, read at fix/fake-game-content-settings c86718dd,
// the same as main aa910cb's): a tag 0x0E, u16 group, u16 type, u16 size, its parameters; a tag's end 0x0F, group,
// type; the game's named tags by their names. So the check can read the game's own lines as read.text { tags: true }
// gives them, and turn the texts the mod declares into the bytes the game will be served, to compare with Python's.
// Pure.

import { utf8 } from "../src/texts.ts";

/** GAME_TAGS: name, its argument, group, type, parameters (all tags, none a 0x0F end) */
const NAMED: readonly (readonly [string, number, number, readonly number[]])[] = [
  ["page", 0, 4, []],
  ["color:highlight", 0, 3, [0x00, 0x00]],
  ["/color", 0, 3, [0xff, 0xff]],
  ["icon:A", 1, 4, [0x28]],
  ["icon:B", 1, 4, [0x27]],
  ["icon:ZL", 1, 4, [0x0f]],
  ["icon:Plus", 1, 4, [0x17]],
];

const u16 = (b: Uint8Array, i: number): number => b[i] | (b[i + 1] << 8);
const hex = (b: ArrayLike<number>): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** tagged_text(bytes, Utf8, Tags::game()): up to its terminator */
export function taggedText(b: Uint8Array): string {
  let out = "", i = 0;
  while (i < b.length) {
    const u = b[i];
    if (u === 0) break;
    if (u === 0x0e || u === 0x0f) {
      const start = u === 0x0e, hdr = 1 + 4 + (start ? 2 : 0);
      if (b.length - i < hdr) break;
      const g = u16(b, i + 1), t = u16(b, i + 3), n = start ? u16(b, i + 5) : 0;
      if (n > b.length - i - hdr) break;
      const params = b.subarray(i + hdr, i + hdr + n);
      const named = start ? NAMED.find(([, ng, nt, np]) => ng === g && nt === t && np.length === params.length && np.every((x, k) => x === params[k])) : undefined;
      out += named ? `{${named[0]}}` : `{${start ? "" : "/"}tag:${g}.${t}${params.length ? ":" + hex(params) : ""}}`;
      i += hdr + n;
      continue;
    }
    // (UTF-8: the game's lines are valid; a bad byte would be U+FFFD here as there)
    const n = u < 0x80 ? 1 : u < 0xe0 ? 2 : u < 0xf0 ? 3 : 4;
    let c = n === 1 ? u : u & (0xff >> (n + 1));
    for (let k = 1; k < n; k++) c = (c << 6) | (b[i + k] & 63);
    const ch = String.fromCodePoint(c);
    out += ch === "{" || ch === "}" ? ch + ch : ch;
    i += n;
  }
  return out;
}

/** encode(Utf8, text, Tags::game()): the bytes and the terminator; throws where Longshot refuses the text */
export function encodeTagged(s: string): Uint8Array {
  const out: number[] = [];
  const tag = (end: boolean, g: number, t: number, params: readonly number[]): void => {
    out.push(end ? 0x0f : 0x0e, g & 255, g >> 8, t & 255, t >> 8);
    if (!end) out.push(params.length & 255, params.length >> 8, ...params);
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if ((c === "{" || c === "}") && s[i + 1] === c) { out.push(c.charCodeAt(0)); i += 2; continue; }
    if (c === "}") throw new Error("a '}' that ends no tag");
    if (c === "{") {
      const e = s.slice(i + 1).search(/[{}]/);
      if (e <= 0 || s[i + 1 + e] !== "}") throw new Error("a '{' that starts no tag");
      const body = s.slice(i + 1, i + 1 + e);
      const m = /^(\/?)tag:(\d{1,6})\.(\d{1,6})(?::([0-9a-fA-F]*))?$/.exec(body);
      if (m) {
        const g = Number(m[2]), t = Number(m[3]);
        if (g > 65535 || t > 65535) throw new Error(`the tag {${body}}: numbers 0 to 65535`);
        const h = m[4];
        if (h !== undefined && (m[1] || !h.length || h.length % 2 || h.length / 2 > 255)) throw new Error(`the tag {${body}}: parameters`);
        tag(!!m[1], g, t, h ? Array.from({ length: h.length / 2 }, (_, k) => parseInt(h.slice(2 * k, 2 * k + 2), 16)) : []);
      } else {
        const named = NAMED.find(([n]) => n === body);
        if (!named) throw new Error(`the tag {${body}} is not one this check knows`);
        tag(false, named[1], named[2], named[3]);
      }
      i += e + 2;
      continue;
    }
    const cp = s.codePointAt(i)!;
    if (cp < 0x20 && ![0x09, 0x0a, 0x0d].includes(cp)) throw new Error(`a control character U+${cp.toString(16)}`);
    const ch = String.fromCodePoint(cp);
    out.push(...utf8(ch));
    i += ch.length;
  }
  out.push(0);
  return Uint8Array.from(out);
}

export const fromHex = (h: string): Uint8Array => Uint8Array.from({ length: h.length / 2 }, (_, k) => parseInt(h.slice(2 * k, 2 * k + 2), 16));
export const toHex = hex;
