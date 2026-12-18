// Files the fixes ship (data/fixes.json: an asset patch's length and hash, make_fixes) that a seed's own patches also
// add rows to, so the game serves them bigger than they were made: the fix check (main.ts fixesHeld) takes each such
// table with what added the rows, and lets it be bigger, saying why. Stage D's shops add their shelves' rows to
// RSDB/ActorInfo and RSDB/PouchActorInfo (a shelf's actor and price, read back by check shops); stage B's drops add
// their pick-ups' rows to RSDB/PouchActorInfo (item()). PouchActorInfo is one of the fixes' files.

/** Tables a seed's patches add rows to: each a table's file in the game (RSDB/PouchActorInfo.Product.111.rstbl.byml.zs,
 *  as tablePath names it) or its bare name (RSDB/PouchActorInfo: all its files); `why` what added them, for the log. */
export interface Grown { readonly tables: readonly string[]; readonly why: string }

/** Whether `path` is one of `tables` (a file named whole, or a table's file by its bare name). */
export function isTableFile(path: string, tables: readonly string[]): boolean {
  return tables.some((t) => path === t || path.startsWith(`${t}.`));
}

/** What added rows to `path`, from `grown` (each that names it, joined), or null: none did. */
export function grownBy(path: string, grown: readonly Grown[]): string | null {
  const by = grown.filter((g) => isTableFile(path, g.tables)).map((g) => g.why);
  return by.length ? by.join(" and ") : null;
}
