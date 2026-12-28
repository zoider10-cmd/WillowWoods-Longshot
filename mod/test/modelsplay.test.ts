// The owner's own models in the game's content and in play: what each chest, Gold Skulltula and lying piece is given with
// a Longshot that has static meshes, the same as before on one without; a chest's keys given once by the save's record of
// the chest, whatever its item said; the Triforce Piece never a Gold Skulltula token. (What is chosen: models.test.ts.)
import type { FakeGame, Tests } from "longshot/testing";
import { held } from "longshot/items";
import { save } from "longshot/storage";
import log from "longshot/log";
import { cutSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import type { KeysPlan } from "../src/keys.ts";
import { dropsOf, actorPath, planDrops, type WorldLike } from "../src/drops.ts";
import { piecesFound, TRIFORCE_ITEM } from "../src/triforce.ts";
import { startKeys } from "../src/keyplay.ts";
import { setSeedInForce } from "../src/saveseed.ts";
import { setSeedPlay } from "../src/seedplay.ts";
import { startLooseLift } from "../src/loosespin.ts";
import { MAP_A, MAP_B, plan, setUp } from "./main.test.ts";
import { countedAsDeclared } from "./served.ts";
import { SAID, identityOf, keepSeed } from "./seedinforce.ts";

const H = (n: number): string => n.toString(16).padStart(16, "0");
const FT = "Item_Dungeon_SmallKey_ForestTemple", FB = "Item_Dungeon_BossKey_FireTemple", KEY = "Item_Dungeon_SmallKey";
const B1 = "00000000000000b1", B2 = "00000000000000b2", B3 = "00000000000000b3";
const OURS = (id: string) => `Item_M8065adcf_${id}`;
const FILE = "Banc/TestWood/TestWood_Child_Dynamic.bcett.byml.zs", SKULLS = "Banc/TestWood/TestWood_Child_Static.bcett.byml.zs";
const opened = (id: string): string => `IsTreasureBoxOpen.${BigInt("0x" + id)}`;

/** A plan with a ring and a Boss Key in chests, on a Gold Skulltula and a lying piece, and a hunt's piece in a chest. */
async function shownPlan(rings: boolean): Promise<Plan> {
  const pb = new PlanBuilder(5, settingsStamp(cutSettings()), "models test");
  pb.fp = FP;
  pb.chest(FILE, B1, KEY, "Obj_Rupee_Blue");
  pb.chest(FILE, B2, "Item_Dungeon_BossKey", "Obj_Rupee_Blue");
  pb.chest(FILE, B3, TRIFORCE_ITEM, "Obj_Rupee_Blue");
  const r: KeysPlan["r"] = rings ? [["ForestTemple", 5]] : [];
  const W: WorldLike = { files: [{ rel: SKULLS, actors: [{ h: H(1), g: "Enemy_Skulltula_Gold" }, { h: H(3), g: "Obj_Heart_Piece", t: [4, 5, 6] }] }] };
  const f = dropsOf({ DUNGEON_ITEMS: [KEY, "Item_Dungeon_BossKey"], HEART_ACTORS: ["Obj_Heart_Piece"] }, W,
    { skullDrops: [[H(1), KEY]], heartDrops: [[H(3), "Item_Dungeon_BossKey"]], owners: [[H(1), "ForestTemple"], [H(3), "FireTemple"]] }, new Map(), r);
  pb.dp = (await planDrops(f, {
    index: async () => new Map([[H(1), 0]]),
    component: async (a, n) => (n === "PouchContent" ? { PouchActor: actorPath(a), DefaultAutoGet: a === "Obj_Token_Gold" }
      : n === "ModelInfo" ? { ModelScale: { X: 1, Y: 1, Z: 1 } } : null),
    moved: new Set(), file: (x) => pb.file(x), item: (x) => pb.item(x),
  })).dr;
  return { ...pb.build(), dk: { n: [[B1, FT, "c"], [B2, FB, "c"], [H(1), FT, "s"], [H(3), FB, "p"]], r }, tf: [5, 10] } as Plan;
}

/** The content module's outputs for a plan, as [path, text]. */
async function content(game: FakeGame, plan: Plan): Promise<[string, string][]> {
  const parts = toParts(plan);
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  return Object.entries(game.content?.outputs ?? {}).map(([p, v]) => [p, typeof v === "string" ? v : JSON.stringify(v)]);
}
/** Starts the game; whether its Longshot lacks static meshes (its features are known once it has started). */
const lacks = async (game: FakeGame): Promise<boolean> => {
  game.setSetting("seed", 5);
  await game.start();
  if (game.hasFeature("content.prop" as never)) return false;
  log.info("[gap] this builder's Longshot has no static meshes");
  return true;
};

type Outs = [string, string][];
const of = (outs: Outs, path: string): string => outs.filter(([p]) => p === path || p.startsWith(path + ".") || p.startsWith(path + "/")).map(([, v]) => v).join("\n");
// (a chest's drop: an op of its map file's placements patch, src/chestpatch.ts; before 2026-12-23 of its own change())
const dropAt = (outs: Outs, id: string): unknown => outs.filter(([p]) => p.startsWith("patches/") && p.endsWith(".json"))
  .flatMap(([, v]) => (JSON.parse(v).placements ?? []) as { hash: string; path: string; value: unknown }[])
  .find((o) => o.hash === `0x${id}` && o.path.endsWith("Drop__DropActor"))?.value;
const rowSet = (outs: Outs, table: string, key: string): Record<string, unknown> | undefined => outs.filter(([p]) => p === `patches/rows-${table}.json`)
  .flatMap(([, v]) => JSON.parse(v).rows as { key: string; from: string; set?: Record<string, unknown> }[]).find((r) => r.key === key)?.set;

/** The dungeons' flags, and the chests' of this file, closed. */
function flagsOf(game: FakeGame): void {
  for (const d of ["ForestTemple", "FireTemple", "SpiritTemple"]) {
    for (const n of ["SmallKeyNum", "SmallKeyTotalNum"]) game.setFlag(`DungeonInfo.${d}.${n}`, 0, { kind: "int" });
    for (const b of ["IsGetBossKey", "IsGetMap", "IsGetCompass"]) game.setFlag(`DungeonInfo.${d}.${b}`, 0, { kind: "bool" });
  }
  for (const id of [B1, B2]) game.setFlag(opened(id), 0, { kind: "bool" });
}
/** A game in play with no seed of its own in force. */
async function inPlay(game: FakeGame): Promise<void> {
  setUp(game, 5);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
  flagsOf(game);
}
/** The same with a seed in force that has no chest of these, so that the game's mode is play: with none it is held. */
async function seedInPlay(game: FakeGame): Promise<void> {
  keepSeed(game, 77);
  for (const slot of [0, 1, 2]) game.seedStorage("save", { seedOf: { seed: identityOf(77) } } as never, { slot });
  await game.start(); await game.frames(SAID);
  game.loadSlot(0);
  game.enterMap(MAP_A);
  flagsOf(game);
  await game.frames(5);
}
const DK: KeysPlan = { n: [[B1, FT, "c"], [B2, FB, "c"]], r: [["ForestTemple", 5]] };
const paidOf = (game: FakeGame) => game.grants.filter((g) => String(g.key).startsWith("chest:")).map((g) => [g.item, g.count, g.key]);
const FIRST = [[FT, 5, `chest:9:${B1}`], [FB, 1, `chest:9:${B2}`]];

export default {
  "models play: with static meshes each chest and look shows our model, and nothing of ours counts by itself": {
    fake: true, run: async (game, assert) => {
      if (await lacks(game)) return;
      const outs = await content(game, await shownPlan(true));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.equal(dropAt(outs, B1), OURS("RgForest"), "the ring's chest");
      assert.equal(dropAt(outs, B2), OURS("BkFire"), "the Boss Key's chest");
      for (const id of ["RgForest", "BkFire"]) {
        const pack = of(outs, `packs/${OURS(id)}`);
        assert.ok(pack.includes("from Item_Dungeon_SmallKey") && pack.includes("mesh Dungeon_SmallKey__Mt_Obj_Dungeon_SmallKey"), id);
        assert.equal(rowSet(outs, "PouchActorInfo", OURS(id))?.PouchSpecialDeal, "None", "a small key's row adds a key to the dungeon Link is in");
        assert.match(pack, /"GetDemoOffsetPos\/Y","value":0/);
      }
      const texts = outs.filter(([p]) => p.startsWith("patches/texts")).map(([, v]) => v).join("");
      assert.match(texts, /RgForest_GetMessage","text":"You got the key ring of the Forest Temple \(5 keys\)!/);
      assert.match(texts, /BkFire_GetMessage","text":"You got the Boss Key of the Fire Temple!/);
      const late = game.hasFeature("content.item.lateName" as never) ? "Zed" : "Obj";
      for (const [look, id] of [["Pick0", "RgForest"], ["Look0", "BkFire"]]) {
        const name = `${late}_M8065adcf_${look}`, pack = of(outs, `packs/${name}`), row = rowSet(outs, "ActorInfo", name);
        assert.ok(pack.includes(`"ModelProjectName","value":"M8065adcf_${id}"`), pack);
        assert.ok(!/game-model|ModelScale/.test(pack), "neither the game's model nor the ring's 1.5 times beside ours");
        assert.equal(row?.ModelProjectName, `M8065adcf_${id}`);
        assert.equal(row?.FmdbName, "Obj_Dungeon_SmallKey");
        assert.equal(row?.ELinkUserName, "Obj_Shield_Deku", "the small sparkle");
        assert.ok(pack.includes("add-from ASInfoRef Item_Range_SlingShot") && pack.includes("add-from AnimationRef Item_Dungeon_"), "it turns as before");
      }
    },
  },
  "models play: Key rings Off: the game's own small key everywhere; the Boss Key still its dungeon's": {
    fake: true, run: async (game, assert) => {
      if (await lacks(game)) return;
      const outs = await content(game, await shownPlan(false));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.equal(dropAt(outs, B1), KEY);
      assert.ok(!outs.some(([p, v]) => /RgForest/.test(p + v)));
      assert.equal(dropAt(outs, B2), OURS("BkFire"));
    },
  },
  "models play: a Longshot without static meshes: the same plan, the game's items, nothing of ours": {
    fake: true, run: async (game, assert) => {
      // (a test can't take a feature from the content module: this one speaks on an older Longshot's builder)
      if (!await lacks(game)) { log.info("[gap] this builder's Longshot has static meshes"); return; }
      const outs = await content(game, await shownPlan(true));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      assert.equal(dropAt(outs, B1), KEY);
      assert.equal(dropAt(outs, B2), "Item_Dungeon_BossKey");
      assert.ok(!outs.some(([p, v]) => /RgForest|BkFire|lsmesh|skin-model/.test(p + v)));
      assert.ok(outs.some(([, v]) => /game-model Item_Dungeon_SmallKey /.test(v)), "the game's model on the Gold Skulltula");
      assert.equal(rowSet(outs, "PouchActorInfo", OURS("TriPiece"))?.PouchSpecialDeal, "None");
    },
  },
  "models play: the Triforce Piece's own model changes its look alone: its row and words are ours, never the token's": {
    fake: true, run: async (game, assert) => {
      if (await lacks(game)) return;
      const outs = await content(game, await shownPlan(true)), piece = OURS("TriPiece");
      assert.equal(dropAt(outs, B3), piece);
      assert.ok(of(outs, `packs/${piece}`).includes("mesh Token_Gold__Mt_Obj_Token_Gold"));
      assert.deepEqual(rowSet(outs, "PouchActorInfo", piece), { PouchSpecialDeal: "None" }, "the row is what counts a token");
      assert.ok(!outs.some(([p]) => p === `packs/${piece}/PouchContent.json`), "its own pouch settings as they were: the trial's changes there are not needed");
      const texts = outs.filter(([p]) => p.startsWith("patches/texts")).map(([, v]) => v).join("");
      assert.match(texts, /TriPiece_GetMessage","text":"You found a Triforce Piece!/);
      // (what the count reads: the save's chests, marked `piece`; neither the item's event nor the tokens held)
      const checks = [{ id: B3, piece: true }, { id: B1 }], open = new Set<string>();
      const found = () => piecesFound(checks, (c) => open.has(c.id));
      game.takeItem(piece, 1, "event");
      await game.frames(5);
      assert.equal(found(), 0, "the item's own event counts nothing");
      assert.equal(held("Item_Token_Gold") ?? 0, 0, "no token");
      open.add(B3);
      assert.equal(found(), 1);
      game.takeItem(piece, 1, "event");
      assert.equal(found(), 1, "one chest is one piece");
    },
  },
  "models play: a chest's ring and Boss Key are given once the save says it is open, with no item event, and once only": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      startKeys("9", DK);
      await game.frames(60);
      assert.deepEqual(paidOf(game), [], "nothing before a chest is open");
      game.takeItem(OURS("RgForest"), 1, "event");
      await game.frames(60);
      assert.deepEqual(paidOf(game), [], "the item's own event gives nothing");
      game.setFlag(opened(B1), 1, { kind: "bool" });
      game.setFlag(opened(B2), 1, { kind: "bool" });
      await game.frames(60);
      assert.deepEqual(paidOf(game), FIRST);
      assert.equal(held(FT), 5);
      game.takeItem(OURS("RgForest"), 1, "event");
      await game.frames(120);
      assert.equal(paidOf(game).length, 2, "still once");
      assert.deepEqual(save.get("keyChests"), { seed: "9", ids: [B1, B2] }, "the save's record names chests, no model");
    },
  },
  "models play: a chest opened and not saved, reloaded and opened again: its keys once; saved: not again after a load": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      startKeys("9", DK);
      await game.frames(60);
      game.saveGame(1);
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(60);
      assert.equal(held(FT), 5);
      game.reload();
      game.setFlag(opened(B1), 0, { kind: "bool" });
      await game.frames(60);
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(60);
      assert.equal(held(FT), 5, "opened again after an unsaved reload: five keys, not ten");
      game.saveGame(1);
      game.reload();
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(90);
      assert.equal(paidOf(game).length, 1, "a saved chest is not paid at a load");
    },
  },
  "models play: in a save of another seed (the same number, other settings) no chest is paid and its record is left": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      setSeedInForce("9|these-settings");   // (this test's own copy of saveseed.ts, as main.ts names the seed in force)
      try {
        startKeys("9", DK);
        save.set("seedOf", { seed: "9|other-settings" });
        save.set("keyChests", { seed: "9", ids: [B2] });
        await game.frames(60);
        game.setFlag(opened(B1), 1, { kind: "bool" });
        game.setFlag(opened(B2), 1, { kind: "bool" });
        await game.frames(90);
        assert.deepEqual(paidOf(game), [], "nothing of seed 9 with these settings is given into it");
        assert.deepEqual(save.get("keyChests"), { seed: "9", ids: [B2] }, "its own record of paid chests is left");
        save.set("seedOf", { seed: "9|these-settings" });   // (the save this seed's: its open chest not yet paid is paid)
        await game.frames(90);
        assert.deepEqual(paidOf(game), [FIRST[0]]);
      } finally { setSeedInForce(null); }
    },
  },
  "models play: the same seed begun again in another slot: its chest is paid there too": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      startKeys("9", DK);
      await game.frames(60);
      game.saveGame(2);
      game.saveGame(1);
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(60);
      game.saveGame(1);
      assert.equal(paidOf(game).length, 1);
      game.loadSlot(2);
      game.setFlag(opened(B1), 0, { kind: "bool" });
      await game.frames(60);
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(60);
      assert.deepEqual(paidOf(game), [FIRST[0], FIRST[0]]);
    },
  },
  "models play: a key ring's chest opened in the first moments after a load, and saved then, is paid, once": {
    fake: true, run: async (game, assert) => {
      await seedInPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      setSeedPlay({ played: () => true, held: () => false });
      startKeys("9", DK);
      await game.frames(300);
      game.saveGame(1); await game.frames(5);
      for (const _ of [0, 1]) {
        game.loadSlot(1);
        await game.frames(20);
        game.setFlag(opened(B1), 1, { kind: "bool" });
        game.saveGame(1); await game.frames(5);
      }
      await game.frames(300);
      assert.deepEqual([paidOf(game).length, held(FT)], [1, 5]);
    },
  },
  "models play: a save first played without static meshes keeps the keys it has and gets no second ring": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      if (!game.hasFeature("content.prop" as never)) { log.info("[gap] no static meshes"); return; }
      game.setFlag(opened(B1), 1, { kind: "bool" });
      game.setFlag("DungeonInfo.ForestTemple.SmallKeyTotalNum", 5, { kind: "int" });
      game.setFlag("DungeonInfo.ForestTemple.SmallKeyNum", 2, { kind: "int" });
      startKeys("9", DK);
      await game.frames(90);
      assert.deepEqual(paidOf(game), [], "three of its five keys are used, none is given again");
      game.setFlag(opened(B2), 1, { kind: "bool" });
      await game.frames(60);
      assert.deepEqual(paidOf(game), [FIRST[1]], "a chest opened now is paid");
    },
  },
  "models play: a lying Boss Key of ours stands on its base and is not lifted; another item is, as before": {
    fake: true, run: async (game, assert) => {
      await inPlay(game);
      const models = game.hasFeature("content.prop" as never), moved: string[] = [];
      const late = game.hasFeature("content.item.lateName" as never) ? "Zed" : "Obj";
      const at = (x: number) => ({ x, y: 2, z: 1 });
      game.fresh();   // (the restart a new seed asks for: the game is held until then)
      await game.frames(1);
      game.enterMap("HyruleField_Child");
      await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      game.setPlayer({ position: at(3) });
      const place = (look: number, x: number) => ({ id: H(look + 1), look, folder: "HyruleField", at: [x, 2, 1] });
      startLooseLift([FB, "Item_Hammer"], [place(0, 5), place(1, 9)] as never, { setPosition: ((a: string) => { moved.push(a); return true; }) as never });
      game.setActor("boss", { file: `${late}_M8065adcf_Look0`, position: at(5) });
      game.setActor("hammer", { file: `${late}_M8065adcf_Look1`, position: at(9) });
      await game.waitFor(() => moved.length > (models ? 0 : 1), 300);
      await game.frames(60);
      assert.equal(moved.length, models ? 1 : 2);
    },
  },
  "models play: with the seed in force each chest's reward is our item; without static meshes its dungeon's name, as before": {
    fake: true, run: async (game, assert) => {
      const run = async (): Promise<void> => {
        setUp(game, 5);
        await game.start();
        game.enterMap(MAP_A);
        await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
        const made = plan(game);
        assert.ok(made, "the stand-in's plan");
        const parts = toParts({ ...made!, dk: DK });
        game.fresh();
        for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
        flagsOf(game);
        await game.frames(1);
        game.enterMap(MAP_B);
        await game.waitFor(() => game.logs.some((l) => l.text.includes("played anyway (trust")), 1800);
      };
      await run();
      const models = game.hasFeature("content.prop" as never);
      assert.equal(game.rewards[B1], models ? OURS("RgForest") : FT);
      assert.equal(game.rewards[B2], models ? OURS("BkFire") : FB);
      if (!models) return;
      game.setFlag(opened(B1), 1, { kind: "bool" });
      await game.frames(60);
      assert.deepEqual(paidOf(game), [[FT, 5, `chest:5:${B1}`]]);
      assert.ok(!game.grants.some((g) => String(g.key).startsWith("ring:")), "the ring's keys come at once, with no rest to pay");
    },
  },
} satisfies Tests;
