// A new game's starting flags (plan step 5, B3): the seed maker's flag_defaults (rando_seed.py 5014) by position in
// the game's flag list. The entry reads the list on the player's PC (romfs.load), finds each flag by its name's
// MurmurHash3 and hands over its position and value; the content module patches `Data/<Kind>/<i>/DefaultValue`
// (tried in the game 2026-12-11: team-questions-precheck.md, "Tried in the game"). Positions are found at run time,
// never shipped. Flag names are the game's names (flag-names.md), as the seed maker carries them.

export type FlagValues = Readonly<Record<string, boolean>>;

/** The door of Link's house open (adultstart.ts). */
export const HOUSE_DOOR = "KokiriForest_LinkHouseDoor_Open";
/** That, and the opening's scene that opens it played (Skip the opening, a new game's start). */
export const LINK_HOUSE = [HOUSE_DOOR, "Dm_Kokiri_0050_After_Near_End"] as const;

const AREA_INTROS: FlagValues = Object.fromEntries([
  ["DeathMtCrater", ""], ["DeathMtCrater", "_FromTop"], ["DodongoCave", ""], ["FireTemple", ""], ["GanonCastle", ""],
  ["InsideGanonCastle", ""], ["GerudoValley", ""], ["Gerudo", ""], ["Graveyard", ""], ["HrlCastle", ""], ["Kakariko", ""],
  ["LakeHrl", ""], ["SacredForest", ""], ["TimeTemple", ""], ["ZoraFountain", ""], ["ZoraRiver", ""],
].map(([n, x]) => [`HavePlayedEvent.Dm_${n}_0000${x}`, true]));

const FIRST_PICKUPS: FlagValues = Object.fromEntries([
  "Obj_Rupee_Green", "Obj_Rupee_Blue", "Obj_Rupee_Red", "Obj_Rupee_Purple", "Obj_Heart", "Obj_MagicJar_Small",
  "Obj_MagicJar_Large", "Obj_ArrowBundle_Small", "Obj_ArrowBundle_Medium", "Obj_ArrowBundle_Large", "Obj_DekuSeed",
].map((n) => [`HavePlayedGetEvent.${n}`, true]));

export const DUNGEON_FOLDERS = ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "BottomOfTheWell", "ForestTemple",
  "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "SpiritTemple", "GerudoTrainingGround", "InsideGanonCastle"];
const MAPS_START: FlagValues = Object.fromEntries(DUNGEON_FOLDERS.flatMap((d) =>
  ["IsGetMap", "IsGetCompass"].map((f) => [`DungeonInfo.${d}.${f}`, true])));

// Free Scarecrow's Song (rando_free_scarecrow), Way 2's own way: Pierre already at each of his 16 spots in a new game.
// Willow Woods gave the song itself (host/hos_main.c oot_scarecrow_free: memory writes of the recording, a Binary whose
// list entry holds only its size, and the notes, a UIntArray whose list entry holds one value for all eight), which a
// starting value can't hold. But what the song does at a spot is set its Appear_SCARECROW_* flag (a saved Bool): the
// spot's Npc_Pierre_CallOcarina is present while it is set, its AreaCanCallPierre and marker while it is not (the maps'
// Presence, e.g. ForestTemple_Static). The logic asks for an ocarina and a Hookshot there: this asks for less.
const PIERRE_SPOTS: FlagValues = Object.fromEntries(["DEATH_MOUNTAIN_CRATER_01", "DEATH_MOUNTAIN_CRATER_02",
  "DODONGO_CAVERN_01", "FIRE_TEMPLE_01", "FOREST_TEMPLE_01", "GERUDO_FORTRESS_01", "GERUDO_TRAINING_GROUND_01",
  "LAKE_HYLIA_01", "LAKE_HYLIA_02", "LAKE_HYLIA_03", "SACRED_FOREST_MEADOW_01", "SHADOW_TEMPLE_01", "SHADOW_TEMPLE_02",
  "SPIRIT_TEMPLE_01", "WATER_TEMPLE_01", "ZORA_FOUNTAIN_01"].map((s) => [`Appear_SCARECROW_${s}`, true]));

const START_PICKUPS:Readonly<Record<string, string>> = { DK: "HavePlayedGetEvent.Item_DekuStick", DN: "HavePlayedGetEvent.Item_DekuNut" };

/** Ganon's bridge (stage D, src/bridge.ts): the rainbow scene's played flag, which alone makes the bridge (Open: a new game
 *  starts with it); and the formula that ends the scene's areas. The game makes them while the quest is after Ready and
 *  NOT after BRIDGE_STEP, and "after" is strictly after: at Step01 only, between Zelda's scene and the rainbow scene.
 *  When the bridge waits on medallions the formula asks for HELD_STEP, Ready: "after Ready and not after Ready" is never
 *  true, so the game's own scene never comes, and src/bridge.ts sets the flag once N are held. (Step02 until bug 672: the
 *  areas were then there at Step01 and Step02, so the scene came with no medallion, and could come again and again.) */
export const RAINBOW = "HavePlayedEvent.GanonCastle_Adult_Field_Rainbow";
export const GANON_QUEST = "Step_Defeat_Ganon";
export const BRIDGE_EXP = "Defeat_Ganon_IsAfter_Step01_Exp";
export const BRIDGE_STEP = "Step01", HELD_STEP = "Ready";
/** The step a seed made before bug 672 keeps in its plan. */
const OLD_HELD_STEP = "Step02";

/** Dungeon keys in their original chests: the two doors that can take a key another door needs, unlocked in a new game.
 *  Fire Temple (bug 698): the first room's side door, behind the pillar the Hammer breaks. The game leaves it for last; here
 *  the Hammer may come early, and one key spent there is one too few for the seven doors in a line. Water Temple: the
 *  north door of the ground floor, for safety: opened with an early Longshot, and the third floor's west door too, no key
 *  might be left for the middle pillar (that both can be reached so early is not proven). Behind neither is a small key.
 *  What the game's files say (read on this PC 2026-12-24): each door with a chain lock has one saved switch, by the
 *  door's own number. A lock's behaviour (AI/DoorChainLock) sets it as a key is used, and asks it once, as the lock is
 *  built: set, the lock is gone at once, no key asked, and the door opens as one unlocked before. So the switch is a new
 *  game's start value, there before any map is built; set while Link stands before the door it would do nothing until the
 *  temple is built again. The pillar and the rules stay as they are. */
export const EARLY_LOCKS = ["IsChainLockDoorOpen.4189300454150217955", "IsChainLockDoorOpen.8936252369722474095"] as const;

export const RUPEES = "PlayerStatus.CurrentRupee";
export const START_RUPEES = 200;

/** main() 15114-15140: the truth values a new game of these settings starts with ("#<hex>": a flag known by its hash). */
export function startBools(s: Readonly<Record<string, number | string>>): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (s.rando_letter === 2) out["Npc_Hylia_Soldier_003_GateOpen"] = true;
  if (s.rando_open_deku) out["KokiriForest_Npc_Kokiri_Mido_Child_Blocker"] = false;
  if (s.rando_open_forest) out["KokiriForest_Npc_Kokiri_007_Child_Blocker_00"] = false;
  out["HyruleField_ArriveEntrance"] = true;            // FIELD_CLOCK
  // CLOCK_FREE (bug 58): allow night before Impa for every Door setting.
  // Her second conversation can still send Link into the field with this flag set.
  // Leave the meeting, lesson, escape and moat events to the Closed story.
  // DoorOfTime Step01 plays it. Npc_Hylia_043_Child (43) and
  // Npc_Hylia_Soldier_008_Child (54, 137) query the flag. Get_StoneOfWater
  // (424) only references a similarly named voice cue.
  const closed = Number(s.rando_open_door) === 0;
  out["HavePlayedEvent.Dm_HrlField_0020"] = true;
  out["#7be57cb0"] = true;                              // DPAD_HUD
  out["#2e315eb6"] = true;                              // MINIMAP
  out["HavePlayedGetEvent.Item_Arrow_Normal"] = true;   // SHUFFLED_FIRSTS
  // (OPEN_DOOR: Open Door of Time alone, rando_open_door 1; with 2 the door opens by the Song of Time, src/timedoor.ts)
  if (Number(s.rando_open_door) === 1) Object.assign(out, { "Market_Child_TimeTempleDoor_Opened": true, "HavePlayedEvent.Dm_TimeTemple_0065": true });
  if (s.rando_skip_intro) for (const name of LINK_HOUSE) out[name] = true;
  if (s.rando_skip_cutscenes) {
    Object.assign(out, AREA_INTROS, FIRST_PICKUPS);
    if (closed) {
      delete out["HavePlayedEvent.Dm_HrlCastle_0000"];
      delete out["HavePlayedEvent.Dm_TimeTemple_0000"];
    }
    for (const c of String(s.rando_start_items ?? "").split(",")) if (START_PICKUPS[c]) out[START_PICKUPS[c]] = true;
  }
  if (Number(s.rando_maps) === 2) Object.assign(out, MAPS_START);
  if (s.rando_free_scarecrow) Object.assign(out, PIERRE_SPOTS);
  if (s.rando_keys === 0) for (const name of EARLY_LOCKS) out[name] = true;
  if (s.rando_ganon_bridge === 1) out[RAINBOW] = true;   // (Ganon's bridge Open: the bridge from the start, stage D)
  return out;
}

export function startInts(s: Readonly<Record<string, number | string>>): Record<string, number> {
  return s.rando_start_rupees ? { [RUPEES]: START_RUPEES } : {};
}

/** MurmurHash3 (32 bits, seed 0) of an ASCII name, as the game's flag list names each flag (rando_seed.py murmur3). */
export function murmur3(name: string, seed = 0): number {
  const n = name.length;
  const byte = (i: number): number => {
    const b = name.charCodeAt(i);
    if (b > 0x7f) throw new Error(`murmur3: ${name} is not ASCII`);
    return b;
  };
  let h = seed >>> 0;
  const whole = n & ~3;
  for (let i = 0; i < whole; i += 4) {
    let k = byte(i) | (byte(i + 1) << 8) | (byte(i + 2) << 16) | (byte(i + 3) << 24);
    k = Math.imul(k, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, 0x1b873593);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  if (n > whole) {
    let k = 0;
    for (let i = n - 1; i >= whole; i--) k = (k << 8) | byte(i);
    k = Math.imul(k, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, 0x1b873593);
    h ^= k;
  }
  h ^= n;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function flagHash(name: string): number {
  return name.startsWith("#") ? parseInt(name.slice(1), 16) >>> 0 : murmur3(name);
}

/** Where each wanted flag is in one kind's list, and its value there now. */
export interface FlagAt { readonly name: string; readonly index: number; readonly now: number }

/**
 * The positions of `names` in the flag list's Data.<kind> (a big-endian BYML, "BY", as flag_defaults reads it).
 * Throws on a file that is not that, a flag the list lacks, or a flag whose DefaultValue is not of the kind.
 */
export function findFlags(bytes: ArrayBuffer, kind: "Bool" | "Int", names: readonly string[]): FlagAt[] {
  const b = byml(bytes);
  const list = entries(b, kind);
  const want = new Map<number, string>();
  for (const name of names) {
    const h = flagHash(name);
    if (want.has(h)) throw new Error(`${name} and ${want.get(h)} have one hash`);
    want.set(h, name);
  }
  const found = new Map<string, FlagAt>();
  for (const [h, [i, at]] of byHashes(list, new Set(want.keys()))) {
    const name = want.get(h)!;
    const v = list.field(at, "DefaultValue");
    if (!v || v[0] !== (kind === "Int" ? 0xd1 : 0xd0)) throw new Error(`${name} has no ${kind} to start with`);
    found.set(name, { name, index: i, now: v[1] });
  }
  const missing = names.filter((x) => !found.has(x));
  if (missing.length) throw new Error(`the game's list has no flag ${missing.join(", ")}`);
  return names.map((x) => found.get(x)!);
}

/**
 * The names of `names` the list has as Data.<kind> flags with a start value of that kind: flag_defaults' own test of a
 * name (its Hash a whole number, its DefaultValue of the kind), without its error. One pass over the list.
 */
export function flagsHad(bytes: ArrayBuffer, kind: "Bool" | "Int", names: readonly string[]): Set<string> {
  const b = byml(bytes);
  const list = entries(b, kind);
  const want = new Map<number, string[]>();
  for (const name of names) { const h = flagHash(name); want.set(h, [...(want.get(h) ?? []), name]); }
  const out = new Set<string>();
  for (let i = 0; i < list.n; i++) {
    const at = list.at(i), h = list.field(at, "Hash");
    if (!h || (h[0] !== 0xd1 && h[0] !== 0xd3)) continue;
    const called = want.get(h[1]);
    if (!called) continue;
    const v = list.field(at, "DefaultValue");
    if (v && v[0] === (kind === "Int" ? 0xd1 : 0xd0)) for (const name of called) out.add(name);
  }
  return out;
}

/** Where each of `names` the list's Data.Int has stands in it, and when the game sets it back (ResetTypeValue, a bit an
 *  occasion). One pass over the list; a name it lacks is left out. */
export function resetsAt(bytes: ArrayBuffer, names: readonly string[]): { readonly name: string; readonly index: number; readonly reset: number }[] {
  const list = entries(byml(bytes), "Int"), want = new Map(names.map((n) => [flagHash(n), n]));
  return [...byHashes(list, new Set(want.keys()))].map(([h, [index, at]]) => ({ name: want.get(h)!, index, reset: list.field(at, "ResetTypeValue")?.[1] ?? 0 }));
}

// ---- the flag list's formulas and enums (rando_seed.py always_exp 5255, masks_open 5335, enum_default 5405) ----
// Python adds arrays at the file's end; here the same values are given as a typed patch: a formula's Values set again
// (its steps by value: the patch's writer writes the file anew), an enum's DefaultValue set.

/** Bombchu Bowling and the Bombchu Shop open from the start: this formula made "always true" (ALWAYS_EXP) */
export const ALWAYS_EXP = "Get_StoneOfFire_IsAfter_Ready_Exp";
/** the truth value "always true" is made of ("ALWAYS_FLAG or not ALWAYS_FLAG") */
export const ALWAYS_FLAG = "Market_Child_TimeTempleDoor_Opened";
/** every mask of the Happy Mask Shop from the start: each formula's first part made always true (MASK_EXPS) */
export const MASK_EXPS = ["Keaton", "Skull", "Spooky", "Bunny", "Zora", "Goron", "Gerudo", "Truth"].map((m) => "HappyMaskShop_HasMask_" + m);
/** the mask salesman's trade done from the start: its enum (by hash, as the save keeps it) from NotReady to Complete */
export const MASK_TRADE = 0xea010310;

/** A step's part: a 64-bit number (the game's are 0xD5, held under 2^32), or another BYML value as [its type, its 32 bits]. */
export type Part = number | readonly [number, number];
/** A formula to set: its index in Data.BoolExp and its steps (each an array of parts: op, then a hash). */
export type FormulaSet = readonly [number, readonly (readonly Part[])[]];

interface Byml { u8: Uint8Array; d: DataView; keys: string[]; fields(at: number): Map<string, [number, number]>; items(at: number): [number, number][] }

// Check the whole node before using its count as a loop bound, including the lazy per-flag lookup.
function count(bytes: Uint8Array, at: number, kind: 0xc0 | 0xc1 | 0xc2): number {
  const n = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
  const length = kind === 0xc1 ? 8 * n : kind === 0xc0 ? ((n + 3) & ~3) + 4 * n : 4 * (n + 1);
  if (bytes[at] !== kind || at + 4 + length > bytes.length) {
    const what = kind === 0xc1 ? "dictionary" : kind === 0xc0 ? "array" : "key table";
    throw new Error(`the flag list has a bad ${what} at ${at}`);
  }
  return n;
}

function byml(bytes: ArrayBuffer): Byml {
  const d = new DataView(bytes), u8 = new Uint8Array(bytes);
  if (u8[0] !== 0x42 || u8[1] !== 0x59) throw new Error("the flag list is not a big-endian BYML");
  if (u8.length < 16) throw new Error("the flag list has a short header");
  const keyAt = d.getUint32(4), keys: string[] = [];
  const size = count(u8, keyAt, 0xc2);
  // The key table stores one extra offset, the end of the last name. Never borrow a zero from the next name.
  let start = keyAt + d.getUint32(keyAt + 4);
  if (start < keyAt + 8 + 4 * size || start > u8.length) throw new Error("the flag list has a bad key table offset");
  for (let k = 0; k < size; k++) {
    const end = keyAt + d.getUint32(keyAt + 8 + 4 * k);
    if (end <= start || end > u8.length) throw new Error(`the flag list has a bad offset for key ${k}`);
    let at = start, s = "";
    while (at < end && u8[at] !== 0) s += String.fromCharCode(u8[at++]);
    if (at === end) throw new Error(`the flag list has no end for key ${k}`);
    keys.push(s);
    start = end;
  }
  return {
    u8, d, keys,
    fields(at) {
      const n = count(u8, at, 0xc1), out = new Map<string, [number, number]>();
      for (let k = 0; k < n; k++) {
        const e = at + 4 + 8 * k;
        out.set(keys[(u8[e] << 16) | (u8[e + 1] << 8) | u8[e + 2]] ?? "", [u8[e + 3], d.getUint32(e + 4)]);
      }
      return out;
    },
    items(at) {
      const n = count(u8, at, 0xc0), values = at + 4 + ((n + 3) & ~3), out: [number, number][] = [];
      for (let i = 0; i < n; i++) out.push([u8[at + 4 + i], d.getUint32(values + 4 * i)]);
      return out;
    },
  };
}

const u64 = (b: Byml, t: number, v: number): number => {
  if (t !== 0xd5 && t !== 0xd4) throw new Error(`a step's part of type ${t.toString(16)}`);
  const hi = b.d.getUint32(v), lo = b.d.getUint32(v + 4);
  if (hi !== 0) throw new Error("a step's number past 32 bits");
  return lo;
};

/** Data.<kind>'s entries, read only as asked: each a dictionary's offset (or 0), and a field of one by its key's
 *  index (no Map an entry: the list has tens of thousands and the entry's frame has 50 ms of CPU). */
interface List { readonly n: number; at(i: number): number; field(at: number, key: string): [number, number] | null }

function entries(b: Byml, kind: string): List {
  const root = b.fields(b.d.getUint32(12));
  const data = root.get("Data");
  if (!data || data[0] !== 0xc1) throw new Error("the flag list has no Data");
  const list = b.fields(data[1]).get(kind);
  if (!list || list[0] !== 0xc0) throw new Error(`the flag list has no Data.${kind}`);
  const top = list[1], u8 = b.u8, d = b.d;
  const n = count(u8, top, 0xc0), values = top + 4 + ((n + 3) & ~3);
  const keyIx = new Map(b.keys.map((k, i) => [k, i] as const));
  return {
    n,
    at: (i) => (i >= 0 && i < n && u8[top + 4 + i] === 0xc1 ? d.getUint32(values + 4 * i) : 0),
    field(at, key) {
      const want = keyIx.get(key);
      if (want === undefined || !at) return null;
      const c = count(u8, at, 0xc1);
      for (let k = 0; k < c; k++) {
        const e = at + 4 + 8 * k;
        if (((u8[e] << 16) | (u8[e + 1] << 8) | u8[e + 2]) === want) return [u8[e + 3], d.getUint32(e + 4)];
      }
      return null;
    },
  };
}

/** the entries of `list` whose Hash is one of `want`: hash -> [index, offset] */
function byHashes(list: List, want: ReadonlySet<number>): Map<number, [number, number]> {
  const out = new Map<number, [number, number]>();
  for (let i = 0; i < list.n; i++) {
    const at = list.at(i), h = list.field(at, "Hash");
    if (h && want.has(h[1])) out.set(h[1], [i, at]);
  }
  return out;
}

/** A placed thing's saved mark (Data.Bool64bitKey): its place in the list, its id (16 hex digits), when the game wipes it
 *  (ResetTypeValue, a bit an occasion) and its area's group (ExtraByte; 0: none). */
export interface SavedMark { readonly index: number; readonly id: string; readonly reset: number; readonly group: number }

const MARKS = "Bool64bitKey";
/** The list of the marks (its entries sorted by id), read only as asked: 11,657 entries, so whoever looks many up does it
 *  over frames. */
export interface MarkList { readonly n: number; at(index: number): SavedMark | null; find(id: string): SavedMark | null }
export function markList(bytes: ArrayBuffer): MarkList {
  const b = byml(bytes), list = entries(b, MARKS);
  const hex = (v: number): string => v.toString(16).padStart(8, "0");
  const hashAt = (at: number): number => {
    const h = list.field(at, "Hash");
    if (!h || h[0] !== 0xd5) throw new Error(`Data.${MARKS} has an entry without its id`);
    return h[1];
  };
  const read = (index: number, at: number): SavedMark => {
    const h = hashAt(at);
    return { index, id: hex(b.d.getUint32(h)) + hex(b.d.getUint32(h + 4)), reset: list.field(at, "ResetTypeValue")?.[1] ?? 0, group: list.field(at, "ExtraByte")?.[1] ?? 0 };
  };
  return {
    n: list.n,
    at: (index) => { const at = list.at(index); return at ? read(index, at) : null; },
    find(id) {
      const hi = parseInt(id.slice(0, 8), 16), lo = parseInt(id.slice(8), 16);
      let from = 0, to = list.n - 1;
      while (from <= to) {
        const mid = (from + to) >> 1, at = list.at(mid), h = hashAt(at);
        const d = b.d.getUint32(h) - hi || b.d.getUint32(h + 4) - lo;
        if (d === 0) return read(mid, at);
        if (d < 0) from = mid + 1; else to = mid - 1;
      }
      return null;
    },
  };
}

/** a formula's steps: a 64-bit part as a number, another as [type, value] */
function stepsOf(b: Byml, list: List, at: number): Part[][] {
  const v = list.field(at, "Values");
  if (!v || v[0] !== 0xc0) throw new Error("a formula with no Values");
  return b.items(v[1]).map(([t, at]) => {
    if (t !== 0xc0) throw new Error("a formula's step is not an array");
    return b.items(at).map(([t2, v2]) => (t2 === 0xd5 ? u64(b, t2, v2) : ([t2, v2] as const)));
  });
}

/**
 * The formulas ALWAYS_EXP and MASK_EXPS made as Python makes them, and the mask trade's enum at Complete, read from the
 * list as served (a list another seed of this mod has patched already gives the same answer: the steps are made from
 * the game's, kept after the made part). Throws when the list is not the one this was written for.
 */
export function formulaSets(bytes: ArrayBuffer, settings?: Readonly<Record<string, number | string>>): { f: FormulaSet[]; e: (readonly [number, number])[] } {
  const b = byml(bytes);
  const flag = flagHash(ALWAYS_FLAG);
  const always = [[0, flag], [0, flag], [5], [4]];
  const isAlways = (s: Part[][]): boolean => s.length >= 4 && JSON.stringify(s.slice(0, 4)) === JSON.stringify(always);
  const bools = entries(b, "Bool");
  if (!byHashes(bools, new Set([flag])).size) throw new Error(`the flag list has no ${ALWAYS_FLAG}`);
  const exps = entries(b, "BoolExp");
  const found = byHashes(exps, new Set([ALWAYS_EXP, ...MASK_EXPS].map(flagHash)));
  const byHash = new Map<number, [number, Part[][]]>();
  for (const [h, [i, at]] of found) byHash.set(h, [i, stepsOf(b, exps, at)]);
  const out: FormulaSet[] = [];
  const one = byHash.get(flagHash(ALWAYS_EXP));
  if (!one) throw new Error(`the flag list has no formula ${ALWAYS_EXP}`);
  if (!isAlways(one[1]) && !(one[1].length === 2 && one[1][0][0] === 12 && one[1][1][0] === 2 && one[1][1][1] === flagHash("Ready")))
    throw new Error(`${ALWAYS_EXP} is not the formula this was written for`);
  out.push([one[0], always]);
  for (const name of MASK_EXPS) {
    const m = byHash.get(flagHash(name));
    if (!m) throw new Error(`the flag list has no formula ${name}`);
    const [i, steps] = m;
    let rest: Part[][];
    if (isAlways(steps)) rest = steps.slice(4);
    else {
      const first = steps[0] ?? [];
      if (!(first[0] === 10 || (first[0] === 0 && first[1] === flagHash("Npc_Hylia_Soldier_003_GateOpen"))) || steps.length < 5)
        throw new Error(`${name} is not the formula this was written for`);
      rest = steps.slice(1);
    }
    out.push([i, [...always, ...rest]]);
  }
  const enums = entries(b, "Enum");
  const trade = byHashes(enums, new Set([MASK_TRADE])).get(MASK_TRADE);
  if (!trade) throw new Error(`the flag list has no enum of hash ${MASK_TRADE.toString(16)}`);
  const [j, tat] = trade;
  const dv = enums.field(tat, "DefaultValue");
  const now = flagHash("Complete"), was = flagHash("NotReady");
  if (!dv || dv[0] !== 0xd3 || (dv[1] !== was && dv[1] !== now)) throw new Error("the mask trade's enum does not start at NotReady");
  const values = stepsOfEnum(b, enums, tat);
  if (!values.includes(now)) throw new Error("Complete is not a value of the mask trade's enum");
  const e: [number, number][] = [[j, now]];
  if (settings?.rando_letter === 2) {
    // Same first trail arrival as Way 1. Change only the new-save default.
    const fire = flagHash("Step_Get_StoneOfFire");
    const quest = byHashes(enums, new Set([fire])).get(fire);
    if (!quest) throw new Error("Missing Kakariko quest");
    const [index, pos] = quest;
    const step = flagHash("DeathMtTrailIn");
    const start = enums.field(pos, "DefaultValue");
    if (!start || start[0] !== 0xd3 || ![was, flagHash("Ready"), step].includes(start[1]) ||
        !stepsOfEnum(b, enums, pos).includes(step))
      throw new Error("Unexpected Kakariko gate quest. Check the game's flag list.");
    e.push([index, step]);
  }
  if (settings?.rando_ganon_bridge === 2) {
    // Ganon's bridge by medallions (stage D): the formula that ends the scene's areas asks for HELD_STEP, not BRIDGE_STEP
    // (Zelda's), so they never are and the game's own scene never comes; src/bridge.ts makes the bridge once N medallions
    // are held. The formula is the game's "quest after a step" ([12, quest], [2, step]: strictly after) with only its
    // step changed. (A list served with an older seed's patch asks for OLD_HELD_STEP.)
    const quest = flagHash(GANON_QUEST), was = flagHash(BRIDGE_STEP), now = flagHash(HELD_STEP), old = flagHash(OLD_HELD_STEP);
    const at = byHashes(exps, new Set([flagHash(BRIDGE_EXP)])).get(flagHash(BRIDGE_EXP));
    if (!at) throw new Error(`the flag list has no formula ${BRIDGE_EXP}`);
    const steps = stepsOf(b, exps, at[1]);
    if (!(steps.length === 2 && steps[0].length === 2 && steps[0][0] === 12 && steps[0][1] === quest && steps[1].length === 2 &&
        steps[1][0] === 2 && [was, now, old].includes(steps[1][1] as number)))
      throw new Error(`${BRIDGE_EXP} is not the formula this was written for. Check the game's flag list.`);
    const ganon = byHashes(enums, new Set([quest])).get(quest);
    if (!ganon || !stepsOfEnum(b, enums, ganon[1]).includes(now)) throw new Error(`${HELD_STEP} is not a step of ${GANON_QUEST}`);
    out.push([at[0], [[12, quest], [2, now]]]);
  }
  return { f: out, e };
}

function stepsOfEnum(b: Byml, list: List, at: number): number[] {
  const v = list.field(at, "Values");
  if (!v || v[0] !== 0xc0) throw new Error("an enum with no Values");
  return b.items(v[1]).map(([t, at]) => u64(b, t, at));
}

/** A seed's formula as it is served: one kept from before bug 672 asks for HELD_STEP too; any other as the seed says. */
function servedSteps(steps: FormulaSet[1]): FormulaSet[1] {
  const [quest, step] = steps;
  return steps.length === 2 && quest.length === 2 && quest[0] === 12 && quest[1] === flagHash(GANON_QUEST) &&
    step.length === 2 && step[0] === 2 && step[1] === flagHash(OLD_HELD_STEP) ? [quest, [2, flagHash(HELD_STEP)]] : steps;
}

/** A formula set or an enum's start read back: whether the list as served has them (the check after a restart). */
export function formulasHeld(bytes: ArrayBuffer, f: readonly FormulaSet[], e: readonly (readonly [number, number])[]): { ok: number; all: number } {
  const b = byml(bytes);
  const exps = entries(b, "BoolExp"), enums = entries(b, "Enum");
  let ok = 0;
  for (const [i, steps] of f) if (JSON.stringify(stepsOf(b, exps, exps.at(i))) === JSON.stringify(servedSteps(steps))) ok++;
  for (const [j, value] of e) if (enums.field(enums.at(j), "DefaultValue")?.[1] === value) ok++;
  return { ok, all: f.length + e.length };
}

const PART_TYPES: Record<number, string> = { 0xd0: "bool", 0xd1: "int", 0xd3: "uint" };
const fail = (t: number): never => { throw new Error(`a step's part of BYML type ${t.toString(16)}: no patch type for it`); };

/** The typed patch's ops of formula sets and enum starts (the content module's: the plan keeps them as numbers). */
export function formulaOps(f: readonly FormulaSet[], e: readonly (readonly [number, number])[]): object[] {
  const ops: object[] = [];
  for (const [i, steps] of f) {
    const at = `Data/BoolExp/${i}/Values`;
    ops.push({ op: "set", path: at, value: [] });
    servedSteps(steps).forEach((step, k) => {
      ops.push({ op: "add", path: `${at}/-`, value: [] });
      for (const n of step) {
        if (typeof n === "number") ops.push({ op: "add", path: `${at}/${k}/-`, value: n, type: "uint64" });
        else ops.push({ op: "add", path: `${at}/${k}/-`, value: n[1], type: PART_TYPES[n[0]] ?? fail(n[0]) });
      }
    });
  }
  for (const [j, value] of e) ops.push({ op: "set", path: `Data/Enum/${j}/DefaultValue`, value });
  return ops;
}

/** The start values at these positions of Data.Bool (as 0/1) or Data.Int: what a plan's patch set, read back. */
export function valuesAt(bytes: ArrayBuffer, kind: "Bool" | "Int", at: readonly number[]): (number | null)[] {
  const b = byml(bytes);
  const list = entries(b, kind);
  return at.map((i) => {
    const v = list.field(list.at(i), "DefaultValue");
    return v ? (kind === "Bool" ? (v[1] !== 0 ? 1 : 0) : v[1] | 0) : null;
  });
}
