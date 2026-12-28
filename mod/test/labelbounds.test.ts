// Made-up message labels. The neighboring section and alignment padding are not part of a label.
import type { Tests } from "longshot/testing";
import { msbtLabels } from "../src/mapfile.ts";
import { msbt } from "./lebyml.ts";

export default {
  "Message label bounds: complete groups and empty groups": (_game, assert) => {
    assert.deepEqual(msbtLabels(msbt([[], ["a", "bc"], []])), ["a", "bc"]);
  },
  "Message label bounds: one extra label past the section": (_game, assert) => {
    const data = msbt([["a"]]);
    new DataView(data.buffer).setUint32(0x54, 2, true);
    assert.throws(() => msbtLabels(data), /label/);
  },
  "Message label bounds: a group starting outside the label section": (_game, assert) => {
    const data = msbt([["a"]]);
    new DataView(data.buffer).setUint32(0x58, data.length, true);
    assert.throws(() => msbtLabels(data), /label/);
  },
  "Message label bounds: a name missing its final index": (_game, assert) => {
    const data = msbt([["a"]]);
    data[0x5c] = 2;
    assert.throws(() => msbtLabels(data), /label/);
  },
  "Message label bounds: a cut inside the section": (_game, assert) => {
    const data = msbt([["a"]]);
    assert.throws(() => msbtLabels(data.slice(0, 0x61)), /section/);
  },
} satisfies Tests;
