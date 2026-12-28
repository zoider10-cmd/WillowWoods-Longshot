// The key rings', the Boss Keys' and the Triforce Piece's own models: what is chosen, and what it changes. (In the
// game's content and in play: modelsplay.test.ts. The files themselves: tools/test_models.py.)
import type { Tests } from "longshot/testing";
import { pouchGrows } from "../src/pouchcopies.ts";
import { BOSS_KEYS, PIECE_FILE, RINGS, chestModels, meshOf, modelFor, modelGameName, modelInfo, modelItems } from "../src/models.ts";
import { grantCountIn, type KeysPlan } from "../src/keys.ts";
import { skullSceneDrop } from "../src/loosewords.ts";
import { turnRefs } from "../src/turns.ts";
import { LOOK_FROM } from "../src/drops.ts";
import { additions, baseStamp, verifyCopies } from "../src/pouchcopies.ts";
import { paidChests } from "../src/keyplay.ts";
import { PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import { cutSettings, seedIdOf, settingsStamp } from "../src/fixed.ts";

const FT = "Item_Dungeon_SmallKey_ForestTemple", WELL = "Item_Dungeon_SmallKey_BottomOfTheWell";
const FB = "Item_Dungeon_BossKey_FireTemple";
const R: KeysPlan["r"] = [["ForestTemple", 5], ["BottomOfTheWell", 1]];

export default {
  "models: a key ring's own with Key rings only, one key or more; a named Boss Key's always; nothing else's": (_game, assert) => {
    assert.equal(modelFor(FT, R)?.file, "ring_forest");
    assert.equal(modelFor(WELL, R)?.file, "ring_well", "a ring of one key is a ring");
    assert.equal(modelFor(FT), null, "Key rings Off: the game's own small key");
    assert.equal(modelFor(FT, []), null);
    assert.equal(modelFor("Item_Dungeon_SmallKey_FireTemple", R), null, "no ring of that dungeon");
    assert.equal(modelFor(FB)?.file, "boss_fire", "whatever Key rings says");
    assert.equal(modelFor(FB, R)?.file, "boss_fire");
    for (const i of ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map_ForestTemple", "Item_Dungeon_Compass_ForestTemple",
      "Item_Dungeon_SmallKey_GerudosFortress", "Item_Dungeon_BossKey_BottomOfTheWell", "Item_Token_Gold", "Item_Hookshot"])
      assert.equal(modelFor(i, [...R, ["GerudosFortress", 4]]), null, i);
  },
  "models: 8 rings and 6 Boss Keys, names short enough for the get scene, each file its own": (_game, assert) => {
    const all = [...Object.values(RINGS), ...Object.values(BOSS_KEYS)];
    assert.equal(Object.keys(RINGS).length, 8);
    assert.equal(Object.keys(BOSS_KEYS).length, 6);
    assert.equal(new Set(all.map(m => m.id)).size, 14);
    assert.equal(new Set([...all.map(m => m.file), PIECE_FILE]).size, 15);
    for (const m of all) assert.ok(modelGameName(m).length < 25, modelGameName(m));
    const v = meshOf("ring_forest", "Obj_Dungeon_SmallKey");
    assert.equal(v.mesh.shape, "Dungeon_SmallKey__Mt_Obj_Dungeon_SmallKey");
    assert.deepEqual(Object.values(v.skin).sort(), ["ao", "basecolor", "metallic", "normal", "roughness"].map(k => `skins/ring_forest_${k}.png`),
      "each of the material's images is ours, and this model's alone: one can be swapped without another");
  },
  "models: a Gold Skulltula's and a pot's prize: our file, no ring scale, held up lower, still turning": (_game, assert) => {
    const own = modelInfo(RINGS.ForestTemple);
    const d = skullSceneDrop(FT, R, { "ModelScale/X": 1.5 }, own)!, was = skullSceneDrop(FT, R, { "ModelScale/X": 1.5 })!;
    assert.deepEqual(d.components.ModelInfo, own, "ours is at its size already: 1.5 times would be cut off in the get scene");
    assert.equal(d.rows.ActorInfo.ModelProjectName, own.ModelProjectName);
    assert.equal(d.rows.ActorInfo.ELinkUserName, was.rows.ActorInfo.ELinkUserName, "the small sparkle kept");
    assert.equal((d.components.PouchContent as Record<string, unknown>)["GetDemoOffsetPos/Y"], 0);
    assert.equal(d.from, LOOK_FROM);
    assert.deepEqual(d.add, was.add);
    for (const ref of turnRefs(FT)) assert.ok(d.add.some(a => a.ref === ref.ref && a.from === ref.from), "turns as before");
    assert.deepEqual(d.getMessage, was.getMessage);
    assert.deepEqual(was.components.ModelInfo, { "ModelScale/X": 1.5 }, "without our models: as it was");
  },
  "models: only what the plan shows is declared, once each, and counted; a gift's is not (a shelf's: shelflooks.test.ts)": (_game, assert) => {
    const dk: KeysPlan = { n: [["00000000000000b1", FT, "c"], ["00000000000000b2", FB, "g"], ["00000000000000b3", WELL, "h"]], r: R };
    const base = new PlanBuilder(5, "x", "models test").build();
    assert.deepEqual(modelItems({ ...base, dk }).map(m => [m.model.id, m.count]), [["RgForest", 5]]);
    assert.equal(declarations({ ...base, dk }), declarations(base) + 1);
    assert.equal(declarations({ ...base, dk: { ...dk, r: [] } }), declarations(base));
    assert.deepEqual([...chestModels(dk).keys()], ["00000000000000b1"]);
    assert.equal(grantCountIn(FT, R), 5);
    assert.equal(grantCountIn(FB, R), 1);
  },
  "models: a seed whose only added pouch rows are our models' counts as one that grows the pouch table (seen on a second PC, 2026-12-22: a Default seed, Boss Keys in chests of their own models and nothing else added, was refused after the restart: 'patched files 148 of 149')": (_game, assert) => {
    const dk: KeysPlan = { n: [["00000000000000b2", FB, "c"]], r: [] };
    const plan = { ...new PlanBuilder(5, "x", "models test").build(), dk };
    assert.equal(modelItems(plan).length, 1, "one Boss Key's model, nothing else");
    assert.equal(pouchGrows(plan, false, false, true), true, "with our models, the pouch table has a row more: its base is kept with the seed");
    assert.equal(pouchGrows(plan, false, false, false), false, "a Longshot without our models adds none");
    assert.equal(pouchGrows({ ...plan, dk: undefined }, true, false, false), true, "Magic grows it as before");
    assert.equal(pouchGrows({ ...plan, dk: undefined }, false, false, true), false, "nothing added: no base to keep");
  },
  "models: a stored seed and its Seed ID know no model: a file swapped later changes the look alone": (_game, assert) => {
    const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "models test");
    pb.chest("Banc/TestWood/TestWood_Child_Dynamic.bcett.byml.zs", "00000000000000b1", "Item_Dungeon_SmallKey", "Obj_Rupee_Blue");
    pb.dk = { n: [["00000000000000b1", FT, "c"], ["00000000000000b2", FB, "c"]], r: R };
    pb.tf = [5, 10];
    const plan = pb.build(), stored = JSON.stringify(plan) + seedIdOf(5, cutSettings());
    assert.equal(modelItems(plan).length, 2, "it shows two models");
    for (const m of [...Object.values(RINGS), ...Object.values(BOSS_KEYS)])
      for (const name of [m.id, m.file]) assert.ok(!stored.includes(name), name);
    assert.ok(!/lsmesh|\.png|bright_edge|TriPiece|M8065adcf/.test(stored), stored);
    assert.deepEqual(fromParts(toParts(plan)), JSON.parse(JSON.stringify(plan)));
  },
  "models: the pouch's table read back: our item is the small key's row, but counts for no dungeon": async (_game, assert) => {
    const row = (key: string, deal: string) => ({ key, value: () => JSON.stringify([["PouchSpecialDeal", [160, deal]]]) });
    const key = row("Item_Dungeon_SmallKey", "SmallKey");
    const dk: KeysPlan = { n: [["00000000000000b1", FT, "c"]], r: R };
    const plan = { ...new PlanBuilder(5, "x", "models test").build(), dk };
    const stamp = await baseStamp([key]);
    const check = (deal: string, models: boolean) => verifyCopies([key, row(modelGameName(RINGS.ForestTemple), deal)], [], 1, stamp, additions(plan, true, models));
    assert.equal(await check("None", true), "1 verified item copies");
    assert.equal(await check("SmallKey", true), null, "the small key's own deal adds a key to the dungeon Link is in");
    assert.equal(await check("None", false), null, "a Longshot without the models declares none");
    assert.deepEqual(additions(plan, true), []);
  },
  "models: a save last played without the models: an open chest gave its keys already": (_game, assert) => {
    const open = [{ id: "a", had: true }, { id: "b", had: false }];
    assert.deepEqual([...paidChests(undefined, "5", open)], ["a"]);
    assert.deepEqual([...paidChests({ seed: "5", ids: [] }, "5", open)], [], "a save with the record: only what it says");
    assert.deepEqual([...paidChests({ seed: "5", ids: ["b"] }, "5", open)], ["b"]);
    assert.deepEqual([...paidChests({ seed: "6", ids: ["b"] }, "5", open)], ["a"], "another seed's record");
  },
} satisfies Tests;
