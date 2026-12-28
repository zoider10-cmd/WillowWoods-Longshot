// Lake Hylia's two Hookshot targets, as the prepared files carry them and the entry reads them back after a restart
// (the research note of 2026-12-06; tools/make_fixes.py ring_patch, vine_plate). Made-up data only: no game data, and
// none of this PC's prepared files but in the last test, which reads what the content module itself declares.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import * as fc from "../src/fixcheck.ts";
import { Byml } from "../src/fixcheck.ts";
import { sarcFile } from "../src/mapfile.ts";
import { MOD_ID, NEW_PLACEMENT, encodeOptions, nextSeedDefaults, settingsStamp } from "../src/fixed.ts";
import { modWord } from "../src/race.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { arr, dict, f32, leByml, sarc, str } from "./lebyml.ts";
import MADE from "../data/fixes.json" with { type: "json" };
import TYPED from "../data/fixes_typed.json" with { type: "json" };

const PACK = "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs";
const SHAPE = "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml";
const RING_PATCH = { target: SHAPE, description: "Willow Woods: the Water Temple gate's ring takes the Hookshot's hit", ops: [
  { op: "set", path: "Cylinder/1/CenterA/Y", value: -0.7, type: "float" },
  { op: "set", path: "Cylinder/1/CenterB/Y", value: 0.7, type: "float" },
] };
type Lake = {
  RING?: { pack: string; target: string };
  ringFix?: (made: unknown, typed: unknown) => { pack: string; patch: typeof RING_PATCH } | null;
  keyOpsServed?: (file: Byml, patch: { ops: readonly { path: string; value: unknown }[] }) => boolean;
};
const lake = fc as unknown as Lake;
const cylinder = (half: number, radius: number) => dict({
  CenterA: dict({ X: f32(0), Y: f32(-half), Z: f32(0) }), CenterB: dict({ X: f32(0), Y: f32(half), Z: f32(0) }), Radius: f32(radius),
});
const shape = (front: number) => leByml(dict({ Cylinder: arr(cylinder(0.25, 0.38), cylinder(front, 0.52)), Name: str("Tgt") }));
const read = (u8: Uint8Array) => new Byml(u8.slice().buffer);
const without = <T extends object>(o: T, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const count = (typed: readonly unknown[]) => (typed as { placements?: unknown[]; rows?: unknown[] }[])
  .reduce((n, t) => n + (t.placements?.length ?? 0) + (t.rows?.length ?? 0), 0);

// ---- the vines of Lake Hylia's dead tree
const ADULT = "Banc/HyruleField/HyruleField_Adult_Dynamic.bcett.byml.zs", CHILD = "Banc/HyruleField/HyruleField_Child_Dynamic.bcett.byml.zs";
const CATCH = `FldObj_${modWord(MOD_ID)}_VineCatch`;
const VINE_DEF = {
  id: "VineCatch", from: "FldObj_AirWall_Hookshot",
  components: { Physics: {
    "ControllerSetPath/RigidBodyEntityNamePathAry/0/FilePath/EnableSubLayerHitMask": "Default",
    "ControllerSetPath/ShapeNamePathAry/0/FilePath/Box/0/MaterialPresets": ["Material_Grass_Vine", "Wall_StickHookshot"],
  } },
};
type Op = { op: string; hash: string; path?: string; value?: unknown; type?: string };
type Vine = {
  VINE?: typeof VINE_DEF;
  vineName?: (modId: string) => string;
  vineCatch?: (made: unknown, typed: unknown, modId: string) => { def: typeof VINE_DEF; name: string; plates: [string, string][] } | null;
  catchServed?: (component: unknown) => boolean;
  fixDeclarations?: (made: unknown, typed: unknown, s: Record<string, number | string>, patrols: number, modId?: string) => number;
};
const vines = fc as unknown as Vine;
const plateOps = (hash: string, name = CATCH): Op[] => [
  { op: "set", hash, path: "Gyaml", value: name, type: "string" },
  { op: "set", hash, path: "Presence/FlagName", value: "Always_Exp", type: "string" },
  { op: "set", hash, path: "Presence/IsNegation", value: false, type: "bool" },
];
const VINE_MADE = { actor: CATCH, from: "FldObj_AirWall_Hookshot", plates: { [ADULT]: "0x00000000000000a1", [CHILD]: "0x00000000000000c1" } };
const RING_MADE = { pack: PACK, target: SHAPE };
// Made-up prepared files: as tools/make_fixes.py writes them for the default settings, with the least a seed needs:
// the two Hyrule Field maps' ops, and the lake's two fixes or not.
const rules = (): Record<string, number | string> => nextSeedDefaults();
type Patch = { target: string; description?: string; placements?: Op[]; ops?: unknown[] };
const mapsWith = (ops: (hash: string) => Op[]): Patch[] => [
  { target: ADULT, description: "Willow Woods: map fixes", placements: [{ op: "remove", hash: "0x0000000000000009" }, ...ops("0x00000000000000a1")] },
  { target: CHILD, description: "Willow Woods: map fixes", placements: ops("0x00000000000000c1") }];
const madeWith = (typed: readonly unknown[], more: object = {}) => ({
  cut: { ...rules() }, fixes: ["deku_mouth", "door_story", "lake_ring", "lake_tree", "quest_steps", "well_door"],
  questFlow: true, shopFlow: true, guardFlow: true, gerudoFlow: true, swordFlow: true, typed: typed.length, ops: count(typed), ...more });
/** files with both fixes; `ops`: the plates' ops, to spoil (fixes.json's count of ops follows them) */
const whole = (ops: (hash: string) => Op[] = plateOps) => {
  const typed: Patch[] = [...mapsWith(ops), RING_PATCH];
  return { made: madeWith(typed, { ring: RING_MADE, vine: VINE_MADE }), typed };
};
/** files made before the two fixes: the plate taken out of its maps, no ring patch */
const stale = () => {
  const typed = mapsWith(hash => [{ op: "remove", hash }]);
  return { made: madeWith(typed), typed };
};
/** Another test's made-up files with the lake's two fixes and quest_steps added, which no seed is served without. */
export const withLake = <M extends { ops: number; fixes?: string[] }, T>(made: M, typed: readonly T[]) => {
  const lakes: Patch[] = [{ target: ADULT, placements: plateOps("0x00000000000000a1") }, { target: CHILD, placements: plateOps("0x00000000000000c1") }, RING_PATCH];
  return { made: { ...made, fixes: [...(made.fixes ?? []), "quest_steps"], ops: made.ops + count(lakes), ring: RING_MADE, vine: VINE_MADE }, typed: [...typed, ...lakes] as T[], added: count(lakes) };
};
const servedCatch = (hits: unknown, presets: unknown) => ({ ControllerSetPath: {
  RigidBodyEntityNamePathAry: [{ Name: "Body_0", FilePath: { EnableLayerHitMask: "Default", EnableSubLayerHitMask: hits, SubLayerEntity: "AirWall" } }],
  ShapeNamePathAry: [{ Name: "Body_0", FilePath: { Box: [{ MaterialPresets: presets }] } }] } });

export default {
  "The Water Temple gate's ring: the entry reads its deeper hit zone back from the served pack": {
    fake: true, run: async (_game, assert) => {
      assert.equal(typeof lake.keyOpsServed, "function", "the start-up check does not read the ring's hit zone back");
      const served = (front: number) => {
        const member = sarcFile(sarc({ "Other/File.bgyml": leByml(dict({ A: f32(1) })), [SHAPE]: shape(front) }), SHAPE);
        assert.ok(member, "the shape is found in its pack");
        return lake.keyOpsServed!(read(member!), RING_PATCH);
      };
      assert.equal(served(0.7), true, "as made: a float written from 0.7 reads back as 0.7");
      assert.equal(served(0.2113), false, "the game's own zone is not the fix");
      assert.equal(lake.keyOpsServed!(read(leByml(dict({ Cylinder: arr(cylinder(0.7, 0.52)) }))), RING_PATCH), false, "a shape without the cylinder the ops name");
    },
  },
  "Prepared files made before a quest's steps only went forward are refused for every seed": {
    fake: true, run: async (_game, assert) => {
      const { made, typed } = whole();
      for (const letter of [0, 1, 2]) {
        const s = { ...rules(), rando_letter: letter }, m = { ...made, cut: { ...made.cut, rando_letter: letter } };
        assert.equal(fc.fixesMadeFor(m, typed, s), null);
        assert.equal(fc.fixesMadeFor({ ...m, fixes: m.fixes.filter(f => f !== "quest_steps") }, typed, s),
          fc.older("its comfort patches are incomplete"), "the Bolero's lesson can be lost, and nothing says so");
      }
      assert.ok(fc.fixesMadeFor({ ...made, fixes: undefined }, typed, rules()), "no list of fixes at all");
    },
  },
  "The Water Temple gate's ring: prepared files name its pack and its patch, and files without it are refused": {
    fake: true, run: async (_game, assert) => {
      assert.equal(typeof lake.ringFix, "function", "the entry knows of no ring fix in the prepared files");
      assert.deepEqual(lake.RING, RING_MADE);
      const { made, typed } = whole();
      assert.equal(fc.fixesMadeFor(made, typed, rules()), null);
      assert.deepEqual(lake.ringFix!(made, typed), { pack: PACK, patch: RING_PATCH });
      // (files made before the fix: without it the Water Temple is shut in every seed, so they are another version's)
      const before = stale();
      assert.match(fc.fixesMadeFor(before.made, before.typed, rules()) ?? "", /ring/, "files made before the fix are served as if whole");
      assert.equal(lake.ringFix!(before.made, before.typed), null);
      const maps = typed.filter(t => t.target !== SHAPE);
      const cases: [string, unknown, unknown][] = [
        ["the patch gone from the typed file", made, maps],
        ["the patch there, fixes.json not naming it", without(made, "ring"), typed],
        ["another pack", { ...made, ring: { pack: "Pack/Actor/Other.pack.zs", target: SHAPE } }, typed],
        ["one op", made, [...maps, { ...RING_PATCH, ops: RING_PATCH.ops.slice(0, 1) }]],
        ["a wider zone too", made, [...maps, { ...RING_PATCH, ops: [...RING_PATCH.ops, { op: "set", path: "Cylinder/1/Radius", value: 1, type: "float" }] }]],
        ["another depth", made, [...maps, { ...RING_PATCH, ops: RING_PATCH.ops.map(op => ({ ...op, value: op.value * 2 })) }]],
        ["twice", made, [...typed, RING_PATCH]],
      ];
      for (const [why, m, t] of cases) {
        assert.match(fc.fixesMadeFor(m, t, rules()) ?? "", /ring/, why);
        assert.equal(lake.ringFix!(m, t), null, why);
      }
    },
  },
  "The Water Temple gate's ring: its patch is declared whatever the seed's settings": {
    fake: true, run: async (_game, assert) => {
      const { made, typed } = whole();
      const changes: Record<string, number>[] = [{}, { rando_open_door: 1 }, { rando_skulltulas_day: 0 }, { rando_soil_bottle: 0 }, { rando_fast_push: 0 }, { rando_archery_wins: 0 }];
      for (const change of changes) {
        const s: Record<string, number | string> = { ...rules(), ...change };
        const served = fc.doorMaps({ ...made, cut: { ...s } }, typed, s) as { target: string }[];
        assert.deepEqual(served.filter(t => t.target === SHAPE), [RING_PATCH], JSON.stringify(change));
        assert.deepEqual(served.filter(t => t.target !== SHAPE), typed.filter(t => t.target !== SHAPE), JSON.stringify(change));
      }
    },
  },
  "The vines of Lake Hylia's dead tree: the catch is an actor of this mod's own, a copy of the game's plate, solid for Link and of Grass/Vine": {
    fake: true, run: async (_game, assert) => {
      assert.deepEqual(vines.VINE, VINE_DEF, "the content module has no catch to declare: the Hookshot's tip comes back from the vines");
      assert.equal(vines.vineName!(MOD_ID), CATCH, "the name Longshot's actor() gives it: the copied actor's first part, the mod's word, the id");
      assert.equal(vines.catchServed!(servedCatch("Default", ["Material_Grass_Vine", "Wall_StickHookshot"])), true);
      assert.equal(vines.catchServed!(servedCatch("HitOnlyHookshot", ["Material_Grass_Vine", "Wall_StickHookshot"])), false, "only the Hookshot's tip hits it: Link drops and hangs under the vines");
      assert.equal(vines.catchServed!(servedCatch("Default", ["Material_AirWall_All"])), false, "the game's own box: nothing to stick to or hold");
      assert.equal(vines.catchServed!(servedCatch("Default", ["Material_Grass_Vine"])), false);
      assert.equal(vines.catchServed!(null), false);
      assert.equal(vines.catchServed!({ ControllerSetPath: "Work/Phive/ControllerSetParam/X.gyml" }), false, "a file's name where its values should be");
    },
  },
  "The vines of Lake Hylia's dead tree: prepared files name the catch and its two plates, and files without it are refused": {
    fake: true, run: async (_game, assert) => {
      assert.equal(typeof vines.vineCatch, "function", "the entry and the content module know of no catch in the prepared files");
      const { made, typed } = whole();
      assert.equal(fc.fixesMadeFor(made, typed, rules()), null);
      assert.deepEqual(vines.vineCatch!(made, typed, MOD_ID), { def: VINE_DEF, name: CATCH, plates: [[ADULT, "0x00000000000000a1"], [CHILD, "0x00000000000000c1"]] });
      assert.equal(vines.vineCatch!(made, fc.doorMaps(made, typed, rules()), MOD_ID)?.plates.length, 2, "as the content module and the entry read it, the settings applied");
      const refused = (why: string, m: unknown, t: unknown) => {
        assert.match(fc.fixesMadeFor(m, t, rules()) ?? "", /vine catch/, why);
        assert.equal(vines.vineCatch!(m, t, MOD_ID), null, why);
      };
      const spoiled = (ops: (hash: string) => Op[]) => { const w = whole(ops); return [w.made, w.typed] as const; };
      // (files made before the catch, the plate taken out: the Hookshot never reaches the tree's top, which the logic counts on)
      const before = [...stale().typed, RING_PATCH];
      refused("files made before the catch are served as if whole", madeWith(before, { ring: RING_MADE }), before);
      refused("the maps name a catch fixes.json does not", without(made, "vine"), typed);
      refused("made for a mod of another id", ...spoiled(h => plateOps(h, "FldObj_M00000000_VineCatch")));
      refused("a plate that would still wait for the Water Temple's room", ...spoiled(h => plateOps(h).slice(0, 2)));
      refused("a plate negated: an always-true formula would hide it", ...spoiled(h => plateOps(h).map(op => op.path === "Presence/IsNegation" ? { ...op, value: true } : op)));
      refused("the plate also taken out", ...spoiled(h => [...plateOps(h), { op: "remove", hash: h }]));
      refused("another placement made the catch too", ...spoiled(h => [...plateOps(h), { op: "set", hash: "0x00000000000000ff", path: "Gyaml", value: CATCH }]));
      refused("a copy of another actor", { ...made, vine: { ...VINE_MADE, from: "FldObj_AirWall_All" } }, typed);
    },
  },
  "The vines of Lake Hylia's dead tree: the catch's actor is counted among the declarations, by the entry and the content module alike": {
    fake: true, run: async (_game, assert) => {
      assert.equal(typeof vines.fixDeclarations, "function", "the entry counts no actor for the catch: at the limit the content module alone would drop the hints' texts");
      const { made, typed } = whole(), s = rules();
      const served = fc.doorMaps(made, typed, s) as unknown[];
      const flags = Number(!!fc.nightFiles(made, s)) + Number(!!fc.swordPatch(made, s)) + Number(!!s.rando_magic);
      // (each typed patch one, the patrols, the settings' own, and one for the catch's actor)
      assert.equal(vines.fixDeclarations!(made, served, s, 2), 2 + served.length + flags + 1);
      assert.equal(vines.fixDeclarations!({ ...made, triforceAlias: true }, served, s, 0), served.length + flags + 2, "Triforce Hunt's alias, every start");
      assert.equal(vines.fixDeclarations!({ ...made, triforceAlias: true, eponaAlias: true }, served, s, 0), served.length + flags + 3, "and Epona's, every start");
      assert.equal(vines.fixDeclarations!(made, served, s, 0, "another/mod"), served.length + flags, "no catch declared (another mod's id): none counted");
      assert.equal(vines.fixDeclarations!(null, null, s, 3), 3 + Number(!!s.rando_magic), "no prepared files");
    },
  },
  "The vines of Lake Hylia's dead tree: a seed declares the catch, one actor, and no seed declares none": {
    fake: true, run: async (game, assert) => {
      type Decl = { kind: string; def: Record<string, unknown> };
      const actors = () => ((game.content?.plan as { decls: Decl[] } | undefined)?.decls ?? []).filter(d => d.kind === "actor");
      await game.start();
      assert.equal(game.content?.error ?? null, null);
      assert.deepEqual(actors(), [], "no seed: nothing of the game's changes");
      const s = rules();
      const pb = new PlanBuilder(7123, settingsStamp(s), "vine catch");
      pb.pl = NEW_PLACEMENT;
      pb.fp = FP;
      pb.options = encodeOptions(s);
      pb.chest("Banc/Test/Test_Child_Dynamic.bcett.byml.zs", "0000000000000001", "Item_Rupee_Green", "Item_Sword_Kokiri");
      const parts = toParts(pb.build());
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k] ?? "");
      await game.frames(1);
      assert.equal(game.content?.error ?? null, null);
      // (the content module declares from this PC's prepared files, tools/make_fixes.py's: none on a PC that made none)
      if (!MADE || !TYPED) { log.info("[skip] no data/fixes.json on this PC (tools/make_fixes.py): the content module declares no seed"); return; }
      const decls = (game.content?.plan as { decls: Decl[] }).decls;
      assert.equal(decls.filter(d => d.kind === "patch" && JSON.stringify(d).includes("Willow Woods: the chests of Test_Child_Dynamic")).length, 1, "the seed is declared: its chest, one patch of its map (" + game.logs.filter(l => l.text.startsWith("content:")).map(l => l.text).join(" | ") + ")");
      assert.deepEqual(actors().map(d => d.def), [VINE_DEF], "one actor: the catch the prepared maps place");
    },
  },
} satisfies Tests;
