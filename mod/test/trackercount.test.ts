// The tracker's item counts (src/meter.ts trackerItemCount): what the rules ask of an item no longer in Items.
import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { madeSeed } from "./checks.test.ts";
import { refWorld as world } from "./worldref.ts";
import { chestFlag, holdsOf, readChecks } from "../src/checks.ts";
import { setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { trackerItemCount } from "../src/meter.ts";

const GATE = "Npc_Hylia_Soldier_003_GateOpen";

export default {
  "tracker: Zelda's Letter counts once the gate guard has it (bug 596)": (_game, assert) => {
    const held = (n: number) => (item: string): number | null => (item === "Item_ZeldaLetter" ? n : 0);
    const flag = (open: number | null) => (name: string): number | null => (name === GATE ? open : 0);
    const count = (n: number, open: number | null): number => trackerItemCount("Item_ZeldaLetter", () => 0, held(n), flag(open));
    assert.equal(count(0, 0), 0, "not found yet");
    assert.equal(count(1, 0), 1, "in Items");
    assert.equal(count(0, 1), 1, "shown to the guard: gone from Items, the gate open for good");
    assert.equal(count(0, null), 0, "the flag not readable: Items alone");
    assert.equal(trackerItemCount("Item_Hookshot", () => 0, held(0), flag(1)), 0, "no other item by the gate");
  },

  "tracker: Bombchus used up still count, as the seed maker counts them, and as milk once drunk does (bug 652)": (_game, assert) => {
    const count = (n: number | null, set: Record<string, number | null>, found = false): number =>
      trackerItemCount("Item_Bombchu", () => 0, () => n, (name) => set[name] ?? 0, () => found);
    assert.equal(count(0, {}), 0, "never found");
    assert.equal(count(5, {}), 5, "in the bag");
    assert.equal(count(0, { "IsGet.Item_BombchuBundle_Small": 1 }), 1, "found and used up, by the save's own flag");
    assert.equal(count(0, {}, true), 1, "found and used up, by the check done that held them");
    assert.equal(count(null, { "IsGet.Item_BombchuBundle_Small": null }), 0, "nothing readable");
    // (the rules' Bombchus are the bundle of five, needs.ts CHU: twenty from the Skulltula house open nothing for the
    //  seed maker, so they count while Link has them and no longer)
    assert.equal(count(0, { "IsGet.Item_BombchuBundle_Large": 1 }), 0, "the twenty used up");
    assert.equal(trackerItemCount("Item_Hookshot", () => 0, () => 0, () => 1, () => true), 0, "no other item so");
  },

  "page: a check that gave Bombchus keeps them counted with none left, and a save from before it does not (bug 652)": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 32), holds = holdsOf(kept.files);
      startChecks(null, "", "", null, null);
      setFiles(kept.files);
      const from = tracked.all().find((c) => holds.get(c.id) === "Item_BombchuBundle_Small" && !c.shelf && !c.gift && chestFlag(c) !== null)!;
      const row = tracked.all().find((c) => (c.rule ?? "").split("/").every((way) => way.split(",").includes("BC")))!;
      assert.ok(from && row, "a chest of Bombchus, and a check that asks for them every way");
      const rest = Math.ceil(tracked.all().length / 8) + 60;
      const asks = (): boolean => /Bombchus/.test(tracked.logicOf(row.id)?.words ?? "");
      await game.frames(rest);
      assert.equal(tracked.count("Item_Bombchu"), 0, "none found");
      assert.ok(asks(), `"${row.name}" waits for them: ${tracked.logicOf(row.id)?.words}`);
      game.setFlag(chestFlag(from)!, 1);
      await game.frames(rest);
      assert.ok(tracked.isDone(from.id), "the chest opened");
      assert.equal(tracked.count("Item_Bombchu"), 1, "found, none left");
      assert.ok(!asks(), `"${row.name}" does not ask for them again: ${tracked.logicOf(row.id)?.words}`);
      game.setFlag(chestFlag(from)!, 0);
      await game.frames(rest);
      assert.equal(tracked.count("Item_Bombchu"), 0, "an older save, the chest closed");
      assert.ok(asks(), "and asked for again");
    },
  },

  "tracker: a Deku Shield once found stays counted when it burns, as the seed maker counts it": (_game, assert) => {
    const count = (n: number, set: Record<string, number>, found: string[] = []): number =>
      trackerItemCount("Weapon_Shield_Deku", () => 0, () => n, (name) => set[name] ?? 0, (item) => found.includes(item));
    assert.equal(count(0, {}), 0, "never found");
    assert.equal(count(1, {}), 1, "in Items");
    assert.equal(count(0, { "IsGet.Weapon_Shield_Deku": 1 }), 1, "burnt, by the save's own flag");
    assert.equal(count(0, {}, ["TBox_Shield_Deku"]), 1, "burnt, by the check done that held it");
    assert.equal(count(0, { "IsGet.Item_BombchuBundle_Small": 1 }, ["Item_BombchuBundle_Small"]), 0, "Bombchus found are no shield");
  },

  "page: a check that gave the Deku Shield keeps it counted once burnt, and a save from before it does not": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 32), holds = holdsOf(kept.files);
      startChecks(null, "", "", null, null);
      setFiles(kept.files);
      const from = tracked.all().find((c) => /Shield_Deku$/.test(holds.get(c.id) ?? "") && !c.shelf && !c.gift && chestFlag(c) !== null)!;
      assert.ok(from, "a chest with the Deku Shield");
      const rest = Math.ceil(tracked.all().length / 8) + 60, count = (): number => tracked.count("Weapon_Shield_Deku");
      await game.frames(rest);
      assert.equal(count(), 0, "none found");
      game.setFlag(chestFlag(from)!, 1);
      await game.frames(rest);
      assert.equal(count(), 1, "found, burnt since");
      game.setFlag(chestFlag(from)!, 0);
      await game.frames(rest);
      assert.equal(count(), 0, "an older save, the chest closed");
    },
  },

  "page: a castle row of a bridge by medallions asks for them, counted as Link gets them (bug 653)": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no local data on this PC (tools/make_local.ts)"); return; }
      const kept = await madeSeed(game, 32), inside = readChecks(kept.files).filter((c) => c.folder === "InsideGanonCastle").map((c) => c.id);
      assert.ok(inside.length > 0, "rows inside the castle");
      startChecks(null, "", "", null, null);
      setFiles({ ...kept.files, "check_after.txt": inside.map((id) => `${id}|M2\n`).join("") });
      const rest = Math.ceil(tracked.all().length / 8) + 60;
      const asking = (): number => inside.filter((id) => /(^|[ ,])2 medallions/.test(tracked.logicOf(id)?.words ?? "")).length;
      await game.frames(rest);
      assert.equal(asking(), inside.length, "none held: every row asks for two");
      game.setHeld("Item_Medal_Light", 1);
      await game.frames(rest);
      assert.equal(asking(), inside.length, "one held is not two");
      game.setHeld("Item_Medal_Water", 1);
      await game.frames(rest);
      assert.equal(asking(), 0, "two held, whichever they are");
      game.setHeld("Item_Medal_Water", 0);
      await game.frames(rest);
      assert.equal(asking(), inside.length, "an older save, one again");
    },
  },
} satisfies Tests;
