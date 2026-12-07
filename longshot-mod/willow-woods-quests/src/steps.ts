// Story steps: what Ganon's Castle bridge and Kakariko gate do, over a memory and the game's flags given to them (tested
// over fakes). A port of Willow Woods's host/hos_main.c oot_ganon_bridge and oot_open_death_mountain.
//
// A quest's step is an Enum flag of the game's data manager: its value the hash of the step's name. The flag tools
// (flags.set) write only switches and counters, so the step is written as Willow Woods wrote it: GameDataMgr+0x258 the
// Enums' entries, 56 bytes each, the value at +0x1c and again at +0x20; +0x260 their (hash, index) table, 8 bytes a
// slot, +0x26c its size, probed from hash % size; +0x250 how many entries.
//
// The bridge (Obj_GanonCastle_Bridge_A_01) is made once its scene has played (the flag HavePlayedEvent.GanonCastle_Adult_Field_
// Rainbow, 0x55c35e21 in the game's flag list. Willow Woods wrote 0x75022258, the hash of the scene's name alone, which
// is no flag: its setter found nothing, and its bridge was never made. Longshot said so, 2026-12-07: "no flag named"), and the scene moves Ganon's quest (Step_Defeat_Ganon) from Ready to Step01. The game sets Ready only after
// the Shadow and Spirit sages' scenes, and with Ready set by hand the scene never played (Willow Woods, 2026-11-19 and
// 20: Link fell). So the bridge is made as its scene leaves things: the scene marked played, the quest at Step01. Should
// the sages' scene later set the quest back to Ready, the step it had is put back.
//
// Kakariko's gate opens for a child by Get_StoneOfFire's step (the open gate's logic asks for DeathMtTrailIn), and the
// guard's flag Npc_Hylia_Soldier_003_GateOpen says he has seen the letter. So while the quest is before DeathMtTrailIn
// it is set to it (each second: a scene that sets it back, Zelda's meeting among them, is undone), and the flag is set.

export interface Mem {
  u32(at: number): number;
  u64(at: number): number;
  put32(at: number, v: number): void;
}

/** The game's flags, as the mod reads and writes them (flags.enumValue, flags.get, flags.set, items.held). */
export interface Game {
  step(quest: string): string | null;
  bool(name: string): number | null;
  setBool(name: string, value: number): boolean;
  held(item: string): number | null;
}

export const GAMEDATA_SLOT = 0x84c9e180;
const ENUM_COUNT = 0x250, ENUM_ENTRIES = 0x258, ENUM_TABLE = 0x260, ENUM_SIZE = 0x26c, ENUM_ENTRY = 56;

/** The game's hash of a flag's or a value's name (the game's flag names are hashed so: MurmurHash3, 32 bits, seed 0). */
export function nameHash(name: string): number {
  const data = Array.from(name, (ch) => ch.charCodeAt(0) & 0xff);   // (the names are ASCII; no TextEncoder in Longshot)
  let h = 0;
  const c1 = 0xcc9e2d51, c2 = 0x1b873593, n = data.length & ~3;
  for (let i = 0; i < n; i += 4) {
    let k = data[i] | (data[i + 1] << 8) | (data[i + 2] << 16) | (data[i + 3] << 24);
    k = Math.imul(k, c1); k = (k << 15) | (k >>> 17); k = Math.imul(k, c2);
    h ^= k; h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  switch (data.length & 3) {
    case 3: k ^= data[n + 2] << 16; // falls through
    case 2: k ^= data[n + 1] << 8;  // falls through
    case 1: k ^= data[n]; k = Math.imul(k, c1); k = (k << 15) | (k >>> 17); k = Math.imul(k, c2); h ^= k;
  }
  h ^= data.length;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

export function manager(m: Mem): number {
  const holder = m.u64(GAMEDATA_SLOT);
  return holder ? m.u64(holder) : 0;
}

/** The address of an Enum flag's entry (by its name's hash), or 0. */
export function enumEntry(m: Mem, mgr: number, hash: number): number {
  const table = m.u64(mgr + ENUM_TABLE), size = m.u32(mgr + ENUM_SIZE);
  if (!table || !size || size > 0x100000) return 0;
  for (let probe = 0, slot = hash % size; probe < size; probe++, slot = (slot + 1) % size) {
    const key = m.u32(table + slot * 8);
    if (!key) return 0;
    if (key !== hash) continue;
    const index = m.u32(table + slot * 8 + 4);
    if (index >= m.u32(mgr + ENUM_COUNT)) return 0;
    return m.u64(mgr + ENUM_ENTRIES) + index * ENUM_ENTRY;
  }
  return 0;
}

/** Sets a quest's step (by names); false when its entry is not found. */
export function setStep(m: Mem, quest: string, step: string): boolean {
  const mgr = manager(m);
  const entry = mgr ? enumEntry(m, mgr, nameHash(quest)) : 0;
  if (!entry) return false;
  const v = nameHash(step);
  m.put32(entry + 0x1c, v);
  m.put32(entry + 0x20, v);
  return true;
}

export interface Settings { bridge: number; medallions: number; gate: boolean }

export const GANON = "Step_Defeat_Ganon", RAINBOW = "HavePlayedEvent.GanonCastle_Adult_Field_Rainbow";
export const STONE_FIRE = "Step_Get_StoneOfFire", GATE_FLAG = "Npc_Hylia_Soldier_003_GateOpen";
export const MEDALLIONS = ["Item_Medal_Forest", "Item_Medal_Fire", "Item_Medal_Water", "Item_Medal_Shadow", "Item_Medal_Spirit", "Item_Medal_Light"];
const BEFORE_TRAIL = new Set(["NotReady", "Ready", "KakarikoVillageNpc", "KakarikoVillageLetter"]);

/** What the bridge does this second; `later`: Ganon's quest's last step past Ready seen (kept by the caller). The
 * returned `later` is the one to keep; `said` what was done, for the log. */
export function bridgeTick(s: Settings, g: Game, m: Mem, later: string | null): { later: string | null; said: string | null } {
  if (!s.bridge) return { later, said: null };
  const step = g.step(GANON) ?? "NotReady";   // (a quest the story has not touched holds no step yet: NotReady)
  if (step !== "NotReady" && step !== "Ready") return { later: step, said: null };
  if (step === "Ready" && (later || g.bool(RAINBOW) === 1)) {
    const back = later ?? "Step01";
    return { later, said: setStep(m, GANON, back) ? `Ganon's quest was set back to Ready after the bridge's scene: ${back} put back` : null };
  }
  const held = MEDALLIONS.filter((it) => (g.held(it) ?? 0) > 0).length;
  if (s.bridge === 2 && held < s.medallions) return { later, said: null };
  if (!g.setBool(RAINBOW, 1)) return { later, said: null };   // (not in play: the next second)
  const ok = setStep(m, GANON, "Step01");
  return { later, said: ok ? `Ganon's Castle's bridge made (${s.bridge === 1 ? "Open" : `${held} medallions`}): its scene marked played, the quest at Step01`
                           : "Ganon's Castle's bridge: its scene marked played, the quest's step not found" };
}

/** What Kakariko gate: Open does this second. */
export function gateTick(s: Settings, g: Game, m: Mem): string | null {
  if (!s.gate) return null;
  const said: string[] = [];
  const step = g.step(STONE_FIRE) ?? "NotReady";
  if (BEFORE_TRAIL.has(step) && setStep(m, STONE_FIRE, "DeathMtTrailIn")) said.push(`the Goron's quest set from ${step} to DeathMtTrailIn`);
  if (g.bool(GATE_FLAG) === 0 && g.setBool(GATE_FLAG, 1)) said.push("the gate's guard has seen the letter");
  return said.length ? said.join("; ") : null;
}
