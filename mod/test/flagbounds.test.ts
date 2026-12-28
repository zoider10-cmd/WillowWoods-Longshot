// A made-up, big-endian flag list. Corrupt one boundary at a time, without reading the game.
import type { Tests } from "longshot/testing";
import { findFlags, formulaSets, flagHash, ALWAYS_FLAG, ALWAYS_EXP } from "../src/flags.ts";
import { flagList } from "./byml.ts";

function sample() {
  const bytes = flagList([{ hash: 42, value: 1 }], []);
  const d = new DataView(bytes.buffer);
  const keys = d.getUint32(4), root = d.getUint32(12), data = d.getUint32(root + 8);
  const bools = d.getUint32(data + 8), first = d.getUint32(bools + 8);
  const end = keys + d.getUint32(keys + 4 + 4 * bytes[keys + 3]);
  return { bytes, d, keys, end, root, bools, first };
}
const read = (b: Uint8Array) => findFlags(b.buffer as ArrayBuffer, "Bool", ["#2a"]);

export default {
  "Flag list bounds: valid list and a short header": (_game, assert) => {
    const { bytes } = sample();
    assert.equal(read(bytes)[0].now, 1);
    assert.throws(() => read(bytes.slice(0, 15)), /flag list.*header/);
  },
  "Flag list bounds: key count needs all offsets and the final limit": (_game, assert) => {
    const { bytes, keys } = sample();
    assert.throws(() => read(bytes.slice(0, keys + 7)), /flag list.*key/);
  },
  "Flag list bounds: key starts outside the file": (_game, assert) => {
    const { bytes, d, keys } = sample();
    d.setUint32(keys + 4, bytes.length + 1);
    assert.throws(() => read(bytes), /flag list.*key/);
  },
  "Flag list bounds: a missing final zero cannot run into the next table": (_game, assert) => {
    const { bytes, end } = sample();
    bytes[end - 1] = 65;
    assert.throws(() => read(bytes), /flag list.*key/);
  },
  "Flag list bounds: a cut inside the final name": (_game, assert) => {
    const { bytes, end } = sample();
    assert.throws(() => read(bytes.slice(0, end - 1)), /flag list.*key/);
  },
  "Flag list bounds: too many fields in a dictionary": (_game, assert) => {
    const { bytes, root } = sample();
    bytes[root + 1] = 255;
    assert.throws(() => read(bytes), /flag list.*dictionary/);
  },
  "Flag list bounds: the entire typed array must fit": (_game, assert) => {
    const { bytes, bools } = sample();
    bytes[bools + 1] = 255;
    assert.throws(() => read(bytes), /flag list.*array/);
  },
  "Flag list bounds: a truncated flag dictionary even if the first fields fit": (_game, assert) => {
    const { bytes, first } = sample();
    bytes[first + 1] = 255;
    assert.throws(() => read(bytes), /flag list.*dictionary/);
  },
  "Flag list bounds: a formula's nested array": (_game, assert) => {
    const bytes = flagList([{ hash: flagHash(ALWAYS_FLAG), value: 0 }], [], [{ hash: flagHash(ALWAYS_EXP), steps: [[12]] }]);
    const d = new DataView(bytes.buffer);
    const data = d.getUint32(d.getUint32(12) + 8);
    const exps = d.getUint32(data + 16), entry = d.getUint32(exps + 8);
    const steps = d.getUint32(entry + 16);
    bytes[steps + 1] = 255;
    assert.throws(() => formulaSets(bytes.buffer as ArrayBuffer), /flag list.*array/);
  },
} satisfies Tests;
