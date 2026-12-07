// The song mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game, src/song.ts over a fake memory.
import type { Tests } from "longshot/testing";
import { BOOL_HASHES, BOOLS, GAMEDATA_SLOT, GOT, GOT_SCENE, INT_A, INT_B, NOTES, NOTES_LRLRL, QUEST, QUEST_COMPLETE, RECORDING,
  RECORDING_BYTES, SONG, STEP, STEP_AFTER, boolLayoutOk, giveSong, type Mem } from "../src/song.ts";

/** A fake game data manager in a little-endian memory, laid out as the game's (src/song.ts's table). */
function fake(opts: { song?: boolean; bools?: Record<number, number> } = {}) {
  const bytes = new Map<number, number>();
  const m: Mem & { word(at: number): number } = {
    u8: (at) => bytes.get(at) ?? 0,
    u32: (at) => [0, 1, 2, 3].reduce((v, i) => v + (bytes.get(at + i) ?? 0) * 2 ** (8 * i), 0),
    u64: (at) => m.u32(at) + m.u32(at + 4) * 2 ** 32,
    put8: (at, v) => { bytes.set(at, v & 0xff); },
    put32: (at, v) => { for (let i = 0; i < 4; i++) bytes.set(at + i, Math.floor((v >>> 0) / 2 ** (8 * i)) & 0xff); },
    put64: (at, v) => { m.put32(at, v % 2 ** 32); m.put32(at + 4, Math.floor(v / 2 ** 32)); },
    word: (at) => m.u32(at),
  };
  const MGR = 0x10000000, HOLDER = 0x10100000;
  m.put64(GAMEDATA_SLOT, HOLDER); m.put64(HOLDER, MGR);
  let free = 0x20000000;
  const alloc = (n: number) => { const a = free; free += (n + 15) & ~15; return a; };
  const list = (count: number, entries: number, table: number, size: number, each: number, hashes: number[]) => {
    const n = 64, t = alloc(n * 8), e = alloc(each * hashes.length);
    m.put32(MGR + count, hashes.length); m.put64(MGR + entries, e); m.put64(MGR + table, t); m.put32(MGR + size, n);
    hashes.forEach((h, i) => { let s = h % n; while (m.u32(t + s * 8)) s = (s + 1) % n; m.put32(t + s * 8, h); m.put32(t + s * 8 + 4, i); });
    return (h: number) => e + each * hashes.indexOf(h);
  };
  const bool = list(0x10, 0x18, 0x20, 0x2c, 24, [...BOOL_HASHES, ...BOOLS]);
  for (const [h, v] of Object.entries(opts.bools ?? {})) m.put8(bool(Number(h)) + 22, v);
  const int = list(0xd0, 0xd8, 0xe0, 0xec, 40, [INT_A, INT_B]);
  m.put32(int(INT_A) + 0x1c, 20); m.put32(int(INT_A) + 0x20, 20);
  const en = list(0x250, 0x258, 0x260, 0x26c, 56, [QUEST, STEP]);
  const arr = list(0x7f0, 0x7f8, 0x800, 0x80c, 64, [NOTES]);
  for (let b = 0; b < 2; b++) { m.put32(arr(NOTES) + 0x20 + 0x10 * b, 8); m.put64(arr(NOTES) + 0x28 + 0x10 * b, alloc(32)); }
  const bins = alloc(0x48 * 2), index = alloc(16);
  m.put64(MGR + 0x6d8, bins); m.put64(MGR + 0x6e0, index); m.put32(MGR + 0x6ec, 2);
  m.put32(index, 0x1234); m.put32(index + 4, 0); m.put32(index + 8, SONG); m.put32(index + 12, 1);
  const song = bins + 0x48;
  for (let b = 0; b < 2; b++) { m.put64(song + 0x18 + 0x18 * b, RECORDING_BYTES); m.put64(song + 0x20 + 0x18 * b, alloc(RECORDING_BYTES)); }
  if (opts.song) { m.put32(m.u64(song + 0x20), 0x0280800a); m.put64(song + 0x28, RECORDING_BYTES); m.put32(m.u64(arr(NOTES) + 0x28), 1); }
  return { m, bool, int, en, arr, song };
}

export default {
  "a save with no song is given L R L R L, both copies, with its quest and flags": (_game, assert) => {
    const f = fake();
    const r = giveSong(f.m, true);
    assert.ok(r.song && r.data, r.why);
    for (let b = 0; b < 2; b++) {
      const notes = f.m.u64(f.arr(NOTES) + 0x28 + 0x10 * b);
      assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((k) => f.m.u32(notes + 4 * k)), NOTES_LRLRL);
      const data = f.m.u64(f.song + 0x20 + 0x18 * b);
      assert.equal(f.m.u32(data), RECORDING[0]);
      assert.equal(f.m.u32(data + 4 * (RECORDING.length - 2)), RECORDING[RECORDING.length - 2]);
      assert.equal(f.m.u64(f.song + 0x28 + 0x18 * b), RECORDING_BYTES, "its length set: a song without it is an empty song");
    }
    assert.equal(f.m.u32(f.en(QUEST) + 0x1c), QUEST_COMPLETE);
    assert.equal(f.m.u32(f.en(STEP) + 0x20), STEP_AFTER);
    assert.equal(f.m.u32(f.int(INT_A) + 0x1c), 0xffffffff);
    assert.equal(f.m.u32(f.int(INT_B) + 0x1c), 12);
    for (const h of [GOT, GOT_SCENE, ...BOOLS]) assert.equal(f.m.u8(f.bool(h) + 22), 1);
    const again = giveSong(f.m, true);
    assert.ok(!again.song && !again.data, `a second look writes nothing: ${again.why}`);
  },
  "a save's own song is kept, its quest and flags set; the Bools left when their layout is not checked": (_game, assert) => {
    const f = fake({ song: true });
    const r = giveSong(f.m, false);
    assert.ok(!r.song && r.data, r.why);
    assert.equal(f.m.u32(f.m.u64(f.song + 0x20)), 0x0280800a, "the taught song is not written over");
    assert.equal(f.m.u32(f.en(QUEST) + 0x1c), QUEST_COMPLETE);
    assert.equal(f.m.u8(f.bool(GOT) + 22), 0, "no Bool written without the layout's check");
  },
  "the Bools' layout is checked against the game's own values": (_game, assert) => {
    const held = { [BOOL_HASHES[0]]: 1, [BOOL_HASHES[1]]: 1 };
    const f = fake({ bools: held });
    const known = BOOL_HASHES.map((h) => held[h] ?? 0);
    assert.ok(boolLayoutOk(f.m, known), "every byte as the game says, some held and some not");
    assert.ok(!boolLayoutOk(f.m, known.map((v, i) => (i === 2 ? 1 : v))), "one that differs: not as expected");
    assert.ok(!boolLayoutOk(fake().m, BOOL_HASHES.map(() => 0)), "all one value: it tells nothing");
    assert.ok(!boolLayoutOk(f.m, known.map((v, i) => (i === 0 ? null : v))), "one not read");
  },
  "no game data: nothing is done": (_game, assert) => {
    const blank: Mem = { u8: () => 0, u32: () => 0, u64: () => 0, put8: () => assert.fail("a write"), put32: () => assert.fail("a write"), put64: () => assert.fail("a write") };
    assert.ok(!giveSong(blank, true).data);
  },
} satisfies Tests;
