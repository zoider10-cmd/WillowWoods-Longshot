// Our own words for the seed maker's word constants that were the game's message text (12-19).
//
// tools/make_local.ts writes every constant of the frozen rando_seed.py into data/tables.json (the export's --consts).
// A few of them hold sentences taken from the game's own messages: the dungeon items' get messages (DUNGEON_WORDS) and
// the magic meter's name, caption and get message (MAGIC_WORDS). tables.json ships with the mod, so those sentences
// must not be in it: ownWords() puts the words below in their place before tables.json is written.
//
// Nothing in the mod, the port or the hints reads these two constants: the mod writes a dungeon item's words itself
// (src/keys.ts keyWords) and leaves the magic meter's to the game. They are kept, with the seed maker's shape (the same
// labels in the same order, a missing line still missing, the same number of {} for the dungeon's name), so a later
// reader finds what it expects. Placement never reads them: makeSeed's output is the same with either words.
//
// When the frozen seed maker changes one of these constants' shape, ownWords() stops make_local with the constant's
// name: write our words for the new shape here. A NEW constant of game sentences is caught by test/ownwords.test.ts
// (every sentence-long constant in tables.json is in OWN_WORDS or in RANDO_OWN, the reviewed list of the seed maker's
// own words).

/** label -> our words, as the export encodes a Python dict ({ m: [[label, value]...] }) */
type Encoded = { m: [string, unknown][] };

export const OWN_WORDS: Readonly<Record<string, Encoded>> = {
  // {} is the dungeon's name, as the seed maker fills it ("the Forest Temple"); null: no second line
  DUNGEON_WORDS: { m: [
    ["Item_Dungeon_SmallKey", ["Small key: {}!", "One locked door of {} opens with it,\nno matter where it turned up."]],
    ["Item_Dungeon_BossKey", ["Boss key: {}!", "It opens the boss door\nof {}."]],
    ["Item_Dungeon_Map", ["Map: {}!", null]],
    ["Item_Dungeon_Compass", ["Compass: {}!", null]],
  ] },
  MAGIC_WORDS: { m: [
    ["_Name", "Magic Meter"],
    ["_Caption", "A Great Fairy's gift: a green meter that spells draw from."],
    ["_GetMessage", "Magic unlocked!"],
    ["_GetCaption", "Spells now have magic to draw on."],
  ] },
};

/** The constants whose sentences were reviewed (12-19) as the seed maker's own words, not the game's: names of items,
 *  places and checks, its hint and log wording, and Talon's replacement lines (the run-time reader takes the game's
 *  own lines from the player's files: src/talon.ts). */
export const RANDO_OWN: readonly string[] = [
  "AP_WORDS", "DUNGEON_SAY", "FROG_STORMS_NAME", "GIFTS", "GO_AGAIN", "HINT_WORDS", "HOUSE_HINT_HEAD", "KEYRING_ONE",
  "KEYRING_WORDS", "LETTER_GIFT", "LOGIC_OFF_NONE", "LOGIC_OFF_WORDS", "MAGIC_GIFTS", "MASTER_GIFT", "OCARINA_GIFT",
  "OCARINA_TIME_GIFT", "REWARDS", "RUTO_NAME", "SCRUBS", "SCRUB_WORDS", "SHOPS", "SONGS", "SUN_NAME", "TALON_LINES",
  "TRIFORCE_WORDS", "USER_RULES_MINE",
];

/** a value's shape: strings as the number of {} in them, null kept, arrays and labels as they are */
function shape(v: unknown): unknown {
  if (typeof v === "string") return `str:${(v.match(/\{\}/g) ?? []).length}`;
  if (v === null) return null;
  if (Array.isArray(v)) return v.map(shape);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, shape(x)]));
  return typeof v;
}
function labelled(e: Encoded): unknown {
  return e.m.map(([label, value]) => [label, shape(value)]);
}

/** consts (the export's encoded constants) with OWN_WORDS in place of the seed maker's. Throws, naming the constant,
 *  when one is missing or its shape is not ours. */
export function ownWords<T extends Record<string, unknown>>(consts: T): T {
  const out: Record<string, unknown> = { ...consts };
  for (const [name, ours] of Object.entries(OWN_WORDS)) {
    const theirs = consts[name] as Encoded | undefined;
    if (!theirs || !Array.isArray(theirs.m))
      throw new Error(`own_words: the seed maker's ${name} is missing or not a dict: write our words for it again (mod/src/ownwords.ts)`);
    if (JSON.stringify(labelled(theirs)) !== JSON.stringify(labelled(ours)))
      throw new Error(`own_words: the seed maker's ${name} changed its labels or lines: write our words for it again (mod/src/ownwords.ts)`);
    out[name] = ours;
  }
  return out as T;
}
