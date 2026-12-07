// The pots mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game, src/pots.ts over a fake memory.
import type { Tests } from "longshot/testing";
import { GAMEDATA_SLOT, inFolder, indexOf, makeWhole, queueValue, type Mem } from "../src/pots.ts";

function fake(ids: string[], room = 16) {
  const bytes = new Map<number, number>(), hashes = new Map<number, bigint>(), words = new Map<number, number>();
  const m: Mem = {
    u32: (at) => [0, 1, 2, 3].reduce((v, i) => v + (bytes.get(at + i) ?? 0) * 2 ** (8 * i), 0),
    u64: (at) => words.get(at) ?? 0,
    hash: (at) => hashes.get(at) ?? 0n,
    put: (at, b) => b.forEach((v, i) => bytes.set(at + i, v)),
    put32: (at, v) => { for (let i = 0; i < 4; i++) bytes.set(at + i, Math.floor((v >>> 0) / 2 ** (8 * i)) & 0xff); },
  };
  const MGR = 0x1000, HOLDER = 0x2000, TABLE = 0x100000, QUEUE = 0x200000;
  words.set(GAMEDATA_SLOT, HOLDER); words.set(HOLDER, MGR);
  const sorted = [...ids].sort((a, b) => (BigInt("0x" + a) < BigInt("0x" + b) ? -1 : 1));
  m.put32(MGR + 0xc58, sorted.length); words.set(MGR + 0xc60, TABLE);
  sorted.forEach((id, i) => hashes.set(TABLE + i * 16, BigInt("0x" + id)));
  m.put32(MGR + 0xc68, room); words.set(MGR + 0xc70, QUEUE); m.put32(MGR + 0xc78, 0x30500002);   // (2 queued already)
  const queued = () => {
    const out: [number, number][] = [];
    for (let k = 0; k < (m.u32(MGR + 0xc78) & 0xfffff); k++) out.push([bytes.get(QUEUE + k * 8) ?? 0, m.u32(QUEUE + k * 8 + 4)]);
    return out;
  };
  return { m, mgr: MGR, queued, word: () => m.u32(MGR + 0xc78), index: (id: string) => sorted.indexOf(id) };
}

export default {
  "a broken pot of an area Link has left is queued whole, the game's way; his area's are not": (_game, assert) => {
    const ids = ["b8084eb27380ee0e", "c2924ed4052c6496", "00000000000000a1", "ffff000000000001"];
    const f = fake(ids);
    assert.equal(indexOf(f.m, f.mgr, "c2924ed4052c6496"), f.index("c2924ed4052c6496"), "found by its hash");
    assert.equal(indexOf(f.m, f.mgr, "1234567812345678"), -1);
    const pots = { Market: ["b8084eb27380ee0e", "ffff000000000001"], KakarikoVillage: ["c2924ed4052c6496"] };
    const isBroken = new Set(["b8084eb27380ee0e", "ffff000000000001", "c2924ed4052c6496"]);
    const n = makeWhole(f.m, "KakarikoVillage_Adult", pots, ["Market", "KakarikoVillage"], (id) => isBroken.has(id));
    assert.equal(n, 2, "the Market's two broken pots");
    const q = f.queued();
    assert.equal(q.length, 4, "after the two the queue had: one place each");
    assert.deepEqual(q.slice(2), [[0, f.index("b8084eb27380ee0e")], [0, f.index("ffff000000000001")]], "value 0, each its index");
    assert.equal(f.word() >>> 28, 3, "the word's top four bits kept");
    assert.equal((f.word() >>> 20) & 0xff, 0x07, "its count of changes bumped once a write");
  },
  "no room in the queue: nothing written, left to the next try": (_game, assert) => {
    const f = fake(["b8084eb27380ee0e"], 2);
    assert.ok(!queueValue(f.m, f.mgr, 0, 0));
    assert.equal(f.queued().length, 2);
  },
  "a map is of a folder by its name": (_game, assert) => {
    assert.ok(inFolder("Market_Child", "Market") && inFolder("DodongoCavern", "DodongoCavern"));
    assert.ok(!inFolder("MarketPlace_Child", "Market") && !inFolder(null, "Market"));
  },
} satisfies Tests;
