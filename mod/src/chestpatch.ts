// The chests' changes as placements patches, one a map file (2026-12-23, the owner's "we will move chests to one patch
// per map file ourselves"). Longshot counts each change() as a declaration of its own, 1,024 a mod at most
// (game/crates/content/src/plan/mod.rs DECLS), and a seed has about 198 chests in about 64 map files. A change() is
// written by Longshot as set ops of one placements patch a map file (plan/outputs.rs change_patches: the actor's
// "Gyaml" first, then "Dynamic/<key>" for each param, the changes in their order); the same ops given as patch()
// placements are one declaration a file, with the same ops in the same order. The content module declares them after
// every other patch, so no other patch's file name ("patches/patch-<k>.json", the order Longshot lays one file's
// patches in) moves; the chests' own place among a map file's patches is another than a change()'s was, which changes
// nothing while no other patch sets a chest's Gyaml or Drop__DropActor (tools/chest_patch_same.mjs looks). Pure (no Longshot import): the content
// module, the plan's count and the tests share it.

/** What a chest's change() was given: its placement, the keys of its Dynamic and the actor it becomes. */
export interface ChestChange {
  readonly file: string;
  readonly placement: string;
  readonly params?: Readonly<Record<string, string>>;
  readonly actor?: string;
}

/** One op of a placements patch (docs/modding/files.md, "Placements in a map"). */
export interface ChestOp { readonly op: "set"; readonly hash: string; readonly path: string; readonly value: string }
export interface ChestPatch { readonly target: string; readonly description: string; readonly placements: ChestOp[] }

/** What a chest gives in place of its Drop__DropActor when Link owns its Drop__CheckActor already. */
export const STANDIN_KEY = "Drop__DropActor_Substitute";
/** The chests of the shuffle whose placement has it, in every map file they are in (tools/chest_standin_check.mjs holds
 *  the list against the maps). An op on a placement without the key would not apply. The Training Ground's 44db1a33 has
 *  it too and is no chest of the shuffle. */
const STANDIN_CHESTS: ReadonlySet<string> = new Set([
  "686c7d83d07add16", "a0bdd6b7a2265cb1",   // Dodongo's Cavern: a Deku Shield owned
  "0c2484b6cc20b4cd", "49adff86edcadf65",   // the Bottom of the Well, the Spirit Temple: the same
  "eab569abb9d4d59a",                       // the Graveyard (child and adult): the Hylian Shield
  "a223e49f14d4546f", "95180dd9690395e4",   // the Training Ground: the Bow
]);
/** The seed's item in a chest's second content too, for a chest that has one: else whoever owns the thing it asks for
 *  gets the game's rupee or ammo, and the item is lost (bug 785). A reward by the location replaces either. */
export const standIn = (id: string, name: string): Record<string, string> => (STANDIN_CHESTS.has(id) ? { [STANDIN_KEY]: name } : {});

/** Chests in one patch, at most: three ops a chest of at most some 170 bytes each, so a patch stays far under Longshot's
 *  64 KiB a declaration (DEF_MAX) and 10,000 ops a patch. A map file with more gets a second patch (none has: the
 *  fullest has under 30). */
export const CHESTS_A_PATCH = 100;

/** The ops Longshot's change() writes for one change, in its order: the actor, then each param. */
export function chestOps(c: ChestChange): ChestOp[] {
  const hash = `0x${c.placement}`;
  const ops: ChestOp[] = [];
  if (c.actor !== undefined) ops.push({ op: "set", hash, path: "Gyaml", value: c.actor });
  for (const [k, v] of Object.entries(c.params ?? {})) ops.push({ op: "set", hash, path: `Dynamic/${k}`, value: v });
  return ops;
}

/** The map files of chests, each with how many chests, in the chests' order. */
function byFile<T>(chests: readonly T[], fileOf: (c: T) => string): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const c of chests) {
    const f = fileOf(c);
    const list = by.get(f);
    if (list) list.push(c);
    else by.set(f, [c]);
  }
  return by;
}

/** The placements patches of the chests' changes: one a map file, the files and each file's chests in the changes'
 *  order. A change that changes nothing is refused, as change() refuses it: the error names the chest and its map. */
export function chestPatches(changes: readonly ChestChange[]): ChestPatch[] {
  const out: ChestPatch[] = [];
  for (const [target, list] of byFile(changes, (c) => c.file)) {
    for (let at = 0; at < list.length; at += CHESTS_A_PATCH) {
      const placements: ChestOp[] = [];
      for (const c of list.slice(at, at + CHESTS_A_PATCH)) {
        const ops = chestOps(c);
        if (!ops.length) throw new Error(`the chest ${c.placement} in ${c.file} changes nothing: neither its item nor its size`);
        placements.push(...ops);
      }
      out.push({ target, description: `Willow Woods: the chests of ${mapName(target)}`, placements });
    }
  }
  return out;
}

/** A map file's name without its folder and ending ("KokiriForest_Child_Dynamic"), for a patch's description. */
export function mapName(file: string): string {
  return file.replace(/^.*\//, "").replace(/\.bcett\.byml\.zs$/, "");
}

/** How many declarations the chests are: the patches chestPatches makes of them, counted from the plan's own rows
 *  ([file's number, ...]) and its files' names without making them (by name, as the patches are: two numbers of one
 *  name are one map file). */
export function chestDeclarations(c: readonly (readonly [number, ...unknown[]])[], files: readonly string[]): number {
  let n = 0;
  for (const list of byFile(c, (row) => files[row[0]] ?? `#${row[0]}`).values()) n += Math.ceil(list.length / CHESTS_A_PATCH);
  return n;
}
