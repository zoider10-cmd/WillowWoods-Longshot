// Free Scarecrow's Song: where the song lives in the game's data, and what is written. A port of Willow Woods's
// host/hos_main.c oot_scarecrow_free (its comments have how each piece was found, 2026-11-21: the owner's saves before
// and after the adult's playback, and the game's own readers), here as plain reads and writes through `Mem`, so it is
// tested over a fake memory (test/main.test.ts) and src/main.ts gives it Longshot's memory.
//
// The game's data manager (GameDataMgr) is found from a slot in the game's data, [[GAMEDATA_SLOT]]. It keeps each kind
// of value in a list of entries and an open-addressing table of (name's hash, entry index) pairs:
//   kind        count   entries  table   table size  entry size  the value
//   Bool        +0x10   +0x18    +0x20   +0x2c       24          a byte at +22
//   Int         +0xd0   +0xd8    +0xe0   +0xec       40          +0x1c (and +0x20, the value it started the game with)
//   Enum        +0x250  +0x258   +0x260  +0x26c      56          +0x1c and +0x20 (a value's hash)
//   Binary      +0x6ec  +0x6d8   +0x6e0  (a list)    72          two buffers: +0x18 room, +0x20 data, +0x28 length; +0x30...
//   UIntArray   +0x7f0  +0x7f8   +0x800  +0x80c      64          two lists: +0x20 how many, +0x28 the numbers; +0x30, +0x38
// (Willow Woods read the Bools with the game's own getter and set them with its setter; the byte at +22 is the setter's
// fallback there. The test copy's run reads it beside the game's own value first: src/main.ts boolLayoutOk.)

/** The game's memory as the mod sees it: little-endian reads and writes at guest addresses. */
export interface Mem {
  u8(at: number): number;
  u32(at: number): number;
  u64(at: number): number;
  put8(at: number, v: number): void;
  put32(at: number, v: number): void;
  put64(at: number, v: number): void;
}

export const GAMEDATA_SLOT = 0x84c9e180;
export const SONG = 0x3339df55;            // (Binary: the recording, played back by the ocarina)
export const NOTES = 0xcc535536;           // (UIntArray: the notes, which the song list and Pierre read)
export const QUEST = 0x9472302b;           // (Enum: the scarecrow's quest)
export const QUEST_COMPLETE = 1275749364;  // (its value "Complete")
export const STEP = 0x5b3d04c1;            // (Enum: a step the adult's playback sets)
export const STEP_AFTER = 3661746881;
export const INT_A = 0x37c3f735;           // (Int: 20 before the playback, -1 after)
export const INT_B = 0x8566048e;           // (Int: 0 before, 12 after)
export const GOT = 0x5e86fb4d;             // (Bool: IsGet.Item_Melody_ScarecrowSong, the song list shows it)
export const GOT_SCENE = 0x23e7e426;       // (Bool: HavePlayedGetEvent.Item_Melody_ScarecrowSong)
export const BOOLS = [0x82cce1c8, 0xaf77d894, 0xb43290f9];   // (Bools the playback sets, not named in the game's files)
/** L R L R L (4 = L, 7 = R), and three empty notes. */
export const NOTES_LRLRL = [4, 7, 4, 7, 4, 0, 0, 0];
/** The recording of L R L R L as the game writes it (Willow Woods's, from the owner's own taught song), 0x178 bytes. */
export const RECORDING = [0x02808003, 16, 0x01808001, 18, 0x02808005, 18, 0x01808001, 20, 0x02808003, 14,
  0x01808001, 24, 0x02808005, 16, 0x01808001, 22, 0x02808003, 14, 0x01808001, 0];
export const RECORDING_BYTES = 0x178;

/** The data manager, or 0 while the game has none (the title screen, a load). */
export function manager(m: Mem): number {
  const holder = m.u64(GAMEDATA_SLOT);
  return holder ? m.u64(holder) : 0;
}

/** An entry of a hashed list: its address, or 0. */
function hashed(m: Mem, mgr: number, hash: number, count: number, entries: number, table: number, size: number, each: number): number {
  const t = m.u64(mgr + table), n = m.u32(mgr + size), c = m.u32(mgr + count);
  if (!t || !n || n > 1 << 20) return 0;
  for (let probe = 0, slot = hash % n; probe < n; probe++, slot = (slot + 1) % n) {
    const key = m.u32(t + slot * 8);
    if (!key) return 0;
    if (key !== hash) continue;
    const index = m.u32(t + slot * 8 + 4);
    return index < c ? m.u64(mgr + entries) + index * each : 0;
  }
  return 0;
}

export const boolEntry = (m: Mem, mgr: number, h: number): number => hashed(m, mgr, h, 0x10, 0x18, 0x20, 0x2c, 24);
export const intEntry = (m: Mem, mgr: number, h: number): number => hashed(m, mgr, h, 0xd0, 0xd8, 0xe0, 0xec, 40);
export const enumEntry = (m: Mem, mgr: number, h: number): number => hashed(m, mgr, h, 0x250, 0x258, 0x260, 0x26c, 56);
export const arrayEntry = (m: Mem, mgr: number, h: number): number => hashed(m, mgr, h, 0x7f0, 0x7f8, 0x800, 0x80c, 64);

/** The Binary's entry (a plain list of (hash, index) pairs): its address, or 0. */
export function binaryEntry(m: Mem, mgr: number, hash: number): number {
  const index = m.u64(mgr + 0x6e0), entries = m.u64(mgr + 0x6d8), n = m.u32(mgr + 0x6ec);
  if (!index || !entries || !n || n > 4096) return 0;
  for (let i = 0; i < n; i++) if (m.u32(index + 8 * i) === hash) return entries + 0x48 * m.u32(index + 8 * i + 4);
  return 0;
}

/** What one look did. */
export interface Result { why: string; song: boolean; data: boolean }

/** Gives the song where the save has none, and the quest and the learned flags with it; a song of the save's own
 * (taught to Bonooru) is kept. Nothing is done while the game's data is not there. `bools`: whether the Bools' byte may
 * be written (src/main.ts checks the layout first). */
export function giveSong(m: Mem, bools: boolean): Result {
  const mgr = manager(m);
  if (!mgr) return { why: "no game data yet", song: false, data: false };
  const song = binaryEntry(m, mgr, SONG), notes = arrayEntry(m, mgr, NOTES);
  const notesAt = notes && m.u32(notes + 0x20) >= 8 ? m.u64(notes + 0x28) : 0;
  if (!song || !notesAt) return { why: `the song's data not found (recording ${song ? "found" : "no"}, notes ${notesAt ? "found" : "no"})`, song: false, data: false };
  const first = m.u64(song + 0x20);
  let wrote = false;
  if (first && (m.u64(song + 0x28) === 0 || m.u32(first) === 0 || m.u32(notesAt) === 0)) {
    for (let b = 0; b < 2; b++) {   // (both lists of 8)
      const list = m.u32(notes + 0x20 + 0x10 * b) >= 8 ? m.u64(notes + 0x28 + 0x10 * b) : 0;
      for (let k = 0; list && k < 8; k++) m.put32(list + 4 * k, NOTES_LRLRL[k]);
    }
    for (let b = 0; b < 2; b++) {   // (both buffers: the song as the save has it, and the one kept beside it)
      const room = m.u64(song + 0x18 + 0x18 * b), data = m.u64(song + 0x20 + 0x18 * b);
      if (!data || room < RECORDING_BYTES) continue;
      for (let k = 0; k < RECORDING_BYTES / 4; k++) m.put32(data + 4 * k, k < RECORDING.length ? RECORDING[k] : 0);
      m.put64(song + 0x28 + 0x18 * b, RECORDING_BYTES);   // (its length: the whole room, as a taught song's)
      wrote = true;
    }
  }
  const quest = enumEntry(m, mgr, QUEST), step = enumEntry(m, mgr, STEP), a = intEntry(m, mgr, INT_A), b = intEntry(m, mgr, INT_B);
  const flags = [GOT, GOT_SCENE, ...BOOLS].map((h) => boolEntry(m, mgr, h));
  const done = (quest && m.u32(quest + 0x1c) === QUEST_COMPLETE) && (b && m.u32(b + 0x1c) === 12) &&
    (!bools || flags.every((f) => f && m.u8(f + 22) === 1));
  if (!wrote && done) return { why: "the song is the save's already", song: false, data: false };
  if (quest) { m.put32(quest + 0x1c, QUEST_COMPLETE); m.put32(quest + 0x20, QUEST_COMPLETE); }
  if (step) { m.put32(step + 0x1c, STEP_AFTER); m.put32(step + 0x20, STEP_AFTER); }
  for (const [e, v] of [[a, 0xffffffff], [b, 12]] as const) {
    if (!e) continue;
    if (m.u32(e + 0x20) === m.u32(e + 0x1c)) m.put32(e + 0x20, v);
    m.put32(e + 0x1c, v);
  }
  if (bools) for (const f of flags) if (f) m.put8(f + 22, 1);
  return { why: wrote ? "L R L R L given" : "the save's own song kept; its quest and flags set", song: wrote, data: true };
}

/** Named Bools, with their hashes, whose byte is checked against the game's own value (flags.get) before any Bool is
 * written: the songs' "got" flags, some held and some not in a save. */
export const BOOL_NAMES = ["IsGet.Item_Melody_ZeldaLullaby", "IsGet.Item_Melody_SariaSong", "IsGet.Item_Melody_EponaSong",
  "IsGet.Item_Melody_SunSong", "IsGet.Item_Melody_StormSong", "IsGet.Item_Melody_TimeSong",
  "IsGet.Item_Melody_ScarecrowSong", "HavePlayedGetEvent.Item_Melody_ScarecrowSong"];
export const BOOL_HASHES = [0x01c20002, 0xd3f8bfcc, 0xb492ac33, 0x165dd1ad, 0x2b39dd4f, 0x03b3450e, GOT, GOT_SCENE];

/** Whether the Bools' byte (+22 of an entry) reads as the game's own values (`known`, BOOL_NAMES' order; null: not
 * read): every one found and equal, and the bytes not all one value (so the check tells something). */
export function boolLayoutOk(m: Mem, known: readonly (number | null)[]): boolean {
  const mgr = manager(m);
  if (!mgr) return false;
  const seen: number[] = [];
  for (let i = 0; i < BOOL_HASHES.length; i++) {
    const e = boolEntry(m, mgr, BOOL_HASHES[i]);
    if (!e || known[i] === null || known[i] === undefined) return false;
    const b = m.u8(e + 22);
    if (b !== (known[i] ? 1 : 0)) return false;
    seen.push(b);
  }
  return seen.includes(0) && seen.includes(1);
}
