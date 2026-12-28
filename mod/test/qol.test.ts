// Stage E's quality-of-life fixes (tools/qol_fixes.py through tools/make_fixes.py). Fake game: the typed rows patches'
// read-back (src/rowcheck.ts) on made-up rows (no game data), and the shape of what make_fixes
// made on this PC (data/fixes_typed.json, data/fixes.json: git-ignored; skipped where not made).

import type { Tests } from "longshot/testing";
import { rowsHeld, type RowOp } from "../src/rowcheck.ts";
import FIXES_TYPED from "../data/fixes_typed.json" with { type: "json" };
import FIXES_MADE from "../data/fixes.json" with { type: "json" };

type Row = Record<string, unknown>;

/** read.row as the game answers it, from made-up rows (no game data): a row by its key, or null */
const table = (rows: Row[]) => async (key: string) => rows.find((r) => r.__RowId === key) ?? null;

const PIERRE = { __RowId: "AppearPierre_ByScarecrowSong", FlowchartFileName: "Work/Event/EventFlow/AppearPierre_ByScarecrowSong.evfc", EntryPointName: "AppearPierre_LakeHylia_01" };
const OCARINA = { __RowId: "Dm_SY_Ocarina", ChildEventList: ["AppearPierre_ByScarecrowSong", "Dm_SY_Ocarina_move"], SubFlowList: ["A", "B"] };
const OPS: RowOp[] = [
  { op: "set", key: "Dm_SY_Ocarina", path: "ChildEventList", value: ["AppearPierre_ByScarecrowSong", "Dm_SY_Ocarina_move", "WillowEponaOwn"] },
  { op: "add", key: "WillowEponaOwn", from: "AppearPierre_ByScarecrowSong", set: { FlowchartFileName: "Work/Event/EventFlow/WillowEponaOwn.evfc", EntryPointName: "WillowEponaOwn", SubFlowList: [] } },
];

export default {
  "a typed rows patch read back from the rows served (an event's new row, a row's list, a row put back whole)": {
    fake: true, run: async (_game, assert) => {
      // as the game's table before the patch: neither op held, each named
      const before = await rowsHeld(table([PIERRE, OCARINA]), OPS);
      assert.equal(before.held, 0);
      assert.deepEqual(before.wrong.map((w) => w.split(":")[0]), ["set Dm_SY_Ocarina ChildEventList", "add WillowEponaOwn (no such row served)"]);
      // as Longshot serves it patched: both held
      const own = { ...PIERRE, __RowId: "WillowEponaOwn", FlowchartFileName: "Work/Event/EventFlow/WillowEponaOwn.evfc", EntryPointName: "WillowEponaOwn", SubFlowList: [] };
      const after = await rowsHeld(table([PIERRE, { ...OCARINA, ChildEventList: [...OCARINA.ChildEventList, "WillowEponaOwn"] }, own]), OPS);
      assert.deepEqual([after.held, after.all, after.wrong], [2, 2, []]);
      // a list one item short, a field of the new row not as set, a list not empty: each a miss
      const short = await rowsHeld(table([PIERRE, OCARINA, { ...own, EntryPointName: "AppearPierre_LakeHylia_01", SubFlowList: ["X"] }]), OPS);
      assert.deepEqual(short.wrong.map((w) => w.split(":")[0]), ["set Dm_SY_Ocarina ChildEventList", "add WillowEponaOwn"]);
      // a row taken out
      assert.equal((await rowsHeld(table([PIERRE]), [{ op: "remove", key: "Dm_SY_Ocarina" }])).held, 1);
      assert.equal((await rowsHeld(table([PIERRE, OCARINA]), [{ op: "remove", key: "Dm_SY_Ocarina" }])).held, 0);
      // a row put back whole (bowling_out: remove, then add from the winner's row with a field the old row lacked)
      const whole: RowOp[] = [{ op: "remove", key: "Dm_SY_Ocarina" }, { op: "add", key: "Dm_SY_Ocarina", from: "AppearPierre_ByScarecrowSong", set: { BgmNameList: ["Bgm_A"], SubFlowList: ["A", "B", "C"] } }];
      assert.deepEqual((await rowsHeld(table([PIERRE, OCARINA]), whole)).held, 1);   // (the old row: removed passes, its add not)
      const rebuilt = { ...PIERRE, __RowId: "Dm_SY_Ocarina", BgmNameList: ["Bgm_A"], SubFlowList: ["A", "B", "C"] };
      assert.deepEqual((await rowsHeld(table([PIERRE, rebuilt]), whole)).held, 2);
      // the copied fields read against the row copied: one not as it, or one the copy should not have, is a miss
      assert.deepEqual((await rowsHeld(table([PIERRE, { ...rebuilt, EntryPointName: "Other" }]), whole)).held, 1);
      assert.deepEqual((await rowsHeld(table([PIERRE, { ...rebuilt, ChildEventList: ["X"] }]), whole)).held, 1);
      assert.deepEqual((await rowsHeld(table([rebuilt]), whole)).held, 1);   // (the row copied not served)
    },
  },

  "stage E: what make_fixes made on this PC (Malon's schedule, the adult's graph, Skulltulas by day and by a bottle, Epona's Song's rows and new flow)": {
    fake: true, run: async (game, assert) => {
      const typed = FIXES_TYPED as unknown as { target: string; rows?: RowOp[] }[] | null;
      const made = FIXES_MADE as unknown as { fixes: string[]; assets: Record<string, [number, number]> } | null;
      if (!typed || !made) game.skip("tools/make_fixes.py has not been run on this PC (data/fixes*.json are null)");
      for (const name of ["malon_egg", "adult_ruto"]) assert.ok(made!.fixes.includes(name), name);
      for (const path of ["Component/AIScheduleParam/Npc_Hylia_Malon_Child.game__component__AIScheduleParam.bgyml", "AS/Player_Adult.root.asb.zs"]) {
        assert.ok(made!.assets[path], path);
      }
      // Gold Skulltulas by day (rando_skulltulas_day): each night-only one's flag made false by a typed map op, its AI's
      // pack and its map groups' logic patched
      if (made!.fixes.includes("skulltulas_day")) {
        const night = typed!.flatMap((t) => ((t as { placements?: { op: string; path?: string; value?: unknown }[] }).placements ?? [])
          .filter((o) => o.path === "Dynamic/Enemy_Skulltula_Gold_Nocturnal"));
        assert.ok(night.length >= 18, `${night.length} night-only Gold Skulltulas`);
        assert.ok(night.every((o) => o.op === "set" && o.value === false));
        assert.ok(made!.assets["Pack/Actor/Enemy_Skulltula_Gold.pack.zs"]);
        assert.ok(made!.assets["Logic/Gimmick_Nighttime_Skulltula_Gold_Appear_05a9.logic.module.ainb"]);
      }
      // bean-soil Gold Skulltulas there for a bottle (rando_soil_bottle): the ten Presences' flag IsGet.Item_Bottle
      if (made!.fixes.includes("soil_bottle")) {
        const soil = typed!.flatMap((t) => ((t as { placements?: { op: string; path?: string; value?: unknown }[] }).placements ?? [])
          .filter((o) => o.path === "Presence/FlagName" && o.value === "IsGet.Item_Bottle"));
        assert.equal(soil.length, 10);
      }
      if (!made!.fixes.includes("epona_song")) game.skip("Epona's Song: off in the cut, or made without --whole-files (its new flow: for this PC's tests only)");
      // the new event's flow is served whole, and read back by its length and hash as the patched files are
      assert.ok(made!.assets["Event/EventFlow/WillowEponaOwn.bfevfl.zs"]);
      assert.ok(made!.assets["Event/EventFlow/Dm_SY_Ocarina_EponaSong.bfevfl.zs"]);
      // (bug 798: the lengths and hashes of the song's flow as it was made before it asked about Ingo's paid ride, then his race)
      for (const old of [[15184, 2028739008], [15264, 1611868387]]) assert.notDeepEqual(made!.assets["Event/EventFlow/Dm_SY_Ocarina_EponaSong.bfevfl.zs"], old,
        "the song's patch here gives Epona on Ingo's paid ride or in his race (bug 798): take the new mod/data/fixes.json and its mod/romfs patch");
      // (bug 820: those of the Zora story's flow as it was made before the letter's step was asked for only going forward)
      assert.notDeepEqual(made!.assets["Event/EventFlow/Get_StoneOfWater.bfevfl.zs"], [266152, 535336490],
        "the Zora story's patch here lets a late letter put the quest back (bug 820): take the new mod/data/fixes.json and its mod/romfs patch");
      // (bug 975: the last Sages' flow, the Prelude's scene and the first pull asking whether both were met; made anew, it is another)
      assert.deepEqual(made!.assets["Event/EventFlow/AllSage.bfevfl.zs"], [78320, 647401417],
        "the last Sages' patch here is not the one that keeps the quest where it is (bug 975): take the new mod/data/fixes.json and its mod/romfs patch");
      const rows = typed!.filter((t) => t.rows);
      const setting = rows.find((t) => t.target.startsWith("RSDB/EventSetting."));
      const analyzed = rows.find((t) => t.target.startsWith("RSDB/GameAnalyzedEventInfo."));
      const add = (t: typeof setting) => t?.rows?.find((o) => o.op === "add" && o.key === "WillowEponaOwn") as Extract<RowOp, { op: "add" }> | undefined;
      // Pierre's row copied (as Python's epona_event_rows), its flowchart and entry point the new event's
      assert.equal(add(setting)?.from, "AppearPierre_ByScarecrowSong");
      assert.equal(add(setting)?.set?.FlowchartFileName, "Work/Event/EventFlow/WillowEponaOwn.evfc");
      assert.equal(add(setting)?.set?.EntryPointName, "WillowEponaOwn");
      assert.deepEqual(add(analyzed)?.set?.SubFlowList, []);
      // the new event among the ocarina event's child events, the list sorted as Python sorts it
      const kids = analyzed?.rows?.find((o) => o.op === "set" && o.key === "Dm_SY_Ocarina" && o.path === "ChildEventList") as { value: string[] } | undefined;
      assert.ok(kids?.value.includes("WillowEponaOwn"));
      assert.deepEqual(kids!.value, [...kids!.value].sort());
    },
  },
} satisfies Tests;
