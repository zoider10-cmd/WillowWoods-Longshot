// The tunics mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game (src/names.ts alone).
import type { Tests } from "longshot/testing";
import { NAMES, STAGE, bytesOf, nameFor, stageOf } from "../src/names.ts";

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
  "every name the register is pointed at has a place of its own in main's last page, past its .bss": (_game, assert) => {
    for (const age of ["child", "adult"] as const) {
      for (const now of ["Armor_Adult_Goron", "Armor_Adult_Zora", "Armor_Adult_Normal", "Armor_Child_Goron", "Armor_Child_Zora", "Armor_Child_Normal", "Obj_Armor_Child_Normal"]) {
        const want = nameFor(now, age);
        if (want) assert.ok(NAMES.includes(want), want);
      }
    }
    assert.ok(STAGE >= 0x80020000 + 0x4e9a4c8, "past the .bss");
    assert.ok(stageOf(NAMES[NAMES.length - 1]) + 32 <= 0x84ebb000, "inside its last page");
    assert.ok(NAMES.every((n) => bytesOf(n).length <= 32));
  },
} satisfies Tests;
