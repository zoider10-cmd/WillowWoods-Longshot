// The Tracker's logic: whether Link can get a check now with what he carries, as Willow Woods's Tracker tab says it
// (gpu/vk/vk_menu.cpp tracker_in_logic, tracker_way_held, tracker_missing_words, tracker_after_words). A check's rule is
// the seed's letters (tools/rando/rando_seed.py CHECK_CODES): its ways apart by "/", one of them enough; a way's items
// apart by ","; "-" nothing; "?" not known. "K<n>" / "B<n>" a dungeon's small keys / Boss Key (every check giving one
// done), "T<N>" N Gold Skulltula tokens.

/** A rule's letter: its name and the game's items that stand for it (a bigger bag does what the small one does). */
export const LOGIC: Record<string, { name: string; items: string[] }> = {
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

export type Logic = { state: "in" | "after" | "out" | "unknown"; words: string };

/** Whether a check can be got now: "in" logic, "after" (held, but the story holds it back), "out" (with what it
 *  lacks), "unknown" (its rule not known). */
export function inLogic(rule: string | undefined, after: readonly string[] | undefined, have: Have,
                        templesDone: ReadonlySet<string>): Logic {
  if (!rule || rule.startsWith("?")) return { state: "unknown", words: "" };
  let best = -1;
  let nearest: string[] = [];
  for (const way of rule.split("/")) {
    const w = wayHeld(way, have);
    if (w.held) {
      const waits = afterWords(after ?? [], templesDone);
      return waits ? { state: "after", words: `In logic after ${waits}` } : { state: "in", words: "In logic" };
    }
    const n = w.missing.length;
    if (best < 0 || n < best) { best = n; nearest = []; }
    if (n === best) nearest.push(w.missing.join(", "));
  }
  return { state: "out", words: `Still asked for: ${missingWords(nearest)}` };
}
