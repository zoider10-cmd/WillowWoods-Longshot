import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { PlanBuilder, PARTS, PART_SIZE, fromParts, seedOfParts, toParts } from "../src/plan.ts";

function legacy(text: string): string[] {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  const tag = h.toString(16).padStart(8, "0");
  const n = Math.ceil(text.length / 4064);
  return Array.from({ length: n }, (_, k) => `${tag}|${k}|${n}|${text.slice(k * 4064, (k + 1) * 4064)}`);
}

export default {
  "Restart settings keep a large plan, including every language, in at most 16 parts": (_game, assert) => {
    const b = new PlanBuilder(70469, "stamp", "makeSeed");
    for (let i = 0; i < 300; i++) {
      const id = [1103515245, 2654435761].map(m => (Math.imul(i, m) >>> 0).toString(16).padStart(8, "0")).join("");
      b.chest("Banc/Map" + (i % 60) + "/Child_Dynamic.bcett.byml.zs", id, "Item_" + (i % 77), "Item_" + (i % 34));
    }
    for (let i = 0; i < 240; i++) b.gift("gift_" + i, "Item_" + (i % 92));
    const languages = Array.from({ length: 12 }, (_, i) => "lang_" + i);
    const lines = Array.from({ length: 60 }, (_, i) => languages.map(l =>
      l + " ~ " + i + ": \\tag\\ \"A traveler can find item " + (i % 17) + " in the northern forest near stone " + i + ".\" \u00e9\u65e5\ud83c\udf32"));
    const plan = { ...b.build(), tx: { L: languages, S: lines } };
    const raw = JSON.stringify(plan);
    assert.ok(raw.length > 16 * PART_SIZE);
    const parts = toParts(plan);
    log.info("[measure] mixed plan " + raw.length + " code units, stored " + parts.join("").length + " bytes");
    assert.equal(parts.length, PARTS);
    assert.ok(parts.slice(16).every(x => x === ""));
    assert.ok(parts.every(s => s.length <= PART_SIZE && /^[\x20-\x7e]*$/.test(s)));
    assert.equal(seedOfParts([parts[0]]), 70469);
    assert.equal(JSON.stringify(fromParts(parts)), raw);
    assert.equal(fromParts([parts[0]]), null);
    assert.equal(fromParts([parts[0], parts[1] + "!", ...parts.slice(2)]), null);
    const other = toParts({ ...plan, seed: 7 });
    assert.equal(fromParts([parts[0], other[1], ...parts.slice(2)]), null);
    const newer = toParts({ ...plan, v: 999 });
    assert.equal(seedOfParts(newer), 70469);
    assert.equal(fromParts(newer), null);
  },
  "Restart settings still read a plain 17-part plan and reject invalid counts": (_game, assert) => {
    const plan = new PlanBuilder(9, "s".repeat(66400), "makeSeed").build();
    const parts = legacy(JSON.stringify(plan));
    assert.equal(parts.length, 17);
    assert.equal(seedOfParts(parts), 9);
    assert.deepEqual(fromParts(parts), plan);
    for (const data of ["Z1|9|~", "Z1|9|~!bad!", "Z1|9|~010", "Z1|9|~000", "Z1|9|~zzz",
      "Z1|9|" + JSON.stringify({ ...plan, seed: 8 }), "Z1|9|x" + "~01o".repeat(4000)]) {
      assert.equal(fromParts(legacy(data)), null);
    }
    assert.equal(fromParts(["811c9dc5|0|0|"]), null);
    assert.equal(fromParts(["811c9dc5|0|9999999999|"]), null);
  },
} satisfies Tests;
