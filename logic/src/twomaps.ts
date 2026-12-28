// The checks that stand in only one of the two maps a place has for an adult. The game picks the map by its own flags:
//   Kakariko (Sequence_IsAlternative_KakarikoAdult): not a child, and the Forest, Fire and Water Temples complete;
//   Zora's Domain (Sequence_IsAlternative_ZoraDomainAdult): not a child, and the Water Temple complete.
// A completed temple stays completed, so the later map stays, also after the Shadow Temple. The lists are the map
// files' own (logic/test/two_maps.ts reads them there again and fails when one is missing).

/** Later map alone: there once these temples are done. The windmill's chest and ten pots; five pots of the thawed Domain. */
const VILLAGE = ["ForestTemple", "FireTemple", "WaterTemple"], DOMAIN = ["WaterTemple"];
export const LATER_MAP: ReadonlyMap<string, readonly string[]> = new Map([
  ...["b588e3f93990af69", "167b0e2711822141", "83d08d15a48354c5", "5613238cd292059c", "b4fadb3f9b545170", "4a7636de6b710cca",
    "1008c0a515d3b918", "2ac2f5d8c096874a", "bd39e1485feec517", "82e04fc86c83fc1a", "e2be9315c68632d5"].map((h) => [h, VILLAGE] as const),
  ...["648cfb59aaf4cf33", "63d9720f79670327", "f864d59c0b31eb71", "9f640a63ddc5f668", "8a334b4adb46e931"].map((h) => [h, DOMAIN] as const),
]);

/** Kakariko's earlier map alone: in a file the mod's pages share. */
export { EARLIER_MAP } from "../../mod/src/earliermap.ts";

/** The Crater's two pots by Goron City's door, in the child's map alone (bug 795): a child has no way there. From the
 *  Bolero's platform planks lead west to a gap with a Hookshot target, and the lava puts him back; on the way from the summit
 *  the heat kills him; and he passes Darunia's statue from neither side (all seen in the game, 2026-12-24). */
export const CITY_DOOR_POTS: readonly string[] = ["7ad97dd061c6f18c", "13538c830ebce4f8"];
/** null: nobody has them, so they hold what nothing needs (needs.ts noWay). Should a child ever be seen to come in from
 *  Goron City: the check there whose row he then has, by its id, e.g. a pot in Darunia's room. The judge has its own line (CITY_DOOR). */
export const CITY_DOOR_ROW: string | null = null;

/** Kokiri Forest's chest "by the Hyrule Field exit" (bug 829): the Lost Woods' stump, its chest, soil, scrub and Gossip Stone
 *  drawn a second time in the forest's map, moved by (-82.8, 19.4, -87.9), as what is seen past the bridge. There the leaf has
 *  no path and the soil takes no bean, and rails, cliffs and the forest's outer wall shut the ground off (read and measured in
 *  the map files). No way for anybody, in No Logic neither. The real chest is f2948997ede7b25f, in the Lost Woods. */
export const SCENERY: readonly string[] = ["3c5bb811b4cf54dd"];

/** Four pots inside the cells of the carpenters at Gerudo's Fortress (bug 810). A cell opens when its guard is beaten, and past
 *  the fortress's first step (Sheik's lesson at the Colossus sets it on) no guard comes any more: one still shut then stays
 *  shut for good (seen in the game, 2026-12-24). They hold what nothing needs, and stay on the Tracker: who is in time has them. */
export const CELL_POTS: readonly string[] = ["8eba57d3c00f8988", "241b3bb66bb45552", "558adb08f172ad75", "c45e9f1fcd49e5a0"];

/** Hyrule Field's Business Scrub with a secret sells to a child alone (bug 736); the tables' SCRUB_PLACES_SWAPPED still
 *  says an adult, who only reads the note his password is in. */
export const SELLS_TO: ReadonlyMap<string, string> = new Map([["scrub_heart_secret", "C"]]);
/** Things in a map both ages use that stand there for one of them alone: the map file's own logic shows each by Link's
 *  age, which the names of the maps do not tell. Eight pots of the Spirit Temple's hall (SpiritTemple_Level_Room_01_Prefab,
 *  its outputs Childhood and Adulthood; logic/test/one_age.ts), and four Gold Skulltulas: at the castles, whose maps
 *  are one age's though no name says so, Hyrule Castle's a child's and the ruins' an adult's (bug 706), and in the lake's
 *  cave, where only a child crawls in (bug 728). */
export const ONE_AGE: ReadonlyMap<string, "C" | "A"> = new Map([
  ...["016feedd855d101c", "cb29d5bddbd5cdca", "e16f97400d0f12cb", "2a0d46c0b1fe60a7"].map((h) => [h, "C"] as const),
  ["781e0de8eed42373", "C"], ["22c0f7dff5ebb86d", "C"], ["7f28485fa5d3688f", "C"], ["4e13cc311cd04df4", "A"],
  ...["edd309ce44d3be93", "360432dc2094d127", "517c02cff9713e1a", "88caacf8d9243705"].map((h) => [h, "A"] as const),
]);

/** Those eight pots, #10 to #13 and #21 to #24, to both sides of the way in: no row of the tables is near them. */
export const HALL_POTS: readonly string[] = ["517c02cff9713e1a", "e16f97400d0f12cb", "88caacf8d9243705", "2a0d46c0b1fe60a7",
  "016feedd855d101c", "cb29d5bddbd5cdca", "edd309ce44d3be93", "360432dc2094d127"];

/** Zora's River, the pots of the hole whose cover only the Song of Storms opens (four a map; no table rules them). */
export const STORMS_HOLE_POTS: readonly string[] = ["96d7a204b7b1179f", "aa0e7983701067d7", "7c41c89257fbb21e", "42480cb4fbd76ceb",
  "4f8638c80699eaa9", "bb6c8ddb84bed531", "46b7dd5216d3a106", "7ca29af0bb3fcac1"];
