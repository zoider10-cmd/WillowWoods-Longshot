// Pots come back: which broken pots to make whole, and how, over a memory given to it (tested over a fake one).
// A port of Willow Woods's host/hos_main.c oot_shelf_flags (pots, asked 2026-11-25): a pot's "broken" truth value is
// put back once Link is in a map of another folder, so it is there the next time its area is entered. The game keeps
// such a value by the actor's 64-bit hash in the data manager's keyed list (OOT_KEYED_*): +0xc58 how many, +0xc60 the
// entries, 16 bytes each sorted by the hash (+0 the hash, +8 its reset type, +12 a byte). Willow Woods set it with the
// game's own setter, f_80f27130, and so does this, the setter's way: it does not write the value, it queues it, and the
// game applies its queue later. The queue (read from the setter's code, 2026-12-07): +0xc68 its room, +0xc70 its
// entries (8 bytes: the value's byte, then the entry's index as a u32 at +4), +0xc78 a word: the number queued in its
// low 20 bits, a count of changes in the next 8 (bumped by each write, back to 0 past 0xff). The first try wrote the +12
// byte alone: a pot came back once, then never (the owner, 2026-12-07): the game's own state was not that byte.
// Whether a pot is broken is the game's own answer, flags.placement (src/main.ts gives it).

export interface Mem {
  u32(at: number): number;
  u64(at: number): number;
  hash(at: number): bigint;
  put32(at: number, v: number): void;
  /** Bytes written together (an entry of the queue, then the queue's word: one write each, in order). */
  put(at: number, bytes: Uint8Array): void;
}

export const GAMEDATA_SLOT = 0x84c9e180;
const COUNT = 0xc58, TABLE = 0xc60, ENTRY = 16, ROOM = 0xc68, QUEUE = 0xc70, QUEUED = 0xc78;

export function manager(m: Mem): number {
  const holder = m.u64(GAMEDATA_SLOT);
  return holder ? m.u64(holder) : 0;
}

/** A placement's index in the keyed list (its id: 16 hex digits), or -1 when the list has none. */
export function indexOf(m: Mem, mgr: number, id: string): number {
  const n = m.u32(mgr + COUNT), table = m.u64(mgr + TABLE);
  if (!table || !n || n > 0x100000) return -1;
  const key = BigInt("0x" + id);
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1, k = m.hash(table + mid * ENTRY);
    if (k === key) return mid;
    if (k < key) lo = mid + 1; else hi = mid;
  }
  return -1;
}

/** Queues a placement's value as the game's setter does; false when the queue has no room (the game's setter then
 * empties it first: left to the next try). */
export function queueValue(m: Mem, mgr: number, index: number, value: number): boolean {
  const word = m.u32(mgr + QUEUED), queued = word & 0xfffff, room = m.u32(mgr + ROOM), queue = m.u64(mgr + QUEUE);
  if (!queue || queued >= room) return false;
  const entry = new Uint8Array(8), view = new DataView(entry.buffer);
  entry[0] = value & 1;
  view.setUint32(4, index, true);
  m.put(queue + queued * 8, entry);
  const changes = (word >>> 20) & 0xff;
  m.put32(mgr + QUEUED, ((word & 0xf0000000) | (changes === 0xff ? 0 : (changes + 1) << 20) | (queued + 1)) >>> 0);
  return true;
}

/** Whether a map (as the game names it: Market_Child) is of a folder (Market). */
export function inFolder(map: string | null, folder: string): boolean {
  return !!map && (map === folder || map.startsWith(folder + "_"));
}

/** Makes whole every broken pot of the folders Link is not in (`pots`: folder -> pot ids; `broken`: the game's own
 * answer for a pot); how many were queued. */
export function makeWhole(m: Mem, map: string, pots: Readonly<Record<string, readonly string[]>>, folders: Iterable<string>,
                          broken: (id: string) => boolean): number {
  const mgr = manager(m);
  if (!mgr) return 0;
  let n = 0;
  for (const folder of folders) {
    if (inFolder(map, folder)) continue;
    for (const id of pots[folder] ?? []) {
      if (!broken(id)) continue;
      const i = indexOf(m, mgr, id);
      if (i >= 0 && queueValue(m, mgr, i, 0)) n++;
    }
  }
  return n;
}
