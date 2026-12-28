import { grantResolved as grant, onItsWay, startOnWay } from "./holders.ts";
// Stage B: what a lying Piece of Heart, a boss's Heart Container, Lake Hylia's Fire Arrows (the sun's shot) and Ruto's
// Letter give: the seed's item (src/drops.ts' swaps). Ported from the willow-woods mod's src/pieces.ts (Way 1), its
// words kept below; without the dungeon items' words (DUNGEON_PICKUP is not made yet). With Progressive items the item
// granted is the family's next of the seed's item (progressive.ts resolveFound), and the banner names that one.
//
// What a lying Piece of Heart, a boss's Heart Container, Lake Hylia's Fire Arrows (the sun's shot) and Ruto's Letter
// give: the seed's item. The seed leaves their actors as they are (the item itself lying there came back at each visit:
// tools/rando/rando_seed.py, before PIECE_LOOK), and shows the seed's item's model; the game still gives its own: a
// piece, a heart, the arrows, the letter. Willow Woods's game code put the seed's item in the pouch in its place
// (host/hos_main.c oot_piece_gives). Longshot 4.0 has no rule that changes a lying actor's own give (a reward is a
// placement's drop's), so it is put right after: once the check is done (items.checked) and its scene is over, what the
// game gave is taken back (a piece, a heart of most life, the arrows, the letter) and the seed's item granted, once (by
// its key). Seen 2026-12-07 in the test copy: Lon Lon Ranch's piece, the seed's Deku Sticks, gave a Piece of Heart.
// With Progressive items a family's item is progressive.ts's to give (the check's scene over and the family not moved).
// A lying piece still heals Link as it is taken (bug 4 again on Longshot): as Willow Woods's game code did (host/hos_main.c
// oot_piece_heal), for NO_HEAL seconds after it his life is not let rise over what it was before (player.set; a hit
// taken meanwhile stands, and a fairy or a potion in those seconds is taken back too).
// A heart the game made can't be taken back: PlayerStatus.MaxLife is on Longshot's deny list (no mod writes it; a
// run of 2026-12-09, items-pieces: most life 16 -> 20, "(refused)"). So a heart made too many (a boss's Heart
// Container holding another item: four pieces' worth; the fourth lying piece: the one piece that was not Link's) is owed,
// kept with the save slot ("heartDebt", in pieces), and paid with the next pieces Link holds: each is taken as soon as it
// is held, so the pieces never reach a fourth and make another heart while any is owed. By the run's end his hearts are
// right; only for a while he has one early.

import { flags, state, update } from "longshot/game";
import { keepRecord, recordOf } from "./saveseed.ts";
import { saveOfAnotherSeed } from "./saveguard.ts";
import { MOD_ID } from "./fixed.ts";
import { givable } from "./ammo.ts";
import { read } from "longshot/content";
import { checked, checksReset, held, remove } from "longshot/items";
import { notify } from "longshot/ui";
import { tellGot } from "./gotnotice.ts";
import player from "longshot/player";
import { has } from "longshot";

import { canSetMaxLife, HEART, PIECE, setMaxLife } from "./maxlife.ts";
export { PIECE };
import log from "longshot/log";
import { resolveFound } from "./progressive.ts";
import { grantCount, isNamed, keyWords } from "./keys.ts";
import { rupeeWords } from "./checks.ts";
import { PIECE_WORDS, TRIFORCE_ITEM } from "./triforce.ts";
import { UNSAID } from "./families.ts";
import { MOST } from "./hearts.ts";
import { seedChecked, seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";
import { PaidChecks } from "./paidchecks.ts";
import { roundOver, ticks } from "./playclock.ts";

// ("held": a check whose item the game adds under a name Longshot has no room for, an ocarina's held item or the Master
//  Sword's pick-up (tools/seed_to_mod.py REAL_ITEM): nothing to take back, the real item given after, when Link lacks it)
// (a gift's: "giftPiece", a gift whose game prize is a Piece of Heart and whose seed item is not: the reward rule gives
//  the seed's item, but the flow's own heart step (Dm_SY_Get::CheckHeart) still reads the game's prize's name and counts a
//  piece: one taken back, nothing granted. "giftGetsPiece", the reverse: the seed's item a piece, the game's prize not:
//  CheckHeart sees the game's prize, so the piece may not be counted: given when it was not. Both started by the Checks
//  page's tick of the gift, giftTicked below, Bombchu Bowling)
export type Own = "piece" | "container" | "sun" | "letter" | "held" | "giftPiece" | "giftGetsPiece";

/** A check whose actor gives its own item where the seed put another (tools/seed_to_mod.py OWN_GIVES). */
// (swap.words: the item whose words the banner says, when not the item's own: a dungeon item's dungeon's, placement 64)
export interface Swap { id: string; name: string; swap: { own: Own; gives: string; words?: string }; folder?: string; at?: [number, number, number] }

// Ruto's Letter at the bottom of Lake Hylia, and the lake's Fire Arrows, keep no placement flag of their own (the letter is
// IsGet.Item_Bottle_Letter): items.checked never came for them, and the letter taken there stayed the letter (the owner,
// 2026-12-08, seed 1305684517: "Took it, got letter"; their log had no "taken" line). So their item rising in the pouch
// with Link at the check's place (its map's folder, within NEAR_SPOT metres) counts as the check taken.
export const NEAR_SPOT = 15;
const BY_POUCH: Partial<Record<Own, "letter" | "fire">> = { letter: "letter", sun: "fire" };

/** The pouch-watched check taken now: a letter/sun swap whose item rose (before -> after) with Link in its folder's map
 *  and within NEAR_SPOT of it. Null: none. */
export function takenByPouch(list: readonly Swap[], before: Life, after: Life, map: string | null,
  link: { x: number; y: number; z: number } | null): Swap | null {
  if (!map || !link) return null;
  const folder = map.split("_")[0];
  for (const s of list) {
    const k = BY_POUCH[s.swap.own];
    if (!k || !s.at || s.folder !== folder) continue;
    const b = before[k], a = after[k];
    if (a === null || b === null || a <= b) continue;
    if (Math.hypot(link.x - s.at[0], link.y - s.at[1], link.z - s.at[2]) <= NEAR_SPOT) return s;
  }
  return null;
}

/** What Link has that these give: pieces of heart, most life (quarter hearts), Fire Arrows, Ruto's Letter. */
export interface Life { pieces: number | null; maxLife: number | null; fire: number | null; letter: number | null; life?: number | null }

export const FIRE = "Item_Arrow_Fire";
export const LETTER = "Item_Bottle_Letter";
const OF_POUCH = { fire: FIRE, letter: LETTER } as const;
export const DEBT_KEY = "heartDebt";
/** The checks taken and not put right yet, kept with the save: [{ id, before }]. Until 2026-12-23 they were in memory
 *  alone: saved and then left (the title, another load, a death, the game closed) before its item was asked for, such a
 *  check was done in that save and its item never given (bug 663). */
export const WAITING_KEY = "swapsWaiting";
/** The checks put right, by id (paidchecks.ts: one done in the save, and in neither list, was taken in the very moment of
 *  the save, before its note), and what Link had before the last seconds (Life): the `before` of such a check. */
export const PAID_KEY = "swapsPaid";
export const LIFE_KEY = "swapsLife";

/** The game's own item of a boss's heart; a lying piece's and a gift's is PIECE. */
const CONTAINER = "Obj_Heart_Container";
const ownHeart = (own: Own): string | null =>
  (own === "container" ? CONTAINER : own === "piece" || own === "giftPiece" || own === "giftGetsPiece" ? PIECE : null);

/** The pieces' worth of hearts won between before and after (a heart is four, however it was made); null: not known. */
function won(before: Life, after: Life): number | null {
  if (before.maxLife === null || after.maxLife === null) return null;
  const pieces = before.pieces === null || after.pieces === null ? 0 : after.pieces - before.pieces;
  return after.maxLife - before.maxLife + pieces;
}
/** `had` with one more Heart Container or Piece of Heart, as the game counts them: four pieces a heart, 20 hearts at the most. */
export function withHeart(had: Life, item: string): Life {
  let { pieces, maxLife } = had;
  if (item === PIECE && pieces !== null) pieces++;
  if (maxLife !== null && item === CONTAINER) maxLife += HEART;
  if (maxLife !== null && pieces !== null && pieces >= 4) { pieces -= 4; maxLife += HEART; }
  return { ...had, pieces, maxLife: maxLife === null ? null : Math.max(had.maxLife!, Math.min(MOST, maxLife)) };
}

/** What to put back, from what Link had before the check and has now; null while the game has given nothing yet.
 *  remove: an item to take; owe: pieces owed for a heart the game made, which no mod may take back (a boss's heart:
 *  four; the fourth piece: one, as the three Link held are in that heart).
 *  The seed's hearts from other spots meanwhile are in `before` already where they are known (heartCame). One that is not
 *  makes the sum larger, never other: the place's own is sure to come, so it is as right a moment early (bug 796). */
export function undoOf(own: Own, before: Life, after: Life): { remove?: string; owe?: number } | null {
  const up = (a: number | null, b: number | null) => a !== null && b !== null && a > b;
  if (own === "held") return {};   // (the game gave nothing Longshot keeps)
  if (own === "giftGetsPiece") return {};   // (the seed's piece: nothing to take back; putRight sees whether it counted)
  const n = won(before, after);
  if (own === "container") {
    if (n !== null && n >= HEART) return { owe: HEART };
    return before.maxLife !== null && before.maxLife >= MOST ? {} : null;   // (20 hearts already: the game's adds none)
  }
  // (held before it already: the game keeps one, so no rise is to come and what he has is his; bug 804, seen in the game)
  const kind = BY_POUCH[own];
  if (kind) return up(after[kind], before[kind]) ? { remove: OF_POUCH[kind] } : (before[kind] ?? 0) > 0 ? {} : null;
  if (!pieceCounted(before, after)) return null;
  return after.pieces ? { remove: PIECE } : { owe: 1 };   // (none held: it was the fourth, a heart made of them)
}

const numOrNull = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
/** A Life as a save's record has it (null: none). */
export function readLife(v: unknown): Life | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const b = v as Partial<Record<keyof Life, unknown>>;
  return { pieces: numOrNull(b.pieces), maxLife: numOrNull(b.maxLife), fire: numOrNull(b.fire), letter: numOrNull(b.letter), life: numOrNull(b.life) };
}

/** The checks waiting, as a save's record has them, of those the seed swaps (`known`), each once. */
export function readWaiting(v: unknown, known: (id: string) => boolean): { id: string; before: Life }[] {
  const out: { id: string; before: Life }[] = [];
  if (!Array.isArray(v)) return out;
  for (const row of v as ({ id?: unknown; before?: unknown } | null)[]) {
    const id = row?.id, before = readLife(row?.before);
    if (typeof id !== "string" || !before || !known(id) || out.some((x) => x.id === id)) continue;
    out.push({ id, before });
  }
  return out;
}

/** Whether a piece came in between before and after: the pieces rose, or a heart was made of them. A whole heart more and
 *  the same pieces is a Heart Container, not a piece. */
export function pieceCounted(before: Life, after: Life): boolean {
  if (before.pieces === null || after.pieces === null) return false;
  const n = won(before, after);
  return n === null ? after.pieces > before.pieces : n > 0 && n % HEART !== 0;
}

/** The debt in pieces kept with the slot: a whole number from 0, anything else none. */
export function readDebt(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0;
}

/** The pieces to take now: as many as are owed and held. */
export function toPay(owed: number, held: number | null): number {
  return held === null || held <= 0 || owed <= 0 ? 0 : Math.min(owed, held);
}

/** The banner's words for the seed's item (bug 229, the owner 2026-12-07: "Add a banner"): the get window still says the
 *  game's own item (its get-item line names the game's item), as Longshot 4.0 lets no mod change its words (game.textShown is
 *  Preview, off; the window's name flag is not in Longshot's list). So once the seed's item is given, a banner says
 *  what it was: the item's own "You got" words (its _GetMessage, tags and line breaks taken out), else its name. */
export function bannerWords(getMessage: string | null, name: string | null, item: string): string {
  const said = (getMessage ?? "").replace(/\{\{|\}\}|\{[^}]*\}/g, (m) => (m === "{{" ? "{" : m === "}}" ? "}" : m === "{page}" ? " " : ""))
    .replace(/\s+/g, " ").trim();
  if (said) return said;
  return `You got ${name?.trim() || item}!`;
}

const WORDS_FILE = "ActorMsg/PouchContent.msbt";
const BANNER_SECONDS = 6;

export async function banner(item: string, wordsOf?: string): Promise<void> {
  const safely = async <T>(p: () => Promise<T>): Promise<T | null> => { try { return await p(); } catch { return null; } };
  // (a dungeon item by Longshot's name has no texts of the game's: its own words, naming the dungeon, keys.ts)
  if (isNamed(item)) {
    const words = keyWords(item);
    try { tellGot(words, BANNER_SECONDS); } catch { /* (no HUD now) */ }
    log.info(`swaps: banner "${words}"`);
    return;
  }
  if (item === TRIFORCE_ITEM) {   // (an item of ours: the game has no words of the seed's name for it)
    try { tellGot(PIECE_WORDS.getMessage, BANNER_SECONDS); } catch { /* (no HUD now) */ }
    return;
  }
  // (a rupee: the game has no sentence by a chest's rupee's name, and its name alone made "You got Red Rupee!", bug 1241)
  const rupee = rupeeWords(item);
  if (rupee) {
    const words = `You got a ${rupee}!`;
    try { tellGot(words, BANNER_SECONDS); } catch { /* (no HUD now) */ }
    log.info(`swaps: banner "${words}"`);
    return;
  }
  // (a dungeon item's words name its dungeon: the seed's "<item>_<dungeon>_GetMessage", rando_seed.py DUNGEON_WORDS)
  const own = wordsOf ? await safely(() => read.text(WORDS_FILE, `${wordsOf}_GetMessage`)) : null;
  // (a tier whose words are the mod's, tierwords.ts: by the game's name of it, in the player's language, as before them)
  const words = bannerWords(own ?? (UNSAID.includes(item) ? null : await safely(() => read.text(WORDS_FILE, `${item}_GetMessage`))), await safely(() => read.actorName(item)), item);
  try { tellGot(words, BANNER_SECONDS); } catch { /* (no HUD now) */ }
  log.info(`swaps: banner "${words}"`);
}

/** What Link has now. The pieces: the pouch's count (player.state()'s heartPieces was null in Longshot 4.0, 2026-12-07). */
function lifeNow(): Life {
  const p = player.state();
  const h = (n: string) => { try { return held(n); } catch { return null; } };
  return { pieces: h(PIECE) ?? p?.heartPieces ?? null, maxLife: p?.maxLife ?? null, fire: h(FIRE), letter: h(LETTER), life: p?.life ?? null };
}

// (these in ticks, sixtieths of a second: playclock.ts. In frames they were a quarter as long at 240 a second, and the
//  snapshots reached back 1.7 s, less than a get scene's start)
const HISTORY = 40;          // (snapshots, one each EVERY ticks: about 6 s)
const EVERY = 10;
const AFTER = 45;            // (ticks in play after the scene before it is put right)
const WAIT_MAX = 60 * 90;    // (ticks of play: a check whose own item is never seen is given anyway)
export const NO_HEAL = 15;   // (seconds after a lying piece is taken that Link's life is not let rise: Willow Woods's 15)

/** The heal's guard each frame: Link's life now against the most it may be (held). `set`: the life to write back (it
 *  rose: the piece's heal); `held`: the most from now on (a hit taken lowers it, and it stands). */
export function guardLife(held: number, life: number | null): { set?: number; held: number } {
  if (life === null) return { held };
  return life > held ? { set: held, held } : { held: life };
}

let seed = "";
let swaps = new Map<string, Swap>();
let pouchWatched: Swap[] = [];
/** a look at what Link had, and the tick it was made at */
type Look = Life & { at: number };
const history: Look[] = [];
/** the seed's hearts told since the oldest look: what came, whether the mod gave it, and when */
let came: { item: string; ours: boolean; at: number }[] = [];
/** the ticks so far */
let clock = 0;
let inPlay = 0;
/** `looked`: when `before` was so (none: in an earlier play). `left`: taken in an earlier play of this save, so nothing of
 *  the game's own is still to come for it */
const waiting: { s: Swap; before: Life; at: number; looked?: number; left?: true }[] = [];
/** the save's PAID_KEY, for the checks a flag of the game's own or a load may tell of again (not the gifts) */
let paid: PaidChecks | null = null;
/** the save's LIFE_KEY */
let lifeKept: Life | null = null;
/** the last snapshot, a sixth of a second old at most as play ends: kept over the title, unlike `history` */
let lastSeen: Look | null = null;
let noHeal: { until: number; held: number; name: string; told: boolean } | null = null;
let seconds = 0;
let debt = 0;
/** Fire Arrows of the mod's own, as Longshot gives them again after a load: when they were told (ticks), and a rise seen by
 *  the sun's spot, judged two frames on: the pouch may show it before Longshot tells whose it was. */
const OWN_FIRE = 30;
let ownFireAt = -Infinity;
/** When a mod last gave him Fire Arrows or the letter (ticks): those are another spot's, and his. */
const givenAt = { fire: -Infinity, letter: -Infinity };
let sunRise: { s: Swap; frames: number } | null = null;

function loadDebt(): void {
  try { debt = readDebt(recordOf(DEBT_KEY)); } catch (e) { debt = 0; log.warn(`swaps: the heart debt not read: ${e}`); }
  if (debt) log.info(`swaps: ${debt} pieces owed for a heart given too many`);
}

function keepDebt(): void {
  try { keepRecord(DEBT_KEY, debt); } catch (e) { log.warn(`swaps: the heart debt not kept: ${e}`); }
}

function keepWaiting(): void {
  try { keepRecord(WAITING_KEY, waiting.map((w) => ({ id: w.s.id, before: { ...w.before } }))); }
  catch (e) { log.warn(`swaps: the checks not put right yet not kept: ${e}`); }
}
/** The save's own checks still to be put right, taken up again: after a load (`left`), and at the mod's start. */
function loadWaiting(left: boolean): void {
  waiting.length = 0;
  let kept: { id: string; before: Life }[] = [];
  try { kept = readWaiting(recordOf(WAITING_KEY), (id) => swaps.has(id)); } catch (e) { log.warn(`swaps: the checks not put right yet not read: ${e}`); }
  for (const { id, before } of kept) {
    waiting.push({ s: swaps.get(id)!, before, at: clock, ...(left ? { left: true as const } : {}) });
    log.info(`swaps: ${swaps.get(id)!.name}: taken in this save and not put right yet: taken up again`);
  }
  try { lifeKept = readLife(recordOf(LIFE_KEY)); } catch { lifeKept = null; }
}
/** What Link had before the last seconds, kept when it moves (not his life, which moves all the time): a check taken in
 *  the very moment of a save is seen only at that save's load, and this is what he had before it. */
function keepLife(): void {
  const was = history[0];
  if (!was || waiting.length || !paid?.follows || !paid.judged) return;
  if (lifeKept && lifeKept.pieces === was.pieces && lifeKept.maxLife === was.maxLife && lifeKept.fire === was.fire && lifeKept.letter === was.letter) return;
  lifeKept = readLife(was);
  try { keepRecord(LIFE_KEY, { ...lifeKept }); } catch (e) { log.warn(`swaps: what Link had not kept: ${e}`); }
}

/** Whether a heart told of is the seed's from another spot and not in the look made at `looked` yet. One the game gave may
 *  be the place's own, or another place's that is taken back in a moment; one told within EVERY of the look may be in it.
 *  Neither is counted: undoOf is right without, for a place whose own heart is sure to come. */
const elsewhere = (c: { ours: boolean; at: number }, looked: number): boolean => c.ours && c.at - looked > EVERY;

/** A Heart Container or a Piece of Heart reached Link. What the seed gave him at another spot is his: it goes into the
 *  `before` of every heart's place still waiting, kept with it, so it is not taken for the place's own (nor is it after a
 *  load, where nothing of the game's own is still to come). Put right a moment later then: most life follows its item. */
function heartCame(e: { item: string; count: number; mod: string | null; currentSave?: boolean }): void {
  if ((e.item !== CONTAINER && e.item !== PIECE) || e.currentSave === false) return;
  const oldest = (history[0] ?? lastSeen)?.at ?? clock;
  came = came.filter((c) => c.at >= oldest);
  let moved = false;
  for (let k = 0; k < Math.max(1, e.count); k++) {
    const c = { item: e.item, ours: !!e.mod, at: clock };
    came.push(c);
    for (const w of waiting) {
      if (!ownHeart(w.s.swap.own) || !elsewhere(c, w.looked ?? -Infinity)) continue;
      w.before = withHeart(w.before, c.item);
      w.at = clock;
      moved = true;
    }
  }
  if (moved) keepWaiting();
}

/** `before` with the Fire Arrows or the letter a mod gave him since the look made at `looked` (one told within EVERY of it may
 *  be in it already: one is the most he has), so they are not taken back for the sun's or the letter's own. */
function withGiven(own: Own, before: Life, looked: number): Life {
  const kind = BY_POUCH[own];
  return kind && before[kind] === 0 && givenAt[kind] >= looked - EVERY ? { ...before, [kind]: 1 } : before;
}
function pouchCame(e: { item: string; count: number; mod: string | null; currentSave?: boolean }): void {
  const kind = e.item === FIRE ? "fire" : e.item === LETTER ? "letter" : null;
  if (!kind || !e.mod || e.count <= 0 || e.currentSave === false) return;
  givenAt[kind] = clock;
  let moved = false;
  for (const w of waiting) {
    const b = withGiven(w.s.swap.own, w.before, clock);
    if (b !== w.before) { w.before = b; moved = true; }
  }
  if (moved) keepWaiting();
}

/** Takes the pieces owed that Link holds now (in play only: a remove is taken there). */
function payDebt(): void {
  let have: number | null = null;
  try { have = held(PIECE); } catch { have = null; }
  const n = toPay(debt, have);
  if (!n) return;
  let paid = 0;
  for (let i = 0; i < n; i++) { if (remove(PIECE)) paid++; else break; }
  if (!paid) return;
  history.length = 0;   // (the snapshots counted the pieces just taken: a piece taken next would seem no rise; review F1)
  debt -= paid;
  keepDebt();
  log.info(`swaps: ${paid} pieces taken for the heart given too many (${debt} still owed)`);
  try { notify("This Piece of Heart pays for a heart you got early.", { key: "way2-heart-debt", seconds: BANNER_SECONDS }); } catch { /* (no HUD now) */ }
}

/** What was seen in the save before (its snapshots, the heal's guard): another save loaded, or the title, has none of it
 *  (the review of 2026-12-11, finding 6: the other save's pouch was taken for this one's before). */
function forget(): void {
  history.length = 0;
  came = [];
  noHeal = null;
  sunRise = null;
  givenAt.fire = givenAt.letter = -Infinity;
}

/** Whether a heart's place told of now was not seen being taken: Link is in another dungeon or area than it, or (paidchecks.ts
 *  toldByLoad) a slot's save with no list of what was put right was loaded within SETTLE (the sun's and the letter's: any
 *  slot's save, as a list from before 2026-12-24 has neither). It may be a load's telling (a later
 *  save loaded from the pause menu tells every boss done in it) or a take told late. */
function notSeen(s: Swap, map: string | undefined): boolean {
  const pouch = !!BY_POUCH[s.swap.own];
  if (s.swap.own !== "container" && s.swap.own !== "piece" && !pouch) return false;
  return (!!map && !!s.folder && map.split("_")[0] !== s.folder) || (pouch ? !!paid?.justLoaded : !!paid?.toldByLoad(s.id));
}
/** What Link had before a check not seen being taken: not known, so no heart, piece or debt is taken for it. Its item is
 *  asked for all the same: Longshot's key gives none twice. At worst he keeps a heart too many; none is ever lost. */
const UNKNOWN: Life = { pieces: null, maxLife: null, fire: null, letter: null };
function payUnseen(s: Swap): void { waiting.push({ s, before: { ...UNKNOWN }, at: clock, left: true }); keepWaiting(); }

/** `heldBack`: told only now that the save's records are back after a standstill, or given up (seedplay.ts). `seen`: its
 *  item was seen coming into the pouch at the place. */
function onChecked(e: { id: string; map?: string }, heldBack = false, seen = false): void {
  if (saveOfAnotherSeed()) return;   // (a save of another seed not held yet: nothing of this seed is given to it. saveguard.ts)
  const s = swaps.get(e.id);
  if (!s || waiting.some((w) => w.s.id === s.id)) return;
  // (put right in this save already: a later save loaded from the pause menu has Longshot tell every place it has done and
  //  the play before had not (its items.md, "Checks"). Waited for again, a heart won meanwhile would be taken back)
  // (the sun and the letter are taken once a save, so one put right is never waited for again, however late it is told:
  //  after every load it was, and Fire Arrows found in those 90 s were taken back for it; bug 804)
  if (paid?.retold(s.id) || (BY_POUCH[s.swap.own] && paid?.isPaid(s.id))) return;
  if (!seen && notSeen(s, e.map)) {
    log.info(`swaps: ${s.name}: done in the save loaded, or taken a moment ago: ${BY_POUCH[s.swap.own] ? "nothing" : "no heart"} is taken back`);
    payUnseen(s);
    return;
  }
  // (the oldest of the last seconds: what Link had before the actor was taken, whatever the order of the events)
  // (held back, `history` is forgotten and the game's own heart is in what he has now. The save's LIFE_KEY is there only
  //  if its records are, as a new game's has none yet: then it is the very game whose play ended with `lastSeen`; bug 738)
  const look = history.length ? history[0] : (heldBack && lifeKept && lastSeen) || { ...lifeNow(), at: clock };
  let before = readLife(look)!;
  if (ownHeart(s.swap.own)) for (const c of came) if (elsewhere(c, look.at)) before = withHeart(before, c.item);
  before = withGiven(s.swap.own, before, look.at);
  waiting.push({ s, before, at: clock, looked: look.at });
  keepWaiting();
  if (s.swap.own === "piece" || s.swap.own === "giftPiece") {   // (the life it had a moment before: the last snapshot, a sixth of a second at most)
    const last = history.length ? history[history.length - 1] : lifeNow();
    if (last.life !== null && last.life !== undefined) noHeal = { until: seconds + NO_HEAL, held: last.life, name: s.name, told: false };
  }
  log.info(`swaps: ${s.name} taken: it gives ${s.swap.gives}, not the game's own (${s.swap.own})`);
}

function putRight(w: { s: Swap; before: Life; left?: true }, last: boolean): boolean {
  const after = lifeNow();
  const undo = undoOf(w.s.swap.own, w.before, after);
  // (a gift's piece is decided once, at the first put-right in play after the scene: CheckHeart counts the flow's piece
  //  right after the add, so it is in by then; waiting longer could take a piece the player earned honestly meanwhile,
  //  as a seed Heart Container there, most life +8, matches neither case: the cold check's must-fix 8)
  if (!undo && !last && w.s.swap.own !== "giftPiece") return false;   // (the game's own not in yet: wait)
  const done: string[] = [];
  try {
    if (undo?.remove) done.push(`${undo.remove} taken back${remove(undo.remove) ? "" : " (the game refused)"}`);
    // (a Heart Container's heart taken back where the runtime sets most life; the fourth piece's heart stays owed, as
    //  three pieces would have to be given back with it. Put right after the scene, in play: #3656's author saw the
    //  gauge a heart short for a moment on quick changes)
    if (undo?.owe === HEART && w.s.swap.own === "container" && canSetMaxLife() && after.maxLife !== null && setMaxLife(after.maxLife - HEART)) {
      done.push(`most life ${after.maxLife} -> ${after.maxLife - HEART} set back`);
    } else if (undo?.owe) {
      debt += undo.owe;
      keepDebt();
      done.push(`most life ${w.before.maxLife} -> ${after.maxLife} stands (no mod may lower it): ${undo.owe} pieces owed, ${debt} in all`);
    }
  } catch (e) { log.warn(`swaps: ${w.s.name}: ${e}`); }
  let has = 0;
  try { has = w.s.swap.own === "held" ? held(w.s.swap.gives) ?? 0 : 0; } catch { has = 0; }
  const counted = pieceCounted(w.before, after);
  if (w.s.swap.own === "giftPiece") done.push(`${w.s.swap.gives} given by the gift's rule: nothing granted${undo ? "" : " (no piece seen counted: none taken)"}`);
  else if (w.s.swap.own === "giftGetsPiece" && counted) done.push(`the gift's piece counted (pieces ${w.before.pieces} -> ${after.pieces}, most life ${w.before.maxLife} -> ${after.maxLife})`);
  else if (w.s.swap.own === "giftGetsPiece" && after.pieces !== null && after.pieces >= 4 && canSetMaxLife() && after.maxLife !== null) {
    // (the four pieces made a heart, as the game would: most life raised by the mod, the four taken)
    //  (most life first: if the runtime refuses it, no piece is taken)
    if (setMaxLife(after.maxLife + HEART)) {
      let taken = 0;
      for (let k = 0; k < 4; k++) { try { if (remove(PIECE)) taken++; else break; } catch { break; } }
      done.push(`the gift's piece made a fourth: a heart (most life ${after.maxLife} -> ${after.maxLife + HEART}, ${taken} of 4 pieces taken)`);
    } else done.push(`the gift's piece made a fourth that is no heart (pieces ${after.pieces}): most life not raised (refused)`);
  }
  else if (w.s.swap.own === "giftGetsPiece" && after.pieces !== null && after.pieces >= 4) done.push(`the gift's piece made a fourth that is no heart (pieces ${after.pieces}): left, no mod may raise most life`);
  else if (has > 0) done.push(`${w.s.swap.gives} held already: nothing given`);
  else {
    // (Progressive items: the family's next of the seed's item, progressive.ts; the banner names what was given)
    //  (ammunition Link has no bag for: a blue rupee, ammo.ts givable)
    const found = resolveFound(w.s.swap.gives, w.left ? "proxy" : undefined), give = found && givable(found);
    if (!give) done.push(`${w.s.swap.gives}: nothing more of its family to give`);
    else {
      // (a dungeon item by Longshot's name counts for its own dungeon; a key ring is all its keys at once: keys.ts)
      const options = { key: `swap:${seed}:${w.s.id}`, ...(grantCount(give) > 1 ? { count: grantCount(give) } : {}) };
      void onItsWay(give, options, grant(give, options))
        .then((r) => { log.info(`swaps: ${give} for ${w.s.name}: ${r}`); if (r === "given") return banner(give, give === w.s.swap.gives ? w.s.swap.words : undefined); },
          (e) => log.warn(`swaps: ${give} not granted: ${e}`));
      done.push(`${give} requested${give === w.s.swap.gives ? "" : ` (the seed's ${w.s.swap.gives}: ${give === found ? "its family's next" : "no bag for it"})`}`);
    }
  }
  log.info(`swaps: ${w.s.name}: ${undo ? "" : "the game's own never seen; "}${done.join(", ")}`);
  return true;
}

/** A check of the pouch's (BY_POUCH) is taken: its item rose with Link there. */
function cameThere(s: Swap): void {
  log.info(`swaps: ${s.name}: its item came into the pouch there (no placement flag of its own)`);
  onChecked({ id: s.id }, false, true);
}

function step(f: { dt: number }): void {
  const t = ticks(f?.dt), was = clock;
  clock += t;
  seconds += f?.dt ?? 1 / 60;
  let mode: string | null = null;
  let loading = false;
  try { const st = state(); mode = st.mode; loading = st.loading; } catch { mode = null; }
  inPlay = mode === "play" ? inPlay + t : 0;
  // (the checks waiting stay on "title": the mode still says it while a save is loaded from the file list, after
  //  save.loaded. The title itself tells save.loaded, with no data, and nothing waits then)
  if (mode === "title") forget();
  // (their time runs in play alone, not in a pause or under a text left open (bug 690), however long: WAIT_MAX must not run
  //  out where nothing can be written)
  if (mode !== "play") for (const w of waiting) w.at += t;
  if (loading || mode === "loading" || mode === "title") paid?.loading();
  else if (mode === "play") paid?.step(t);
  if (noHeal) {
    let life: number | null = null;
    try { life = player.state()?.life ?? null; } catch { life = null; }
    // (Link down: what lifts his life now is a fairy's rescue, not the piece, and the guard goes. Asked before the mode:
    //  the rescue plays in a scene, "movie". Bug 664: his life was written back to 0, or the fairy's hearts taken)
    if (life === 0 || seconds > noHeal.until) noHeal = null;
    else if (mode === "play") {
      const g = guardLife(noHeal.held, life);
      noHeal.held = g.held;
      if (g.set !== undefined) {
        let ok = false;
        try { ok = player.set({ life: g.set }); } catch (e) { log.warn(`swaps: the heal not taken back: ${e}`); }
        if (ok && !noHeal.told) { noHeal.told = true; log.info(`swaps: ${noHeal.name}: its heal taken back (${life} -> ${g.set} quarters)`); }
      }
    }
  }
  // (snapshots in play only: the get scene's message may stay up longer than HISTORY's seconds, and the check's event come
  //  after it; snapshots taken under it pushed the one before the piece out, and the game's piece was never seen given,
  //  so never taken back: the item test 2026-12-08, Gerudo Valley's piece, the seed's bombs: the get line named the heart piece)
  const round = roundOver(was, clock, EVERY);
  if (round && mode === "play" && !waiting.length && player.state()) {
    const now: Look = { ...lifeNow(), at: clock }, prev = history.length ? history[history.length - 1] : null;
    if (prev) {
      let map: string | null = null;
      try { map = state().map; } catch { map = null; }
      const s = takenByPouch(pouchWatched, prev, now, map, player.state()?.position ?? null);
      if (s?.swap.own === "sun") sunRise = { s, frames: 2 };
      else if (s) cameThere(s);
    }
    history.push(now);
    lastSeen = now;
    if (history.length > HISTORY) history.shift();
    keepLife();
  }
  if (sunRise && mode === "play" && sunRise.frames-- <= 0) {
    const { s } = sunRise;
    sunRise = null;
    if (clock - ownFireAt > OWN_FIRE) cameThere(s);
    else log.info(`swaps: ${s.name}: the Fire Arrows that came there are the mod's own, not its`);
  }
  if (debt && round && inPlay >= AFTER && !waiting.length) payDebt();
  for (let i = waiting.length - 1; i >= 0; i--) {
    const w = waiting[i];
    const over = clock - w.at > WAIT_MAX;
    if (inPlay < AFTER || clock - w.at < AFTER) continue;   // (writes and removes are taken only in play)
    if (!putRight(w, over || w.left === true)) continue;
    waiting.splice(i, 1);
    keepWaiting();
    paid?.mark(w.s.id);
    // (another heart's place waiting: what was just taken back is off what Link has only a moment later)
    if (ownHeart(w.s.swap.own)) for (const x of waiting) if (ownHeart(x.s.swap.own)) x.at = clock;
    if (!waiting.length) history.length = 0;
  }
}

/** A gift ticked on the Checks page (checkspage.tsx giftTicks): its swap, if it has one, from now. */
export function giftTicked(id: string): void {
  if (swaps.get(id)?.swap.own.startsWith("gift")) onChecked({ id });
}

/** The heal's guard from now for a take swaps.ts is not told of (a look's, lookswap.ts, on its grant): Link's life is not
 *  let rise over what it was a moment before (the last snapshot) for NO_HEAL seconds, as a lying piece's take. */
export function guardHeal(name: string): void {
  const last = history.length ? history[history.length - 1] : lifeNow();
  if (last.life !== null && last.life !== undefined) noHeal = { until: seconds + NO_HEAL, held: last.life, name, told: false };
  log.info(`swaps: ${name}: Link's life held at ${last.life ?? "?"} quarters for ${NO_HEAL} s (the piece's heal)`);
}

/** Starts it for the seed's checks whose actor gives its own item (none, and no `looks`: nothing to do; with looks, the
 *  snapshots and the heal's guard run for them). */
export function startPieces(seedId: string, list: readonly Swap[], looks = false): void {
  if (!list.length && !looks) return;
  startOnWay();
  seed = seedId;
  swaps = new Map(list.map((s) => [s.id, s]));
  pouchWatched = list.filter((s) => BY_POUCH[s.swap.own] && s.at && s.folder);
  loadDebt();
  loadWaiting(false);
  // (the sun and the letter too: a load tells of the sun's place again, as of a piece's; bug 804)
  const own = new Set<Own>(["piece", "container", "held", "sun", "letter"]);
  const pouch = new Set(list.filter((s) => BY_POUCH[s.swap.own]).map((s) => s.id));
  paid = new PaidChecks({
    ids: list.filter((s) => own.has(s.swap.own)).map((s) => s.id),
    done: (id) => flags.placement(id) === true,
    many: (ids) => flags.placements(ids),
    pending: (id) => waiting.some((w) => w.s.id === id),
    unheard: () => !saveOfAnotherSeed(),
    load: () => recordOf(PAID_KEY),
    keep: (ids) => { try { keepRecord(PAID_KEY, ids); } catch (e) { log.warn(`swaps: the checks put right not kept: ${e}`); } },
    // (a list from before 2026-12-24, or none: whether the sun's or the letter's item was given cannot be told. It is asked
    //  for, as Longshot's key gives none twice, and nothing is taken from him)
    doubt: (id) => pouch.has(id),
    // (no LIFE_KEY: what he has now, so nothing is taken back and the item alone is given)
    // (found in play: its telling was missed, or it was one of more than 64 that a load marked at once, which Longshot
    //  tells as checksReset alone; what he has kept is then the game before's)
    lost: (id, inPlay) => {
      if (inPlay || pouch.has(id)) { payUnseen(swaps.get(id)!); return; }
      waiting.push({ s: swaps.get(id)!, before: lifeKept ?? lifeNow(), at: clock, left: true });
      keepWaiting();
    },
    log: (text) => log.info(`swaps: ${text}`),
  });
  // (whatever the mode says, which can read "paused" into another slot's load: what waits is what the data that is
  //  current now has kept. After a menu Save, which Longshot 4.0 told as a load, that is the same checks again)
  seedLoaded.on((e) => {
    forget();
    loadWaiting(true);
    loadDebt();
    paid?.loaded(e.slot !== null);
  });
  checksReset.on(() => paid?.reset());
  seedGranted.on((e) => { if (e.mod === MOD_ID && e.item === FIRE && e.count > 0) ownFireAt = clock; });
  seedChecked.on((e, gaveIn) => { paid?.checked(e.id); onChecked(e, gaveIn !== undefined); });
  // (one told late, after a standstill: when it came is not known)
  seedGranted.on((e, gaveIn) => { pouchCame(e); if (gaveIn === undefined) heartCame(e); });
  seedUpdate.on(step);
  log.info(`swaps: ${list.length} checks give the seed's item in their own's place`);
}
