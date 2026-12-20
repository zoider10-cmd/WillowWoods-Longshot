import { grantResolved as grant } from "./holders.ts";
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
// A heart the game made can't be taken back: PlayerStatus.MaxLife is on Longshot's deny list (no mod writes it; the
// overnight run 2026-12-09, items-pieces: most life 16 -> 20, "(refused)"). So a heart made too many (a boss's Heart
// Container holding another item: four pieces' worth; the fourth lying piece: the one piece that was not Link's) is owed,
// kept with the save slot ("heartDebt", in pieces), and paid with the next pieces Link holds: each is taken as soon as it
// is held, so the pieces never reach a fourth and make another heart while any is owed. By the run's end his hearts are
// right; only for a while he has one early.

import { state, update } from "longshot/game";
import { save } from "longshot/storage";
import { read } from "longshot/content";
import { checked, held, remove } from "longshot/items";
import { notify } from "longshot/ui";
import player from "longshot/player";
import { has } from "longshot";

/** Most life set by the mod (Longshot #3656: player.set({ maxLife }), the HUD's gauge kept in step); false on a runtime
 *  without it, where a heart the game made stays and is owed as pieces (heartDebt). The feature's name is #3656's,
 *  not in this API version's types: asked as text (a name the runtime does not have is false). */
export function canSetMaxLife(): boolean {
  try { return has("player.set.maxLife" as never); } catch { return false; }
}
function setMaxLife(v: number): boolean {
  try { return (player as unknown as { set(c: { maxLife: number }): boolean }).set({ maxLife: v }); } catch { return false; }
}
import log from "longshot/log";
import { resolveFound } from "./progressive.ts";
import { grantCount, isNamed, keyWords } from "./keys.ts";

// ("held": a check whose item the game adds under a name Longshot has no room for, an ocarina's held item or the Master
//  Sword's pick-up (tools/seed_to_mod.py REAL_ITEM): nothing to take back, the real item given after, when Link lacks it)
// (a gift's: "giftPiece", a gift whose game prize is a Piece of Heart and whose seed item is not: the reward rule gives
//  the seed's item, but the flow's own heart step (Dm_SY_Get::CheckHeart) still reads the game's prize's name and counts a
//  piece: one taken back, nothing granted. "giftGetsPiece", the reverse: the seed's item a piece, the game's prize not:
//  CheckHeart sees the game's prize, so the piece may not be counted: given when it was not. Both started by the Checks
//  page's tick of the gift, giftTicked below. share/research-2026-12-12/way2-bug-target-prize.md, Bombchu Bowling)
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
export const PIECE = "Obj_Heart_Piece";
const HEART = 4;            // (PlayerStatus.MaxLife counts quarter hearts; a heart is four pieces too)
export const DEBT_KEY = "heartDebt";

/** What to put back, from what Link had before the check and has now; null while the game has given nothing yet.
 *  remove: an item to take; owe: pieces owed for a heart the game made, which no mod may take back (a boss's heart:
 *  four; the fourth piece: one, as the three Link held are in that heart). */
export function undoOf(own: Own, before: Life, after: Life): { remove?: string; owe?: number } | null {
  const up = (a: number | null, b: number | null) => a !== null && b !== null && a > b;
  if (own === "held") return {};   // (the game gave nothing Longshot keeps)
  if (own === "giftGetsPiece") return {};   // (the seed's piece: nothing to take back; putRight sees whether it counted)
  if (own === "container") return before.maxLife !== null && after.maxLife === before.maxLife + HEART ? { owe: HEART } : null;
  if (own === "sun") return up(after.fire, before.fire) ? { remove: FIRE } : null;
  if (own === "letter") return up(after.letter, before.letter) ? { remove: LETTER } : null;
  if (up(after.pieces, before.pieces)) return { remove: PIECE };
  if (before.pieces !== null && before.pieces > 0 && after.pieces === 0 && before.maxLife !== null && after.maxLife === before.maxLife + HEART)
    return { owe: 1 };   // (the fourth: a heart made of them)
  return null;
}

/** Whether a piece came in between before and after: the pieces rose, or a heart was made of them. */
export function pieceCounted(before: Life, after: Life): boolean {
  if (before.pieces !== null && after.pieces !== null && after.pieces > before.pieces) return true;
  return before.maxLife !== null && after.maxLife !== null && after.maxLife === before.maxLife + HEART;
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
 *  game's own item ("You got a Heart Container!"), as Longshot 4.0 lets no mod change its words (game.textShown is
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
    try { notify(words, { key: "way2-swap-item", seconds: BANNER_SECONDS }); } catch { /* (no HUD now) */ }
    log.info(`swaps: banner "${words}"`);
    return;
  }
  // (a dungeon item's words name its dungeon: the seed's "<item>_<dungeon>_GetMessage", rando_seed.py DUNGEON_WORDS)
  const own = wordsOf ? await safely(() => read.text(WORDS_FILE, `${wordsOf}_GetMessage`)) : null;
  const words = bannerWords(own ?? await safely(() => read.text(WORDS_FILE, `${item}_GetMessage`)), await safely(() => read.actorName(item)), item);
  try { notify(words, { key: "way2-swap-item", seconds: BANNER_SECONDS }); } catch { /* (no HUD now) */ }
  log.info(`swaps: banner "${words}"`);
}

/** What Link has now. The pieces: the pouch's count (player.state()'s heartPieces was null in Longshot 4.0, 2026-12-07). */
function lifeNow(): Life {
  const p = player.state();
  const h = (n: string) => { try { return held(n); } catch { return null; } };
  return { pieces: h(PIECE) ?? p?.heartPieces ?? null, maxLife: p?.maxLife ?? null, fire: h(FIRE), letter: h(LETTER), life: p?.life ?? null };
}

const HISTORY = 40;          // (snapshots, one each EVERY frames: about 6 s at 60 a second)
const EVERY = 10;
const AFTER = 45;            // (frames in play after the scene before it is put right)
const WAIT_MAX = 60 * 90;    // (frames: a check whose scene never ends is given anyway)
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
const history: Life[] = [];
let frame = 0;
let inPlay = 0;
const waiting: { s: Swap; before: Life; at: number }[] = [];
let noHeal: { until: number; held: number; name: string; told: boolean } | null = null;
let seconds = 0;
let debt = 0;

function loadDebt(): void {
  try { debt = readDebt(save.get(DEBT_KEY)); } catch (e) { debt = 0; log.warn(`swaps: the heart debt not read: ${e}`); }
  if (debt) log.info(`swaps: ${debt} pieces owed for a heart given too many`);
}

function keepDebt(): void {
  try { save.set(DEBT_KEY, debt); } catch (e) { log.warn(`swaps: the heart debt not kept: ${e}`); }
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

/** What was seen in the save before (its snapshots, a check in progress, the heal's guard): another save loaded (not a
 *  paused save.loaded: a menu Save), or the title, has none of it (the review of 2026-12-11, finding 6: the other
 *  save's pouch was taken for this one's before). */
function forget(): void {
  history.length = 0;
  waiting.length = 0;
  noHeal = null;
}

function onChecked(e: { id: string }): void {
  const s = swaps.get(e.id);
  if (!s || waiting.some((w) => w.s.id === s.id)) return;
  // (the oldest of the last seconds: what Link had before the actor was taken, whatever the order of the events)
  const before = history.length ? history[0] : lifeNow();
  waiting.push({ s, before, at: frame });
  if (s.swap.own === "piece" || s.swap.own === "giftPiece") {   // (the life it had a moment before: the last snapshot, a sixth of a second at most)
    const last = history.length ? history[history.length - 1] : lifeNow();
    if (last.life !== null && last.life !== undefined) noHeal = { until: seconds + NO_HEAL, held: last.life, name: s.name, told: false };
  }
  log.info(`swaps: ${s.name} taken: it gives ${s.swap.gives}, not the game's own (${s.swap.own})`);
}

function putRight(w: { s: Swap; before: Life }, last: boolean): boolean {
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
    const give = resolveFound(w.s.swap.gives);
    if (!give) done.push(`${w.s.swap.gives}: nothing more of its family to give`);
    else {
      // (a dungeon item by Longshot's name counts for its own dungeon; a key ring is all its keys at once: keys.ts)
      void grant(give, { key: `swap:${seed}:${w.s.id}`, ...(grantCount(give) > 1 ? { count: grantCount(give) } : {}) })
        .then((r) => { log.info(`swaps: ${give} for ${w.s.name}: ${r}`); if (r === "given") return banner(give, give === w.s.swap.gives ? w.s.swap.words : undefined); },
          (e) => log.warn(`swaps: ${give} not granted: ${e}`));
      done.push(`${give} requested${give === w.s.swap.gives ? "" : ` (the seed's ${w.s.swap.gives}: its family's next)`}`);
    }
  }
  log.info(`swaps: ${w.s.name}: ${undo ? "" : "the game's own never seen; "}${done.join(", ")}`);
  return true;
}

function step(f: { dt: number }): void {
  frame++;
  seconds += f?.dt ?? 1 / 60;
  let mode: string | null = null;
  try { mode = state().mode; } catch { mode = null; }
  inPlay = mode === "play" ? inPlay + 1 : 0;
  if (mode === "title" && (history.length || waiting.length || noHeal)) forget();
  if (noHeal) {
    if (seconds > noHeal.until) noHeal = null;
    else if (mode === "play") {
      let life: number | null = null;
      try { life = player.state()?.life ?? null; } catch { life = null; }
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
  //  so never taken back: the item test 2026-12-08, Gerudo Valley's piece, the seed's bombs: "You got a Piece of Heart!")
  if (frame % EVERY === 0 && mode === "play" && !waiting.length && player.state()) {
    const now = lifeNow(), prev = history.length ? history[history.length - 1] : null;
    if (prev) {
      let map: string | null = null;
      try { map = state().map; } catch { map = null; }
      const s = takenByPouch(pouchWatched, prev, now, map, player.state()?.position ?? null);
      if (s) { log.info(`swaps: ${s.name}: its item came into the pouch there (no placement flag of its own)`); onChecked({ id: s.id }); }
    }
    history.push(now);
    if (history.length > HISTORY) history.shift();
  }
  if (debt && frame % EVERY === 0 && inPlay >= AFTER && !waiting.length) payDebt();
  for (let i = waiting.length - 1; i >= 0; i--) {
    const w = waiting[i];
    const last = frame - w.at > WAIT_MAX;
    if (!last && (inPlay < AFTER || frame - w.at < AFTER)) continue;   // (writes and removes are taken only in play)
    if (putRight(w, last)) { waiting.splice(i, 1); if (!waiting.length) history.length = 0; }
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
  seed = seedId;
  swaps = new Map(list.map((s) => [s.id, s]));
  pouchWatched = list.filter((s) => BY_POUCH[s.swap.own] && s.at && s.folder);
  loadDebt();
  // (not at a paused save.loaded: a menu Save on a Longshot that fires one (4.0; 4.1 does not), the same game handed
  //  over, as records.ts takes it. A swap waiting then was lost: the game's own kept, the seed's never given. A menu
  //  Load goes through the title, where step() forgets.)
  save.loaded.on(() => {
    let mode: string | null = null;
    try { mode = state().mode; } catch { mode = null; }
    if (mode !== "paused") forget();
    loadDebt();
  });
  checked.on(onChecked);
  update.on(step);
  log.info(`swaps: ${list.length} checks give the seed's item in their own's place`);
}
