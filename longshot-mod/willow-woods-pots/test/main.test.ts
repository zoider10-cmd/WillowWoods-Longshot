// The pots mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game, src/pots.ts over a fake memory.
import type { Tests } from "longshot/testing";
import { GAMEDATA_SLOT, inFolder, makeWhole, valueAt, type Mem } from "../src/pots.ts";

function fake(entries: [string, number][]) {
  const bytes = new Map<number, number>(), hashes = new Map<number, bigint>(), words = new Map<number, number>();
  const m: Mem = {
    u8: (at) => bytes.get(at) ?? 0, u32: (at) => words.get(at) ?? 0, u64: (at) => words.get(at) ?? 0,
    hash: (at) => hashes.get(at) ?? 0n, put8: (at, v) => { bytes.set(at, v); },
  };
  const MGR = 0x1000, HOLDER = 0x2000, TABLE = 0x100000;
  words.set(GAMEDATA_SLOT, HOLDER); words.set(HOLDER, MGR);
  const sorted = [...entries].sort((a, b) => (BigInt("0x" + a[0]) < BigInt("0x" + b[0]) ? -1 : 1));
  words.set(MGR + 0xc58, sorted.length); words.set(MGR + 0xc60, TABLE);
  sorted.forEach(([id, v], i) => { hashes.set(TABLE + i * 16, BigInt("0x" + id)); bytes.set(TABLE + i * 16 + 12, v); });
  return { m, mgr: MGR, byte: (id: string) => m.u8(valueAt(m, MGR, id)) };
}

export default {
  "a broken pot of an area Link has left is whole again; his area's stay broken": (_game, assert) => {
    const f = fake([["b8084eb27380ee0e", 1], ["c2924ed4052c6496", 1], ["00000000000000a1", 1], ["ffff000000000001", 0]]);
    assert.ok(valueAt(f.m, f.mgr, "b8084eb27380ee0e") > 0, "found by its hash");
    assert.equal(valueAt(f.m, f.mgr, "1234567812345678"), 0, "a hash the list has not");
    const pots = { Market: ["b8084eb27380ee0e", "ffff000000000001"], KakarikoVillage: ["c2924ed4052c6496"] };
    const n = makeWhole(f.m, "KakarikoVillage_Adult", pots, ["Market", "KakarikoVillage"]);
    assert.equal(n, 1, "the Market's broken pot alone");
    assert.equal(f.byte("b8084eb27380ee0e"), 0);
    assert.equal(f.byte("c2924ed4052c6496"), 1, "the pot of the area he is in stays broken");
    assert.equal(f.byte("00000000000000a1"), 1, "no pot of the shuffle: not touched");
  },
  "a map is of a folder by its name": (_game, assert) => {
    assert.ok(inFolder("Market_Child", "Market") && inFolder("DodongoCavern", "DodongoCavern"));
    assert.ok(!inFolder("MarketPlace_Child", "Market") && !inFolder(null, "Market"));
  },
} satisfies Tests;
