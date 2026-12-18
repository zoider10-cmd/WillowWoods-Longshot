// Made-up packs and map files for the shops' tests: a little-endian BYML writer (dictionaries, arrays, strings, Int,
// Float, Bool) and a SARC writer, in the layouts the game's files have, so shops.ts reads them. No game data.

export type B = { readonly $f: number } | { readonly $i: number } | boolean | string | readonly B[] | { readonly [k: string]: B };

/** a float (a plain number is an Int) */
export const f = (x: number): B => ({ $f: x });

/** the made-up names are ASCII */
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

export function byml(root: B): Uint8Array {
  const keys = new Set<string>(), strings = new Set<string>();
  const walk = (n: B): void => {
    if (typeof n === "string") strings.add(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (typeof n === "object" && !("$f" in n) && !("$i" in n)) for (const [k, v] of Object.entries(n)) { keys.add(k); walk(v as B); }
  };
  walk(root);
  const K = [...keys].sort(), S = [...strings].sort();
  const out: number[] = [];
  const u32 = (at: number, v: number): void => { out[at] = v & 255; out[at + 1] = (v >>> 8) & 255; out[at + 2] = (v >>> 16) & 255; out[at + 3] = (v >>> 24) & 255; };
  const push32 = (v: number): number => { const at = out.length; u32(at, v); return at; };
  const pad = (): void => { while (out.length % 4) out.push(0); };
  const enc = ascii;
  out.push(0x59, 0x42, 7, 0);
  push32(0); push32(0); push32(0);
  const table = (list: string[], slot: number): void => {
    if (!list.length) return;
    pad();
    const at = out.length;
    u32(slot, at);
    push32(0xc2 | (list.length << 8));
    const offs = out.length;
    for (let i = 0; i <= list.length; i++) push32(0);
    list.forEach((s, i) => { u32(offs + 4 * i, out.length - at); out.push(...enc(s), 0); });
    u32(offs + 4 * list.length, out.length - at);
  };
  table(K, 4);
  table(S, 8);
  pad();
  const type = (n: B): number => typeof n === "string" ? 0xa0 : typeof n === "boolean" ? 0xd0 : Array.isArray(n) ? 0xc0
    : typeof n === "object" && "$f" in n ? 0xd2 : typeof n === "object" && "$i" in n ? 0xd1 : 0xc1;
  const scalar = (n: B): number => {
    if (typeof n === "string") return S.indexOf(n);
    if (typeof n === "boolean") return n ? 1 : 0;
    if ("$f" in (n as object)) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, (n as { $f: number }).$f, true); return d.getUint32(0, true); }
    return (n as { $i: number }).$i >>> 0;
  };
  // (a container written where it is; its children containers after it, their offsets filled in)
  const write = (n: B): number => {
    pad();
    const at = out.length;
    const items: [number, B][] = Array.isArray(n) ? n.map((v) => [0, v] as [number, B])
      : Object.entries(n as object).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [K.indexOf(k), v as B]);
    const slots: [number, B][] = [];
    if (Array.isArray(n)) {
      push32(0xc0 | (items.length << 8));
      for (const [, v] of items) out.push(type(v));
      pad();
      for (const [, v] of items) { const s = push32(type(v) >= 0xc0 && type(v) <= 0xc1 ? 0 : scalar(v)); if (type(v) >= 0xc0 && type(v) <= 0xc1) slots.push([s, v]); }
    } else {
      push32(0xc1 | (items.length << 8));
      for (const [k, v] of items) { push32(k | (type(v) << 24)); const s = push32(type(v) >= 0xc0 && type(v) <= 0xc1 ? 0 : scalar(v)); if (type(v) >= 0xc0 && type(v) <= 0xc1) slots.push([s, v]); }
    }
    for (const [s, v] of slots) u32(s, write(v));
    return at;
  };
  u32(12, write(root));
  return new Uint8Array(out);
}

/** numbers as Int */
export const norm = (n: unknown): B => typeof n === "number" ? { $i: n } : Array.isArray(n) ? n.map(norm)
  : n && typeof n === "object" && !("$f" in n) && !("$i" in n) ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, norm(v)])) : n as B;

export function sarc(members: Readonly<Record<string, Uint8Array>>): Uint8Array {
  const names = Object.keys(members).sort();
  const out: number[] = [];
  const u16 = (v: number): void => { out.push(v & 255, (v >>> 8) & 255); };
  const u32 = (v: number): void => { out.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); };
  const set32 = (at: number, v: number): void => { out[at] = v & 255; out[at + 1] = (v >>> 8) & 255; out[at + 2] = (v >>> 16) & 255; out[at + 3] = (v >>> 24) & 255; };
  out.push(0x53, 0x41, 0x52, 0x43); u16(0x14); u16(0xfeff); u32(0); u32(0); u16(0x100); u16(0);
  out.push(0x53, 0x46, 0x41, 0x54); u16(0xc); u16(names.length); u32(0x65);
  const enc = names.map((n) => [...ascii(n), 0]);
  let nameAt = 0, dataAt = 0;
  const entries: number[] = [];
  names.forEach((n, i) => {
    u32(0); u32(0x01000000 | (nameAt / 4)); entries.push(out.length); u32(dataAt); u32(dataAt + members[n].length);
    nameAt += Math.ceil(enc[i].length / 4) * 4;
    dataAt += Math.ceil(members[n].length / 8) * 8;
  });
  out.push(0x53, 0x46, 0x4e, 0x54); u16(8); u16(0);
  for (const e of enc) { out.push(...e); while (out.length % 4) out.push(0); }
  while (out.length % 8) out.push(0);
  set32(0x0c, out.length);
  for (const n of names) { out.push(...members[n]); while (out.length % 8) out.push(0); }
  set32(0x08, out.length);
  return new Uint8Array(out);
}
