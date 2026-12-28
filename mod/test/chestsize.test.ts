// Chest size matches contents (rando_chest_size 1, out of CUT_OFF): a chest holding a major item is made a big chest, any
// other a small one (src/chestsize.ts, Way 1's chest_kinds and chest_major), by the chest's own change() in the content
// module (its actor beside its Drop__DropActor); a chest that keeps its item is in the plan only for its size.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { CUT_OFF, OWNER, cutSettings, encodeOptions, presetSettings, rowsFromSettings, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { checkLabel } from "../src/checks.ts";
import { PAGE_KEY, setFiles, startChecks, tracked } from "../src/checkspage.tsx";
import { kindOf } from "../src/trackview.ts";
import { CHEST_SIZES, CHEST_SMALL, chestKind, chestMajor, kindsOf, sizable, sizeOnly } from "../src/chestsize.ts";
import { PARTS, PlanBuilder, chestsOf, fromParts, partKey, toParts } from "../src/plan.ts";
import { endingItems, pipelineSeed, type LocalData } from "../src/pipe.ts";
import { giftsFor } from "../src/gifts.ts";
import { refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { STANDIN_KEY, standIn } from "../src/chestpatch.ts";
import { MAP_A, baseContent, fixturePlacements, setUp } from "./main.test.ts";
import { countedAsDeclared, patched, servePatched } from "./served.ts";

const PROG = new Set(["Item_Hookshot", "Item_BombchuBundle_Small", "Item_Bottle_Letter"]);
const H = (n: number): string => n.toString(16).padStart(16, "0");

/** This PC's local data as the worker has it, or null without it. */
async function localData(game: { frames(n: number): Promise<unknown> }): Promise<LocalData | null> {
  if (!world) return null;
  setFrameWait(() => game.frames(1) as never);
  await readTestVariants();
  return { world, tables, placement: 65, rules: rules65 } as unknown as LocalData;
}
/** A seed's chests as the seed maker hands them over, each with the actor it has in the game then. */
function sizedOf(seed: number, settings: Record<string, number | string>, data: LocalData): { file: string; id: string; item: string; own: string; kind?: string; now: string }[] {
  const actor = new Map<string, string>();
  for (const f of data.world.files) for (const a of f.actors) if (a.h && a.g) actor.set(`${f.rel}|${a.h}`, a.g);
  const gifts = giftsFor(settings).map((g) => ({ key: g.key, item: g.item }));
  const r = pipelineSeed({ seed, settings, placement: NEW_PLACEMENT, chests: [], gifts }, data);
  if ("slow" in r) throw new Error("slow");
  return (r.chests ?? []).map(([file, id, item, own, kind]) => ({ file, id, item, own, ...(kind ? { kind } : {}), now: kind ?? actor.get(`${file}|${id}`) ?? "" }));
}

export default {
  "chest size: a Boss Key, and a key ring with Key rings on, is a big chest (the owner, 2026-12-13)": (_game, assert) => {
    const none = new Set<string>();
    assert.equal(chestMajor("Item_Dungeon_BossKey_FireTemple", none, { placement: NEW_PLACEMENT, keyrings: false }), true, "a Boss Key");
    assert.equal(chestMajor("Item_Dungeon_SmallKey_FireTemple", none, { placement: NEW_PLACEMENT, keyrings: true }), true, "a key ring");
    assert.equal(chestMajor("Item_Dungeon_SmallKey_FireTemple", none, { placement: NEW_PLACEMENT, keyrings: false }), false, "a lone small key");
    assert.equal(chestMajor("Item_Dungeon_Map_FireTemple", none, { placement: NEW_PLACEMENT, keyrings: true }), false, "a map");
    assert.equal(chestMajor("Item_Dungeon_BossKey_FireTemple", none), false, "no placement given: as before");
  },

  // (owner approved 2026-12-26, choice 10: with Progressive items the first one found is the Bow, the Slingshot or the Bomb Bag)
  "chest size: every bigger bag and quiver is a big chest, the stick and nut bags as before; Way 1's rule without the flag": (_game, assert) => {
    const none = new Set<string>(), keys = { placement: NEW_PLACEMENT, keyrings: false }, bags = { ...keys, bags: true };
    for (const family of ["BombBag", "BulletBag", "Quiver"]) for (const size of ["Small", "Medium", "Large"]) {
      const item = `Item_${family}_${size}`;
      assert.equal(chestMajor(item, none, bags), true, item);
      assert.equal(chestMajor(item, none, keys), false, item + ", not asked for");
      assert.equal(chestMajor(item, none), false, item + ", Way 1's");
    }
    for (const item of ["Item_StickBag_Medium", "Item_NutBag_Large", "Item_BombBundle_Small", "TBox_ArrowBundle_Large", "Item_Wallet_Large"])
      assert.equal(chestMajor(item, none, bags), false, item);
  },
  "chest size: a seed's bigger bags and quivers lie in big chests": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      const data = await localData(game);
      if (!data) return game.skip("no reference world on this PC (tools/make_local.ts <world.json>)");
      let seen = 0;
      for (const seed of [5, 6, 7]) for (const c of sizedOf(seed, { ...cutSettings(), rando_chest_size: 1 }, data)) {
        if (!/^Item_(BombBag|BulletBag|Quiver)_/.test(c.item) || !sizable(c.now)) continue;
        seen++;
        assert.ok(c.now in CHEST_SMALL, `seed ${seed}: ${c.item} in ${c.file} ${c.id} is ${c.now}`);
      }
      log.info(`[measure] ${seen} bags and quivers in chests`);
      assert.ok(seen > 0, "none lay in a chest: the test saw nothing");
    },
  },

  "chest size: the owner's setting is no longer cut off": (_game, assert) => {
    assert.equal(OWNER.rando_chest_size, 1, "the owner's setting");
    assert.ok(!("rando_chest_size" in CUT_OFF), "out of CUT_OFF");
    assert.equal(cutSettings().rando_chest_size, 1);
  },

  "chest size: Way 1's rule: a major item makes a small chest big, anything else a big one small; other kinds stay": (_game, assert) => {
    assert.deepEqual(CHEST_SIZES, { Obj_TBox_A_01: "Obj_TBox_A_02", Obj_TBox_A_01_NoBake: "Obj_TBox_A_02_NoBake" });
    assert.deepEqual(CHEST_SMALL, { Obj_TBox_A_02: "Obj_TBox_A_01", Obj_TBox_A_02_NoBake: "Obj_TBox_A_01_NoBake" });
    // major: the seed's PROGRESSION, a song, magic
    assert.ok(chestMajor("Item_Hookshot", PROG));
    assert.ok(chestMajor("Item_Melody_SunSong", new Set()), "a song");
    assert.ok(chestMajor("Item_MagicMeter", new Set()) && chestMajor("Item_FairyBless_MPDouble", new Set()), "magic");
    assert.ok(!chestMajor("TBox_Rupee_Red", PROG));
    assert.ok(!chestMajor("Item_Dungeon_SmallKey", PROG) && !chestMajor("Item_Dungeon_BossKey", PROG), "a dungeon item by its plain name: as Way 1");
    assert.ok(!chestMajor("Item_Token_Gold", PROG));
    // the kinds
    assert.equal(chestKind("Obj_TBox_A_01", "Item_Hookshot", PROG), "Obj_TBox_A_02", "small to big");
    assert.equal(chestKind("Obj_TBox_A_01_NoBake", "Item_Bottle_Letter", PROG), "Obj_TBox_A_02_NoBake", "NoBake kept NoBake");
    assert.equal(chestKind("Obj_TBox_A_02", "TBox_Rupee_Blue", PROG), "Obj_TBox_A_01", "big to small");
    assert.equal(chestKind("Obj_TBox_A_02_NoBake", "Item_Dungeon_SmallKey", PROG), "Obj_TBox_A_01_NoBake");
    assert.equal(chestKind("Obj_TBox_A_02", "Item_Hookshot", PROG), null, "already big");
    assert.equal(chestKind("Obj_TBox_A_01", "TBox_Rupee_Blue", PROG), null, "already small");
    for (const special of ["Obj_TBox_A_03", "Obj_TBox_A_04", "Obj_TBox_A_06", "Obj_TestPot", ""]) {
      assert.equal(chestKind(special, "Item_Hookshot", PROG), null, `${special} stays`);
      assert.equal(chestKind(special, "TBox_Rupee_Blue", PROG), null, `${special} stays`);
      assert.ok(!sizable(special));
    }
  },

  "chest size: kindsOf over a made-up world: by file and hash, only the seed's chests, each file of a two-file chest": (_game, assert) => {
    const F1 = "Banc/A/A_Child_Dynamic.bcett.byml.zs", F2 = "Banc/A/A_Adult_Dynamic.bcett.byml.zs";
    const drop = (item: string) => [["Drop__DropActor", 0xa0, item]] as const;
    const W = { files: [
      { rel: F1, actors: [{ h: H(1), g: "Obj_TBox_A_01", d: drop("TBox_Rupee_Blue") }, { h: H(2), g: "Obj_TBox_A_02", d: drop("Item_Hookshot") },
        { h: H(3), g: "Obj_TBox_A_02", d: drop("Item_X") }, { h: H(4), g: "Obj_TBox_A_02" }, { h: H(5), g: "Obj_TBox_A_03", d: drop("Item_Y") }] },
      { rel: F2, actors: [{ h: H(1), g: "Obj_TBox_A_01", d: drop("TBox_Rupee_Blue") }, { h: H(6), h32: true, g: "Obj_TBox_A_01", d: drop("Item_Z") }] },
    ] };
    const k = kindsOf(W, [[H(1), "Item_Hookshot"], [H(2), "TBox_Rupee_Red"], [H(4), "TBox_Rupee_Red"], [H(5), "TBox_Rupee_Red"], [H(6), "Item_Hookshot"]], PROG);
    assert.deepEqual([...k].sort(), [[`${F1}|${H(1)}`, "Obj_TBox_A_02"], [`${F1}|${H(2)}`, "Obj_TBox_A_01"], [`${F2}|${H(1)}`, "Obj_TBox_A_02"]].sort(),
      "the item's size in both files; not a chest the seed leaves out (3), one with no drop (4), a special kind (5), a 32-bit hash (6)");
  },

  "chest size: the plan carries each chest's new actor; a chest that keeps its item is in it for its size alone": (_game, assert) => {
    const pb = new PlanBuilder(7, "st", "test");
    pb.chest("Banc/A/A.bcett.byml.zs", H(1), "Item_Hookshot", "TBox_Rupee_Blue", "Obj_TBox_A_02");
    pb.chest("Banc/A/A.bcett.byml.zs", H(2), "Item_Bow", "TBox_Rupee_Red");
    pb.chest("Banc/A/A.bcett.byml.zs", H(3), "TBox_Rupee_Red", "TBox_Rupee_Red", "Obj_TBox_A_01");
    const p = fromParts(toParts(pb.build()))!;
    assert.deepEqual(chestsOf(p), [
      { file: "Banc/A/A.bcett.byml.zs", id: H(1), item: "Item_Hookshot", own: "TBox_Rupee_Blue", kind: "Obj_TBox_A_02" },
      { file: "Banc/A/A.bcett.byml.zs", id: H(2), item: "Item_Bow", own: "TBox_Rupee_Red" },
      { file: "Banc/A/A.bcett.byml.zs", id: H(3), item: "TBox_Rupee_Red", own: "TBox_Rupee_Red", kind: "Obj_TBox_A_01" },
    ]);
    assert.equal(p.c[1].length, 4, "a chest of no size change as before (an older plan reads the same)");
  },

  "chest size: the real seed maker (this PC's local data): sizes by the seed's own PROGRESSION, none with the setting off": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const s = cutSettings();
      const gifts = giftsFor(s).map((g) => ({ key: g.key, item: g.item }));
      const data = { world, tables, placement: 65, rules: rules65 } as unknown as LocalData;
      const gyaml = new Map<string, string>();
      for (const f of world.files) for (const a of f.actors) if (a.h && a.g) gyaml.set(`${f.rel}|${a.h}`, a.g);
      for (const seed of [11, 31]) {
        const r = pipelineSeed({ seed, settings: s, placement: NEW_PLACEMENT, chests: [], gifts }, data);
        assert.ok(!("slow" in r), "made");
        const res = r as Exclude<typeof r, { slow: unknown }>;
        const sized = (res.chests ?? []).filter((c) => c[4]);
        assert.ok(sized.length > 10, `seed ${seed}: chests resized (${sized.length})`);
        let big = 0, small = 0;
        for (const [file, id, item, , kind] of sized) {
          const was = gyaml.get(`${file}|${id}`)!;
          assert.ok(sizable(was), `${id}: a chest of a kind resized (${was})`);
          if (kind === CHEST_SIZES[was]) big++;
          else { assert.equal(kind, CHEST_SMALL[was], `${id}: made small`); small++; }
          if (kind === CHEST_SIZES[was]) assert.ok(!/^TBox_Rupee|^Item_Dungeon_/.test(item) || item.startsWith("Item_Dungeon_BossKey") ||
            (!!s.rando_keyrings && item.startsWith("Item_Dungeon_SmallKey")), `${id}: made big for ${item}`);
          else assert.ok(!/^Item_Melody_/.test(item), `${id}: made small for ${item}`);
        }
        assert.ok(big > 0 && small > 0, `seed ${seed}: ${big} made big, ${small} made small`);
        assert.ok(res.notes.some((n) => n === `chest sizes: ${sized.length} chests' placements resized to match their items`), res.notes.join(" | "));
        log.info(`[measure] seed ${seed}: ${sized.length} chest placements resized (${big} big, ${small} small) of ${res.chests?.length}`);
        const off = pipelineSeed({ seed, settings: { ...s, rando_chest_size: 0 }, placement: NEW_PLACEMENT, chests: [], gifts }, data) as typeof res;
        assert.equal((off.chests ?? []).filter((c) => c[4]).length, 0, "the setting off: none");
        assert.deepEqual(off.gives, res.gives, "moves no item");
      }
    },
  },

  "chest size: what the seed's ending asks for lies in a big chest: the Light Arrows for Ganon, the pieces in a Triforce Hunt (bug 1198)": {
    fake: true, run: async (game, assert) => {
      const data = await localData(game);
      if (!data) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      const base = presetSettings(3, false);
      assert.equal(base.rando_chest_size, 1, "On in Everything");
      for (const [name, s, asks] of [["Ganon", base, "Item_Arrow_Light"], ["a hunt", { ...base, rando_triforce_hunt: 3, rando_triforce_need: 4 }, "Item_TriforcePiece"]] as const) {
        let found = 0;
        for (let seed = 31001; seed <= 31006 && !found; seed++) {
          for (const c of sizedOf(seed, s, data)) {
            if (c.item !== asks || !sizable(c.now)) continue;
            found++;
            assert.ok(c.now in CHEST_SMALL, `${name}, seed ${seed}: ${asks} in ${c.id} lies in a small chest (${c.now})`);
          }
        }
        assert.ok(found > 0, `${name}: a chest with ${asks} looked at`);
      }
    },
  },

  "chest size: a chest outside the shuffle that keeps a map or compass is small, its item kept (bug 1200)": {
    fake: true, run: async (game, assert) => {
      const data = await localData(game);
      if (!data) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      const s = { ...presetSettings(3, false), rando_maps: 0 };
      const big = new Map<string, string>();
      for (const f of data.world.files) for (const a of f.actors) {
        const drop = a.d?.find(([k]) => k === "Drop__DropActor")?.[2];
        if (a.h && (a.g ?? "") in CHEST_SMALL && /^Item_Dungeon_(Map|Compass)/.test(String(drop))) big.set(`${f.rel}|${a.h}`, String(drop));
      }
      assert.ok(big.size > 0, "the game has big chests of maps and compasses");
      const chests = new Map(sizedOf(31001, s, data).map((c) => [`${c.file}|${c.id}`, c]));
      const left = [...big.keys()].filter((at) => !((chests.get(at)?.now ?? "") in CHEST_SIZES));
      assert.equal(left.length, 0, `${left.length} of ${big.size} chests of the game's maps and compasses are left big`);
      for (const [at, drop] of big) { const c = chests.get(at)!; assert.ok(c.item === drop && c.own === drop, `${at}: its own item kept`); }
      const off = sizedOf(31001, { ...s, rando_chest_size: 0 }, data);
      assert.ok(!off.some((c) => c.kind) && !off.some((c) => big.has(`${c.file}|${c.id}`)), "the setting off: not one of them touched");
    },
  },

  "chest size: the ending's items big and a kept map's chest small, on made-up maps and constants (bugs 1198, 1200; no data of the game)": (_game, assert) => {
    const consts = { STORY_TEMPLES: ["ForestTemple"], REWARD_ITEMS: ["Item_Stone_Forest", "Item_Medal_Forest", "Item_Medal_Fire"], HINT_GOAL: { s: ["Item_TriforcePiece"] } };
    const ending = (a: Record<string, unknown>) => [...endingItems(consts, a)].sort();
    assert.deepEqual(ending({}), ["Item_Arrow_Light"], "Ganon: the Light Arrows");
    assert.deepEqual(ending({ bridge_medallions: 3 }), ["Item_Arrow_Light", "Item_Medal_Fire", "Item_Medal_Forest"], "a bridge that counts medallions");
    assert.deepEqual(ending({ triforce: 3 }), ["Item_TriforcePiece"], "a hunt: the pieces, no Light Arrows");
    const F = "Banc/A/A_Dynamic.bcett.byml.zs", drop = (item: string) => [["Drop__DropActor", 0xa0, item]] as const;
    const own = ["TBox_Rupee_Blue", "TBox_Rupee_Red", "Item_Dungeon_Map", "Item_Dungeon_Compass_FireTemple", "Item_Dungeon_Map", "Item_Hookshot", "Item_Dungeon_BossKey"];
    const actor = ["Obj_TBox_A_01", "Obj_TBox_A_02", "Obj_TBox_A_02", "Obj_TBox_A_02_NoBake", "Obj_TBox_A_01", "Obj_TBox_A_02", "Obj_TBox_A_02"];
    const W = { files: [{ rel: F, actors: own.map((item, i) => ({ h: H(i + 1), g: actor[i], d: drop(item) })) }] };
    // (1 and 2 are the seed's; the others are not: two big ones of a map and a compass, a small one, and two of other items)
    const gives = [[H(1), "Item_Arrow_Light"], [H(2), "TBox_Rupee_Red"]] as const, none = new Set<string>();
    const facts = { placement: NEW_PLACEMENT, keyrings: false, ending: endingItems(consts, {}), maps: true };
    const kinds = kindsOf(W, gives, none, facts);
    assert.deepEqual([...kinds], [[`${F}|${H(1)}`, "Obj_TBox_A_02"], [`${F}|${H(2)}`, "Obj_TBox_A_01"], [`${F}|${H(3)}`, "Obj_TBox_A_01"], [`${F}|${H(4)}`, "Obj_TBox_A_01_NoBake"]]);
    assert.deepEqual([...kindsOf(W, [[H(3), "Item_Arrow_Light"]], none, facts)].filter(([at]) => at.endsWith(H(3))), [], "a map's chest the seed gives an item goes by that item");
    const rows = sizeOnly(kinds, new Set(gives.map(([h]) => h)), (_file, h) => own[Number(BigInt("0x" + h)) - 1]);
    assert.deepEqual(rows, [[F, H(3), own[2], own[2], "Obj_TBox_A_01"], [F, H(4), own[3], own[3], "Obj_TBox_A_01_NoBake"]], "handed over for their size alone, their own item kept");
  },

  "chest size: a seed stored by 0.0.3 keeps its chests: a small one with the Light Arrows, and no other chest touched": {
    fake: true, run: async (game, assert) => {
      const s: Record<string, number | string> = { ...presetSettings(3, false), rando_maps: 0 }, st = settingsStamp(s).replace(/^[^-]+/, "0.0.3"), seed = 987612;
      assert.equal(s.rando_chest_size, 1);
      const rows = [["b1", "Obj_TBox_A_01", "TBox_Rupee_Blue"], ["b2", "Obj_TBox_A_02", "Item_Dungeon_Map"], ["b3", "Obj_TBox_A_02", "Item_Bow"], ["b4", "Obj_TBox_A_01", "TBox_Rupee_Red"]] as const;
      const id = (n: string) => n.padStart(16, "0"), base = fixturePlacements(), file = base[MAP_A][0].file!;
      const fixture = { ...base, [MAP_A]: [...base[MAP_A], ...rows.map(([n, actor, item]) => ({ id: id(n), actor, file, params: { Drop__DropActor: item } }))] } as ReturnType<typeof fixturePlacements>;
      const pb = new PlanBuilder(seed, st, "makeSeed");
      pb.fp = FP; pb.pl = NEW_PLACEMENT; pb.options = encodeOptions(s); pb.ph = "0a1b2c3d";
      pb.chest(file, id("b1"), "Item_Arrow_Light", "TBox_Rupee_Blue");                      // small, as 0.0.3 left it
      pb.chest(file, id("b3"), "TBox_Rupee_Green", "Item_Bow", "Obj_TBox_A_01");
      pb.chest(file, id("b4"), "Item_Hookshot", "TBox_Rupee_Red", "Obj_TBox_A_02");
      const parts = toParts(pb.build());
      const begin = (): void => {
        setUp(game, seed);
        game.setSetting("saveFolderTest", `seed-${seed}-0a1b2c3d`);
        for (const [k, v] of Object.entries(rowsFromSettings(s))) game.setSetting(k, v as never);
        for (let k = 0; k < PARTS; k++) game.setSetting(partKey(k), parts[k] ?? "");
      };
      begin();
      await game.start();
      const served = servePatched(game, fixture);
      const now = new Map(served.placements[MAP_A].map((p) => [p.id, [p.actor, p.params?.Drop__DropActor]]));
      assert.deepEqual(["b1", "b2", "b3", "b4"].map((n) => now.get(id(n))), [["Obj_TBox_A_01", "Item_Arrow_Light"], ["Obj_TBox_A_02", "Item_Dungeon_Map"],
        ["Obj_TBox_A_01", "TBox_Rupee_Green"], ["Obj_TBox_A_02", "Item_Hookshot"]], "each chest as the stored plan says; the map's, not in it, as the game's");
      assert.equal(served.ops, 5, "three items and two sizes, nothing else");
      game.fresh();
      begin();
      game.contentData({ placements: served.placements as never });
      await game.frames(1);
      const lines = (start: string) => game.logs.map((l) => l.text).filter((t) => t.startsWith(start));
      await game.waitFor(() => lines("check: seed").length > 0, 1500);
      assert.match(lines("check: seed")[0], /kept, not made again; chests in the game: 3 of 3 as the seed says .*; sizes 2 of 2 as the seed says$/);
      game.enterMap(MAP_A);
      await game.frames(120);
      assert.deepEqual([...lines("new seed:"), ...lines("no seed:"), ...lines("mismatch:")], [], "neither made again nor refused");
      assert.deepEqual(Array.from({ length: PARTS }, (_, k) => String(game.setting(partKey(k)) ?? "")), Array.from({ length: PARTS }, (_, k) => parts[k] ?? ""), "the stored plan as it was");
    },
  },

  "chest size: the entry stores the kept maps' chests, in the same save folder as without them, and reads them back (the real seed maker, this PC's local data)": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      const lines = (start: string) => game.logs.map((l) => l.text).filter((t) => t.startsWith(start));
      const rowsOf = (sizes: boolean): void => {
        setUp(game, 31001);
        // (no shops', doors' nor Scrubs' files in this fixture)
        for (const [k, v] of Object.entries({ standIn: false, scrubs: 0, noShops: true, noDoors: true, dungeonKeys: 1, mapsCompasses: 0, chestSizes: sizes, saveFolderTest: "base" })) game.setSetting(k, v as never);
      };
      const stored = () => fromParts(Array.from({ length: PARTS }, (_, k) => String(game.setting(partKey(k)) ?? "")))!;
      const make = async () => {
        game.enterMap(MAP_A);
        await game.waitFor(() => lines("new seed:").length > 0 || lines("no seed:").length > 0, 6000);
        assert.deepEqual(lines("no seed:"), []);
        return { plan: stored(), folder: String(game.storedData("profile")?.saveFolderNext) };
      };
      rowsOf(false);
      await game.start();
      const without = await make();
      game.fresh();
      rowsOf(true);
      for (let k = 0; k < PARTS; k++) game.setSetting(partKey(k), "");
      await game.frames(1);
      const made = await make();
      const maps = chestsOf(made.plan).filter((c) => c.item === c.own && /^Item_Dungeon_(Map|Compass)/.test(c.item));
      log.info(`[measure] ${maps.length} maps' and compasses' chests stored for their size, of ${made.plan.c.length}`);
      assert.ok(maps.length > 0 && maps.every((c) => c.kind! in CHEST_SIZES), "stored, each small, its own item kept");
      assert.ok(!chestsOf(without.plan).some((c) => c.kind || maps.some((m) => m.id === c.id)), "none of them with the setting off");
      assert.ok(!!made.plan.ph && made.plan.ph === without.plan.ph, "the same hash of what lies where");
      assert.equal(made.folder, `seed-31001-${made.plan.ph}`);
      assert.equal(made.folder, without.folder, "the same save folder");
      // the maps as the reference world has them, with the plan's patches: the next start reads every chest back
      const parts = toParts(made.plan), files = new Set(chestsOf(made.plan).map((c) => c.file));
      const real: Record<string, { id: string; actor: string; file: string; params: Record<string, unknown> }[]> = {};
      for (const f of world.files) if (files.has(f.rel)) for (const a of f.actors) {
        const drop = a.d?.find(([k]) => k === "Drop__DropActor")?.[2];
        if (!a.h || a.h32 || typeof drop !== "string") continue;
        (real[f.rel.replace(/^.*\//, "").replace(/_(Dynamic|Static)\.bcett\.byml\.zs$/, "")] ??= []).push({ id: a.h, actor: a.g ?? "", file: f.rel, params: { Drop__DropActor: drop, ...(STANDIN_KEY in standIn(a.h, drop) ? { [STANDIN_KEY]: drop } : {}) } });
      }
      const again = async (placements: unknown): Promise<void> => {
        game.fresh();
        rowsOf(true);
        game.setSetting("saveFolderTest", made.folder);
        for (let k = 0; k < PARTS; k++) game.setSetting(partKey(k), parts[k] ?? "");
        game.contentData({ ...baseContent(), placements: placements as never });
        await game.frames(1);
      };
      await again(real);
      assert.equal(game.content?.error ?? null, null);
      const chestIds = new Set(chestsOf(made.plan).map((c) => c.id)), served = patched(game, real);
      assert.deepEqual(served.left.filter((l) => chestIds.has(BigInt(l.split(" ")[1]).toString(16).padStart(16, "0")) && /Gyaml|Drop__DropActor$/.test(l)), [], "every chest's op applies");
      await again(served.placements);
      await game.waitFor(() => lines("check: seed").length > 0, 6000);
      const n = made.plan.c.length, sizes = chestsOf(made.plan).filter((c) => c.kind).length;
      assert.match(lines("check: seed")[0], new RegExp(`chests in the game: ${n} of ${n} as the seed says .*; sizes ${sizes} of ${sizes} as the seed says$`));
    },
  },

  "chest size: with the setting on the list says just Chest for every chest, whatever its size was or is; the name, a key, stays; two that then read alike are numbered (bug 1199)": {
    fake: true, run: async (game, assert) => {
      await game.start();
      const row = (n: number, name: string, area = "Test Forest") => `${area}|${name}|TestForest|C|${n}.0 0.0 1.0|-|${H(n)}|TBox_Rupee_Red`;
      const names = ["Big chest (Deku Nuts), room 2", "Big chest (Fairy Bow), room 3", "Big chest, left", "Chest (Deku Nuts), room 2 #1", "Chest (Deku Nuts), room 2 #2", "Chest (blue rupee), left",
        "The big chest's keeper"];
      const page = { "checks.txt": [...names.map((n, i) => row(i + 1, n)), row(9, "Chest (Deku Nuts), room 2", "Test Town")].join("\n") + "\n" };
      const start = startChecks as (...a: unknown[]) => void;
      const labels = () => tracked.all().map(checkLabel);
      try {
        start(null, "", "", null, null, [], true);
        setFiles(page);
        assert.deepEqual(labels(), ["Chest (Deku Nuts), room 2 #1", "Chest (Fairy Bow), room 3", "Chest, left", "Chest (Deku Nuts), room 2 #2", "Chest (Deku Nuts), room 2 #3", "Chest (blue rupee), left",
          "The big chest's keeper", "Chest (Deku Nuts), room 2"], "the words shown");
        assert.deepEqual(tracked.all().map((c) => c.name), [...names, "Chest (Deku Nuts), room 2"], "the names, which are keys");
        assert.equal(tracked.areas()[0].checks.filter((c) => kindOf(c) === "chest").length, 7, "the kinds");
        start(null, "", "", null, null);
        setFiles(page);
        assert.deepEqual(labels(), [...names, "Chest (Deku Nuts), room 2"], "the setting off: the words as they were");
      } finally { start(null, "", "", null, null); setFiles({}); }
    },
  },

  ...Object.fromEntries([true, false].map((on) => [`chest size: the entry tells the list that the seed in force has the setting ${on ? "on" : "off"}, out of its stored plan (bug 1199)`, {
    fake: true, run: async (game, assert) => {
      const seed = 987611, s = { ...cutSettings(), rando_chest_size: on ? 1 : 0 }, st = settingsStamp(s), file = "Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs";
      const pb = new PlanBuilder(seed, st, "chest sizes");
      pb.fp = FP; pb.pl = NEW_PLACEMENT; pb.options = encodeOptions(s);
      pb.chest(file, H(1), "Item_Hookshot", "TBox_Rupee_Blue", ...(on ? ["Obj_TBox_A_02"] : []));
      pb.chest(file, H(3), "Item_Bow", "TBox_Rupee_Red");
      toParts(pb.build()).forEach((part, k) => game.setSetting(partKey(k), part));
      game.setSetting("seed", seed);
      game.setSetting("trust", true);
      const rows = [1, 3].map((n) => `Test Forest|Big chest (blue rupee), ${n}|TestForest|C|${n}.0 0.0 1.0|-|${H(n)}|TBox_Rupee_Red`).join("\n") + "\n";
      game.seedStorage("profile", { [PAGE_KEY]: { seed, st, fp: FP, files: { "checks.txt": rows, "rando_hints.txt": "" } } });
      await game.start();
      await game.frames(3);
      const listed = game.logs.map((l) => l.text).filter((t) => t.startsWith("checks: ")).join(" | ");
      assert.match(listed, /checks: 2 checks in 1 areas/, "the kept page read");
      assert.equal(/checks: this seed's chest sizes match rewards: 2 chests named without a size/.test(listed), on, listed);
    },
  }] as const)) as Tests,

  "chest size: with the seed in force the content module changes each chest's actor; one that keeps its item keeps its drop": {
    fake: true, run: async (game, assert) => {
      setUp(game, 5);
      await game.start();
      game.enterMap(MAP_A);
      await game.waitFor(() => game.logs.some((l) => /^(new seed:|no seed:)/.test(l.text)), 3000);
      const parts0: string[] = [];
      for (let k = 0; k < PARTS; k++) parts0.push(String(game.setting(`plan${k}`) ?? ""));
      const made = fromParts(parts0);
      assert.ok(made && made.c.length > 0, "the stand-in's plan");
      // (the stand-in's plan, its first chest made big, and a chest of the fixture that keeps its item made small)
      const I = [...made!.I, "Obj_TBox_A_02", "Obj_TBox_A_01", "Item_TestTwo"];
      const F = [...made!.F, "Banc/TestMapA/TestMapA_Child_Dynamic.bcett.byml.zs"];
      const KEPT = "00000000000000a4";
      const rest = made!.c.filter(([, id]) => id !== KEPT);
      assert.ok(rest.length > 0, "a chest the stand-in moved");
      const first = rest[0];
      const kept = [F.length - 1, KEPT, I.length - 1, I.length - 1, I.length - 2] as const;
      const c = [[first[0], first[1], first[2], first[3], I.length - 3] as const, ...rest.slice(1), kept];
      const parts = toParts({ ...made!, I, F, c });
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const declared = game.logs.map((l) => l.text).filter((t) => t.startsWith("content: seed"));
      if (!declared.length) throw new Error("GAP " + (game.content?.error ?? "") + game.logs.map((l) => l.text).filter((t) => t.startsWith("content")).join(" | "));
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const ops: { target: string; hash: string; path?: string; value?: unknown; op: string }[] = [];
      for (const o of Object.values(game.content?.outputs ?? {})) {
        if (typeof o !== "object" || !o.target?.startsWith("Banc/")) continue;
        for (const op of (o as { placements?: { op: string; hash: string; path?: string; value?: unknown }[] }).placements ?? []) {
          ops.push({ ...op, target: o.target, hash: op.hash.replace(/^0x/, "") });
        }
      }
      const of = (file: string, id: string) => ops.filter((o) => o.target === file && o.hash === id);
      log.info(`[measure] the first chest's ops: ${JSON.stringify(of(made!.F[first[0]], first[1]))}`);
      const firstOps = of(made!.F[first[0]], first[1]);
      assert.ok(firstOps.some((o) => o.value === "Obj_TBox_A_02"), "its actor made big");
      assert.ok(firstOps.some((o) => o.path === "Dynamic/Drop__DropActor"), "its drop set");
      const keptOps = of(F[kept[0]], kept[1]);
      log.info(`[measure] the kept chest's ops: ${JSON.stringify(keptOps)}`);
      assert.deepEqual(keptOps.map((o) => [o.path, o.value]), [["Gyaml", "Obj_TBox_A_01"]], "its actor made small, its drop left as it is");
      // (the game serves each map with the chests' patch; the fake game lays only change() declarations over its
      //  placements, so the test serves them as the game would: test/served.ts. Both sizes read back)
      const fixture = fixturePlacements();
      const served = servePatched(game, { ...fixture, [MAP_A]: fixture[MAP_A].map((p) => (p.id === KEPT ? { ...p, file: F[kept[0]] } : p)) });
      assert.deepEqual(served.left, [], "every op of the patches applies to the fixture");
      const chestIds = new Set(c.map((row) => row[1]));
      const chestOps = ops.filter((o) => chestIds.has(o.hash));
      assert.ok(chestOps.length >= c.length, `an op or more a chest (${chestOps.length} ops, ${c.length} chests)`);
      assert.equal(served.ops, chestOps.length, "each chest op laid over the fixture");
      // (the entry's check read the fixture in this start's first frame, before the patches were known: the next
      //  start, with the same plan, reads the maps as the game serves them)
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.deepEqual(patched(game, fixture).placements, served.placements, "the same plan declares the same patches at the next start");
      const checks = (): string[] => game.logs.map((l) => l.text).filter((t) => t.startsWith("check:"));
      const before = checks().length;
      await game.waitFor(() => checks().length > before || checks().some((t) => /sizes 2 of 2/.test(t)), 300);
      const check = checks().at(-1) ?? "";
      log.info(`[measure] ${check}`);
      assert.match(check, /chests in the game: (\d+) of \1 as the seed says .*; sizes 2 of 2 as the seed says$/);
    },
  },
} satisfies Tests;
