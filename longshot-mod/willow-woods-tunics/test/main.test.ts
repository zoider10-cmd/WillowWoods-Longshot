// The tunics mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game (src/names.ts alone).
import type { Tests } from "longshot/testing";
import { bytesOf, nameFor } from "../src/names.ts";

export default {
  "a child's tunic is his own actor's, an adult's the adult's; the age not known writes nothing": (_game, assert) => {
    assert.equal(nameFor("Armor_Adult_Goron", "child"), "Armor_Child_Goron");
    assert.equal(nameFor("Armor_Adult_Zora", "child"), "Armor_Child_Zora");
    assert.equal(nameFor("Armor_Adult_Normal", "child"), "Armor_Child_Normal");
    assert.equal(nameFor("Obj_Armor_Child_Normal", "child"), "Armor_Child_Normal", "his own plain tunic, the page's");
    assert.equal(nameFor("Armor_Child_Zora", "adult"), "Armor_Adult_Zora");
    assert.equal(nameFor("Armor_Adult_Zora", "adult"), null, "right already");
    assert.equal(nameFor("Armor_Child_Goron", "child"), null);
    assert.equal(nameFor("Armor_Adult_Goron", null), null);
    assert.equal(nameFor("", "child"), null, "none worn");
  },
  "a name written is never longer than the one it replaces": (_game, assert) => {
    for (const [now, age] of [["Armor_Adult_Goron", "child"], ["Obj_Armor_Child_Normal", "child"], ["Armor_Child_Normal", "adult"]] as const) {
      const want = nameFor(now, age)!;
      assert.ok(bytesOf(want).length <= now.length + 1, `${now} -> ${want}`);
      assert.equal(bytesOf(want)[want.length], 0, "ended");
    }
  },
} satisfies Tests;
