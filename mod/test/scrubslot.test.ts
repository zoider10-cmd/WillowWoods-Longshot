// Bug 1056 (seen in the game, 2026-12-25): with a copy of an ocarina in the seed and no ocarina held, the Business Scrub
// Seeds' item button shows an ocarina and does nothing. The game turns a button into an item by RSDB/PouchActorInfo: of the
// rows with the button's word (AssignableItem) and no BundleActor it takes the first by an index whose sort keeps no order
// among equal words, and that row's ActorName (RSDB/ActorInfo) is the item. The seed's word is on one row of the game's
// alone; the two copies of an ocarina are made from the seed (bug 332) and stand for the ocarina: with the seed's word on
// them, whichever comes first is the seed's item. So which one the sort puts first must not matter.
//
// The tables are made up (a few rows, the names the rule turns on); the rows added are what the content module declares,
// laid as Longshot lays them (game/crates/content/src/patch/apply.rs: a row copied, its ActorName renamed when it names the
// row copied, its fields set). What the buttons then show only the game tells.
import type { FakeGame, Tests } from "longshot/testing";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { actorPath } from "../src/drops.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts, type Copy, type Plan } from "../src/plan.ts";
import { countedAsDeclared } from "./served.ts";

const OURS = "_M8065adcf_", SEED = "Item_ScrubBusinessSeed", FAIRY = "Item_Ocarina_Fairy", TIME = "Item_Ocarina_Time";
const BIGGORON = "Item_Sword_Biggoron", MASTER = "Weapon_Sword_Master";
/** Some of the game's rows: [key, its fields, its ActorInfo row's ActorName]. (An ocarina's own row has no such word.) */
const GAME: readonly (readonly [string, Record<string, unknown>, string])[] = [
  [SEED, { AssignableItem: "ScrubBusinessSeed", PouchCategory: "Material", PouchSpecialDeal: "None", PouchTabCategory: "Item", FixedMaxNum: 30, PouchStockable: true }, SEED],
  ["Pouch_ScrubBusinessSeed", { PouchCategory: "Material" }, SEED], [FAIRY, { PouchCategory: "KeyItem", PouchSpecialDeal: "Ocarina", OcarinaTypeValue: 1, PouchTabCategory: "KeyItem" }, FAIRY],
  [TIME, { PouchCategory: "KeyItem", PouchSpecialDeal: "Ocarina", OcarinaTypeValue: 2, PouchTabCategory: "KeyItem" }, TIME],
  ["Item_Bomb", { AssignableItem: "Bomb", PouchCategory: "Material" }, "Item_Bomb"],
  [BIGGORON, { AdultEquipment: actorPath("Weapon_Sword_Biggoron"), ChildEquipment: actorPath("Weapon_Sword_Biggoron"), PouchCategory: "Weapon", PouchSpecialDeal: "None" }, "Weapon_Sword_Biggoron"],
];
type Row = { key: string; [field: string]: unknown };
function served(game: FakeGame): Record<"PouchActorInfo" | "ActorInfo", Row[]> {
  const out = { PouchActorInfo: GAME.map(([key, fields]): Row => ({ key, ...fields })), ActorInfo: GAME.map(([key, , name]): Row => ({ key, ActorName: name })) };
  for (const [path, v] of Object.entries(game.content?.outputs ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!path.startsWith("patches/")) continue;
    const o = (typeof v === "string" ? JSON.parse(v) : v) as { target?: string; rows?: { op: string; key: string; from?: string; set?: Record<string, unknown> }[] };
    const table = out[/^RSDB\/(\w+)\./.exec(o.target ?? "")?.[1] as keyof typeof out];
    if (table) for (const op of o.rows ?? []) {
      if (op.op !== "add" || !op.key.includes(OURS)) continue;
      const from = table.find((r) => r.key === op.from);
      if (!from) continue;   // (an actor made of a row not made up here)
      table.push({ ...from, ...(from.ActorName === op.from ? { ActorName: op.key } : {}), ...op.set, key: op.key });
    }
  }
  return out;
}
/** The items the game may take a button's word for, by whichever row its sort puts first. */
const itemsOf = (t: ReturnType<typeof served>, word: string): unknown[] => [...new Set(t.PouchActorInfo.filter((r) => r.AssignableItem === word && !r.BundleActor)
  .map((r) => t.ActorInfo.find((a) => a.key === r.key)?.ActorName))];

const copy = (id: string, item: string, from = "Item_Melody_SunSong"): Copy => ({ id, item, from, model: item,
  components: item.startsWith("Item_Ocarina_") ? { ModelInfo: { "DebugModelScale/X": 1.8, "DebugModelScale/Y": 1.8, "DebugModelScale/Z": 1.8 } } : {} });
const HELD = [copy("HeldOcarinaFairy", FAIRY), copy("HeldOcarinaTime", TIME)], SWORD = copy("MasterSwordGet", MASTER, BIGGORON);
/** A seed with these copies and a shelf that sells the seed itself. */
function planOf(copies: readonly Copy[]): Plan {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "scrub seed's button test");
  pb.fp = FP;
  const FILE = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
  copies.forEach((cp, k) => { pb.cp.push(cp); pb.chest(FILE, (k + 1).toString(16).padStart(16, "0"), cp.item, "Obj_Rupee_Blue"); });
  pb.sh = { t: ["RSDB/ActorInfo.Product.111.rstbl.byml.zs", "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs"], h: [147096, 70824],
    S: [{ id: "kokiri_0", item: SEED, price: 60, flag: "~N0", g: "Shop_Heart" }], F: [FILE], P: [[0, "00000000000000a0", 0]], B: [], G: [] } as never;
  return pb.build();
}
async function content(game: FakeGame, plan: Plan): Promise<void> {
  const parts = toParts(plan);
  if (!game.content) { game.setSetting("seed", 5); await game.start(); }
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
}

export default {
  "scrub seed's button: with a copy of either ocarina in the seed, or both, the button's word leads to the seed alone (bug 1056)": {
    fake: true, run: async (game, assert) => {
      for (const copies of [[HELD[0]], [HELD[1]], [...HELD, SWORD]]) {
        const why = copies.map((c) => c.id).join(", ");
        await content(game, planOf(copies));
        assert.equal(String(game.content?.error ?? "no error"), "no error", why);
        assert.deepEqual(game.content?.problems ?? [], [], why);
        countedAsDeclared(game, assert);
        const t = served(game), row = (key: string): Row | undefined => t.PouchActorInfo.find((r) => r.key === key);
        assert.equal(t.PouchActorInfo.some((r) => r.key.startsWith("Shop_") && r.AssignableItem === "ScrubBusinessSeed"), true, "a shelf that sells the seed keeps its word (its ActorName is the seed)");
        assert.deepEqual(itemsOf(t, "ScrubBusinessSeed"), [SEED], `${why}: what the seed's button may show`);
        for (const cp of copies) if (cp !== SWORD) {
          // (no word, as the ocarina's own row has none: the game reads a row without it as an empty text; and what makes it
          //  an ocarina, bug 1267)
          assert.deepEqual(row(`Item${OURS}${cp.id}`), { ...row(SEED)!, key: `Item${OURS}${cp.id}`, AssignableItem: "",
            OcarinaTypeValue: cp.item === FAIRY ? 1 : 2, PouchCategory: "KeyItem", PouchSpecialDeal: "Ocarina", PouchStockable: false, PouchTabCategory: "KeyItem",
            AdultEquipment: actorPath(cp.item), ChildEquipment: actorPath(cp.item) },
          `${why}: ${cp.id}: these fields, every other as the seed's`);
          assert.equal(t.ActorInfo.find((r) => r.key === `Item${OURS}${cp.id}`)?.ActorName, cp.item);
        }
      }
    },
  },
  // Bug 1267 (seen in the game, 2026-12-26): a Fairy Ocarina from a chest is in the bag and can't be played. The game puts an
  // ocarina on Link as it is got only when the row of the name it got (the copy's own) is a KeyItem with the deal "Ocarina"
  // (the get function, main 1.1.1 0x110d570, and the one that equips, 0xa7acd0); the row's ActorName is what it then carries.
  "an ocarina's copy is got as an ocarina: its pouch row says what makes the game put it on Link (bug 1267)": {
    fake: true, run: async (game, assert) => {
      await content(game, planOf(HELD));
      const t = served(game);
      for (const cp of HELD) {
        const key = `Item${OURS}${cp.id}`, row = t.PouchActorInfo.find((r) => r.key === key)!, own = t.PouchActorInfo.find((r) => r.key === cp.item)!;
        for (const field of ["PouchCategory", "PouchSpecialDeal", "OcarinaTypeValue", "PouchTabCategory"]) assert.equal(row[field], own[field], `${cp.id}: ${field}`);
        // (the ocarina's own row has no such field, which the game reads as false: one at most, no count)
        assert.equal(row.PouchStockable, false, `${cp.id}: PouchStockable`);
        assert.equal(own.PouchStockable, undefined);
        assert.equal(t.ActorInfo.find((r) => r.key === key)?.ActorName, cp.item, `${cp.id}: the ocarina the bag takes`);
      }
    },
  },
  // Bug 1267, its second half (seen in the game, 2026-12-26, with the row above): the Fairy Ocarina from a chest was the one he
  // carries, and he could play it after a load only. As he gets it, the game makes the thing in his hands by the row's
  // equipment for his age, and by the name it got when there is none: the ocarina's own name, but for a copy the copy's.
  "an ocarina's copy is in his hands as he gets it: its pouch row names the ocarina for each age (bug 1267)": {
    fake: true, run: async (game, assert) => {
      await content(game, planOf(HELD));
      const t = served(game);
      for (const cp of HELD) {
        const row = t.PouchActorInfo.find((r) => r.key === `Item${OURS}${cp.id}`)!;
        for (const field of ["AdultEquipment", "ChildEquipment"]) assert.equal(row[field], actorPath(cp.item), `${cp.id}: ${field}`);
        // (the game's own ocarina names none: its row stays as it is)
        assert.equal(t.PouchActorInfo.find((r) => r.key === cp.item)?.AdultEquipment, undefined);
      }
    },
  },
  // Bug 1268 (seen in the game, 2026-12-26): the Master Sword's copy, made from the Biggoron's Sword, gave the Biggoron's
  // Sword: in the bag, in hand and on the back. The bag takes, and the hand holds, what the row of the name it got says: its
  // ActorName, and its equipment for each age.
  "the Master Sword's copy is got as the Master Sword: no word of its rows leads to the Biggoron's Sword (bug 1268)": {
    fake: true, run: async (game, assert) => {
      await content(game, planOf([SWORD]));
      assert.equal(String(game.content?.error ?? "no error"), "no error");
      assert.deepEqual(game.content?.problems ?? [], []);
      countedAsDeclared(game, assert);
      const t = served(game), key = `Item${OURS}MasterSwordGet`;
      const name = t.ActorInfo.find((r) => r.key === key), row = t.PouchActorInfo.find((r) => r.key === key), donor = t.PouchActorInfo.find((r) => r.key === BIGGORON)!;
      assert.equal(name?.ActorName, MASTER, "what the bag takes");
      assert.deepEqual(row, { ...donor, key, AdultEquipment: actorPath(MASTER), ChildEquipment: actorPath(MASTER) }, "what each age holds; every other field as the donor's");
      // (a Biggoron's Sword found elsewhere is the game's own item: its rows untouched)
      assert.equal(t.ActorInfo.find((r) => r.key === BIGGORON)?.ActorName, "Weapon_Sword_Biggoron");
      assert.equal(donor.AdultEquipment, actorPath("Weapon_Sword_Biggoron"));
    },
  },
  "scrub seed's button (a guard, green before too): a seed without an ocarina's copy has no word of a button changed (bug 1056)": {
    fake: true, run: async (game, assert) => {
      await content(game, planOf([SWORD]));
      assert.equal(game.content?.error ?? null, null);
      assert.deepEqual(itemsOf(served(game), "ScrubBusinessSeed"), [SEED]);
      assert.equal(Object.entries(game.content?.outputs ?? {}).some(([p, v]) => p.startsWith("patches/") && JSON.stringify(v).includes("AssignableItem")), false);
    },
  },
} satisfies Tests;
