// The seed a save's records belong to. Every record the mod keeps in a save that means "done in this seed" is kept as
// { seed, v }: `seed` the identity of the seed in force when it was written, `v` the record itself. A record of another
// identity is not this seed's: it reads as absent, never applied (bug hunt of 2026-12-23, finding 2: a save of another
// seed ticked its gifts, lessons, pedestal and hunt's win in the seed in force).
//
// The identity is "<number>|p<placement>-<settings' hash>+<the plan's hash>", and two are compared by the number and the
// plan's hash: what lies where in the seed, which doors were moved and how a new game begins (savefolder.ts planHash, kept
// in the plan when it is made). Those are what a save fits or does not fit: the settings' hash changes for every seed with each setting an update
// adds, though the seed made is the same. A plan or a mark from before the hash was kept (2026-12-23) has none: that one
// is compared by the placement version and the settings' hash, as both were then (from the plan's stamp without the mod's
// build version). A save of another identity is held (saveguard.ts) with no way round it, so nothing else may be in it.
//
// The records kept so (STAMPED_KEYS): gifts, pedestal, rauruTrip, triforceWon, triforceTarget, adultStart, heartDebt,
// heard, heartContainers, wornGear. The save itself names its seed too (SAVE_SEED_KEY, written at a new game's first frames, with
// the Seed ID a player can paste). A save with no mark (one from before this), or one whose mark cannot be read, is
// taken as the seed in force's: its records that name no seed are re-written naming it, and both they and the mark
// say so (`old`, `adopted`); a save only taken under a seed is not held under another of the same placement (of another
// placement it is: ownerOf). Four older records name the seed by its number alone, in their own shape, and are left so:
// keyChests (keyplay.ts), potsDone (potplay.ts),
// looksDone and waitingPickups (pickswap.ts); they are not read or written in a save whose mark names another seed.
// swapsWaiting, swapsPaid and swapsLife (swaps.ts), picksPaid, looksWaiting and looksStray (pickswap.ts), pedestalTrip and
// ageSeen (pedestal.ts), doorAway (wayback.ts), shelvesSold, shelvesDone, shelvesCounted and shelfPaid (shopsales.ts), ammoPaid (ammopaid.ts) and
// triforceEnding (triforcewin.ts) are kept as
// { seed, v } too, and have named their seed from the first: no older one is to be adopted.
// So is giftsOnWay (holders.ts).

import { save } from "longshot/storage";
import { state } from "longshot/game";
import log from "longshot/log";
import { seedPart } from "./seedwords.ts";

export { seedPart };
/** A seed's identity: its number, its stamp's seed part and its plan's hash (the plan's `seed`, `st` and `ph`). */
export const seedIdentity = (seed: number | string, st: string, ph?: string): string => `${seed}|${seedPart(st)}${ph ? "+" + ph : ""}`;
/** The placement version an identity or a stamp names; null when it names none. */
export function placementOf(identity: string): number | null {
  const m = /^p(\d+)-/.exec(seedPart(identity.slice(identity.indexOf("|") + 1)));
  return m ? Number(m[1]) : null;
}
/** Whether two identities name two placements: one's seed cannot be made by the other's version of the mod. */
export function otherPlacement(a: string, b: string): boolean {
  const p = placementOf(a), q = placementOf(b);
  return p !== null && q !== null && p !== q;
}
/** The number of an identity (what the player knows a seed by). */
export const numberOf = (identity: string): string => identity.split("|")[0]!;
/** An identity's plan hash, "" in one from before it was kept. */
export const planOf = (identity: string): string => /\+([0-9a-f]{8})$/.exec(identity)?.[1] ?? "";
/** Whether two identities are one seed's: the number, and the plan's hash where both have one, else the stamp's seed part
 *  (one written with a build version in it reads as the same seed). */
export function sameIdentity(a: string, b: string): boolean {
  const pa = planOf(a), pb = planOf(b);
  if (pa && pb) return numberOf(a) === numberOf(b) && pa === pb;
  const norm = (x: string, plan: string): string => {
    const at = x.indexOf("|");
    return at < 0 ? x : seedIdentity(x.slice(0, at), x.slice(at + 1, plan ? -plan.length - 1 : undefined));
  };
  return norm(a, pa) === norm(b, pb);
}

/** The save's keys kept as { seed, v }. */
export const STAMPED_KEYS = ["gifts", "pedestal", "rauruTrip", "triforceWon", "triforceTarget", "adultStart", "heartDebt",
  "heard", "heartContainers", "wornGear"] as const;

/** A record naming its seed. `old`: it named none when its save was taken (adoption), so whose it was is not known: it
 *  goes with the save when that is taken again under another seed. */
export interface Stamped { seed: string; v: unknown; old?: true }
export const stamped = (identity: string, v: unknown, old = false): Stamped => (old ? { seed: identity, v, old: true } : { seed: identity, v });
export function isStamped(raw: unknown): raw is Stamped {
  return !!raw && typeof raw === "object" && !Array.isArray(raw) && typeof (raw as Stamped).seed === "string" && "v" in raw;
}
/** The save's key naming the seed it belongs to: { seed: identity, id: the Seed ID the player can paste }. */
export const SAVE_SEED_KEY = "seedOf";
/** `adopted`: the save had no mark and was taken as this seed's (adoption): it was not made under it for sure. */
export interface Mark { seed: string; id?: string; adopted?: true }
export const markOf = (identity: string, seedId: string, adopted = false): Mark =>
  ({ seed: identity, ...(seedId ? { id: seedId } : {}), ...(adopted ? { adopted: true as const } : {}) });
/** Whether a failure to read the save's notes is Longshot refusing them (NewerDataError): never a moment's, saveguard.ts. */
export const notesRefused = (e: unknown): boolean => (e as { name?: unknown } | null)?.name === "NewerDataError";
/** Whose a save is by its mark. "none": no mark, or one that cannot be read. "doubt": a mark of another seed that the
 *  save was only taken under (adopted), so it may be this seed's after all. Only "other" is held: a save made, as a new
 *  game, under another seed, or taken under one of another placement (bug 694: saves name their seed since placement 81,
 *  so a save that an 81 took is no seed's of a later placement; until then its old gifts and win became this seed's). */
export function ownerOf(mark: unknown, identity: string): "ours" | "other" | "none" | "doubt" {
  const seed = (mark as { seed?: unknown } | null)?.seed;
  if (typeof seed !== "string" || !/^\d+\|.+/.test(seed)) return "none";
  if (sameIdentity(seed, identity)) return "ours";
  return (mark as Mark).adopted === true && !otherPlacement(seed, identity) ? "doubt" : "other";
}
/** A record's value for the seed `identity`: undefined when there is none, when it names another seed, and when it names
 *  none: such a record (one from before they named a seed) becomes a seed's only by `adoption`, once a save. */
export function readStamped(raw: unknown, identity: string): unknown {
  return isStamped(raw) && sameIdentity(raw.seed, identity) ? raw.v : undefined;
}

/**
 * What a save with no mark, or one in doubt, becomes under the seed `identity`, as [key, value] to write in order: each
 * record that names no seed, and each that was taken so before (`old`, under whatever seed), re-written naming this one
 * and marked `old`; then the mark (last: a write that fails leaves the save to be taken again). `adopted`: the mark says
 * the save was taken, not made, under the seed (a save loaded from a slot; a new game's mark does not).
 */
export function adoption(data: (key: string) => unknown, identity: string, seedId = "", adopted = false): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const key of STAMPED_KEYS) {
    const raw = data(key);
    if (raw === null || raw === undefined) continue;
    if (!isStamped(raw)) out.push([key, stamped(identity, raw, true)]);
    else if (raw.old === true && !sameIdentity(raw.seed, identity)) out.push([key, stamped(identity, raw.v, true)]);
  }
  out.push([SAVE_SEED_KEY, markOf(identity, seedId, adopted)]);
  return out;
}

/** Every record of the save as it is now, whatever its key (standstill.ts): so each write of the save is putSave's. */
const records = new Map<string, unknown>();
/** Never in saves that are not the mod's own (setSeedInForce's `mayKeep`). */
export function putSave(key: string, v: unknown): void {
  if (!mayKeep()) return;
  save.set(key, v as never);
  records.set(key, save.get(key));
}
export function readHeld(): void {
  records.clear();
  // (notes that Longshot refuses, bug 693: none are known, saveguard.ts holds the save; a throw at a load is a fault)
  try { for (const key of save.keys()) records.set(key, save.get(key)); } catch { records.clear(); }
}
export const heldSave = (): [string, unknown][] => [...records];

/** The save's records are in standstill.ts's memory, and whether they go back is not sure yet: the save looks like a new
 *  game's and may be none, so nothing is marked, given or taken for it (seedplay.ts mayWrite). */
let away = false;
export const recordsAway = (): boolean => away;
export function setRecordsAway(on: boolean): void { away = on; }

/** `back`: no load, the records of the save played put back (standstill.ts). */
export interface Loaded { slot: number | null; playthroughId?: string; back?: true }
const readers: ((e: Loaded) => void)[] = [];
/** save.loaded for whatever reads a record of the save: told once more when the records were put back some time after the
 *  load (tools/test_late_starts.py), as of a load with no slot (standstill.ts), or of `slot` where the save was read from it
 *  just before (loadagain.ts). */
export const saveLoaded = { on: (fn: (e: Loaded) => void): void => { save.loaded.on(fn); readers.push(fn); } };
export function tellReaders(slot: number | null = null): void {
  for (const fn of readers) try { fn(slot === null ? { slot, back: true } : { slot }); } catch (e) { log.warn(`save seed: a reader of the records put back: ${e}`); }
}

let inForce: string | null = null, inForceId = "";
let live: () => boolean = () => true, keeps: () => boolean = () => true;
/** The seed played this session (main.ts, once, before anything reads a record), its Seed ID, and whether it is still
 *  the seed wanted (`isLive` false: another is being made or waits for a restart; play is held by main.ts then, and no
 *  save is marked, taken or held for a seed about to be replaced). `mayKeep` false: this start plays in saves that are
 *  not the mod's own (the player's), and no record is kept in them, whatever the seed. Until a seed is named (a test of
 *  one module alone) records are read and kept as they are. */
export function setSeedInForce(identity: string | null, seedId = "", isLive: () => boolean = () => true, mayKeep: () => boolean = () => true): void {
  inForce = identity; inForceId = seedId; live = isLive; keeps = mayKeep;
}
export const seedInForce = (): string | null => inForce;
const isLive = (): boolean => { try { return live(); } catch { return true; } };
const mayKeep = (): boolean => { try { return keeps(); } catch { return false; } };

/** saves taken as this seed's though they did not say so, loaded from a slot: `takeUnknown` hands them over once */
let unknown = 0;
export function takeUnknown(): boolean { const was = unknown > 0; unknown = 0; return was; }

/**
 * Whose the save played is: null this seed's, else its mark (another seed's: a save made under it). A save with no
 * mark, with one that cannot be read, or with another seed's mark that it was only taken under, is taken as this seed's
 * here (not when that seed is of another placement: held, ownerOf): its records that named no seed are re-written
 * naming this one and the mark is written, as adopted. That is
 * right for a save of this seed made before saves named theirs; it is wrong for a save of another seed made before
 * then, which cannot be told apart: each taking is counted (takeUnknown) and logged, and such a save is not held
 * under any seed of that placement. A new game is marked at its first frames, not adopted. Nothing is written on the title (no
 * playthrough there), nor while the seed in force is not the one wanted (a save that names another seed is said to be
 * another's then too: only the taking and the marking wait).
 * (A slot's mod data left behind the game's files by an interruption, Longshot's storage.md "Save timing", cannot be
 *  seen from here: a new game saved over another seed's slot then loads with that seed's mark and is held.)
 */
export function otherMarkOfSave(): Mark | null {
  if (inForce === null) return null;
  // (whose save is this: asked whatever seed is wanted now. Until 2026-12-23 "this seed's" was answered once another
  //  seed was wanted, which dropped the save's hold and every guard, and keepRecord wrote over the other seed's records)
  const mark = save.get(SAVE_SEED_KEY);
  const owner = ownerOf(mark, inForce);
  if (owner === "ours") return null;
  if (owner === "other") return mark as unknown as Mark;
  // (may I mark it: not while the seed in force is no longer the one wanted)
  if (away || !isLive()) return null;
  let slot: number | null = null;
  try { slot = save.slot(); } catch { slot = null; }   // (a Longshot that cannot say: as a new game, nothing counted)
  if (owner === "none" && slot === null && state().mode === "title") return null;
  const taken = owner === "doubt" || (slot !== null && !ownSlots.has(slot));
  const writes = adoption((key) => save.get(key), inForce, inForceId, taken);
  for (const [key, v] of writes) putSave(key, v);
  if (taken) {
    unknown++;
    log.info(`save seed: a save that ${owner === "doubt" ? `was taken under seed ${(mark as unknown as Mark).seed}` : "names no seed"} (slot ${slot ?? "none yet"}): taken as seed ${numberOf(inForce)}'s` +
      (writes.length > 1 ? `, its ${writes.slice(0, -1).map(([key]) => key).join(", ")} re-written naming it` : ""));
  }
  return null;
}
export const otherSeedOfSave = (): string | null => otherMarkOfSave()?.seed ?? null;
/** Whether the save played names another seed than the one in force. Read only: nothing is marked or taken, and the
 *  seed wanted now does not matter (seedplay.ts mayWrite). */
export function saveIsOthers(): boolean {
  if (inForce === null) return false;
  return ownerOf(save.get(SAVE_SEED_KEY), inForce) === "other";
}

/** The slots the game saved to while the records were away: those files name no seed, and were made under this one. */
const ownSlots = new Set<number>();
/** The records are back (standstill.ts): a slot known already is one saved to since the title, which forgot it. */
export function savedAway(): void {
  const mark = save.get(SAVE_SEED_KEY) as unknown as Mark | null;
  if (inForce === null || mark?.adopted === true || ownerOf(mark, inForce) !== "ours") return;
  try { const slot = save.slot(); if (slot !== null) ownSlots.add(slot); } catch { /* (not known: taken as before) */ }
}

/** Whether the save was taken as this seed's though it named none: maybe one begun before the mod. */
export const saveTaken = (): boolean => (save.get(SAVE_SEED_KEY) as unknown as Mark | undefined)?.adopted === true;

/** The save's record `key` for the seed in force, undefined when it has none of this seed's. */
export function recordOf(key: string): unknown {
  if (inForce === null) return save.get(key) ?? undefined;
  if (otherSeedOfSave() !== null) return undefined;
  return readStamped(save.get(key), inForce);
}
/** Keeps the save's record `key`, naming the seed in force. */
export function keepRecord(key: string, v: unknown): void {
  if (!mayKeep()) return;
  if (inForce === null) { putSave(key, v); return; }
  // (a save that names another seed keeps its own records: nothing of this seed is written over them. A save with no
  //  mark is named first. A record marked `old` stays so: whose its first entries were is still not known)
  if (otherSeedOfSave() !== null) return;
  const was = save.get(key);
  putSave(key, stamped(inForce, v, isStamped(was) && was.old === true && sameIdentity(was.seed, inForce)));
}
