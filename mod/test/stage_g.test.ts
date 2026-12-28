// Stage G's fake tests: the Door of Time by the Song of Time (src/timedoor.ts, flags.ts, fixed.ts) and Talon's words
// (src/talon.ts). Made-up lines only: no game text. The map side of the door against Python's own door_away is
// tools/door_diff.py's (it needs the game's files: not a fake test).

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { has } from "longshot";
import * as playerApi from "longshot/player";
import { CUT_OFF, OWNER, cutSettings } from "../src/fixed.ts";
import { startBools } from "../src/flags.ts";
import { DOOR_FLAGS, doorBySong, doorLook, doorOpens, doorWatches } from "../src/timedoor.ts";
import { doorMaps, fixesMadeFor, flowDefaults } from "../src/fixcheck.ts";
import { PULL_SPOT } from "../src/swordpull.ts";
import { PARTS, PlanBuilder, declarations, fromParts, toParts, type Plan } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { TALON_LANGS, TALON_LINES, TALON_TEXT, talonArchives, talonDeclarations, talonLine, talonMoved, talonPatches, talonWants,
  withTalon } from "../src/talon.ts";
import { countedAsDeclared } from "./served.ts";
import { withLake } from "./fixcheck_lake.test.ts";

const have = (h: Record<string, number>) => (item: string): number | null => h[item] ?? 0;
const TAGS = "{tag:1.0:0300}{tag:0.3:0000}";
/** a made-up line of Talon's: opening tags, words, a colour's tag in the middle (Python's plain_line drops it) */
const madeTalon = (lang: string, label: string): string => `${TAGS}Made-up ${lang} ${label} {tag:0.3:ff00}milk{/tag:0.3} line`;

export default {
  "Closed door: Stage 4 map variants select the saved Door without changing the common fixes": (_game, assert) => {
    const target = "Banc/Market/Market_Adult_Static.bcett.byml.zs";
    const child = "Banc/Market/Market_Child_Static.bcett.byml.zs";
    const side = {op:"set",hash:"1",path:"Translate/2",value:5};
    const sink = {op:"set",hash:"2",path:"Translate/1",value:-500};
    const other = {op:"set",hash:"3",path:"Translate/1",value:8};
    const { made, typed } = withLake({cut:{rando_open_door:2,rando_master_sword:1},ops:2,
      doors:{[target]:{song:[side],open:[side,sink]},[child]:{song:[],open:[sink]}}}, [{target,placements:[side,other]}]);
    const missingChild = { ...made, doors: { [target]: made.doors[target] } };
    assert.ok(fixesMadeFor(missingChild,typed,made.cut), "Missing child Door must reject the build");
    for (const door of [0,1,2]) for (const sword of [0,1]) {
      const config={rando_open_door:door,rando_master_sword:sword};
      assert.equal(fixesMadeFor(made,typed,config),null);
      const maps = doorMaps(made,typed,config);
      assert.deepEqual(maps.find(m=>m.target===child)?.placements, door===1?[sink]:undefined);
      assert.deepEqual(maps.find(m=>m.target===target)?.placements,door===1?[other,side,sink]:[side,other]);
    }
    assert.ok(!fixesMadeFor(missingChild,typed,made.cut)?.includes("tools/make_fixes.py"), "Point players to preparation");
    assert.deepEqual(typed[0].placements,[side,other]);
  },
  "Closed door: door watches: which settings start the sword pull and the door's watch": (_game, assert) => {
    assert.deepEqual(doorWatches({ rando_open_door: 0 }), { pull: true, door: false }, "closed: watch for trips after the story");
    assert.deepEqual(doorWatches({ rando_open_door: 1 }), { pull: true, door: false }, "Open Door of Time: the door away already");
    assert.deepEqual(doorWatches({ rando_open_door: 2 }), { pull: true, door: true }, "by the Song of Time");
    assert.deepEqual(doorWatches({ rando_open_door: "2" }), { pull: true, door: true }, "a setting read as text");
    assert.deepEqual(doorWatches(cutSettings()), { pull: true, door: true }, "the cut's (the owner's 2)");
  },

  "Open gate requires the protected Impa send-off": (_game, assert) => {
    const { made: old, typed } = withLake({cut:{},ops:0,fixes:["drawbridge"]}, [] as { target: string }[]);
    const sword = "Item_Sword_Kokiri";
    for (const guard of [0,1]) for (const shuffled of [0,1]) for (const moved of [false,true]) {
      const defaults = flowDefaults({rando_castle_guards:guard,rando_sword_shield:shuffled},
        [{own:sword,item:moved ? "replacement" : sword}]);
      assert.equal(defaults.find(row => row.id === "CastleGuards")?.default, !!guard);
      assert.equal(defaults.find(row => row.id === "ReplaceKokiriSword")?.default, moved);
    }
    assert.ok(flowDefaults(null, []).every(row => !row.default));
    assert.equal(fixesMadeFor(old, typed, {rando_letter:1}), null);
    assert.match(fixesMadeFor(old, typed, {rando_letter:2}) ?? "", /Kakariko/);
    assert.equal(fixesMadeFor({...old,fixes:["door_story","quest_steps"]}, typed, {rando_letter:2}), null);
    assert.match(fixesMadeFor(old, typed, {rando_castle_guards:0}) ?? "", /castle guard/);
    assert.match(fixesMadeFor(old, typed, {rando_sword_shield:0}) ?? "", /sword chest/);
  },

  "fix data: refused for a seed with other settings than it was made for": (_game, assert) => {
    const own = [{ target: "Banc/Market/X.bcett.byml.zs", placements: [{}, {}] }, { target: "RSDB/T.rstbl.byml.zs", rows: [{}] }];
    const { typed, added } = withLake({ ops: 3 }, own);
    const made = (cut: Record<string, number> | undefined, ops = 3) => withLake({ fixes: [], assets: {}, ops, ...(cut ? { cut } : {}) }, own).made;
    assert.equal(fixesMadeFor(made({ rando_open_door: 2, rando_quests: 0 }), typed, { rando_open_door: 2, rando_quests: 0 }), null);
    assert.equal(fixesMadeFor(null, typed, cutSettings()), null, "none made: the caller's own check says so");
    assert.match(fixesMadeFor(made({ rando_open_door: 1 }), typed, { rando_open_door: 2 }) ?? "", /made for other settings \(rando_open_door 1, now 2\)/,
      "a file made for Open Door of Time never serves a seed by the Song of Time");
    assert.match(fixesMadeFor(made(undefined), typed, cutSettings()) ?? "", /before they kept their settings/, "an older file");
    assert.match(fixesMadeFor(made({ rando_open_door: 2 }, 5), typed, { rando_open_door: 2 }) ?? "", new RegExp(`${3 + added} ops.*\\(${5 + added}\\)`), "the typed file of another run");
  },

  "sword: a press at the sword the game does not answer switches the age, with a seed in force (cut setting 2)": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const dump = (where: string) => (e: unknown) => {
        throw new Error(`${where}: ${e}; age ${game.state().age} map ${game.state().map} mode ${game.state().mode}; ` +
          game.logs.map((l) => l.text).filter((t) => /^(sword|time door|told)/.test(t)).join(" | ").slice(0, 3000));
      };
      const MAP = "TestMapA_Child";
      const file = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
      // (each chest's file as texts.test.ts's CHESTS give it: a const, as the testing types list no `file`)
      const chests = [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, file }];
      game.contentData({
        placements: { [MAP]: chests },
        maps: { [MAP]: "TestMapA" },
      });
      const pb = new PlanBuilder(5, "stamp", "test");
      pb.chest(file, "00000000000000a1", "Item_TestOne", "Item_TestOne");
      pb.fp = FP;
      const parts = toParts(pb.build());
      game.setSetting("seed", 5);
      game.setSetting("trust", true);
      const said = (start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
      await game.start();
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      game.enterMap(MAP);
      await game.waitFor(() => said("sword: a press").length > 0, 600).catch(dump("the pull's start"));
      assert.equal(said("sword: a press").length, 1, "the pull started once");
      assert.equal(said("time door: it opens").length, 1, "the door's watch started (setting 2)");
      // at the sword as adult; a press the game does not answer in a second: Longshot's age switch
      game.enterMap("Market_Adult_Field", { age: "adult" });
      game.setPlayer({ position: { x: PULL_SPOT.x, y: PULL_SPOT.y, z: PULL_SPOT.z } });
      await game.frames(10);
      assert.equal(said("sword: pressed").length, 0, "nothing before the press");
      // (game.press is a press the game reads; the sword pull reads what the player holds: input.setPad)
      const pressA = async () => {
        game.input.setPad({ buttons: { a: true } });
        await game.frames(3);
        game.input.setPad({ buttons: { a: false } });
      };
      await pressA();
      await game.waitFor(() => said("sword: pressed").length > 0 || said("sword: the age switch was refused").length > 0, 300).catch(dump("the press"));
      for (const l of said("sword:")) log.info(`[measure] ${l}`);
      let native = false;
      try {
        native = has("player.travelThroughTime" as never) && "travelThroughTime" in playerApi;
      } catch { /* unknown capability on older hosts */ }
      assert.match(said("sword: pressed")[0] ?? "", native
        ? /no answer from the game: requesting scene as adult/
        : /no answer from the game: child by Longshot's age switch/);
      assert.equal(said("sword: the age switch was refused").length, 0);
      // the switch's map load (the fake game's travel waits for the test's), then Link put back at the sword as child
      game.setState({ mode: "loading" });
      await game.frames(5);
      game.enterMap("Market_Child_Field", { age: "child" });
      if (native) {
        await game.frames(360);
        assert.equal(said("sword: Link put back").length, 0, "the scene handles arrival");
      } else {
        await game.waitFor(() => said("sword: Link put back").length > 0 || said("sword: Link not put back").length > 0, 900).catch(dump("the way back"));
        assert.match(said("sword: Link put back")[0] ?? "", /at the sword as child/);
      }
      // a press away from the sword does nothing
      const before = said("sword: pressed").length;
      game.setPlayer({ position: { x: PULL_SPOT.x + 10, y: PULL_SPOT.y, z: PULL_SPOT.z } });
      await game.frames(5);
      await pressA();
      await game.frames(120);
      assert.equal(said("sword: pressed").length, before, "away from the sword: no switch");
    },
  },

  "door by song: the setting, the flags a new game starts with, the look": (_game, assert) => {
    assert.equal(OWNER.rando_open_door, 2, "the owner's setting");
    assert.equal(CUT_OFF.rando_open_door, undefined, "no longer cut off");
    assert.equal(cutSettings().rando_open_door, 2);
    assert.ok(doorBySong(cutSettings()));
    assert.ok(!doorBySong({ rando_open_door: 1 }) && !doorBySong({ rando_open_door: 0 }));
    // OPEN_DOOR's flags: Open Door of Time alone (15124: a.open_door is rando_open_door 1)
    for (const f of DOOR_FLAGS) {
      assert.equal(startBools({ ...cutSettings(), rando_open_door: 2 })[f], undefined, `${f}: not with 2`);
      assert.equal(startBools({ ...cutSettings(), rando_open_door: 1 })[f], true, `${f}: with 1`);
      assert.equal(startBools({ ...cutSettings(), rando_open_door: 0 })[f], undefined, `${f}: not with 0`);
    }
    assert.ok(doorOpens(have({ Item_Melody_TimeSong: 1, Item_Ocarina_Fairy: 1 })));
    assert.ok(doorOpens(have({ Item_Melody_TimeSong: 1, Item_Ocarina_Time: 1 })));
    assert.ok(!doorOpens(have({ Item_Melody_TimeSong: 1 })), "no ocarina");
    assert.ok(!doorOpens(have({ Item_Ocarina_Time: 1 })), "no song");
    assert.ok(!doorOpens(() => null), "not known");
    const none = (): number | null => 0;
    assert.deepEqual(doorLook(false, none, "Market_Child_Field"), { set: [], take: false }, "shut: nothing");
    assert.deepEqual(doorLook(true, none, "Market_Child_Field"), { set: [...DOOR_FLAGS], take: true });
    assert.deepEqual(doorLook(true, () => 1, "HyruleField_Child"), { set: [], take: false }, "set already, not in the Market");
    assert.deepEqual(doorLook(true, (n) => (n === DOOR_FLAGS[0] ? null : 0), "Market_Adult_Field"), { set: [DOOR_FLAGS[1]], take: true },
      "a flag the list lacks is left alone");
  },

  "talon: moved or not, the line, the plan's part and its patches": async (_game, assert) => {
    assert.ok(!talonMoved(new Map()), "his gift not in the shuffle");
    assert.ok(!talonMoved(new Map([["talon_bottle", "Item_Bottle_Milk"]])), "his own milk");
    assert.ok(talonMoved(new Map([["talon_bottle", "Item_Hookshot"]])));
    assert.equal(talonLine(madeTalon("USen", "Talk_28"), "A {b} c"), `${TAGS}A {{b}} c`, "opening tags kept, the rest the words, braces doubled");
    const archives = talonArchives((p) => (p === "Mals/USen.Product.110.sarc.zs" || p === "Mals/EUen.Product.111.sarc.zs" ? 1 : null));
    assert.deepEqual([...archives], [["USen", "Mals/USen.Product.110.sarc.zs"], ["EUen", "Mals/EUen.Product.111.sarc.zs"]]);
    const asked: string[] = [];
    const reader = (language: string, label: string): Promise<string | null> => { asked.push(`${language} ${label}`); return Promise.resolve(madeTalon(language, label)); };
    const base = { v: 1 };
    const same = await withTalon(base, new Map([["talon_bottle", "Item_Bottle_Milk"]]), archives, reader);
    assert.equal(same.plan, base, "his milk: the plan as it was");
    assert.equal(asked.length, 0, "nothing read");
    const moved = await withTalon(base, new Map([["talon_bottle", "Item_Hookshot"]]), archives, reader);
    assert.deepEqual(moved.why, []);
    assert.equal(asked.length, TALON_LANGS.length * TALON_LINES.length, "two lines of each English archive");
    const patches = talonPatches(moved.plan);
    assert.equal(patches.length, 2);
    assert.equal(talonDeclarations(moved.plan), 2);
    for (const p of patches) {
      assert.equal(p.file, TALON_TEXT);
      assert.deepEqual(p.texts.map((t) => t.label), TALON_LINES.map(([l]) => l));
      assert.deepEqual(p.texts.map((t) => t.text), TALON_LINES.map(([, w]) => TAGS + w));
    }
    assert.deepEqual(talonWants(moved.plan).map(([l, label]) => `${l} ${label}`), ["USen Talk_09_2", "USen Talk_28", "EUen Talk_09_2", "EUen Talk_28"]);
    // a line not read: that archive left out, said
    const half = await withTalon(base, new Map([["talon_bottle", "Item_Hookshot"]]), archives,
      (language, label) => Promise.resolve(language === "EUen" && label === "Talk_28" ? null : madeTalon(language, label)));
    assert.equal(talonPatches(half.plan).length, 1);
    assert.deepEqual(half.why, ["EUen Talk_28: not read"]);
    const thrown = await withTalon(base, new Map([["talon_bottle", "Item_Hookshot"]]), new Map([["USen", "Mals/USen.Product.110.sarc.zs"]]),
      () => Promise.reject(new Error("refused")));
    assert.equal(talonPatches(thrown.plan).length, 0);
    assert.deepEqual(thrown.why, ["USen Talk_09_2: refused", "EUen: no archive"]);
  },

  "talon: a plan with his words goes through the restart settings and counts its declarations": (_game, assert) => {
    const pb = new PlanBuilder(7, "stamp", "test");
    pb.chest("Banc/TestMap/TestMap_Child_Dynamic.bcett.byml.zs", "00000000000000a1", "Item_TestOne", "Item_TestTwo");
    pb.gift("talon_bottle", "Item_TestOne");
    pb.fp = FP;
    const plan = pb.build();
    const tl = [["Mals/USen.Product.110.sarc.zs", "Talk_28", "{tag:1.0:0300}Bring ~00e9"]] as const;
    const withTl = { ...plan, tl } as Plan;
    assert.equal(declarations(withTl), declarations(plan) + 1);
    const back = fromParts(toParts(withTl)) as (Plan & { tl?: unknown }) | null;
    assert.deepEqual(back?.tl, tl, "kept through the parts");
    assert.equal(talonPatches(back!)[0].texts[0].text, "{tag:1.0:0300}Bring é", "ASCII in the plan, the character in the patch");
  },

  "talon: a stored seed's words declared as a texts patch an English archive, read back after the restart": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const MAP = "TestMapA_Child";
      const file = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
      // (each chest's file as texts.test.ts's CHESTS give it: a const, as the testing types list no `file`)
      const chests = [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, file },
        { id: "00000000000000a2", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestTwo" }, file }];
      game.contentData({
        placements: { [MAP]: chests },
        maps: { [MAP]: "TestMapA" },
        texts: { USen: { [TALON_TEXT]: Object.fromEntries(TALON_LINES.map(([l]) => [l, madeTalon("USen", l)])) } },
      });
      // (a stored plan of seed 5 with his words, as withTalon makes them: the content module declares it at the start)
      const pb = new PlanBuilder(5, "stamp", "test");
      pb.chest(file, "00000000000000a1", "Item_TestTwo", "Item_TestOne");
      pb.fp = FP;
      const tl = TALON_LINES.map(([label, words]) => ["Mals/USen.Product.110.sarc.zs", label, talonLine(madeTalon("USen", label), words)] as const);
      const parts = toParts({ ...pb.build(), tl } as Plan);
      game.setSetting("seed", 5);
      game.setSetting("trust", true);
      const said = (start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
      await game.start();
      // Set restart inputs after fresh() and before the first frame.
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      countedAsDeclared(game, assert);
      const outs = Object.entries(game.content?.outputs ?? {}).filter(([, o]) => typeof o !== "string") as [string, { file?: string; texts?: { label: string; text?: string }[] }][];
      const talon = outs.filter(([, o]) => o.file === TALON_TEXT && o.texts);
      log.info(`[measure] outputs: ${outs.map(([p]) => p).join(", ")}`);
      assert.equal(talon.length, 1, `one archive's patch (outputs: ${outs.map(([p]) => p).join(", ")}; ${game.logs.map((l) => l.text).filter((t) => t.startsWith("content")).join(" | ")}; problems ${(game.content?.problems ?? []).join("; ")})`);
      assert.deepEqual(talon[0][1].texts!.map((t) => [t.label, t.text]), TALON_LINES.map(([l, w]) => [l, TAGS + w]));
      game.enterMap(MAP);
      await game.waitFor(() => said("check talon:").some((t) => / of /.test(t)), 600);
      for (const l of said("check talon:")) log.info(`[measure] ${l}`);
      // (the fake RomFS has no archive of that name, so its read-back gives the made-up line: "0 of 2"; the game, 2 of 2)
      assert.match(said("check talon:").find((t) => / of /.test(t)) ?? "", /^check talon: \d of 2 lines as the seed says$/);
    },
  },
} satisfies Tests;
