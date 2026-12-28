// Comfort: Pots come back at once (the row "potsBack", On by default): broken pots
// are whole again as soon as Link has left the area. No part of a seed: it moves no item, and a seed's plan, stamp and
// Seed ID are the same with it. Pure: the entry, the content module and the tests share it.
//
// The game keeps one saved mark a placed thing in its flag list (Data.Bool64bitKey, sorted by the thing's id). The mark's
// ResetTypeValue says when the game wipes it, one bit an occasion: 1 at every change of map, 8 at a new game or before a
// load, 16 at the program's start, 64 with its area's slow clock (43,200 steps of play, about a day). Pots have 88
// (8 + 16 + 64): 89 adds the change of map, which the game's shop signs and fairies have. The game reads the number for
// nothing else, and Longshot tells a thing that comes back by its area's group (ExtraByte), which stays as it is, so a
// pot's break is told as before (items.checked, resets: true).
//
// Which entries: every pot of the maps (Obj_Pot_*) whose mark has 88 and a group: 499. The Dream World's 12 have no group,
// and the pots with another number or no mark stay as they are. 44 of the maps' pots with 88 are named by a logic file: 12
// are the Dream World's, the other 32 are in, as their coming back shuts nothing:
//   Ganondorf's hall 12, Ganon's Castle room 1 4, Spirit Temple room 1 8: made with their room, for Link's age or after a
//     scene; whether they are whole is read by nothing.
//   Bottom of the Well room 3, Forest Temple room 9, Gerudo Fortress, the Shadow Temple, one each: the same.
//   Ice Cavern rooms 1 and 7, one each: a flag "is crushed" that nothing sets or reads.
//   Forest Temple room 6, 1: broken, it lets a second pot with arrows appear; whole again, that starts over.
//   Goron City, 1 (the Deku Stick by the Goron): his scene when it is taken starts once, by a flag the save keeps; broken
//     again, he says a line of his.
//
// The pots' marks are found on the player's PC by the pots' ids, from the world the entry keeps (worldstore.ts), and their
// ids handed to the content module, which can read neither, in two hidden rows that restart it (NOTE_ROWS), as the plan's
// parts are. The patches name each mark by its own id (potsBackPatches), so whatever other mods add to the list, before
// ours or after, no other thing's mark is changed: one wiped at every change of map would bring a heart or a token back.
// (In the game's list no heart, heart container, token or chest has a group; every one of its 2,424 marks with a group has 88.)
// The entry reads the served list back at every start (readBack). More other things at 89 than there were without our
// patches (the note keeps how many) stops it for one start: the next one declares nothing, looks again and counts anew. A
// mod that sets 89 itself is known from then on. If the excess is there again at the next start that declares, it comes
// with our patches: stopped, until the list is another file, the mod's data or the game another version (FP), or the
// player starts once with the row Off and turns it On again. So it never comes and goes. Some or all of the pots' marks
// not at 89 (another mod's doing, or a start that declared nothing) harms nothing: it is said, and the patches are declared
// as ever, each only its own pot's.
// The seed never waits for any of this and is never held by it. Each frame's share of the work is the entry's slicer's
// (shops.ts: 8 ms, then the next frame).

import { fnv1a } from "./fixed.ts";
import { markList } from "./flags.ts";
import type { ContentPatch } from "longshot/content";

export const POTS_ROW = "potsBack";
export const NOTE_ROWS = ["potPlaces", "potPlaces2"] as const;
/** what each of them holds (mod.toml maxLength) */
export const NOTE_ROW_MOST = 4096;
/** the number of a pot that comes back with its area's slow clock, and the same with every change of map */
export const RESET_SLOW = 88, RESET_AT_ONCE = 89;

export const isPot = (actor: unknown): boolean => typeof actor === "string" && actor.startsWith("Obj_Pot_");

/** The pots' marks in the flag list `file`: their ids, ascending; and how many other things' marks had our number (89) in
 *  the list they were found in, one served without our patches: the game has none, another mod may. */
export interface PotMarks { readonly file: string; readonly ids: readonly string[]; readonly others: number; readonly again?: boolean }
/** The mod's own note: the marks to declare (`again`: counted anew after a stop, and no good start since), or no marks:
 *  "recount", nothing is declared at the next start, which looks again; "stopped", nor at any after it. */
export interface PotNote { readonly file: string; readonly marks?: PotMarks; readonly state?: "recount" | "stopped" }

/** The marks of the pots `ids` that come back slowly (their number as the game has it, or ours, where the list is served
 *  with the patches); null: none. `step`: between two pots, the next frame once this one's share is gone. */
export async function findPotMarks(file: string, bytes: ArrayBuffer, ids: Iterable<string>, step: () => Promise<void>): Promise<PotMarks | null> {
  const list = markList(bytes), found: string[] = [];
  for (const id of ids) {
    await step();
    const m = list.find(id);
    if (m && (m.reset === RESET_SLOW || m.reset === RESET_AT_ONCE) && m.group !== 0) found.push(m.id);
  }
  await step();
  return found.length ? { file, ids: found.sort(), others: (await readBack(bytes, found, step)).others } : null;
}

const FORM = "4";
const FILE = /^GameData\/GameDataList\.Product\.\d+\.byml\.zs$/;
const half = (hex: string): string => parseInt(hex, 16).toString(36).padStart(7, "0");
/** The rows' texts (NOTE_ROWS): the mod's data version, the file, a sum, the others, `again` and the ids, 14 characters each
 *  (499: about 7 KB); null: too many for the rows. */
export function marksNote(from: string, p: PotMarks): string[] | null {
  const text = [FORM, from, p.file, fnv1a([p.others, ...p.ids].join(",")), p.others, p.again ? 1 : 0, p.ids.map((id) => half(id.slice(0, 8)) + half(id.slice(8))).join("")].join("|");
  return text.length > NOTE_ROWS.length * NOTE_ROW_MOST ? null : NOTE_ROWS.map((_, k) => text.slice(k * NOTE_ROW_MOST, (k + 1) * NOTE_ROW_MOST));
}
export const stateNote = (from: string, file: string, state: "recount" | "stopped"): string[] => [[FORM, from, file, state].join("|")];
/** The note in the rows' values; null: none, another version's, or not one of ours. */
export function readNote(from: string, rows: readonly unknown[]): PotNote | null {
  const part = rows.map((r) => (typeof r === "string" ? r : "")).join("").split("|");
  if (part[0] !== FORM || part[1] !== from || !FILE.test(part[2])) return null;
  const file = part[2], state = part[3], others = Number(part[4]), all = part[6];
  if (part.length === 4) return state === "recount" || state === "stopped" ? { file, state } : null;
  if (part.length !== 7 || !/^\d{1,6}$/.test(part[4]) || !/^[01]$/.test(part[5]) || !/^(?:[0-9a-z]{14})+$/.test(all)) return null;
  const hex = (t: string): string => parseInt(t, 36).toString(16).padStart(8, "0"), ids: string[] = [];
  for (let k = 0; k < all.length; k += 14) ids.push(hex(all.slice(k, k + 7)) + hex(all.slice(k + 7, k + 14)));
  if (!ids.every((id, k) => id.length === 16 && (k === 0 || id > ids[k - 1])) || fnv1a([others, ...ids].join(",")) !== part[3]) return null;
  return { file, marks: { file, ids, others, ...(part[5] === "1" ? { again: true } : {}) } };
}

const LIST = "Data/Bool64bitKey", OURS = "Actors", KEPT = "Data/WillowPots";
/** How many declarations they are. */
export const POTS_PATCHES = 3;
/**
 * The patches: each pot's mark wiped at a change of map too, and no other thing's. An op that names a mark by its id is a
 * placement's (`hash`), which Longshot looks for in a file's list "Actors" by each entry's Hash: so the first patch copies
 * the marks there, the second sets the pots' numbers in the copy, each by its own id (one the list lacks is left out), and
 * the third puts the copy in the list's place. It takes the list away only after both are copied once more: with no copy
 * of ours there, the list's own goes back.
 *
 * Longshot applies them in the order of their names as text (patched.ts): `first` is the number the first declared of them
 * gets, and they are given in the order that makes their names' order this one. (In a wrong order no mark would change.)
 */
export function potsBackPatches(p: Pick<PotMarks, "file" | "ids">, first: number): ContentPatch[] {
  const description = "Willow Woods: pots come back at once", target = p.file;
  const steps: ContentPatch[] = [
    { target, description, ops: [{ op: "add", path: OURS, from: LIST }] },
    { target, description, placements: p.ids.map((id) => ({ op: "set", hash: `0x${id}`, path: "ResetTypeValue", value: RESET_AT_ONCE } as const)) },
    { target, description, ops: [
      { op: "add", path: KEPT, value: [] },
      { op: "add", path: `${KEPT}/-`, from: LIST },
      { op: "add", path: `${KEPT}/-`, from: OURS },
      { op: "remove", path: LIST },
      { op: "add", path: LIST, from: `${KEPT}/-` },
      { op: "remove", path: KEPT },
      { op: "remove", path: OURS },
    ] },
  ];
  const name = (k: number): string => `patch-${first + k}.json`;
  const order = steps.map((_, k) => k).sort((a, b) => (name(a) < name(b) ? -1 : 1)), out: ContentPatch[] = [];
  order.forEach((k, step) => { out[k] = steps[step]; });
  return out;
}

/**
 * The patches declared, one after the other, `first` the number the next patch gets. Longshot throws at one it refuses,
 * and an error that leaves the content module takes everything it declared with it, the seed too: so it is caught here,
 * one that takes a copy of ours away is declared in its place (the numbers after it stay as they were given out), and the
 * others go on. Without any one of the three no mark is changed, and the list is left as it was: only the third takes the
 * first's copy ("Actors") out again, so what stands in for it must; for another it does the same or, with no copy there,
 * does not apply. With that one refused as well, the later ones get other numbers, and their names' order may put the
 * third before the first: so the first is left out after that. (The third refused with its stand-in, and none after it, is
 * Longshot's limit alone, which content.ts keeps room for.) `refused`: the first refusal's words.
 */
export function declarePots(p: Pick<PotMarks, "file" | "ids">, first: number, declare: (def: ContentPatch) => void): { declared: number; refused: string | null } {
  const nothing: ContentPatch = { target: p.file, description: "Willow Woods: pots come back at once", ops: [
    { op: "remove", path: OURS }] };
  let declared = 0, tried = 0, refused: string | null = null;
  for (const def of potsBackPatches(p, first)) {
    const copies = "ops" in def && def.ops.some((op) => op.op === "add" && op.path === OURS);
    for (const one of copies && declared < tried ? [] : [def, nothing]) {
      try { declare(one); declared++; break; } catch (e) { refused ??= e instanceof Error ? e.message : String(e); }
    }
    tried++;
  }
  return { declared, refused };
}

/** marks read between two looks at the clock */
const MARKS_A_STEP = 64;
/** The list as the game is served it, every mark: how many of the pots `ids` come back at once (`held`), and how many
 *  other things' marks have our number (`others`; the game gives it to none). */
export async function readBack(bytes: ArrayBuffer, ids: readonly string[], step: () => Promise<void>): Promise<{ held: number; others: number }> {
  const list = markList(bytes), ours = new Set(ids);
  let held = 0, others = 0;
  for (let i = 0; i < list.n; i += MARKS_A_STEP) {
    await step();
    for (let k = i; k < Math.min(list.n, i + MARKS_A_STEP); k++) {
      const m = list.at(k)!;
      if (m.reset === RESET_AT_ONCE) { if (ours.has(m.id)) held++; else others++; }
    }
  }
  return { held, others };
}
