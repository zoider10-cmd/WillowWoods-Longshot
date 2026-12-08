// The Checks page's Dungeon items (the owner, 2026-12-08: "need to add the keys and dungeons items you have to the
// menu"): for each dungeon, the small keys Link holds there now (the game's own count, DungeonInfo.<folder>.SmallKeyNum,
// less those used on doors), how many of its key checks are done of all the seed has, and whether he has its Boss Key,
// Map and Compass (IsGetBossKey, IsGetMap, IsGetCompass). Only the items a dungeon has in the game are asked about.

export interface DungeonKinds { folder: string; name: string; keys: boolean; boss: boolean; map: boolean }

export const DUNGEON_ITEMS: readonly DungeonKinds[] = [
  { folder: "InsideTheDekuTree", name: "Deku Tree", keys: false, boss: false, map: true },
  { folder: "DodongoCavern", name: "Dodongo's Cavern", keys: false, boss: false, map: true },
  { folder: "InsideJabuJabuBelly", name: "Jabu-Jabu's Belly", keys: false, boss: false, map: true },
  { folder: "ForestTemple", name: "Forest Temple", keys: true, boss: true, map: true },
  { folder: "FireTemple", name: "Fire Temple", keys: true, boss: true, map: true },
  { folder: "WaterTemple", name: "Water Temple", keys: true, boss: true, map: true },
  { folder: "ShadowTemple", name: "Shadow Temple", keys: true, boss: true, map: true },
  { folder: "SpiritTemple", name: "Spirit Temple", keys: true, boss: true, map: true },
  { folder: "BottomOfTheWell", name: "Bottom of the Well", keys: true, boss: false, map: true },
  { folder: "IceCavern", name: "Ice Cavern", keys: false, boss: false, map: true },
  { folder: "GerudoTrainingGround", name: "Training Ground", keys: true, boss: false, map: false },
  { folder: "InsideGanonCastle", name: "Ganon's Castle", keys: true, boss: true, map: false },
];

export interface DungeonRow { key: string; label: string; value: string; any: boolean }

/** One row a dungeon: what Link has of its items. read: a flag's value (null when the game has no such flag);
 *  found: of the seed's key checks for it, how many are done of all. */
export function dungeonRows(read: (flag: string) => number | null,
                            found: (folder: string) => { got: number; all: number }): DungeonRow[] {
  return DUNGEON_ITEMS.map((d) => {
    const has = (what: string) => (read(`DungeonInfo.${d.folder}.${what}`) ?? 0) > 0;
    const parts: string[] = [];
    if (d.keys) {
      const held = read(`DungeonInfo.${d.folder}.SmallKeyNum`) ?? 0, f = found(d.folder);
      parts.push(`${held} ${held === 1 ? "key" : "keys"}${f.all > 0 ? ` (${f.got} of ${f.all} found)` : ""}`);
    }
    if (d.boss && has("IsGetBossKey")) parts.push("Boss Key");
    if (d.map && has("IsGetMap")) parts.push("Map");
    if (d.map && has("IsGetCompass")) parts.push("Compass");
    const any = parts.length > 0 && !(parts.length === 1 && parts[0].startsWith("0 keys") && !/\(([1-9])/.test(parts[0]));
    return { key: d.folder, label: d.name, value: parts.length ? parts.join(", ") : "nothing yet", any };
  });
}
