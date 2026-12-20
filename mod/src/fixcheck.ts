// Step 6's read-backs (the entry's check after a restart): a served map file's placement values by hash (a BYML read,
// for what read.placements does not give: a placement's Presence), and an asset patch's served file against what
// tools/make_fixes.py made (its length and FNV-1a 32, data/fixes.json). Pure: entry and tests.

type Node = { t: number; v: number; at: number };

/** A little-endian BYML (version 2-7) read lazily: its root, and a node's dictionary keys and array items. */
export class Byml {
  private readonly d: DataView;
  private readonly keys: string[];
  private readonly strings: string[];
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
  private table(at: number): string[] {
    if (!at) return [];
    const n = this.u32(at) >>> 8, out: string[] = [];
    for (let i = 0; i < n; i++) {
      let s = "", p = at + this.u32(at + 4 + 4 * i);
      while (this.d.getUint8(p)) s += String.fromCharCode(this.d.getUint8(p++));
      out.push(s);
    }
    return out;
  }
  /** a dictionary's key -> node */
  dict(n: Node): Map<string, Node> {
    if (n.t !== 0xc1) throw new Error("not a dictionary");
    const out = new Map<string, Node>(), count = this.u32(n.v) >>> 8;
    for (let i = 0; i < count; i++) {
      const e = n.v + 4 + 8 * i, w = this.u32(e);
      const t = w >>> 24, v = this.u32(e + 4);
      out.set(this.keys[w & 0xffffff], { t, v, at: e + 4 });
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
      case 0xa0: return this.strings[n.v];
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
    const out = new Map<string, Node>();
    const actors = this.dict(this.root).get("Actors");
    if (!actors) return out;
    for (const a of this.array(actors)) {
      const h = this.dict(a).get("Hash");
      if (h) out.set(String(this.value(h)), a);
    }
    return out;
  }
}

/** A value read back against an op's: floats within 1/1000 of a unit (a float32 written from a JSON number). */
export function same(got: unknown, want: unknown): boolean {
  if (typeof got === "number" && typeof want === "number") return Math.abs(got - want) <= 1e-3 * Math.max(1, Math.abs(want));
  return got === want;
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
  CastleGuards: "rando_castle_guards",
  SkipOpening: "rando_skip_intro", AnyFish: "rando_any_fish",
  FastSkullKid: "rando_skull_kid_fast", ArcheryWins: "rando_archery_wins",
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
// even if another patch also edits this map.
export function checkNightMap(file: Byml, patch: NightPatch, original: unknown): boolean {
  if (!checkNightPaths(file, patch) || !Array.isArray(original)) return false;
  const edits: Move[] = original.flatMap(item => item.target === patch.target
    ? (item.placements ?? []).filter((op: Move) => op.path === nocturnal) : []);
  if (!edits.length || edits.length !== patch.ops.length) return false;
  const actors = file.placements();
  return edits.every(op => {
    const actor = actors.get(op.hash.replace(/^0x/, "").padStart(16, "0"));
    const flag = actor && file.at(actor, nocturnal);
    return !!flag && file.value(flag) === true;
  });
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
      const rows = item.rows.filter((op: {key: string}) => op.key !== data.comfort!.bowling);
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

/** The cut's settings tools/make_fixes.py wrote into data/fixes.json ("cut": the ones its fixes read, CUT_KEYS there)
 *  against the settings in force, and the typed file against the count of ops the same run wrote ("ops"): why the fix
 *  data may not serve this seed (a file made for Open Door of Time, 1, sinks the door a seed with 2 keeps), or null. */
export function fixesMadeFor(made: unknown, typed: unknown, s: Readonly<Record<string, number | string>>): string | null {
  const m = made as { cut?: Record<string, number>; ops?: number } | null;
  if (!m || typeof m !== "object") return null;   // (none made: told by the caller's own check)
  if (!m.cut || typeof m.cut !== "object") return "the map fixes were made before they kept their settings: run the Willow Woods preparation again";
  // Impa can otherwise rewind the trail quest after an open-gate start.
  const fixes = (made as {fixes?:unknown}).fixes;
  if (s.rando_letter === 2 && !(Array.isArray(fixes) && fixes.includes("door_story")))
    return "Missing Kakariko gate protection. Run the Willow Woods preparation again.";
  const questFlow = (made as {questFlow?:boolean}).questFlow === true;
  // A dedicated Off pack never replaced the original event. Only a pack
  // prepared with quests shuffled needs a switch back to that event.
  if (s.rando_quests === 0 && m.cut.rando_quests !== 0 && !questFlow)
    return "Missing original Goron bag event. Run the Willow Woods preparation again.";
  if (s.rando_shops === 0 && !(made as {shopFlow?:boolean}).shopFlow)
    return "Missing original shop event. Run the Willow Woods preparation again.";
  if (s.rando_castle_guards === 0 && !(made as {guardFlow?:boolean}).guardFlow)
    return "Missing original castle guard event. Run the Willow Woods preparation again.";
  if (s.rando_sword_shield === 0 && !(made as {swordFlow?:boolean}).swordFlow)
    return "Missing original sword chest event. Run the Willow Woods preparation again.";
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
      return "Door of Time map variants do not match this build. Run the Willow Woods preparation again.";
  }
  const comfort = (made as DoorData).comfort;
  if (comfort && (!Array.isArray(comfort.push) || !comfort.push.length ||
      comfort.push.some(t => !t?.target || !Array.isArray(t.ops) || !t.ops.length) ||
      !comfort.bowling || !Array.isArray(typed) ||
      !typed.some(t => t.rows?.some((op: {key: string}) => op.key === comfort.bowling))))
    return "Incomplete comfort patches. Run the Willow Woods preparation again.";
  const night = nightFiles(made, s);
  if (night && (!night.from || !night.to || night.from === night.to || !night.pack || !night.ai ||
      !Number.isInteger(night.utilityHash) || !Number.isInteger(night.logicHash) ||
      night.select?.ops?.length !== 1 || night.maps?.length !== 18 ||
      night.maps.reduce((n,t) => n + (t.ops?.length ?? 0), 0) !== 30))
    return "Incomplete night Skulltula data. Run the Willow Woods preparation again.";
  const soil = m.cut.rando_soil_bottle === 1 && s.rando_soil_bottle === 0;
  if (soil && (!Array.isArray(typed) ||
      new Set(typed.flatMap(t => (t.placements ?? []).filter(soilShortcut).map((op: Move) => op.hash))).size !== 10))
    return "Incomplete soil Skulltula data. Run the Willow Woods preparation again.";
  const swords = swordPatch(made, s);
  if (s.rando_ageless === 0 && m.cut.rando_ageless !== 0 && !swords)
    return "Missing sword age data. Run the Willow Woods preparation again.";
  const differ = Object.keys(m.cut).sort().filter(k =>
    !(swords && k === "rando_ageless") &&
    !(k === "rando_quests" && questFlow && m.cut![k] === 1 && s[k] === 0) &&
    !(k === "rando_shops" && m.cut![k] === 1 && [0,1,2,3].includes(Number(s[k]))) &&
    !(soil && k === "rando_soil_bottle") &&
    !(night && k === "rando_skulltulas_day") &&
    !(comfort && k !== "rando_quests" && k !== "rando_shops" && switchable.includes(k)) &&
    !(dynamic && (k === "rando_open_door" || k === "rando_master_sword")) && Number(s[k]) !== Number(m.cut![k]));
  if (differ.length) return `the map fixes were made for other settings (${differ.map((k) => `${k} ${m.cut![k]}, now ${s[k]}`).join("; ")}): run the Willow Woods preparation again`;
  const list = Array.isArray(typed) ? typed as { placements?: unknown[]; rows?: unknown[] }[] : [];
  const ops = list.reduce((a, t) => a + (t.placements?.length ?? 0) + (t.rows?.length ?? 0), 0);
  if (typeof m.ops === "number" && ops !== m.ops) return `the typed map fixes (${ops} ops) are not the ones made with data/fixes.json (${m.ops}): run the Willow Woods preparation again`;
  return null;
}
