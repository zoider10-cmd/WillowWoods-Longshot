// Dungeon keys, Boss Keys, maps and compasses Anywhere, with key rings (the owner's rando_keys 2, rando_boss_keys 1,
// rando_keyrings 1). The seed maker names a dungeon item plainly (Item_Dungeon_SmallKey) and says whose it is in
// dungeon_items.txt (decisions.owners); the game counts the plain item for the dungeon Link is in, outside one for none.
// Longshot names a dungeon's own by `Item_Dungeon_<Kind>_<dungeon>` (its DungeonInfo folder): a mod's grant of that name
// counts it for that dungeon, and #3862 (5fa3f20aa) lets a game chest's reward by place be one. So each spot of the seed
// with a dungeon item is told its name here (the worker: pipe.ts keysOf), and every way Way 2 gives the item gives the
// named one:
// - a chest: its Drop__DropActor stays the plain item (the chests' read-back), and a reward by its location names the
//   dungeon (keyplay.ts); a chest's reward gives one, so a key ring's other keys are granted after (keyplay.ts);
// - a lying piece or container, a look, a Gold Skulltula's pick-up: the mod's own grant (swaps.ts, pickswap.ts) of the
//   named item, a ring's count at once (grantCount);
// - a gift and a shop's shelf: TEMPORARY, until Longshot lets an event's gift be a dungeon's item in place of another
//   item: the gift gives the plain item
//   (counted for none outside a dungeon) and keyplay.ts counts the named one when the gift is ticked, as Way 1's keys.ts
//   did, taking back what the game counted for the dungeon Link was in.
// Pure (no Longshot import): the worker, the entry, the swaps and the tests share it.

/** The game's own dungeon items (the seed maker's DUNGEON_ITEMS): each kind's plain actor. */
export const PLAIN_KINDS = ["Item_Dungeon_SmallKey", "Item_Dungeon_BossKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"] as const;
export const SMALL_KEY = "Item_Dungeon_SmallKey";

/** Where a spot with a dungeon item is: c a chest, s a Gold Skulltula, p a lying piece or container (its swap), g a gift,
 *  h a shop's shelf, x none of the mod's (the item would be lost: said). */
export type KeySpot = "c" | "s" | "p" | "g" | "h" | "x";

/** The plan's part (plan.ts `dk`): each spot's named item and kind, and each dungeon's key ring size (keyrings.txt). */
export interface KeysPlan {
  readonly n: readonly (readonly [hash: string, named: string, kind: KeySpot, page?: string])[];
  readonly r: readonly (readonly [dungeon: string, keys: number])[];
}

/** Longshot's name of `item` (a plain dungeon item) for `dungeon`; any other item as it is. */
export function namedItem(item: string, dungeon: string | null | undefined): string {
  return dungeon && (PLAIN_KINDS as readonly string[]).includes(item) && /^[A-Za-z0-9]+$/.test(dungeon) ? `${item}_${dungeon}` : item;
}

const NAMED = /^(Item_Dungeon_(?:SmallKey|BossKey|Map|Compass))_([A-Za-z0-9]+)$/;

/** Whether a name is a dungeon's item by Longshot's name. */
export function isNamed(name: string): boolean { return NAMED.test(name); }

/** The game's plain item of a named one (its model, its pouch, a chest's Drop__DropActor); any other name as it is. */
export function plainOf(name: string): string {
  const m = NAMED.exec(name);
  return m ? m[1] : name;
}

/** The dungeon a named item counts for, or null. */
export function dungeonOf(name: string): string | null {
  const m = NAMED.exec(name);
  return m ? m[2] : null;
}

/** Key rings: a dungeon's small keys of the shuffle are all one item, worth all its keys (keyrings.txt). */
let rings = new Map<string, number>();
export function setRings(r: readonly (readonly [string, number])[] | undefined | null): void {
  rings = new Map((r ?? []).filter(([, n]) => Number.isInteger(n) && n > 0) as [string, number][]);
}
/** How many keys a named small key is: its ring's, else one; any other item one. */
export function grantCount(name: string): number {
  if (plainOf(name) !== SMALL_KEY) return 1;
  return rings.get(dungeonOf(name) ?? "") ?? 1;
}

/** grantCount by a seed's own rings: the content module runs before setRings. */
export function grantCountIn(name: string, r: readonly (readonly [string, number])[] = []): number {
  return plainOf(name) === SMALL_KEY ? Math.max(1, r.find(([d]) => d === dungeonOf(name))?.[1] ?? 1) : 1;
}

/** keyrings.txt's lines ("ForestTemple|5"), as [dungeon, keys]. */
export function ringsOfText(text: string | null | undefined): [string, number][] {
  return String(text ?? "").split(/\r?\n/).map((l) => l.trim().split("|")).filter((p) => p.length === 2 && /^\d+$/.test(p[1]))
    .map(([d, n]) => [d, Number(n)] as [string, number]);
}

const DUNGEON_WORDS: Readonly<Record<string, string>> = {
  InsideTheDekuTree: "the Deku Tree", DodongoCavern: "Dodongo's Cavern", InsideJabuJabuBelly: "Jabu-Jabu's Belly",
  InsideJabuJabu: "Jabu-Jabu's Belly",   // (never the game's folder, which is InsideJabuJabuBelly: kept for a name made before)
  ForestTemple: "the Forest Temple", FireTemple: "the Fire Temple", WaterTemple: "the Water Temple", ShadowTemple: "the Shadow Temple",
  SpiritTemple: "the Spirit Temple", BottomOfTheWell: "the Bottom of the Well", IceCavern: "the Ice Cavern",
  GerudoTrainingGround: "the Gerudo Training Ground", InsideGanonCastle: "Ganon's Castle", GanonCastle: "Ganon's Castle",
};
/** A dungeon's name in words ("ForestTemple" -> "the Forest Temple"). */
export function dungeonWords(dungeon: string): string {
  return DUNGEON_WORDS[dungeon] ?? dungeon.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/** A dungeon's name where it stands alone or first ("Bottom of the Well", "Forest Temple": a notice's, a label's, the
 *  tracker's KEYS FOUND). */
export function dungeonTitle(dungeon: string): string {
  return dungeonWords(dungeon).replace(/^the /, "").replace(/^./, (c) => c.toUpperCase());
}

/** The words for a named item: the banner, the pick-up's name and get message. `count`: how many keys it gives. */
export function keyWords(name: string, count = grantCount(name)): string {
  const d = dungeonOf(name);
  if (!d) return name;
  const of = dungeonWords(d);
  switch (plainOf(name)) {
    case SMALL_KEY: return count > 1 ? `You got the key ring of ${of} (${count} keys)!` : `You got a small key of ${of}!`;
    case "Item_Dungeon_BossKey": return `You got the Boss Key of ${of}!`;
    case "Item_Dungeon_Map": return `You got the map of ${of}!`;
    default: return `You got the compass of ${of}!`;
  }
}

/** A named item's short label (a pick-up's name: "Forest Temple Small Key"). */
export function keyLabel(name: string): string {
  const d = dungeonOf(name);
  if (!d) return name;
  const kind = plainOf(name).slice("Item_Dungeon_".length).replace(/([a-z])([A-Z])/g, "$1 $2");
  return `${dungeonWords(d).replace(/^the /, "")} ${kind}`.replace(/^./, (c) => c.toUpperCase());
}

/** The notice of a named item given (the Checks page's for a gift, a sale's): "Got: Fire Temple key ring (8 keys)",
 *  "Got: Fire Temple small key", "Got: Fire Temple Boss Key". `count`: how many keys it gives. */
export function keyNotice(name: string, count = grantCount(name)): string {
  const d = dungeonOf(name);
  if (!d) return `Got: ${name}`;
  const at = dungeonWords(d).replace(/^the /, "");
  if (plainOf(name) === SMALL_KEY) return count > 1 ? `Got: ${at} key ring (${count} keys)` : `Got: ${at} small key`;
  return `Got: ${keyLabel(name)}`;
}

/** Each dungeon item's spot as the Checks page names it (its check's id), where the seed's files name it otherwise than
 *  its spot hash: a gift's check is its key's hash (hints/files.ts giftKeys), a shelf's "shelf-" and its flag's hash.
 *  dungeon_items.txt has a line per owner, in the owners' hashes' order (dungeonItemsText), and dungeon_shelves.txt one per
 *  shelf holding a dungeon item, in the same order (dungeonShelvesText): each line's first field is the page's name. */
export function pageIds(ownerHashes: readonly string[], itemsText: string | null | undefined, shelfHashes: readonly string[],
  shelvesText: string | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const sorted = [...ownerHashes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const lines = String(itemsText ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === sorted.length) sorted.forEach((h, i) => { const id = lines[i].split("|")[0]; if (id && id !== h) out.set(h, id); });
  const shelves = [...shelfHashes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const rows = String(shelvesText ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (rows.length === shelves.length) shelves.forEach((h, i) => out.set(h, `shelf-${rows[i].split("|")[0]}`));
  return out;
}

/** The plan's named items by spot hash, of one kind or all. */
export function namedBy(dk: KeysPlan | undefined | null, kind?: KeySpot): Map<string, string> {
  return new Map((dk?.n ?? []).filter(([, , k]) => !kind || k === kind).map(([h, n]) => [h, n] as const));
}

/** The DungeonInfo flag a named item sets: its dungeon's small keys' count, or the Bool of its kind. */
export function flagOf(name: string): string | null {
  const d = dungeonOf(name);
  if (!d) return null;
  const member = { Item_Dungeon_SmallKey: "SmallKeyNum", Item_Dungeon_BossKey: "IsGetBossKey", Item_Dungeon_Map: "IsGetMap", Item_Dungeon_Compass: "IsGetCompass" }[plainOf(name)];
  return member ? `DungeonInfo.${d}.${member}` : null;
}
