// Pots come back: which broken pots to make whole, and how, over a memory given to it (tested over a fake one).
// A port of Willow Woods's host/hos_main.c oot_shelf_flags (pots, asked 2026-11-25): a pot's "broken" truth value is
// put back once Link is in a map of another folder, so it is there the next time its area is entered. The game keeps
// such a value by the actor's 64-bit hash in the data manager's keyed list (OOT_KEYED_*): +0xc58 how many, +0xc60 the
// entries, 16 bytes each sorted by the hash (+0 the hash, +8 its reset type, +12 the value's byte), the list
// flags.placement reads. Willow Woods set it with the game's own setter; a mod writes the byte.

export interface Mem {
  u8(at: number): number;
  u32(at: number): number;
  u64(at: number): number;
  hash(at: number): bigint;
  put8(at: number, v: number): void;
}

export const GAMEDATA_SLOT = 0x84c9e180;
const COUNT = 0xc58, TABLE = 0xc60, ENTRY = 16, VALUE = 12;

export function manager(m: Mem): number {
  const holder = m.u64(GAMEDATA_SLOT);
  return holder ? m.u64(holder) : 0;
}

/** The address of a placement's value byte (its id: 16 hex digits), or 0 when the list has none. */
export function valueAt(m: Mem, mgr: number, id: string): number {
  const n = m.u32(mgr + COUNT), table = m.u64(mgr + TABLE);
  if (!table || !n || n > 0x100000) return 0;
  const key = BigInt("0x" + id);
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1, k = m.hash(table + mid * ENTRY);
    if (k === key) return table + mid * ENTRY + VALUE;
    if (k < key) lo = mid + 1; else hi = mid;
  }
  return 0;
}

/** Whether a map (as the game names it: Market_Child) is of a folder (Market). */
export function inFolder(map: string | null, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

/** Makes whole every broken pot of the folders Link is not in (`pots`: folder -> pot ids); how many. */
export function makeWhole(m: Mem, map: string, pots: Readonly<Record<string, readonly string[]>>, folders: Iterable<string>): number {
  const mgr = manager(m);
  if (!mgr) return 0;
  let n = 0;
  for (const folder of folders) {
    if (inFolder(map, folder)) continue;
    for (const id of pots[folder] ?? []) {
      const at = valueAt(m, mgr, id);
      if (at && m.u8(at)) { m.put8(at, 0); n++; }
    }
  }
  return n;
}
