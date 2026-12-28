// The hand-over (plan step 1): what the entry decided, kept for the content module at the next start in the hidden
// `restart` text settings plan0..plan19 (4,096 bytes each), and read back by the entry to give the gifts. Made once for
// a seed number and settings, never made again while they stay (review finding 10). Pure: shared by the entry, the
// content module and the tests. No game names or ids here: they come from the game at run time.

import { FLOW_FLAGS } from "./fixcheck.ts";
import { NEW_PLACEMENT, validOptions } from "./fixed.ts";
import { actorPath, type DropsPlan, dropDeclarations } from "./drops.ts";
import { type PotPlan, potDeclarations } from "./pots.ts";
import type { ModSettings } from "longshot";
import { SHIELD_DECLARATIONS } from "./scrubshield.ts";
import { WAYS_OUT_DECLARATIONS } from "./waysout.ts";
import { videoPatches } from "./videos.ts";
import { practicePatches } from "./practice.ts";
import type { RacePlan } from "./race.ts";
import { scrubTextPatches } from "./scrubtext.ts";
import { fairyWordPatches } from "./fairyprices.ts";
import { talonDeclarations } from "./talon.ts";
import { linePatches } from "./linewords.ts";
import { doorDeclarations, type DoorsPlan } from "./doors.ts";
import { shopDeclarations, slicer, type ShopPlan } from "./shops.ts";
import { GAUGE_DECLARATIONS } from "./gauge.ts";
import type { KeysPlan } from "./keys.ts";
import { modelItems } from "./models.ts";
import { melodies, songPatches, type SongPlan, type LessonMarks } from "./songs.ts";
import { TRIFORCE_DECLARATIONS } from "./triforce.ts";
import { chestDeclarations } from "./chestpatch.ts";
import { gameModels } from "./gamemodels.ts";
import { LONGSHOT_WITH_3801, longshotHas, longshotWithout, type LongshotSince } from "./longshotneed.ts";

export const PLAN_VERSION = 1;
export const PARTS = 20;   // plan0..plan19. Seed 9 with songs and hints exceeds the original 16.

/** The restart setting holding part `k` of the plan (mod.toml's plan0 to plan19; a template string is not a setting id
 *  to the types). */
export function partKey(k: number): keyof ModSettings {
  return `plan${k}` as keyof ModSettings;
}
export function lockSeedParts(lock: (key: keyof ModSettings, why: string) => void): string | undefined {
  try {
    for (let k = 0; k < PARTS; k++) lock(partKey(k), "The seed maker writes this part. Choose a seed number to start a new seed.");
  } catch (error) { return String(error); }
}
export const PART_SIZE = 4096;
export const DROP_KEY = "Drop__DropActor";
/** Longshot's cap on one mod's declarations (the fake game's "a mod declares at most 1024 things"): on every Longshot
 *  before #3801, and on every one whose name does not say it has it. */
export const MAX_DECLARATIONS = 1024;
/** The cap since Longshot #3801 (game/crates/content/src/plan/mod.rs DECLS). With it came a second one, 12 MiB of JSON
 *  for all of a mod's declarations together; one alone was at most 64 KiB before it too. Neither is checked when a seed
 *  is made, as the count reaches 4,096 long before them. Measured on the 14 different content plans kept from game runs
 *  on this PC (2026-12-23), the largest 0.40 MB in 706 declarations:
 *  - all together: what a seed can have more of is items, actors and changes of one placement, each under 1 KB: 4,096 of
 *    them are under 4.1 MB. Patches and texts are one a game file, shelf or hint (at most 45 texts, 7 KB each), all of
 *    them 0.27 MB in the plan with the most; ten times that beside a full 4,096 is still under 12.58 MB (12 MiB);
 *  - one alone: the starting flags' patch, 27 KB, its flags a fixed list (flags.ts startBools, the shelves'); then the
 *    shelves' rows, 13 KB; a hint's text, 7 KB; a map file's patch, 6 KB (chests: chestpatch.ts CHESTS_A_PATCH).
 *  tools/declaration_budget.mjs measures both again (without the parts the game's files give). */
export const MORE_DECLARATIONS = 4096;
/**
 * The cap of the Longshot of this name (`version.longshot`; src/declmost.ts asks it for the one running). No feature
 * names #3801, so the name is all there is to go by: MORE_DECLARATIONS only on a Longshot known to have it. A cap taken
 * too high makes a seed the game refuses whole; one too low is what every seed had before.
 */
export function declarationLimit(longshot: string, since: LongshotSince | null = LONGSHOT_WITH_3801): number {
  return longshotHas(longshot, since) ? MORE_DECLARATIONS : MAX_DECLARATIONS;
}
/** What a stored seed of this many declarations is held with when a newer Longshot is all it needs: the first nightly is
 *  known, this Longshot's name says it is an older one, and the seed fits 4,096 and not 1,024. null: not known to be so.
 *  The words are the owner's (2026-12-23) and name the nightly alone, also once `since` has a release: naming the
 *  release too would need the owner's word. */
export function seedNeedsLongshot(needed: number, longshot: string, since: LongshotSince | null = LONGSHOT_WITH_3801): string | null {
  if (since === null || !longshotWithout(longshot, since) || needed <= MAX_DECLARATIONS || needed > MORE_DECLARATIONS) return null;
  return `This seed needs Longshot nightly-${since.nightly} or newer.`;
}

/** An item copy the content module declares (item()) so an item can show in a chest (plan step 3). */
export interface Copy {
  readonly id: string;          // the mod's own id for it (its game name is made of it)
  readonly item: string;        // the item the seed placed: chests holding it are given the copy
  readonly from: string;        // the game's item copied
  readonly model: string;       // modelOf() of this actor: the item's own look
  /** component -> path -> value: the copied item's strings that name what it was, made to name `item` (found at run
   *  time with read.component, so no game file's layout is shipped) */
  readonly components: Readonly<Record<string, Readonly<Record<string, string | number>>>>;
  /** components taken from another actor ([reference, actor]): the pose the ocarina copies take from the Gold Skulltula
   *  token (Python's HELD_TURN), so they turn over Link as the game's items do */
  readonly add?: readonly (readonly [string, string])[];
}

/** Held ocarinas copy a song without a DebugModelScale dictionary. Longshot can add
 * the dictionary, but cannot add its axes separately when their parent is missing.
 * Keep the saved plan and its restart comparison unchanged. */
export function copyComponents(cp: Copy) {
  const model = cp.components.ModelInfo;
  if (!model || !cp.item.startsWith("Item_Ocarina_")) return cp.components;
  const { "DebugModelScale/X": X, "DebugModelScale/Y": Y, "DebugModelScale/Z": Z, ...rest } = model;
  if (X === undefined || Y === undefined || Z === undefined) return cp.components;
  return { ...cp.components, ModelInfo: { ...rest, DebugModelScale: { X, Y, Z } } };
}

/** The token's AS graph is external and cannot be copied with add-from. Use an
 * Item with Rotate_Obj built in. Its Item prefix preserves the saved actor name.
 * Replace its pouch component with the original ocarina's, never the donor's.
 * Its pouch row keeps every field of the donor's but these. The item button's word (bug 1056): the game takes any one row
 * of a word for the button's item, and the seed's button showed the ocarina. Empty is what it reads from the ocarina's own
 * row, which has no such field ("Empty" is a word too, of a bottle's contents). And what makes it an ocarina (bug 1267): the
 * game puts one on Link as he gets it only when the row of the name it got, the copy's, is a KeyItem with the deal Ocarina;
 * as the seed's Material it lay in the bag and could not be played. Not stockable as the ocarina's own row, which has no such
 * field: the game reads false from that, and holds one at most. The thing in his hands is made, as he gets it, by the
 * row's equipment for his age, or by the name it got when there is none: right for the ocarina's own row, which names none,
 * and nothing at all for a copy's, so the copy's names the ocarina (a load goes by what he carries, and never lacked it).
 * The Master Sword's (bug 1268) is made from the Biggoron's Sword, whose rows name that weapon and not the item they are of:
 * Longshot renames none of it, and the bag, the hand and the back got the Biggoron's. The bag takes the row's ActorName, and
 * Link is given the equipment of his age: the sword's for both, as the donor's. Whether a child may wear it is the menu
 * table's to say (fixcheck.ts), by the bag's name. */
export function copyOptions(cp: Copy) {
  const worn: Readonly<Record<string, string | number | boolean>> = { AdultEquipment: actorPath(cp.item), ChildEquipment: actorPath(cp.item) };
  if (cp.item === "Item_Ocarina_Fairy" || cp.item === "Item_Ocarina_Time") {
    const fairy = cp.item === "Item_Ocarina_Fairy", label = fairy ? "Fairy Ocarina" : "Ocarina of Time";
    return {
      from: "Item_ScrubBusinessSeed", components: { ModelInfo: copyComponents(cp).ModelInfo },
      rows: { ActorInfo: { ActorName: cp.item } }, pouch: {
        AssignableItem: "", OcarinaTypeValue: fairy ? 1 : 2, PouchCategory: "KeyItem", PouchSpecialDeal: "Ocarina", PouchStockable: false, PouchTabCategory: "KeyItem",
        ...worn,
      },
      add: [{ ref: "PouchContentRef", from: cp.item }],
      name: { en: label }, getMessage: { en: `You got the ${label}!` },
    };
  }
  return {
    from: cp.from, components: copyComponents(cp),
    ...(cp.add?.length ? { add: cp.add.map(([ref, from]) => ({ ref, from })) } : {}),
    ...(cp.item === "Weapon_Sword_Master" ? {
      rows: { ActorInfo: { ActorName: cp.item } }, pouch: worn,
    } : {}),
  };
}

export interface Plan {
  readonly forestSkip?: boolean; // verified forest scene graph at seed creation
  readonly forestFade?: boolean; // and its two fades (forest.ts bridgeFades), absent in older seeds: served without the fade-in
  readonly forestView?: boolean; // and the camera step of tools/bridge_view.py in the gift's flow (forest.ts bridgeView, bug 1240)
  readonly videos?: number; // verified story video groups, absent in older seeds
  readonly practice?: number; // one bit per verified song exercise
  readonly v: number;
  readonly seed: number;
  readonly st: string;                                  // the settings' stamp
  readonly mk: string;                                  // which seed maker made it ("stand-in", "pipeline ...")
  readonly fp?: string;                                 // what it was made from: the game's flag list and this PC's data (main.ts fingerprint)
  readonly pl?: number;                                 // the placement it was made at
  readonly ph?: string;                                 // its items' and doors' hash when it was made (savefolder.ts planHash): which saves are its
  readonly options?: string;
  readonly nl?: true;                                   // No Logic is fixed when this seed is made
  readonly pn?: string;                                 // the Preset row when it was made (fixed.ts presetLabel), shown only
  readonly F: readonly string[];                        // map files
  readonly I: readonly string[];                        // item names
  /** chests: [file, placement id, item, its own item, the actor it becomes?] (the actor, an index in I, with Chest size
   *  matches contents only: chestsize.ts; a chest that keeps its item is in the plan only for its size) */
  readonly c: readonly (readonly [number, string, number, number, number?])[];
  readonly g: readonly (readonly [string, number])[];   // gifts: [key, item]
  readonly cp: readonly Copy[];
  readonly pouchBase?: number;
  readonly pouchStamp?: number;
  /** starting flags: the list's path, and [position, value] of its Bool and Int lists */
  readonly fl: {
    readonly t: string; readonly b: readonly (readonly [number, number])[]; readonly n: readonly (readonly [number, number])[];
    /** formulas set ([index in Data.BoolExp, steps]) and enums' starts ([index in Data.Enum, value]): flags.ts formulaSets */
    readonly f?: readonly (readonly [number, readonly (readonly (number | readonly [number, number])[])[]])[]; readonly e?: readonly (readonly [number, number])[];
    /** the shops' sold counts, positions in Data.Int, that a new game sets back (soldcounts.ts); a seed of 0.0.4 or older has none */
    readonly r?: readonly number[];
  } | null;
  /** the starting items: [name, its ammo or null, the ammo's count], given to a save that does not hold them */
  readonly si?: readonly (readonly [string, string | null, number])[];
  /** Dampe's race (src/race.ts): the flag its prize is known by, and the flow's questions to route to it */
  readonly rc?: RacePlan;
  /** stage F: Dungeon entrances and Boss shuffle (src/doors.ts) */
  readonly dr?: DoorsPlan;
  /** the shops' shelves (stage D, src/shops.ts) */
  readonly sh?: ShopPlan;
  /** stage B: the Gold Skulltulas' drops, their pick-ups, the lying pieces' looks and swaps (src/drops.ts) */
  readonly dp?: DropsPlan;
  /** Pot shuffle: each pot's drop and the pots' pick-ups, one a kind of item (src/pots.ts); none with it Off */
  readonly pt?: PotPlan;
  /** the dungeon items Anywhere: each spot's item by Longshot's name, its kind, and the key rings (src/keys.ts) */
  readonly dk?: KeysPlan;
  /** Shuffle the Master Sword: the pedestal's item, given at the first trip through time (src/pedestal.ts) */
  readonly pd?: string;
  readonly lessonMarks?: LessonMarks;
  readonly songs?: SongPlan;
  /** Triforce Hunt (first update, src/triforce.ts): [the pieces required, the pieces in the seed]; absent when off */
  readonly tf?: readonly [number, number];
}

/** The plan's text cut into PARTS settings, each "<tag>|<k>|<n>|<text>": a part of another plan is never joined in. */
export function toParts(plan: Plan): string[] {
  return partsOfText(JSON.stringify(plan));
}

// Z1|seed|payload keeps the seed visible to seedOfParts even after a torn write.
// Literals are printable ASCII. ~~ means ~ and ~!hhhh is one UTF-16 code unit.
// Other ~ tokens have three base-64 digits (ASCII 48..111), a 12-bit backwards
// distance followed by a 6-bit length minus five. Copies can overlap.
const MAX_TEXT = 256 * 1024;

/** The characters packed, or hashed, between two yields of partsSteps: about half a millisecond on one PC. */
export const PACK_STEP = 2048;
/** The steps in one frame at most, whatever the clock says (stones.ts POOL_FRAME_READS: a clock that stood still within a
 *  frame let a slice by time run on): about 5 ms on one PC. */
export const PACK_FRAME_STEPS = 12;

/** The text packed, a yield every PACK_STEP characters. Its state is its own: no part of it is seen before the end. */
function* packSteps(text: string): Generator<void, string, void> {
  const seed = /"seed":(\d+)/.exec(text)?.[1] ?? "";
  const last = new Uint32Array(65536);
  const chunks = ["Z1|" + seed + "|"];
  let start = 0, rest = PACK_STEP;
  for (let i = 0; i < text.length;) {
    if (i >= rest) { rest = i + PACK_STEP; yield; }
    const c = text.charCodeAt(i);
    // One candidate per prefix. Collisions only cost space. Check every character.
    const key = (((c * 31 + text.charCodeAt(i + 1)) * 31 + text.charCodeAt(i + 2)) * 31 + text.charCodeAt(i + 3)) & 65535;
    const prev = last[key] - 1;
    last[key] = i + 1;
    const d = i - prev;
    let len = 0;
    if (prev >= 0 && d <= 4095) {
      while (len < 68 && i + len < text.length && text.charCodeAt(prev + len) === text.charCodeAt(i + len)) len++;
    }
    if (len < 5 && c >= 32 && c < 126) { i++; continue; }
    if (start < i) chunks.push(text.slice(start, i));
    if (len >= 5) {
      chunks.push("~" + String.fromCharCode(48 + (d >> 6), 48 + (d & 63), 48 + len - 5));
      i += len;
    } else {
      chunks.push(c === 126 ? "~~" : "~!" + c.toString(16).padStart(4, "0"));
      i++;
    }
    start = i;
  }
  chunks.push(text.slice(start));
  const packed = chunks.join("");
  return packed.length < text.length || /[^\x20-\x7e]/.test(text) ? packed : text;
}

function unpack(payload: string): string | null {
  if (/[^\x20-\x7e]/.test(payload)) return null;
  // Keep only the latest window plus the current block in the working string.
  const blocks: string[] = [];
  let window = "", total = 0;
  for (let i = 0; i < payload.length;) {
    const end = payload.indexOf("~", i);
    if (end < 0) {
      window += payload.slice(i);
      break;
    }
    window += payload.slice(i, end);
    i = end + 2;
    const op = payload[end + 1];
    if (op === "~") window += "~";
    else if (op === "!") {
      const hex = payload.slice(i, i + 4);
      if (!/^[0-9a-f]{4}$/.test(hex)) return null;
      window += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else {
      if (i + 2 > payload.length) return null;
      const a = payload.charCodeAt(end + 1) - 48, b = payload.charCodeAt(i) - 48, c = payload.charCodeAt(i + 1) - 48;
      if ((a | b | c) >>> 6) return null;
      const d = a * 64 + b, len = c + 5;
      if (!d || d > window.length) return null;
      const pos = window.length - d;
      const copy = window.slice(pos, pos + len);
      window += d >= len ? copy : copy.repeat(Math.ceil(len / d)).slice(0, len);
      i += 2;
    }
    if (total + window.length > MAX_TEXT) return null;
    if (window.length >= 8192) {
      const n = window.length - 4096;
      blocks.push(window.slice(0, n));
      total += n;
      window = window.slice(n);
    }
  }
  return total + window.length <= MAX_TEXT ? blocks.join("") + window : null;
}

/** Split the serialized plan once, in one go (the tests, toParts). The entry's make: partsOverFrames. */
export function partsOfText(text: string): string[] {
  const steps = partsSteps(text);
  for (let r = steps.next(); ; r = steps.next()) if (r.done) return r.value;
}

/**
 * partsOfText over frames: the same parts, given only once they are whole. In one go a seed's text took 11 to 26 ms of one
 * frame on one PC (57 makes), and Longshot cuts a script at 50 ms: a PC two or three times slower would never get
 * its seed. A frame's share ends after SLICE_MS (shops.ts slicer, as the make's other work) or PACK_FRAME_STEPS steps.
 */
export async function partsOverFrames(text: string, wait: () => Promise<void>, now?: () => number): Promise<string[]> {
  const steps = partsSteps(text), work = slicer({ wait, now });
  let inFrame = 0, waits = 0;
  for (let r = steps.next(); ; r = steps.next()) {
    if (r.done) return r.value;
    if (++inFrame >= PACK_FRAME_STEPS) await work.wait();
    else await work.step();
    if (work.waits !== waits) { waits = work.waits; inFrame = 0; }
  }
}

/** The parts, a yield between its steps. The tag covers the stored format and seed. */
function* partsSteps(text: string): Generator<void, string[], void> {
  if (text.length > MAX_TEXT) throw new Error("the seed exceeds the uncompressed plan limit");
  const data = text.length <= PART_SIZE - 32 && /^[\x20-\x7e]*$/.test(text) ? text : yield* packSteps(text);
  let h = FNV_START;
  for (let at = 0; at < data.length; at += PACK_STEP) {
    if (at) yield;
    h = fnvOn(h, data, at, Math.min(at + PACK_STEP, data.length));
  }
  const tag = fnvTag(h);
  const room = PART_SIZE - 32;
  const n = Math.max(1, Math.ceil(data.length / room));
  if (n > PARTS) throw new Error("the seed needs " + data.length + " bytes, more than " + PARTS + " settings hold");
  const out: string[] = [];
  for (let k = 0; k < PARTS; k++) out.push(k < n ? tag + "|" + k + "|" + n + "|" + data.slice(k * room, (k + 1) * room) : "");
  return out;
}

/** Read just the first part, including plans with an unsupported PLAN_VERSION. */
export function seedOfParts(parts: readonly string[]): number | null {
  const m = /^[0-9a-f]{8}\|0\|\d+\|(?:Z1\||\{[^]*?"seed":)(\d+)/.exec(parts[0] ?? "");
  return m ? Number(m[1]) : null;
}

export function fromParts(parts: readonly string[]): Plan | null {
  const first = /^([0-9a-f]{8})\|0\|(\d+)\|/.exec(parts[0] ?? "");
  if (!first) return null;
  const tag = first[1], n = Number(first[2]);
  if (n < 1 || n > PARTS || n > parts.length) return null;
  let data = "";
  for (let k = 0; k < n; k++) {
    const head = tag + "|" + k + "|" + n + "|";
    const p = parts[k] ?? "";
    if (p.length > PART_SIZE || !p.startsWith(head)) return null;
    data += p.slice(head.length);
  }
  if (fnv(data) !== tag) return null;
  const packed = /^Z1\|(\d+)\|/.exec(data);
  const text = packed ? unpack(data.slice(packed[0].length)) : data;
  if (!text) return null;
  try {
    const p = JSON.parse(text) as Plan;
    return p && p.pl === NEW_PLACEMENT && (p.options === undefined || validOptions(p.options)) && p.v === PLAN_VERSION && typeof p.seed === "number" && Array.isArray(p.c) &&
      (!packed || Number(packed[1]) === p.seed) ? p : null;
  } catch {
    return null;
  }
}


/** Dampe's race's two flags (RaceWon, RaceOn), declared at every start */
export const RACE_DECLARATIONS = 2;

/**
 * The declarations the content module makes for a plan, by part (each item, patch, flag, change and modelOf counts:
 * Longshot's cap a mod, declarationLimit). The chests are a placements patch a map file (src/chestpatch.ts); a game
 * model is named once however many items show it (src/gamemodels.ts).
 * `own`: whether Longshot shows our own models (has(MODEL_FEATURE)), for the count of one start, as content.ts logs
 * it. Left out, the count for a seed, which must hold on every Longshot: our models' items counted, and the game
 * models named without them too (never fewer than a start declares; a few more than either Longshot's).
 */
export function declarationParts(plan: Plan, own?: boolean): Record<string, number> {
  return {
    chests: chestDeclarations(plan.c, plan.F),
    "item copies": plan.cp.length,
    "game models": gameModels(plan, own ?? false).length,
    "our models": own === false ? 0 : modelItems(plan).length,   // (counted for a seed on every Longshot: a plan outlives an update)
    flags: (plan.fl && (plan.fl.b.length || plan.fl.n.length) ? 1 : 0) + Object.keys(FLOW_FLAGS).length + RACE_DECLARATIONS,
    songs: (plan.lessonMarks?.ids.length ?? 0) + (plan.lessonMarks?.routes.length ?? 0) + (plan.rc?.q.length ? 1 : 0) +
      (plan.songs?.song_zelda ? melodies.size : 0) + songPatches(plan.songs).length,
    words: scrubTextPatches(plan).length + fairyWordPatches(plan).length + talonDeclarations(plan) + linePatches(plan).length,
    skips: practicePatches(plan.practice).length + videoPatches(plan.videos).length + (plan.forestSkip ? 2 : 0),
    doors: doorDeclarations(plan.dr),
    shops: shopDeclarations(plan.sh) + (plan.sh ? GAUGE_DECLARATIONS : 0),
    drops: dropDeclarations(plan.dp, plan.I, plan.dk?.r, plan.pt),
    pots: potDeclarations(plan.pt),
    "scrub shields": SHIELD_DECLARATIONS,
    "ways out": WAYS_OUT_DECLARATIONS,
    "Triforce Hunt": plan.tf ? TRIFORCE_DECLARATIONS : 0,
  };
}

/** How many declarations the content module makes for a plan, on any Longshot (declarationParts). */
export function declarations(plan: Plan): number {
  return Object.values(declarationParts(plan)).reduce((a, b) => a + b, 0);
}

/**
 * One seed's declarations, as the entry counts them to say whether it fits Longshot's cap (declarationLimit) at all:
 * the plan's own (declarations), its hints' (texts.ts textDeclarations) and the map fixes' (fixcheck.ts
 * fixDeclarations).
 */
export function seedDeclarations(plan: number, hints: number, fixes: number): number {
  return plan + hints + fixes;
}
/** The room the content module has for a plan's hints (declare_texts.ts declares them only when they fit it): what
 *  seedDeclarations leaves of the cap `most` (declarationLimit), so the hints fit here exactly when the entry said the
 *  seed fits. (Until
 *  2026-12-23 the entry added 3 and this took 2 away: Epona's alias and Dampe's race's two flags, which
 *  fixDeclarations and declarationParts count themselves.) */
export function hintsRoom(plan: number, fixes: number, most: number): number {
  return most - plan - fixes;
}

/** Builds a plan, its names numbered. */
export class PlanBuilder {
  private readonly files = new Map<string, number>();
  private readonly items = new Map<string, number>();
  readonly c: ([number, string, number, number] | [number, string, number, number, number])[] = [];
  readonly g: [string, number][] = [];
  cp: Copy[] = [];
  fl: Plan["fl"] = null;
  fp = "";
  /** the placement */
  pl = NEW_PLACEMENT;
  /** its items' and doors' hash (savefolder.ts planHash) */
  ph = "";
  options?: string;
  nl = false;
  pn?: string;
  si: [string, string | null, number][] = [];
  rc: RacePlan | null = null;
  private doors: DoorsPlan | null = null;
  private built = false;
  /** stage F's part: set before build() (main.ts make() builds once for Talon's lines; a part set after it would be left
   *  out of the plan without a word, so it is refused) */
  set dr(v: DoorsPlan | null) {
    if (this.built) throw new Error("the doors' part set after the plan was built: it would be left out");
    this.doors = v;
  }
  get dr(): DoorsPlan | null { return this.doors; }
  sh: ShopPlan | null = null;
  private drops: DropsPlan | null = null;
  /** stage B's part: set before build() too (the doors' rule) */
  set dp(v: DropsPlan | null) {
    if (this.built) throw new Error("the drops' part set after the plan was built: it would be left out");
    this.drops = v;
  }
  get dp(): DropsPlan | null { return this.drops; }
  dk: KeysPlan | null = null;
  /** Pot shuffle's part (src/pots.ts) */
  pt: PotPlan | null = null;
  pd: string | null = null;
  lessonMarks?: LessonMarks;
  songs?: SongPlan;
  tf: [number, number] | null = null;
  constructor(readonly seed: number, readonly st: string, readonly mk: string) {}
  private num(m: Map<string, number>, s: string): number {
    let i = m.get(s);
    if (i === undefined) m.set(s, (i = m.size));
    return i;
  }
  /** `kind`: the actor the chest becomes (Chest size matches contents), or none */
  chest(file: string, id: string, item: string, own: string, kind?: string): void {
    const row: [number, string, number, number] = [this.num(this.files, file), id, this.num(this.items, item), this.num(this.items, own)];
    this.c.push(kind ? [...row, this.num(this.items, kind)] : row);
  }
  /** a file's and an item's number (stage B's parts name them so) */
  file(file: string): number { return this.num(this.files, file); }
  item(item: string): number { return this.num(this.items, item); }
  gift(key: string, item: string): void {
    this.g.push([key, this.num(this.items, item)]);
  }
  build(): Plan {
    this.built = true;
    return { v: PLAN_VERSION, seed: this.seed, st: this.st, mk: this.mk, F: [...this.files.keys()], I: [...this.items.keys()],
      c: this.c, g: this.g, cp: this.cp, fl: this.fl, ...(this.fp ? { fp: this.fp } : {}), ...(this.pl ? { pl: this.pl } : {}), ...(this.ph ? { ph: this.ph } : {}), ...(this.si.length ? { si: this.si } : {}),
      ...(this.rc ? { rc: this.rc } : {}), ...(this.dr ? { dr: this.dr } : {}), ...(this.sh ? { sh: this.sh } : {}), ...(this.dp ? { dp: this.dp } : {}), ...(this.pt ? { pt: this.pt } : {}), ...(this.dk ? { dk: this.dk } : {}),
      ...(this.lessonMarks ? { lessonMarks: this.lessonMarks } : {}), ...(this.options ? { options: this.options } : {}), ...(this.nl ? { nl: true } : {}), ...(this.pn ? { pn: this.pn } : {}), ...(this.pd ? { pd: this.pd } : {}), ...(this.songs ? { songs: this.songs } : {}),
      ...(this.tf ? { tf: this.tf } : {}) };
  }
}

/** The plan's chests as { file, id, item, own, kind? }: own, the item the game has there; kind, the actor it becomes
 *  (Chest size matches contents), when its size changes. */
export function chestsOf(plan: Plan): { file: string; id: string; item: string; own: string; kind?: string }[] {
  return plan.c.map(([f, id, i, o, k]) => ({ file: plan.F[f], id, item: plan.I[i], own: plan.I[o], ...(k !== undefined ? { kind: plan.I[k] } : {}) }));
}

/** The plan's gifts: key -> item. */
export function giftsOf(plan: Plan): Map<string, string> {
  return new Map(plan.g.map(([k, i]) => [k, plan.I[i]]));
}

const FNV_START = 0x811c9dc5;
/** The hash `h` gone on over the text's characters from `from` to `to` */
function fnvOn(h: number, text: string, from: number, to: number): number {
  for (let i = from; i < to; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}
const fnvTag = (h: number): string => h.toString(16).padStart(8, "0");
const fnv = (text: string): string => fnvTag(fnvOn(FNV_START, text, 0, text.length));
