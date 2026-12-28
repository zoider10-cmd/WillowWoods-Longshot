// Lines of the game's own that a seed makes untrue, changed only in a seed that does (as talon.ts, which keeps its own
// part of the plan): the entry reads the game's line with its tags (start 1), the plan keeps the line made (`lw`), the
// content module declares one texts patch an archive and file (start 2), and the entry reads them back. Pure. No game
// text here: the words are ours, or taken from the player's own game when the seed is made.

import { asciiOf, fromAscii } from "./texts.ts";
import { TALON_LANGS, talonLine } from "./talon.ts";
import { type KeysPlan, plainOf } from "./keys.ts";
import { familyOf } from "./families.ts";
import { LETTER } from "./bottles.ts";

/** [archive, message file, label, the line as declared (ASCII, texts.ts asciiOf)] */
export type LinePlan = readonly (readonly [string, string, string, string])[];
export interface WithLines { readonly lw?: LinePlan }
type Read = (file: string, language: string, label: string) => Promise<string | null>;

const linesOf = (plan: object): LinePlan => (plan as WithLines).lw ?? [];

// ---- the Castle Town Potion Shop keeper (bug 592) ----

export const POTION_TEXT = "EventFlowMsg/Npc_Hylia_020_Shop_Child.msbt";
const POTION_GIFT = "potion_bottle", POTION_OWN = "Item_Bottle";
/** What he asks before his gift, the first time and after a refusal: the two lines heard that promise the bottle. (The
 *  errand itself is passed over, tools/make_fixes.py potion_errand, so his lines of its middle are never heard.) */
export const POTION_LINES: readonly (readonly [string, string])[] = [
  ["Talk_110", "You there, what splendid timing!\nHelp me with this dreadful bug,\nand I have a gift for you."],
  ["Talk_113", "Please, help me with this bug!\nMy gift is still yours if you do."],
];

/** His lines in the two English archives, where his gift is another item than the bottle; both of an archive or none. */
export async function withPotionWords<P extends object>(plan: P, gifts: ReadonlyMap<string, string>,
    archives: ReadonlyMap<string, string>, read: Read): Promise<{ plan: P & WithLines; why: string[] }> {
  const gift = gifts.get(POTION_GIFT);
  if (gift === undefined || gift === POTION_OWN) return { plan, why: [] };
  const words = new Map(POTION_LINES);
  return withLines(plan, TALON_LANGS, archives, POTION_TEXT, POTION_LINES.map(([label]) => [label, label]), read,
    (label, line) => talonLine(line, words.get(label)!));
}

// ---- the first Gold Skulltula token (bug 590) ----

export const POUCH_TEXT = "ActorMsg/PouchContent.msbt";
export const TOKEN = "Item_Token_Gold";
export const TOKEN_FIRST = `${TOKEN}_GetMessage`, TOKEN_LATER = `${TOKEN}_SecondGetCaption`;

/** The first sentence of the later tokens' line, with its tags: what the game says of a token without a fight. */
export function firstSentence(tagged: string): string {
  const m = /^(?:\{\{|\}\}|\{[^}]*\}|[^{}!！])+[!！]/.exec(tagged);
  if (!m) throw new Error("no first sentence");
  return m[0];
}

/** The first token's line, in every language, where the seed places tokens: the text is one for every source, so a
 *  token from a Gold Skulltula says it too. `items`: the plan's item names. */
export async function withTokenWords<P extends object>(plan: P, items: readonly string[], languages: readonly string[],
    archives: ReadonlyMap<string, string>, read: Read): Promise<{ plan: P & WithLines; why: string[] }> {
  if (!items.includes(TOKEN)) return { plan, why: [] };
  return withLines(plan, languages, archives, POUCH_TEXT, [[TOKEN_FIRST, TOKEN_LATER]], read, (_, line) => firstSentence(line));
}

// ---- a dungeon's item found outside its dungeon (bug 623) ----

/** The game's own dungeon items whose second line names the place Link stands in: a small key's "doors in this area",
 *  a map's "map of the area", a compass's "in this dungeon". (The Boss Key's names no place: it stays the game's.) */
export const KEY_SAID: readonly string[] = ["Item_Dungeon_SmallKey", "Item_Dungeon_Map", "Item_Dungeon_Compass"];
/** The spots that hand a dungeon's item over by the game's own scene of the plain item (keys.ts: a chest, a gift, a
 *  shop's shelf); a pick-up of ours has its own words (loosewords.ts). */
const KEY_SCENES: readonly string[] = ["c", "g", "h"];

/** The kinds of dungeon item (KEY_SAID's order) a seed's own-scene spots hold: those whose second line it makes untrue. */
export function keyKinds(plan: object): string[] {
  const held = new Set(((plan as { dk?: KeysPlan | null }).dk?.n ?? []).filter(([, , k]) => KEY_SCENES.includes(k)).map(([, named]) => plainOf(named)));
  return KEY_SAID.filter((item) => held.has(item));
}

/** Their second line, in every language, where the seed has dungeon items Anywhere: the item's own name as the game
 *  says it ("Small Key"), no sentence of ours. The line is one for every chest of the seed, so it can name no dungeon:
 *  the notice does ("You got a small key of the Bottom of the Well!", keyplay.ts). Longshot fills a missing second line
 *  with the name the same way (loosewords.ts). */
export async function withKeyWords<P extends object>(plan: P, languages: readonly string[],
    archives: ReadonlyMap<string, string>, read: Read): Promise<{ plan: P & WithLines; why: string[] }> {
  const kinds = keyKinds(plan);
  if (!kinds.length) return { plan, why: [] };
  return withLines(plan, languages, archives, POUCH_TEXT, kinds.map((item) => [`${item}_GetCaption`, `${item}_Name`]), read, (_, line) => line);
}

// ---- what a chest says of the first stick or nut bag, and of the Hookshot (owner approved 2026-12-26, words 14 and 33) ----

const HOOK = "Item_Hookshot", BAGS = [["Item_DekuStick", "Item_StickBag_Small", "You got Deku Sticks!"], ["Item_DekuNut", "Item_NutBag_Small", "You got Deku Nuts!"]] as const;
/** Where a seed holds what: in a chest; at any other place no person gives it at (a shelf, a pick-up, the pedestal); given
 *  by a person. */
export interface FoundAt { readonly chests: readonly string[]; readonly places: readonly string[]; readonly given: readonly string[]; readonly progressive: boolean }

/** A chest that gives the first bag gives one stick or nut, which brings it (ammo.ts chestAmmo), and its window said "You
 *  got a Deku stick!" of a bag filled whole. The Hookshot's window says it was given, as Dampé's ghost gives it: so it does
 *  still in a seed where a person may (with Progressive items: gives any of its family), for one sentence serves every source.
 *  The bottle with Ruto's Letter was "a bottle" (bug 1252, words approved 2026-12-26): true at the lake as well.
 *  Our words, in the English archives alone, as Talon's. */
export async function withFoundWords<P extends object>(plan: P, at: FoundAt, archives: ReadonlyMap<string, string>, read: Read): Promise<{ plan: P & WithLines; why: string[] }> {
  const holds = (items: readonly string[], first: string): boolean => items.some((i) => i === first || (at.progressive && familyOf(i) >= 0 && familyOf(i) === familyOf(first)));
  const words = new Map<string, string>();
  for (const [ammo, bag, said] of BAGS) if (holds(at.chests, bag)) words.set(`${ammo}_GetMessage`, said);
  if ((holds(at.chests, HOOK) || holds(at.places, HOOK)) && !holds(at.given, HOOK)) words.set(`${HOOK}_GetMessage`, "You got the Hookshot!");
  if (at.chests.includes(LETTER) || at.places.includes(LETTER)) words.set(`${LETTER}_GetMessage`, "You got Ruto's Letter!");
  if (!words.size) return { plan, why: [] };
  return withLines(plan, TALON_LANGS, archives, POUCH_TEXT, [...words.keys()].map((label) => [label, label]), read, (label, line) => talonLine(line, words.get(label)!));
}

/** What a making of the seed kept: `kept`, the hints' declarations in it (-1: the making cannot be stored at all), and
 *  `whole`, whether everything asked for fitted. */
export interface Making<R> { readonly made: R; readonly kept: number; readonly whole: boolean }

/** The seed made with its keys' lines, or without them where that keeps MORE hints: the lines matter less than the hints
 *  (a seed near Longshot's cap on declarations or the stored plan's size; the keys' second line then stays the game's,
 *  and the notice still names the dungeon). A making not whole is tried again without the lines, and the second is used
 *  only where it keeps more: a house list too big either way costs the seed no keys' lines. A seed with no keys' lines
 *  (`keyed === plain`) is made once, as before them. */
export async function keyLinesLast<P extends object, R>(keyed: P, plain: P, attempt: (base: P) => Promise<Making<R>>,
    say: (text: string) => void): Promise<{ made: R; base: P }> {
  const first = await attempt(keyed);
  if (first.whole || keyed === plain) return { made: first.made, base: keyed };
  const second = await attempt(plain);
  if (second.kept > first.kept) {
    say("words: the seed keeps more without the dungeon items' lines: made without them (their second line stays the game's)");
    return { made: second.made, base: plain };
  }
  say("words: the seed keeps no more without the dungeon items' lines: they are kept");
  return { made: first.made, base: keyed };
}

// ---- all three ----

/** Adds each language's lines ([the label set, the label read]) to the plan; a language with a line not read or not
 *  made keeps the game's, and `why` says so. */
async function withLines<P extends object>(plan: P, languages: readonly string[], archives: ReadonlyMap<string, string>,
    file: string, labels: readonly (readonly [string, string])[], read: Read,
    make: (label: string, line: string) => string): Promise<{ plan: P & WithLines; why: string[] }> {
  const lw = [...linesOf(plan)], why: string[] = [], before = lw.length;
  for (const language of languages) {
    const archive = archives.get(language);
    if (!archive) { why.push(`${language}: no archive`); continue; }
    const lines: [string, string, string, string][] = [];
    for (const [label, from] of labels) {
      try {
        const line = await read(file, language, from);
        if (line === null) throw new Error("not read");
        lines.push([archive, file, label, asciiOf(make(label, line))]);
      } catch (e) {
        why.push(`${language} ${from}: ${e instanceof Error ? e.message : String(e)}`);
        break;
      }
    }
    if (lines.length === labels.length) lw.push(...lines);
  }
  return { plan: lw.length > before ? { ...plan, lw } : plan, why };
}

/** The content module's patches: one an archive and file. */
export function linePatches(plan: object) {
  const by = new Map<string, { target: string; description: string; file: string; texts: { op: "set"; label: string; text: string }[] }>();
  for (const [target, file, label, text] of linesOf(plan)) {
    const key = `${target}|${file}`;
    if (!by.has(key)) by.set(key, { target, description: "Willow Woods: words that fit the seed's items", file, texts: [] });
    by.get(key)!.texts.push({ op: "set", label, text: fromAscii(text) });
  }
  return [...by.values()];
}

/** After the restart: [language, file, label, want] to read back. */
export function lineWants(plan: object): [string, string, string, string][] {
  return linesOf(plan).map(([archive, file, label, text]) => [archive.replace(/^Mals\/([A-Za-z]+)\..*$/, "$1"), file, label, fromAscii(text)]);
}
