// Pot shuffle's colour: a pot is blue while its item is there, and the ordinary pot from the next visit after it was taken.
//
// How. Of each of the game's eight pots that keep their item's mark (Obj_Pot_A_01 to _08) a copy is made with a blue picture
// of ours (look/pot_blue.png, drawn by tools/pot_skin.py from nothing), and the seed's pots, they alone, are that copy:
// same place, same id, so its reward, its mark in the save and its breaking are the pot's as ever. No pot of the game is
// recoloured, so one that holds nothing of the seed is never blue, whatever is refused or not found here (owner's rule;
// recolouring the game's own pots, tried 2026-12-26 as well, painted every pot of the design).
//   Once emptied, the game's own pot stands there: a twin at the same place with an id of its own, there only while a flag of
// ours is on (the map's own Presence, as the game has it on two pots and some 600 other things), and the blue pot only
// while it is off.
//   The flag is of this session alone. It is off at the start, off for anything not known, and set only for a pot whose item
// is taken in the save played (potpairsplay.ts): whatever goes wrong, a pot is there and blue.
//
// Left without a twin, and so blue also once emptied (`pair` false): a pot named by the map's logic (its AiGroups: one lets a
// second pot appear as it breaks, one is a Goron's stick, others are made with their room, whatever a condition says), one
// another thing is tied to (the red ice's; the supplies' clock is no tie: it lists pots that come and go), and one with a
// Presence of its own.
//
// A Presence can be added to a placement only by its number in the file, which neither module knows beforehand: the entry finds
// the numbers in the player's own files and hands them to the content module in hidden rows (PAIR_ROWS), as potsback.ts
// does, and reads the served files back at every start (`pairsHeld`): a pot whose pair is not exactly as meant never gets
// its flag set. No part of a seed: it moves no item, is counted after the seed, and is left out where it does not fit.
// Pure: the entry, the content module and the tests share it.

import type { ContentPatch } from "longshot/content";
import { fnv1a, MOD_ID } from "./fixed.ts";
import type { Byml } from "./fixcheck.ts";
import { POT_DONE_DROP, STICK_DROP, STICK_POTS } from "./pots.ts";
import { modWord } from "./race.ts";

/** The one switch: false, and nothing here is declared, read, noted or listened to. */
export const BLUE_POTS = true;

export const PAIR_ROWS = ["potPairs", "potPairs2", "potPairs3"] as const;
/** what each of them holds (mod.toml maxLength) */
export const PAIR_ROW_MOST = 4096;

/** The game's pot of a design, 1 to 8; its colour picture's name in the model. */
export const DESIGNS = 8;
export const potActor = (design: number): string => `Obj_Pot_A_0${design}`;
export const potPicture = (design: number): string => (design === 1 ? "Rock_Pot_A_Alb" : `Rock_Pot_A_0${design}_Alb`);
export const BLUE_PICTURE = "look/pot_blue.png";
const BLUE_ID = "BluePot";
/** A pot's own name, whether it is served blue or as the game has it. */
export const ownPot = (actor: string): string => { const n = /_BluePot([1-8])$/.exec(actor)?.[1]; return n ? potActor(Number(n)) : actor; };
/** A placement's design; 0: another pot (those that come back at once, the dream's), or none. */
export const designOf = (actor: unknown): number => Number(typeof actor === "string" ? /^Obj_Pot_A_0([1-8])$/.exec(actor)?.[1] ?? 0 : 0);
/** Whose ties to a pot do not matter: the clock that lists a map's supplies. */
const CLOCK = "SupplyItemResetSystemActor";

/** A pot of a map file: the low half of its id (no two of the game's pots share one), its number in the file, its room, its
 *  design, and whether it may have a twin. */
export interface Spot { readonly id: string; readonly at: number; readonly room: number | null; readonly design: number; readonly pair: boolean }
/** `gone`: the numbers of the placements our map fixes take out of the file. */
export interface PotFile { readonly file: string; readonly gone: readonly number[]; readonly spots: readonly Spot[] }
export interface Pairs { readonly list: string; readonly files: readonly PotFile[]; readonly again?: boolean }
/** The mod's note: the pots found (`again`: after a start that did not hold); or none to declare: "recount" (this start
 *  looks again), "stopped" (until the game or the mod's data is another). */
export interface PairsNote { readonly pairs?: Pairs; readonly state?: "recount" | "stopped" }

export const lowOf = (id: string): string => id.slice(-8);
/** The twin's id: the pot's and one (none of the game's placements has it; the start's check asks each file). */
export const twinOf = (id: string): string => (BigInt(`0x${id}`) + 1n).toString(16).padStart(16, "0");
export const pairFlag = (id: string): string => `${modWord(MOD_ID)}.Pot${id}`;
/** A map file's map as state().map names it. A map's other form ("KakarikoVillage_Adult_Alternative") is the same place. */
export const placeOf = (map: string): string => map.slice(map.lastIndexOf("/") + 1).replace(/_(Dynamic|Static)\..*$/, "").replace(/_Alternative$/, "");

type Step = () => Promise<void>;
type Node = Byml["root"];
const EACH = 32;   // (placements between two looks at the clock)

/** The ids of a file's logic: every thing its AiGroups name. */
function named(b: Byml): Set<string> {
  const out = new Set<string>(), groups = b.dict(b.root).get("AiGroups");
  for (const g of groups ? b.array(groups) : []) {
    const refs = b.dict(g).get("References");
    for (const r of refs ? b.array(refs) : []) { const n = b.dict(r).get("Reference"); if (n) out.add(String(b.value(n))); }
  }
  return out;
}

/** Where the things `ids` stand in a map file as the game has it: kept as the maps are read (storage.profile, STOOD_KEY), as a
 *  seed in force has them taken out and a note may have to be made then. */
export function placesOf(b: Byml, ids: ReadonlySet<string>): Record<string, number> {
  const out: Record<string, number> = {}, actors = b.dict(b.root).get("Actors");
  if (actors) for (const [at, a] of b.array(actors).entries()) { const id = String(b.value(b.dict(a).get("Hash")!)); if (ids.has(id)) out[id] = at; }
  return out;
}
export const STOOD_KEY = "potsStood";

/** A served map file's pots, by their numbers in the game's own; null: none, or the numbers cannot be known (things of
 *  `removed` are out of it already, and `stood`, where they were, does not name each). */
export async function potsIn(b: Byml, file: string, removed: ReadonlySet<string>, step: Step, stood: Readonly<Record<string, number>> = {}): Promise<PotFile | null> {
  const actors = b.dict(b.root).get("Actors");
  if (!actors) return null;
  const found: (Spot & { full: string })[] = [], gone: number[] = [], tied = named(b);
  let n = 0;
  for (const [at, a] of b.array(actors).entries()) {
    if (++n % EACH === 0) await step();
    const d = b.dict(a), id = String(b.value(d.get("Hash")!)), actor = String(b.value(d.get("Gyaml")!)), design = designOf(actor), links = d.get("Links");
    if (removed.has(id)) gone.push(at);
    if (links) {
      if (design) tied.add(id);
      if (actor !== CLOCK) for (const l of b.array(links)) { const to = b.dict(l).get("Dst"); if (to) tied.add(String(b.value(to))); }
    }
    if (!design) continue;
    const room = b.at(a, "Dynamic/DefaultDungeonRoomIndex");
    found.push({ full: id, id: lowOf(id), at, room: room ? Number(b.value(room)) : null, design, pair: !d.has("Presence") });
  }
  if (!found.length) return null;
  const cut = gone.length === 0 && removed.size > 0;
  if (cut) gone.push(...[...removed].map((id) => stood[id]).filter((n) => n !== undefined).sort((x, y) => x - y));
  if (gone.length !== removed.size) return null;
  // (each thing that stood before a pot moves it one up again)
  const own = (at: number): number => (cut ? gone.reduce((n, g) => (n >= g ? n + 1 : n), at) : at);
  return { file, gone, spots: found.map(({ full, ...s }) => ({ ...s, at: own(s.at), pair: s.pair && !tied.has(full) })) };
}

// ---- the note ----

const FORM = "1", MAP = /^Banc\/([A-Za-z0-9_/]+)\.bcett\.byml\.zs$/, LIST = /^GameData\/GameDataList\.Product\.\d+\.byml\.zs$/;
const NONE = 1295;   // (no room: "zz")
const b36 = (n: number, width: number): string => n.toString(36).padStart(width, "0");
/** The rows' texts; null: more than they hold. A pot is 13 characters: its id 7, its number 3, its room 2, its design
 *  (1 to 8 with a twin, a to h without). */
export function pairsNote(from: string, p: Pairs): string[] | null {
  const body = p.files.map((f) => [MAP.exec(f.file)?.[1] ?? "", f.gone.map((n) => b36(n, 1)).join(","), f.spots.map((s) =>
    b36(parseInt(s.id, 16), 7) + b36(s.at, 3) + b36(s.room ?? NONE, 2) + (s.pair ? String(s.design) : "abcdefgh"[s.design - 1])).join("")].join(":")).join(";");
  const text = [FORM, from, p.again ? 1 : 0, fnv1a(body), p.list, body].join("|");
  if (text.length > PAIR_ROWS.length * PAIR_ROW_MOST) return null;
  return PAIR_ROWS.map((_, k) => text.slice(k * PAIR_ROW_MOST, (k + 1) * PAIR_ROW_MOST));
}
export const pairsState = (from: string, state: "recount" | "stopped"): string[] => [[FORM, from, state].join("|")];
/** The note in the rows' values; null: none, another version's, or not one of ours. */
export function readPairs(from: string, rows: readonly unknown[]): PairsNote | null {
  const part = rows.map((r) => (typeof r === "string" ? r : "")).join("").split("|");
  if (part[0] !== FORM || part[1] !== from) return null;
  if (part.length === 3) return part[2] === "recount" || part[2] === "stopped" ? { state: part[2] } : null;
  if (part.length !== 6 || !LIST.test(part[4]) || fnv1a(part[5]) !== part[3]) return null;
  const files: PotFile[] = [];
  for (const row of part[5].split(";")) {
    const [name, gone, pots, more] = row.split(":");
    if (!name || pots === undefined || more !== undefined || !/^(?:[0-9a-z]{12}[1-8a-h])+$/.test(pots) || !/^(?:[0-9a-z]+(?:,[0-9a-z]+)*)?$/.test(gone)) return null;
    const spots: Spot[] = [];
    for (let k = 0; k < pots.length; k += 13) {
      const c = pots[k + 12], room = parseInt(pots.slice(k + 10, k + 12), 36), alone = "abcdefgh".indexOf(c);
      spots.push({ id: parseInt(pots.slice(k, k + 7), 36).toString(16).padStart(8, "0"), at: parseInt(pots.slice(k + 7, k + 10), 36), room: room === NONE ? null : room,
        design: alone < 0 ? Number(c) : alone + 1, pair: alone < 0 });
    }
    files.push({ file: `Banc/${name}.bcett.byml.zs`, gone: gone ? gone.split(",").map((x) => parseInt(x, 36)) : [], spots });
  }
  return files.length ? { pairs: { list: part[4], files, ...(part[2] === "1" ? { again: true } : {}) } } : null;
}

// ---- the declarations ----

/** The seed's pots that have a pair: [id, its map file]. */
export function pairsOf(p: Pairs, seeds: Iterable<string>): { id: string; file: string }[] {
  const low = new Map([...seeds].map((id) => [lowOf(id), id] as const));
  return p.files.flatMap((f) => f.spots.filter((s) => s.pair && low.has(s.id)).map((s) => ({ id: low.get(s.id)!, file: f.file })));
}

/** At most: the flags, the blue pots, a patch a map file. */
export const pairDeclarations = (p: Pairs): number => 1 + DESIGNS + p.files.length;

/** The patch of one map file. `before`: whether the fixes that take things out of it are applied before this patch.
 *  `blue`: the blue pot's actor of a design (none: that design stays the game's red, and has no pairs). */
export function filePatch(f: PotFile, seeds: ReadonlyMap<string, string>, blue: ReadonlyMap<number, string>, before: boolean): ContentPatch | null {
  const ops: Record<string, unknown>[] = [];
  for (const s of f.spots) {
    const actor = blue.get(s.design), id = seeds.get(s.id);
    if (!actor || id === undefined) continue;   // (no pot of the seed: as the game has it)
    const at = `Actors/${s.at - (before ? f.gone.filter((g) => g < s.at).length : 0)}`;
    const paint = { op: "set", path: `${at}/Gyaml`, value: actor };
    if (!s.pair) { ops.push(paint); continue; }
    const there = (off: boolean): unknown => ({ FlagName: pairFlag(id), IsCheckLazy: false, IsNegation: off });
    // (the pot copied whole, so its place is the pot's to the bit. Its drop is what is written here: Longshot's reward by
    //  place reaches only what the save keeps a mark of, and a twin has none. Emptied, a pot gives the green rupee; the three
    //  of the child's stick table give the stick by its name, as the ledge's pot does: the table has a green rupee for a child
    //  with no stick bag, bug 1265. With a full bag the stick lies there untaken)
    ops.push({ op: "add", path: "Actors/-", from: at, set: { Hash: { $add: 1 }, "Phive/Placement/ID": { $add: 1 }, SRTHash: parseInt(lowOf(twinOf(id)), 16), Presence: there(false),
      Dynamic: { Drop__DropActor: STICK_POTS.has(id) ? STICK_DROP : POT_DONE_DROP, ...(s.room === null ? {} : { DefaultDungeonRoomIndex: s.room }) } } });
    ops.push({ op: "add", path: `${at}/Presence`, value: there(true) }, paint);
  }
  return ops.length ? { target: f.file, description: "Willow Woods: a pot that holds its item is blue", ops } as unknown as ContentPatch : null;
}

/** What the content module gives (longshot/content's own, or a test's). */
export interface Declare {
  patch(def: ContentPatch): void;
  actor(def: never): string;
  /** the number the next patch gets, and the numbers of the fixes' patches that take things out of `file` */
  next(): number;
  removing(file: string): readonly number[];
}

/** Declares it all, in the order that leaves every pot there whatever is refused: the flags first (without them nothing
 *  else), then the blue pots, the files last. */
export function declarePairs(p: Pairs, seeds: Iterable<string>, d: Declare): { declared: number; pairs: number; refused: string | null } {
  let declared = 0, refused: string | null = null;
  const tried = <T>(f: () => T): T | null => { try { const v = f(); declared++; return v; } catch (e) { refused ??= e instanceof Error ? e.message : String(e); return null; } };
  const pairs = pairsOf(p, seeds), low = new Map([...seeds].map((id) => [lowOf(id), id] as const));
  if (!pairs.length) return { declared, pairs: 0, refused };
  const done = { declared: 0, pairs: 0 };
  if (tried(() => { d.patch({ target: p.list, description: "Willow Woods: which pots are emptied", flags: pairs.map(({ id }) => ({ op: "add", name: pairFlag(id), kind: "bool", reset: 8 })) } as unknown as ContentPatch); return true; }) === null) return { ...done, refused };
  const blue = new Map<number, string>();
  for (let k = 1; k <= DESIGNS; k++) {
    const name = tried(() => d.actor({ id: `${BLUE_ID}${k}`, from: potActor(k), skin: { [potPicture(k)]: BLUE_PICTURE } } as never));
    if (name) blue.set(k, name);
  }
  // (Longshot lays one mod's patches of a file in the order of their names as text: patched.ts)
  const name = (n: number): string => `patch-${n}.json`;
  for (const f of p.files) {
    const first = d.removing(f.file).map((n) => name(n) < name(d.next()));
    if (f.gone.length && (!first.length || first.includes(true) !== !first.includes(false))) continue;   // (some before, some after: its numbers are not known)
    const def = filePatch(f, low, blue, first.includes(true));
    if (def) tried(() => { d.patch(def); return true; });
  }
  return { declared, pairs: pairs.length, refused };
}

// ---- the start's check ----

/** Of the pots `ids` of a served file, those whose pair is exactly as meant: the pot there only while its flag is off, its
 *  twin once, at its place, not blue, only while it is on. `stray`: our conditions on anything else, and our blue pot on
 *  what is no pot of the seed (`seeds`). */
export async function pairsHeld(b: Byml, ids: readonly string[], seeds: ReadonlySet<string>, step: Step): Promise<{ held: string[]; stray: number }> {
  const meant = new Map(ids.flatMap((id) => [[id, `${pairFlag(id)}|true`], [twinOf(id), `${pairFlag(id)}|false`]] as [string, string][]));
  const seen = new Map<string, { n: number; ok: boolean; place: string }>(), ours = `${modWord(MOD_ID)}.Pot`;
  const actors = b.dict(b.root).get("Actors");
  let n = 0, stray = 0;
  const text = (v: Node | null): string => (v ? (v.t === 0xc0 ? b.array(v).map((x) => b.value(x)).join() : String(b.value(v))) : "");
  for (const a of actors ? b.array(actors) : []) {
    if (++n % EACH === 0) await step();
    const d = b.dict(a), id = text(d.get("Hash") ?? null), p = d.get("Presence"), want = meant.get(id);
    const flag = p ? text(b.at(p, "FlagName")) : "", blue = ownPot(text(d.get("Gyaml") ?? null)) !== text(d.get("Gyaml") ?? null);
    if (blue && !seeds.has(id)) stray++;
    if (want === undefined) { if (flag.startsWith(ours)) stray++; continue; }
    const has = p ? `${flag}|${text(b.at(p, "IsNegation"))}` : "", was = seen.get(id);
    seen.set(id, { n: (was?.n ?? 0) + 1, ok: has === want && text(p ? b.at(p, "IsCheckLazy") : null) === "false" && text(b.at(a, "Phive/Placement/ID")) === id && !(blue && want.endsWith("|false")), place: text(d.get("Translate") ?? null) });
  }
  return { stray, held: ids.filter((id) => { const x = seen.get(id), y = seen.get(twinOf(id)); return x?.n === 1 && y?.n === 1 && x.ok && y.ok && x.place === y.place; }) };
}
