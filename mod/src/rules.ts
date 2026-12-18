// The Tracker's logic, copied whole from the willow-woods mod's src/logic.ts (Hookshot-longshot-mod 07d1baf4), so this mod's
// Checks page says in or out of logic as that one does. Pure: no Longshot import.
//
// The Tracker's logic: whether Link can get a check now with what he carries, as Willow Woods's Tracker tab says it
// (gpu/vk/vk_menu.cpp tracker_in_logic, tracker_way_held, tracker_missing_words, tracker_after_words). A check's rule is
// the seed's letters (tools/rando/rando_seed.py CHECK_CODES): its ways apart by "/", one of them enough; a way's items
// apart by ","; "-" nothing; "?" not known. "K<n>" / "B<n>" a dungeon's small keys / Boss Key (every check giving one
// done), "T<N>" N Gold Skulltula tokens.

/** A rule's letter: its name and the game's items that stand for it (a bigger bag does what the small one does). */
export const LOGIC: Record<string, { name: string; items: string[] }> = {
  DS: { name: "Deku Shield", items: ["Weapon_Shield_Deku"] },
  ML: { name: "the milk bottle", items: ["Item_Bottle_Milk"] },
  KS: { name: "Kokiri Sword", items: ["Weapon_Sword_Kokiri"] },
  SL: { name: "Fairy Slingshot", items: ["Weapon_Range_SlingShot"] },
  BB: { name: "Bomb Bag", items: ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"] },
  BM: { name: "Boomerang", items: ["Item_Boomerang"] },
  LT: { name: "Lens of Truth", items: ["Item_GlassTruth"] },
  BW: { name: "Fairy Bow", items: ["Weapon_Range_Bow"] },
  HM: { name: "Megaton Hammer", items: ["Item_Hammer"] },
  IB: { name: "Iron Boots", items: ["Armor_Adult_HeavyBoot"] },
  HB: { name: "Hover Boots", items: ["Armor_Adult_HoverBoot"] },
  LS: { name: "Longshot", items: ["Item_Longshot"] },
  SG: { name: "Silver Gauntlets", items: ["Armor_Adult_Gauntlet_Silver", "Armor_Adult_Gauntlet_Gold"] },
  MS: { name: "Mirror Shield", items: ["Weapon_Shield_Mirror"] },
  GG: { name: "Golden Gauntlets", items: ["Armor_Adult_Gauntlet_Gold"] },
  GB: { name: "Goron's Bracelet", items: ["Item_Gauntlet_Goron", "Armor_Adult_Gauntlet_Silver", "Armor_Adult_Gauntlet_Gold"] },
  SS: { name: "Silver Scale", items: ["Item_Scale_Silver", "Item_Scale_Gold"] },
  AW: { name: "Adult's Wallet", items: ["Item_Wallet_Medium", "Item_Wallet_Large"] },
  GW: { name: "Giant's Wallet", items: ["Item_Wallet_Large"] },
  ZL: { name: "Zelda's Lullaby", items: ["Item_Melody_ZeldaLullaby"] },
  EP: { name: "Epona's Song", items: ["Item_Melody_EponaSong"] },
  SR: { name: "Saria's Song", items: ["Item_Melody_SariaSong"] },
  ST: { name: "Song of Time", items: ["Item_Melody_TimeSong"] },
  SO: { name: "Song of Storms", items: ["Item_Melody_StormSong"] },
  RQ: { name: "Requiem of Spirit", items: ["Item_Melody_SpiritRequiem"] },
  NC: { name: "Nocturne of Shadow", items: ["Item_Melody_ShadowNocturne"] },
  SU: { name: "Sun's Song", items: ["Item_Melody_SunSong"] },
  MI: { name: "Minuet of Forest", items: ["Item_Melody_ForestMinuet"] },
  BF: { name: "Bolero of Fire", items: ["Item_Melody_FireBolero"] },
  GT: { name: "Goron Tunic", items: ["Armor_Adult_Goron"] },
  ZT: { name: "Zora Tunic", items: ["Armor_Adult_Zora"] },
  BO: { name: "a bottle", items: ["Item_Bottle"] },
  LE: { name: "Zelda's Letter", items: ["Item_ZeldaLetter"] },
  FO: { name: "an ocarina", items: ["Item_Ocarina_Fairy", "Item_Ocarina_Time"] },
  MG: { name: "magic", items: ["Item_MagicMeter", "Item_FairyBless_MPDouble"] },
  MW: { name: "Master Sword", items: ["Weapon_Sword_Master"] },
  HS: { name: "Hookshot", items: ["Item_Hookshot", "Item_Longshot"] },
  DF: { name: "Din's Fire", items: ["Item_DinFire"] },
  GS: { name: "Golden Scale", items: ["Item_Scale_Gold"] },
  FA: { name: "Fire Arrows", items: ["Item_Arrow_Fire"] },
  RL: { name: "Ruto's Letter", items: ["Item_Bottle_Letter"] },
  BC: { name: "Bombchus", items: ["Item_Bombchu"] },
};
export const TOKEN_ITEM = "Item_Token_Gold";
/** Every item the rules read, once each (what the page reads from the game). */
export const LOGIC_ITEMS: string[] = [...new Set([...Object.values(LOGIC).flatMap((l) => l.items), TOKEN_ITEM])];

/** "K<n>" / "B<n>": the dungeons in the seed's order (tools/rando/rando_seed.py DUNGEON_FOLDERS, the menu's kKeyDungeons). */
export const KEY_DUNGEONS = ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "BottomOfTheWell", "ForestTemple",
  "FireTemple", "IceCavern", "WaterTemple", "ShadowTemple", "SpiritTemple", "GerudoTrainingGround", "InsideGanonCastle"];
const KEY_NAMES = ["the Deku Tree's", "Dodongo's Cavern's", "Jabu-Jabu's", "the Bottom of the Well's", "the Forest Temple's",
  "the Fire Temple's", "the Ice Cavern's", "the Water Temple's", "the Shadow Temple's", "the Spirit Temple's",
  "the Training Ground's", "Ganon's Castle's"];

/** The temples a check may wait for, and the scenes that say each is done (host/hos_main.c oot_story_scenes). */
export const STORY_TEMPLES = ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple"];
export const TEMPLE_SCENES = ["HavePlayedEvent.Dm_Awake_Forest", "HavePlayedEvent.Dm_Awake_Fire", "HavePlayedEvent.Dm_Awake_Water",
  "HavePlayedEvent.Dm_Awake_Shadow", "HavePlayedEvent.Dm_Awake_Spirit"];

/** What the logic reads: how many of an item Link has, and how many of a dungeon's key checks are done of all. */
export interface Have {
  count(item: string): number;
  keys(dungeon: string, boss: boolean): { got: number; all: number };
}

/** One way of a rule: held, or what it lacks, by name. */
export function wayHeld(way: string, have: Have): { held: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const word of way.split(",")) {
    if (!word || word === "-") continue;
    const key = /^([KB])(\d+)$/.exec(word);
    if (key) {
      const n = Number(key[2]), boss = key[1] === "B", d = KEY_DUNGEONS[n];
      const k = d ? have.keys(d, boss) : { got: 0, all: 1 };
      if (k.all > 0 && k.got >= k.all) continue;
      if (!d || k.all === 0) continue;   // (no check gives it in this seed: nothing to wait for, as the menu's)
      missing.push(`${KEY_NAMES[n]} ${boss ? "Boss Key" : `small keys (${k.got} of ${k.all})`}`);
      continue;
    }
    const tokens = /^T(\d+)$/.exec(word);
    if (tokens) {
      const want = Number(tokens[1]);
      if (have.count(TOKEN_ITEM) >= want) continue;
      missing.push(`${want} Gold Skulltula tokens`);
      continue;
    }
    const item = LOGIC[word];
    if (item && item.items.some((i) => have.count(i) > 0)) continue;
    missing.push(item ? item.name : "an item this page does not know");
  }
  return { held: missing.length === 0, missing };
}

/** The nearest ways' lacks in words: one way, its items; ways of one item each, "one of A, B or C"; else "; or ". */
export function missingWords(ways: readonly string[]): string {
  const each = [...new Set(ways)];
  if (each.length === 0) return "";
  if (each.length === 1) return each[0];
  if (each.some((w) => w.includes(","))) return each.join("; or ");
  const most = 6, shown = each.length > most + 1 ? most : each.length;
  let words = "";
  for (let i = 0; i < shown; i++) words += (i === 0 ? "" : i + 1 === each.length ? " or " : ", ") + each[i];
  if (shown < each.length) words += ` or ${each.length - shown} others`;
  return "one of " + words;
}

/** The temples of `wait` not done, in words ("the Forest, Fire and Water Temples"); "" none. */
export function afterWords(wait: readonly string[], done: ReadonlySet<string>): string {
  const left = STORY_TEMPLES.filter((t) => wait.includes(t) && !done.has(t)).map((t) => t.replace("Temple", ""));
  if (left.length === 0) return "";
  const list = left.length === 1 ? left[0] : left.slice(0, -1).join(", ") + " and " + left[left.length - 1];
  return `the ${list} ${left.length === 1 ? "Temple" : "Temples"}`;
}

/** What a check not in logic is waiting for: `words` the nearest ways' lacks; `has` what every way asks for that Link
 *  holds already (so the words, only the lacks, are not read as the whole rule: the owner, 2026-12-12, of Darunia) */
export type Logic = { state: "in" | "after" | "out" | "unknown"; words: string; has?: string[] };

/** A word of a rule in the player's words ("Fairy Slingshot", "10 Gold Skulltula tokens", "the Fire Temple's Boss Key") */
export function wordName(word: string): string {
  const key = /^([KB])(\d+)$/.exec(word);
  if (key) return `${KEY_NAMES[Number(key[2])] ?? "a dungeon's"} ${key[1] === "B" ? "Boss Key" : "small keys"}`;
  const tokens = /^T(\d+)$/.exec(word);
  if (tokens) return `${tokens[1]} Gold Skulltula tokens`;
  return LOGIC[word]?.name ?? "an item this page does not know";
}

/** The words every way of a rule has ("" and "-" none) */
export function commonWords(rule: string): string[] {
  const ways = rule.split("/").map((w) => w.split(",").filter((x) => x && x !== "-"));
  return ways.length ? ways[0].filter((x) => ways.every((w) => w.includes(x))) : [];
}

/** The songs a gift's giver must hear (the seed maker's SONG_GIFTS and its GIFTS' names, data/tables.json;
 *  test/sweep.test.ts holds them equal), by the gift's key. The seed's rule names only what the randomizer moves: with the songs and the Ocarina where
 *  they always are, Darunia's rule was "Fairy Slingshot and Bomb Bag or Zelda's Letter", and the tracker said he was in
 *  logic with no song (the owner, 2026-12-12). The Tracker asks for them too, and an ocarina to play them. */
export const SONG_GIFTS: Readonly<Record<string, { name: string; folder: string; songs: readonly string[] }>> = {
  darunia: { name: "Darunia's gift", folder: "GoronCity", songs: ["SR", "ZL"] },
  skull_kid_song: { name: "the Skull Kid: Saria's Song", folder: "LostWood", songs: ["SR"] },
  archery_heart: { name: "horseback archery: 1000 points", folder: "GerudoFortress", songs: ["EP"] },
  archery_quiver: { name: "horseback archery: 1500 points", folder: "GerudoFortress", songs: ["EP"] },
  fairy_din: { name: "the Great Fairy of Death Mountain Trail", folder: "DeathMountainTrail", songs: ["ZL"] },
  fairy_farore: { name: "the Great Fairy of Zora's Fountain", folder: "ZoraFountain", songs: ["ZL"] },
  fairy_nayru: { name: "the Great Fairy of the Desert Colossus", folder: "DesertColossus", songs: ["ZL"] },
  fairy_power: { name: "the Great Fairy of Hyrule Castle", folder: "HyruleCastle", songs: ["ZL"] },
  fairy_wisdom: { name: "the Great Fairy of Death Mountain Crater", folder: "DeathMountainCrater", songs: ["ZL"] },
  fairy_courage: { name: "the Great Fairy outside Ganon's Castle", folder: "GanonCastle", songs: ["ZL"] },
};
/** A gift's songs by its check's folder and name as checks.txt words them (its first letter may be a capital) */
const SONGS_AT = new Map(Object.values(SONG_GIFTS).map((g) => [`${g.folder}|${g.name.toLowerCase()}`, g.songs]));
export const songsOf = (folder: string, name: string): readonly string[] | undefined => SONGS_AT.get(`${folder}|${name.toLowerCase()}`);
/** A check's rule with what its giver must hear: each way given the gift's songs and an ocarina it lacks */
export function withSongs(rule: string, songs: readonly string[] | undefined): string {
  if (!songs?.length || !rule || rule.startsWith("?")) return rule;
  const need = ["FO", ...songs];
  return rule.split("/").map((way) => {
    const words = way.split(",").filter((x) => x && x !== "-");
    for (const n of need) if (!words.includes(n)) words.push(n);
    return words.join(",");
  }).join("/");
}

/** Group related missing items for readability only. The same items can
 *  also be required by the room itself or by a shuffled entrance. */
export const PARTS: readonly { label: string; sign: readonly string[]; codes: readonly string[] }[] = [
  { label: "desert route", sign: ["LT", "HB", "LS"], codes: ["LT", "HB", "LS", "HS"] },
  { label: "stone dungeons", sign: ["SL", "BB", "BM"], codes: ["KS", "SL", "BB", "BM", "RL"] },
];
/** A way's words and parts, kept (the same few hundred ways asked again each time what is held changes) */
const WAY_SPLIT = new Map<string, { words: string[]; parts: (typeof PARTS)[number][] }>();
function wayParts(way: string, have: Have): { missing: string[]; text: () => string; about: boolean } {
  let split = WAY_SPLIT.get(way);
  if (!split) {
    const ws = way.split(",").filter((w) => w && w !== "-");
    split = { words: ws, parts: PARTS.filter((p) => p.sign.every((x) => ws.includes(x))) };
    WAY_SPLIT.set(way, split);
  }
  const { words, parts } = split;
  // (a way held whole is held, parts or none: the common case, one wayHeld; the words made only for the nearest ways)
  const whole = wayHeld(way, have).missing;
  if (!parts.length || !whole.length) return { missing: whole, text: () => whole.join(", "), about: false };
  // Groups only explain the rule. An item may be needed inside a room
  // even when a different route reaches its door. The maker lists alternatives.
  const text = (): string => {
    const inPart = (w: string): (typeof PARTS)[number] | undefined => parts.find((p) => p.codes.includes(w));
    const plain = wayHeld(words.filter((w) => !inPart(w)).join(","), have).missing;
    const groups = parts.map((p) => ({ p, miss: wayHeld(words.filter((w) => inPart(w) === p).join(","), have).missing })).filter((g) => g.miss.length);
    return [plain.join(", "), ...groups.map((g) => `${g.p.label}: ${g.miss.join(", ")}`)].filter(Boolean).join("; ");
  };
  return { missing: whole, text, about: true };
}

/** Whether a check can be got now: "in" logic, "after" (held, but the story holds it back), "out" (with what it
 *  lacks), "unknown" (its rule not known). */
export function inLogic(rule: string | undefined, after: readonly string[] | undefined, have: Have,
                        templesDone: ReadonlySet<string>, folder?: string, id?: string, nocturnePlayed?: boolean | null): Logic {
  if (!rule || rule.startsWith("?")) return { state: "unknown", words: "" };
  // Bug 131. The normal and rainy adult maps have distinct windmill chests.
  // A shuffled Nocturne in the pouch says nothing about which map is present.
  if (folder === "KakarikoVillage" && nocturnePlayed != null) {
    const cleared = templesDone.has("ShadowTemple");
    const rain = nocturnePlayed && !cleared;
    if (id === "b588e3f93990af69" && !rain) return { state: "out", words: cleared
      ? "The rain ended when the Shadow Temple was cleared" : "Only in the rain after the Nocturne scene" };
    if (id === "a58e4896b72a2f2a" && rain) return { state: "out", words: "Returns after the Shadow Temple is cleared" };
  }
  let best = -1;
  let nearest: string[] = [];
  let nearWays: (() => string)[] = [];
  let about = false;
  for (const way of rule.split("/")) {
    const w = wayParts(way, have);
    if (w.missing.length === 0) {
      const waits = afterWords(after ?? [], templesDone);
      return waits ? { state: "after", words: `In logic after ${waits}` } : { state: "in", words: "In logic" };
    }
    const n = w.missing.length;
    if (best < 0 || n < best) { best = n; nearest = []; nearWays = []; about = false; }
    if (n === best) { nearest.push(w.missing.join(", ")); nearWays.push(w.text); about = about || w.about; }
  }
  const texts = nearWays.map((t) => t());
  const has = commonWords(rule).filter((w) => wayHeld(w, have).held).map(wordName);
  const extra = has.length ? { has } : {};
  // (one nearest way: said by its parts; more: what every nearest way lacks said once, before the choice: "Fairy
  //  Slingshot, an ocarina, and one of Bomb Bag or Zelda's Letter", not each way whole)
  if (new Set(texts).size === 1) return { state: "out", words: `Still asked for${about ? " (about)" : ""}: ${texts[0]}`, ...extra };
  const parts = [...new Set(nearest)].map((x) => x.split(", "));
  const shared = parts.length > 1 ? parts[0].filter((x) => parts.every((p) => p.includes(x))) : [];
  const words = shared.length
    ? `${shared.join(", ")}, and ${missingWords(parts.map((p) => p.filter((x) => !shared.includes(x)).join(", ")))}`
    : missingWords(nearest);
  return { state: "out", words: `Still asked for${about ? " (about)" : ""}: ${words}`, ...extra };
}
