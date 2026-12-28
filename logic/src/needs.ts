// The rule making: every check's rule from the tables, the settings and the seed's facts, as rando_seed.py's main()
// makes it (Hookshot ef7532a2, lines 14147-14850, and the helpers it calls), for a NEW seed at placement 64 only.
//
// At placement 64 every `placement >= X_FROM` of the source holds (no gate is above 64) and every `placement < X` fails,
// so those branches are gone here. Python line numbers are given as (NNNNN).
//
// Inputs (types below): the module's constants (Consts, exported from the frozen source at run time), the rule tables
// (Tables: the JSON files beside the source), the seed's facts read from the game (Inputs: checks, map files, positions),
// what the random streams gave (Streams: another branch ports them) and the check rules found by name (user rules).
// Output: every check's rule as place() takes it, the gating items, KING_ZORA, and the counted tokens.

import {
  andRules, cmpList, cmpStr, cmpTuple, each, either, Either, FS, fs, isEither, minBy, NONE_FS, PyMap, type Rec, type Rule,
  ruleWeight, undominated, waysOf, withWay,
} from "./py.ts";

import { NEW_PLACEMENT as PLACEMENT } from "../../mod/src/placement.ts";
import { adultCavernWays } from "./adult_cavern.ts";
import { CELL_POTS, CITY_DOOR_POTS, CITY_DOOR_ROW, EARLIER_MAP, HALL_POTS, LATER_MAP, ONE_AGE, SCENERY, SELLS_TO, STORMS_HOLE_POTS } from "./twomaps.ts";
export { PLACEMENT };

export function requirePlacement(value: number): void {
  if (value !== PLACEMENT) throw new Error("Unsupported placement " + value + ". Choose a new seed for placement " + PLACEMENT + ".");
}
export const castleGift = (key: string) => key === "song_zelda" || key === "zelda_letter";

/** The child route into Dodongo's Cavern can use the bracelet instead of bombs. */
export function flowerEntries(own: FS, bb: string, br: string, hasBracelet: boolean): FS[] | null {
  return hasBracelet ? [own.minus([bb]).or([br])] : null;
}
/** The pedestal's need (MASTER_GIFT): from SWORD_SONG_FROM, the Song of Time added when the door opens by it. */
export function masterNeed(need: FS, a: { door_song?: unknown; open_door?: unknown }, time: string): FS {
  return a.door_song && !a.open_door ? need.or([time]) : need;
}
/** the rule tables a seed of this placement reads (dungeon_table_for, overworld_table: 11632, 12005 at songs-off-loop) */
export function ruleTableFiles(): { dungeon: string; overworld: string } {
  return { dungeon: "dungeon_rules_65.json", overworld: "overworld_rules_65.json" };
}

/** A stop of the rule making, as main's: a SystemExit (retry false) or a SeedRetry (retry true); advise: main adds
 *  stop_advice's words after the message (the caller has them: pipeline/src/seed.ts stopAdvice) */
export class NeedsStop extends Error {
  constructor(message: string, readonly retry: boolean, readonly advise: boolean) {
    super(message);
  }
}

// ---- inputs ----

/** The module's constants by name (decoded pyjson). */
export type Consts = Record<string, unknown>;

/** The rule tables, as their JSON files hold them. */
export interface Tables {
  dungeon: DungeonFile;      // dungeon_rules_61.json (DUNGEON_RULES3_FILE); at 65 dungeon_rules_65.json (ruleTableFiles)
  dungeonNames: DungeonFile; // dungeon_rules_25.json (DUNGEON_RULES2_FILE: boss_heart reads its names)
  overworld: { variants: Record<string, OverVariant> };   // overworld_rules_61.json (OVERWORLD_RULES2_FILE); at 65 _65
  keyless: { keyless: Array<string | number> };            // dungeon_keyless.json
}
type Way = Record<string, number>;
/** A check's entry in the dungeon's table: its ways, its ways by age (or null), a child's, an adult's (or null). */
export type DEntry = [Way[], Record<string, Way[] | null> | null, Way[] | null, Way[] | null];
/** Every way of x joined to every way of y (both asked: the higher level of each item), without the ways another covers. */
export const both_ways = (x: Way[], y: Way[]): Way[] => {
  const out: Way[] = [];
  for (const p of x) for (const q of y) {
    const w: Way = { ...p };
    for (const [k, l] of Object.entries(q)) if (!(w[k] >= l)) w[k] = l;
    out.push(w);
  }
  const covers = (v: Way, w: Way): boolean => Object.entries(v).every(([k, l]) => w[k] >= l);
  return out.filter((w, i) => !out.some((v, j) => j !== i && covers(v, w) && (!covers(w, v) || j < i)));
};
/** A table entry that asks both x's and y's (rule_sources' second tier), or null where they cannot be joined: no
 *  way left at all, by-age ways that leave none for any age, or one entry with a child's or adult's list and the
 *  other without. */
export const both_entries = (x: DEntry, y: DEntry): DEntry | null => {
  const ways = both_ways(x[0], y[0]);
  if (!ways.length && (x[0].length || y[0].length)) return null;
  const some = (a: Record<string, Way[] | null> | null): a is Record<string, Way[] | null> => a !== null && Object.keys(a).length > 0;
  let ages: Record<string, Way[] | null> | null = x[1] === null && y[1] === null ? null : {};
  if (some(x[1]) !== some(y[1])) return null;
  if (some(x[1]) && some(y[1])) {
    ages = {};
    for (const m of new Set([...Object.keys(x[1]), ...Object.keys(y[1])])) ages[m] = both_ways(x[1][m] ?? [], y[1][m] ?? []);
    if (!Object.values(ages).some((w) => w !== null && w.length)) return null;   // (a child-only and an adult-only check)
  }
  // (a child's ways, an adult's: none left is an answer, "not at that age", as an entry with none says already)
  const side = (i: 2 | 3): Way[] | null | undefined =>
    x[i] === null && y[i] === null ? null : x[i] === null || y[i] === null ? undefined : both_ways(x[i]!, y[i]!);
  const child = side(2), adult = side(3);
  if (child === undefined || adult === undefined) return null;
  return [ways, ages, child, adult];
};
interface DungeonEntryJson { ways: Way[]; age_ways?: Record<string, Way[] | null> | null; child_ways?: Way[] | null;
  adult_ways?: Way[] | null; names?: string[]; conf?: string; folder?: string }
interface DungeonFile { by_actor: Record<string, DungeonEntryJson>; ms_by_actor?: Record<string, DungeonEntryJson>;
  child_temples?: Record<string, { boss_heart?: string | null; boss?: boolean }>;
  adult_dungeons?: Record<string, { boss_heart?: string | null; boss?: boolean }> }
/** Ganon's Castle: the trials' rooms lie at y 92 to 105, the tower's from 150 up; its chest, and the pot of its hall that
 *  the table has a row for. */
export const TOWER_CHEST = "ed345a357fd30226";
const TOWER_FROM = 120, TOWER_POT = "ec4e1d4d4da9281b", LIGHT_ARROWS = "Item_Arrow_Light";
/** Four pots in the castle's first room, inside the barrier round the lift: they open with the tower. */
const BARRIER_POTS: ReadonlySet<string> = new Set(["be812b23a8fae368", "409fee7e4258bdee", "8d3d6a15569bdf67", "858018287a418f8e"]);
/** What the tables have no word for. The Training Ground's rooms 4 and 6 are marked hot, with 5 between them and 9 behind:
 *  the Goron Tunic, as in every other hot place. So do the three chests of the maze's right part, which opens to room 6
 *  alone but for a locked door (their ways name no key), and the maze's last one: all nine keys, and two stay in rooms 4
 *  and 9 (said here: its long rule has the tunics only while the dungeon is behind its own door). In the castle's Water Trial red ice, which only Blue Fire carried in a
 *  bottle melts, stands before room 6 and over its switch, which opens room 7: a bottle. */
const HOT = ["a079b1b091faf40f", "3cadc194d595b9a3", "44db1a332e1181a1", "3397f157a95cb936",
  "1a22008b43943930", "02b982471f5248d3", "a223e49f14d4546f", "1af01d8f10ce451a",
  // (bug 762, strict on purpose: the maze's upper floor, whose one door the statue puzzle in the hot room 4 unlocks. That
  //  the heat kills before the puzzle is done is not seen)
  "898c124383c0ad0f"];
/** The first three chests on the maze's path, with the Training Ground's keys at home: its doors can be opened in an order
 *  that takes four, six and seven keys, and only five of the nine lie outside the heat (the tables count them all). */
const MAZE_KEYS = ["94720782c821ae21", "719b95b90a9d76fa", "95180dd9690395e4"];
/** The chest in the Well's basement (bug 746) stands behind boulders. The tables let the Bracelet do for bombs, by a bomb
 *  flower the original has there; the Well's map files have none, and in the game (2026-12-24) its pots and grass gave a
 *  child without the bag no bomb: no way without the Bomb Bag. (An adult's Hammer breaks a boulder too; no way names it.) */
const WELL_CHEST = "83602ac1d21befb2";
/** In the adult's Spirit Temple past a blue block of the Song of Time that their rows forget: the chest behind the silver
 *  rupees, one of which lies inside a block (bug 773); and the four chests behind the three Anubis, one of whom is led into
 *  the fire only from a block the song calls up (bug 774; strict on purpose), with the pots that take their rows. */
const TIME_BLOCKED: ReadonlySet<string> = new Set(["3b5e6ea69d7d2458", "c2d8d982a99411ce", "7ee3170a9e18d404", "8af25d13333bf6dc", "a71e7700463b4bb5"]);
/** At the bean soil of the Death Mountain Trail (bug 765), which lies inside the boulder of Dodongo's Cavern: the Skulltula
 *  in it and the heart the bean rides to. That boulder gives way to the ledge's own bomb flower alone and to no bomb of
 *  Link's (the owner tried), so the strength item on every way, where the tables let the Bomb Bag do. */
const TRAIL_SPIDER = "f1d32c06612da232", TRAIL_HEART = "09ecb6a0150fee97";
/** Under the water in the Well's hall that Zelda's Lullaby at the crest takes away (bug 759, seen in the game 2026-12-24:
 *  over it Link only swims, and opens and breaks nothing): the chest whose row says bombs alone, and the pots whose rows
 *  say no song (#10, #15, #19, #20, #22, #23, #34). The other chest and the other three pots there have it by their rows. */
const WELL_WATER = ["4b5a948bcf608499", "bb00355c0126b582", "a590733aaf4382b1", "f78df7441c185bf1", "2b9893d43a08c2cd", "de99fdd53142d1e0",
  "7e46187ddcef892d", "7768e05583b7e6c3"];
/** The Gold Skulltula on the vine wall over the basement pool of the Deku Tree (bug 818): 4.8 m above the water, about 7 m
 *  from the nearest dry rim, by the map. The table's row, shared with the one on the gate, lets a Bomb Bag alone do; that a
 *  bomb falls short is worked out, not seen: to the strict side. The token stays at the wall, and the vine is climbed.
 *  Nor Din's Fire (bug 868): from where a child can stand it is about 8.4 m, and how far the fire burns was never measured. */
const VINE_SPIDER = "df73f3739cef466b";
/** Below the web in the floor of the Deku Tree's hall (bug 866), all there is: the basement's chest, its three Gold
 *  Skulltulas and Gohma with what she leaves. The web breaks under a fall of 18.8 m alone, so from the third floor, and up
 *  there leads the vine wall whose spiders have to be killed first (the owner, from play, 2026-12-24): a child with the
 *  Slingshot or the Boomerang, as the third floor's own rows say, an adult with the Bow or a Hookshot (either harms such a
 *  spider, by its damage table; not seen). Fire burns webs too, and the Fire Arrows come with the Bow; that Din's Fire
 *  opens this one is not seen: to the strict side it is no way down of its own. */
const UNDER_WEB: ReadonlySet<string> = new Set(["b2df4cb474484f29", "fad8931a0011e1d4", VINE_SPIDER, "f2e27d6a27026acf", "f914fa367471a3e3"]);
const CLIMB_ARMS = { child: ["Slingshot", "Boomerang"], adult: ["Bow", "Progressive Hookshot"] };
/** Behind a crawl hole of a dungeon an adult can enter (bug 879; the owner, from play: he does not crawl): four chests and six
 *  pots of the Well, past the hole on the way to Dead Hand and past the one before the chest under the middle room, and the Gold
 *  Skulltula in the back room of the Deku Tree's basement. A child's alone; the rest of both dungeons is an adult's as it was. (The
 *  chest behind the Deku Tree's upper hole, and all behind the Spirit Temple's, have no adult's way in the table.) */
const PAST_CRAWL: readonly string[] = ["a2a137bb90f701fa", "5428ef06d6db4316", "e721a50e0511d8be", "4b5a948bcf608499", "1bd24f73d2d7014a", "294e0b13708cb56f",
  "2de788636cc3fa14", "5341bac22f3b0d6a", "5abffa2cfd72c088", "fe0a277a0172b986", "f2e27d6a27026acf"];
/** The Market guard house's Gold Skulltula: a child's with bare hands (bug 878; seen in the game, 2026-12-24: he rolled into its
 *  crate, and a pot thrown from 4.5 m killed it; 44 pots stand in the room). Every other child's Skulltula outdoors asks a weapon. */
const GUARD_SPIDER = "7c1a05315f83c34d";
/** Goron City's pot in Medigoron's room, in the adult's map (bug 760): four cracked walls in a row before it, which a bomb
 *  or the Hammer opens. It borrows the row of the Skulltula on the city's middle platform, 41 m away, which knows of none. */
const WALLED_POT = "bdfa5f6193eb849b";
/** The Spirit Temple's Gold Skulltula on the metal fence (bug 823), a child's: a Slingshot kills it, and its token stays
 *  where it hung, over the chasm. The Boomerang. Stricter than the game: seen 2026-12-24, the token can be had after the
 *  Slingshot from the lip on the pit's side; left so, no seed is the worse for it. */
const FENCE_SPIDER = "9222e742b73d3d2c";
/** Four pots of the Well's room 10 (bug 768; pots shuffled): behind a door for five silver rupees, one of which lies behind
 *  the same boulders as WELL_CHEST. The Bomb Bag, as there. */
const WELL_COUNTER = ["044dd8790e1fa7a9", "49111f04140f676b", "9f96ab79e5507dba", "7cc38e1aaefa9ece"];
/** The Gold Skulltula in the laboratory's pool at Lake Hylia (bug 761). Seen in the game on 2026-12-24: in
 *  the one try without the Zora Tunic three hearts drowned before the token, but the roll at the crate was mistimed; a right
 *  roll breaks it in under a second. So that the tunic is needed is not proven: it is asked to the strict side. The crate
 *  falls to a roll in the boots (seen the same day, run Pool682), so nothing is asked for it; the Hookshot is the one
 *  weapon of use under water. */
const LAB_SPIDER = "6689bdebc95368eb";
/** Deep under water outside the Water Temple, walked to in the Iron Boots: the heart on the floor of Zora's Fountain
 *  (31 m) and the Gold Skulltula in the laboratory's pool at Lake Hylia (9 m). The Zora Tunic, as every place in the
 *  temple asks. (The chest in the pool of Gerudo Valley's hole, 59b30a40, lies 2.8 m down, a few steps from the air.) */
const DEEP = ["6f736fc80f7b0aca", LAB_SPIDER];
const ICED = ["7f7f1e4bb79c38a1", "ca0a2105aa11313f", "c839307b512e7097"];
/** Red ice in the Ice Cavern: over both ways on from its hall (rooms 4 and 6; 7 to 11), and round the Map Chest and four
 *  pots before it. Its first Blue Fire stands in room 5, which the hall's five silver rupees open: a bottle, no more.
 *  CAVERN_FIRE is the Compass Chest, whose rule says who comes that far (a child: bombs or Din's Fire). The last is no
 *  chest: Sheik's Serenade (giftHash("song_serenade")), had where the Iron Boots' chest is opened, in room 10 (bug 873). */
const CAVERN_FIRE = "bbeee5ed57d3abd0";
const ICED_CAVERN: ReadonlySet<string> = new Set([CAVERN_FIRE, "165fc0bc0aca1f6c", "f0490c3ebbef18bb", "d051fd2354bad7d8",
  "3949ee033ed95498", "cdb49f5d0a67fcf6", "6a34b722725f0298", "050c223a02e91961", "5f311732ca6be0f4", "30fe710d7f0b60c8", "289d09cecfa0e26d",
  "9f93f42b07b595af", "2b18e360e66bd5f1", "bbfa6d537e9da9b0", "57da356be8ff3384", "da0f9aca7108cd91", "f1f700008c3232b4"]);
/** A table's ways with the Master Sword where they count on Biggoron's Sword, which is no item of the logic (the word
 *  left out would be a way with bare hands). */
const masterForBiggoron = (ways: Way[]): Way[] => ways.map((w) => {
  if (!("Biggoron Sword" in w)) return w;
  const { "Biggoron Sword": level, ...rest } = w;
  return { ...rest, "Master Sword": level };
});
/** The pot in the hole on the Gerudo Fortress' roof, 1.8 m from the chest e6a41588 and past the same big Skulltula. */
const ROOF_POT = "ac1ae5f125ba82b4";
/** Checks that wait for a won fight their rows say nothing of: what wins it as a child, and what more as an adult. What
 *  the game's files give each enemy, and no more than was read there; a test in the game may make a list longer.
 *  - The Sun's Song in the royal tomb: four Keese (1 life) behind two shutters, no saving and no warping in there. Not
 *    bombs, for bats on the wing; not Deku Nuts, which only stun.
 *  - The hole under the Song of Storms in the Sacred Forest Meadow: two Wolfos (9 life). The Hookshot, the Boomerang and
 *    Deku Nuts do nothing to them.
 *  - The one in Kokiri Forest: three scrub brothers, each stopped in his turn. What stops one is not seen in this game:
 *    the original's own list, a shield, the Slingshot, the Boomerang or the Bow.
 *  - Sheik's Serenade, past the White Wolfos of the Ice Cavern (FOES says what harms him; bug 890). Where a child is sent
 *    there his way holds all three stones' gear already, the bombs too.
 *  - The chest in the hole on the Gerudo Fortress' roof (bug 904), and the pot 1.8 m from it (ROOF_POT, bug 1250: its own row
 *    is of another room, and with the guards letting Link pass it asked nothing): a big Skulltula hangs in the cave's neck, whose walls
 *    leave less room beside it than an adult needs (measured in the map, not seen). The Hookshot is 0 against it by its
 *    damage table; whether it stuns it long enough to pass is not seen: to the strict side.
 *  - Two Gold Skulltulas an adult rides a bean to, the Lost Woods' ledge and the Colossus's rock: whatever harms one,
 *    where the Master Sword is shuffled (bug 729). */
const FIGHT_ASKS: ReadonlyMap<string, { child: string[]; adult: string[] }> = new Map([
  ["song_sun", { child: ["Item_Sword_Kokiri", "Item_Range_SlingShot", "Item_Boomerang"], adult: ["Weapon_Sword_Master"] }],
  ["6ef4c6ed9df5f1d9", { child: ["Item_Sword_Kokiri", "Item_Range_SlingShot", "Item_BombBag_Small", "Item_DinFire"], adult: ["Weapon_Sword_Master", "Item_Range_Bow", "Item_Hammer"] }],
  ["cda7447b91ab4dba", { child: ["TBox_Shield_Deku", "Item_Range_SlingShot", "Item_Boomerang"], adult: ["Item_Range_Bow"] }],
  ["song_serenade", { child: ["Item_BombBag_Small"], adult: ["Weapon_Sword_Master", "Item_Range_Bow", "Item_BombBag_Small", "Item_Hammer"] }],
  ...["e6a415884d4825c9", ROOF_POT].map((h) => [h, { child: [], adult: ["Weapon_Sword_Master", "Item_Range_Bow", "Item_BombBag_Small", "Item_Hammer"] }] as [string, { child: string[]; adult: string[] }]),
  ...["3c2b585ac5c0443e", "9ae3d0ac392e6cda"].map((h) => [h, { child: [], adult: ["Weapon_Sword_Master", "Item_Range_Bow", "Item_Hookshot",
    "Item_Longshot", "Item_Hammer", "Item_BombBag_Small", "Item_DinFire"] }] as [string, { child: string[]; adult: string[] }]),
]);
/** Checks of the dungeons that lie behind an enemy who has to die, and what harms him: the borrowed tables count sticks as
 *  always held, and mean by "an adult" one with a weapon, so their rows do not say it. By the enemies' own damage tables and
 *  the maps (read 2026-12-25), none of it seen in play. `child` and `adult` as the tables name things; an adult has the
 *  Master Sword from the pedestal, unless it is shuffled. Not named on purpose, being strict: Din's Fire (seen not to kill a
 *  Keese its table says it kills) and a Kokiri Sword in an adult's hand. A thrown pot is not named either.
 *  - Freezards (6 life; the Hookshot 0): three of them before the pane c151edf5, and past it lies the whole Ice Cavern, the
 *    Blue Fire too that frees the four things frozen before it. So every row of it (bug 890).
 *  - The White Wolfos (18; Hookshot, Boomerang 0) in the Cavern's room 10: the Iron Boots, two pots past him, and Sheik
 *    (who has no row in the tables: FIGHT_ASKS).
 *  - Stalfos (18; Hookshot, Boomerang 0), two in either room of the Forest Temple (bug 891): the chest and the two pots of
 *    room 4, whose door they lock; the chest alone of room 17, whose pots stand there for who comes in.
 *  - Four Stingers (2; Boomerang 0): Jabu-Jabu's Boomerang chest (bug 892).
 *  - Big Octo (9; fire, Slingshot, bombs, Boomerang 0): his lift is the one way up in Jabu-Jabu, to a Skulltula, twelve
 *    pots and Barinade, whose heart asks the sword already. A blade or a stick (bug 892).
 *  - Dead Hand (18; Slingshot, Hookshot, Boomerang 0): two chests by the door that lets Link out when he is dead (bug 893).
 *  - A big Skulltula (2; Hookshot, Boomerang 0) in the first passage of the Well, 47f597e7, and of the Forest Temple,
 *    b50e8223, no way past it as wide as Link: before every check of the Well (bug 889), and before all of the temple but its
 *    first room, where eight are met by the Hookshot alone; the rest there ask such a weapon already. That a Boomerang or a
 *    Hookshot stuns it, and Link slips by, is not seen: to the strict side. Should a test show it, add them to SPIDER.
 *  `plain`: whose the row's plain list is, an adult's in the dungeons where grown Link fights, else a child's. */
const FREEZARD_FOLDER = "IceCavern", SPIDER_FOLDER = "BottomOfTheWell";
interface Arms { child: readonly string[]; adult: readonly string[]; plain: "child" | "adult" }
const ADULT_ARMS = ["Master Sword", "Bow", "Bomb Bag", "Megaton Hammer"];
const FREEZARD: Arms = { child: ["Kokiri Sword", "Slingshot", "Boomerang", "Bomb Bag"], adult: ADULT_ARMS, plain: "adult" };
const SPIDER: Arms = { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: ADULT_ARMS, plain: "child" };
const FOES: ReadonlyArray<Arms & { bars: readonly string[] }> = [
  { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: ADULT_ARMS, plain: "adult", bars: ["5f311732ca6be0f4", "30fe710d7f0b60c8", "289d09cecfa0e26d"] },
  { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: ADULT_ARMS, plain: "adult", bars: ["cd11547d5a93dbf6", "794e23769d1533ee", "25cae5aec72588ef", "99cc40ac3c369908"] },
  // (past the Forest Temple's Skulltula: the Map Chest, the well's chest and its two pots, the four pots beside the Stalfos of room 17)
  { ...SPIDER, plain: "adult", bars: ["2c0f7c71d105e427", "5982ecccbb376369", "85638b6ecba9a8f5", "5ffc82955e2274e3", "a2649fd0cd742ed6", "1d484c78a7aee8d4", "5768c89adb39d4b0", "b5c89cec5ffbb251"] },
  { child: ["Kokiri Sword", "Slingshot", "Bomb Bag"], adult: ADULT_ARMS, plain: "child", bars: ["4cb5467d30e9d84a"] },
  { child: ["Kokiri Sword"], adult: ["Master Sword"], plain: "child", bars: ["ddd260afb6f2989a", "320415f603c47d10", "60d8edcd4465ae6a", "5e7973e40f55a6fb", "1a2d3ad7e26b6576", "bbab2389f985b109", "75214d7ed34d2002",
    "4e3c0928e0ae0620", "3dc66df3821e6951", "737bd590aba7dc32", "ec09ab948c776d0b", "b78d44fb0ac19da8", "646ded44cc2a274a"] },
  { child: ["Kokiri Sword", "Bomb Bag"], adult: ADULT_ARMS, plain: "child", bars: ["5428ef06d6db4316", "a2a137bb90f701fa"] },
];
/** Past the torches of Dodongo's Cavern (bug 924, the fire half): its rooms 10 to 22, the boss's too, and the chest up on the bridge.
 *  The borrowed rows took a child to have Deku Sticks always and do not say that a torch wants one. With Pot shuffle the one pot
 *  that gives them (stick_need) is a check: then he brings Din's Fire, or the Slingshot or the Boomerang, for a withered Deku
 *  Baba shot with either drops a stick, also for who never had one (seen in the game, YD67). A way by the Bow or the Hover
 *  Boots is an adult's, who has his own round the torches. */
const PAST_TORCHES: readonly string[] = [
  "686c7d83d07add16", "aa0e8f651deeafa5", "a0bdd6b7a2265cb1", "939d14887daf6cc3", "36b4352efb79e968", "c4d3ab2162a32c0e", "231ca8b0a2c4feae", "07c079a9ff41c062",
  "ac97e1011729dc9f", "5dddd31e2b27280e", "2c9ec2aa6ca0ce8d", "7cdc84fa8acb1b4d", "a568a31fc96b369a", "85310b692193b792", "a9507665927fd5ec", "0f343ee32b830fc3",
  "18c9552ba1171b34", "758ce7b4868447fb", "f34e286424822e73", "b88ac4646b77eb7b", "a8c7127dd81a8bb9", "3ac5815cd19677a1", "0bcd752563b0aa40", "3f5b150f16d84603",
  "a10d39ce4a9f22fe", "da349f51fa90c075", "616bf033dc685c48", "0e0b4a36a2a3629c", "bdfe13c37f356829", "78b8d760e641c5c9", "7b724ca37d6dba2b", "eefdc0c594db24b2",
  "5262cea56c53554d",
];
const KINDLING: Way[] = [{ "Slingshot": 1 }, { "Boomerang": 1 }, { "Dins Fire": 1, "Magic Meter": 1 }];
/** Whose way through Dodongo's Cavern it is, where its door takes both ages (dungeon_rule marks, behind_door reads). */
const CHILD_IN = "@child-in", ADULT_IN = "@adult-in", ADULT_GEAR = ["Bow", "Hover Boots", "Megaton Hammer", "Progressive Hookshot", "Biggoron Sword"];
/** Checks a child takes once an adult has read a note that stands in the adult's map alone: Hyrule Field's chest by Gerudo
 *  Valley (HaveReadHrlField_Note11; seen in the game 2026-12-19), and the Business Scrub with a secret, whose password is
 *  in another (HaveReadHrlField_Note07; read in the event flow, bug 736). */
const ADULT_FIRST: ReadonlySet<string> = new Set(["292e3ed6acacbe44", "f1f70000b5943a93"]);   // (the scrub: giftHash("scrub_heart_secret"))
/** Gold Skulltulas an adult never reaches, though their maps' names tell no age: Lake Hylia's cave behind the crawl hole,
 *  and the tree in the castle's hedge garden (HyruleCastle, a map no exit gives an adult). A child's arm, as every young
 *  Link's Skulltula outdoors is asked. */
const CHILD_ALONE: ReadonlySet<string> = new Set(["781e0de8eed42373", "22c0f7dff5ebb86d"]);
const CHILD_ARMS: Way[] = [{ "Kokiri Sword": 1 }, { "Slingshot": 1 }, { "Boomerang": 1 }, { "Bomb Bag": 1 }];
/** The two Gold Skulltulas that fall out of trees in Hyrule Field, the ranch's and the lone pine's, in both ages' maps (bug
 *  874). Their row's ways by the Song of Storms, a Scale or the Bracelet stand for the Deku Sticks these bring in the original;
 *  no hole the song opens has any here, and the others are not seen to. So such a way asks a weapon: a child's as above
 *  (sticks in the sword's place where they are sure: stick_need), or an adult's. (The owner, from play: a child without one
 *  mostly cannot; a thrown pot does it, but none stands by either tree.) */
const TREE_SPIDERS: readonly string[] = ["04be4a8ff29f2099", "1e38e8d23596eecf"];
const GROWN_ARMS: Way[] = [{ "Master Sword": 1 }, { "Bow": 1 }, { "Progressive Hookshot": 1 }, { "Megaton Hammer": 1 }];
const FIRE_ARM: Way = { "Dins Fire": 1, "Magic Meter": 1 };
/** Such a row with a weapon on every way that names none. `sworn`: an adult has the Master Sword from the pedestal; `door`:
 *  how he comes to be one (1 the Door of Time open, "s" by the Song of Time, "0" by the stones: his ways are not counted then). */
const armed_ways = (ways: Way[], sworn: boolean, door: string): Way[] => {
  if (sworn && door === "1") return ways;
  const grown = door === "0" ? [] : (sworn ? [{} as Way] : GROWN_ARMS).map((w): Way => (door === "s" ? { "Ocarina": 1, "Song of Time": 1, ...w } : w));
  const names = [...CHILD_ARMS, ...GROWN_ARMS, { "Dins Fire": 1 }, { "Biggoron Sword": 1 }].flatMap((w) => Object.keys(w));
  const has = (w: Way): boolean => names.some((n) => n in w) || (sworn && door === "s" && "Song of Time" in w);
  const bare = ways.filter((w) => !has(w));
  return both_ways([...ways.filter(has), ...(bare.length ? both_ways(bare, [...CHILD_ARMS, FIRE_ARM, ...grown]) : [])], [{}]);
};
/** Checks an adult rides a grown bean to, and what else takes him there: nothing, or the Longshot (the world tables' own
 *  second way). The tables count Magic Beans as always held, and their seller sits past the boulders of Zora's River: a
 *  child with bombs comes to him, or one who dives there from the Lost Woods or the Domain with a Scale. (The lake's heart
 *  by a scarecrow, if this game's stands there for it, is a way nobody has seen: not counted.)
 *  And the fishing pond's prize to an adult (bug 966). His lake stands 18 m lower until the Water Temple is done, and on foot he
 *  does not get onto the island (seen in the game 2026-12-25, YD103: every spot, the Hover Boots too). The leaf of the
 *  lake's bean passes 2.3 m over it: read in the map, NOT seen. The full lake would do, but adds nobody: every way to the end of the
 *  Water Temple has the bombs that do for the seller (0 of 216 seeds, with moved bosses and doors). The Hookshot and the Longshot
 *  pull him to the scarecrow on the island (seen the same day), who stands there only with Free Scarecrow's Song on or his song
 *  played on the spot (Appear_SCARECROW_LAKE_HYLIA_03): not counted. */
const BEAN_RIDES: ReadonlyMap<string, string | null> = new Map([
  ["f1f70000eb0d2d4d", null],   // the pond, as an adult (giftHash("fishing_adult"))
  ["f2948997ede7b25f", null], ["3c2b585ac5c0443e", null],   // the Lost Woods' stump and ledge
  ["baec91d6ed8dd96b", null], ["09ecb6a0150fee97", null], ["0a564328faf93c71", null], ["92feab9a9810c619", null],   // hearts: lake, trail, crater, Colossus
  ["1df0dbf50c1732b7", "Item_Longshot"], ["9ae3d0ac392e6cda", "Item_Longshot"],   // the Graveyard's heart, the Colossus's rock
]);
/** Checks some of whose ways ask one thing more (bug 801): the ways that name none of `short`. The windmill's heart by the
 *  race in the Graveyard's tomb: no Song of Time block is in there, but the way out is a Hookshot target over broken stairs;
 *  none is short (a child's Boomerang: MILL_HEART). Two of the Crater: its long walks through the heat (from Goron City's door to the
 *  heart, from the Bolero's platform, over the gaps from the summit) ask the Goron Tunic, the short ones none. */
const LONG_WAYS: ReadonlyArray<{ check: string, short: readonly string[], asks: "tunic" | "hook" }> = [
  { check: "b9d0070b468f26d2", short: [], asks: "hook" },
  { check: "8f5f3d3321aeb7cd", short: ["Item_BombBag_Small", "Item_Hammer"], asks: "tunic" },
  { check: "7eb06d3218678cf3", short: ["Item_BombBag_Small", "Item_Range_Bow", "Item_Gauntlet_Goron"], asks: "tunic" },
];
/** Gold Skulltulas the plain Hookshot is not known to reach (bug 811): the one over the last bridge of Zora's River hangs
 *  12.2 m from the shoulder of who stands best (11.7 to its hit box), and the longest pull seen is 11.07 m. The Longshot, for it
 *  and for the pots with its row: to the strict side. Should a test in the game show that the plain one reaches, empty
 *  this list, and FAR_SPIDERS in tools/second_solver.mjs. */
const FAR_SPIDERS: readonly string[] = ["8325fea55edfbe97"];
/** The windmill's heart (bug 824): a Piece of Heart lacks the "can be carried" setting that all the Boomerang is known to
 *  bring has, so a child's throw no longer counts. That it fails is not seen: to the strict side; should a test show that it
 *  is brought, give LONG_WAYS its short way back and drop the step at MILL_HEART (and in tools/second_solver.mjs). What is
 *  left is the adult's way through the race's tomb. The row does not name it where the adult has to have the Boomerang
 *  anyhow (songs in their places, the Door of Time shut): there it is that of the race's chest, in the same tomb. */
/** The Crater's second heart (bug 955): between Goron City's side and the nets below it a boulder, 7875888c at (-30.3, 121.4, 26.5),
 *  stands on the edge to jump from, and only a blast or the Hammer breaks it (read and measured in the map, not seen; no bomb
 *  flower grows there). Its row's ways by the Bracelet, the Bow and Bolero + Hookshot ask either. That by the Hover Boots
 *  stays, 7.6 m over the gap, until a test. */
const CRATER_HEART = "8f5f3d3321aeb7cd", BOULDER_ARMS: Way[] = [{ "Bomb Bag": 1 }, { "Megaton Hammer": 1 }];
const MILL_HEART = "b9d0070b468f26d2", RACE_CHEST = "de9e62394333948e";
/** Zora's Domain's Gold Skulltula by the frozen falls (bug 825): its token hangs 11.5 m over the floor (measured, not
 *  seen), so of its row's ways only those by the Hookshot, no Bow and no fire. */
const FALLS_SPIDER = "853b892663c0215d";
/** Pots of the child's map alone with the cow's hole's row: two down there, three at Lake Hylia (bug 795). */
const COW_HOLE_CHILD = ["13f954c9aa419f2a", "70dc60229f60e970", "134445827e817204", "e39960251dae1d1d", "7c979577fb0858e9"];
/** The Crater's two by its upper door, in the child's map alone (bug 795): with the Door of Time open their row lets the
 *  Hammer do. That what an adult broke is gone for the child is not seen: the Bomb Bag, on every way. */
const UPPER_DOOR_CHILD: ReadonlySet<string> = new Set(["321318b868504737", "46b493c7983360a6"]);
const DESERT_BEANS: ReadonlySet<string> = new Set(["92feab9a9810c619", "9ae3d0ac392e6cda"]);
const DRAGON = "22bf8064463f9175";
/** The temples whose tables ask the Goron's Bracelet for push blocks of the kind Obj_MovableBox_A_05 alone, which ask no
 *  strength in the remake: Link's push check asks it of the heavy A_04 kind only (read), and an adult with none moved every
 *  one of these (seen in the game 2026-12-23 and 2026-12-26). Forest: 6472a353, 52d23b35. Shadow: f6250e77, to the chest with a small key
 *  whose lock the rest lies past. Water: 6bfad1b8, to the dragon's chest and its key (it moves once Zelda's Lullaby was played at the
 *  tablet there: a wall not seen stands round it until then); ce77a8f0, to the Boss Key's. The rules
 *  the tables are made from name the strength there for nothing else but "Bombs or strength" (Shadow, the skull
 *  statues), and those ways ask the Bomb Bag by name. An ADULT's ways only: no child was seen to push one (free_blocks.ts). */
const FREE_BLOCKS: ReadonlySet<string> = new Set(["ForestTemple", "ShadowTemple", "WaterTemple"]);
const noPushStrength = (ws: Way[]): Way[] => ws.map((w) => {
  const { "Progressive Strength Upgrade": level, ...rest } = w;
  return level === 1 ? rest : w;
});
/** The Shadow Temple's chest before Dead Hand (bug 775): the floor on the way falls for good, and its hole is climbed on
 *  the far side alone. Who came by the Hookshot has no way back but a song. */
const DEAD_HAND_CHEST = "c9b6fa7844300a71";
/** Past the Shadow Temple's drop before the guillotines (bug 789; measured in the map): 4 m down a wall with nothing to climb
 *  by, and over the ledge a Hookshot target. Four chests, a Skulltula and two pots; the rest in there ask the Hookshot by
 *  their own rows (logic/test/shadow_way_back.ts holds both). */
const DROP_SPIDER = "eafe60e592e9a3fb";
const PAST_DROP: ReadonlySet<string> = new Set(["7aeee5ed95a7b2f8", "503da0706624f6da", "8f8e98673c407743", "339bcc54345541e7", DROP_SPIDER, "d345a9654e727da2", "db11c0d157240723"]);
/** Behind the Spirit Temple's last locks (bug 748, with small keys Anywhere): the Boss Key's chest, the topmost chest,
 *  Twinrova's heart and the Silver Gauntlets. Five locks, and two of the five keys never leave their chests: one in the
 *  statue's hand (Zelda's Lullaby), one in young Link's first rooms (SPIRIT_EARLY). Who spends the others on locks he need
 *  not open wants all five. That an adult reaches the lock that wastes the fifth is inferred: strict on purpose. */
const SPIRIT_LAST: ReadonlySet<string> = new Set(["e1d25a9ccd2acdfe", "bfe8a21e1a060a3a", "41811f125b1eedd5", "228e7b7a60ba339b"]);
const SPIRIT_EARLY = "4f26a195e1a40726";
/** With the small keys in their own chests (bugs 905 and 1161): what the worst order of the five locks takes. The locks and
 *  the proof: logic/test/spirit_door_orders.ts; that Link walks to each lock is inferred. All five key chests' rules: the
 *  climb (young Link's lock; an adult can open the other four first), the Silver Gauntlets and all behind the last lock
 *  (SPIRIT_LAST). The east side, with the Mirror Shield's chest on the statue's hand: all but the one that lies there. What
 *  only an adult reaches past his first lock: the two that lie before it and the west side's, for young Link can spend two
 *  keys first, on his own lock and the west one. The two chests either age reaches: young Link's. (Some pots borrow a row
 *  of other rooms, so they are named.) */
const SPIRIT_CLIMB = "14d5a5e50bd51ac7", SPIRIT_ARMOS = "a71e7700463b4bb5", SPIRIT_RIGHT = "3b5e6ea69d7d2458", SPIRIT_SUN = "f19252eeb3665718";
const SPIRIT_KEYS: readonly string[] = [SPIRIT_EARLY, SPIRIT_RIGHT, SPIRIT_SUN, "1e937e4a772e9fb3", SPIRIT_ARMOS];   // (each asks those before it at most)
const PAST_EAST_LOCK: ReadonlySet<string> = new Set(["c2d8d982a99411ce", "7ee3170a9e18d404", SPIRIT_ARMOS, "8af25d13333bf6dc",
  "b0b69de6f2fd72b9", "6c31bd62a55eca21", "096ece7d89027503", "200728be0d2ac33a"]);
const PAST_ADULT_LOCK: ReadonlySet<string> = new Set(["1e937e4a772e9fb3", "b329070612b6f1b9", "4696b2730de0516c", "b3d9f353599eea53", "8c8bb95471d20d02", "6e584d7f5a1ee3e2"]);
const PAST_FIRST_LOCK: ReadonlySet<string> = new Set(["c03d32a754e00f7b", SPIRIT_SUN]);
/** Two pots in the tunnel behind the face of the Spirit Temple's great statue (bug 806; read in the map files, 2026-12-24).
 *  The face opens for full light alone: the Mirror Shield, from the topmost rooms. Then a Hookshot target in the tunnel, from
 *  the floor the light let down. So the topmost chest's row and a Hookshot (hook_asks). They stand before the Boss Key's door. */
const FACE_POTS: ReadonlySet<string> = new Set(["0acd757d4a591a9e", "3ba9680240a9fdd8"]), TOPMOST_CHEST = "bfe8a21e1a060a3a";
/** Past the Water Temple's three locks in a line (pillar, second floor, third floor) with its keys at home: Dark Link's
 *  chest, the dragon's for who comes by the river, and the river's Gold Skulltula with the pots that borrow its row. */
const PAST_THREE_LOCKS: ReadonlySet<string> = new Set(["faa0fc3748e1cbfd", DRAGON, "d731ea6a04d0fd01"]);
interface OverVariant { by_actor: Record<string, { ways: Way[]; kind?: string }>; named?: Record<string, Way[]>; own?: Record<string, Way[]>;
  own_from?: Record<string, Record<string, Way[]>>; letter?: { actors?: Array<string | number>; named?: string[] } }

/** A spot: [area, item, a dungeon's (or null), why it stays (or null), kind (Obj_TBox... or gift/scrub/...),
 *  position (or a gift's name), event] */
export type Spot = [string, string, boolean | null, string | null, string, unknown, string];

/** What main() has read from the game before the rules are made (its locals at line 14146). */
export interface Inputs {
  settings: Rec;
  spots: PyMap<Spot>;                         // the chests, in the order first read
  maps: PyMap<FS>;                            // a check's hash -> the names of the map files that have it
  skulls: PyMap<[string, unknown, boolean, boolean, boolean]>;
  pieces: PyMap<[string, unknown]>;
  bosses: PyMap<string>;
  boss_seen: PyMap<[string, unknown]>;
  suns: FS;
  rutos: FS;
  pots: PyMap<[string, number[], string]>;
  placed: PyMap<Array<[string, number[], unknown]>>;
  every_skull: PyMap<[string, unknown]>;
  which: number;
  keys_mode: number;
  logic_now: boolean;
  shield_shelf: boolean;
  soil: FS;                                   // the Gold Skulltulas in bean soil
  potTable: FS;
  progression: FS;                            // PROGRESSION before main adds the seed's gating items
  /** the names (lesson_flag's) whose flags the game's flag list has (flagged() at 14624, for lesson_items): read from
   *  the game at run time; null when the list could not be read (Python stops then, if it is asked); left out, no
   *  lesson_only is made (the rules alone: test/rules_diff.ts) */
  lessonFlagged?: FS | null;
  /** the seed's placement: defaults to the current placement */
  placement?: number;
}

/** What the random streams gave (another branch makes them). */
export interface Streams {
  shopPrices: number[];                       // shop_price's draws, in order
  fairyPrices: PyMap<number> | null;          // fairy_prices: {flow: price}
  entrances: Array<PyMap<string>> | ((progression: FS) => Array<PyMap<string>>);   // each entrance_shuffle/entrance_mixed
                                              // result, in order: {door: dungeon}; or made when main makes them (14285), from
                                              // PROGRESSION as it is then (pipeline/src/seed.ts)
  fights: PyMap<string> | null | (() => PyMap<string> | null);   // boss_shuffle: {room: boss}; or made at 14733
}

/** What main() holds where list_names runs (14522): what a new seed's check rules are found by (pipeline/src/names.ts) */
export interface UserPoint {
  spots: PyMap<Spot>;
  gifts: PyMap<Rec>;
  shelves: PyMap<[Rec, number, string]>;
  magicChest: string | null;
  /** items_as_placed (1546) on spots given (changed in place): the Boss Keys' and small keys' tags */
  itemsAsPlaced: (sp: PyMap<Spot>) => { bossTags: PyMap<string>; smallTags: PyMap<string>; ringCounts: PyMap<number>; wasThere: PyMap<string> };
}

/** A check rule line found for a check (user_found's UserRule): only, and its ways [{item: level}, an adult's]. */
export interface UserRule { only: boolean; ways: Array<[PyMap<number>, boolean]> }

/** What the rules wait for that is no item: whom Link has beaten, by the dungeon whose boss he is. The rules themselves
 *  say it in items (what a boss takes stands for the boss), which is right for the fill and says nothing to who asks what
 *  is left when a boss is never fought: place.ts finishesWithout. */
export interface Waits {
  /** the rules with the maker's marks still in them, before those are written out as items; the fixed quests', the fixed
   *  Gold Skulltulas' and Zelda's arrows' among them */
  marked: PyMap<Rule | null>;
  /** a mark -> the bosses it stands for */
  marks: ReadonlyMap<string, readonly string[]>;
  /** a check -> the bosses it waits for (each boss's heart and ending: himself) */
  after: PyMap<string[]>;
  /** a check listed outdoors that is had from inside a dungeon alone -> that dungeon (the chests of the Colossus's hands) */
  inside: PyMap<string>;
  /** each boss -> his fight's own rule, as marked, and whom that waits for */
  fights: PyMap<{ rule: Rule | null; after: string[] }>;
  /** the ids of Made.fixedQuests, of Made.keptTokens (those of fixed Gold Skulltulas) and of Made.fixedLight */
  quests: string[];
  tokens: string[];
  light: string;
}

export interface Made {
  needs: PyMap<Rule | null>;
  waits: Waits;
  progression: FS;
  kingZora: Rule | null;
  counted: boolean;
  fixedLight?: Rule;
  fixedQuests: Array<[Rule | null, string]>;
  keptTokens: Array<[Rule | null, string]>;
  points: Record<string, { needs: PyMap<Rule | null>; progression: FS }>;
  logic: boolean;
  /** what place_in and place() read besides the rules (place/src/prep.ts) */
  place: PlaceFacts;
  /** main()'s final skull_asks and heart_asks (after 14761): a Gold Skulltula's, and a lying check's (a piece, a pot,
   *  a boss's heart), own rule as the Tracker falls back to it. As in Python, a call may mark the check as ruled by
   *  its dungeon's table (own_rule): call them after the needs are taken. */
  skullAsks: (h: string, at?: string | null) => Rule | null;
  heartAsks: (h: string) => Rule | null;
}

/** main()'s locals at 14852 that place() and its preparation read (place/README.md) */
export interface PlaceFacts {
  spots: PyMap<Spot>;                 // every spot, its item as placed (key tags, starting items' junk, maps' junk)
  gifts: PyMap<Rec>;
  lessons: string[];                  // the lessons' hashes (Songs on)
  endings: string[];                  // the dungeons' endings' hashes (Dungeon rewards on)
  holds: PyMap<FS>;                   // what a fussy spot may hold, before the dungeon items anywhere (14644-14671)
  lessonOnly: PyMap<[FS, FS]>;        // lesson_only (14614-14635)
  bossTags: PyMap<string>;
  smallTags: PyMap<string>;
  keySets: PyMap<FS>;
  noWay: string[];                    // the checks the table gives no way for whoever is sent there (they hold junk alone)
  /** such a check, asked when the Tracker's rows are made (a piece or pot that is no spot is found only then); never
   *  with No Logic, where it may hold anything and stays on the Tracker */
  noWayHas: (h: string) => boolean;
  ruleAs: PyMap<string>;              // a pot with no rule of its own -> the check whose rule it takes (RULE_AS)
  ruleBoth: PyMap<[string, string]>;  // a pot (a dungeon's or the overworld's) that asks more than one check -> the last two joined (the first may be a `both|a|b` key itself)
  ruleKept: string[];                 // such pots whose two sources cannot be joined: the first alone
  ruleEasiest: PyMap<string>;         // an overworld pot -> the source it had before the nearest was joined in (its area's easiest of its kind)
  doorOf: PyMap<string>;              // a moved dungeon -> the door it is behind
  doorAccess: PyMap<Rule | null>;
  masterShuffled: boolean;
  bossNeed: (folder: string) => Rule;
  /** for the steps after place() (pipeline/src/seed.ts): main's values of the same names */
  able: string[];                     // the Gold Skulltulas taking part
  joined: PyMap<string>;              // a joined spot's hash -> its kind ("skulltula", "piece", "pot"), in main's order
  shelves: PyMap<[Rec, number, string]>;   // a shop shelf's hash -> [its shop, its place in the goods list, the game's actor]
  shelfPrices: PyMap<number>;
  magicChest: string | null;
  ringCounts: PyMap<number>;          // Key rings: {dungeon: the keys its ring is} (items_as_placed's ring_counts)
  wasThere: PyMap<string>;            // a chest whose map, compass or small key a rupee stands in for -> that item
  behind: PyMap<string>;
  fights: PyMap<string>;
}

/** A wait that can never be met (Python's ValueError of door_waits and song_waits_out): its words */
export class WaitsLoop extends Error {}

/** door_waits (rando_seed.py 1703 at songs-off-loop): [needs with the checks behind the Shadow Temple's door asking for
 *  gate too, those checks]. areas: a check's area (the Colossus's hands the Spirit Temple's); shut: the dungeon the door
 *  leads to; waits: boss_key_story's; bossRoom: a moved boss's dungeon -> the room it is fought in; nocturneWaits:
 *  ENTRANCE_NOCTURNE_WAITS; fit: fit_rule. WaitsLoop: one of those temples is itself done behind the door */
export function doorWaits(ns: PyMap<Rule | null>, gate: Rule, areas: PyMap<string>, shut: string, waits: PyMap<string[]>,
                          bossRoom: PyMap<string>, nocturneWaits: readonly string[], fit: (r: Rule | null) => Rule | null): [PyMap<Rule | null>, Set<string>] {
  const temples = new Set<string>([...[...waits.values()].flat(), ...nocturneWaits]);
  const through = new Set([...temples].filter((d) => d === shut || (bossRoom.get(d) ?? d) === shut));
  const looped = nocturneWaits.filter((d) => through.has(d)).sort(cmpStr);
  if (looped.length) throw new WaitsLoop(`${looped.join(", ")} is done behind the Shadow Temple's door, which waits for it`);
  const out = new PyMap<Rule | null>(), held = new Set<string>();
  for (const [h, n] of ns) {
    const behind = areas.get(h) === shut || (waits.get(h) ?? []).some((d) => through.has(d));
    if (behind) held.add(h);
    out.set(h, behind && n !== null ? fit(andRules(n, gate)) : n);
  }
  return [out, held];
}

/** song_waits_out (rando_seed.py 12115 at songs-off-loop): [needs with the stand-in's rule (gate) wherever a way carries
 *  the mark, the checks so changed]. A way of gate that carries the mark itself is no way to the song. WaitsLoop: gate
 *  has no other way */
export function songWaitsOut(ns: PyMap<Rule | null>, gate: Rule, mark: string, fit: (r: Rule | null) => Rule | null): [PyMap<Rule | null>, Set<string>] {
  const ways = waysOf(gate).filter((w) => !w.has(mark));
  if (!ways.length) throw new WaitsLoop("Zelda's Lullaby and Saria's Song wait for the Deku Tree, and every way to finish it takes one of them");
  const stand = either(undominated(ways));
  const out = new PyMap<Rule | null>(ns), asked = new Set<string>();
  for (const [h, n] of ns) {
    if (n === null || !waysOf(n).some((w) => w.has(mark))) continue;
    const made: FS[] = [];
    for (const w of waysOf(n)) made.push(...waysOf(w.has(mark) ? andRules(w.minus([mark]), stand) : w));
    out.set(h, fit(either(undominated(made))));
    asked.add(h);
  }
  return [out, asked];
}

// ---- small things ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(s: string): number {
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) {   // (the gifts' keys are ASCII: their bytes are their code units; QuickJS has no TextEncoder)
    const b = s.charCodeAt(i);
    if (b > 0x7f) throw new Error("gift_hash: a key not ASCII");
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
/** gift_hash(key) (3315): 0xF1F7000000000000 | crc32 */
export const giftHash = (key: string): string => "f1f70000" + crc32(key).toString(16).padStart(8, "0");
/** a table's decimal id as our hex text */
export const hexId = (h: string | number): string => {
  if (typeof h === "number" && !Number.isSafeInteger(h)) throw new Error("an id read as a JS number past 2^53: read the JSON's ids as text (readTable)");
  return BigInt(h).toString(16).padStart(16, "0");
};

/** A rule table's JSON text read with its 64-bit ids (JSON numbers of 16 digits or more, past a double's exact range)
 *  kept as text: dungeon_keyless.json's `keyless`, the overworld table's letter actors. */
export function readTable(text: string): any {
  return JSON.parse(text.replace(/([\[,:]\s*)(\d{16,})(?=\s*[\],}])/g, '$1"$2"'));
}

const doorKey = (door: string, age: string): string => `door|${door}|${age}`;
const isDoorKey = (h: string): boolean => h.startsWith("door|");

/** check_ages(names) (9768) */
export function checkAges(names: Iterable<string>): string {
  const list = [...names];
  const child = list.some((n) => n.includes("_Child") || !n.includes("_Adult"));
  const adult = list.some((n) => n.includes("_Adult") || !n.includes("_Child"));
  return (child ? "C" : "") + (adult ? "A" : "");
}

const ruleAge = (rel: string): string => {
  const name = rel.split("/").pop()!;
  return name.includes("_Child") ? "Child" : name.includes("_Adult") ? "Adult" : "";
};
const dir = (rel: string): string => rel.slice(0, rel.lastIndexOf("/"));
const cmpBoolNum = (x: [boolean, number], y: [boolean, number]): number =>
  x[0] !== y[0] ? (x[0] ? 1 : -1) : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0;

// ---- the rule making ----

export function makeNeeds(C: Consts, T: Tables, inp: Inputs, streams: Streams,
                          userFoundIn: PyMap<UserRule[]> | ((at: UserPoint) => PyMap<UserRule[]>)): Made {
  const c = <V>(name: string): V => {
    if (!(name in C)) throw new Error("no constant " + name);
    return C[name] as V;
  };
  const S = c<string>("S"), SL = c<string>("SL"), BB = c<string>("BB"), BM = c<string>("BM"), BR = c<string>("BR"),
    LENS = c<string>("LENS"), BOW = c<string>("BOW"), IRON = c<string>("IRON"), LONG = c<string>("LONG"), DS = c<string>("DS"),
    SSC = c<string>("SSC"), ZL = c<string>("ZL"), ZT = c<string>("ZT"), HOOK = c<string>("HOOK"), MASTER = c<string>("MASTER"),
    LETTER = c<string>("LETTER"), LETTER_BOLERO = c<string>("LETTER_BOLERO"), OCARINA = c<string>("OCARINA"),
    BOTTLE = c<string>("BOTTLE"), MILK = c<string>("MILK"), RUTO = c<string>("RUTO"), CHU = c<string>("CHU"),
    DIN = c<string>("DIN"), MAGIC_DOUBLE = c<string>("MAGIC_DOUBLE"), SUN_ITEM = c<string>("SUN_ITEM"),
    TOKEN = c<string>("TOKEN"), NOCTURNE = c<string>("NOCTURNE"), STORMS = c<string>("STORMS"), GOLD_SCALE = c<string>("GOLD_SCALE"),
    CONTAINER = c<string>("CONTAINER"), SPIRIT = c<string>("SPIRIT"), JABU = c<string>("JABU"), WELL = c<string>("WELL"),
    DUNGEON_REQUIEM = c<string>("DUNGEON_REQUIEM"), FLOWER_ENTRY_AREA = c<string>("FLOWER_ENTRY_AREA"),
    SMALL_KEY = c<string>("SMALL_KEY"), BOSS_KEY = c<string>("BOSS_KEY"), DAMPE_EVENT = c<string>("DAMPE_EVENT"),
    DAMPE_HOOK_CHEST = c<string>("DAMPE_HOOK_CHEST"), MAGIC_JUNK = c<string>("MAGIC_JUNK"), OCARINA_TIME = c<string>("OCARINA_TIME");
  const _ZL = c<string>("_ZL"), _SARIA = c<string>("_SARIA"), _TIME = c<string>("_TIME"), _STORMS = c<string>("_STORMS");
  const CHILD = c<FS>("CHILD"), ADULT = c<FS>("ADULT"), MEDALS3 = c<FS>("MEDALS3"), DESERT = c<FS>("DESERT"),
    CHILD_BOMBS = c<FS>("CHILD_BOMBS"), TUNICS = c<FS>("TUNICS"), THIRTEEN = c<FS>("THIRTEEN"), SONG_GROWN = c<FS>("SONG_GROWN"),
    SHIELD_GATES = c<FS>("SHIELD_GATES"), SKULLTULA_ASKS = c<FS>("SKULLTULA_ASKS"), HOUSE_NEED = c<FS>("HOUSE_NEED"),
    DUNGEON_SHUFFLED_ONLY = c<FS>("DUNGEON_SHUFFLED_ONLY"), OVERWORLD_KILL = c<FS>("OVERWORLD_KILL");
  const RULES = c<PyMap<[FS, PyMap<Rule>]>>("RULES");
  const DUNGEON_AP_ITEMS = c<PyMap<string>>("DUNGEON_AP_ITEMS"), OVERWORLD_AP_ITEMS = c<PyMap<string>>("OVERWORLD_AP_ITEMS");
  const DUNGEON_ENTRY = c<PyMap<FS | null>>("DUNGEON_ENTRY"), DUNGEON_ENTRY_SONGS = c<PyMap<FS>>("DUNGEON_ENTRY_SONGS");
  const DOOR_ADULT_AREAS = c<FS>("DOOR_ADULT_AREAS");
  const ENTRANCE_ADULT = c<string[]>("ENTRANCE_ADULT"), ENTRANCE_ADULT_PASS = c<string[]>("ENTRANCE_ADULT_PASS");
  const PARTIAL_AREAS = c<string[]>("PARTIAL_AREAS");
  const GIFTS = c<Rec[]>("GIFTS"), SONGS = c<Rec[]>("SONGS"), REWARDS = c<Rec[]>("REWARDS"), SCRUBS = c<Rec[]>("SCRUBS");
  const DUNGEON_FOLDERS = c<string[]>("DUNGEON_FOLDERS");
  const a = inp.settings as Record<string, any>;
  const P = inp.placement ?? PLACEMENT;
  requirePlacement(P);
  // (SONG_WAITS_FROM: _SONG_WAITS, the songs whose need the rules mark; main sets it before the rules are made, 14444)
  let songWaits: FS = NONE_FS;
  const SONG_WAIT_MARK = c<string>("SONG_WAIT_MARK");
  const spots = new PyMap<Spot>();
  for (const [h, s] of inp.spots) spots.set(h, [...s] as Spot);
  const maps = inp.maps, pots = inp.pots, placed = inp.placed, skulls = inp.skulls, pieces = inp.pieces;
  const bosses = new PyMap<string>(inp.bosses), boss_seen = inp.boss_seen, suns = inp.suns, rutos = inp.rutos;
  const which = inp.which, keys_mode = inp.keys_mode;
  const has = <K>(m: Map<string, K> | FS, k: string | null | undefined): boolean =>
    k !== null && k !== undefined && (m instanceof FS ? m.has(k) : m.has(k));
  const inList = (xs: readonly unknown[], x: unknown): boolean => xs.includes(x);

  // the module's state main() sets (globals in Python)
  const BOLERO = "Item_Melody_FireBolero";
  let PROGRESSION: FS = inp.progression;
  let LETTER_AS = SSC;
  let MASTER_SHUFFLED = false;
  const TIME_BLOCKS = true;   // (placement >= TIME_BLOCKS_FROM)
  const FLOWER = true;        // (_FLOWER_ENTRY: placement >= FLOWER_ENTRY_FROM)
  const RULE_AS = new PyMap<string>();
  const RULE_EASIEST = new PyMap<string>();   // (an overworld pot -> the source it had before: its area's easiest check of its kind)
  const RULE_ALSO = new PyMap<string[]>(), RULE_BOTH = new PyMap<[string, string]>(), RULE_KEPT: string[] = [];   // (rule_sources' second tier)
  let KING_ZORA: Rule | null = null;
  const points: Made["points"] = {};
  const point = (name: string, needs: PyMap<Rule | null>): void => {
    points[name] = { needs: new PyMap(needs), progression: PROGRESSION };
  };

  // ---- helpers (module functions of rando_seed.py) ----
  const rule = (area: string, event: string): Rule => {   // (3485)
    const r = RULES.get(area);
    if (!r) return PROGRESSION;
    const [def, byEvent] = r;
    return byEvent.has(event) ? byEvent.get(event)! : def;
  };
  const tokens = (n: number): string => c<string>("TOKEN_WORD").replace("%d", String(n));
  const tokenCount = (word: string): number | null => {
    const at = word.indexOf(":");
    const head = at < 0 ? word : word.slice(0, at), n = at < 0 ? "" : word.slice(at + 1);
    return head === "Tokens" && /^[0-9]+$/.test(n) ? Number(n) : null;
  };
  const wallet_need = (price: number): FS => {   // (2678)
    const W = c<Array<[number, FS]>>("WALLETS");
    for (const [most, need] of W) if (price <= most) return need;
    return W[W.length - 1][1];
  };
  const door_need = (need: FS, adultOnly: boolean, openForest = false, area: string | null = null, song = false,
                     swordAsked = true, own: FS[] | null = null): FS => {   // (270)
    if (!adultOnly) return need;
    const sword = MASTER_SHUFFLED && swordAsked ? [MASTER] : [];
    if (!need.sup(ADULT)) return need.or(sword);
    const free = new Set<string>([BM]);
    if (!(area !== null && c<FS>("DOOR_SCALE").has(area)) && (LETTER_AS !== SSC || !need.has("Item_Scale_Gold"))) free.add(LETTER_AS);
    if (openForest) for (const x of [S, SL, DS]) free.add(x);
    if (area !== null && c<FS>("DOOR_NO_BOMBS").has(area)) for (const x of [BB, BR]) free.add(x);
    const DOOR_SONGS = c<PyMap<FS>>("DOOR_SONGS");
    if (area !== null && DOOR_SONGS.has(area)) for (const x of [_ZL, _SARIA, _TIME, _STORMS]) if (!DOOR_SONGS.get(area)!.has(x)) free.add(x);
    if (TIME_BLOCKS) {
      if (area !== null && c<FS>("TIME_BLOCK_AREAS").has(area)) free.delete(_TIME);
      else free.add(_TIME);
    }
    // All of `free` is what the three-stones stand-in brought and the dungeon has no need of, by the ORIGINAL game's
    // layout (the Song of Time: by the remake's map, where no blue block stands); none of it is backed by a sighting
    // in the game. A room's OWN stay: `own` is the check's table ways (table_own), and an item some of them ask is
    // taken out only where this way holds a table way that does not ask it. (Before, the Bracelet the Forest
    // Temple's table asks past the pushed blocks and Zelda's Lullaby of five Shadow Temple checks went out too.)
    // "Holds" is of what is LEFT: with table ways {Bomb Bag} and {Bracelet} the first taken out leaves the other's
    // way the only one held, and it stays (tested against the full way, both went). An EMPTY list is a check the
    // one sent there cannot do, whose rule asks everything: nothing is taken out of it.
    if (own !== null) {
      if (!own.length) return need.or(song ? [_TIME] : []).or(sword);
      const gone = new Set<string>();
      const held = (t: FS): boolean => need.sup(t) && !t.a.some((i) => gone.has(i));
      for (const x of free) {
        if (!need.has(x)) continue;
        if (own.some((t) => t.has(x)) && !own.some((t) => !t.has(x) && held(t))) continue;
        gone.add(x);
      }
      return need.minus(gone).or(song ? [_TIME] : []).or(sword);
    }
    return need.minus(free).or(song ? [_TIME] : []).or(sword);
  };
  const quest_need = (need0: FS, area: string | null, tunics = false, deep = false): FS => {   // (3346)
    let need = need0;
    const flower = area === FLOWER_ENTRY_AREA && !(FLOWER && need.meets([BB, BR]));
    if (flower || need.sup(THIRTEEN)) need = need.or([BR]);
    if (need.sup(ADULT)) need = need.or([LETTER_AS]);
    if (tunics) {
      const TUNIC_AREAS = c<PyMap<string>>("TUNIC_AREAS");
      if (need.sup(ADULT) && area !== null && TUNIC_AREAS.has(area) && !(deep && area === "ZoraFountain")) need = need.or([TUNIC_AREAS.get(area)!]);
      if (deep && need.has(IRON)) need = need.or([ZT]);
      if (need.sup(MEDALS3) || need.sup(THIRTEEN)) need = need.or(TUNICS);
    }
    return need;
  };
  const fixedSongs = !a.songs && a.ocarina;
  const playsSong = (w: FS) => w.a.some(i => i.startsWith("Item_Melody_"));
  const song_need = (need: FS, area: string | null, key: string | null = null): FS => {   // (10275)
    let out = need;
    if (out.sup(ADULT)) out = out.or(SONG_GROWN);
    const SA = c<PyMap<FS>>("SONG_AREAS"), SG = c<PyMap<FS>>("SONG_GIFTS");
    if (area !== null && SA.has(area)) out = out.or(SA.get(area)!);
    if (key !== null && SG.has(key)) out = out.or(SG.get(key)!);
    // A fixed melody is learned at its lesson, never drawn from the pool.
    if (fixedSongs) return playsSong(out) ? need.or([OCARINA]) : need;
    return out;
  };
  const magic_need = (need: FS): FS => (need.has(LENS) ? need.or([MAGIC_DOUBLE]) : need);   // (6399)
  const zora_ways = (need: Rule, area: string | null): Rule => {   // (3438)
    if (!(area !== null && inList(c<string[]>("ZORA_WAY_AREAS"), area)) || isEither(need) || !need.sup(CHILD_BOMBS) || need.has(BM)) return need;
    const lake = need.minus(CHILD_BOMBS).minus([ZL]).or(CHILD).or([SSC]);
    return either([need, lake]);
  };
  const forest_open = (need: FS, area: string | null = null): FS => {   // (3475)
    if (!need.sup(CHILD) || need.has(BM)) return need;
    const FF = c<PyMap<FS>>("FOREST_FLOOR");
    let floor = area !== null && FF.has(area) ? FF.get(area)! : NONE_FS;
    if (FLOWER && area === FLOWER_ENTRY_AREA && need.meets([BB, BR])) floor = NONE_FS;
    return need.minus(CHILD).or(floor);
  };
  const shield_need = (need: FS): FS => (need.has(S) ? need.or(SHIELD_GATES) : need);   // (2113)
  const progressive_need = (need: FS, shuffled: FS): FS => {   // (2533)
    const more = new Set(need.a);
    for (const tiers of c<string[][]>("PROGRESSIVE_TIERS")) {
      tiers.forEach((item, k) => {
        if (need.has(item)) for (const i of tiers.slice(0, k)) if (shuffled.has(i)) more.add(i);
      });
    }
    return new FS(more);
  };
  const ocarina_need = (need: Rule, lesson = false): Rule =>   // (12522)
    each((w) => (lesson || w.a.some((i) => i.startsWith("Item_Melody_")) ? w.or([OCARINA]) : w), need);
  const letter_need = (need: Rule, area: string | null, bolero = false): Rule => {   // (12265)
    if (!(area !== null && c<FS>("LETTER_AREAS").has(area))) return need;
    return each((w) => (w.has(BB) || w.has(LETTER) ? w : either([w.or([LETTER]), w.or([BB]), ...(bolero ? [w.or([LETTER_BOLERO])] : [])])), need);
  };
  const stick_need = (need: FS, letter: boolean, bolero = false): Rule => {   // (12253)
    if (!need.has(S)) return need;
    const base = need.minus([S]);
    if (!letter || base.has(BB) || base.has(LETTER)) return base;
    const ways = letter_need(base, "GoronCity", bolero);
    return either([need, ...waysOf(ways)]);
  };
  const hook_need = (need: FS, also: string | null = null): Rule => {   // (3406)
    const ws = [HOOK, LONG, ...(also ? [also] : [])];
    return ws.some((w) => need.has(w)) ? need : either(ws.map((w) => need.or([w])));
  };
  // The doors that need the Hookshot themselves, whatever dungeon is behind them: the Forest Temple's (the branch over
  // it in the meadow: seen in the game 2026-12-23, walking and jumping stop below the lip and the short Hookshot pulls
  // Link up) and the Water Temple's (the lake gate's ring turns only
  // for the Hookshot's hit: the owner in play, 2026-11-22). The need is the DOOR's: a dungeon behind its own door of
  // these asks it of every check (hook_area), a dungeon moved behind one gets it from the door's rule (door_needs),
  // and the Forest Temple moved elsewhere no longer asks it for a door it is not behind (its rooms' own needs are in
  // the dungeon's table, as every dungeon's). The Fire Temple's is asked on BOTH sides, strict until seen: of
  // whatever is behind its door (the crater's broken bridge: HOOK_DOORS, with DOOR_ASKS below for what else may
  // cross it), and of the temple's own checks wherever the temple stands (HOOK_INSIDE: the local Hookshot notes
  // names a Hookshot lift inside it, tied to no room or check, and nobody has seen whether the upper rooms are
  // reached without it; to be looked at in the game).
  const HOOK_DOORS = new Set(["ForestTemple", "WaterTemple", "FireTemple"]);
  const HOOK_INSIDE = new Set(["FireTemple"]);   // (strict until seen: the lift)
  // What else reaching a DOOR takes, one of each list, asked of whatever is behind that door (door_needs) and of the
  // dungeon's own checks only while it is behind its own door (own_door_ask); a dungeon moved elsewhere does not
  // carry it. An item that is no item of the seed is left out of its list (strict: the others must do).
  // - The Ice Cavern's: an adult comes up to Zora's Fountain with the Bomb Bag or a Scale besides the Lullaby, by the
  //   overworld table (every adult's check of the fountain, "ZF Iceberg Freestanding PoH" at the door among them:
  //   the child's ways to King Zora). The old stand-in asked neither: Standard 261 had the Bomb Bag in Zora's
  //   Domain's chest (the Bomb Bag with the Lullaby, or a Scale) and the Silver Scale in the Cavern.
  // - The Fire Temple's: the door stands across the crater's broken bridge from Goron City's side: the Hookshot, the
  //   Hover Boots, or the Bolero of Fire's warp to its side. NOT from the tables (no check of the overworld table
  //   stands at that door) and not seen in this game: the original's layout, as the second judge has it. Strict
  //   until seen in the game. While HOOK_DOORS asks the Hookshot outright
  //   at this door the list adds nothing; it is what the door asks should the game show the other two cross.
  const DOOR_ASKS = new PyMap<FS[]>([
    ["IceCavern", [fs(BB), fs(SSC), fs(GOLD_SCALE)]],
    ["FireTemple", [fs(HOOK), fs(LONG), fs("Item_HoverBoot"), fs("Item_Melody_FireBolero")]],
  ]);
  const door_ask = (n: Rule | null, door: string): Rule | null => {
    // (Progressive items: the Longshot is the Hookshot's second find, which the rules ask with it, so its own way
    //  says nothing more and only makes every rule behind the door longer)
    const alts = (DOOR_ASKS.get(door) ?? []).filter((t) => t.a.every((i) => PROGRESSION.has(i)) && !(a.progressive && t.has(LONG)))
      .map((t) => (a.ocarina && t.a.some((i) => i.startsWith("Item_Melody_")) ? t.or([OCARINA]) : t));
    if (n === null || !alts.length) return n;
    return each((w) => (alts.some((t) => w.sup(t)) ? w : either(alts.map((t) => w.or(t)))), n);
  };
  const own_door_ask = (n: Rule | null, area: string | null): Rule | null =>
    area !== null && DOOR_ASKS.has(area) && !moved_to.has(area) ? door_ask(n, area) : n;
  const hook_area = (area: string): boolean => HOOK_INSIDE.has(area) || (HOOK_DOORS.has(area) ? !moved_to.has(area) : c<FS>("HOOK_AREAS").has(area));
  const hook_asks = (area: string | null, event = "", key: string | null = null, h: string | null = null): boolean =>   // (3414)
    (area !== null && hook_area(area)) || event === DAMPE_EVENT || (key !== null && c<FS>("HOOK_GIFTS").has(key)) ||
    (h !== null && c<FS>("HOOK_SKULLS").has(h)) || (h !== null && c<PyMap<number>>("HOOK_SKULLS_FROM").has(h)) ||   // (HOOK_PLACEMENT is 64)
    (h !== null && FACE_POTS.has(h));
  // ---- The four carpenters' rescue (Gerudo's Fortress) ----
  // The horseback archery's keeper, the Training Ground's keeper, the Wasteland gate's guard and the fortress's patrols
  // turn friendly only once the four carpenters are freed, each by beating a Gerudo fighter at his cell. The Gerudo's
  // Card is no item here, so the rules name what wins those fights instead.
  // RESCUE_WEAPONS is the ONE list of what wins them, each by what was seen in this game:
  //  - the Master Sword: the game's own way (asked only when it is shuffled; otherwise the adult has it);
  //  - the Bomb Bag: the owner, from play: bombs beat her.
  // Not in the list: the Bow (seen 2026-12-23: arrows take 2 of her 18 health at each opening, but five tries with
  //  no sword all ended in the cell; add it here when a win with arrows alone is seen); the Hookshot and the Longshot
  //  (the game's numbers: no damage to her); the Kokiri Sword in an adult's hand (not seen against her).
  const RESCUE_WEAPONS = (): string[] | null => (MASTER_SHUFFLED ? [MASTER, BB] : null);   // (null: nothing more to ask)
  const weapon_need = (need: FS): Rule => {
    const ws = RESCUE_WEAPONS();
    return ws === null || ws.some((w) => need.has(w)) ? need : either(ws.map((w) => need.or([w])));
  };
  // The cells lie past the kitchen: the table's row of the cells asks the Bow, the Hover Boots or a Hookshot (or the
  // Card, which only the rescue itself gives).
  const KITCHEN = [BOW, "Item_HoverBoot", HOOK, ...(a.progressive ? [] : [LONG])];
  const rescue_need = (need: FS): Rule => {
    if (KITCHEN.some((w) => need.has(w)) || need.has(LONG)) return weapon_need(need);
    const had = start_held((a.start ?? []) as string[]);
    if (KITCHEN.some((w) => had.has(w) || !PROGRESSION.has(w))) return weapon_need(need);
    return either(KITCHEN.flatMap((w) => [...waysOf(weapon_need(need.or([w])))]));
  };
  // (bug 763, strict on purpose: the fortress's Gold Skulltula 9.8 m up a wall asks one of the same three where the guards
  //  let Link pass too, and so the rescue's road is not asked. That no bomb and no jump reaches it is not seen)
  const FORTRESS_SPIDER = "81ed4ed76699e3d8";
  const reach_need = (need: FS): Rule => {
    if (KITCHEN.some((w) => need.has(w)) || need.has(LONG)) return need;
    const had = start_held((a.start ?? []) as string[]);
    if (KITCHEN.some((w) => had.has(w) || !PROGRESSION.has(w))) return need;
    return either(KITCHEN.map((w) => need.or([w])));
  };
  const RESCUE_GIFTS = new Set(["archery_heart", "archery_quiver"]);   // (the horseback archery's keeper)
  const WASTELAND = "HountedWasteland", COLOSSUS = "DesertColossus", FORTRESS = "GerudoFortress", TRAINING = "GerudoTrainingGround";
  // (the fortress's red rupee chest by the gate: "nothing but reaching it as an adult", the owner 2026-11-23. The pot beside it
  //  keeps the rescue's road where the guards see Link, as its row and the second judge have it: to the strict side)
  const FORTRESS_FREE = new Set(["e6a415884d4825c9"]);
  // (the Spirit Temple's two hand chests lie in the Colossus's area and are reached from inside the temple: SPIRIT_HANDS)
  let colossusHands: Set<string | null> | null = null;
  const colossus_hand = (h: string): boolean =>
    (colossusHands ??= new Set(c<string[]>("SPIRIT_HANDS").map((n) => boss_heart(n)))).has(h);
  /** The ways of a check that go through the rescue ask for one of RESCUE_WEAPONS:
   *  the archery's prizes; the Wasteland (its gate); the Colossus by land (every way without the Requiem; not the
   *  hand chests of a Spirit Temple moved behind another door); the fortress past its patrols, unless "Gerudo guards
   *  let Link pass" is on (the patrols then do not see him; the keepers and the gate's guard still wait); the
   *  Training Ground behind its own door (a dungeon moved behind that door gets it from the door's rule). */
  const rescue_asks = (n: Rule | null, area: string | null, key: string | null = null, h: string | null = null): Rule | null => {
    if (n === null || area === null) return n;
    if ((key !== null && RESCUE_GIFTS.has(key)) || area === WASTELAND || (area === TRAINING && !moved_to.has(TRAINING)) ||
        (area === FORTRESS && !a.gerudo_guards && !(h !== null && FORTRESS_FREE.has(h)))) return each(rescue_need, n);
    if (h === FORTRESS_SPIDER) return each(reach_need, n);
    if (area === COLOSSUS && !(h !== null && colossus_hand(h) && moved_to.has(SPIRIT)))
      return each((w) => {
        if (!w.has(c<string>("REQUIEM"))) return rescue_need(w);
        if (h !== null && maps.has(h) && checkAges(maps.get(h)!.a) === "A") return either(desert_return(w, false));
        // (what both ages take, the Great Fairy's gift: as a child, or with an adult's way out as an adult)
        return either([...desert_return(w, true), ...(h !== null && maps.has(h) && checkAges(maps.get(h)!.a) === "C" ? []
          : adultRoutes.flatMap((grown) => desert_return(w.or(grown), false)))]);
      }, n);
    return n;
  };
  const soil_need = (need: Rule, soil: boolean, bottles: boolean): Rule => (soil && bottles ? each((w) => w.or([BOTTLE]), need) : need);
  const start_held = (codes: string[]): FS => {   // (9514)
    const SI = c<PyMap<unknown[]>>("START_ITEMS"), SA = c<PyMap<string[]>>("START_ALSO");
    return new FS([...codes.map((k) => SI.get(k)![0] as string), ...codes.flatMap((k) => SA.get(k) ?? [])]);
  };
  const start_need = (need: Rule | null, held: FS): Rule | null => {   // (9519)
    if (!held.size) return need;
    // (Python's each() hands None to frozenset(): a TypeError, the seed maker stops; never on a real seed)
    if (need === null) throw new TypeError("start_need: a rule of None with starting items held");
    return each((w) => w.minus(held), need);
  };
  const shut_door = (r: Rule | null, progression: FS): Rule | null => {   // (9997)
    if (r === null || !progression.has(LETTER_AS)) return r;
    return each((w) => (w.sup(fs(BB, BM)) ? w.or([LETTER_AS]) : w), r);
  };
  const castle_keys = (r: Rule | null, keySets: PyMap<FS>): Rule | null => {   // (10006)
    let keys = NONE_FS;
    for (const [d, ks] of keySets) if (d !== "InsideGanonCastle") keys = keys.or(ks);
    return r !== null ? each((w) => w.or(keys), r) : null;
  };

  // fit_rule (10607) and the tracker's letters it counts by
  const CHECK_CODES = c<PyMap<string>>("CHECK_CODES"), CHECK_NEED = c<number>("CHECK_NEED");
  const token_codes = (way: FS): string[] =>
    way.a.map((w) => tokenCount(w) ?? 0).sort((x, y) => x - y).filter((n) => n).map((n) => "T" + n);
  const key_codes = (way: FS): string[] => {
    const out = new Set<string>();
    for (const word of way.a) {
      if (word.includes("@")) {
        const item = word.split("@")[0], owner = word.split("@")[1].split("#")[0];
        if (DUNGEON_FOLDERS.includes(owner) && (item === SMALL_KEY || item === BOSS_KEY)) {
          out.add((item === SMALL_KEY ? "K" : "B") + DUNGEON_FOLDERS.indexOf(owner));
        }
      }
    }
    return [...out].sort(cmpStr);
  };
  const rule_text = (way: FS): string =>
    [...[...CHECK_CODES].filter(([item]) => way.has(item)).map(([, code]) => code), ...token_codes(way), ...key_codes(way)].join(",") || "-";
  // (`first`: a way that keeps its room whatever the shorter ones take)
  const fit_rule = <R extends Rule | null>(need: R, first: FS | null = null): R | Rule => {   // (null for null alone)
    if (!(need instanceof Either)) return need;
    const kept = new Set<FS>();
    let size = -1;
    const sorted = [...need.ways].sort((x, y) => x.size - y.size || cmpList(x.a, y.a)), held = first && sorted.find((w) => w.key === first.key);
    for (const way of held ? [held, ...sorted.filter((w) => w !== held)] : sorted) {
      const text = rule_text(way).length + 1;
      if (kept.size && size + text > CHECK_NEED) continue;
      kept.add(way);
      size += text;
    }
    return either(sorted.filter((w) => kept.has(w)));
  };
  /** the same for a check past an enemy (FOES, the Ice Cavern): it has a way for every weapon, and one that asks all
   *  another asks and more takes no room from the others */
  const foughtRows = new Set<string>();
  const fit_fought = (need: Rule | null, h: string): Rule | null =>
    fit_rule(need !== null && (foughtRows.has(h) || foughtRows.has(RULE_AS.get(h) ?? h)) ? either(undominated(waysOf(need))) : need);

  // the dungeon table (dungeon_table_for, dungeon_table: 11591, 11660)
  const longer = (ws: Way[] | null | undefined): Way[] | null =>
    !ws ? (ws ?? null) : ws.map((w) => (w["Progressive Hookshot"] === 1 ? { ...w, "Progressive Hookshot": 2 } : w));
  const dungeonTable = new PyMap<DEntry>(), aloneEntries = new PyMap<DEntry>();
  /** PAST_CRAWL's own entries, with a child's ways alone. Each for itself: pots an adult walks to borrow these chests' rows too */
  const past_crawl = (): void => {
    for (const h of PAST_CRAWL) {
      const row = dungeonTable.get(RULE_AS.get(h) ?? h);
      if (row?.[1]) aloneEntries.set(h, [row[0], { ...row[1], adult: [], both: [] }, row[2], row[3]]);
    }
  };
  /** a check's entry: its own where it has one apart (aloneEntries: aloneRows), else the row a pot borrows, or its own row */
  const entry_of = (h: string): DEntry | undefined => aloneEntries.get(h) ?? dungeonTable.get(RULE_AS.get(h) ?? h);
  const bagged = ([ways, ages, child, adult]: DEntry): DEntry => {   // (WELL_CHEST: only the ways that name the bag)
    const by = (ws: Way[]) => ws.filter((w) => "Bomb Bag" in w), or = (ws: Way[] | null) => ws && by(ws);
    return [by(ways), ages && Object.fromEntries(Object.entries(ages).map(([age, ws]) => [age, or(ws)])), or(child), or(adult)];
  };
  const thrown = ([ways, ages, child, adult]: DEntry): DEntry => {   // (FENCE_SPIDER: only the ways that name the Boomerang)
    const by = (ws: Way[]) => ws.filter((w) => "Boomerang" in w), or = (ws: Way[] | null) => ws && by(ws);
    return [by(ways), ages && Object.fromEntries(Object.entries(ages).map(([age, ws]) => [age, or(ws)])), or(child), or(adult)];
  };
  const shot = ([ways, ages, child, adult]: DEntry): DEntry => {   // (VINE_SPIDER: only the ways that name what flies that far)
    const by = (ws: Way[]) => ws.filter((w) => [...CLIMB_ARMS.child, ...CLIMB_ARMS.adult].some((n) => n in w)), or = (ws: Way[] | null) => ws && by(ws);
    return [by(ways), ages && Object.fromEntries(Object.entries(ages).map(([age, ws]) => [age, or(ws)])), or(child), or(adult)];
  };
  const climbed = ([ways, ages, child, adult]: DEntry): DEntry => {   // (UNDER_WEB: each age's own arms for the climb on its ways)
    const less = (v: Way, w: Way) => Object.keys(v).length < Object.keys(w).length && Object.entries(v).every(([n, l]) => (w[n] ?? 0) >= l);
    const by = (ws: Way[], arms: string[]): Way[] => {
      const armed = ws.flatMap((w) => (arms.some((n) => n in w) ? [w] : arms.map((n) => ({ ...w, [n]: 1 }))));
      return armed.filter((w) => !armed.some((v) => less(v, w)));
    };
    const young = by(ages?.child ?? [], CLIMB_ARMS.child), grown = by(ages?.adult ?? [], CLIMB_ARMS.adult);
    // (with both ages let in, each still climbs with its own: a web one of them broke is not known to stay broken)
    return [by(ways, CLIMB_ARMS.child), ages && { child: young, adult: grown, both: [...young, ...grown] },
      child && by(child, CLIMB_ARMS.child), adult && by(adult, CLIMB_ARMS.adult)];
  };
  const sung = ([ways, ages, child, adult]: DEntry): DEntry => {   // (TIME_BLOCKED: the song and an ocarina on every way)
    const by = (ws: Way[]) => ws.map((w) => ({ ...w, "Song of Time": 1, Ocarina: 1 })), or = (ws: Way[] | null) => ws && by(ws);
    return [by(ways), ages && Object.fromEntries(Object.entries(ages).map(([age, ws]) => [age, or(ws)])), or(child), or(adult)];
  };
  /** an entry with one of the age's arms on every way that names none (FOES). Nothing for him who has a sword anyhow: an
   *  adult from the pedestal, a child from the Forest where it lies. Where grown Link fights and the row has no list for a
   *  child, one sent there keeps the plain ways and brings his own arms, not an adult's. */
  const armed = ([ways, ages, child, adult]: DEntry, arms: Arms): DEntry => {
    const young = PROGRESSION.has(S) ? arms.child : [], old = a.master_sword ? arms.adult : [];
    const by = (ws: Way[], names: readonly string[]): Way[] => (names.length ? both_ways(ws.flatMap((w) => (names.some((n) => n in w) ? [w] : names.map((n) => ({ ...w, [n]: 1 })))), [{}]) : ws);
    return [by(ways, arms.plain === "adult" ? old : young), ages && { child: by(ages.child ?? [], young), adult: by(ages.adult ?? [], old), both: [...by(ages.both ?? [], young), ...by(ages.both ?? [], old)] },
      child ? by(child, young) : arms.plain === "adult" ? by(ways, young) : null, adult && by(adult, old)];
  };
  /** FOES' own entries, each for itself: what stands outside the fight and borrows such a row keeps it as it is */
  const fought = (): void => {
    for (const { bars, ...arms } of FOES) for (const h of bars) {
      if (!PAST_CRAWL.includes(h)) aloneEntries.delete(h);   // (past_crawl has just made its own anew)
      const row = entry_of(h);
      if (row) aloneEntries.set(h, armed(row, arms));
      if (row && a.master_sword) foughtRows.add(h);
    }
    if (a.pots) for (const h of PAST_TORCHES) {
      const row = entry_of(h);
      if (row) aloneEntries.set(h, kindled(row));
    }
  };
  const kindled = ([ways, ages, child, adult]: DEntry): DEntry => {   // (PAST_TORCHES; the plain list is a child's, the adult has his own)
    const lit = (w: Way): boolean => ["Slingshot", "Boomerang", "Dins Fire", "Bow", "Hover Boots"].some((n) => n in w);
    return [both_ways([...ways.filter(lit), ...both_ways(ways.filter((w) => !lit(w)), KINDLING)], [{}]), ages, child, adult];
  };
  const cavernRows: string[] = [], wellRows: string[] = [];
  const GUESSED = new Set<string>();   // (the table's "unmatched" entries: a rule guessed over several actors)
  // No Logic still shows access requirements. Its fill ignores these rules.
  const adultNeedsFire = !(a.ageless & 2);
  const fixedFireRoutes = new Set<string>();
  // The checks the table gives NO way for whoever is sent there (a child in an adult's temple with an empty child's
  // list, an adult in the Cavern with an empty adult's, a joined pot left with none). Their rule asks "every gating
  // item", which is the list as it stands when the rule is made: no key tag, token or other later word is in it.
  const noWay = new Set<string>();
  let fixedFire: Rule | null = null;
  const resolveFire = (rule: Rule): Rule => {
    const fire = fixedFire;
    if (!fire || !waysOf(rule).some(w => w.has(DIN))) return rule;
    return either(undominated(waysOf(rule).flatMap(w => w.has(DIN)
      ? waysOf(andRules(w.minus([DIN]), fire)) : [w])));
  };
  {
    const sword = !!a.master_sword;
    const table = sword && T.dungeon.ms_by_actor ? T.dungeon.ms_by_actor : T.dungeon.by_actor;
    const WATER_LONG = c<FS>("WATER_LONG");
    for (const [h, e] of Object.entries(table)) {
      const id = hexId(h);
      // Only the adult Cavern routes use the original generator's borrowed sticks.
      const adult = e.adult_ways && adultNeedsFire
        ? adultCavernWays(e.names) ?? e.adult_ways : e.adult_ways;
      const ways = FREE_BLOCKS.has(e.folder ?? "") ? noPushStrength(e.ways) : e.ways;
      let entry: DEntry = [sword ? masterForBiggoron(ways) : ways, e.age_ways ?? null, e.child_ways ?? null, adult ?? null];
      if (WATER_LONG.has(id)) entry = [longer(entry[0])!, entry[1], longer(entry[2]), longer(entry[3])];   // (water_long)
      if (id === WELL_CHEST) entry = bagged(entry);
      if (TIME_BLOCKED.has(id)) entry = sung(entry);
      if (id === VINE_SPIDER) entry = shot(entry);
      if (UNDER_WEB.has(id)) entry = climbed(entry);
      dungeonTable.set(id, entry);
      if (e.folder === FREEZARD_FOLDER) cavernRows.push(id);
      if (e.folder === SPIDER_FOLDER) wellRows.push(id);
      if (e.conf === "unmatched") GUESSED.add(id);
    }
    // (the Boss Key's chest up the castle's tower has no row, and took the area's old stand-in, which asks less than the
    //  castle's trials do: it asks what the castle's other checks ask, by the row matched to the pot below it)
    const pot = dungeonTable.get(TOWER_POT);
    if (pot && !dungeonTable.has(TOWER_CHEST)) dungeonTable.set(TOWER_CHEST, pot);
  }
  const CHILD_TEMPLES = T.dungeon.child_temples ?? {}, ADULT_DUNGEONS = T.dungeon.adult_dungeons ?? {};
  const bossByName = new Map<string, string>();
  for (const [h, e] of Object.entries(T.dungeonNames.by_actor)) if (e.names && e.names.length === 1) bossByName.set(e.names[0], hexId(h));
  const boss_heart = (name: string): string | null => bossByName.get(name) ?? null;   // (7924)
  const child_temples = (): Set<string> =>
    new Set(Object.entries(CHILD_TEMPLES).filter(([, i]) => i.boss_heart == null || i.boss).map(([f]) => f));
  const adult_finished = (): Set<string> => new Set(Object.entries(ADULT_DUNGEONS).filter(([, i]) => i.boss).map(([f]) => f));
  void child_temples;
  void adult_finished;

  const apItem = (name: string, level: number): string | undefined => DUNGEON_AP_ITEMS.get(`${name}|${level}`);
  // Keep age requirements on the individual route. A child can own the shuffled
  // sword or play Requiem without ever having reached the pedestal.
  // No Logic ignores requirements during placement. F6 still needs the playable route.
  const grown_entry = (openDoor: boolean): FS[] => openDoor ? adultRoutes : [ADULT];
  // The Requiem takes Link to the Desert Colossus, and nothing there takes him home. A child's Haunted Wasteland has the
  // Colossus for its only exit, so he needs another song that carries him; an adult can also cross the river of sand to
  // the fortress with the Longshot or the Hover Boots (bug 699). Not the Bolero: a child's crater is no better. The
  // Serenade and the Prelude would do, but they are no gating items: they count where the game starts with them.
  const desert_return = (need: FS, byChild: boolean): FS[] => {
    const songs = ["Item_Melody_ForestMinuet", "Item_Melody_ShadowNocturne"].filter((i) => PROGRESSION.has(i));
    const had = start_held((a.start ?? []) as string[]);
    const outs = [...songs.map((i) => fs(i)), ...(byChild ? [] : [a.progressive ? fs(HOOK, LONG) : fs(LONG), fs("Item_HoverBoot")])];
    if (!songs.length || [...songs, "Item_Melody_WaterSerenade", "Item_Melody_LightPrelude"].some((i) => had.has(i)) ||
        outs.some((o) => need.sup(o))) return [need];
    return outs.map((o) => need.or(o));
  };
  const dungeon_age_entry = (requiem: boolean, openDoor = false): Record<string, FS[]> => {   // (11647)
    const child = requiem ? desert_return(CHILD.or(["Item_Melody_SpiritRequiem"]), true) : [DESERT];
    const adult = grown_entry(openDoor).flatMap(grown =>
      [...waysOf(rescue_need(grown.or(DESERT.minus(ADULT)))), ...(requiem ? desert_return(grown.or(["Item_Melody_SpiritRequiem"]), false) : [])]);
    return { child, adult, both: child.flatMap((x) => adult.map((y) => x.or(y))) };
  };
  const partial_age_entry = (child: FS[], openDoor = false): Record<string, FS[]> => {   // (11738)
    const adult = grown_entry(openDoor);
    return { child: [...child], adult, both: child.flatMap(x => adult.map(y => x.or(y))) };
  };
  const dungeon_entries = (area: string, progression: FS, wellChild = false, noBottle = false): [FS[], boolean] => {   // (11773)
    const songs = progression.has("Item_Melody_ShadowNocturne");
    const everything = progression.minus(noBottle ? [BOTTLE] : []);
    const own = DUNGEON_ENTRY.get(area) ?? null;
    let entries = [own === null ? everything : songs ? (DUNGEON_ENTRY_SONGS.get(area) ?? own) : own];
    if (area === WELL && songs && wellChild) entries = [CHILD.or(fs(STORMS, OCARINA).and(progression))];
    if (area === DUNGEON_REQUIEM && progression.has("Item_Melody_SpiritRequiem")) entries.push(...desert_return(ADULT.or(["Item_Melody_SpiritRequiem"]), false));
    if (fixedSongs && playsSong(DUNGEON_ENTRY_SONGS.get(area) ?? NONE_FS))
      entries = entries.map(w => w.or([OCARINA]));
    const flower = area === FLOWER_ENTRY_AREA && FLOWER && progression.has(BR);
    const braceletOnly = area === FLOWER_ENTRY_AREA && own !== null ? flowerEntries(own, BB, BR, progression.has(BR)) : null;
    if (braceletOnly) entries = braceletOnly;   // (BRACELET_ENTRY_FROM, bug 319)
    else if (flower) entries.push(own!.minus([BB]).or([BR]));
    return [entries, flower];
  };
  const dungeon_rule = (h: string, area: string, progression: FS, pool: FS, openDoor: boolean, wellChild: boolean,
                        noBottle: boolean, forest: boolean, partial: boolean, moved: string | null): Rule | null => {   // (11800)
    const found = entry_of(h);
    if (!found || !DUNGEON_ENTRY.has(area)) return null;
    let ways = found[0];
    const ageWays = found[1], childWays = found[2], adultWays = found[3];
    if (moved === "child" && inList(ENTRANCE_ADULT, area) && childWays !== null) {   // (child_temple: CHILD_TEMPLES_FROM)
      if (!childWays.length) { noWay.add(h); return progression; }
      ways = childWays;
    }
    if (moved === "adult" && area === "DodongoCavern" && adultWays !== null) {   // (adult_dodongo: ADULT_DODONGO_FROM)
      if (!adultWays.length) { noWay.add(h); return progression; }
      ways = adultWays;
    }
    let [entries, flower] = dungeon_entries(area, progression, wellChild, noBottle);
    const split = moved === "either" && adultWays !== null;
    if (moved) {
      entries = moved === "adult" ? (DOOR_ADULT_AREAS.has(area) ? [ADULT] : grown_entry(openDoor)) : [NONE_FS];
      flower = false;
    }
    let tagged: Array<[Way, FS[]]> = ways.map((w) => [w, entries]);
    // (behind a door for both ages: a way names whose it is, and the door's step gives it that age's way in. What needs
    //  a child's gear and an adult's asks both; a child's list with an adult's gear alone is on the adult's too)
    if (split) tagged = [...ways.map((w) => [w, [ADULT_GEAR.some((n) => n in w) ? fs(CHILD_IN, ADULT_IN) : fs(CHILD_IN)]] as [Way, FS[]]),
      ...adultWays!.map((w) => [w, [fs(ADULT_IN)]] as [Way, FS[]])];
    const modes = ["child", "adult", "both"];
    const nonEmpty = (x: Record<string, Way[] | null> | null): x is Record<string, Way[] | null> =>
      x !== null && Object.keys(x).length > 0;
    if (nonEmpty(ageWays) && area === DUNGEON_REQUIEM) {   // (ages: DUNGEON_AGES_FROM)
      let byAge = dungeon_age_entry(progression.has("Item_Melody_SpiritRequiem"), openDoor);
      if (moved) byAge = { child: [NONE_FS], adult: grown_entry(openDoor), both: grown_entry(openDoor) };
      tagged = modes.flatMap((m) => (ageWays[m] || []).map((w) => [w, byAge[m]] as [Way, FS[]]));
    }
    if (nonEmpty(ageWays) && inList(PARTIAL_AREAS, area) && partial) {
      const byAge = partial_age_entry(entries, openDoor);
      const heldOnly = DUNGEON_SHUFFLED_ONLY.minus(progression).minus(pool);
      tagged = modes.flatMap((m) => (ageWays[m] || [])
        .filter((w) => m === "child" || !Object.entries(w).some(([n, l]) => { const i = apItem(n, l); return i !== undefined && heldOnly.has(i); }))
        .map((w) => [w, byAge[m]] as [Way, FS[]]));
    }
    let plain: FS[] = [], other: FS[] = [];
    // Din's Fire that is not shuffled stays at its fountain, and a way that names it asks what the fountain asks
    // (before, only Dodongo's Cavern as an adult did: everywhere else the word was dropped as if the fire were free).
    const fireStays = !progression.has(DIN) && !pool.has(DIN);
    let onlyNotProg = DUNGEON_SHUFFLED_ONLY.minus(progression);
    if (fireStays) onlyNotProg = onlyNotProg.minus([DIN]);
    for (const [way, ents0] of tagged) {
      let mine = new FS(Object.entries(way).map(([n, l]) => apItem(n, l))
        .filter((i): i is string => i !== undefined && (progression.has(i) || (DUNGEON_SHUFFLED_ONLY.has(i) && pool.has(i)))));
      // A fixed spell still has to be collected. Keep the marker until the
      // fountain's actual overworld routes and price are available below.
      if (fireStays && way["Dins Fire"]) {
        mine = mine.or([DIN]);
        fixedFireRoutes.add(h);
      }
      if (fixedSongs && Object.entries(way).some(([n,l]) => apItem(n,l)?.startsWith("Item_Melody_")))
        mine = mine.or([OCARINA]);
      if (songWaits.size && Object.entries(way).some(([n, l]) => { const i = apItem(n, l); return i !== undefined && songWaits.has(i); })) {
        mine = mine.or([SONG_WAIT_MARK]);   // (a way that takes a song whose lesson waits for the Deku Tree: SONG_WAITS_FROM, 11883)
      }
      const ents = forest ? ents0.map((b) => forest_open(b, area)) : ents0;
      (mine.meets(onlyNotProg) ? other : plain).push(...ents.map((b) => b.or(mine)));
    }
    if (flower) {
      plain = undominated(plain);
      other = undominated(other);
    }
    // (no way at all, as a joined pot's entry with no child's way and every adult's filtered out: not to be had,
    //  as an empty child's list above; either() of nothing would give no rule at all)
    if (!plain.length && !other.length) { noWay.add(h); return progression; }
    // (the fire's marker stays in the way here: it is turned into the fountain's own rule AFTER the Door of Time's
    //  step, which would take the fountain's Lullaby and Bomb Bag out as the stand-in's: at "over" for the checks of
    //  the first pass, in door() and skull_door() for the Gold Skulltulas, the hearts and the bosses. Dodongo's
    //  Cavern as an adult, where that step takes nothing out, turns it at once in the later passes, as it did
    //  before the other dungeons joined: its pots' joined rules keep their ways under fit_rule's limit that way)
    const result = either(plain.length ? plain : other);
    return area === "DodongoCavern" && moved === "adult" ? resolveFire(result) : result;
  };

  /** A dungeon check's own table ways as the seed's items, the list dungeon_rule reads for it (a child's in an adult's
   *  temple he is sent to); null with no table entry. For door_need: what a room asks itself. */
  // (remembered by table row while the seed's items are the same list: the step asks once for every way of every
  //  check, and building the list anew each time cost 6 to 8 percent of a seed's making, measured 2026-12-23)
  let ownMade = new Map<string, FS[]>(), ownItems: FS | null = null;
  const OWN_NEVER = "@own-word-not-free";
  const table_own = (h: string, area: string | null): FS[] | null => {
    const row = RULE_AS.get(h) ?? h, found = entry_of(h);
    if (!found || area === null) return null;
    const child = moved_to.has(area) && who_does(area, moved_to.get(area)!) === "child" && inList(ENTRANCE_ADULT, area) && found[2] !== null;
    if (ownItems !== PROGRESSION) {
      ownMade = new Map();
      ownItems = PROGRESSION;
    }
    const key = (child ? "c" : "a") + (aloneEntries.has(h) ? "alone|" : "") + row;   // (apart from a pot's that borrows it)
    let own = ownMade.get(key);
    if (own === undefined) {
      // A word whose item is no item of the seed is not "nothing asked": Din's Fire that stays at its fountain is
      // the marker dungeon_rule puts in the way; the meter with Magic Off comes with the first magic item and the
      // ocarina with Ocarinas Off at the bridge, and those two are left out; any other (a song with Songs Off) is
      // OWN_NEVER, a word no way holds, so that way is never the "table way that does not ask it". (Before, the
      // Forest Temple's GS First Room, whose ways are the Bow, the Hookshot, Din's Fire or the Bomb Bag, had an
      // empty way for the fire, always held, and lost the Bomb Bag: behind another door it asked nothing.)
      const fireStays = !PROGRESSION.has(DIN) && !pool.has(DIN);
      own = (child ? found[2]! : found[0]).map((way) => new FS(Object.entries(way).map(([n, l]) => apItem(n, l))
        .map((i) => i !== undefined && PROGRESSION.has(i) ? i : i === DIN && fireStays ? DIN
          : (i === MAGIC_DOUBLE && !a.magic) || (i === OCARINA && !a.ocarina) ? null : OWN_NEVER)
        .filter((i): i is string => i !== null)));
      ownMade.set(key, own);
    }
    return own;
  };

  // the overworld table (overworld_variant, overworld_table, overworld_own, letter_checks: 11924-12005)
  const forestWord = a.open_deku && a.open_forest ? "open" : a.open_forest ? "closed_deku" : "closed";
  const doorWord = a.door_song && !a.open_door ? "s" : a.open_door ? "1" : "0";
  const variantKey = `${forestWord},${a.gate_open ? "open" : "zelda"},${doorWord}${a.master_sword && a.open_door ? ",ms" : ""}`;
  const V = T.overworld.variants[variantKey];
  const joinedRows = new Set<string>();
  // (rows of a check for itself: it is out of the hand's reach, where the pots on the floor that borrow its row are not. The
  //  Spirit Temple's fence is the same, in the dungeons' table: aloneEntries)
  const aloneRows = new PyMap<Way[]>();
  const over = new PyMap<Way[]>(), overNamed = new PyMap<Way[]>(), overOwn = new PyMap<Way[]>();
  if (V) {
    for (const [h, e] of Object.entries(V.by_actor)) over.set(hexId(h), e.ways);
    for (const [n, w] of Object.entries(V.named ?? {})) overNamed.set(n, w);
    for (const [h, w] of Object.entries(V.own ?? {})) overOwn.set(hexId(h), w);
    for (const ws of Object.values(V.own_from ?? {})) {
      for (const [h, w] of Object.entries(ws)) overOwn.set(hexId(h), w);
    }
    // Hyrule Field, the Gold Skulltula in the hole west of the woods: its crate stands in the adult's map only once
    // the wall spider of the CHILD's map has been killed, and the one hole over that cave lies under cracked ground,
    // which a bomb or the Hammer opens. A child has no Hammer, and that a cover the adult broke is gone for the child
    // too is not seen: so the Bomb Bag, on every way. It is also the weapon of both ages down there.
    const hole = "7d8ec14bdd1f6341";
    if (overOwn.has(hole)) overOwn.set(hole, overOwn.get(hole)!.map((w) => ({ ...w, "Bomb Bag": 1 })));
    // The cow's hole by Gerudo Valley: two of its pots stand in the child's map alone, and Fire Arrows are an adult's. Its
    // cover breaks as the one above does: the Bomb Bag here too, on every way (the table's other way is the Hammer).
    // Seen in the game (Web682, 2026-12-24): the web an adult burnt down there stands again for the child, and his own bomb opens it.
    for (const h of COW_HOLE_CHILD) for (const rows of [over, overOwn]) if (rows.has(h)) rows.set(h, rows.get(h)!.filter((w) => !("Fire Arrows" in w)).map((w) => ({ ...w, "Bomb Bag": 1 })));
    for (const h of FAR_SPIDERS) for (const rows of [over, overOwn]) if (rows.has(h)) rows.set(h, longer(rows.get(h)!)!);
    for (const rows of [over, overOwn]) if (rows.has(CRATER_HEART)) {
      const ws = rows.get(CRATER_HEART)!, past = (w: Way): boolean => "Bomb Bag" in w || "Megaton Hammer" in w || "Hover Boots" in w;
      rows.set(CRATER_HEART, both_ways([...ws.filter(past), ...both_ways(ws.filter((w) => !past(w)), BOULDER_ARMS)], [{}]));
    }
    const mill = over.get(MILL_HEART)?.filter((w) => !("Boomerang" in w));
    if (mill) aloneRows.set(MILL_HEART, mill.length ? mill : over.get(RACE_CHEST)!);
    if (over.has(FALLS_SPIDER)) aloneRows.set(FALLS_SPIDER, over.get(FALLS_SPIDER)!.filter((w) => "Progressive Hookshot" in w));
    // The soil under the boulder. (The heart's row in `over` is an empty way that its own check's row stands before: as it is.)
    const lifted = (rows: PyMap<Way[]>, h: string) => { if (rows.has(h)) rows.set(h, rows.get(h)!.map((w) => ({ "Progressive Strength Upgrade": 1, ...w }))); };
    lifted(over, TRAIL_SPIDER);
    for (const h of [TRAIL_SPIDER, TRAIL_HEART]) lifted(overOwn, h);
    // The Master Sword shuffled: where something must be killed or cut the tables name what does it only in the
    // variants of the open Door of Time; the others take the sword for granted in every adult's hands. What a place
    // asks there it asks behind any door, so such a row (one that names Biggoron's Sword) is asked beside the door's
    // own; the open forest's, which has no more than the place itself. (The fortress's jailers are left out: bombs win
    // those fights, rescue_need's.)
    // (`joinedRows`: joined so, a rule can name a longer way beside a shorter one that is enough; left out at the end)
    const armed = a.master_sword ? T.overworld.variants[`open,${a.gate_open ? "open" : "zelda"},1,ms`] : undefined;
    if (armed) for (const [mine, theirs] of [[over, Object.entries(armed.by_actor).filter(([, e]) => e.kind !== "key").map(([h, e]) => [h, e.ways])],
      [overOwn, [...Object.entries(armed.own ?? {}), ...Object.values(armed.own_from ?? {}).flatMap((x) => Object.entries(x))]]] as [PyMap<Way[]>, [string, Way[]][]][]) {
      for (const [h, ways] of theirs) {
        const id = hexId(h);
        if (!mine.has(id) || !ways.some((w) => "Biggoron Sword" in w)) continue;
        mine.set(id, both_ways(masterForBiggoron(mine.get(id)!), masterForBiggoron(ways)));
        joinedRows.add(id);
      }
    }
  }
  // (each tree's Skulltula for itself, after the rows are joined: aloneRows, so never a pot that borrows the row)
  for (const h of TREE_SPIDERS) {
    const row = overOwn.get(h) ?? over.get(h);
    if (row) aloneRows.set(h, armed_ways(row, !a.master_sword, doorWord));
  }
  const letterActors = new Set((V?.letter?.actors ?? []).map((x) => hexId(x))), letterNamed = new Set(V?.letter?.named ?? []);

  // ---- main(), from the gifts (14147) ----
  const gifts = new PyMap<Rec>();
  const kindSpot = (g: Rec, kind: string, item?: string): Spot => [g.area as string, item ?? (g.item as string), null, null, kind, g.name, ""];
  if (a.dampe_hookshot) PROGRESSION = PROGRESSION.or([HOOK]);
  const keepQuests = !a.quests;
  const questRoutes = !!a.quests || keepQuests;
  if (questRoutes) {
    PROGRESSION = PROGRESSION.or(c<FS>("QUEST_GATES")).or(TUNICS).or([GOLD_SCALE]);
  }
  if (a.quests) {
    for (let g of GIFTS) {
      if (((a.gifts_out as string[] | undefined) ?? []).includes(g.key as string)) continue;   // (Way 2's cut only: a gift kept out, giftsOut)
      if (g.when === null || (g.when === "frogs" && a.frogs) || (g.when === "light" && a.light_arrows)) {
        if (g.key === "frogs") g = { ...g, entry: c("FROG_STORMS_ENTRY"), name: c("FROG_STORMS_NAME") };
        gifts.set(giftHash(g.key as string), g);
        spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
      }
    }
  }
  if (a.scrubs) {
    // (scrubs_swapped: 3300)
    const by = new Map(SCRUBS.map((g) => [g.key as string, g]));
    const field = by.get("scrub_heart_field")!, secret = by.get("scrub_heart_secret")!;
    const swap = new Map<string, Rec>([
      ["scrub_heart_field", { ...field, area: secret.area, name: "the Business Scrub in the crater: a Piece of Heart" }],
      ["scrub_heart_secret", { ...secret, area: field.area, name: "the Business Scrub with a secret (the password): a Piece of Heart", need: ADULT }],
    ]);
    for (const g0 of SCRUBS) {
      const g = swap.get(g0.key as string) ?? g0;
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "scrub"));
    }
  }
  const gift_place = (key: string, def: unknown = null): unknown[] => {
    const SW = c<PyMap<unknown[]>>("SCRUB_PLACES_SWAPPED"), G61 = c<PyMap<unknown[]>>("GIFT_PLACES_61"), GP = c<PyMap<unknown[]>>("GIFT_PLACES");
    if (SW.has(key)) return [SELLS_TO.get(key) ?? SW.get(key)![0], ...SW.get(key)!.slice(1)];
    if (G61.has(key)) return G61.get(key)!;
    if (def === null) return GP.get(key)!;
    return GP.has(key) ? GP.get(key)! : (def as unknown[]);
  };
  // The bridge event uses the forest exit, independently of Mido and the Deku Tree.
  const freeBridge = !!a.open_forest;
  const freeCastle = !!a.open_forest;
  const dekuStory = c<string[]>("DEKU_STORY").filter(key =>
    !(freeBridge && key === "fairy_ocarina") && !(freeCastle && castleGift(key)));
  if (a.ocarina) {
    PROGRESSION = PROGRESSION.or([OCARINA]);
    const og = c<Rec>("OCARINA_GIFT"), ot = c<Rec>("OCARINA_TIME_GIFT");
    gifts.set(giftHash(og.key as string), freeBridge ? { ...og, need: NONE_FS } : og);
    spots.set(giftHash(og.key as string), kindSpot(og, "gift"));
    gifts.set(giftHash(ot.key as string), ot);
    spots.set(giftHash(ot.key as string), kindSpot(ot, "gift", OCARINA_TIME));
  }
  if (a.gerudo_card) {
    const cg = c<Rec>("CARD_GIFT");
    gifts.set(giftHash(cg.key as string), cg);
    spots.set(giftHash(cg.key as string), kindSpot(cg, "gift"));
  }
  let magicChest: string | null = null;   // (main's magic_chest)
  if (a.magic) {
    PROGRESSION = PROGRESSION.or([MAGIC_DOUBLE]);
    for (let g of c<Rec[]>("MAGIC_GIFTS")) {
      if (g.key === "fairy_courage") g = { ...g, need: c("COURAGE_NEED") };
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
    }
    const junk = [...spots.keys()].sort(cmpStr).find((h) => spots.get(h)![1] === MAGIC_JUNK && spots.get(h)![3] === null && !gifts.has(h));
    if (junk === undefined) throw new Error("Magic and the fairies' gifts: no chest of a blue rupee that takes part");
    spots.get(junk)![1] = MAGIC_DOUBLE;
    magicChest = junk;
  }
  if (a.letter) {
    PROGRESSION = PROGRESSION.or([LETTER]);
    const lg = c<Rec>("LETTER_GIFT");
    gifts.set(giftHash(lg.key as string), lg);
    spots.set(giftHash(lg.key as string), kindSpot(lg, "gift"));
  }
  MASTER_SHUFFLED = !!a.master_sword;
  if (a.master_sword) {
    PROGRESSION = PROGRESSION.or([MASTER]);
    const mg0 = c<Rec>("MASTER_GIFT");
    if (!(mg0.need instanceof FS)) throw new Error("MASTER_GIFT: its need is no set");
    const mg: Rec = { ...mg0, need: masterNeed(mg0.need, a, _TIME) };   // (SWORD_SONG_FROM, bug 305)
    gifts.set(giftHash(mg.key as string), mg);
    spots.set(giftHash(mg.key as string), kindSpot(mg, "gift"));
  }
  const lessons = new PyMap<Rec>();
  if (a.songs) {
    PROGRESSION = PROGRESSION.or(c<FS>("SONG_GATES")).or(c<FS>("SONG_MORE"));
    for (const g of SONGS) {
      gifts.set(giftHash(g.key as string), g);
      lessons.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "song"));
    }
  }
  if (a.dungeon_rewards) {
    for (const g of REWARDS) {
      gifts.set(giftHash(g.key as string), g);
      spots.set(giftHash(g.key as string), kindSpot(g, "reward"));
    }
  }
  const shelves = new PyMap<[Rec, number, string]>();
  const shelfPrices = new PyMap<number>();
  if (a.shops) {
    PROGRESSION = PROGRESSION.or(c<FS>("SHOP_GATES"));
    for (const g of GIFTS) {
      if (!keepQuests && inList(c<string[]>("SHOP_WALLET_GIFTS"), g.key) && !gifts.has(giftHash(g.key as string))) {
        gifts.set(giftHash(g.key as string), g);
        spots.set(giftHash(g.key as string), kindSpot(g, "gift"));
      }
    }
    let k = 0;
    const SHIELD_SHELF = c<unknown[]>("SHIELD_SHELF");
    for (const shop of c<Rec[]>("SHOPS")) {   // (shops(placement): SHOPS from SHOP_TOWNS)
      const slots = [...(shop.slots as Array<[number, string]>), ...(a.shop_shelves ? (shop.rest as Array<[number, string]>) : [])];
      if (inp.shield_shelf && shop.key === SHIELD_SHELF[0]) slots.push(SHIELD_SHELF.slice(1) as [number, string]);   // (shop_slots)
      for (const [n, [index, actor]] of slots.entries()) {
        if (k >= streams.shopPrices.length) throw new Error("streams: fewer shop prices than shelves");
        const price = streams.shopPrices[k++];
        const item = (c<Array<[string, string]>>("SHELF_ITEMS").find(([start]) => actor.startsWith(start)) ?? [null, c<string>("SHELF_OTHER")])[1];
        let need: FS = shop.need as FS;   // (shop_need: 2013)
        if (shop.key === "bombchu") need = CHILD;
        if (shop.key === "zora") need = CHILD_BOMBS;
        if (a.open_forest && (shop.areas as string[])[0] === "Market") need = need.minus(CHILD);
        const g: Rec = { $t: "Gift", key: `shop_${shop.key}_${index}`, flow: "", olds: [], item, area: (shop.areas as string[])[0],
          name: `${shop.key !== "bombchu" ? shop.name : "the Bombchu Shop (at night)"}: shelf ${n + 1}, ${price} rupee${price === 1 ? "" : "s"}`, need: need.or(wallet_need(price)), when: "shops", entry: null };
        const h = giftHash(g.key as string);
        gifts.set(h, g);
        shelves.set(h, [shop, index, actor]);
        shelfPrices.set(h, price);
        spots.set(h, kindSpot(g, "shop"));
      }
    }
    if (k !== streams.shopPrices.length) throw new Error("streams: more shop prices than shelves");
  }
  const logic = inp.logic_now;
  const keptGifts = new Set<string>();
  // Even No Logic needs the kept Bottle and Milk for tracker route descriptions.
  if (keepQuests) for (const g of GIFTS) {
    if (g.when !== null || ((a.gifts_out as string[] | undefined) ?? []).includes(g.key as string)) continue;
    const id = giftHash(g.key as string);
    if (gifts.has(id)) continue;
    keptGifts.add(id);
    gifts.set(id, g);
  }
  for (const [h, g] of gifts) if (c<string[]>("BOWLING_FREE").includes(g.key as string)) gifts.set(h, { ...g, need: CHILD });
  const HOUSE_TOKENS = c<PyMap<number>>("HOUSE_TOKENS");
  for (const [h, g] of gifts) if (HOUSE_TOKENS.has(g.key as string)) gifts.set(h, { ...g, need: HOUSE_NEED.or([tokens(HOUSE_TOKENS.get(g.key as string)!)]) });
  const FAIRY_PRICES = c<PyMap<[number, number, string]>>("FAIRY_PRICES");
  const fairyMode = a.fairy_prices === 0 ? a.shops : (c<PyMap<number>>("FAIRY_PRICE_MODES").get(String(a.fairy_prices)) ?? 0);
  const fairyCost = fairyMode ? (streams.fairyPrices ?? new PyMap<number>()) : new PyMap<number>();
  if (fairyMode && streams.fairyPrices === null) throw new Error("streams: the fairies' prices are missing");
  const byGift = new PyMap<number>();
  for (const [flow, price] of fairyCost) byGift.set(FAIRY_PRICES.get(flow)![2], price);
  for (const [h, g] of gifts) if (byGift.has(g.key as string) && g.need instanceof FS) gifts.set(h, { ...g, need: g.need.or(wallet_need(byGift.get(g.key as string)!)) });
  {
    const prices = [...gifts.values()].filter((g) => byGift.has(g.key as string)).map((g) => byGift.get(g.key as string)!);
    if (!a.shops && prices.some((p) => wallet_need(p).size > 0)) PROGRESSION = PROGRESSION.or(c<FS>("SHOP_GATES"));   // (fairy_wallet_gates)
  }
  const available = [...gifts.values()];
  if ([...spots.values()].some((s) => s[1] === CHU) || available.some((g) => g.item === CHU)) PROGRESSION = PROGRESSION.or([CHU]);
  if (available.some((g) => g.item === BOTTLE || g.item === MILK)) {
    PROGRESSION = PROGRESSION.or([BOTTLE]).or(available.some((g) => g.item === MILK) ? [MILK] : []);
  }
  const dungeon_on = dungeonTable.size > 0;
  for (const [rows, arms] of [[cavernRows, FREEZARD], [wellRows, SPIDER]] as const) for (const h of rows) {
    dungeonTable.set(h, armed(dungeonTable.get(h)!, arms));
    if (a.master_sword && arms === FREEZARD) foughtRows.add(h);   // (the Well's are short enough without: one long way of 1,440 rules' is lost in 3)
  }
  past_crawl();   // (the chests and the Skulltula, before their rules are made)
  fought();
  if (dungeon_on && [...gifts.values()].some((g) => g.key === "fairy_din")) PROGRESSION = PROGRESSION.or(c<FS>("DUNGEON_GATES"));
  // Din's Fire that stays at its fountain is paid for there, and the rules that name the fire ask the price's
  // wallet (fixedFire, the overworld's lesson): with shop prices Off the wallets gate for that price too. (Only the
  // fountains in the shuffle were counted above, so a dear fire asked for a wallet that was no item of the seed.)
  const dinPrice = byGift.get("fairy_din") ?? [...FAIRY_PRICES.values()].find(([, , k]) => k === "fairy_din")![1];
  if (!a.shops && !PROGRESSION.has(DIN) && ![...gifts.values()].some((g) => g.key === "fairy_din") && wallet_need(dinPrice).size > 0)
    PROGRESSION = PROGRESSION.or(c<FS>("SHOP_GATES"));
  if (suns.size) PROGRESSION = PROGRESSION.or([SUN_ITEM]);
  LETTER_AS = SSC;
  if (rutos.size) {
    PROGRESSION = PROGRESSION.or([RUTO]);
    LETTER_AS = RUTO;
  }
  const pool = new FS([...spots.values()].map((s) => s[1]));

  const door_rules = !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME)));
  // Use the child Market routes, without the shop price. Open Door removes
  // the song requirement but never supplies a route out of a closed forest.
  const marketName = c<PyMap<string>>("OVERWORLD_SHOPS").get("general")!;
  const market = !door_rules || a.open_forest ? NONE_FS
    : overworld_rule(overNamed.get(marketName) ?? [], PROGRESSION) ?? CHILD;
  const pedestal = each(w => masterNeed(w, a, _TIME), market);
  const adultRoutes = waysOf(pedestal).map(w => MASTER_SHUFFLED ? w.or([MASTER]) : w);
  // (Dungeon entrances: which door leads where is the streams' (entrance_shuffle, entrance_mixed))
  const behind = new PyMap<string>();
  for (const part of typeof streams.entrances === "function" ? streams.entrances(PROGRESSION) : streams.entrances) for (const [d, x] of part) behind.set(d, x);
  const adult_doors = ENTRANCE_ADULT_PASS.filter((d) => !a[c<PyMap<string>>("ADULT_SHUT").get(d)!]);
  const adult_pass = (doors: string[]): string[] => doors.filter((d) => ENTRANCE_ADULT_PASS.includes(d));
  const adult_in = (area: string): boolean => {   // (partial_adult: 11751)
    const doors = [...behind].filter(([, x]) => x === area).map(([d]) => d);
    if (!doors.length) return false;
    return [...adult_pass(adult_doors), ...ENTRANCE_ADULT, "DodongoCavern"].includes(doors[0]);
  };
  const moved_to = new PyMap<string>();
  // No Logic skips placement checks, but the tracker still needs the actual
  // entrance. Old room rules can include ways that cannot open the door.
  for (const [door, dungeon] of behind) if (door !== dungeon) moved_to.set(dungeon, door);
  const adult_through = (door: string): boolean => ENTRANCE_ADULT.includes(door) || door === "DodongoCavern" || door === SPIRIT || adult_doors.includes(door);
  const who_does = (dungeon: string, door: string): string =>
    ENTRANCE_ADULT.includes(dungeon) ? (adult_through(door) ? "adult" : "child")
      : dungeon === "DodongoCavern" ? (ENTRANCE_ADULT.includes(door) ? "adult" : adult_through(door) ? "either" : "child") : "child";
  const ruled = new Set<string>();
  const own_kept = !!a.open_forest;
  const opened = new Set<string>();
  // The Spirit Temple's two hand chests (the Silver Gauntlets', the Mirror Shield's) lie in the Desert Colossus's map
  // and are reached from inside the temple: the dungeon's table rules them, and they are its checks for its small
  // keys too (hand_area). (Before, the Colossus's old stand-in ruled them and no Spirit key was asked: a Spirit
  // small key could lie in the Mirror Shield Chest, behind the doors it opens.)
  const hand_area = (h: string, area: string): string => (area === COLOSSUS && colossus_hand(h) ? SPIRIT : area);
  const own_rule = (h: string, area0: string, otherwise: () => Rule | null): Rule | null => {
    const area = hand_area(h, area0);
    const made = dungeon_on ? dungeon_rule(h, area, PROGRESSION, pool, !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME))),
      true, true, own_kept, adult_in(area), moved_to.has(area) ? who_does(area, moved_to.get(area)!) : null) : null;
    if (made !== null) {
      ruled.add(h);
      if (own_kept) opened.add(h);
    }
    return made === null ? otherwise() : made;
  };
  const rewardKeys = new Set(REWARDS.map((g) => g.key as string));
  // (the five temple bosses by name: `bosses` is empty where the hearts are not shuffled, bug 894)
  const templeHearts = new Set([...c<PyMap<string>>("TEMPLE_BOSSES").values()].map((n) => boss_heart(n)));
  const no_sword = (h: string): boolean =>
    !bosses.has(h) && !templeHearts.has(h) && (ruled.has(h) || shelves.has(h) || (gifts.has(h) && !rewardKeys.has(gifts.get(h)!.key as string)));
  // (bug 294, SONG_WAITS_FROM: the songs whose need the rules mark, from here on: dungeon_rule and song_lessons_for, 14444)
  // With Open Forest, Impa can teach Lullaby before the Tree. Saria
  // still waits for it. Marking both can lock the Scale behind itself.
  if (logic) songWaits = new FS(c<string[]>("SONG_WAIT_SONGS").filter((s) =>
    !PROGRESSION.has(s) && !(freeCastle && s === ZL)));
  // Use the shuffled gift's route transformations without putting the
  // fixed arrows in the reward pool or in any destination restrictions.
  const zelda = logic && questRoutes && !a.light_arrows
    ? GIFTS.find(g => g.key === "light_arrows") : undefined;
  const lightId = giftHash("light_arrows");
  // Run fixed rewards through the same access rules as their shuffled
  // counterparts. Remove the temporary spots before building the pool.
  for (const id of keptGifts) spots.set(id, kindSpot(gifts.get(id)!, "gift"));
  if (zelda) {
    gifts.set(lightId, zelda);
    spots.set(lightId, kindSpot(zelda, "gift"));
  }
  let needs = new PyMap<Rule | null>();
  for (const [h, s] of spots) needs.set(h, own_rule(h, s[0], () => rule(s[0], s[6])));
  const doorKeys = new PyMap<string>(), ageDoors: [string, string, string][] = [];
  for (const [dungeon, atDoor] of moved_to) {
    const age = who_does(dungeon, atDoor);
    const key = doorKey(atDoor, age);
    doorKeys.set(atDoor, key);
    let ins = dungeon_entries(atDoor, PROGRESSION, true, true)[0];
    if (atDoor === SPIRIT) {
      const byAge = dungeon_age_entry(PROGRESSION.has(c<string>("REQUIEM")), !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME))));
      ins = age === "child" ? byAge.child : age === "adult" ? byAge.adult : [...byAge.child, ...byAge.adult];
    }
    const grownWays = grown_entry(door_rules);
    if (age === "adult" && adult_doors.includes(atDoor)) ins = grownWays;
    else if (age === "either") ins = atDoor === SPIRIT ? ins : [...ins, ...grownWays];   // (either_ways: SPIRIT_EITHER_FROM)
    if (own_kept) {
      ins = ins.map((b) => forest_open(b, atDoor));
      opened.add(key);
    }
    needs.set(key, either(ins));
    ruled.add(key);
    if (age === "either") {   // (each age's own way in, for the ways that say whose they are: CHILD_IN, ADULT_IN)
      const adultIns = atDoor === SPIRIT ? dungeon_age_entry(PROGRESSION.has(c<string>("REQUIEM")), !!(a.open_door || (a.door_song && PROGRESSION.has(_TIME)))).adult : grownWays;
      const open = (b: FS): FS => own_kept ? forest_open(b, atDoor) : b;
      for (const [who, list] of [["child", ins.slice(0, ins.length - adultIns.length)], ["adult", adultIns.map(open)]] as [string, FS[]][]) {
        const own = doorKey(atDoor, who);
        ageDoors.push([atDoor, who, own]);
        needs.set(own, either(list));
        ruled.add(own);
        if (own_kept) opened.add(own);
      }
    }
  }
  const where = (h: string): string => (spots.has(h) ? spots.get(h)![0] : h.split("|")[1]);
  const deep = questRoutes;
  const mapNeeds = (f: (n: Rule | null, h: string) => Rule | null): void => {
    const out = new PyMap<Rule | null>();
    for (const [h, n] of needs) out.set(h, f(n, h));
    needs = out;
  };
  const eachN = (step: (w: FS) => Rule, n: Rule | null): Rule | null => (n === null ? null : each(step, n));
  if (deep) {
    const TD = c<PyMap<FS>>("TUNIC_DRY");
    mapNeeds((n, h) => (TD.has(h) ? TD.get(h)! : n));
  }
  {
    const CN = c<PyMap<[string, FS, FS]>>("CHEST_NEEDS");   // (chest_need: 9946)
    mapNeeds((n, h) => (CN.has(h) ? (door_rules ? CN.get(h)![1] : CN.get(h)![1].or(CN.get(h)![2])) : n));
  }
  const slingshot_room = new Set<string>();
  for (const h of [...c<string[]>("SLINGSHOT_ROOM"), ...c<string[]>("DEKU_THIRD_FLOOR")]) if (needs.has(h)) slingshot_room.add(h);
  mapNeeds((n, h) => (slingshot_room.has(h) ? eachN((w) => w.or(CHILD), n) : n));
  if (questRoutes) mapNeeds((n, h) => (gifts.has(h) ? quest_need(gifts.get(h)!.need as FS, gifts.get(h)!.area as string, true, deep)
    : eachN((w) => quest_need(w, where(h), true, deep), n)));
  else if (gifts.size) mapNeeds((n, h) => (gifts.has(h) ? (gifts.get(h)!.need as Rule) : n));
  const partial_well = (h: string): boolean => ruled.has(h) && where(h) === WELL && (spots.has(h) || ["adult", "either"].includes(h.split("|")[2]));
  const moved_song = (h: string, area: string): string | null => (!ruled.has(h) || !moved_to.has(area) ? area : null);
  if (a.songs || fixedSongs) {
    const HARD = c<string[]>("SONGS_HARD_SPLIT");
    mapNeeds((n, h) => (lessons.has(h) ? n : a.songs && gifts.has(h) && HARD.includes(gifts.get(h)!.key as string) ? PROGRESSION
      : eachN((w) => song_need(w, partial_well(h) ? null : spots.has(h) ? moved_song(h, hand_area(h, where(h))) : where(h), gifts.has(h) ? gifts.get(h)!.key as string : null), n)));
  }
  if (a.magic) mapNeeds((n) => eachN(magic_need, n));
  mapNeeds((n, h) => (n === null ? null : zora_ways(n, where(h))));
  // With an open forest, needing a sword elsewhere does not mean passing
  // Mido. His equipment check belongs to the outside entrance only.
  const midoOnly = a.open_forest && !a.open_deku && inp.shield_shelf;
  const gear = !midoOnly && inp.shield_shelf && !a.open_deku ? shield_need : (need: FS): FS => need;
  if (inp.shield_shelf) PROGRESSION = PROGRESSION.or(SHIELD_GATES);
  const plain_step = a.progressive ? (need: FS): FS => progressive_need(gear(need), PROGRESSION) : gear;
  const step = (need: Rule): Rule => each(plain_step, need);
  mapNeeds((n) => (n === null ? null : step(n)));
  const forest = a.open_forest
    ? (need: Rule | null, area: string | null, h: string | null = null): Rule | null => (h !== null && opened.has(h) ? need : eachN((w) => forest_open(w, area), need))
    : (need: Rule | null): Rule | null => need;
  const story = new Set<string>([...[...gifts].filter(([, g]) => dekuStory.includes(g.key as string)).map(([h]) => h), ...slingshot_room]);
  mapNeeds((n, h) => (story.has(h) ? n : forest(n, where(h), h)));
  const grown = (h: string, area: string | null): boolean =>
    maps.has(h) ? (area !== null && DOOR_ADULT_AREAS.has(area)) || checkAges(maps.get(h)!.a) === "A" : area !== null && DOOR_ADULT_AREAS.has(area);
  if (door_rules) {
    mapNeeds((n, h) => eachN((w) => door_need(w, shelves.has(h) ? shelves.get(h)![0].ages === "A"
      : gifts.has(h) ? (gift_place(gifts.get(h)!.key as string, ["CA"])[0] === "A" || ADULT_FIRST.has(h)) : grown(h, where(h)), !!a.open_forest, where(h), !!a.door_song, !no_sword(h), table_own(h, where(h))), n));
  }
  // With the Door Closed no step gives an adult's way the sword. A temple's boss asks it all the same (bug 894), whoever
  // comes to him, as with the Door Open or by Song: that he falls without it nobody has seen. The rest need no more than the
  // three stones bring, bombs among it (each looked at: the research of 2026-12-24, hunt24-odd-starts-again 2).
  const boss_sword = (need: Rule | null, h: string): Rule | null =>
    (door_rules || !MASTER_SHUFFLED || !templeHearts.has(h) ? need : eachN((w) => w.or([MASTER]), need));
  mapNeeds((n, h) => boss_sword(n, h));
  const bolero = false;
  const letter_gate = a.letter ? (need: Rule | null, area: string | null): Rule | null => (need === null ? null : letter_need(need, area, bolero)) : (need: Rule | null): Rule | null => need;
  const gate = a.ocarina ? (need: Rule | null, area: string | null): Rule | null => { const x = letter_gate(need, area); return x === null ? null : ocarina_need(x); } : letter_gate;
  mapNeeds((n, h) => gate(n, where(h)));
  if (a.ocarina) mapNeeds((n, h) => (lessons.has(h) && n !== null ? ocarina_need(n, true) : n));
  const treeDoor = "InsideTheDekuTree";
  const passMido = (n: Rule | null) => eachN(w => w.or([S]).or(SHIELD_GATES), n);
  const door_needs = new PyMap<Rule | null>();
  const doorRule = (door: string, key: string): Rule | null => {
    let rule = needs.get(key) ?? null;
    if (a.dampe_hookshot && HOOK_DOORS.has(door)) rule = eachN((w) => hook_need(w), rule);   // (the door's own need: HOOK_DOORS)
    if (door === TRAINING) rule = eachN(rescue_need, rule);   // (the Training Ground's keeper: the rescue)
    rule = door_ask(rule, door);   // (the door's own asks: DOOR_ASKS)
    needs.delete(key);
    return midoOnly && door === treeDoor ? passMido(rule) : rule;
  };
  for (const [door, key] of doorKeys) door_needs.set(door, doorRule(door, key));
  const by_age = new PyMap<Rule | null>();   // "door|age", of a door for both ages
  for (const [door, who, key] of ageDoors) by_age.set(door + "|" + who, doorRule(door, key));
  point("first", needs);

  // ---- the overworld's own rules (14420) ----
  if (pots.size) {   // (Pots: RULE_AS)
    const ruledSet = new Set<string>([...dungeonTable.keys(), ...over.keys(), ...overOwn.keys(), ...inp.potTable.a]);
    for (const [h, x] of rule_sources(pots, placed, ruledSet, RULE_ALSO)) RULE_AS.set(h, x);
    // A dungeon pot that asks more than one check (RULE_ALSO: no check in its own room, an old source in its room
    // beside a nearer one, a much nearer check next door): distance alone may not make it looser, so it asks
    // them all: an entry of its own in the dungeon's table, every way of the one joined to every way of the other,
    // one check after the other. Where a check cannot be joined in (it has no table entry, or by-age ways that
    // leave no age, or a child's or adult's list on one side only), the pot goes on without it (RULE_KEPT lists
    // those pots); the map data does not say which half of a dungeon a pot is in.
    for (const [h, others] of RULE_ALSO) for (const other of others) {
      const old = RULE_AS.get(h)!, x = dungeonTable.get(old), y = dungeonTable.get(other);
      const made = x && y ? both_entries(x, y) : null;
      if (made === null) { RULE_KEPT.push(h); continue; }
      const key = `both|${old}|${other}`;
      dungeonTable.set(key, made);
      RULE_AS.set(h, key);
      RULE_BOTH.set(h, [old, other]);
    }
    if (over.size) {
      const tableRules = new PyMap<Rule>();
      for (const k of new Set([...over.keys(), ...overOwn.keys()])) {
        // (14432 passes no placement: Python's default 0, so the PLAY_RULES_FROM skip of Din's Fire and the Fire Arrows
        //  stays off for this table alone; found by the cold check of 2026-12-12)
        const r = overworld_rule(overOwn.has(k) ? overOwn.get(k)! : over.get(k)!, PROGRESSION, null, false, false);
        if (r !== null) tableRules.set(k, r);
      }
      const overAlso = new PyMap<string[]>();
      const byArea = area_sources(pots, placed, tableRules, DUNGEON_FOLDERS, overAlso);
      for (const h of [...RULE_AS.keys()]) if (!DUNGEON_FOLDERS.includes(pots.get(h)![0]) && !byArea.has(h)) RULE_AS.delete(h);
      for (const [h, x] of byArea) RULE_AS.set(h, x);
      // (an overworld pot that asks several checks: named as the dungeons' are, `both|a|b`; its rule is each check's
      //  own overworld rule, all asked together: overworld_check_rule)
      for (const [h, others] of overAlso) for (const other of others) {
        const cur = RULE_AS.get(h)!;
        RULE_AS.set(h, `both|${cur}|${other}`);
        RULE_BOTH.set(h, [cur, other]);
      }
    }
    for (const [h, x] of c<PyMap<string>>("RULE_FIXED")) if (pots.has(h)) { RULE_AS.set(h, x); RULE_BOTH.delete(h); }   // (rules_fixed)
    if (CITY_DOOR_ROW !== null) for (const h of CITY_DOOR_POTS) if (pots.has(h)) { RULE_AS.set(h, CITY_DOOR_ROW); RULE_BOTH.delete(h); }
    // (the two behind the statue's face took the row of the chest in its hand, below)
    for (const h of FACE_POTS) if (pots.has(h)) { RULE_AS.set(h, TOPMOST_CHEST); RULE_BOTH.delete(h); }
    // (the eight pots inside the Spirit Temple's door took the rows of chests past its locks: a row of their own, the door)
    for (const h of HALL_POTS) if (pots.has(h)) {
      const age = ONE_AGE.get(h) === "C" ? "child" : "adult", key = "hall|" + age;
      if (!dungeonTable.has(key)) dungeonTable.set(key, [[{}], { child: [], adult: [], both: [], [age]: [{}] }, null, null]);
      RULE_AS.set(h, key);
      RULE_BOTH.delete(h);
    }
  }
  // (the fence's Skulltula alone, never a pot that borrows its row, alone or beside another: aloneRows)
  if (dungeonTable.has(FENCE_SPIDER)) aloneEntries.set(FENCE_SPIDER, thrown(dungeonTable.get(FENCE_SPIDER)!));
  past_crawl();   // (the pots, now that each has its row)
  fought();
  // song_lessons_for (12042)
  const songLessons = new PyMap<Rule>();
  for (const g of SONGS) if (!PROGRESSION.has(g.item as string)) songLessons.set(g.item as string, g.need as Rule);
  if (freeCastle && songLessons.has(ZL)) songLessons.set(ZL, NONE_FS);
  for (const song of songWaits.a) {   // (its lesson waits for the Deku Tree: SONG_WAITS_FROM, 12140)
    if (songLessons.has(song)) songLessons.set(song, each((w) => w.or([SONG_WAIT_MARK]), songLessons.get(song)!));
  }
  if (fixedSongs) for (const [item, rule] of songLessons)
    songLessons.set(item, each(w => w.or([OCARINA]), rule));
  if (!PROGRESSION.has(DIN)) {   // (din_place: 12007)
    let song: FS = fs(ZL);
    if (!PROGRESSION.has(ZL)) {
      const lesson = songLessons.get(ZL) ?? NONE_FS;
      song = lesson instanceof Either ? minBy(lesson.ways, (x, y) => x.size - y.size) : lesson;
    }
    // (and its price's wallet, as the dungeons' ways ask through fixedFire: an overworld way that named the fire
    //  asked the fountain's need without it)
    const purse = a.progressive ? progressive_need(wallet_need(dinPrice), PROGRESSION) : wallet_need(dinPrice);
    songLessons.set(DIN, (GIFTS.find((g) => g.key === "fairy_din")!.need as FS).or(song).or(purse));
  }
  function lesson_rule(item: string, ls: PyMap<Rule>, progression: FS, seen: Set<string> = new Set()): FS {   // (12023)
    const l0 = ls.get(item)!;
    const lesson = l0 instanceof Either ? minBy(l0.ways, (x, y) => x.size - y.size) : l0;
    const seen2 = new Set([...seen, item]);
    let out = new Set<string>();
    for (const i of lesson.a) {
      if (progression.has(i) || !ls.has(i)) out.add(i);
      else if (!seen2.has(i)) out = new Set([...out, ...lesson_rule(i, ls, progression, seen2).a]);
    }
    return new FS(out);
  }
  function overworld_rule(ways: Way[], progression: FS, ls: PyMap<Rule> | null = null, childSkulltula = false,
                          play = true): Rule | null {   // (12051; play: placement >= PLAY_RULES_FROM as the caller passes it)
    const out: FS[] = [];
    for (const way of ways) {
      const ents = Object.entries(way);
      if (play && ents.some(([n, l]) => { const i = apItem(n, l); return i !== undefined && DUNGEON_SHUFFLED_ONLY.has(i) && !progression.has(i) && !(ls && ls.has(i)); })) continue;
      let mine = new Set<string>(), sheik = false;
      for (const [n, l] of ents) {
        const item = apItem(n, l) ?? OVERWORLD_AP_ITEMS.get(`${n}|${l}`);
        // (Songs off: Sheik teaches the Bolero past the crater's broken bridge, which the Hookshot or the Hover Boots
        //  cross, as at the Fire Temple's door beside him; the lesson's own need names neither)
        if (item === BOLERO && !progression.has(item) && ls && ls.has(item)) sheik = true;
        if (item !== undefined && progression.has(item)) mine.add(item);
        else if (item && ls && ls.has(item)) mine = new Set([...mine, ...lesson_rule(item, ls, progression).a]);
      }
      if (childSkulltula && !new FS(mine).meets(OVERWORLD_KILL)) mine.add(S);
      const across = sheik ? [HOOK, LONG, "Item_HoverBoot"].filter((i) => progression.has(i) && !(a.progressive && i === LONG)) : [];
      if (across.length && !across.some((i) => mine.has(i))) for (const i of across) out.push(new FS([...mine, i]));
      else out.push(new FS(mine));
    }
    return out.length ? either(out) : null;
  }
  function overworld_found(h: string, made0: Rule): Rule {   // (11913)
    let made = made0;
    const MORE = c<PyMap<FS[]>>("OVERWORLD_MORE"), LESS = c<PyMap<FS[]>>("OVERWORLD_LESS");
    const extra = MORE.get(h);
    if (extra) {
      const routes = waysOf(made);
      // The watchtower Boomerang exception replaces the Slingshot at the token.
      // In a closed forest keep the rest of each route to Kakariko.
      const watchtower = h === "d1cef51cf294fb86" && !a.open_forest;
      const added = watchtower
        ? routes.filter(w => w.has(SL)).map(w => w.minus([SL]).or([BM]))
        : extra;
      made = either([...routes, ...added]);
    }
    if (LESS.has(h)) {
      const less = new Set(LESS.get(h)!.map((w) => w.key));
      const ws = waysOf(made).filter((w) => !less.has(w.key));
      if (ws.length) made = either(ws);
    }
    return made;
  }
  const letter_takes = (progression: FS): FS => (progression.has(RUTO) ? fs(RUTO) : fs(SSC).and(progression));
  const letter_rule = (r: Rule | null, progression: FS): Rule | null => {
    const takes = letter_takes(progression);
    return r !== null && takes.size ? each((w) => w.or(takes), r) : r;
  };
  /** overworld_check_rule for a source by its own name (a plain check, or a `both|a|b` of several) */
  function overworld_check_rule_of(k: string, area: string, childSkulltula: boolean): Rule | null {
    if (!k.startsWith("both|")) return overworld_check_rule(k, area, childSkulltula);
    const rest = k.slice(5), cut = rest.lastIndexOf("|");
    const parts = [rest.slice(0, cut), rest.slice(cut + 1)].map((x) => overworld_check_rule_of(x, area, childSkulltula));
    return parts.every((r): r is Rule => r !== null) ? andRules(...(parts as Rule[])) : null;
  }
  function overworld_check_rule(h0: string | null, area: string, childSkulltula = false, name: string | null = null,
                                given: Way[] | null = null): Rule | null {   // (12077)
    const h = h0 === null ? null : (RULE_AS.get(h0) ?? h0);
    if (h !== null && h.startsWith("both|") && given === null && !name && !DUNGEON_ENTRY.has(area)) {
      // (a pot that asks several overworld checks: each one's own rule, with its own corrections, all together. A
      //  check with no rule leaves the pot with none, as a single source with no rule does: the area's own rule
      //  stands. No pot comes here today.)
      const rest = h.slice(5), cut = rest.lastIndexOf("|");
      const parts = [rest.slice(0, cut), rest.slice(cut + 1)].map((k) => overworld_check_rule_of(k, area, childSkulltula));
      return parts.every((r): r is Rule => r !== null) ? fit_rule(andRules(...(parts as Rule[]))) : null;
    }
    const ways = given !== null ? given : name ? (overNamed.get(name) ?? null)
      : !DUNGEON_ENTRY.has(area) ? (h !== null && overOwn.has(h) ? overOwn.get(h)! : (h !== null ? over.get(h) ?? null : null)) : null;
    let made = ways && ways.length ? overworld_rule(ways, PROGRESSION, songLessons, childSkulltula) : null;
    if (made === null) return null;
    if (!name) made = overworld_found(h as string, made);
    if (name ? letterNamed.has(name) : h !== null && letterActors.has(h)) made = letter_rule(made, PROGRESSION);
    return made;
  }
  const alone_row = (h: string): Way[] | null => (RULE_AS.has(h) ? null : aloneRows.get(h) ?? null);
  const over_rule = (h: string | null, area: string, childSkulltula = false, name: string | null = null, given: Way[] | null = null): Rule | null => {
    let made = overworld_check_rule(h, area, childSkulltula, name, given ?? (h !== null && !name ? alone_row(h) : null));
    if (made === null) return null;
    made = step(made);
    if (a.magic) made = each(magic_need, made);
    return a.ocarina ? ocarina_need(made) : made;
  };
  // (Zelda's Letter not shuffled, Letter Off: nothing is asked for it. Seen in the game, 2026-12-23: Zelda
  //  gives her letter with no Deku Tree cleared and no ocarina.)
  const gateNeed = (made: Rule): Rule => {
    const g = a.gate_open || !PROGRESSION.has(LETTER) ? NONE_FS : fs(LETTER);
    return each((w) => w.or(g), made);
  };
  const mask_need = (made: Rule | null): Rule => {
    let market = over.size ? over_rule(null, "Market", false, c<PyMap<string>>("OVERWORLD_SHOPS").get("general")!) : null;
    market = market === null ? CHILD : market;
    const g = a.gate_open || !PROGRESSION.has(LETTER) ? NONE_FS : fs(LETTER);
    const shop = each((w) => w.or(g), market);
    return made === null ? shop : each((w) => each((v) => w.or(v), shop), made);
  };
  // (stage D, Great Fairy prices: a price past the Adult's Wallet asks for the Giant's; with Progressive items the first
  //  wallet found is the Adult's, so the Adult's is asked for too, as a shelf's price is by its step. Found by the tracker
  //  parity sweep, seed 124 of --fairy: Python's Great Fairy rule lacks it. The game's own prices are 500 at most, whose
  //  wallet is the first tier: nothing is added for them.)
  const fairy_wallet = (price: number): FS => a.progressive ? progressive_need(wallet_need(price), PROGRESSION) : wallet_need(price);
  const OVERWORLD_SHOPS = c<PyMap<string>>("OVERWORLD_SHOPS"), OVERWORLD_GIFTS = c<PyMap<string>>("OVERWORLD_GIFTS"),
    FAIRY_NAMED = c<PyMap<string>>("FAIRY_NAMED");
  const CARD_TABLE_NAME = c<string>("CARD_TABLE_NAME");
  for (const [h, s] of spots) {
    let made: Rule | null;
    if (shelves.has(h)) {
      made = over.size ? over_rule(h, s[0], false, OVERWORLD_SHOPS.get(shelves.get(h)![0].key as string) ?? null) : null;
      made = made === null ? null : each((w) => w.or(wallet_need(shelfPrices.get(h)!)), made);
      if (made !== null) made = step(made);
      // The named shop table describes the adult, who finds red ice in the Zora shop's doorway, which no fire melts, and
      // nobody behind it until the Water Temple is done. The child's lake and river routes stand alone (the wallet and
      // forest requirements are in them already): whoever is grown can go back and buy as a child.
      if (made !== null && shelves.get(h)![0].key === "zora") made = needs.get(h) ?? made;
    } else if (gifts.has(h)) {
      const key = gifts.get(h)!.key as string;
      made = over.size && OVERWORLD_GIFTS.has(key) ? over_rule(h, s[0], false, OVERWORLD_GIFTS.get(key)!) : null;
      if (made === null && over.size && FAIRY_NAMED.has(key)) {
        made = over_rule(h, s[0], false, FAIRY_NAMED.get(key)!);
        if (made !== null) {
          const price = byGift.has(key) ? byGift.get(key)! : [...FAIRY_PRICES.values()].find(([, , k]) => k === key)![1];
          made = each((w) => w.or(fairy_wallet(price)), made);
        }
      }
      if (made === null && overOwn.has(h)) made = over_rule(h, s[0]);
      if (key === (c<Rec>("CARD_GIFT").key as string) && over.size) {
        const cell = over.get(c<string>("CARD_CELL"));
        const rescue = (cell ?? []).filter((w) => !(CARD_TABLE_NAME in w));   // (card_rescue_ways)
        if (rescue.length) made = over_rule(h, s[0], false, null, rescue);
      }
      if (c<string[]>("MASK_GIFTS").includes(key)) made = mask_need(made);
      if (key === c<string>("DOG_GIFT")) made = gateNeed(made !== null ? made : (gifts.get(h)!.need as Rule));
      // Impa teaches the lesson during the courtyard visit, before an instrument is required.
      if (freeCastle && castleGift(key)) made = NONE_FS;
    } else {
      made = over_rule(h, s[0]);
    }
    if (made !== null) {
      needs.set(h, made);
      ruled.add(h);
    }
  }
  if (dungeon_on && !PROGRESSION.has(DIN) && !pool.has(DIN)) {
    const fountain = GIFTS.find(g => g.key === "fairy_din")!;
    const access = over_rule(null, fountain.area as string, false, FAIRY_NAMED.get("fairy_din")!)
      ?? step(lesson_rule(DIN, songLessons, PROGRESSION));
    fixedFire = andRules(access, fairy_wallet(dinPrice));
    for (const h of fixedFireRoutes) {
      const rule = needs.get(h);
      if (rule) needs.set(h, resolveFire(rule));
    }
  }
  point("over", needs);

  if (logic && door_rules && MASTER_SHUFFLED) {
    // The pedestal reward itself never requires the item shuffled away from it.
    const h = giftHash(c<Rec>("MASTER_GIFT").key as string);
    if (needs.get(h) != null) needs.set(h, gate(step(pedestal), "Market"));
  }

  // ---- the check rules' lines (user_need: 1010) ----
  // (a new seed's: found by list_names (14522) at this point, when the caller gives a function)
  const userFound = typeof userFoundIn === "function"
    ? userFoundIn({ spots, gifts, shelves, magicChest, itemsAsPlaced: (sp) => items_as_placed(sp) }) : userFoundIn;
  const adultCands = c<string[]>("ADULT_NAMED").filter((n) => overNamed.has(n)).map((n) => over_rule(null, "KakarikoVillage", false, n)).filter((w): w is Rule => w !== null);
  const user_adult = adultCands.length ? minBy(adultCands, (x, y) => cmpTuple(ruleWeight(x), ruleWeight(y))) : null;
  const user_need = (need0: Rule | null, rules: UserRule[]): Rule | null => {
    let need = need0;
    for (const r of rules) {
      const ways: FS[] = [];
      for (const [items, adult] of r.ways) {
        const obj: Way = {};
        for (const [k, v] of items) obj[k] = v;
        let way: Rule = over_rule(null, "", false, null, [obj]) ?? NONE_FS;
        if (adult && user_adult !== null) way = withWay(way, user_adult)!;
        ways.push(...waysOf(way));
      }
      const extra = ways.length ? either(ways) : NONE_FS;
      need = r.only ? extra : withWay(need, extra);
    }
    return need;
  };
  const user_rule = (h: string, need: Rule | null): Rule | null => (userFound.has(h) ? user_need(need, userFound.get(h)!) : need);
  point("user", needs);
  for (const h of spots.keys()) if (userFound.has(h) && needs.has(h)) needs.set(h, user_rule(h, needs.get(h)!));
  point("users", needs);

  // ---- the Gold Skulltulas', the pieces' and the pots' rules (14545) ----
  const lit = (need: Rule | null): Rule | null => (need === null ? null : resolveFire(need));   // (the fire's marker, after the step)
  const door = door_rules
    ? (need: Rule | null, h: string, area: string): Rule | null => lit(gate(eachN((w) => door_need(w, grown(h, area), !!a.open_forest, area, !!a.door_song, !no_sword(h), table_own(h, area)), forest(need, area, h)), area))
    : (need: Rule | null, h: string, area: string): Rule | null => lit(gate(forest(need, area, h), area));
  const skull_door = door_rules
    ? (need: Rule | null, h: string, area: string): Rule | null => lit(gate(eachN((w) => door_need(w, grown(h, area), !!a.open_forest, area, !!a.door_song, !no_sword(h), table_own(h, area)), need), area))
    : (need: Rule | null, h: string, area: string): Rule | null => lit(gate(boss_sword(need, h), area));
  const bottles = PROGRESSION.has(BOTTLE);
  const SKULLTULA_RULES = c<PyMap<FS>>("SKULLTULA_RULES"), HEART_RULES = c<PyMap<FS>>("HEART_RULES");
  const skulltula_rule = (h: string, area: string): Rule => (SKULLTULA_RULES.has(h) ? SKULLTULA_RULES.get(h)! : (rule(area, "") as FS).or(SKULLTULA_ASKS));
  const heart_rule = (h: string, area: string): Rule => (HEART_RULES.has(h) ? HEART_RULES.get(h)! : rule(area, ""));
  const BOSS_HEARTS = c<PyMap<[string, string]>>("BOSS_HEARTS");
  const boss_need = (folder: string): Rule => REWARDS.find((g) => g.key === BOSS_HEARTS.get(folder)![0])!.need as Rule;   // (10544)
  const deku3 = new Set(c<string[]>("DEKU_THIRD_FLOOR"));
  const skull_rule = (h: string, area: string): Rule | null =>
    own_rule(h, area, () => (skulltula_rule(h, area) as FS).or(deku3.has(h) ? CHILD : NONE_FS));
  const songStep = (n: Rule | null, area: string | null, h: string | null): Rule | null =>
    a.songs || fixedSongs ? eachN((w) => song_need(w, h === null ? area : moved_song(h, area!)), n) : n;
  const questStep = (n: Rule | null, area: string): Rule | null => (questRoutes ? eachN((w) => quest_need(w, area, true, deep), n) : n);
  let skull_asks = (h: string, at: string | null = null): Rule | null => {
    const area = at ?? skulls.get(h)![0];
    const base = questRoutes ? questStep(soil_need(skull_rule(h, area)!, inp.soil.has(h), bottles), area) : skull_rule(h, area);
    const st = songStep(base, area, h);
    return skull_door(st === null ? null : step(st), h, area);
  };
  const lyingArea = (h: string): string => (pieces.has(h) ? pieces.get(h)![0] : pots.has(h) ? pots.get(h)![0] : bosses.get(h) ?? boss_seen.get(h)![0]);   // (ChainMap)
  const RUTO_NEED = c<FS>("RUTO_NEED"), TUNIC_DRY = c<PyMap<FS>>("TUNIC_DRY");
  let heart_asks = (h: string): Rule | null => {
    const area = lyingArea(h);
    const own = own_rule(h, area, () => (bosses.has(h) ? boss_need(bosses.get(h)!) : suns.has(h) ? (boss_need("WaterTemple") as FS).or([BOW])
      : rutos.has(h) ? RUTO_NEED : deep && TUNIC_DRY.has(h) ? TUNIC_DRY.get(h)! : heart_rule(h, area)));
    const st = songStep(questStep(own, area), area, h);
    return (bosses.has(h) ? skull_door : door)(st === null ? null : step(st), h, area);
  };
  const piece_own = (h: string): string => (bosses.has(h) ? CONTAINER : suns.has(h) ? SUN_ITEM : rutos.has(h) ? RUTO : c<string>("HEART"));
  if (a.dampe_hookshot) {
    const skullPlain = skull_asks, heartPlain = heart_asks;
    const HOOK_OR = c<PyMap<string>>("HOOK_OR");
    skull_asks = (h, at = null) => {
      const n = skullPlain(h, at), area = at ?? skulls.get(h)![0];
      return hook_asks(area, "", null, h) ? eachN((w) => hook_need(w, HOOK_OR.get(h) ?? null), n) : n;
    };
    heart_asks = (h) => {
      const n = heartPlain(h);
      return hook_asks(lyingArea(h), "", null, h) ? eachN((w) => hook_need(w), n) : n;
    };
  }
  // (Pot shuffle: the pot that gives them, on Goron City's ledge, is a check then and holds what the seed says. Bug 924)
  const sticks = !!(a.open_deku && a.open_forest && !a.pots);
  if (sticks) {
    const ss = skull_asks, hs = heart_asks;
    skull_asks = (h, at = null) => eachN((w) => stick_need(w, !!a.letter, bolero), ss(h, at));
    heart_asks = (h) => eachN((w) => stick_need(w, !!a.letter, bolero), hs(h));
  }
  if (dungeon_on) {
    const sl = skull_asks, hl = heart_asks;
    skull_asks = (h, at = null) => fit_fought(sl(h, at), h);
    heart_asks = (h) => fit_fought(hl(h), h);
  }
  if (over.size) {
    const skullOld = skull_asks, heartOld = heart_asks;
    const over_done = (made: Rule): Rule | null => fit_rule(sticks ? each((w) => stick_need(w, !!a.letter, bolero), made) : made);
    const skull_over = (h: string, at: string | null = null): Rule | null => {
      const area = at ?? skulls.get(h)![0];
      const alone = CHILD_ALONE.has(h);
      // (beside the row's own ways, which hold the road out of a closed forest)
      let made = over_rule(h, area, alone || (h !== GUARD_SPIDER && maps.has(h) && checkAges(maps.get(h)!.a) === "C"), null, alone ? both_ways(overOwn.get(h) ?? over.get(h) ?? [{}], CHILD_ARMS) : null);
      if (made !== null) made = soil_need(made, inp.soil.has(h), bottles);
      return made === null ? skullOld(h, at) : over_done(made);
    };
    const adultWays = c<string[]>("ADULT_NAMED").filter((n) => overNamed.has(n)).map((n) => over_rule(null, "KakarikoVillage", false, n)).filter((w): w is Rule => w !== null);
    const adult_way = adultWays.length ? minBy(adultWays, (x, y) => cmpTuple(ruleWeight(x), ruleWeight(y))) : null;
    const potAges = new PyMap<string>();
    if (adult_way !== null) {   // (actor_ages: 684)
      const filesOf = new Map<string, string[]>();
      for (const [rel, row] of placed) for (const [k] of row) (filesOf.get(k) ?? filesOf.set(k, []).get(k)!).push(rel);
      for (const [k, files] of filesOf) potAges.set(k, checkAges(files));
    }
    const adult_pot = (h: string): boolean => pots.has(h) && potAges.get(h) === "A";
    const heart_over = (h: string): Rule | null => {
      const made = !bosses.has(h) ? over_rule(h, lyingArea(h)) : null;
      if (adult_pot(h)) return made === null ? fit_rule(withWay(heartOld(h), adult_way)) : over_done(withWay(made, adult_way)!);
      return made === null ? heartOld(h) : over_done(made);
    };
    skull_asks = skull_over;
    heart_asks = heart_over;
  }
  {   // (the carpenters' rescue: rescue_asks; after the overworld's own routes, which replace the rules above)
    // (and the Hookshot once more: the step above adds it before those routes, so an overworld Gold Skulltula of
    //  HOOK_SKULLS lost it on this path, the one the counted tokens and the Tracker read; hook_need adds nothing twice)
    const skullPlain = skull_asks, heartPlain = heart_asks;
    const HOOK_OR = c<PyMap<string>>("HOOK_OR");
    const hooked = (n: Rule | null, area: string, h: string, also: string | null): Rule | null =>
      a.dampe_hookshot && hook_asks(area, "", null, h) ? eachN((w) => hook_need(w, also), n) : n;
    skull_asks = (h, at = null) => {
      const area = at ?? skulls.get(h)![0];
      return rescue_asks(hooked(skullPlain(h, at), area, h, HOOK_OR.get(h) ?? null), area, null, h);
    };
    heart_asks = (h) => rescue_asks(hooked(heartPlain(h), lyingArea(h), h, null), lyingArea(h), null, h);
  }
  // Dungeon Skulltulas and hearts rebuild their routes after the main
  // pass. Require the meter here too, before applying starting inventory.
  if (a.magic) {
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => eachN(magic_need, skull(h, at));
    heart_asks = h => eachN(magic_need, heart(h));
  }
  if (userFound.size) {
    const sb = skull_asks, hb = heart_asks;
    skull_asks = (h, at = null) => user_rule(h, sb(h, at));
    heart_asks = (h) => user_rule(h, hb(h));
  }
  // (a way in that has none of these ways out asks for one more: DEAD_HAND_CHEST, PAST_DROP. The songs are the two that
  //  serve both ages, as desert_return)
  const way_out = (n: Rule, items: string[]): Rule => {
    const out = [...items.map((i) => fs(i)), ...["Item_Melody_ForestMinuet", "Item_Melody_ShadowNocturne"].map((i) => fs(i, ...(PROGRESSION.has(OCARINA) ? [OCARINA] : [])))]
      .filter((t) => t.a.every((i) => PROGRESSION.has(i)));
    return !out.length ? n : fit_rule(either(undominated(waysOf(n).flatMap((w) => (out.some((t) => w.sup(t)) ? [w] : out.map((t) => w.or(t)))))));
  };
  const drop_need = (n: Rule): Rule => way_out(n, a.progressive ? [HOOK] : [HOOK, LONG]);
  {
    const skull = skull_asks;
    skull_asks = (h, at = null) => { const n = skull(h, at); return n === null || h !== DROP_SPIDER ? n : drop_need(n); };
  }
  // (what the game starts with is taken out further down, "late", as every other check's: the Door of Time's step tells an
  //  adult's way by the whole of ADULT in it, and one that had lost its Bomb Bag here asked for no stone: bug 788)
  if (zelda) spots.delete(lightId);
  for (const id of keptGifts.keys()) spots.delete(id);
  // (from placement 81 no lesson, fountain or race chest is asked about by its item: each has a completion flag of the
  //  mod's own, songs.ts and race.ts, so any item may be there)
  const lesson_only = new PyMap<[FS, FS]>();
  // (the spots of the Gold Skulltulas, the pieces and the pots: SHUFFLED_FROM)
  const mine = a.skulltulas ? [...skulls].filter(([, s]) => a.skulltulas === 3 || s[3] === (a.skulltulas === 1)).map(([h]) => h) : [];
  const able = mine.filter((h) => skulls.get(h)![2]);
  const joined = new PyMap<Spot>();
  for (const h of able) joined.set(h, [skulls.get(h)![0], TOKEN, null, null, "skulltula", skulls.get(h)![1], ""]);
  for (const [h, p] of pieces) if (a.heart_pieces || suns.has(h) || rutos.has(h)) joined.set(h, [p[0], piece_own(h), null, null, "piece", p[1], ""]);
  const POT_OWNS = c<string[]>("POT_OWNS");
  for (const [h, p] of pots) joined.set(h, [p[0], POT_OWNS[Number(BigInt("0x" + h) % BigInt(POT_OWNS.length))], null, null, "pot", p[1], ""]);
  for (const [h, s] of joined) {
    spots.set(h, s);
    needs.set(h, s[4] === "skulltula" ? skull_asks(h) : heart_asks(h));
  }
  // (as a check the tables give no way: every gating item, and what nothing needs in it. No Logic has its row as before)
  if (logic && CITY_DOOR_ROW === null) for (const h of CITY_DOOR_POTS) if (spots.has(h)) { noWay.add(h); needs.set(h, PROGRESSION); }
  for (const h of SCENERY) if (spots.has(h)) { noWay.add(h); needs.set(h, PROGRESSION); }   // (SCENERY: in No Logic too)
  // (what each of them may hold, 14640-14671: holds)
  const holds = new PyMap<FS>();
  {
    // (from placement 81 every kind of spot may hold every kind of item, as No Logic's always did: the mod gives each the
    //  same way whatever the spot. Owner 2026-12-22. Left: a check there only for a while holds junk)
    {   // (RAINY_FROM: junk_holds 6369)
      const junk = new FS([...spots.values()].map((s) => s[1]).filter((i) =>
        !PROGRESSION.has(i) && i !== TOKEN && (i.startsWith("TBox_Rupee_") || i.includes("Bundle"))));
      for (const h of [...c<string[]>("JUNK_ONLY"), ...EARLIER_MAP, ...SCENERY]) if (spots.has(h)) holds.set(h, junk);
      // A check with no way for whoever is sent there (noWay) is not to be had in this seed: it holds only what
      // nothing ever asks for, the junk above or a dungeon's map or compass. (Before, its rule of "every gating
      // item" let the fill count it open at the end: a small key lay in the Ice Cavern's Map Chest with the Cavern
      // behind Jabu-Jabu's door, either-age mixed doors 92 and 269; tokens, hearts and a song in others.) No Logic
      // asks nothing of any check and is as it was.
      if (logic) {
        const harmless = junk.or([...spots.values()].map((s) => s[1]).filter((i) => i === "Item_Dungeon_Map" || i === "Item_Dungeon_Compass"));
        for (const h of [...noWay, ...CELL_POTS]) if (spots.has(h)) holds.set(h, harmless);
      }
    }
  }
  point("joined", needs);

  // (bug 292, DOOR_WAITS_FROM: the Nocturne's lesson among the rules as a check asking for nothing, while the steps below
  //  add what the temples it waits for take; taken out again before the placement, door_waits. 14771)
  const DOOR_WAIT_H = giftHash(c<string>("DOOR_WAIT"));
  const doorWait = logic && !PROGRESSION.has(NOCTURNE) && !start_held((a.start ?? []) as string[]).has(NOCTURNE) &&
    !needs.has(DOOR_WAIT_H);
  if (doorWait) needs.set(DOOR_WAIT_H, NONE_FS);
  // (bug 294, SONG_WAITS_FROM: Impa's lesson the same way, asking for CHILD as the lesson does, waiting for the Deku Tree below)
  const SONG_WAIT_H = giftHash(c<string>("SONG_WAIT"));
  const songWait = songWaits.size > 0 && !needs.has(SONG_WAIT_H);
  if (songWait) needs.set(SONG_WAIT_H, CHILD);
  const deku = ["InsideTheDekuTree"];

  // ---- Dungeon entrances (14672) ----
  const door_of = new PyMap<string>();
  for (const [d, x] of behind) if (d !== x) door_of.set(x, d);
  const child_done = new PyMap<Rule | null>();
  for (const [d, atDoor] of moved_to) {
    const boss = ENTRANCE_ADULT.includes(d) ? CHILD_TEMPLES[d]?.boss_heart : ADULT_DUNGEONS[d]?.boss_heart;
    if (who_does(d, atDoor) === (ENTRANCE_ADULT.includes(d) ? "child" : "adult") && boss) {
      const hh = hexId(boss);
      const st = songStep(questStep(own_rule(hh, d, () => boss_need(d)), d), d, null);
      child_done.set(d, skull_door(st === null ? null : step(st), hh, d));
    }
  }
  // (King Zora stands in red ice before an adult until Blue Fire melts it or the Water Temple is done. Two rule-only
  //  entries go through the steps below and are joined to his gift's rule at their end: the temple's end, asking nothing
  //  of its own and waiting for it as the thawed Domain's checks do, and the Ice Cavern's first Blue Fire)
  const WATER_DONE = giftHash("water_done"), KING_GIFT = giftHash("zora_tunic");
  const kingIced = dungeon_on && PROGRESSION.has(BOTTLE) && needs.get(KING_GIFT) != null && dungeonTable.has(CAVERN_FIRE);
  if (kingIced) needs.set(WATER_DONE, NONE_FS);
  const story_waits = (): PyMap<string[]> => {   // (9683)
    const out = new PyMap<string[]>();
    const SG = c<PyMap<string[]>>("STORY_GIFTS");
    for (const g of [...SONGS, ...GIFTS]) if (SG.has(g.key as string)) out.set(giftHash(g.key as string), SG.get(g.key as string)!);
    for (const h of [...c<string[]>("AFTER_WATER"), c<string>("SUN_ARROWS")]) out.set(h, c<string[]>("STORY_HASH_TEMPLES"));
    for (const [h, temples] of LATER_MAP) out.set(h, [...temples]);
    if (kingIced) out.set(WATER_DONE, ["WaterTemple"]);
    return out;
  };
  const withDeku = (waits: PyMap<string[]>): PyMap<string[]> => {
    for (const [h, g] of gifts) if (dekuStory.includes(g.key as string)) waits.set(h, [...(waits.get(h) ?? []), "InsideTheDekuTree"]);
    return waits;
  };
  const NOCTURNE_IN = PROGRESSION.has(NOCTURNE);
  void NOCTURNE_IN;
  // Boss completion is a route even when the heart is not randomized.
  // Feed these rule-only entries through doors, moved rooms, keys and waits.
  // Never add them to spots, the item pool or the returned list of checks.
  const stoneBosses = new Map<string, string>();
  const virtual = new Map<string, string>();
  if (zelda) virtual.set(lightId, zelda.area as string);
  for (const id of keptGifts) virtual.set(id, gifts.get(id)!.area as string);
  if (kingIced && !needs.has(CAVERN_FIRE)) {
    virtual.set(CAVERN_FIRE, "IceCavern");
    needs.set(CAVERN_FIRE, skull_asks(CAVERN_FIRE, "IceCavern"));
  }
  for (const [d, name] of c<PyMap<string>>("STONE_BOSSES")) {
    const id = [...bosses].find(([, folder]) => folder === d)?.[0] ?? boss_heart(name);
    if (!id) throw new Error("Missing stone boss rule for " + d);
    stoneBosses.set(d, id);
    if (!needs.has(id)) {
      bosses.set(id, d);
      virtual.set(id, d);
      needs.set(id, heart_asks(id));
    }
  }
  // Dungeon rewards shuffled: a dungeon's ending is had by beating its boss, so it asks what the boss's Heart
  // Container asks when all the steps below are done (endingHearts, at the end). A heart that is no check of the
  // seed gets a rule-only entry here, as the stones' bosses above. (Before, an ending had the old stand-in rule of
  // its gift and no table row: the Deku Tree's asked nothing.)
  const endingHearts = new Map<string, string>();
  if (a.dungeon_rewards && dungeon_on) {
    const bossNames = new PyMap<string>([...c<PyMap<string>>("TEMPLE_BOSSES"), ...c<PyMap<string>>("STONE_BOSSES")]);
    for (const [d, [key]] of BOSS_HEARTS) {
      // (with Heart Pieces Off no heart is in `bosses`: by the boss's heart's name then, as the stones' above)
      const e = giftHash(key), id = [...bosses].find(([, folder]) => folder === d)?.[0] ?? (bossNames.has(d) ? boss_heart(bossNames.get(d)!) : null);
      if (!needs.has(e) || id == null || !dungeonTable.has(RULE_AS.get(id) ?? id)) continue;
      if (!needs.has(id)) {
        bosses.set(id, d);
        virtual.set(id, d);
        needs.set(id, heart_asks(id));
      }
      endingHearts.set(e, id);
    }
  }
  // Fixed tokens count towards the house rewards. Give them the same
  // route transformations as shuffled tokens without adding a reward slot.
  const fixedSkulls = new Map<string, string>();
  if (logic && a.skulltulas !== 3) {
    for (const [h, [area]] of inp.every_skull) {
      if (joined.has(h)) continue;
      fixedSkulls.set(h, area);
      needs.set(h, skull_asks(h, area));
    }
  }
  const areaFor = (id: string) => spots.get(id)?.[0] ?? virtual.get(id) ?? fixedSkulls.get(id) ?? null;
  if (midoOnly && !moved_to.has(treeDoor)) {
    const gated = (n: Rule | null, area: string | null) => area === treeDoor ? passMido(n) : n;
    // Saria waits for the Tree even though her lesson is in the meadow.
    // When the Tree moves, its new entrance supplies the requirements.
    const lesson = dekuStory.includes("song_saria") ? giftHash("song_saria") : null;
    mapNeeds((n,h) => h === lesson ? passMido(n) : gated(n,areaFor(h)));
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => gated(skull(h, at), at ?? skulls.get(h)![0]);
    heart_asks = h => gated(heart(h), lyingArea(h));
  }
  const door_access = new PyMap<Rule | null>();
  // (main's local `waits`: behind_door reads it when called, and the Boss Keys' step below rebinds it to boss_key_story's
  // (14850), so skull_asks/heart_asks called after that, by the Tracker, see the longer list, as in Python)
  let waits = new PyMap<string[]>();
  if (door_of.size) {
    for (const d of behind.keys()) door_access.set(d, door_needs.has(d) ? door_needs.get(d)! : entrance_access(needs, spots, d));
    // (bug 295) The Deku Tree behind Jabu-Jabu's door, Zelda's Lullaby no item: the Lullaby is Impa's lesson, after the
    // Deku Tree, so a child reaches Zora's Fountain by the lake alone, diving with the Silver Scale.
    if (logic && behind.get(JABU) === deku[0] && !PROGRESSION.has(ZL) && door_access.get(JABU) != null)
      door_access.set(JABU, each((w) => w.or([SSC]), door_access.get(JABU)!));
    if (!PROGRESSION.has(NOCTURNE) && door_access.has("ShadowTemple")) {
      const W = c<string[]>("ENTRANCE_NOCTURNE_WAITS");
      door_access.set("ShadowTemple", andRules(door_access.get("ShadowTemple")!, ...W.filter((t) => door_of.has(t)).map((t) => door_access.get(door_of.get(t)!)!),
        ...W.filter((t) => child_done.has(t)).map((t) => child_done.get(t)!)));
    }
    waits = withDeku(story_waits());   // (14690)
    if (songWait) waits.set(SONG_WAIT_H, deku);
    const ending_of_gift = new PyMap<string>();
    for (const d of door_of.keys()) if (BOSS_HEARTS.has(d)) ending_of_gift.set(giftHash(BOSS_HEARTS.get(d)![0]), d);
    const hands = new Set(c<string[]>("SPIRIT_HANDS").map((n) => boss_heart(n)).filter((x): x is string => x !== null));
    const behind_door = (h: string, area0: string | null, r: Rule | null): Rule | null => {
      const area = hands.has(h) ? SPIRIT : area0;
      const ds = [area, ending_of_gift.get(h) ?? null, ...(waits.get(h) ?? [])];
      const doors = new Set(ds.filter((d): d is string => d !== null && door_of.has(d)).map((d) => door_of.get(d)!));
      const done = [ending_of_gift.get(h) ?? null, ...(waits.get(h) ?? [])].filter((d): d is string => d !== null && child_done.has(d)).map((d) => child_done.get(d)!);
      if (r !== null && area !== null && waysOf(r).some((w) => w.has(CHILD_IN) || w.has(ADULT_IN))) {
        const at = door_of.get(area)!;
        r = either(undominated(waysOf(r).flatMap((w) => waysOf(andRules(w.minus([CHILD_IN, ADULT_IN]),
          ...(w.has(CHILD_IN) ? [by_age.get(at + "|child")!] : []), ...(w.has(ADULT_IN) ? [by_age.get(at + "|adult")!] : []))))));
        doors.delete(at);
      }
      return (doors.size || done.length) && r !== null ? fit_rule(andRules(r, ...[...doors].sort(cmpStr).map((d) => door_access.get(d)!), ...(done as Rule[]))) : r;
    };
    mapNeeds((n, h) => behind_door(h, areaFor(h), n));
    const sf = skull_asks, hf = heart_asks;
    skull_asks = (h, at = null) => behind_door(h, at ?? skulls.get(h)![0], sf(h, at));
    heart_asks = (h) => behind_door(h, lyingArea(h), hf(h));
  }
  point("doors", needs);

  // (a dungeon behind its own door of DOOR_ASKS: every check of it asks what reaching that door takes. Before the
  //  bosses' rooms are read below, so a boss fought in such a dungeon's room asks it too.)
  {
    mapNeeds((n, h) => own_door_ask(n, areaFor(h)));
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => own_door_ask(skull(h, at), at ?? skulls.get(h)![0]);
    heart_asks = (h) => own_door_ask(heart(h), lyingArea(h));
  }
  // ---- Boss shuffle (14742) ----
  const fightsIn = typeof streams.fights === "function" ? streams.fights() : streams.fights;
  const fights = a.boss_shuffle ? (fightsIn ?? new PyMap<string>()) : new PyMap<string>();
  const boss_room = new PyMap<string>();
  for (const [room, boss] of fights) if (room !== boss) boss_room.set(boss, room);
  let boss_rooms_of = (_h: string): Set<string> => new Set();
  if (boss_room.size) {
    const heart_of = new PyMap<string>();
    for (const [h, folder] of bosses) heart_of.set(folder, h);
    const missing = [...boss_room.values()].filter((r) => !heart_of.has(r));
    if (missing.length) throw new Error("Boss shuffle: no Heart Container's rule for " + missing.join(", "));
    const room_access = new PyMap<Rule | null>();
    for (const room of new Set(boss_room.values())) room_access.set(room, heart_asks(heart_of.get(room)!));
    const boss_waits = withDeku(story_waits());
    if (songWait) boss_waits.set(SONG_WAIT_H, deku);
    const boss_gift = new PyMap<string>();
    for (const d of boss_room.keys()) if (BOSS_HEARTS.has(d)) boss_gift.set(giftHash(BOSS_HEARTS.get(d)![0]), d);
    boss_rooms_of = (h) => new Set([bosses.get(h) ?? null, boss_gift.get(h) ?? null, ...(boss_waits.get(h) ?? [])]
      .filter((d): d is string => d !== null && boss_room.has(d)).map((d) => boss_room.get(d)!));
    const boss_moved = (h: string, r: Rule | null): Rule | null => {
      const rooms = boss_rooms_of(h);
      return rooms.size && r !== null ? fit_rule(andRules(r, ...[...rooms].sort(cmpStr).map((x) => room_access.get(x)!) as Rule[])) : r;
    };
    mapNeeds((n, h) => boss_moved(h, n));
    const hu = heart_asks;
    heart_asks = (h) => boss_moved(h, hu(h));
  }
  point("bosses", needs);

  // ---- the counted tokens, Dampe's Hookshot, the temples waited for (14776) ----
  const counted = logic && [...needs.values()].some((n) => n !== null && waysOf(n).some((w) => w.a.some((word) => tokenCount(word))));
  let keptTokens: Array<[Rule | null, string]> = counted && !fixedSkulls.size
    ? [...inp.every_skull].filter(([h]) => !joined.has(h)).map(([h, s]) => [skull_asks(h, s[0]), TOKEN] as [Rule | null, string]) : [];
  if (a.dampe_hookshot) {
    const HOOK_OR = c<PyMap<string>>("HOOK_OR");
    for (const [h, area] of fixedSkulls) {
      if (hook_asks(area, "", null, h))
        needs.set(h, eachN(w => hook_need(w, HOOK_OR.get(h) ?? null), needs.get(h) ?? null));
    }
    for (const [h, s] of spots) {
      if (hook_asks(s[0], s.length > 6 ? s[6] : "", gifts.has(h) ? gifts.get(h)!.key as string : null, h)) {
        needs.set(h, eachN((w) => hook_need(w, HOOK_OR.get(h) ?? null), needs.get(h) ?? null));
      }
    }
  }
  for (const [h, area] of fixedSkulls) if (needs.has(h)) needs.set(h, rescue_asks(needs.get(h) ?? null, area, null, h));   // (rescue_asks)
  for (const [h, s] of spots) if (needs.has(h)) needs.set(h, rescue_asks(needs.get(h) ?? null, s[0], gifts.has(h) ? gifts.get(h)!.key as string : null, h));
  // (the rewards that stay where they are, Quest rewards Off: no spots, but the same keepers)
  for (const [h, area] of virtual) if (needs.has(h) && !spots.has(h)) needs.set(h, rescue_asks(needs.get(h) ?? null, area, gifts.has(h) ? gifts.get(h)!.key as string : null, h));
  // Mark individual alternatives before sticks and starting items remove
  // parts of ADULT. Expand only after the boss rules have all their keys.
  const stoneWait = "@three-stones";
  // (a moved boss is come to by the road of the room he is fought in, so that room's own row is asked as well)
  const fightRoom = new Map<string, [string, string]>();
  if (boss_room.size) {
    const hearts = new PyMap<string>([...c<PyMap<string>>("TEMPLE_BOSSES"), ...c<PyMap<string>>("STONE_BOSSES")]);
    for (const [boss, room] of boss_room) if (hearts.has(boss) && hearts.has(room)) fightRoom.set(boss_heart(hearts.get(boss)!)!, [boss_heart(hearts.get(room)!)!, room]);
  }
  const FROGS_GAME = giftHash("frogs_game");   // (all six songs, the Song of Time among them, and no row that says so)
  const time_late = (h: string, area: string | null, r: Rule | null, progression: FS): Rule | null => {   // (10013)
    const past = (id: string): boolean => {
      const found = entry_of(id);
      return !!(found && found[0] && found[0].length && found[0].every((way) => "Song of Time" in way));
    };
    const [roomHeart, room] = fightRoom.get(h) ?? [null, null];
    const blocks = past(h) || (roomHeart !== null && past(roomHeart));
    // (the Door open: a row's Song of Time is a blue block's, never the door's; taught at the moat, after the stones)
    const row = alone_row(h) ?? overOwn.get(RULE_AS.get(h) ?? h) ?? over.get(RULE_AS.get(h) ?? h);
    const block = h === FROGS_GAME || !!a.open_door && (blocks || (!!row && row.length > 0 && row.every((way) => "Song of Time" in way)));
    if (r === null || !(block || [area, room].some((x) => x !== null && c<FS>("TIME_LATE_AREAS").has(x)) || (area !== null && DOOR_ADULT_AREAS.has(area) && blocks))) return r;
    const stones = ADULT.or([LETTER_AS]).and(progression).or([stoneWait]);
    return each((w) => w.or(stones), r);
  };
  const late = !a.songs && (a.open_door || a.door_song);
  if (logic) {
    const TEMPLE_BOSSES = c<PyMap<string>>("TEMPLE_BOSSES");
    const temple_done = (d: string): Rule | null => {
      const hh = boss_heart(TEMPLE_BOSSES.get(d)!)!;
      let made = own_rule(hh, d, () => boss_need(d));
      if (questRoutes) made = eachN((w) => quest_need(w, d, true, deep), made);
      if (a.songs || fixedSongs) made = eachN((w) => song_need(w, d), made);
      made = skull_door(made === null ? null : step(made), hh, d);
      if (a.dampe_hookshot && hook_asks(d)) made = eachN((w) => hook_need(w), made);
      made = own_door_ask(made, d);
      return late ? time_late(hh, d, made, PROGRESSION) : made;
    };
    if (late) mapNeeds((n, h) => (spots.has(h) || fixedSkulls.has(h) ? time_late(h, areaFor(h), n, PROGRESSION) : n));
    if (!a.open_door && !a.door_song) mapNeeds((n) => shut_door(n, PROGRESSION));
    const nuts = giftHash("scrub_nuts");
    if (needs.get(nuts) != null) needs.set(nuts, each((w) => w.or([BB]), needs.get(nuts)!));
    // The Deku Stick upgrade's scrub (Lost Woods, and Kokiri Forest's who sells the same check) sells only once it is
    // stopped, and a child with nothing cannot stop it (seen in the game, 2026-12-23, run Logic667 section C).
    // Bombs stop a scrub (the owner's word, the scrub research of 2026-12-23). Deku Nuts do too (seen once), but
    // nuts are no item to the rules and a child starts with none; the Deku Shield, sticks, a sword and the Slingshot
    // are not seen to in this game. So: the Bomb Bag, as the other three scrub sales ask already. Too strict if a
    // shield works; never too loose.
    const sticks = giftHash("scrub_sticks");
    if (needs.get(sticks) != null) needs.set(sticks, each((w) => w.or([BB]), needs.get(sticks)!));
    for (const [h, temples] of story_waits()) {
      if (needs.get(h) != null) needs.set(h, fit_rule(andRules(needs.get(h)!, ...temples.filter((d) => TEMPLE_BOSSES.has(d)).map((d) => temple_done(d)) as Rule[])));
    }
  }
  {   // (AFTER_WATER_FROM)
    const water = boss_need("WaterTemple") as FS;
    for (const h of c<string[]>("AFTER_WATER")) if (needs.has(h)) needs.set(h, eachN((w) => w.or(water), needs.get(h)!));
    for (const [h, temples] of LATER_MAP) for (const d of temples) if (needs.has(h)) needs.set(h, eachN((w) => w.or(boss_need(d) as FS), needs.get(h)!));
    // (No Logic leaves the temple's own road out above; its list says the tunic all the same, as each place in there does)
    if (kingIced) needs.set(WATER_DONE, eachN((w) => w.or(logic ? water : water.or([ZT])), needs.get(WATER_DONE)!));
  }
  // A full set of child tools can be an actual room requirement. Check the
  // room and its physical entrance before interpreting a way as an age gate.
  const stoneAreas = new Set(c<string[]>("STONE_DUNGEONS"));
  const childRoom = (area: string): boolean => {
    const door = door_of.get(area) ?? area;
    if (stoneAreas.has(area) || area === "BottomOfTheWell") return !ENTRANCE_ADULT.includes(door);
    return DOOR_ADULT_AREAS.has(area) && who_does(area, door) === "child";
  };
  // No Logic uses the same tracker requirements. Its fill shuffles the pool
  // directly and never consults the requirements (place.ts, unrestricted).
  const closedStones = !door_rules;
  // (bug 295) The well is drained by the Song of Storms. Not an item, it is the windmill's lesson to adult Link, who
  // with the Door of Time closed waits for the three stones: everything behind the Well's door waits for them too
  // (the entrance draw keeps the stones' dungeons from it: streams/entrances.ts wellAdult).
  const wellAdult = logic && closedStones && !PROGRESSION.has(STORMS);
  const adultTools = new FS([HOOK, LONG, BOW, IRON, "Item_Hammer", "Item_HoverBoot",
    "Item_Gauntlet_Silver", "Item_Gauntlet_Gold", "Item_Shield_Mirror", "Item_Arrow_Fire"]);
  // Reaching the pedestal does not require owning the sword. Fight rules supply it separately.
  // The ordinary closed Door still needs the song after all three stones.
  // With vanilla songs the moat supplies it, so do not ask the pool for it.
  const access = door_rules ? pedestal : a.songs ? new FS([_TIME]) : NONE_FS;
  // A fixed Song of Time comes from the moat, but Link still has to play
  // it. With instruments shuffled there may be none at the moat.
  const adultAccess = a.ocarina ? ocarina_need(access, closedStones) : access;
  {   // (the river's hole under the Song of Storms' cover: its pots take a neighbour's rule outside it, and the song,
      //  which with Songs off the windmill man teaches an adult; four of the pots are a child's alone)
    const song = over.size ? over_rule(null, "ZoraRiver", false, null, [{ "Song of Storms": 1, "Ocarina": 1 }]) : null;
    const taught = song !== null && !PROGRESSION.has(STORMS) ? each((w) => (closedStones ? w.or([stoneWait]) : w), andRules(song, adultAccess)) : song;
    if (taught !== null) for (const h of STORMS_HOLE_POTS) if (needs.get(h) != null) needs.set(h, fit_rule(andRules(needs.get(h)!, taught)));
  }
  // The Spirit Temple's hall shows each age pots of its own (bug 704): an adult's ask what makes him one, and a child
  // comes to a temple behind its own door by the Requiem alone. (Another door that leads there asks a child's way already.)
  for (const [h, age] of ONE_AGE) {
    if (needs.get(h) == null || areaFor(h) !== SPIRIT) continue;
    if (age === "A") needs.set(h, fit_rule(each((w) => (closedStones ? w.or([stoneWait]) : w), andRules(needs.get(h)!, adultAccess))));
    else if (!door_of.has(SPIRIT) && PROGRESSION.has("Item_Melody_SpiritRequiem"))
      needs.set(h, fit_rule(either(undominated(waysOf(needs.get(h)!).flatMap((w) =>
        desert_return(w.or(["Item_Melody_SpiritRequiem", ...(PROGRESSION.has(OCARINA) ? [OCARINA] : [])]), true))))));
  }
  // Three of the temple's four small keys (bug 714; the tables count the original's six): the torches' (a flame), the
  // dragon's (its pushed block and the Hookshot), the cracked wall's (bombs), the bow target's (the Longshot). Past the block
  // he goes straight to the dragon and asks no lock there. The block asks an adult nothing (FREE_BLOCKS); a child sent
  // there still asks the Bracelet, and without it comes by the river.
  const three_keys = (n: Rule, straight: boolean): Rule => {
    const long = a.progressive ? fs(HOOK, LONG) : fs(LONG);
    const flames = [fs(BOW), ...(PROGRESSION.has(DIN) ? [a.magic ? fs(DIN, MAGIC_DOUBLE) : fs(DIN)] : [])];
    const block = childRoom("WaterTemple") ? [BR] : [];
    const sets = [...flames.flatMap((f) => [f.or([...block, HOOK, BB]), f.or(long).or(block), f.or(long).or([BB])]), long.or([...block, BB])].map((t) => t.and(PROGRESSION));
    return fit_rule(either(undominated(waysOf(n).flatMap((w) => ((straight && w.has(block.length ? BR : HOOK)) || sets.some((t) => w.sup(t)) ? [w] : sets.map((t) => w.or(t)))))));
  };
  // (At the Desert Colossus the child who plants comes by the Requiem alone, and asks his own way home: the adult's, on
  //  the rides' own ways, is no help to him. Not where a way needs no bean.)
  const bean_need = (n: Rule, also: string | null, desert: boolean): Rule => {
    if (desert && PROGRESSION.has("Item_Melody_SpiritRequiem")) {
      const past = also === null ? null : a.progressive && also === LONG ? fs(HOOK, LONG) : fs(also);
      const planted = each((w) => either(desert_return(w.or(["Item_Melody_SpiritRequiem", ...(PROGRESSION.has(OCARINA) ? [OCARINA] : [])]), true)), bean_need(n, null, false));
      return fit_rule(either(undominated([...waysOf(planted), ...(past === null ? [] : waysOf(n).map((w) => w.or(past)))])));
    }
    const ways = [fs(BB), fs(SSC), ...(a.progressive ? [] : [fs(GOLD_SCALE)])].filter((t) => t.a.every((i) => PROGRESSION.has(i)));
    if (!ways.length) return n;
    if (also !== null) ways.push(a.progressive && also === LONG ? fs(HOOK, LONG) : fs(also));
    return fit_rule(either(undominated(waysOf(n).flatMap((w) => (ways.some((t) => w.sup(t)) ? [w] : ways.map((t) => w.or(t)))))));
  };
  // (DEAD_HAND_CHEST: over the fallen floor in the Hover Boots, or out by a song)
  const floor_need = (n: Rule): Rule => way_out(n, ["Item_HoverBoot"]);
  // A fight that has to be won for the check (FIGHT_ASKS): what the way holds already will do, or one of the list's; as
  // an adult with what makes him one. He has the Master Sword from the pedestal itself, unless it is shuffled. Nothing
  // more where the Kokiri Sword or the Deku Shield is no item of the seed: it lies in the Forest, or the shop sells it.
  const grownWith = (w: Rule): Rule => each((v) => (closedStones ? v.or([stoneWait]) : v), andRules(w, adultAccess));
  const fight_asks = (n: Rule, h: string): Rule => {
    const f = FIGHT_ASKS.get(h) ?? FIGHT_ASKS.get(gifts.get(h)?.key as string);
    if (!f || f.child.some((i) => (i === S || i === "TBox_Shield_Deku") && !PROGRESSION.has(i))) return n;
    const armed = (i: string): FS => (i === DIN && a.magic ? fs(DIN, MAGIC_DOUBLE) : fs(i));
    const child = f.child.filter((i) => PROGRESSION.has(i)).map(armed);
    const adult = f.adult.filter((i) => i === MASTER ? MASTER_SHUFFLED : PROGRESSION.has(i)).map(armed);
    if (f.adult.includes(MASTER) && !MASTER_SHUFFLED) adult.push(NONE_FS);
    // (the roof's pot, where its row names such a weapon already: the row as it is, to the letter)
    if (h === ROOF_POT && waysOf(n).every((w) => adult.some((t) => w.sup(t)))) return n;
    return fit_rule(either(undominated(waysOf(n).flatMap((w) => child.some((t) => w.sup(t)) ? [w]
      : [...child.map((t) => w.or(t)), ...adult.flatMap((t) => [...waysOf(grownWith(w.or(t)))])]))));
  };
  const adultWays = waysOf(adultAccess);
  // Closed keeps the story door. The first pull needs the three actual
  // stone routes and the song, never the sword that can be shuffled away.
  if (!door_rules && MASTER_SHUFFLED) {
    const h = giftHash(c<Rec>("MASTER_GIFT").key as string);
    if (needs.get(h) != null) needs.set(h, closedStones ? each(w => w.or([stoneWait]), adultAccess) : adultAccess);
  }
  // (With the Deku Tree and the Forest open a lying check's way has had its sword traded for sticks before this step
  //  (stick_need), and an adult's way then no longer holds all of ADULT: known without the sword.)
  const adultKit = sticks ? ADULT.minus([S]) : ADULT;
  const markAdult = (n: Rule | null, h: string, at = areaFor(h)) => {
    const boss = bosses.get(h);
    // The fixed lesson's stand-in represents the Tree boss. Its shuffled
    // child room can require the whole child kit without requiring adulthood.
    const roomBoss = songWait && h === SONG_WAIT_H ? deku[0] : boss;
    const area = roomBoss ? boss_room.get(roomBoss) ?? roomBoss : at;
    const child = (area && childRoom(area)) ||
      (!grown(h, area) && maps.has(h) && checkAges(maps.get(h)!.a) === "C");
    // A child can collect a reward after an adult opens the route. Only
    // constrain the alternatives that actually use adult equipment.
    return eachN(w => {
      if (w.meets(adultTools)) {
        if (closedStones) w = w.or([stoneWait]);
        return adultWays.some(route => w.sup(route)) ? w : andRules(w, adultAccess);
      }
      if (wellAdult && area && (door_of.get(area) ?? area) === WELL) return andRules(w.or([stoneWait]), adultAccess);
      if (!closedStones || child || !w.sup(adultKit)) return w;
      const marked = w.or([stoneWait]);
      return andRules(marked, adultAccess);
    }, n);
  };
  {
    mapNeeds((n, h) => markAdult(n, h));
    const kept = [...inp.every_skull].filter(([h]) => !joined.has(h));
    keptTokens = keptTokens.map(([n, t], i) => [markAdult(n, kept[i][0], kept[i][1][0]), t]);
  }
  // Adult Link through the Deku Tree's or the Well's door, Zelda's Lullaby no item: the Deku Tree may sit behind a
  // door (Dodongo's Cavern's, the Spirit Temple's) whose way asks for what lies behind Jabu-Jabu's door, and the
  // Lullaby may wait for the Deku Tree. Everything behind Jabu-Jabu's door (moved or not) then asks for the Silver
  // Scale: a child reaches Zora's Fountain by the lake alone, diving.
  if (logic && adult_doors.length && !PROGRESSION.has(ZL)) {
    const behindJabu = (area: string | null | undefined) => !!area && (door_of.get(area) ?? area) === JABU;
    const scaled = (n: Rule | null, h: string, at = areaFor(h)) => {
      const boss = bosses.get(h);
      return behindJabu(boss ? boss_room.get(boss) ?? boss : at) ? eachN((w) => w.or([SSC]), n) : n;
    };
    mapNeeds((n, h) => scaled(n, h));
    const kept = [...inp.every_skull].filter(([h]) => !joined.has(h));
    keptTokens = keptTokens.map(([n, t], i) => [scaled(n, kept[i][0], kept[i][1][0]), t]);
  }
  if (sticks) mapNeeds((n) => eachN((w) => stick_need(w, !!a.letter, bolero), n));
  if (keys_mode !== 2) mapNeeds((n, h) => (n === null || !PAST_THREE_LOCKS.has(RULE_AS.get(h) ?? h) ? n : three_keys(n, h === DRAGON)));
  if (over.size) mapNeeds((n, h) => (n === null || !BEAN_RIDES.has(h) ? n : bean_need(n, BEAN_RIDES.get(h)!, DESERT_BEANS.has(h))));
  mapNeeds((n, h) => (n === null || (RULE_AS.get(h) ?? h) !== DEAD_HAND_CHEST ? n : floor_need(n)));
  mapNeeds((n, h) => (n === null || !PAST_DROP.has(h) ? n : drop_need(n)));
  mapNeeds((n, h) => (n === null || !UPPER_DOOR_CHILD.has(h) ? n : either(undominated(waysOf(n).map((w) => w.or(["Item_BombBag_Small"]))))));
  {   // (the pot's own rule too, which the Tracker takes where the list has none)
    const opened = (n: Rule | null, h: string): Rule | null => (n === null || h !== WALLED_POT ? n : either(undominated(waysOf(n).flatMap((w) => {
      const opens = ["Item_BombBag_Small", "Item_Hammer"];
      return opens.some((i) => w.has(i)) ? [w] : opens.map((i) => w.or([i]));
    }))));
    mapNeeds(opened);
    const heart = heart_asks;
    heart_asks = (h) => opened(heart(h), h);
  }
  mapNeeds((n, h) => (n === null || !ADULT_FIRST.has(h) ? n : fit_rule(grownWith(n))));
  mapNeeds((n, h) => (n === null ? null : fight_asks(n, h)));   // (after the sticks: they are no answer here)
  {   // (the pot's own rule too, as the walled pot's)
    const heart = heart_asks;
    heart_asks = (h) => { const n = heart(h); return n === null || h !== ROOF_POT ? n : fight_asks(n, h); };
  }
  if (dungeon_on) mapNeeds((n, h) => fit_fought(n, h));
  KING_ZORA = rutos.size ? (needs.get(giftHash("diving")) ?? null) : null;
  // (songs from the start stay in the rules until the first ocarina's own road is asked beside every song, further down:
  //  Link holds the song and nothing to play it on. An ocarina from the start answers for that)
  const held = start_held((a.start ?? []) as string[]), saria = !a.ocarina && !freeBridge;
  const heldNow = !a.songs || !saria || held.meets(["Item_Ocarina_Fairy", OCARINA]) ? held : new FS(held.a.filter((i) => !i.startsWith("Item_Melody_")));
  if (heldNow.size) {
    mapNeeds((n) => start_need(n, heldNow));
    keptTokens = keptTokens.map(([n, t]) => [start_need(n, heldNow), t]);
  }
  point("late", needs);

  // ---- the small keys and Boss Keys anywhere (14810) ----
  const { bossTags, smallTags, ringCounts, wasThere } = items_as_placed(spots);
  const key_sets = new PyMap<FS>();
  // (the Spirit Temple's fifth key: SPIRIT_LAST. Its early chest's rule as it stands before any key is on it)
  const early = needs.get(SPIRIT_EARLY), early_song = [ZL, OCARINA].filter((i) => PROGRESSION.has(i) && !heldNow.has(i));
  const five_keys = (n: Rule | null | undefined): Rule | null => (n == null ? null : early == null || (smallTags.size && !key_sets.has(SPIRIT)) ? n
    : fit_rule(either(undominated(waysOf(andRules(n, early)).map((w) => w.or(early_song))))));
  if (smallTags.size) {
    const sets = new PyMap<string[]>();
    for (const t of smallTags.values()) {
      const d = t.split("@")[1].split("#")[0];
      (sets.get(d) ?? sets.set(d, []).get(d)!).push(t);
    }
    for (const [d, ts] of sets) key_sets.set(d, new FS(ts));
    let free = new Set(T.keyless.keyless.map((h) => hexId(h)));
    if (!free.size) throw new Error("Small keys: Anywhere: the keyless file is missing");
    // (the Water Temple's big chest on the ledge in the tower room: only raised water reaches it, the tablet beside it
    //  lowers the water, and raising it again may take locked doors. Strict until seen: take this line out if the water
    //  can always be raised again without a key)
    free.delete("e362f2ae2e789aea");
    // (three more chests of that temple, and two pots by their row, are had at low water alone: with keys spent on the upper
    //  west door or the pillar's the water stays at the middle, and each tablet is behind another lock. Bug 913, seen in the
    //  game 2026-12-25 (YD93): one key spent, neither tablet is reached, and the level stays after Return home and after
    //  leaving. The Hover Boots bring Link to the pillar's ring and no further. So no check of the temple is left keyless)
    for (const h of ["fb2ca21db0a9d839", "e3eeb72cf74cac2c", "22bf8064463f9175"]) free.delete(h);
    free.delete(TOWER_POT);   // (up the tower, past the Light Trial's lock: the row matched to it is of the Water Trial)
    {   // (pots_keyless: 1618)
      const room_of = new Map<string, unknown>();
      for (const row of placed.values()) for (const [k, , r] of row) if (!room_of.has(k)) room_of.set(k, r);
      const potsFree = [...RULE_AS].filter(([h, src]) => free.has(src) && room_of.get(h) != null && room_of.get(h) === room_of.get(src)).map(([h]) => h);
      free = new Set([...free, ...potsFree, ...HALL_POTS]);
    }
    if (logic) {
      for (const h of needs.keys()) {
        const area0 = areaFor(h), area = area0 === null ? null : hand_area(h, area0);
        if (area !== null && key_sets.has(area) && !free.has(h)) needs.set(h, eachN((w) => w.or(key_sets.get(area)!), needs.get(h)!));
        // (bug 747: the dragon's chest asks no key by the block, but by the river it lies past three locks. The list of
        //  the keyless holds whole checks)
        if (h === DRAGON && free.has(h) && key_sets.has("WaterTemple")) needs.set(h, eachN((w) => (w.has(BR) ? w : w.or(key_sets.get("WaterTemple")!)), needs.get(h)!));
        if (area === "InsideGanonCastle") needs.set(h, castle_keys(needs.get(h)!, key_sets));
        if (SPIRIT_LAST.has(RULE_AS.get(h) ?? h)) needs.set(h, five_keys(needs.get(h)));
      }
      for (const h of needs.keys()) {
        for (const room of [...boss_rooms_of(h)].sort(cmpStr)) {
          if (key_sets.has(room) && needs.get(h) != null) needs.set(h, each((w) => w.or(key_sets.get(room)!), needs.get(h)!));
          if (room === SPIRIT) needs.set(h, five_keys(needs.get(h)));
        }
      }
      for (const [h, temples] of story_waits()) {   // (KEYS_ENDING_FROM; KEYS_MOVED_FROM)
        let keys = NONE_FS;
        for (const d of temples) if (!boss_room.has(d) && key_sets.has(d)) keys = keys.or(key_sets.get(d)!);
        if (keys.size && needs.get(h) != null) needs.set(h, each((w) => w.or(keys), needs.get(h)!));
        if (temples.includes(SPIRIT) && !boss_room.has(SPIRIT)) needs.set(h, five_keys(needs.get(h)));
      }
    }
    PROGRESSION = PROGRESSION.or([...smallTags.values()]);
  } else if (logic) {   // (bug 905: in their own chests they are the same five keys for the same five locks)
    const join = (n: Rule, r: Rule | null | undefined): Rule => (r == null ? n : fit_rule(either(undominated(waysOf(andRules(n, r))))));
    const with_keys = (n: Rule | null | undefined, keys: readonly string[]): Rule | null => (n == null ? null : keys.reduce<Rule>((r, k) => join(r, needs.get(k)), n));
    for (const h of new Set([...SPIRIT_KEYS, ...needs.keys()])) {   // (the key chests first: the others ask their finished rules)
      const at = RULE_AS.get(h) ?? h, last = SPIRIT_LAST.has(at) || boss_rooms_of(h).has(SPIRIT);
      const keys = last || h === SPIRIT_CLIMB ? SPIRIT_KEYS : PAST_EAST_LOCK.has(h) ? SPIRIT_KEYS.filter((k) => k !== SPIRIT_ARMOS)
        : PAST_ADULT_LOCK.has(h) || PAST_ADULT_LOCK.has(at) ? [SPIRIT_EARLY, SPIRIT_RIGHT, SPIRIT_SUN] : PAST_FIRST_LOCK.has(at) ? [SPIRIT_EARLY] : [];
      if (keys.length && needs.get(h) != null) needs.set(h, with_keys(needs.get(h), keys));
      if (last) needs.set(h, five_keys(needs.get(h)));
    }
    for (const [h, temples] of story_waits()) if (temples.includes(SPIRIT) && !boss_room.has(SPIRIT)) needs.set(h, five_keys(with_keys(needs.get(h), SPIRIT_KEYS)));
  }
  if (bossTags.size && logic) {   // (BOSS_WAITS_FROM: boss_key_story, boss_key_waits)
    waits = boss_key_story();   // (14850: main's `waits` rebound, which behind_door reads)
    if (songWait) waits.set(SONG_WAIT_H, deku);
    const moved = new FS([...bossTags.values()]);
    const named = new Set<string>();
    for (const [h, dungeons] of waits) {
      const keys = new FS(dungeons.map((d) => `${BOSS_KEY}@${boss_room.get(d) ?? d}`)).and(moved);
      if (keys.size && needs.get(h) != null) {
        needs.set(h, each((w) => w.or(keys), needs.get(h)!));
        for (const k of keys.a) named.add(k);
      }
    }
    // A pot that takes a boss's rule stands on the road to that boss, past the boss door (three in the Shadow Temple,
    // four in the Spirit Temple; the Cavern and Jabu-Jabu have no such door): it asks its own dungeon's key. Bosses
    // shuffled or not: the door and the pot stay where they are.
    // (each temple's boss by the rule table, not by `bosses`: that is empty where the hearts are not shuffled)
    const heartOf = new Map([...c<PyMap<string>>("TEMPLE_BOSSES")].map(([d, name]) => [boss_heart(name), d]));
    for (const [h, src] of RULE_AS) for (const k of src.split("|")) {
      const d = heartOf.get(k), key = d === undefined ? null : `${BOSS_KEY}@${d}`;
      if (key !== null && moved.has(key) && needs.get(h) != null) {
        needs.set(h, each((w) => w.or([key]), needs.get(h)!));
        named.add(key);
      }
    }
    // Ganon's Castle, each of whose bridge's bosses is behind the Boss Key of the dungeon he is fought in (bug 953):
    //   the game's own bridge comes after Zelda's Light Arrows, which wait for the bosses of the Shadow and Spirit Temples and
    //     no other (read in the game's files: mod/src/bridge.ts). Where one of the two is fought behind the Shadow Temple's
    //     door and the Nocturne is not shuffled, that door waits for Sheik's scene, and it for the three temples first;
    //   an open bridge asks none;
    //   one that counts medallions names no boss: at six it wants them all. At one to five, or with the medallions shuffled
    //     (items then, that lie anywhere), no temple's key is asked here: the Tracker counts the medallions by itself (M<n>,
    //     hints/src/files.ts checkAfter), and no other temple's Boss Key may lie in the castle (place/src/prep.ts, the caps).
    const bosses6 = a.ganon_bridge === 2 && a.bridge_medallions === 6 && !a.dungeon_rewards;
    if (a.ganon_bridge === 0 || bosses6) {
      const room = (d: string): string => boss_room.get(d) ?? d, story = c<PyMap<string[]>>("STORY_GIFTS");
      const met = new Set(bosses6 ? c<PyMap<string>>("TEMPLE_BOSSES").keys() : story.get("light_arrows")!);
      if (doorWait && [...met].some((d) => room(d) === (behind.get("ShadowTemple") ?? "ShadowTemple"))) for (const d of story.get("song_nocturne")!) met.add(d);
      const keys = new FS([...met].map((d) => `${BOSS_KEY}@${room(d)}`)).and(moved);
      for (const h of needs.keys()) if (areaFor(h) === "InsideGanonCastle" && needs.get(h) != null) needs.set(h, each((w) => w.or(keys), needs.get(h)!));
      for (const k of keys.a) named.add(k);
    }
    PROGRESSION = PROGRESSION.or(named);
  }
  if (doorWait) {   // (the checks behind the Shadow Temple's door ask for what the Nocturne's lesson waits for: DOOR_WAITS_FROM, 14969)
    const doorGate = needs.get(DOOR_WAIT_H)!;
    needs.delete(DOOR_WAIT_H);
    const doorShut = behind.get("ShadowTemple") ?? "ShadowTemple";
    const doorHands = new Set(c<string[]>("SPIRIT_HANDS").map((n) => boss_heart(n)));   // (the Colossus's two chests reached from inside the Spirit Temple)
    const areas = new PyMap<string>();
    for (const [h, s] of spots) areas.set(h, doorHands.has(h) ? SPIRIT : s[0]);
    for (const [h, d] of virtual) areas.set(h, d);
    for (const [h, d] of fixedSkulls) areas.set(h, d);
    try {
      needs = doorWaits(needs, doorGate, areas, doorShut, boss_key_story(), boss_room, c<string[]>("ENTRANCE_NOCTURNE_WAITS"), fit_rule)[0];
    } catch (e) {
      if (e instanceof WaitsLoop) throw new NeedsStop(`Songs: Off: ${e.message}. Nothing written.`, false, false);
      throw e;
    }
    if (keptTokens.length) {
      const keptAt = [...inp.every_skull].filter(([h]) => !joined.has(h)).map(([, s]) => s[0]);   // (as keptTokens was made)
      keptTokens = keptTokens.slice(0, keptAt.length).map(([n, t], i) =>
        [keptAt[i] === doorShut && n !== null ? fit_rule(andRules(n, doorGate)) : n, t] as [Rule | null, string]);
    }
  }
  const waitsFor = waits_for();
  if (songWait) {   // (the checks that need Zelda's Lullaby or Saria's Song ask for what their lessons wait for: SONG_WAITS_FROM, 14981)
    const songGate = needs.get(SONG_WAIT_H)!;
    needs.delete(SONG_WAIT_H);
    const out = (ns: PyMap<Rule | null>): PyMap<Rule | null> => {
      try {
        return songWaitsOut(ns, songGate, SONG_WAIT_MARK, fit_rule)[0];
      } catch (e) {   // (a SeedRetry with every chest and the major items, else main's SystemExit; stop_advice after: NeedsStop)
        if (e instanceof WaitsLoop) throw new NeedsStop(`Songs: Off: ${e.message}. Nothing written.`, which === 3 && !!a.event_chests, true);
        throw e;
      }
    };
    needs = out(needs);
    const keptOut = out(new PyMap<Rule | null>(keptTokens.map(([n], i) => [String(i), n])));
    keptTokens = keptTokens.map(([, t], i) => [keptOut.get(String(i))!, t] as [Rule | null, string]);
    KING_ZORA = out(new PyMap<Rule | null>([["0", KING_ZORA]])).get("0")!;
  }
  // The two moat rewards wait for all three stones even when the Song of
  // Time opens the door. ADULT alone misses the bracelet and moved doors.
  // Use the finished boss checks so the shuffled rooms, keys, alternative
  // routes and starting items are the same as for the hearts themselves.
  const moat = [giftHash("song_time"), giftHash("ocarina_time")].filter(h => needs.get(h) != null);
  let bossCap = boss_need;
  let finish = (r: Rule | null): Rule | null => r;
  if (moat.length || closedStones || (logic && !a.songs)) {
    const routes: Rule[] = [];
    for (const d of c<string[]>("STONE_DUNGEONS")) {
      const route = needs.get(stoneBosses.get(d)!);
      if (!route) throw new Error("Missing finished boss route for " + d);
      // A stone cannot unlock its own fight. Dodongo can have several
      // adult alternatives beside a valid child Slingshot route.
      const independent = waysOf(route).filter(w => !w.has(stoneWait));
      // An unrestricted draw may put a stone behind the Door. Keep its
      // actual item requirements in F6 without rejecting or rerolling it.
      if (!logic && closedStones && !independent.length) {
        routes.push(each(w => w.minus([stoneWait]), route));
        continue;
      }
      if (!independent.length) {
        // A Mixed draw can require the vanilla Song of Time before the
        // fight that awards a stone. Boss shuffle can move the fight too.
        if (late && a.entrances === 4) {
          const name = d === "InsideTheDekuTree" ? "the Deku Tree" : d === JABU ? "Jabu-Jabu's Belly" : "Dodongo's Cavern";
          throw new NeedsStop("With songs off, reaching the boss of " + name + " requires its own stone.", true, false);
        }
        throw new Error("Stone boss depends on adult access: " + d);
      }
      routes.push(either(independent));
    }
    const all = andRules(...routes);
    if (closedStones && logic) {
      // The cap is a single set. Add only items common to every stone
      // route. Never let a key count itself as a prerequisite for its spot.
      const common = waysOf(all).reduce((a, b) => a.and(b)).and(PROGRESSION);
      bossCap = d => childRoom(d) ? boss_need(d)
        : each(w => w.or(common), boss_need(d));
    }
    finish = (r: Rule | null): Rule | null => {
      if (!r || !waysOf(r).some(w => w.has(stoneWait))) return r;
      return fit_rule(each(w => w.has(stoneWait) ? andRules(w.minus([stoneWait]), all) : w, r));
    };
    mapNeeds(n => finish(n));
    keptTokens = keptTokens.map(([n, t]) => [finish(n), t]);
    KING_ZORA = finish(KING_ZORA);
    for (const h of moat) needs.set(h, fit_rule(andRules(needs.get(h)!, ...routes)));
  }
  {
    const tracker = (r: Rule | null, h: string, area: string) => {
      const timed = late ? time_late(h, area, r, PROGRESSION) : r;
      const marked = markAdult(timed, h, area);
      return finish(fit_rule(start_need(marked, heldNow)));
    };
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => tracker(skull(h, at), h, at ?? skulls.get(h)![0]);
    heart_asks = h => tracker(heart(h), h, lyingArea(h));
  }
  const lay_on = (hashes: readonly string[], item: string): void => {
    if (!PROGRESSION.has(item) || heldNow.has(item)) return;
    for (const h of hashes) if (needs.get(h) != null) needs.set(h, each((w) => w.or([item]), needs.get(h)!));
  };
  // (every song a way is to play is on it before the next step, which asks the first ocarina's own road beside a song:
  //  logic/test/ocarina_first.ts holds the order)
  for (const item of [ZL, OCARINA]) lay_on(WELL_WATER, item);
  // With vanilla instruments the bridge supplies the first usable one.
  // Apply this after combining routes, including adult access and the moat.
  if (a.songs && !a.ocarina && !freeBridge) {
    const bridge = c<Rec>("OCARINA_GIFT").need as FS;
    const instrument = (r: Rule | null) => fit_rule(eachN(w => playsSong(w) ? step(w.or(bridge)) : w, r));
    mapNeeds(n => instrument(n));
    keptTokens = keptTokens.map(([n,t]) => [instrument(n),t]);
    KING_ZORA = instrument(KING_ZORA);
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => instrument(skull(h, at));
    heart_asks = h => instrument(heart(h));
  }
  // What wants an ocarina and names no song is passed by above: the Skull Kids' memory game; the scarecrow's places (bug
  // 813); and with songs in their usual places too, whatever a song is played for, as under the Well's water (bug 812).
  // Stricter than the game, kept so that the seed maker and the second judge agree: seen in the game (2026-12-23), Saria
  // gives the first ocarina before the Deku Tree to a child who comes in from Hyrule Field, so nobody was stuck without this.
  // The table's word for an ocarina that is not shuffled is struck when the rule is made, so the rows are asked: every one
  // that has it on each of its ways, and each pot with such a row. (The scarecrow's with Free Scarecrow's Song as well:
  // that row changes no seed, and with ocarinas shuffled they ask one all the same.)
  if (!a.ocarina && !freeBridge) {
    const bridge = c<Rec>("OCARINA_GIFT").need as FS, game = giftHash("skull_kid_game");
    const named = new Map<string, boolean>(), played = (row: string): boolean => {
      let is = named.get(row);
      if (is === undefined) {
        const e = dungeonTable.get(row), ways = e ? [...e[0], ...Object.values(e[1] ?? {}).flat(), ...(e[2] ?? []), ...(e[3] ?? [])] as Way[] : [];
        named.set(row, is = ways.length > 0 && ways.every((w) => "Ocarina" in w));
      }
      return is;
    };
    const wants = (h: string): boolean => h === game || WELL_WATER.includes(h) || (RULE_AS.get(h) ?? h).split("|").some(played);
    const first = (h: string, r: Rule | null): Rule | null => (r !== null && wants(h) ? fit_rule(eachN((w) => step(w.or(bridge)), r)) : r);
    mapNeeds((n, h) => first(h, n));
    const kept = [...inp.every_skull].filter(([h]) => !joined.has(h));   // (as keptTokens was made)
    keptTokens = keptTokens.map(([n, t], i) => [i < kept.length ? first(kept[i][0], n) : n, t]);
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => first(h, skull(h, at));
    heart_asks = (h) => first(h, heart(h));
  }
  // (and now the songs from the start go too, and a Slingshot or Kokiri Sword from the start the bridge put back)
  if (saria && held.size) {
    const out = (r: Rule | null) => eachN((w) => w.minus(held), r), skull = skull_asks, heart = heart_asks;
    mapNeeds((n) => out(n));
    keptTokens = keptTokens.map(([n, t]) => [out(n), t]);
    skull_asks = (h, at = null) => out(skull(h, at));
    heart_asks = (h) => out(heart(h));
  }
  {   // (red ice: ICED_CAVERN, and King Zora)
    const asked = PROGRESSION.has(BOTTLE) && !start_held((a.start ?? []) as string[]).has(BOTTLE);
    // (also on a way that names Ruto's Letter: that is a bottle once King Zora has read it, which the count of what is held
    //  knows by KING_ZORA, for the seed's own doors and songs: rules.ts, countedAs. A Cavern behind another door is come
    //  to without him: bug 782)
    const bottled = (r: Rule | null): Rule | null => (asked ? eachN((w) => w.or([BOTTLE]), r) : r);
    mapNeeds((n, h) => (ICED_CAVERN.has(h) ? bottled(n) : n));
    const skull = skull_asks, heart = heart_asks;
    skull_asks = (h, at = null) => (ICED_CAVERN.has(h) ? bottled(skull(h, at)) : skull(h, at));
    heart_asks = (h) => (ICED_CAVERN.has(h) ? bottled(heart(h)) : heart(h));
    if (kingIced) {
      const king = needs.get(KING_GIFT)!, thawed = [needs.get(CAVERN_FIRE), needs.get(WATER_DONE)].filter((r): r is Rule => r != null);
      // (the temple's road is the longer one, and the Cavern's has a way for every weapon: its shortest way keeps its room)
      const sage = needs.get(WATER_DONE) == null ? [] : [...waysOf(andRules(king, needs.get(WATER_DONE)!))].sort((x, y) => x.size - y.size || cmpList(x.a, y.a));
      needs.set(KING_GIFT, fit_rule(either(undominated(thawed.flatMap((r) => waysOf(andRules(king, r))))), sage[0] ?? null));
      needs.delete(WATER_DONE);
    }
  }
  // (before the kept tokens leave the list: they are counted by the same rules)
  for (const [hashes, item] of [[HOT, "Obj_Armor_Goron"], [keys_mode === 2 ? [] : MAZE_KEYS, "Obj_Armor_Goron"], [ICED, BOTTLE], [DEEP, "Obj_Armor_Zora"], [WELL_COUNTER, BB]] as const) lay_on(hashes, item);
  for (const { check, short, asks } of LONG_WAYS) {
    // (who starts with what makes a way short has that way, though no way names it any more)
    const n = needs.get(check), item = asks === "hook" ? HOOK : "Obj_Armor_Goron";
    if (n == null || !PROGRESSION.has(item) || heldNow.has(item) || short.some((i) => heldNow.has(i))) continue;
    needs.set(check, fit_rule(each((w) => (short.some((i) => w.has(i)) ? w : asks === "hook" ? hook_need(w) : w.or([item])), n)));
  }
  for (const id of fixedSkulls.keys()) {
    if (!needs.has(id)) throw new Error("Lost the rule for a fixed Skulltula");
    if (counted) keptTokens.push([needs.get(id)!, TOKEN]);
    needs.delete(id);
  }
  const fixedLight = zelda ? needs.get(lightId) ?? undefined : undefined;
  const fixedQuests: Array<[Rule | null, string]> = [];
  for (const id of keptGifts) {
    const g = gifts.get(id)!;
    if (!needs.has(id)) throw new Error("Lost fixed quest rule for " + g.key);
    // With both rewards fixed, Saria can wait for a shuffled Tree
    // behind the boulder. No rearrangement of items can move Darunia.
    const rule = needs.get(id)!;
    if (logic && !a.songs && g.key === "darunia" && rule &&
        waysOf(rule).every(w => w.has(BR)) && !start_held((a.start ?? []) as string[]).has(BR)) {
      throw new NeedsStop("Darunia's Bracelet is required to reach its own gift.", true, false);
    }
    // (King Zora's too: streams/entrances.ts draws no doors that leave his ice to his own tunic. Should another change of
    //  the doors or the bosses do it, new doors at once)
    if (logic && g.key === "zora_tunic" && rule && waysOf(rule).every((w) => w.has("Obj_Armor_Zora")) && !start_held((a.start ?? []) as string[]).has("Obj_Armor_Zora")) {
      throw new NeedsStop("King Zora's Tunic is required to reach its own gift.", true, false);
    }
    fixedQuests.push([rule, g.item as string]);
    gifts.delete(id);
  }
  if (zelda) {
    if (!fixedLight) throw new Error("Missing fixed Light Arrows route");
    gifts.delete(lightId);
  }
  // (a heart that is no check of the seed missed the three-stones wait above, which is for spots: the stones'
  //  bosses' entries must not wait for the stones. Its ending is a check, and waits: time_late, then the wait's
  //  marker turned into the stones' routes)
  for (const [e, id] of endingHearts) {
    if (!needs.has(id)) continue;
    const heart = needs.get(id)!;
    needs.set(e, logic && late && !spots.has(id) ? finish(time_late(id, virtual.get(id) ?? null, heart, PROGRESSION)) : heart);
  }
  for (const id of virtual.keys()) needs.delete(id);
  // Up the tower of Ganon's Castle: the barrier round its foot falls when the lights of all six trials are out, and only
  // the Light Arrows put a light out. They are no gating item (the fill puts them anywhere), so no gating item goes up
  // there either: wherever they lie, what leads to them is outside. place() keeps the Light Arrows themselves out.
  for (const [h, [area, , , , , at]] of spots) {
    if (area !== "InsideGanonCastle" || needs.get(h) == null) continue;
    if (BARRIER_POTS.has(h) || (Array.isArray(at) && at[1] > TOWER_FROM)) needs.set(h, each((w) => w.or(key_sets.get(area) ?? NONE_FS).or([LIGHT_ARROWS]), needs.get(h)!));
  }
  for (const h of needs.keys()) {
    if (joinedRows.has(RULE_AS.get(h) ?? h) && needs.get(h) != null) needs.set(h, either(undominated(waysOf(needs.get(h)!))));
  }
  point("keys", needs);
  const lessonHashes = a.songs ? [...lessons.keys()] : [];
  const endings = a.dungeon_rewards ? REWARDS.map((g) => giftHash(g.key as string)) : [];
  return { needs, waits: waitsFor, fixedLight, fixedQuests, progression: PROGRESSION, kingZora: KING_ZORA, counted, keptTokens, points, logic,
    skullAsks: (h, at = null) => skull_asks(h, at), heartAsks: (h) => heart_asks(h),
    place: { spots, gifts, lessons: lessonHashes, endings, holds, lessonOnly: lesson_only, bossTags, smallTags, keySets: key_sets,
      noWay: [...noWay].filter((h) => spots.has(h)).sort(cmpStr), noWayHas: (h) => (logic || SCENERY.includes(h)) && noWay.has(h), ruleAs: RULE_AS, ruleBoth: RULE_BOTH, ruleKept: RULE_KEPT, ruleEasiest: RULE_EASIEST, doorOf: door_of, doorAccess: door_access, masterShuffled: MASTER_SHUFFLED, bossNeed: bossCap,
      able, joined: new PyMap<string>([...joined].map(([h, s]) => [h, s[4]])), shelves, shelfPrices, magicChest, ringCounts, wasThere, behind, fights } };

  // ---- helpers that read main()'s values ----
  /** Made.waits, where the marks and the keys are all in the rules: it changes none of them */
  function waits_for(): Waits {
    const stones = [...c<string[]>("STONE_DUNGEONS")], taught = c<PyMap<string[]>>("STORY_GIFTS").get("song_nocturne")!;
    const after = boss_key_story(), more = (h: string, ds: readonly string[]): unknown => after.set(h, [...new Set([...(after.get(h) ?? []), ...ds])]);
    for (const key of ["song_time", "ocarina_time"]) more(giftHash(key), stones);
    // (the Shadow Temple's door opens to the Nocturne alone: not an item, it is Sheik's lesson)
    const shut = PROGRESSION.has(NOCTURNE) || start_held((a.start ?? []) as string[]).has(NOCTURNE) ? null : behind.get("ShadowTemple") ?? "ShadowTemple";
    const inside: Waits["inside"] = new PyMap();
    for (const n of c<string[]>("SPIRIT_HANDS")) if (boss_heart(n) !== null) inside.set(boss_heart(n)!, SPIRIT);
    if (shut !== null) for (const h of needs.keys()) if ((inside.get(h) ?? areaFor(h)) === shut) more(h, taught);
    const fought: Waits["fights"] = new PyMap();
    for (const [d, name] of [...c<PyMap<string>>("STONE_BOSSES"), ...c<PyMap<string>>("TEMPLE_BOSSES")]) {
      const id = [...bosses].find(([, folder]) => folder === d)?.[0] ?? boss_heart(name), room = boss_room.get(d) ?? d;
      let rule = id == null ? null : needs.get(id) ?? null;
      if (id != null && !needs.has(id)) {   // (a heart that is no check of the seed: its rule by the same steps)
        const known = bosses.has(id);
        if (!known) bosses.set(id, d);
        const made = heart_asks(id);
        rule = markAdult(late ? time_late(id, d, made, PROGRESSION) : made, id, d);
        if (!known) bosses.delete(id);
        const keys = (key_sets.get(room) ?? NONE_FS).or(PROGRESSION.has(`${BOSS_KEY}@${room}`) ? [`${BOSS_KEY}@${room}`] : []);
        rule = eachN((w) => w.or(keys), rule);
      }
      // (a moved boss's heart asks for his own dungeon's keys as well, where it is listed: his room is not behind them)
      if (room !== d && key_sets.has(d)) rule = eachN((w) => w.minus(key_sets.get(d)!), rule);
      fought.set(d, { rule, after: room === shut ? [...taught] : [] });
    }
    return { marked: new PyMap(needs), marks: new Map([[stoneWait, stones], [SONG_WAIT_MARK, deku]]), after, inside, fights: fought,
      quests: [...keptGifts], tokens: [...fixedSkulls.keys()], light: lightId };
  }
  function boss_key_story(): PyMap<string[]> {   // (1669 at songs-off-loop: the story waits, DEKU_STORY, each boss's own check, each ending)
    const out = withDeku(story_waits());
    for (const [h, d] of bosses) out.set(h, [d]);
    for (const d of BOSS_HEARTS.keys()) out.set(giftHash(BOSS_HEARTS.get(d)![0]), [d]);
    return out;
  }
  function rule_sources(ps: PyMap<[string, number[], string]>, pl: PyMap<Array<[string, number[], unknown]>>, ruledSet: Set<string>,
                        also: PyMap<string[]> = new PyMap<string[]>()): PyMap<string> {   // (642)
    const out = new PyMap<string>();
    type Rows = Array<[string, number[], unknown]>;
    const POT_FAR = 1.5;
    const sorted = [...pl].sort(([x], [y]) => cmpStr(x, y));
    const wides = new Map<string, Rows>();   // (a folder's other files' rows, by the pot's file: made once, not per pot)
    for (const [h, [area, at, rel]] of ps) {
      if (ruledSet.has(h)) continue;
      const own = pl.get(rel) ?? [];
      const wide = (): Rows => {
        let rest = wides.get(rel);
        if (rest === undefined) {
          const top = rel.slice(0, rel.lastIndexOf("/")) + "/";
          rest = sorted.filter(([other]) => other !== rel && other.startsWith(top) && ruleAge(other) === ruleAge(rel)).flatMap(([, row]) => row);
          wides.set(rel, rest);
        }
        return [...own, ...rest];
      };
      // (noRoom: what a pot with no room number makes of every check: its own room, as it was, or another room)
      const nearest = (here: Rows, pick: (k: string) => boolean, noRoom: boolean): [[boolean, number], string] | null => {
        const room = here.find(([k]) => k === h)?.[2] ?? null;
        let best: [[boolean, number], string] | null = null;
        for (const [k, pos, r] of here) {
          if (k === h || !pick(k)) continue;
          let d = 0;
          // (the square by multiplying: `**` is the C library's pow(), not the same on Windows and Linux in the last bit)
          for (let i = 0; i < Math.min(pos.length, at.length); i++) { const dx = pos[i] - at[i]; d += dx * dx; }
          const key: [boolean, number] = [room === null ? noRoom : r !== room, d];
          if (best === null || cmpBoolNum(key, best[0]) < 0) best = [key, k];
        }
        return best;
      };
      const ruled = (k: string): boolean => ruledSet.has(k);
      // (as it was, and still is outside dungeons: the pot's own file, else its folder: POTS_FOLDER_FROM)
      let best = nearest(own.some(([k]) => ruledSet.has(k)) ? own : wide(), ruled, false);
      // A dungeon's checks lie in two map files (Static and Dynamic) and the split means nothing in the game: a
      // dungeon pot looks at every file of its dungeon, and takes no check the table only guessed (GUESSED) while
      // a matched one is to be had.
      //  - A check in its own room: the nearest matched one. If the source it had is in that room too, guessed or
      //    not, it asks both (`also`: only stricter); the old source is replaced only when it was in another room.
      //  - None in its room, or no room number: it keeps the source it had and ALSO asks the dungeon's nearest:
      //    distance alone may make a pot stricter, never looser.
      // (Its own file alone gave the Forest Temple's pots past the falling ceiling the Map Chest's rule and nothing
      //  of the Falling Ceiling Room Chest's.)
      if (DUNGEON_FOLDERS.includes(area)) {
        const here = wide();
        const all = nearest(here, (k) => ruledSet.has(k) && !GUESSED.has(k), true) ?? nearest(here, ruled, true);
        const room = here.find(([k]) => k === h)?.[2] ?? null;
        const inRoom = (k: string): boolean => room !== null && here.some(([x, , r]) => x === k && r === room);
        const more: string[] = [];
        if (all !== null && best === null) best = all;
        else if (all !== null && best !== null && all[1] !== best[1]) {
          if (!all[0][0] && !inRoom(best[1])) best = all;
          else more.push(all[1]);
        }
        //  - Its room's nearest check may be far away and another room's much nearer (POT_FAR times and more): it
        //    asks that one too. (The Well's pots 37 m from their room's chest and 20 m from the Invisible Chest.)
        if (all !== null && !all[0][0] && room !== null) {
          const next = nearest(here.filter(([, , r]) => r !== room), (k) => ruledSet.has(k) && !GUESSED.has(k), true);
          if (next !== null && all[0][1] > POT_FAR * POT_FAR * next[0][1] && next[1] !== best![1] && !more.includes(next[1])) more.push(next[1]);
        }
        //  - The same inside its room: a guessed check of the room much nearer than the matched one it takes is
        //    asked too. (The Ice Cavern's pot 1.9 m from "Spinning Scythe Pot 2" and 40 m from the Map Chest.)
        if (all !== null && !all[0][0] && room !== null) {
          const guess = nearest(here.filter(([, , r]) => r === room), (k) => ruledSet.has(k) && GUESSED.has(k), true);
          if (guess !== null && all[0][1] > POT_FAR * POT_FAR * guess[0][1] && guess[1] !== best![1] && !more.includes(guess[1])) more.push(guess[1]);
        }
        if (more.length) also.set(h, more);
      }
      if (best !== null) out.set(h, best[1]);
    }
    return out;
  }
  function area_sources(ps: PyMap<[string, number[], string]>, pl: PyMap<Array<[string, number[], unknown]>>, rules: PyMap<Rule>,
                        skip: string[], also: PyMap<string[]> = new PyMap<string[]>()): PyMap<string> {   // (708)
    const OVER_NEAREST = 3;
    const filesOf = new Map<string, Set<string>>();
    for (const [rel, row] of pl) for (const [k] of row) (filesOf.get(k) ?? filesOf.set(k, new Set()).get(k)!).add(rel);
    const ages = new Map<string, string>();
    for (const [k, files] of filesOf) ages.set(k, checkAges(files));
    const byFolder = new Map<string, Set<string>>();
    for (const k of rules.keys()) for (const rel of filesOf.get(k) ?? []) (byFolder.get(dir(rel)) ?? byFolder.set(dir(rel), new Set()).get(dir(rel))!).add(k);
    const easiest = (ks: string[]): string | null =>
      ks.length ? minBy([...ks].sort(cmpStr), (x, y) => cmpTuple(ruleWeight(rules.get(x)!), ruleWeight(rules.get(y)!))) : null;
    const placeOf = new Map<string, number[]>();
    for (const [, row] of pl) for (const [k, pos] of row) if (!placeOf.has(k)) placeOf.set(k, pos);
    const out = new PyMap<string>();
    for (const [h, [area, at, rel]] of ps) {
      if (rules.has(h) || skip.includes(area)) continue;
      const mineAge = ages.get(h) || checkAges([rel]);
      const here = [...(byFolder.get(dir(rel)) ?? [])];
      // The source it had: the easiest check of its area for its age (an adult's pot: of the adult's alone).
      const old = easiest(mineAge === "A" ? here.filter((k) => ages.get(k) === "A") : here.filter((k) => ages.get(k)!.includes("C")));
      // The checks of its area an adult or a child at the pot can be at (a check both ages share counts for an
      // adult's pot too), nearest first. No source ever leaves the pot's area: the easiest adult check ANYWHERE,
      // which an adult's pot with none of its own took, gave the Haunted Wasteland's pots a Kokiri Forest house
      // pot's rule (nothing asked), 5 m from the Wasteland Chest.
      const far = (k: string): number => {
        const pos = placeOf.get(k)!;
        let d = 0;
        for (let i = 0; i < Math.min(pos.length, at.length); i++) { const dx = pos[i] - at[i]; d += dx * dx; }
        return d;
      };
      const near = here.filter((k) => k !== h && (mineAge === "A" ? ages.get(k)!.includes("A") : ages.get(k)!.includes("C")))
        .map((k) => [far(k), k] as [number, string]).sort((x, y) => x[0] - y[0] || cmpStr(x[1], y[1])).map(([, k]) => k);
      // The easiest is a guess. It is DOUBTFUL when it is not the nearest check of the pot's age in its area: the pot
      // then asks both (only stricter). With no easiest of its own kind it asks its three nearest together; with no
      // check of its area at all it has no source (the area's own rule).
      const sources = old === null ? near.slice(0, OVER_NEAREST) : near.length && near[0] !== old ? [old, near[0]] : [old];
      if (!sources.length) continue;
      if (old !== null) RULE_EASIEST.set(h, old);
      out.set(h, sources[0]);
      if (sources.length > 1) also.set(h, sources.slice(1));
    }
    return out;
  }
  function entrance_access(ns: PyMap<Rule | null>, sp: PyMap<Spot>, d: string): Rule {   // (8108)
    const ws: FS[] = [];
    for (const [h, s] of sp) {
      if (s[0] === d && String(s[4]).startsWith("Obj_TBox") && ns.get(h) != null) ws.push(...waysOf(ns.get(h)!));
    }
    const und = undominated(ws);
    if (!und.length) throw new Error("no chest of " + d + " has a rule");
    return either(und.sort((x, y) => x.size - y.size || cmpList(x.a, y.a)).slice(0, c<number>("ENTRANCE_WAYS")));
  }
  function items_as_placed(sp: PyMap<Spot>): { bossTags: PyMap<string>; smallTags: PyMap<string>; ringCounts: PyMap<number>; wasThere: PyMap<string> } {   // (1546)
    const START_ITEMS = c<PyMap<unknown[]>>("START_ITEMS");
    for (const code of (a.start ?? []) as string[]) {
      const item = START_ITEMS.get(code)![0] as string;
      if (c<string[]>("SONG_ITEMS").includes(item) || c<FS>("START_SUPPLIES").has(code)) continue;
      for (const h of [...sp.keys()].sort(cmpStr)) {
        if (sp.get(h)![1] === item) {
          sp.get(h)![1] = c<string>("START_JUNK");
          break;
        }
      }
    }
    // (what the game has in a chest that a rupee takes the place of before the shuffle: its name says that, bug 706)
    const wasThere = new PyMap<string>();
    if (a.maps === 2) {
      const MSJ = c<PyMap<string>>("MAPS_START_JUNK");
      for (const [h, s] of sp) if (MSJ.has(s[1]) && s[4].startsWith("Obj_TBox")) {
        wasThere.set(h, s[1]);
        s[1] = MSJ.get(s[1])!;
      }
    }
    const bossTags = new PyMap<string>();
    if (a.boss_keys) {
      for (const [h, s] of sp) {
        if (s[1] === BOSS_KEY && String(s[4]).startsWith("Obj_TBox") && DUNGEON_FOLDERS.includes(s[0])) {
          s[1] = `${BOSS_KEY}@${s[0]}`;
          bossTags.set(h, s[1]);
        }
      }
    }
    let smallTags = new PyMap<string>();
    if (keys_mode === 2) {   // (key_tags: 1594)
      const count = new Map<string, number>();
      for (const h of [...sp.keys()].sort(cmpStr)) {
        const s = sp.get(h)!;
        if (s[3] || (which === 1 && s[2])) continue;
        if (s[1] === SMALL_KEY && String(s[4]).startsWith("Obj_TBox") && DUNGEON_FOLDERS.includes(s[0])) {
          count.set(s[0], (count.get(s[0]) ?? 0) + 1);
          smallTags.set(h, `${SMALL_KEY}@${s[0]}#${count.get(s[0])}`);
        }
      }
    }
    const ringCounts = new PyMap<number>();
    if (a.keyrings && smallTags.size) {   // (keyrings: 1581)
      for (const t of smallTags.values()) {
        const d = t.split("@")[1].split("#")[0];
        ringCounts.set(d, (ringCounts.get(d) ?? 0) + 1);
      }
      const kept = new PyMap<string>();
      const order = [...smallTags].sort(([, x], [, y]) => cmpStr(x.split("#")[0], y.split("#")[0]) || Number(x.split("#")[1]) - Number(y.split("#")[1]));
      for (const [h, t] of order) {
        if (t.endsWith("#1")) kept.set(h, t);
        else {
          wasThere.set(h, SMALL_KEY);
          sp.get(h)![1] = c<string>("KEYRING_JUNK");
        }
      }
      smallTags = kept;
    }
    for (const [h, t] of smallTags) sp.get(h)![1] = t;
    return { bossTags, smallTags, ringCounts, wasThere };
  }
}
