import type { Tests } from "longshot/testing";
import { PAGE_KEY } from "../src/checkspage.tsx";
import { MOD_ID, cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PlanBuilder, toParts } from "../src/plan.ts";
import { seedIdentity } from "../src/saveseed.ts";
import { bottleState, SHOW_LETTER } from "../src/bottles.ts";

export default {
  "Bug 570: missing wheel data is not evidence the letter was emptied": (_game, assert) => {
    const flags = (key: string) => Number(key === "IsGet.Item_Bottle" || key === "IsGet.Item_Bottle_Letter");
    const last = { letter: true, delivered: false, usable: false };
    assert.deepEqual(bottleState(flags, () => 0, () => null, last), last);
    assert.equal(bottleState(flags, () => 0, () => null).usable, false);
  },
  "Bug 570: wheel contents override an empty pouch count and a stale generic bottle flag": (_game, assert) => {
    const read = (shown: boolean, ...usable: string[]) => bottleState(
      key => Number(key === "IsGet.Item_Bottle" || key === "IsGet.Item_Bottle_Letter" || (key === SHOW_LETTER && shown)),
      () => 0, item => usable.includes(item));
    assert.deepEqual(read(false, "Item_Bottle_Letter"), { letter: true, delivered: false, usable: false });
    assert.deepEqual(read(false, "Item_Bottle_Letter", "Item_Bottle_Milk"), { letter: true, delivered: false, usable: true });
    assert.deepEqual(read(true, "Item_Bottle"), { letter: false, delivered: true, usable: true });
    assert.deepEqual(bottleState(key => Number(key === "IsGet.Item_Bottle_Letter"), () => 0, () => false),
      { letter: false, delivered: false, usable: false });
  },
  "Bug 570: a letter alone does not give a usable bottle, delivery preserves progress": {
    fake: true, run: async (game, assert) => {
      const seed = 570, st = settingsStamp(cutSettings());
      const builder = new PlanBuilder(seed, st, "letter fixture");
      builder.fp = FP;
      game.setSetting("seed", seed);
      toParts(builder.build()).forEach((part, i) => game.setSetting("plan" + i, part));
      const files = { "checks.txt": [
        "Town|Letter route|Town|C|0 0 0|RL|00000000000000a1|Item_Bottle",
        "Town|Bottle route|Town|C|1 0 0|BO|00000000000000a2|Item_Bottle", "",
      ].join("\n") };
      game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files } });
      await game.start();
      game.ui.host(MOD_ID, "settings");
      game.gfx.setRenderer({ menuOpen: true });
      game.setHeld("Item_Bottle_Letter", 1);
      game.setFlag("IsGet.Item_Bottle_Letter", 1, { kind: "bool" });
      game.setFlag("IsGet.Item_Bottle", 1, { kind: "bool" });
      await game.frames(40);
      game.ui.activate(game.ui.find({ focusKey: "area:Town" }));
      const reachable = (i: number) => /In logic/.test(game.ui.text(game.ui.find({ focusKey: "check:00000000000000a" + i })));
      await game.frames(5);
      assert.equal(reachable(1), true, "the letter is available");
      assert.equal(reachable(2), false, "the only bottle contains the letter");
      game.setHeld("Item_Bottle_Milk", 1);
      await game.frames(40);
      assert.equal(reachable(2), true, "a spare counts");
      game.setHeld("Item_Bottle_Milk", 0);
      game.setHeld("Item_Bottle_Letter", 0);
      game.setFlag("IsGet.Item_Bottle", 0, { kind: "bool" });
      game.setFlag("HavePlayedEvent.Get_StoneOfWater_ShowLetter", 1, { kind: "bool" });
      await game.frames(40);
      assert.equal(reachable(1), true, "King Zora already moved");
      assert.equal(reachable(2), true, "King Zora returned the bottle");
      game.loadSlot(2);
      game.setFlag("IsGet.Item_Bottle_Letter", 0, { kind: "bool" });
      game.setFlag(SHOW_LETTER, 0, { kind: "bool" });
      await game.frames(40);
      assert.equal(reachable(1), false, "a different save has no letter");
      assert.equal(reachable(2), false, "a different save has no bottle");
      assert.deepEqual(game.faults, []);
    },
  },
  "Gift slots: tracker ticks follow a copied save, reload and deletion": {
    fake: true, run: async (game, assert) => {
      const seed = 321, st = settingsStamp(cutSettings());
      const builder = new PlanBuilder(seed, st, "slot fixture");
      builder.fp = FP;
      game.setSetting("seed", seed);
      toParts(builder.build()).forEach((part, index) => game.setSetting("plan" + index, part));

      // Both gifts have the same reward. An inventory flag cannot identify the completed one.
      const first = "00000000000000a1", second = "00000000000000a2";
      const files = { "checks.txt": [
        `Test Town|First gift|TestTown|C|0 0 0|-|${first}|Item_Bottle`,
        `Test Town|Second gift|TestTown|C|10 0 0|-|${second}|Item_Bottle`,
        "",
      ].join("\n") };
      game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files } });
      game.seedStorage("save", { gifts: [first] }, { slot: 0 });
      game.seedStorage("save", { gifts: [second] }, { slot: 2 });
      await game.start();
      // The fake host unmounts a save on every title frame. Load from
      // the title, then enter play before advancing the first frame.
      assert.equal(game.state().mode, "title");
      game.loadSlot(0);
      assert.equal(game.saveSlot, 0);
      game.enterMap("TestTown_Child");
      game.ui.host(MOD_ID, "settings");
      game.gfx.setRenderer({ menuOpen: true });
      await game.frames(3);
      game.ui.activate(game.ui.find({ focusKey: "area:Test Town" }));
      // (a slot's committed gifts: the plain list the fixture put there, or, once the game saved it under this seed, the
      //  record naming the seed, saveseed.ts: then it must name this seed)
      const giftsOf = (slot: number): unknown => {
        const g = game.storedData("save", slot)?.gifts as unknown;
        if (g === undefined || g === null || Array.isArray(g)) return g;
        assert.equal((g as { seed?: unknown }).seed, seedIdentity(seed, st), `slot ${slot}: the record names this seed`);
        return (g as { v?: unknown }).v;
      };
      let step = 0;
      const check = async (slot: number, expected: string[]) => {
        step++;
        const before = game.saveSlot;
        await game.frames(10);
        assert.equal(game.saveSlot, slot, `load ${step}, slot ${slot}, immediate ${before}, after ${game.saveSlot}, mode ${game.state().mode}`);
        assert.deepEqual(giftsOf(slot) ?? [], expected);
        assert.match(game.ui.text(), new RegExp(`Checks done ${expected.length} of 2`));
        for (const id of [first, second]) {
          const row = game.ui.find({ focusKey: `check:${id}` });
          assert.equal(/Done/.test(game.ui.text(row)), expected.includes(id), `slot ${slot}, gift ${id}`);
        }
      };
      await check(0, [first]);
      game.copySlot(0, 1);
      game.loadSlot(1);
      await check(1, [first]);
      game.reload();
      await check(1, [first]);
      game.loadSlot(2);
      await check(2, [second]);
      // Save the other playthrough over the copy. The source slot must remain intact.
      game.saveGame(1);
      game.reload();
      await check(1, [second]);
      game.loadSlot(0);
      await check(0, [first]);
      game.deleteSlot(1);
      game.loadSlot(1);
      await check(1, []);
      assert.deepEqual(giftsOf(0), [first]);
      assert.deepEqual(giftsOf(2), [second]);
    },
  },
} satisfies Tests;
