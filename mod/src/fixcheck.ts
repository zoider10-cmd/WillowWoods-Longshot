// Step 6's read-backs (the entry's check after a restart): a served map file's placement values by hash (a BYML read,
// for what read.placements does not give: a placement's Presence), and an asset patch's served file against what
// tools/make_fixes.py made (its length and FNV-1a 32, data/fixes.json). Pure: entry and tests.

import { MOD_ID } from "./fixed.ts";
import { RACE_ON } from "./race.ts";

type Node = { t: number; v: number; at: number };

/** The placements of a map file read between two looks at the clock: some 0.15 ms of them on one PC. */
export const PLACED_STEP = 32;

/** A little-endian BYML (version 2-7) read lazily: its root, and a node's dictionary keys and array items. */
export class Byml {
  private readonly d: DataView;
  // (each text read as it is asked for: Hyrule Field's 1,469 were 8 ms of the frame that opened the file, bug 791)
  private readonly keys: (i: number) => string;
  private readonly strings: (i: number) => string;
  readonly root: Node;
  constructor(buf: ArrayBuffer) {
    this.d = new DataView(buf);
    const b = new Uint8Array(buf);
    if (b[0] !== 0x59 || b[1] !== 0x42) throw new Error("not a little-endian BYML");
    this.keys = this.table(this.u32(4));
    this.strings = this.table(this.u32(8));
    const r = this.u32(12);
    this.root = { t: b[r], v: r, at: r };
  }
  private u32(at: number): number { return this.d.getUint32(at, true); }
  /** a text of the table at `at` by its index, read once (past the table: undefined, as an array's) */
  private table(at: number): (i: number) => string {
    const n = at ? this.u32(at) >>> 8 : 0, had = new Map<number, string>();
    return (i) => {
      let s = had.get(i);
      if (s === undefined && i < n) {
        s = "";
        let p = at + this.u32(at + 4 + 4 * i);
        while (this.d.getUint8(p)) s += String.fromCharCode(this.d.getUint8(p++));
        had.set(i, s);
      }
      return s as string;
    };
  }
  /** a dictionary's key -> node */
  dict(n: Node): Map<string, Node> {
    if (n.t !== 0xc1) throw new Error("not a dictionary");
    const out = new Map<string, Node>(), count = this.u32(n.v) >>> 8;
    for (let i = 0; i < count; i++) {
      const e = n.v + 4 + 8 * i, w = this.u32(e);
      const t = w >>> 24, v = this.u32(e + 4);
      out.set(this.keys(w & 0xffffff), { t, v, at: e + 4 });
    }
    return out;
  }
  /** an array's nodes */
  array(n: Node): Node[] {
    if (n.t !== 0xc0) throw new Error("not an array");
    const count = this.u32(n.v) >>> 8, vals = n.v + 4 + ((count + 3) & ~3), out: Node[] = [];
    for (let i = 0; i < count; i++) out.push({ t: this.d.getUint8(n.v + 4 + i), v: this.u32(vals + 4 * i), at: vals + 4 * i });
    return out;
  }
  /** a leaf's value: a string, a bool, a number; a 64-bit one as 16 hex digits */
  value(n: Node): string | number | boolean {
    switch (n.t) {
      case 0xa0: return this.strings(n.v);
      case 0xd0: return n.v !== 0;
      case 0xd1: return n.v | 0;
      case 0xd2: return this.d.getFloat32(n.at, true);
      case 0xd3: return n.v;
      case 0xd4: case 0xd5:
        return this.u32(n.v + 4).toString(16).padStart(8, "0") + this.u32(n.v).toString(16).padStart(8, "0");
      default: throw new Error(`a BYML node of type ${n.t.toString(16)}`);
    }
  }
  /** a node's child by a patch op's path ("Presence/FlagName", "Translate/1"), or null */
  at(n: Node, path: string): Node | null {
    let cur: Node | null = n;
    for (const part of path.split("/")) {
      if (!cur) return null;
      if (cur.t === 0xc1) cur = this.dict(cur).get(part) ?? null;
      else if (cur.t === 0xc0) cur = this.array(cur)[Number(part)] ?? null;
      else return null;
    }
    return cur;
  }
  /** the map file's placements by their Hash (16 hex digits) */
  placements(): Map<string, Node> {
    const steps = this.placementSteps();
    for (let r = steps.next(); ; r = steps.next()) if (r.done) return r.value;
  }
  /** The same over frames: `step()` is awaited every PLACED_STEP placements. In one go Hyrule Field's 4,184 took 20 ms of
   *  a frame on one PC, and on a slower one the start's check was cut there at Longshot's 50 ms (bug 791). */
  async placementsSliced(step: () => Promise<void>): Promise<Map<string, Node>> {
    const steps = this.placementSteps();
    for (let r = steps.next(); ; r = steps.next()) {
      if (r.done) return r.value;
      await step();
    }
  }
  private *placementSteps(): Generator<void, Map<string, Node>, void> {
    const out = new Map<string, Node>();
    const actors = this.dict(this.root).get("Actors");
    if (!actors) return out;
    let n = 0;
    for (const a of this.array(actors)) {
      const h = this.dict(a).get("Hash");
      if (h) out.set(String(this.value(h)), a);
      if (++n % PLACED_STEP === 0) yield;
    }
    return out;
  }
}

/** A value read back against an op's: floats within 1/1000 of a unit (a float32 written from a JSON number). */
export function same(got: unknown, want: unknown): boolean {
  if (typeof got === "number" && typeof want === "number") return Math.abs(got - want) <= 1e-3 * Math.max(1, Math.abs(want));
  return got === want;
}

/** The ring over the Water Temple's gate (tools/make_fixes.py ring_patch): the pack the game reads it from, and the
 *  file inside it whose two numbers the fix sets, the hit zone's front cylinder's ends. The Hookshot's tip is stopped
 *  by the ring's body before its hit counts in the game's own thin zone; the zone made RING_HALF deep each way, the
 *  same radius, and one shot opens the gate (seen in the game 2026-12-06, the older Longshot mod). */
export const RING = {
  pack: "Pack/Actor/Obj_LakeHrl_SwitchHit_A_01.pack.zs",
  target: "Phive/ShapeParam/Obj_LakeHrl_SwitchHit_A_01__Tgt.phive__ShapeParam.bgyml",
} as const;
const RING_HALF = 0.7;
type KeyOp = { op: string; path: string; value: unknown; type?: string };
type KeyPatch = { target: string; description?: string; ops: KeyOp[] };

/** Why the prepared files' ring fix cannot be served, or null: data/fixes.json names the ring's pack and the typed
 *  file holds its one patch, the two ends of one cylinder set RING_HALF from its middle and nothing else. Files with
 *  none at all were made before the fix: refused too. */
function ringProblem(made: unknown, typed: unknown): string | null {
  const ring = (made as { ring?: { pack?: unknown; target?: unknown } } | null)?.ring;
  const patches = Array.isArray(typed) ? (typed as Partial<KeyPatch>[]).filter(t => t?.target === RING.target) : [];
  // (files made before the fix: the ring takes no Hookshot hit, and the Water Temple is shut in every seed)
  if (ring === undefined && !patches.length) return "it has no Water Temple ring fix";
  const ops = patches[0]?.ops;
  const fine = !!ring && ring.pack === RING.pack && ring.target === RING.target && patches.length === 1 &&
    Array.isArray(ops) && ops.length === 2 && ops.every(op => op?.op === "set" && typeof op.path === "string") &&
    /^Cylinder\/\d+\/CenterA\/Y$/.test(ops[0].path) && ops[1].path === ops[0].path.replace("CenterA", "CenterB") &&
    ops[0].value === -RING_HALF && ops[1].value === RING_HALF;
  return fine ? null : "its Water Temple ring fix is incomplete";
}

/** The prepared files' ring fix: the pack to read back and its patch (declared with the other typed fixes); null when
 *  they have none. */
export function ringFix(made: unknown, typed: unknown): { pack: string; patch: KeyPatch } | null {
  if (ringProblem(made, typed) !== null || !Array.isArray(typed)) return null;
  const patch = (typed as KeyPatch[]).find(t => t?.target === RING.target);
  return patch ? { pack: RING.pack, patch } : null;
}

/** A served parameter file against a key patch's `set` ops: each path there, with the op's value. */
export function keyOpsServed(file: Byml, patch: { readonly ops: readonly { readonly path: string; readonly value: unknown }[] }): boolean {
  return patch.ops.length > 0 && patch.ops.every(op => {
    const node = file.at(file.root, op.path);
    if (!node) return false;
    try { return same(file.value(node), op.value); } catch { return false; }
  });
}

/** The catch over the vines of Lake Hylia's dead tree (tools/make_fixes.py VINE_PACK has what was seen in the game):
 *  an actor of this mod's own, Longshot's copy of the game's Hookshot plate with two values of its physics changed in
 *  the copy's own files: its body hit by everything a wall is (the plate's is hit by the Hookshot's tip alone; "Default"
 *  is the game's own name for the mask, 13 of its bodies say it), so Link holds on where the Hookshot brings him; and
 *  its box of the game's climbable ivy's material, which the Hookshot sticks to. The game's plate itself, placed 23
 *  times elsewhere, stays what it is. The maps' typed ops place it: the plate at the tree made this actor, always there. */
export const VINE = {
  id: "VineCatch",
  from: "FldObj_AirWall_Hookshot",
  components: { Physics: {
    "ControllerSetPath/RigidBodyEntityNamePathAry/0/FilePath/EnableSubLayerHitMask": "Default",
    "ControllerSetPath/ShapeNamePathAry/0/FilePath/Box/0/MaterialPresets": ["Material_Grass_Vine", "Wall_StickHookshot"],
  } },
} as const;

/** The catch's game name, as Longshot's actor() makes it: the copied actor's first part, the mod's word (M and the
 *  FNV-1a 32 of its id), the id. The maps' ops are made with it before the game ever runs (tools/make_fixes.py vine_name). */
export function vineName(modId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < modId.length; i++) h = Math.imul(h ^ modId.charCodeAt(i), 0x01000193) >>> 0;
  return `${VINE.from.split("_")[0]}_M${h.toString(16).padStart(8, "0")}_${VINE.id}`;
}
type PlateOp = { op?: string; hash?: string; path?: string; value?: unknown };

/** Why the prepared files' vine catch cannot be served, or null: data/fixes.json names the catch as this mod's
 *  actor() will name it, and for each plate it lists the typed file has three ops by its hash: its actor the catch,
 *  its Presence a formula's, not negated; and no other placement is made the catch. Files with none at all were made
 *  before it (the plate taken out): refused too. */
function vineProblem(made: unknown, typed: unknown, modId: string): string | null {
  const vine = (made as { vine?: { actor?: unknown; from?: unknown; plates?: unknown } } | null)?.vine;
  const list = Array.isArray(typed) ? typed as { target?: string; placements?: PlateOp[] }[] : [];
  const named = list.flatMap(t => (t?.placements ?? []).filter(op => op?.path === "Gyaml" && typeof op.value === "string" && op.value.endsWith("_" + VINE.id)));
  // (files made before the catch: the Hookshot never reaches the dead tree's top, which the logic counts on)
  if (vine === undefined && !named.length) return "it has no Lake Hylia vine catch";
  const bad = "its Lake Hylia vine catch is incomplete", name = vineName(modId);
  if (!vine || vine.actor !== name || vine.from !== VINE.from || !vine.plates || typeof vine.plates !== "object") return bad;
  const plates = Object.entries(vine.plates as Record<string, unknown>);
  if (!plates.length || named.length !== plates.length) return bad;
  for (const [target, hash] of plates) {
    const ops = list.filter(t => t?.target === target).flatMap(t => t.placements ?? []).filter(op => op?.hash === hash);
    const by = new Map(ops.map(op => [op.path, op.value]));
    if (typeof hash !== "string" || ops.length !== 3 || by.size !== 3 || ops.some(op => op.op !== "set") || by.get("Gyaml") !== name ||
        by.get("Presence/IsNegation") !== false || typeof by.get("Presence/FlagName") !== "string" || !by.get("Presence/FlagName")) return bad;
  }
  return null;
}

/** The prepared files' vine catch: the actor the content module declares (VINE), the game name the maps' ops give its
 *  plates, and the plates (map file, placement hash); null when they have none. */
export function vineCatch(made: unknown, typed: unknown, modId: string): { def: typeof VINE; name: string; plates: [string, string][] } | null {
  const vine = (made as { vine?: { plates?: Record<string, string> } } | null)?.vine;
  if (!vine || vineProblem(made, typed, modId) !== null) return null;
  return { def: VINE, name: vineName(modId), plates: Object.entries(vine.plates ?? {}) };
}

/** How many declarations the fixes cost the content module beside the seed's own (Longshot takes 1,024 a mod): each
 *  typed patch of the files as served (`typed`: doorMaps' result), the guards' patrols, the settings' own patches,
 *  Triforce Hunt's alias and Epona's, and the vine catch's actor. The content module (its budget for the hints' texts) and the
 *  entry (whether a seed fits at all) both count here, so they cannot disagree at the limit. */
export function fixDeclarations(made: unknown, typed: unknown, s: Readonly<Record<string, number | string>>, patrols: number, modId: string = MOD_ID): number {
  return patrols + (Array.isArray(typed) ? typed.length : 0) + Number(!!vineCatch(made, typed, modId)) +
    Number((made as { triforceAlias?: boolean } | null)?.triforceAlias === true) +
    Number((made as { eponaAlias?: boolean } | null)?.eponaAlias === true) +
    Number(!!nightFiles(made, s)) + Number(!!swordPatch(made, s)) + Number(!!s.rando_magic);
}

/** The catch's physics as the game is served it (read.component of the mod's own actor: each file a value names in
 *  its place) against VINE's two values. */
export function catchServed(component: unknown): boolean {
  return Object.entries(VINE.components.Physics).every(([path, want]) => {
    let at: unknown = component;
    for (const part of path.split("/")) {
      if (!at || typeof at !== "object") return false;
      at = (at as Record<string, unknown>)[part];
    }
    return JSON.stringify(at) === JSON.stringify(want);
  });
}

/** FNV-1a 32 over bytes [from, to) of `b`, going on from `h` (0x811c9dc5 to start): spread over frames by the caller. */
export function fnvPart(h: number, b: Uint8Array, from: number, to: number): number {
  for (let i = from; i < to; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h;
}
export const FNV_START = 0x811c9dc5;

type Move = { op: string; hash: string; path: string; value: number };
type MapFix = { target: string; placements?: Move[]; description?: string };
export function replacesSword(chests: readonly {own:string; item:string}[]) {
  return chests.some(c => c.own === "Item_Sword_Kokiri" && c.item !== c.own);
}
export const FLOW_FLAGS = {
  ReplaceKokiriSword: "rando_sword_shield",
  ShuffleQuests: "rando_quests",
  ShuffleShops: "rando_shops",
  CastleGuards: "rando_castle_guards", GerudoGuards: "rando_gerudo_guards",
  SkipOpening: "rando_skip_intro", AnyFish: "rando_any_fish",
  FastSkullKid: "rando_skull_kid_fast", ArcheryWins: "rando_archery_wins",
  // (bug 855: no shop keeps a shield or tunic of its own: the Kokiri shop's shield goes with the shield, the others with every shelf)
  SellDekuShield: "rando_sword_shield", SellEveryShelf: "rando_shop_shelves",
};
// No active seed means the original events. A shuffled sword can still
// land in its original chest, so inspect the replacement itself.
export function flowDefaults(rules: Readonly<Record<string, number | string>> | null,
                             chests: readonly {own:string; item:string}[]) {
  return Object.entries(FLOW_FLAGS).map(([id,key]) => ({
    id, kind:"bool" as const,
    default: !!rules && (id === "ReplaceKokiriSword" ? replacesSword(chests) : !!rules[key]),
  }));
}
const switchable: string[] = [...Object.values(FLOW_FLAGS), "rando_fast_push"];
type Comfort = { push: (MapFix & { ops: unknown[] })[]; bowling: string };
type NightPatch = {target:string; ops:{path:string; value:string}[]};
type Night = { pack:string; ai:string; utilityHash:number; from:string; to:string; logicHash:number;
  maps:NightPatch[]; select:NightPatch };
const soilShortcut = (op: {op:string; path:string; value:unknown}) =>
  op.op === "set" && op.path === "Presence/FlagName" && op.value === "IsGet.Item_Bottle";
const nocturnal = "Dynamic/Enemy_Skulltula_Gold_Nocturnal";
export const SWORD_TABLE = "UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml";
const masterRow = "EquipmentArray/1/Actor/0", kokiriRow = "EquipmentArray/2/Actor/0";

/** Restore only the two permissions changed by the prepared asset. Leave the Letter slot intact. */
export function swordPatch(made: unknown, settings: Readonly<Record<string, number | string>>) {
  const data = made as { cut?: Record<string, number>; fixes?: string[]; assets?: Record<string, number[]> } | null;
  if (settings.rando_ageless !== 0 || data?.cut?.rando_ageless !== 1 ||
      !Array.isArray(data.fixes) || !data.fixes.includes("pouch") || !data.assets?.[SWORD_TABLE]) return;
  return { target: SWORD_TABLE, description: "Willow Woods: age-specific swords", ops: [
    { op: "set" as const, path: masterRow + "/IsUsableChild", value: false },
    { op: "set" as const, path: kokiriRow + "/IsUsableAdult", value: false },
  ] };
}

export function restrictedSwordsServed(table: Byml): boolean {
  const read = (path: string) => {
    const node = table.at(table.root, path);
    return node && table.value(node);
  };
  return read(masterRow + "/ActorShort") === "Weapon_Sword_Master" &&
    read(masterRow + "/IsUsableAdult") === true && read(masterRow + "/IsUsableChild") === false &&
    read(kokiriRow + "/ActorShort") === "Weapon_Sword_Kokiri" &&
    read(kokiriRow + "/IsUsableAdult") === false && read(kokiriRow + "/IsUsableChild") === true &&
    read("ItemArray/23/Actor/0/ActorShort") === "Item_ZeldaLetter";
}

export function nightFiles(made: unknown, settings: Readonly<Record<string, number | string>>) {
  return settings.rando_skulltulas_day === 0 ? (made as {night?:Night} | null)?.night : undefined;
}
export function checkNightPaths(file: Byml, patch: NightPatch): boolean {
  return patch.ops.every(op => {
    const node = file.at(file.root, op.path);
    return node && file.value(node) === op.value;
  });
}
// The alias restores the original logic. The actor must still be nocturnal
// even if another patch also edits this map. `actors`: the file's placements, when they are read already (over frames).
export function checkNightMap(file: Byml, patch: NightPatch, original: unknown, actors?: ReadonlyMap<string, Node>): boolean {
  if (!checkNightPaths(file, patch) || !Array.isArray(original)) return false;
  const edits: Move[] = original.flatMap(item => item.target === patch.target
    ? (item.placements ?? []).filter((op: Move) => op.path === nocturnal) : []);
  if (!edits.length || edits.length !== patch.ops.length) return false;
  const placed = actors ?? file.placements();
  return edits.every(op => {
    const actor = placed.get(op.hash.replace(/^0x/, "").padStart(16, "0"));
    const flag = actor && file.at(actor, nocturnal);
    return !!flag && file.value(flag) === true;
  });
}
/** The rows of the analyzed table the late gifts' talks need (tools/make_fixes.py LATE_ROWS): their flows are served with
 *  every set that names quest_order, and before nightly 1900 the game never opens a talk whose row is short. */
export const LATE_ROWS: readonly string[] = ["Npc_Goron_DaruniaJr_Adult_DC0_TT", "Npc_Goron_DaruniaJr_Adult_C1C2C3C4C5_TTTTT",
  "Npc_Zora_KingZora_adult_D_T"];
type Row = { op: string; key: string; path?: string; set?: Record<string, unknown> };
type RowFix = { target: string; description?: string; rows: Row[] };

/** Table rows with the bowling ending's (comfort.bowling) for a game whose bowling is its own: the list of flow files
 *  alone, not the prize's music. Its flow keeps both endings behind a flag, and the game asks the list for both. */
const ownBowling = (rows: readonly Row[], bowling: string): Row[] => rows.flatMap(op =>
  op.key !== bowling ? [op] : op.set?.SubFlowList ? [{ op: "set", key: op.key, path: "SubFlowList", value: op.set.SubFlowList }] : []);

/** Epona's Song's flow is an asset patch, served at every start, and gives an adult without a horse Epona and ends her
 *  quest, but not on Ingo's paid ride or in his race (tools/qol_fixes.py epona_song). [our first step of a way, the game's
 *  own step it stands before]: with no seed in force a check of the flag always set leads past each, and the song is the
 *  game's own (tools/check_no_seed.py). */
export const EPONA_SONG = "Event/EventFlow/Dm_SY_Ocarina_EponaSong.bfevfl.zs";
export const EPONA_OWN: readonly (readonly [string, string])[] = [["WillowEpona3", "Event23"], ["WillowEpona2", "Event5"]];

/** What to declare with no seed in force, for the game to be its own while our asset patches are served: the table rows'
 *  lists of flow files alone (the changed flows can reach more than the game's rows list, tools/check_sub_flows.py), and
 *  Epona's Song led past our steps. */
export function noSeedPatches(made: unknown, typed: unknown): { target: string; description?: string }[] {
  const data = made as DoorData & { assets?: Record<string, unknown> } | null, bowling = data?.comfort?.bowling ?? "";
  const rows = (Array.isArray(typed) ? typed as RowFix[] : []).filter(t => t.rows)
    .map(t => ({ ...t, rows: ownBowling(t.rows, bowling).filter(op => op.op === "set" && op.path === "SubFlowList") })).filter(t => t.rows.length);
  const song = { target: EPONA_SONG, description: "Willow Woods: Epona's Song as the game has it, with no seed",
    flow: EPONA_OWN.map(([before, then], i) => ({ op: "branch", id: "OwnHorse" + i, before, then, flag: ":" + RACE_ON })) };
  return data?.assets?.[EPONA_SONG] ? [...rows, song] : rows;
}
type DoorData = { night?:Night; comfort?: Comfort; cut?: Record<string, number>; doors?: Record<string, {song: Move[]; open: Move[]}> };
const sameMove = (a: Move, b: Move) => a.hash === b.hash && a.path === b.path && a.op === b.op && a.value === b.value;

// The generated base has Sheik moved aside. Keep unrelated Market edits,
// including the Bombchu shop. Never edit the shared JSON module in place.
export function doorMaps<T>(made: unknown, typed: T, s: Readonly<Record<string, number | string>>): T {
  const data = made as DoorData | null, mode = Number(s.rando_open_door);
  if (!Array.isArray(typed) || !data || fixesMadeFor(made, typed, s)) return typed;
  const result: MapFix[] = [];
  const night = nightFiles(made, s);
  for (const item of typed) {
    if ((night || s.rando_soil_bottle === 0) && item.placements) {
      const placements = item.placements.filter((op: Move) =>
        !(night && op.path === nocturnal) && !(s.rando_soil_bottle === 0 && soilShortcut(op)));
      if (placements.length) result.push({...item, placements});
    } else if (data.comfort && !s.rando_archery_wins && item.rows) {
      const rows = ownBowling(item.rows, data.comfort.bowling);
      if (rows.length) result.push({ ...item, rows });
    } else result.push(item);
  }
  if (night) result.push(night.select, ...night.maps);
  if (data.comfort && s.rando_fast_push) result.push(...data.comfort.push);
  if (!data.doors || mode !== 1) return result as T;
  for (const [target, edits] of Object.entries(data.doors)) {
    const i = result.findIndex(t => t.target === target);
    const base = result[i] ?? { target, description: "Willow Woods: Door of Time" };
    const placements = (base.placements ?? []).filter(op => !edits.song.some(e => sameMove(e, op)));
    placements.push(...edits.open);
    if (i >= 0) result.splice(i, 1);
    if (placements.length) result.push({ ...base, placements });
  }
  return result as T;
}

/** Why fixesMadeFor refuses: the mod's data/ files on this PC are not this version's. The first version ships one set of
 *  prepared files, made with fixed.ts's BUILT and PINNED, that serves every setting a player can choose; a refusal is
 *  only ever files left by another version of Willow Woods (a file served by another mod or another game version is told
 *  by the asset checks after a restart, src/fixassets.ts). */
export function older(what: string): string {
  return `Willow Woods' prepared files on this PC are from another version of the mod (${what}). Install this version of Willow Woods again.`;
}

/** The cut's settings tools/make_fixes.py wrote into data/fixes.json ("cut": the ones its fixes read, CUT_KEYS there)
 *  against the settings in force, and the typed file against the count of ops the same run wrote ("ops"): why the fix
 *  data may not serve this seed (a file made for Open Door of Time, 1, sinks the door a seed with 2 keeps), or null. */
export function fixesMadeFor(made: unknown, typed: unknown, s: Readonly<Record<string, number | string>>, modId: string = MOD_ID): string | null {
  const m = made as { cut?: Record<string, number>; ops?: number } | null;
  if (!m || typeof m !== "object") return null;   // (none made: told by the caller's own check)
  if (!m.cut || typeof m.cut !== "object") return older("its map fixes were made before they kept their settings");
  // (the two files are one build's: a ring fix one names and the other lacks is another version's)
  const ringWhy = ringProblem(made, typed) ?? vineProblem(made, typed, modId);
  if (ringWhy) return older(ringWhy);
  // Impa can otherwise rewind the trail quest after an open-gate start.
  const fixes = (made as {fixes?:unknown}).fixes;
  if (s.rando_letter === 2 && !(Array.isArray(fixes) && fixes.includes("door_story")))
    return older("it has no Kakariko gate protection");
  // (tools/quest_steps.py, every seed: without it the Bolero's lesson can be lost for good, and a quest part-way put back)
  if (!(Array.isArray(fixes) && fixes.includes("quest_steps")))
    return older("its comfort patches are incomplete");
  if (fixes.includes("quest_order") && !LATE_ROWS.every(key => Array.isArray(typed) &&
      typed.some(t => t.rows?.some((op: Row) => op.key === key && op.path === "SubFlowList"))))
    return older("its comfort patches are incomplete");
  const questFlow = (made as {questFlow?:boolean}).questFlow === true;
  // A dedicated Off pack never replaced the original event. Only a pack
  // prepared with quests shuffled needs a switch back to that event.
  if (s.rando_quests === 0 && m.cut.rando_quests !== 0 && !questFlow)
    return older("it has no original Goron bag event");
  if (s.rando_shops === 0 && !(made as {shopFlow?:boolean}).shopFlow)
    return older("it has no original shop event");
  if (s.rando_castle_guards === 0 && !(made as {guardFlow?:boolean}).guardFlow)
    return older("it has no original castle guard event");
  if (s.rando_gerudo_guards === 0 && !(made as {gerudoFlow?:boolean}).gerudoFlow)
    return older("it has no original Gerudo guard event");
  if (s.rando_sword_shield === 0 && !(made as {swordFlow?:boolean}).swordFlow)
    return older("it has no original sword chest event");
  // (adult doors On, rando_adult_doors 3: the logic may send adult Link through the Deku Tree's and the Well's doors,
  //  which only the deku_mouth and well_door fixes open; the first version's files open them for every seed)
  if (Number(s.rando_adult_doors) === 3 && !(Array.isArray(fixes) && fixes.includes("deku_mouth") && fixes.includes("well_door")))
    return older("its Deku Tree and Well doors are shut for adult Link");
  const variants = (made as DoorData).doors;
  const dynamic = variants && m.cut.rando_open_door === 2 && m.cut.rando_master_sword === 1;
  if (dynamic) {
    const rows = typed as MapFix[];
    const adult = "Banc/Market/Market_Adult_Static.bcett.byml.zs";
    const child = "Banc/Market/Market_Child_Static.bcett.byml.zs";
    if (!Array.isArray(rows) || Object.keys(variants).length !== 2 || [adult, child].some(target => {
      const v = variants[target];
      if (!Array.isArray(v?.song) || !Array.isArray(v?.open) ||
          (target === adult) !== (v.song.length > 0) || v.open.length !== v.song.length + 1) return true;
      const base = rows.find(t => t.target === target)?.placements ?? [];
      return v.open.filter(op => op.op === "set" && op.path === "Translate/1" && Number.isFinite(op.value)).length !== 1 ||
        v.song.some(op => op.path !== "Translate/2" || !base.some(x => sameMove(x, op)) ||
          !v.open.some(x => sameMove(x, op)));
    }))
      return older("its Door of Time map variants are another version's");
  }
  const comfort = (made as DoorData).comfort;
  if (comfort && (!Array.isArray(comfort.push) || !comfort.push.length ||
      comfort.push.some(t => !t?.target || !Array.isArray(t.ops) || !t.ops.length) ||
      !comfort.bowling || !Array.isArray(typed) ||
      !typed.some(t => t.rows?.some((op: {key: string}) => op.key === comfort.bowling))))
    return older("its comfort patches are incomplete");
  const night = nightFiles(made, s);
  if (night && (!night.from || !night.to || night.from === night.to || !night.pack || !night.ai ||
      !Number.isInteger(night.utilityHash) || !Number.isInteger(night.logicHash) ||
      night.select?.ops?.length !== 1 || night.maps?.length !== 18 ||
      night.maps.reduce((n,t) => n + (t.ops?.length ?? 0), 0) !== 30))
    return older("its night Skulltula data is incomplete");
  const soil = m.cut.rando_soil_bottle === 1 && s.rando_soil_bottle === 0;
  if (soil && (!Array.isArray(typed) ||
      new Set(typed.flatMap(t => (t.placements ?? []).filter(soilShortcut).map((op: Move) => op.hash))).size !== 10))
    return older("its soil Skulltula data is incomplete");
  const swords = swordPatch(made, s);
  if (s.rando_ageless === 0 && m.cut.rando_ageless !== 0 && !swords)
    return older("it has no sword age data");
  const differ = Object.keys(m.cut).sort().filter(k =>
    !(swords && k === "rando_ageless") &&
    !(k === "rando_quests" && questFlow && m.cut![k] === 1 && s[k] === 0) &&
    !(k === "rando_shops" && m.cut![k] === 1 && [0,1,2,3].includes(Number(s[k]))) &&
    !(soil && k === "rando_soil_bottle") &&
    !(night && k === "rando_skulltulas_day") &&
    !(comfort && k !== "rando_quests" && k !== "rando_shops" && switchable.includes(k)) &&
    !(dynamic && (k === "rando_open_door" || k === "rando_master_sword")) && Number(s[k]) !== Number(m.cut![k]));
  if (differ.length) return older(`its map fixes were made for other settings (${differ.map((k) => `${k} ${m.cut![k]}, now ${s[k]}`).join("; ")})`);
  const list = Array.isArray(typed) ? typed as { placements?: unknown[]; rows?: unknown[] }[] : [];
  const ops = list.reduce((a, t) => a + (t.placements?.length ?? 0) + (t.rows?.length ?? 0), 0);
  if (typeof m.ops === "number" && ops !== m.ops) return older(`its typed map fixes (${ops} ops) are not the ones made with data/fixes.json (${m.ops})`);
  return null;
}
