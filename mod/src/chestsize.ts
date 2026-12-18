// Chest size matches contents (the owner's rando_chest_size 1): a chest of the shuffle holding a major item is a big
// chest, any other a small one, as Way 1 made them (rando_seed.py 3752-3830, chest_kinds and chest_major, frozen at
// Hookshot ef7532a2): the placement's actor (Gyaml) swapped between Obj_TBox_A_01 (small) and Obj_TBox_A_02 (big), the
// NoBake twins kept NoBake. Its hash, Dynamic (the item, its flags), place and links stay; the logic files name a chest
// only as a label tied to its hash by the map's AiGroups (found 2026-11-20 in FireTemple_Static), so they follow. Moves
// no item. Not swapped, as in Way 1: the special kinds (A_03, A_04, A_06, the Lens's, the pedestals, memo11), which are
// their own puzzles. Way 2 does it with the chest's own change() (content.ts): `actor` beside its Drop__DropActor, so a
// resized chest whose item the seed moved costs no declaration more; one that keeps its item costs one.
// Pure: the worker (pipe.ts), the entry, the content module and the tests share it.

/** small -> big (rando_seed.py CHEST_SIZES) */
export const CHEST_SIZES: Readonly<Record<string, string>> = { Obj_TBox_A_01: "Obj_TBox_A_02", Obj_TBox_A_01_NoBake: "Obj_TBox_A_02_NoBake" };
/** big -> small (CHEST_SMALL) */
export const CHEST_SMALL: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(CHEST_SIZES).map(([s, b]) => [b, s]));

/** Whether a chest holding `item` is made big (chest_major): a gating item of the seed's rules (PROGRESSION as main()
 *  made it for this seed: makeSeed's `progression`), a song, or magic. A dungeon item by its plain name is not (Way 1's
 *  rule: the rules count a key by its tag, not by the item). */
export const KEY_CHESTS_FROM = 66;
/** The seed's own facts for keys' chests: from KEY_CHESTS_FROM (the owner, 2026-12-13) a Boss Key is a big chest, and a
 *  key ring (a dungeon's small key with Key rings on) too; a seed made before is made again as it was. */
export interface KeyChests { readonly placement: number; readonly keyrings: boolean }
export function chestMajor(item: string, progression: ReadonlySet<string>, keys?: KeyChests): boolean {
  if (keys && keys.placement >= KEY_CHESTS_FROM && (item.startsWith("Item_Dungeon_BossKey") || (keys.keyrings && item.startsWith("Item_Dungeon_SmallKey")))) return true;
  return progression.has(item) || item.startsWith("Item_Melody_") || item === "Item_MagicMeter" || item === "Item_FairyBless_MPDouble";
}

/** The actor a chest of actor `gyaml` holding `item` becomes, or null when it stays (another kind, or the right size). */
export function chestKind(gyaml: string, item: string, progression: ReadonlySet<string>, keys?: KeyChests): string | null {
  const kind = chestMajor(item, progression, keys) ? CHEST_SIZES[gyaml] ?? gyaml : CHEST_SMALL[gyaml] ?? gyaml;
  return kind !== gyaml ? kind : null;
}

/** Whether an actor is a chest kind this setting resizes. */
export function sizable(gyaml: string): boolean {
  return gyaml in CHEST_SIZES || gyaml in CHEST_SMALL;
}

interface WorldLike {
  readonly files: readonly { readonly rel: string; readonly actors: readonly { h?: string; h32?: boolean; g?: string; d?: readonly (readonly [string, number, unknown])[] }[] }[];
}

/** Each chest of `gives` resized, by "file|hash" -> the actor it becomes (chest_kinds over every map file): a placement
 *  with a Drop__DropActor text whose hash the seed gives an item, of a kind CHEST_SIZES swaps. */
export function kindsOf(world: WorldLike, gives: Iterable<readonly [string, string]>, progression: ReadonlySet<string>, keys?: KeyChests): Map<string, string> {
  const item = new Map(gives);
  const out = new Map<string, string>();
  for (const f of world.files) {
    for (const a of f.actors) {
      if (!a.h || a.h32 || !item.has(a.h) || typeof a.d?.find(([k]) => k === "Drop__DropActor")?.[2] !== "string") continue;
      const kind = chestKind(a.g ?? "", item.get(a.h)!, progression, keys);
      if (kind) out.set(`${f.rel}|${a.h}`, kind);
    }
  }
  return out;
}
