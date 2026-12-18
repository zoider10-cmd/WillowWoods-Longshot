// Chest size matches contents (rando_chest_size 1, out of CUT_OFF): a chest holding a major item is made a big chest, any
// other a small one (src/chestsize.ts, Way 1's chest_kinds and chest_major), by the chest's own change() in the content
// module (its actor beside its Drop__DropActor); a chest that keeps its item is in the plan only for its size.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { CUT_OFF, OWNER, cutSettings } from "../src/fixed.ts";
import { CHEST_SIZES, CHEST_SMALL, KEY_CHESTS_FROM, chestKind, chestMajor, kindsOf, sizable } from "../src/chestsize.ts";
import { PARTS, PlanBuilder, chestsOf, fromParts, toParts } from "../src/plan.ts";
import { pipelineSeed, type LocalData } from "../src/pipe.ts";
import { giftsFor } from "../src/gifts.ts";
import { refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules64 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { OLD_PLACEMENT } from "../src/maker.ts";
import { MAP_A, setUp } from "./main.test.ts";

const PROG = new Set(["Item_Hookshot", "Item_BombchuBundle_Small", "Item_Bottle_Letter"]);
const H = (n: number): string => n.toString(16).padStart(16, "0");

export default {
  "chest size: from placement 66 a Boss Key, and a key ring with Key rings on, is a big chest (the owner, 2026-12-13); before it, small": (_game, assert) => {
    const none = new Set<string>();
    assert.equal(KEY_CHESTS_FROM, 66);
    assert.equal(chestMajor("Item_Dungeon_BossKey_FireTemple", none, { placement: 66, keyrings: false }), true, "a Boss Key");
    assert.equal(chestMajor("Item_Dungeon_SmallKey_FireTemple", none, { placement: 66, keyrings: true }), true, "a key ring");
    assert.equal(chestMajor("Item_Dungeon_SmallKey_FireTemple", none, { placement: 66, keyrings: false }), false, "a lone small key");
    assert.equal(chestMajor("Item_Dungeon_BossKey_FireTemple", none, { placement: 65, keyrings: true }), false, "a seed made before 66: as made");
    assert.equal(chestMajor("Item_Dungeon_Map_FireTemple", none, { placement: 66, keyrings: true }), false, "a map");
    assert.equal(chestMajor("Item_Dungeon_BossKey_FireTemple", none), false, "no placement given: as before");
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
      const data = { world, tables, placement: OLD_PLACEMENT, rules: rules64 } as unknown as LocalData;
      const gyaml = new Map<string, string>();
      for (const f of world.files) for (const a of f.actors) if (a.h && a.g) gyaml.set(`${f.rel}|${a.h}`, a.g);
      for (const seed of [11, 31]) {
        const r = pipelineSeed({ seed, settings: s, placement: OLD_PLACEMENT, chests: [], gifts }, data);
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
          if (kind === CHEST_SIZES[was]) assert.ok(!/^TBox_Rupee|^Item_Dungeon_/.test(item), `${id}: made big for ${item}`);
          else assert.ok(!/^Item_Melody_/.test(item), `${id}: made small for ${item}`);
        }
        assert.ok(big > 0 && small > 0, `seed ${seed}: ${big} made big, ${small} made small`);
        assert.ok(res.notes.some((n) => n === `chest sizes: ${sized.length} chests' placements resized to match their items`), res.notes.join(" | "));
        log.info(`[measure] seed ${seed}: ${sized.length} chest placements resized (${big} big, ${small} small) of ${res.chests?.length}`);
        const off = pipelineSeed({ seed, settings: { ...s, rando_chest_size: 0 }, placement: OLD_PLACEMENT, chests: [], gifts }, data) as typeof res;
        assert.equal((off.chests ?? []).filter((c) => c[4]).length, 0, "the setting off: none");
        assert.deepEqual(off.gives, res.gives, "moves no item");
      }
    },
  },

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
      await game.waitFor(() => game.logs.some((l) => l.text.startsWith("check:")), 300);
      // (the fake game's read.placements gives each placement with this mod's changes: both sizes read back)
      const check = game.logs.map((l) => l.text).find((t) => t.startsWith("check:")) ?? "";
      log.info(`[measure] ${check}`);
      assert.match(check, /chests in the game: (\d+) of \1 as the seed says .*; sizes 2 of 2 as the seed says$/);
    },
  },
} satisfies Tests;
