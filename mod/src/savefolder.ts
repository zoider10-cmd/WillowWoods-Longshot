// The save folder a seed is played in (owner 2026-12-23: every seed gets its own, apart from the player's normal saves).
// mod.toml's `saves = "separate"` keeps the mod out of the player's own saves; saves.profile(name) chooses the mod's
// folder from the next start of the game on. The running game keeps the one it started in, which Longshot chose before
// this mod ran, so two things are held to here and in main.ts:
//
// - The folder chosen is always the STORED seed's: chosen just before a seed is stored, when a seed made this session is
//   put away or stored again, and at every start that finds a stored seed (a crash between the two, a profile whose
//   saves or settings were put back by hand, the first start after an update from a version without folders).
// - A seed is played only in its own folder. A start that finds itself in another one (the player's own saves too: the
//   mod turned on in the Mods tab of a running game) chooses the right one and asks for a restart, play held.
//
// The name is the seed's number and its plan's hash (planHash): what lies where, the doors moved, and how a new game of
// it begins (a save carries that: an adult start's switch would turn a child start's save adult). So it changes
// exactly when a save no longer fits the seed. Played on through an update of the mod, a seed keeps the plan it has, its
// hash with it; made again the same, from its Seed ID, it has the same hash and finds its saves; the same number under
// other settings or rules is another folder only when something lies elsewhere. The settings' hash is not in the name:
// a setting added by an update changes it for every seed. A plan from before the hash was kept is named by its stamp.
// The marks and the hold of a save of another seed (saveguard.ts) stay as they are: a folder can be copied by hand.

import { profile, saves } from "longshot/storage";
import { MOD_ID, fnv1a, startsAdult } from "./fixed.ts";
import { FROM_BEFORE, OTHER_SAVES } from "./titleseed.ts";
import type { SeedResult } from "./maker.ts";
import { numberOf, planOf } from "./saveseed.ts";

/** How a new game of the seed begins, where its saves carry it from then on: Link's age, and the ways open from the start
 *  (flags.ts startBools). Only what is on is named, so a way added by a later version changes no seed made without it.
 *  What only helps is left out (rupees, scenes skipped, the scarecrow): a save without it fits the seed all the same. */
export function beginsWith(seed: number, s: Readonly<Record<string, number | string>>): string[] {
  const door = Number(s.rando_open_door);
  return [startsAdult(seed, s) && "adult", door > 0 && `door ${door}`, !!s.rando_open_deku && "deku", !!s.rando_open_forest && "forest",
    Number(s.rando_letter) === 2 && "gate", Number(s.rando_ganon_bridge) === 1 && "bridge"].filter((x): x is string => !!x);
}

/** The hash of what a save has to fit: each check's item (a dungeon's item by its dungeon), the pedestal's, the starting
 *  items, the hunt's numbers, the doors and boss rooms moved, and `begins` (beginsWith). The same whatever order the maker
 *  lists them in, and never of what only shows or tells (words, looks, sizes, files). `gives`: with the test pins, if any. */
export function planHash(made: Pick<SeedResult, "gifts" | "drops" | "pots" | "keys" | "pedestal" | "start" | "doors">,
    gives: Iterable<readonly [string, string]>, hunt: readonly [number, number] | null = null, begins: readonly string[] = []): string {
  const rows = new Set<string>();
  const add = (kind: string, ...x: readonly (string | number | null)[]): void => { rows.add(kind + " " + x.join(" ")); };
  for (const [h, item] of gives) add("c", h, item);
  for (const [key, item] of made.gifts ?? []) add("g", key, item);
  for (const [, h, item] of made.drops?.skulls ?? []) add("s", h, item);
  for (const [h, , item] of made.drops?.swaps ?? []) add("w", h, item);
  for (const [, h, , item] of made.drops?.looks ?? []) add("l", h, item);
  for (const [h, item] of made.pots?.pots ?? []) add("p", h, item);
  for (const [h, named] of made.keys?.n ?? []) add("k", h, named);
  if (made.pedestal) add("m", made.pedestal);
  for (const [name, , count] of made.start ?? []) add("i", name, count);
  if (hunt) add("t", ...hunt);
  for (const how of begins) add("n", how);
  for (const [door, behind] of made.doors?.behind ?? []) if (door !== behind) add("d", door, behind);
  for (const [room, boss] of made.doors?.fights ?? []) if (room !== boss) add("b", room, boss);
  return fnv1a([...rows].sort().join("\n"));
}

/** The folder's name for a seed's identity ("771|p81-f683a192+0a1b2c3d" -> "seed-771-0a1b2c3d"; from before the plan's
 *  hash was kept, "771|p81-f683a192" -> "seed-771-p81-f683a192"). Longshot takes 1 to 64 of
 *  a-z, A-Z, 0-9, "-", "_" and ".". An identity of any other shape keeps what can be kept, and its hash, so that two
 *  identities never share a name (a folder's name is the same in capitals on Windows: such a shape is hashed too). */
export function seedFolder(identity: string): string {
  const plan = planOf(identity);
  if (plan && /^\d{1,10}\|/.test(identity)) return `seed-${numberOf(identity)}-${plan}`;
  const m = /^(\d{1,10})\|(p\d{1,6}-[0-9a-z]{1,16})$/.exec(identity);
  if (m) return `seed-${m[1]}-${m[2]}`;
  return `seed-${identity.replace(/[^0-9A-Za-z]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)}-x${fnv1a(identity)}`;
}

/** What is asked of Longshot (its storage.saves; the tests give their own). */
export interface SaveFolders {
  /** the saves this start plays in: `name` the folder's name this mod chose, null in its base folder or in saves it has
   *  no part in; `separate` false in the player's own, true in any mod's; `id` the folder's own name */
  current(): { readonly id: string; readonly name: string | null; readonly separate: boolean };
  /** chooses the folder from the next start on ("": the base one); whether this start plays in it. Throws when it
   *  cannot be kept. */
  profile(name: string): boolean;
}
let folders: SaveFolders = saves;
/** Tests only. */
export function setSaveFolders(io: SaveFolders): void { folders = io; }

/** Longshot's benchmark run plays in a folder of its own whatever a mod chose, emptied before it: no player's saves. */
const BENCHMARK = "system~benchmark";

/** Chooses the folder named `name` ("" the base one) from the next start of the game on, and says whether this start
 *  plays in it. Throws when the choice cannot be kept. Longshot says why to nobody ("... cannot be called from here",
 *  whatever the reason), so no refusal is taken for a harmless one: play waits. */
export function chooseFolder(name: string): boolean {
  return folders.profile(name) || folders.current().id === BENCHMARK;
}

/** The name of the folder this start plays in, "" when it is no seed's. */
export function folderNow(): string {
  try { return folders.current().name ?? ""; } catch { return ""; }
}

/** Whether this start's saves are not this mod's: the player's own, or another mod's (this one turned on in a running
 *  game). Longshot names a folder after every mod it belongs to, "owner~name" or "owner~name@<the name it chose>" with "+"
 *  between, and hashes too long a name, which then tells nothing: true, as when it cannot be told. */
export function ownSaves(): boolean {
  try {
    const { id, name, separate } = folders.current();
    if (!separate) return true;
    const mine = MOD_ID.replace("/", "~");
    return name === null && id !== BENCHMARK && !id.split("+").some((part) => part.split("@")[0] === mine);
  } catch { return true; }
}

/** The profile's record of the folders each seed's starts were in: { the name chosen: [Longshot's own names, the last start's last] }. */
export const FOLDERS_KEY = "saveFolders";
const NAMES_MOST = 50, FOLDERS_MOST = 8;
/** The record with this start's folder in it, and the folders of the seed's earlier starts that are not this one. */
export function foldersOf(kept: unknown, name: string, id: string): { kept: Record<string, string[]>; earlier: string[] } {
  const rows = Object.entries(kept && typeof kept === "object" && !Array.isArray(kept) ? kept as Record<string, unknown> : {})
    .filter((x): x is [string, string[]] => Array.isArray(x[1]) && x[1].every((v) => typeof v === "string"));
  const earlier = (rows.find(([k]) => k === name)?.[1] ?? []).filter((v) => v !== id);
  const out = [...rows.filter(([k]) => k !== name).slice(1 - NAMES_MOST), [name, [...earlier, id].slice(-FOLDERS_MOST)] as [string, string[]]];
  return { kept: Object.fromEntries(out), earlier };
}
/**
 * Longshot plays in one folder of all the mods on that have saves of their own, so turning another such mod on or off
 * opens another folder under the same name of ours: the seed's saves made before are not in the list, and nothing says
 * why. Kept for each seed, and said for the log, the plain line first (a line is cut at 239 characters); nothing while
 * its starts were all in one folder.
 */
export function otherFolders(name: string, seed: number): string[] {
  try {
    const now = folders.current();
    if (now.name !== name) return [];   // (a fake game with no folders)
    const { kept, earlier } = foldersOf(profile.get(FOLDERS_KEY), name, now.id);
    profile.set(FOLDERS_KEY, kept);
    if (!earlier.length) return [];
    return [`save folder: seed ${seed} was in other saves at an earlier start: another mod with its own saves was turned on or off since. ` +
      "Saves made there are not listed now; with the mods as they were they are listed again",
    `save folder: this start is in "${now.id}"`, ...earlier.map((id) => `save folder: an earlier start was in "${id}"`)];
  } catch (e) { return [`save folder: the folders of seed ${seed}'s starts are not known: ${String(e)}`]; }
}

/** The words for a stored seed found out of its own folder. From before the update only in the mod's base folder: the one
 *  a game opens that has never had a seed's chosen, and `hashed` false: the seed was stored by a version without folders. */
export const movedWords = (hashed: boolean): string => (!hashed && !ownSaves() && folderNow() === "" ? FROM_BEFORE : OTHER_SAVES);
