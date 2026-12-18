// A tiny big-endian BYML writer for the tests: a made-up flag list (Data.Bool and Data.Int, each a list of
// {DefaultValue, Hash}) in the layout the game's GameDataList has, so findFlags reads it. No game data.

export interface MadeFlag { readonly hash: number; readonly value: number }

export interface MadeExp { readonly hash: number; readonly steps: readonly (readonly number[])[] }
export interface MadeEnum { readonly hash: number; readonly value: number; readonly values: readonly number[] }

export function flagList(bools: readonly MadeFlag[], ints: readonly MadeFlag[], exps: readonly MadeExp[] = [], enums: readonly MadeEnum[] = []): Uint8Array {
  const keys = ["Bool", "BoolExp", "Data", "DefaultValue", "Enum", "Hash", "Int", "Values"];
  const K = (k: string): number => keys.indexOf(k);
  const out: number[] = [];
  const u32 = (at: number, v: number): void => { out[at] = (v >>> 24) & 255; out[at + 1] = (v >>> 16) & 255; out[at + 2] = (v >>> 8) & 255; out[at + 3] = v & 255; };
  const push32 = (v: number): void => { const at = out.length; u32(at, v); };
  const pad = (): void => { while (out.length % 4) out.push(0); };
  // header
  out.push(0x42, 0x59, 0, 7);
  push32(16); push32(0); push32(0);   // key table, string table, root (set later)
  // key table
  const kt = out.length;
  out.push(0xc2, 0, 0, keys.length);
  const offs = out.length;
  for (let i = 0; i <= keys.length; i++) push32(0);
  for (let i = 0; i < keys.length; i++) {
    u32(offs + 4 * i, out.length - kt);
    for (const ch of keys[i]) out.push(ch.charCodeAt(0));
    out.push(0);
  }
  u32(offs + 4 * keys.length, out.length - kt);
  pad();
  const dict = (entries: [string, number, number][]): number => {
    const at = out.length;
    out.push(0xc1, 0, 0, entries.length);
    for (const [k, t, v] of entries.sort((a, b) => K(a[0]) - K(b[0]))) { out.push(0, 0, K(k), t); push32(v); }
    return at;
  };
  const array = (nodes: number[], type = 0xc1): number => {
    const at = out.length;
    out.push(0xc0, (nodes.length >> 16) & 255, (nodes.length >> 8) & 255, nodes.length & 255);
    for (let i = 0; i < nodes.length; i++) out.push(type);
    pad();
    for (const n of nodes) push32(n);
    return at;
  };
  const u64s = (ns: readonly number[]): number[] => ns.map((n) => { pad(); const at = out.length; push32(0); push32(n); return at; });
  const nums = (ns: readonly number[]): number => { const offs = u64s(ns); pad(); return array(offs, 0xd5); };
  const b = array(bools.map((f) => dict([["DefaultValue", 0xd0, f.value], ["Hash", 0xd3, f.hash]])));
  const n = array(ints.map((f) => dict([["DefaultValue", 0xd1, f.value], ["Hash", 0xd3, f.hash]])));
  const x = array(exps.map((e) => { const steps = e.steps.map(nums); pad(); const v = array(steps, 0xc0); pad(); return dict([["Hash", 0xd3, e.hash], ["Values", 0xc0, v]]); }));
  const en = array(enums.map((e) => { const v = nums(e.values); pad(); return dict([["DefaultValue", 0xd3, e.value], ["Hash", 0xd3, e.hash], ["Values", 0xc0, v]]); }));
  const data = dict([["Bool", 0xc0, b], ["BoolExp", 0xc0, x], ["Enum", 0xc0, en], ["Int", 0xc0, n]]);
  const root = dict([["Data", 0xc1, data]]);
  u32(12, root);
  return Uint8Array.from(out);
}
