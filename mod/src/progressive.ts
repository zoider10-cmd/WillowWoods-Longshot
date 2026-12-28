// Progressive items at play (rando_progressive; Willow Woods's host/hos_main.c hos_oot_pouch_add, ported from the
// willow-woods mod's progressive.ts, its words kept below): an upgrade found, whichever of its family the seed put
// there, gives the next of the family Link does not have yet (families.ts). Willow Woods changed the item on its way
// into the pouch, in the game's code; a Longshot mod cannot (the pouch's add is a site to watch, not to change), so here:
// - each chest holding an upgrade gets a reward by its location (rules.rewards), the family's next, so the chest shows,
//   names and gives that one; a reward reaches a chest as its map loads, so they are set again whenever what Link has
//   changes, for the next map (the content module's Drop__DropActor stays the seed's item: the chests' read-back);
// - an event's give of any upgrade (a chest's item-get, a character's gift, a shop's sale) is set to the next of its
//   family at the give itself, by `gives` (for any map): right even for two upgrades of one family in one room, the
//   second opened after the first was got. A gift's own rule (gifts.ts, by its map, which wins over one for any map)
//   gives the next of its seed item's family the same way: main.ts sets it with giveNow() and again on onLevels();
// - a net under both: every upgrade chest opened is compared with what Link had. A give rule added while the game ran
//   did not always apply (the willow-woods mod, the owner 2026-12-06: the Longshot's chest first gave the Hookshot by the
//   rule set at the start, then the Hookshot's chest gave the Hookshot again, nothing), so when the opening brought
//   nothing of the family once its scene is over, the mod grants the family's next itself, once (by a key);
// - a mod's grant of a check's item (a Gold Skulltula's pick-up, a piece's look, a swap: pickswap.ts, swaps.ts) is the
//   family's next too (resolveFound): what Link had before the find (the lowest of the last reads in play), and a tier
//   the game's own add put in above it taken back first (a pick-up's pouch adds the seed's item itself);
// - a step lost between two upgrades of a family given in the same moment is given once more (the lost steps, below).

import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { checked, checksReset, granted, held, pending, remove } from "longshot/items";
import { grantResolved } from "./holders.ts";
import { bagFillKey, chestAmmo, pickupAmmo } from "./ammo.ts";
import { rewards } from "longshot/rules";
import { tellGot } from "./gotnotice.ts";
import log from "longshot/log";
import { save } from "longshot/storage";
import time from "longshot/time";
import { FAMILIES, familyOf, foundFix, giveFor, giveRules, keepsWords, level, tierAt, tierOf, toldTwice, type Give } from "./families.ts";
import { chestFlag, itemWords } from "./checks.ts";
import { MOD_ID } from "./fixed.ts";
import { LOAD_TELLS, PaidChecks, SETTLE, UNHEARD_AFTER } from "./paidchecks.ts";
import { roundOver, ticks } from "./playclock.ts";
import { keepRecord, recordOf, saveLoaded } from "./saveseed.ts";
import { notesBehind, playTimes } from "./notesage.ts";
import { addReward, mayWrite, seedChecked, seedGranted, seedLoaded, seedUpdate } from "./seedplay.ts";

/** A chest holding an upgrade: its placement id, the seed's item, and its map folder (Banc/<folder>/...). */
export interface UpgradeChest { id: string; item: string; folder: string }

let on = false;
let seed = "";
let chests: readonly (UpgradeChest & { flag: string | null })[] = [];
const counts = new Map<string, number>();
const chestRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const eventRules = new Map<string, { give: string; rule: { remove(): boolean } }>();
const listeners: (() => void)[] = [];
/** the frames so far, for what comes in the same or the next one, and the ticks (playclock.ts), for every wait */
let frame = 0;
let clock = 0;
// (the net: each family's level at the last reads in play, newest last, for what Link had before a find; and the
//  upgrade chests opened, waiting for the item's scene to end)
const HISTORY = 9;   // (reads kept: 3 s of play)
const history: number[][] = [];
// (`own`: a give of the game's was told for the chest itself; `more`: the played time of each one after that, a character's
//  or a lesson's in the same scene, a tier each in `before`)
const opened: { id: string; family: number; before: number; at: number; sawScene: boolean; afterLoad: boolean;
  own: boolean; more: number[]; noted: boolean }[] = [];   // (`noted`: notedBefore)
// (all in ticks, sixtieths of a second: in frames the net's 3 s were 0.75 s at 240 a second, and a scene's item could be
//  counted as held before it)
const WAIT_MAX = 30 * 60;   // (ticks: a bag not seen by then is not filled, and a loose bag's scene is taken for over)
const AFTER = 30;           // (ticks in play after the scene before the pouch is read)
const NO_SCENE = 5 * 60;    // (ticks: a chest opened with no scene seen is read after this, in play)
let inPlaySince = 0;
// Receiving ammunition can put a bag in the pouch before the matching event.
const bagFamilies = new Set(["Item_BombBag_Small", "Item_StickBag_Small", "Item_NutBag_Small"].map(familyOf));
function bagOrigin() {
  const p = player.state()?.position;
  const s = state();
  return { at: frame, since: clock, map: s.map, position: p && { ...p }, sceneAt: s.mode === "movie" ? frame : null, whole: false };
}
const pendingBags = new Map<number, ReturnType<typeof bagOrigin>>();
// A world actor and the bag it supplies can be reported in either order.
// A chest's own ammunition arrives as an event, not a picked-up actor.
const pickupFrames = new Map<number, number>();
const pickupFamilies = new Map(["Bomb", "DekuStick", "DekuNut"].map(name =>
  ["Item_" + name, familyOf("Item_" + name.replace("Deku", "") + "Bag_Small")] as const));
const delivered = new Map<number, number>();
/** Ticks of play so far: what tells one scene from the next. */
let played = 0;
// (ticks of play after a give before it is a character's own: a chest's mark is read up to some ten late, watchChests. Not
//  what tells two finds apart: two gives closer than this are counted together, a tier each, whichever was the chest's)
const APART = 20;
/** The game's own gives of a family (reason "event", or a sale's "bought") no chest has claimed: the family's level at the first, the played time
 *  of each, and whether a grant of the mod's came among them (counted with them; the looks are at its tier already).
 *  The looks are kept in play only, so a character's upgrade in a chest's scene, or shortly before one, looked like the
 *  chest's own tier, and the chest's like one too many: taken back, or never given (bug 715, the Ice Cavern's Iron Boots
 *  chest and Sheik's lesson beside it). */
const unclaimed = new Map<number, { level: number; at: number[]; granted: boolean }>();
/** each family's last such give, and the game's frame of its last bag put by its first ammunition */
const lastGive = new Map<number, Give>();
const bagAt = new Map<number, number>();
let refreshBags = false;
// (each upgrade chest's open flag at the last read, while in play or a scene; null when not known: a load, the title)
const chestOpen = new Map<string, boolean | null>();
const EVERY = 20;   // (ticks between two rounds of reads of what Link has: an upgrade got shows within a third of a second)
let completedReads = 0;
/** The ticks of play since a slot's save was loaded; without end where none was. Kept whether or not the seed has an
 *  upgrade chest: any find may be paid then. */
let sinceLoad = Infinity;
/** Whether what is read or told now may be a save's just loaded, its bag still on its way. */
const justLoaded = (): boolean => sinceLoad < LOAD_TELLS;
/** The save's list of its upgrade chests opened (paidchecks.ts). A later save loaded from the pause menu has Longshot tell
 *  every chest it has open and the play before had not, "as if Link had just made it" (its items.md, "Checks"), and
 *  watchChests sees their marks change: the net then gave a tier for nothing, or took an owned one back (bug 696). */
export const OPENED_KEY = "upgradesOpened";
let known: PaidChecks | null = null;
function followOpened(behind: () => boolean): void {
  if (!chests.length) return;
  known = new PaidChecks({
    ids: chests.map((c) => c.id),
    done: (id) => flags.placement(id) === true,
    many: (ids) => flags.placements(ids),
    pending: () => false,
    load: () => recordOf(OPENED_KEY),
    keep: (ids) => { try { keepRecord(OPENED_KEY, ids); } catch (e) { log.warn(`progressive: the chests opened not kept: ${e}`); } },
    // (opened in the very moment of the save: whether its item came, the note of the chests not settled tells, below)
    lost: (id) => known?.mark(id),
    behind,
    log: () => {},
  });
  saveLoaded.on((e) => known?.loaded(e.slot !== null));
  checksReset.on(() => known?.reset());
}
/** Each frame: the list's time is play alone, a load's marks coming after its screen. */
function stepOpened(t: number): void {
  let mode: string | null = null, loading = false;
  try { ({ mode, loading } = state()); } catch { mode = null; }
  if (mode === "play" && !loading) sinceLoad += t;
  if (!known) return;
  if (loading || mode === "loading" || mode === "title") known.loading();
  else if (mode === "play") known.step(t);
}

// ---- the lost steps (bug 577) ----
// After a load Longshot gives what the save lacks one item a frame, each by the rules in the game as that frame began. It
// tells of one the frame after, and a rule set for it then counts from the end of the next: two upgrades of a family with
// at most one item between them both came as the lower tier, and the second's key was used up, its step gone for good.
// So the gives of a family that come close together are counted, and once they are over and the bag can be read: what he had
// before them (the highest tier he holds that none of them told) and one for each find is what he should have. Where two of
// them told the same tier within RULE_LATE frames and he has less, the later one is owed a step, once, by a key made of its
// own. (Both may come as the tier above, by the rule of a play before the load that had more: two finds are that tier.)
// Not cured by keeping the rules out of the game after a load: each would then come as the tier it was first asked as, and
// one whose lower tier was a chest's, still closed in that save, would be a tier too high (bug 578).
//
// The step is asked for once the two are in the save (`ready`: the slot's file was played on after the note, or the save was
// loaded with it; a save only asked for may never reach the disk). Before that a load would give all three again, and if the
// two then came as two tiers the step would be a third. A family of two tiers has no third: its step is asked for at once,
// unless one of the two was the game's own (Longshot's list has no such give: a load would give the step and not that).
/** The save's note: [key, the family's first name] of each step owed; and of each not counted yet the finds and the tiers
 *  told besides, and whether one was the game's own. A step owed whose key Longshot had already: true besides. */
export const OWED_KEY = "upgradesOwed";
const RULE_LATE = 4;      // (frames between the two as they are told: two at most by Longshot's order, and some to spare)
const OWED_AFTER = 60;    // (ticks of quiet after a family's last give: they are counted, and the rules are right by then)
const FILE_EVERY = 300;   // (ticks between two looks at the slot's file, while a step waits for it)
interface Late { key: string; ready: boolean; noted: number; game: boolean }
interface Owed extends Late, Waits { family: number; asked?: true; had?: true }   // (`had`: Longshot had its key already)
let owed: Owed[] = [];
/** the lost steps told since the load, by the key of the find */
const stepsTold = new Set<string>();
/** the keys of the grants by a chest's net whose chest the save loaded has open: their finds are in that save */
let netsOfSave: ReadonlySet<string> = new Set();
/** Whether a grant stands for a find counted already: a lost step's, or a chest's net's of the play before the load. Given
 *  again by a load of a save from before it, which has the step's note or the chest open, it is all there is of its find:
 *  not counted, it or an upgrade beside it was lost (bug 832). So is the step a chest owes now (`due`), unless the game told
 *  of a give for the chest, and among these: held by a save under way, it and a gift of its family came as one tier, and
 *  none was missed (bug 1006). */
function countedBefore(key: string, b: Batch): boolean {
  if (key.startsWith("again:")) return !owed.some((o) => `again:${o.key}` === key);
  if (!key.startsWith("progressive:")) return false;
  const d = due.get(key.slice(netKey("").length));
  return d ? d.told === true && b.given === true : !netsOfSave.has(key);
}
/** each family's gives since its last quiet: the finds, the tiers told, those that told the one before's again, and one
 *  beside a give of the game's, which a chest's net may pay (its key; until the net or the scene is done). `given`: one of
 *  them is the game's own. `nets`: the chests whose net's gift Longshot gave again before the save's chests were looked at: a
 *  find each, if open in that save (the game's own save as a chest opens has it in no list of ours) */
interface Batch { finds: number; tiers: Set<number>; late: Late[]; beside?: string; given?: true; nets?: string[] }
const batches = new Map<number, Batch>();
/** each family's last give told: its key (null: the game's own), and the clock's time of it */
const lastTold = new Map<number, { key: string | null; tier: number; at: number; clock: number }>();
/** the seconds of play the slot's file holds, and the game's now (notesage.ts; a test's own) */
let playedTimes: () => { file: number | null; live: number | null } = playTimes;
let fileAt = 0;

/** The time a step's save must be played past: the later of now and what the file holds already. */
function notedNow(): number {
  const { file, live } = playedTimes();
  return live === null ? Infinity : Math.max(live, file ?? 0);
}
const lateOne = (key: string, game = false): Late => ({ key, ready: false, noted: notedNow(), game });
function keepOwed(): void {
  const rows: unknown[] = owed.map((o) => [o.key, FAMILIES[o.family][0][0], ...(o.had ? [true] : [])]);
  for (const [f, b] of batches) for (const l of b.late) rows.push([l.key, FAMILIES[f][0][0], b.finds, [...b.tiers], l.game]);
  try { keepRecord(OWED_KEY, rows); }
  catch (e) { log.warn(`progressive: the lost steps not kept: ${e}`); }
}
function loadOwed(slot: number | null): void {
  stepsTold.clear();
  owed = [];   // (a new list: an answer to the play before touches this one no more)
  let open: unknown;
  try { open = recordOf(OPENED_KEY); } catch { open = null; }
  netsOfSave = new Set(Array.isArray(open) ? open.map((id) => netKey(String(id))) : []);
  lastTold.clear(); batches.clear();
  let kept: unknown;
  try { kept = recordOf(OWED_KEY); } catch { return; }
  if (!Array.isArray(kept)) return;
  let dropped = false;
  for (const row of kept as unknown[]) {
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string" || familyOf(row[1]) < 0) continue;
    const [key, name, finds, tiers, game] = row as [string, string, unknown, unknown, unknown], family = familyOf(name);
    const l: Late = { ...lateOne(key, game === true), ready: slot !== null };
    if (typeof finds !== "number" || !Array.isArray(tiers)) {
      // (no slot: the records are back after a standstill, and Longshot has forgotten the slot's keys. One it had came, or
      //  comes by itself with the next save: asked for, it would come twice)
      if (slot === null && finds === true) dropped = true;
      else owed.push({ ...l, family, ...(finds === true ? { had: true } : {}) });
      continue;
    }
    const b = batches.get(family) ?? { finds, tiers: new Set(tiers as number[]), late: [] };
    b.late.push(l);
    batches.set(family, b);
  }
  if (dropped) keepOwed();
}
/** An upgrade told: the mod's own grant by its key, or the game's own give (null). */
function toldStep(family: number, key: string | null, tier: number, at: number): void {
  const was = lastTold.get(family);
  lastTold.set(family, { key, tier, at, clock });
  if (key !== null && was?.key === key) return;   // (one item told by both its names)
  const b = batches.get(family) ?? { finds: 0, tiers: new Set<number>(), late: [] };
  batches.set(family, b);
  // (no finds: what stands for one counted already; a first bag given for its ammunition, holders.ts, but for one that came
  //  first: the bag was there before the find)
  const helper = key?.startsWith("holder:") === true;
  const find = !(key !== null && countedBefore(key, b)) && !(helper && b.finds);
  if (find) b.finds++;
  if (key === null) b.given = true;
  if (key?.startsWith("again:")) stepsTold.add(key.slice("again:".length));
  if (key?.startsWith("progressive:")) {
    const id = key.slice(netKey("").length);
    if (!find && known && !looked && !due.has(id)) (b.nets ??= []).push(id);
    netCame(key, family, find);
  }
  else if (find) { more(family, 1); if (key !== null) noteEarly(family); }
  b.tiers.add(tier);
  if (was && !helper && was.tier === tier && Math.abs(at - was.at) <= RULE_LATE && (key ?? was.key) !== null) {
    if (key !== null && was.key !== null) b.late.push(lateOne(key));
    else if (!was.key?.startsWith("holder:")) b.beside = key ?? was.key!;
  }
  if (b.late.length) keepOwed();
}
function notBeside(f: number): void { const b = batches.get(f); if (b) b.beside = undefined; }
/** The gives of a family are over: what he has against what they make. */
function countBatch(f: number, b: Batch): void {
  batches.delete(f);
  if (!b.late.length) return;
  const now = levelNow(f);
  let before = 0;
  FAMILIES[f].forEach((tier, i) => { if (!b.tiers.has(i) && tier.some((n) => count(n) > 0)) before = i + 1; });
  const short = Math.min(FAMILIES[f].length, before + b.finds) - now;
  // (the latest: an earlier one's step may have been given again with them, and is among them)
  const lost = short > 0 ? b.late.slice(-short) : [];
  for (const l of lost) if (!owed.some((o) => o.key === l.key))
    owed.push({ ...l, family: f, ready: l.ready || (FAMILIES[f].length === 2 && !l.game) });
  more(f, -lost.length);
  log.info(`progressive: ${b.finds} finds of the ${FAMILIES[f][0][0]} family close together, at ${before} before them, now ${now}: ` +
    (lost.length ? `a step owed for ${lost.map((l) => l.key).join(", ")}` : "none lost"));
  keepOwed();
}
/** The gives of a family are over, and what he has of it can be read. */
const quiet = (f: number): boolean => !unclaimed.has(f) && !pendingBags.has(f) && !opened.some((o) => o.family === f) &&
  clock - (lastTold.get(f)?.clock ?? -Infinity) >= OWED_AFTER;
/** A lost step is there: its note is struck. */
function stepCame(key: string): void {
  const i = owed.findIndex((o) => o.key === key);
  if (i >= 0) { owed.splice(i, 1); keepOwed(); }
}
function payOwed(): void {
  for (const [f, b] of batches) if (b.beside && !unclaimed.has(f) && !opened.some((o) => o.family === f)) {
    b.late.push(lateOne(b.beside, true));
    b.beside = undefined;
    keepOwed();
  }
  if (inPlaySince < AFTER || sinceLoad < SETTLE) return;
  for (const [f, b] of batches) if (quiet(f) && !(b.nets && !looked)) countBatch(f, b);
  if (clock >= fileAt && owed.some((o) => !o.ready)) {
    fileAt = clock + FILE_EVERY;
    const { file } = playedTimes();
    if (file !== null) for (const o of owed) if (file > o.noted) o.ready = true;
  }
  for (const o of [...owed]) if (o.known !== undefined && stepsTold.has(o.key)) stepCame(o.key);
  for (const o of owed) if (o.known !== undefined && askAgain(o)) { o.asked = undefined; o.known = undefined; }
  if (owed.some((o) => o.asked && !inDoubt(o))) return;
  // (a chest's debt of the family first: it is judged by what he has without the step)
  const o = owed.find((x) => x.ready && !x.asked && quiet(x.family) && ![...due.values()].some((d) => d.family === x.family && !d.asked));
  if (!o) return;
  const list = owed, now = levelNow(o.family);
  if (now >= FAMILIES[o.family].length) { stepCame(o.key); return; }
  const give = tierAt(o.family, now);
  o.asked = true;
  void grantResolved(give, { key: `again:${o.key}` }).then((r) => {
    if (owed !== list) return;
    const got = answered(r);
    if (got === "came") stepCame(o.key);
    else if (got === "waits") { waitsNow(o); if (!o.had) { o.had = true; keepOwed(); } }
    reportProgressive(give, `the step ${o.key} lost`, r, text => tellGot(text, 6));
  }, (err) => log.warn(`progressive: ${give} not granted: ${err}`));   // (asked for again after the next load)
}

// ---- the chests not settled (bug 906) ----
// The net asks for what a chest did not give some 4 seconds after its opening. The game saves by itself at the opening, and
// a load forgets what the net waited for: the chest open, its upgrade was gone for good. So the save keeps a note: the
// upgrade chests not settled (shut, or opened and their item neither seen in the bag nor come from the net), and the level
// each of their families had before any of those was opened. After a load the open ones among them each owe one step: what
// he has against that level, them and the finds told since the load.
// Longshot copies the note before it tells of the chest that made the game save (the test YD8 of 2026-12-24: the save has
// the chest open, and it is in no list of ours). So the note stands before a chest is opened, and names the shut ones too.
//
// Never twice: the chest's own item, or the net's, is in the bag, and the level tells; the net's given again by Longshot is
// told by its key; and the same key asked twice in a save slot gives nothing. A chest the save has shut owes nothing, nor
// one the note does not name (a save from before it, another seed's, or one whose notes are gone). In doubt the level noted
// is the lower one, by which a chest looks paid.
//
// Not counted as finds since the load, and why no step is lost by it: a first stick or nut bag the game itself puts by a
// loose stick or nut (told as picked up, or put back with no event's word after it). It comes only where he has none, and is
// that same first bag the chest owed: found in the other order he would have one too. And an `again:` step whose note the
// save does not have (`countedBefore`): that save is from before the two finds the step was lost of, so Longshot gives those
// again too; they are the finds, and the step stands for one of them.
/** { level: { a family's first name: its level }, chests: [ids] } */
export const UNPAID_KEY = "upgradesUnpaid";
/** Ticks of play a debt waits for Longshot's gifts of before the load, one of which may be of its family: since their number
 *  last changed (one that finds no room waits for good), and in all. Longshot gives none in a scene, so none is counted. */
const GIFTS_WAIT = 15 * 60, GIFTS_MOST = 4 * GIFTS_WAIT;
let unpaid = new Set<string>();
/** The debts of the save loaded, and what the net asked for and has no answer to: the family's level before it, less `since`.
 *  `told`: the chest's own give was told, and is counted in `since`. */
interface Due extends Waits { family: number; base: number; asked: boolean; told?: boolean }
let due = new Map<string, Due>();
/** each family's finds told since the load, less the steps found lost among them (payOwed gives those) */
const since = new Map<number, number>();
const netsCame = new Set<string>();
/** the chests seen open whose opening nobody told of, and since when */
const unheard = new Map<string, number>();
/** the levels noted in the save loaded, and whether its chests were looked at: until then its note stays as it is */
let notedLevel: Record<string, unknown> = {}, looked = false, lookedAt = 0;
let unpaidText = "";
/** the gifts Longshot had waiting when they were last fewer or more, and since when (sinceLoad) */
let gifts = 0, giftsAt = 0;
/** each family's finds of Longshot's gifts told before the save's chests were looked at */
const early = new Map<number, number>();
const sinceLoaded = (f: number): number => since.get(f) ?? 0;
function more(f: number, n: number): void { since.set(f, Math.max(0, sinceLoaded(f) + n)); }
/** A chest gave its tier, or its net has nothing to add. */
function settled(id: string): void { unpaid.delete(id); due.delete(id); keepUnpaid(); }
/** A chest's net's item came, or was there before (`find`: counted as one whatever chest it is of). */
function netCame(key: string, family: number, find = false): void {
  if (netsCame.has(key)) return;
  netsCame.add(key);
  const id = key.slice(netKey("").length);
  if (!due.get(id)?.told && (unpaid.has(id) || due.has(id) || find)) more(family, 1);
  settled(id);
}
/** The level a family had before any of its debts: the note's, and the finds since, less those chests' own. */
const beforeDue = (f: number, base: number): number =>
  base + sinceLoaded(f) - [...due.values()].filter((d) => d.family === f && d.told).length;
/** A gift given again in a save's first seconds, its chests not looked at yet: a save made then has it in the bag, so its
 *  note has it in the level (or a chest that owes a step would seem paid by it). */
function noteEarly(f: number): void {
  const name = FAMILIES[f][0][0], base = notedLevel[name];
  if (looked || typeof base !== "number" || !mayWrite()) return;
  early.set(f, (early.get(f) ?? 0) + 1);
  const level = { ...notedLevel };
  for (const [g, n] of early) level[FAMILIES[g][0][0]] = (notedLevel[FAMILIES[g][0][0]] as number) + n;
  const note = { level, chests: chests.map((c) => c.id).filter((id) => unpaid.has(id)) };
  try { keepRecord(UNPAID_KEY, note); unpaidText = JSON.stringify(note); }
  catch (e) { log.warn(`progressive: the chests not settled are not kept: ${e}`); }
}
/** The level of a family before a chest told of before the save's were looked at, by the note that has it as not settled
 *  (null: no such note), less the `gives` the game told of with it. What is read then may have the chest's item already: a
 *  load from the pause menu brings its marks in late, and Longshot tells of the chest as of one just opened (its autosave has
 *  it in no list of ours): the net gave one too many. In play alone: one Link opens himself has its scene, and is judged by
 *  what he is seen to have, as ever. */
function notedBefore(id: string, f: number, gives: number): number | null {
  const base = notedLevel[FAMILIES[f][0][0]];
  let mode: string | null = null;
  try { mode = state().mode; } catch { /* (not known) */ }
  return looked || mode !== "play" || !unpaid.has(id) || typeof base !== "number" ? null : Math.max(0, beforeDue(f, base) - gives);
}
/** An opened chest has its tier. One so told of, its give not: it is a find since the load as well, beside those owed. */
function gaveTier(o: { family: number; noted: boolean; own: boolean }): void { if (o.noted && !o.own) more(o.family, 1); }
/** What Longshot's answer to a key says of its item. "known" with gifts waiting may be one of them, given before the load and
 *  to be given again: if the game then saves into another slot, Longshot leaves it with the old one, where it does nobody any
 *  good (bug 912). So the note stays until it is told, or nothing waits: the same key asked then gives it in the new slot,
 *  and where it did come is "known" once more. */
const answered = (r: string): "came" | "waits" | null =>
  r === "given" || (r === "known" && !pending()) ? "came" : r === "known" ? "waits" : null;
/** One asked for whose key Longshot had already, with gifts still waiting, it perhaps among them: `known` since when
 *  (sinceLoad), in which `slot`, and the frames since the slot changed. */
interface Waits { known?: number; slot?: number | null; moved?: number }
function slotNow(): number | null { try { return save.slot(); } catch { return null; } }
function waitsNow(x: Waits): void { x.known = sinceLoad; x.slot = slotNow(); x.moved = 0; }
/** Whether to ask for it again: nothing waits any more, or another slot is played (some frames on: Longshot moves its list
 *  to the new slot at the end of the frame that tells of it). Never by the time gone alone: ammunition waits for room for
 *  good, and what came, or went along into that slot, is "known" there. */
function askAgain(x: Waits): boolean {
  if (!pending()) return true;
  const now = slotNow();
  x.moved = now !== null && x.slot !== null && now !== x.slot ? (x.moved ?? 0) + 1 : 0;
  return x.moved > 3;
}
/** So long, that others of its family wait for it no more. It stays in the save's note, till it is seen to have come. */
const inDoubt = (x: Waits): boolean => x.known !== undefined && sinceLoad - x.known > GIFTS_MOST;
/** Whether gifts of before the load may still come. */
function giftsWait(): boolean {
  const n = pending();
  if (n !== gifts) { gifts = n; giftsAt = sinceLoad; }
  // (none left: the last one is in the bag a moment before it is told)
  return sinceLoad - giftsAt < (n ? GIFTS_WAIT : OWED_AFTER) && sinceLoad - lookedAt < GIFTS_MOST;
}
function loadUnpaid(): void {
  due = new Map(); since.clear(); early.clear(); gifts = giftsAt = 0; netsCame.clear(); unheard.clear();
  unpaid = new Set(); notedLevel = {}; looked = false;
  const read = (): { level?: unknown; chests?: unknown } | null => {
    try { return recordOf(UNPAID_KEY) as { level?: unknown; chests?: unknown } | null; } catch { return null; }
  };
  const kept = read();
  unpaidText = JSON.stringify(kept ?? null);
  if (!kept || typeof kept !== "object" || !Array.isArray(kept.chests)) return;
  if (kept.level && typeof kept.level === "object") notedLevel = kept.level as Record<string, unknown>;
  unpaid = new Set(chests.map((c) => c.id).filter((id) => (kept.chests as unknown[]).includes(id)));
}
/** Which of these chests the save has open. */
function openOf(ids: string[]): string[] {
  if (!ids.length) return [];
  const marks = flags.placements(ids);
  return ids.filter((_, i) => marks[i] === true);
}
/** Once a load, when its marks and its bag are its own (paidchecks.ts). */
function lookAtChests(): void {
  const first = unpaidText === "null";
  let open: Set<string>;
  try { open = new Set(openOf(chests.map((c) => c.id))); } catch { return; }
  looked = true; lookedAt = giftsAt = sinceLoad;
  for (const b of batches.values()) if (b.nets) { b.finds += b.nets.filter((id) => open.has(id)).length; b.nets = undefined; }
  if (first) { unpaid = new Set(chests.map((c) => c.id).filter((id) => !open.has(id))); return; }
  for (const c of chests) if (unpaid.has(c.id) && open.has(c.id) && !due.has(c.id) && !opened.some((o) => o.id === c.id)) {
    const family = familyOf(c.item), base = notedLevel[FAMILIES[family][0][0]];
    if (typeof base === "number") due.set(c.id, { family, base, asked: false });
    else unpaid.delete(c.id);
  }
}
function payChests(): void {
  if (!looked) { if (known?.judged) lookAtChests(); return; }
  if (!due.size || inPlaySince < AFTER || sinceLoad < SETTLE) return;
  const waits = giftsWait();
  for (const d of due.values()) if (d.known !== undefined && askAgain(d)) { d.asked = false; d.known = undefined; }   // (judged anew)
  for (const [id, d] of due) {
    const f = d.family, all = [...due].filter(([, x]) => x.family === f);
    if (all.some(([, x]) => x.asked && !inDoubt(x)) || batches.has(f) || !quiet(f)) continue;
    if (waits) return;
    const now = levelNow(f), want = Math.min(FAMILIES[f].length, beforeDue(f, d.base) + all.length);
    if (now >= want) {
      log.info(`progressive: ${all.map(([x]) => x).join(", ")}: open in the save loaded, its upgrade there (${FAMILIES[f][0][0]} family at ${now})`);
      confirmTier(f, now);
      for (const [x] of all) { unpaid.delete(x); due.delete(x); }
      keepUnpaid();
      return;
    }
    if (d.asked) continue;   // (in doubt)
    const give = tierAt(f, now);
    log.info(`progressive: ${id}: open in the save loaded, and its upgrade never came (${FAMILIES[f][0][0]} family at ${now}, not ${want}): granting ${give}`);
    askNet(id, f, d.base, give, d.told);
    return;
  }
}
/** The net's grant for a chest, by its key; the chest is settled once the item came. ("dropped": it is owed still, and asked
 *  for again after the next load, by the note.) */
function askNet(id: string, family: number, base: number, give: string, told = false): void {
  const mine = due, key = netKey(id);
  mine.set(id, { family, base, asked: true, told });
  void grantResolved(give, { key }).then((r) => {
    const d = due === mine ? mine.get(id) : undefined;
    const got = d ? answered(r) : null;
    if (got === "came") netCame(key, family);
    else if (got === "waits") waitsNow(d!);
    reportProgressive(give, id, r, text => tellGot(text, 6));
  }, (err) => log.warn(`progressive: ${give} not granted: ${err}`));   // (asked for again after the next load, by the note)
}
/** Writes the note, where it changed. */
function keepUnpaid(): void {
  if (!on || !looked || !history.length || !mayWrite()) return;
  const was = notedLevel, level: Record<string, number> = {};
  for (const c of chests) {
    const f = familyOf(c.item), name = FAMILIES[f][0][0];
    if (!unpaid.has(c.id) || name in level) continue;
    const waiting = [...opened.filter((o) => o.family === f).map((o) => o.before),
      ...[...due.values()].filter((d) => d.family === f).map((d) => beforeDue(f, d.base))];
    level[name] = waiting.length ? Math.min(...waiting) : levelBefore(f);
    // (a step up while one of them is open and nobody told of it: it may be that one's. The level stays the lower one until
    //  it is told, or is taken for settled)
    const old = was[name];
    if (typeof old !== "number" || level[name]! <= old) continue;
    try {
      const ids = chests.filter((x) => unpaid.has(x.id) && familyOf(x.item) === f && !due.has(x.id) && !opened.some((o) => o.id === x.id));
      for (const id of openOf(ids.map((x) => x.id))) {
        if (!unheard.has(id)) unheard.set(id, clock);
        if (clock - unheard.get(id)! >= UNHEARD_AFTER) unpaid.delete(id); else level[name] = old;
      }
    } catch { level[name] = old; }
  }
  notedLevel = level;
  const note = { level, chests: chests.map((c) => c.id).filter((id) => unpaid.has(id)) }, text = JSON.stringify(note);
  if (text === unpaidText) return;
  try { keepRecord(UNPAID_KEY, note); unpaidText = text; }
  catch (e) { log.warn(`progressive: the chests not settled are not kept: ${e}`); }
}

/** A bag pickup may have changed the game's upgrade rules. Allow a scan already
 *  in progress to finish, then a full scan of the pouch after removal. Leave
 *  one frame for the game to install those rules before a scripted grant. */
export function afterBagRemoval(): () => boolean {
  const target = completedReads + 2;
  let ready = false;
  return () => {
    if (!on || ready) return true;
    ready = completedReads >= target;
    return false;
  };
}

function count(item: string): number { return counts.get(item) ?? 0; }

/** The key of a chest's net's grant. */
const netKey = (id: string): string => `progressive:${seed}:${id}`;

/** Whether Progressive items are on for the seed in force. */
export function progressiveOn(): boolean { return on; }
/** The seed its grants' keys name. */
export function progressiveSeed(): string { return seed; }

/** Each family's level now (FAMILIES' order), as the last reads of the pouch found it. */
export function levelsNow(): number[] { return FAMILIES.map((_, i) => level(i, count)); }

/** What a find of `item` gives now: the family's next with Progressive items on, else the item itself. */
export function giveNow(item: string): string { return giveFor(item, count, on); }

/** Called whenever a family's level changes (a gift's rule set again: main.ts). */
export function onLevels(fn: () => void): void { listeners.push(fn); }

function set(rules: Map<string, { give: string; rule: { remove(): boolean } }>, key: string, give: string | null,
             where: { location?: string; gives?: string }, said: string): void {
  const had = rules.get(key);
  if (had && had.give === give) return;
  if (had) { had.rule.remove(); rules.delete(key); }
  if (give) {
    try {
      rules.set(key, { give, rule: addReward({ where,
        give: { item: give, ...(where.gives !== undefined && keepsWords(where.gives, give) ? { text: "keep" } : {}) } }, where.gives !== undefined) });
    } catch (e) { log.warn(`progressive: ${key} -> ${give}: ${e instanceof Error ? e.message : String(e)}`); return; }
  }
  if (give || had) log.info(`progressive: ${said} gives ${give ?? "itself"}`);
}

/** Every rule as what Link has asks: the chests' and the events'. */
function apply(): void {
  for (const c of chests) {
    if (pendingBags.has(familyOf(c.item))) continue;
    const tier = giveNow(c.item);
    const give = chestAmmo(tier)?.[0] ?? tier;
    set(chestRules, c.id, give === c.item ? null : give, { location: c.id }, `chest ${c.id} (${c.item})`);
  }
  if (!on) return;
  const want = new Map(giveRules(levelsNow()));
  FAMILIES.forEach((f, i) => {
    if (pendingBags.get(i)?.whole === false) return;
    for (const tier of f) for (const name of tier) set(eventRules, name, want.get(name) ?? null, { gives: name }, `an event's ${name}`);
  });
}

function readName(name: string): boolean {
  let n = 0;
  try { n = held(name) ?? 0; } catch { n = 0; }   // (no game data yet, or a name the pouch does not keep: none)
  if (n === count(name)) return false;
  counts.set(name, n);
  return true;
}

/** One family's names read now (a find put right, the net's look once a chest's scene is over: a few names). */
function readFamily(f: number): void {
  for (const tier of FAMILIES[f]) for (const name of tier) readName(name);
}

/** The level of a family before a find: the lowest of the last reads in play and now. */
export function levelBefore(f: number): number {
  return Math.min(level(f, count), ...history.map((h) => h[f]));
}

/** The family's level read now (its names read again). */
export function levelNow(f: number): number { readFamily(f); return level(f, count); }

/** A find of `item` that the mod grants (a check's item it swaps in: a pick-up's, a look's, a piece's), Link at
 *  `before` of its family before it (left out: levelBefore): the item to grant, or null for none (the find counted
 *  already, or the family was whole, or a tier the game put in above it could not be taken back). `ofChest`: the find is
 *  an upgrade chest's, judged by the net: whether it was told in a load's first seconds, and whether the game was told to
 *  give for it; any other is asked here. Not of a family, or Progressive items off: the item itself. */
export function resolveFound(item: string, before?: number | "proxy", ofChest?: { afterLoad: boolean; own: boolean }): string | null {
  // ("proxy": the item itself put nothing of the family in the bag, so what he has now is what he had. So too for a find
  //  of an earlier play, taken up again after a load: Longshot may have given again what was given since that save, and
  //  against the level of the take that looked like a tier ahead of its turn, and was taken away)
  const f = familyOf(item);
  if (!on || f < 0) return item;
  // (nothing taken back where the seed may not write: the giver that follows refuses there too, so nothing is lost.
  //  seedplay.ts)
  if (!mayWrite()) return item;
  // A proxy pickup grants no native tier. Its first real grant can be
  // newer than the oldest sample in the three-second chest history.
  const now = levelNow(f);
  // A second, independent scripted find can arrive before settle() has
  // retired the chest. Count only the tier we can see it delivered. The
  // chest's own correction always supplies its explicit pre-open level.
  const chest = before === undefined && bagFamilies.has(f) ? opened.find(o => o.family === f) : undefined;
  const prior = before ?? (chest && FAMILIES[f][chest.before]?.some(name => count(name) > 0)
    ? chest.before + 1 : levelBefore(f));
  const fam = FAMILIES[f];
  // (just after a load any level from before, one its giver kept too, may be the game before's, whose bag had less: against
  //  it the save's own tier seemed this find's, and was taken, or the find counted already. So what he has now is what he
  //  had, and nothing is ever taken: a tier too many is no harm, one lost is)
  const late = ofChest ? ofChest.afterLoad : justLoaded();
  const was = prior === "proxy" || late ? now : prior;
  const above = now > 0 ? fam[now - 1].find((n) => count(n) > 0) ?? fam[now - 1][0] : null;
  const fix = foundFix(f, was, now, above);
  const what = `progressive: ${item} found, ${fam[0][0]} family at ${was}, now ${now}`;
  // (its rule may still be the one set for a bag that had more, from before a death or a reload: it gave a tier above the
  //  next one, which stays, and the level reads from now on as if he had the one jumped over: that one is given)
  if (late && ofChest && typeof prior === "number" && prior < now && !fam[prior].some((name) => count(name) > 0)) {
    log.info(`${what}, before it ${prior}: a tier jumped over just after a load: ${tierAt(f, prior)} given, nothing taken back`);
    return tierAt(f, prior);
  }
  // (a chest that gave, and he has another level than before it: that was its tier. One that gave what he had is owed the next)
  if (late && ofChest?.own && now !== prior) {
    log.info(`${what}, before it ${prior}: the chest gave, just after a load: nothing more, nothing taken back`);
    return null;
  }
  if (fix.take) {
    let took = false;
    try { took = remove(fix.take); } catch (e) { log.warn(`${what}: ${fix.take} not taken back: ${e}`); }
    if (!took) { log.warn(`${what}: ${fix.take} came ahead of its turn and stays (not taken back): nothing more given`); return null; }
    readFamily(f);
    lastTold.delete(f); batches.get(f)?.tiers.delete(tierOf(fix.take));
    log.info(`${what}: ${fix.take} taken back (ahead of its turn)`);
    // A chest can supply the intended tier before the native upgrade.
    // Granting it again would trigger another progressive upgrade.
    if (fix.give && fam[was]?.some(name => count(name) > 0)) return null;
  }
  log.info(`${what}: ${fix.give ? `${fix.give} given` : "nothing more to give"}`);
  return fix.give;
}

/** Each family's upgrades told since the load, whoever gave them (a chest, a person, a sale, a grant): how many, and the
 *  last one's level, frame and played time. */
const landed = new Map<number, { n: number; level: number; frame: number; at: number }>();
function stepLanded(f: number, tier: number, frame: number): void {
  const was = landed.get(f);
  if (was?.frame === frame && was.level === tier + 1) return;   // (one item told by both its names)
  landed.set(f, { n: (was?.n ?? 0) + 1, level: tier + 1, frame, at: played });
}
/** How many of an item's family were told since the load. */
export const givesOf = (item: string): number => landed.get(familyOf(item))?.n ?? 0;
/** The level a family is at for a find now (pickswap.ts keeps it at the take): the lowest of the last 3 s, or the level of
 *  an upgrade told in them (4 s, to be sure of it), in the bag yet or not: levelAtPayment holds it to what he has then. */
export function levelForFind(item: string): number | undefined {
  const f = familyOf(item), last = landed.get(f);
  if (f < 0) return undefined;
  return last && last.at >= played - 240 ? Math.max(levelBefore(f), last.level) : levelBefore(f);
}
/** And at its payment: a step more for each upgrade of the family told since the take, never more than he has (bugs 1013,
 *  1015). A step above that is the find's own, which the game counted itself. */
export const levelAtPayment = (item: string, before: number | undefined, gives: number): number | undefined =>
  before === undefined ? undefined : Math.min(before + Math.max(0, givesOf(item) - gives), levelNow(familyOf(item)));

/** A chest opened just now, in play: its flag read open where the last read in play or a scene had it shut, Link in
 *  its map's folder (a load's flags are not an opening). */
export function chestOpened(was: boolean | null, now: boolean, mode: string | null, map: string | null, folder: string): boolean {
  return was === false && now && (mode === "play" || mode === "movie") && !!map && (map === folder || map.startsWith(folder + "_"));
}

function watchChests(): void {
  let mode: string | null = null, map: string | null = null;
  try { const s = state(); mode = s.mode; map = s.map; } catch { /* (no game yet) */ }
  for (const c of chests) {
    const flag = c.flag;
    if (!flag) continue;
    if (mode !== "play" && mode !== "movie") { chestOpen.set(c.id, null); continue; }
    let now = false;
    try { now = flags.has(flag) && flags.get(flag) === 1; } catch { now = false; }
    if (chestOpened(chestOpen.get(c.id) ?? null, now, mode, map, c.folder)) onChecked({ id: c.id });
    chestOpen.set(c.id, now);
  }
}

// A loose stick or nut also supplies a bag. Only a checked chest with
// the replacement rule earns a fill, and only after the native add.
const waitingFills = new Map<number, { id: string; at: number }>();
function fillChest(id: string, family: number): void {
  const small = FAMILIES[family][0][0];
  const ammo = chestAmmo(small);
  if (!ammo || chestRules.get(id)?.give !== ammo[0]) return;
  waitingFills.set(family, {id, at: clock});
  checkFills();
}

function checkFills(): void {
  for (const [family, { id, at }] of waitingFills) {
    if (clock - at > WAIT_MAX) { waitingFills.delete(family); continue; }
    const small = FAMILIES[family][0][0];
    const [item, capacity] = chestAmmo(small)!;
    const count = held(item);
    if ((held(small) ?? 0) <= 0 || count === null || count <= 0) continue;
    waitingFills.delete(family);
    if (pendingBags.delete(family)) {
      readFamily(family);
      refreshBags = true;
    }
    if (count >= capacity) continue;
    void grantResolved(item, { count: capacity - count, key: bagFillKey(seed, small) }).then(
      r => log.info(`progressive: ${id} filled ${small}: ${r}`),
      e => log.warn(`progressive: ${id} could not fill ${small}: ${e}`));
  }
}

function onChecked(e: { id: string }): void {
  const id = e.id.includes("/") ? e.id.slice(e.id.lastIndexOf("/") + 1) : e.id;
  const c = chests.find((x) => x.id === id);
  if (!c || opened.some((o) => o.id === id)) return;
  const f = familyOf(c.item);
  if (f < 0) return;
  const byLoad = known?.toldByLoad(id) ?? null, afterLoad = justLoaded();
  known?.mark(id);
  if (byLoad) {
    log.info(`progressive: ${c.item}'s chest ${id}: open in the save loaded${byLoad === "doubt" ? ", or just now (it keeps no list yet)" : ""}`);
    // (in doubt its bag is filled all the same: a chest really opened would leave it empty for good, and the load's gives
    //  at worst that one bag's sticks or nuts, once a save by the grant's key: no upgrade given or taken)
    if (byLoad === "doubt") fillChest(id, f);
    if (looked && !due.has(id)) settled(id);   // (too late to be judged with the others: nothing is owed for it)
    // (its marks come in only now, and its bag with them: what was read since the load may be the game before's, and
    //  against that a chest opened next would seem to have given a tier too many)
    history.length = 0;
    readAt = 0;
    return;
  }
  fillChest(id, f);
  if (!on) return;
  // A direct check after a pickup, without an intervening movie. The
  // chest still owes a tier even if the original pickup is in history.
  const bag = pendingBags.get(f);
  if (bag && (bag.sceneAt === null || bag.sceneAt === frame) && frame > bag.at &&
      FAMILIES[f][0].some(name => count(name) > 0)) {
    confirmTier(f, 1);
    pendingBags.delete(f);
    refreshBags = true;
  }
  const mine = claim(f);
  // (the lowest of the last 3 s: the pouch may take the item a little before the chest's flag is set)
  // A second chest can open before the previous one's settling delay ends.
  const prior = opened.findIndex(o => o.family === f);
  if (prior >= 0) {
    const expected = opened[prior].before + 1;
    readFamily(f);
    if (FAMILIES[f][expected - 1]?.some(name => count(name) > 0)) {
      const [done] = opened.splice(prior, 1);
      confirmTier(f, expected);
      gaveTier(done!);
      unpaid.delete(done!.id);   // (the note is written below, with this chest opened)
    }
  }
  const before = notedBefore(id, f, (mine.own ? 1 : 0) + mine.more.length);
  const had = (before ?? Math.min(levelBefore(f), mine.before)) + mine.more.length;
  opened.push({ id, family: f, before: had, at: clock, sawScene: false, afterLoad, own: mine.own, more: mine.more, noted: before !== null });
  due.delete(id);
  keepUnpaid();
  log.info(`progressive: ${c.item}'s chest ${id} opened, ${FAMILIES[f][0][0]} family at ${had}`);
}

/** The game gave an upgrade of a family itself: the newest opened chest's own first, any other a tier it had before. */
function gameGave(f: number, give: Give): void {
  const twice = toldTwice(lastGive.get(f), give);
  lastGive.set(f, give);
  if (twice) return;
  stepLanded(f, give.tier, give.at);
  toldStep(f, null, give.tier, give.at);
  const o = opened.filter((x) => x.family === f).pop(), told = unclaimed.get(f);
  if (!o && told) told.at.push(played);
  else if (!o) unclaimed.set(f, { level: level(f, count), at: [played], granted: false });
  else if (!o.own) o.own = true;
  else { o.more.push(played); o.before++; }
}

/** A chest's mark read just now, its own item told before it as a rule: that give claimed, and what the same scene gave
 *  besides. A give counted for the chest before this one, whose wait is not over, is given back by that one. */
function claim(f: number): { own: boolean; more: number[]; before: number } {
  const told = unclaimed.get(f);
  if (told) {
    unclaimed.delete(f);
    notBeside(f);   // (told among the gives counted here: the net gives what is missing)
    // (its level at the first give where the looks do not go back to it: none kept yet, right after a load, when the pouch
    //  may show the item already; or raised to a grant's tier)
    return { own: true, more: told.at.slice(1), before: told.granted || !history.length ? told.level : Infinity };
  }
  const o = opened.filter((x) => x.family === f).pop(), last = o?.more[o.more.length - 1];
  const own = !!o && last !== undefined && played - last < APART;
  if (own) { o.more.pop(); o.before--; }
  return { own, more: [], before: Infinity };
}

/** Gives no chest claimed by the end of their scene, a character's own: what Link has now is what he had before a find. */
function confirmGives(): void {
  for (const [f, { at }] of unclaimed) {
    if (played - at[at.length - 1] < APART) continue;
    unclaimed.delete(f);
    confirmTier(f, levelNow(f));
  }
}

// Samples older than a confirmed find cannot describe the next chest.
function confirmTier(f: number, tier: number): void {
  for (const sample of history) sample[f] = Math.max(sample[f], tier);
}

function settle(mode: string | null): void {
  if (!opened.length) return;
  for (let i = opened.length - 1; i >= 0; i--) {
    const o = opened[i];
    if (mode !== "play") o.sawScene = true;
    // (however long the scene: its text box may stay up for minutes, and given up then, a chest that gave nothing was taken
    //  for settled. The save's note has it meanwhile, with the level before it)
    if (!((o.sawScene || clock - o.at > NO_SCENE) && inPlaySince >= AFTER)) continue;
    opened.splice(i, 1);
    const after = levelNow(o.family);
    // (told of by the load beside others the save owes: whose the step is that he has, they are asked together, `payChests`)
    const beside = o.noted ? [...due.values()].find((d) => d.family === o.family && !d.asked) : undefined;
    if (beside && after === o.before + 1) { due.set(o.id, { family: o.family, base: beside.base, asked: false, told: o.own }); continue; }
    if (after === o.before + 1) {
      confirmTier(o.family, after);
      gaveTier(o);
      log.info(`progressive: ${o.id} gave its tier (${FAMILIES[o.family][0][0]} family ${o.before} -> ${after})`);
      settled(o.id);
      continue;
    }
    notBeside(o.family);
    // (nothing of the family: the next granted; a tier above it, the chest's own item when its reward and the event's
    //  rule both missed (its map loaded before the rule): taken back, and the next granted)
    const c = chests.find((x) => x.id === o.id);
    const give = c ? resolveFound(c.item, o.before, { afterLoad: o.afterLoad, own: o.own }) : null;
    if (!give) { settled(o.id); continue; }
    log.info(`progressive: ${o.id} gave ${after > o.before ? "a tier ahead of its turn" : "nothing new"} (${FAMILIES[o.family][0][0]} family ${o.before} -> ${after}): granting ${give}`);
    askNet(o.id, o.family, o.before - beforeDue(o.family, 0) + (o.own ? 1 : 0), give, o.own);
  }
}

// (every family's names, read a few a frame: all at once, with the upgrade chests' flags read in the same frame, took
//  up to 3 ms on the willow-woods mod's PC, past the 5 ms a mod's update may take on a PC half as fast, 2026-12-07. A
//  round's reads stop for the frame once READ_MS is spent)
const NAMES: readonly string[] = FAMILIES.flatMap((f) => f.flatMap((tier) => [...tier]));
const READ_MS = 0.5;
let readAt = -1;          // (the next name of the round under way; -1: none)
let roundChanged = false;

function step(f?: { dt?: number }): void {
  frame++;
  const t = ticks(f?.dt), was = clock;
  clock += t;
  stepOpened(t);
  if (waitingFills.size) checkFills();
  let mode: string | null = null;
  try { mode = state().mode; } catch { mode = null; }
  inPlaySince = mode === "play" ? inPlaySince + t : 0;
  if (mode === "play") played += t;
  // A granted item can appear in the pouch one frame after its notification.
  // Refresh before the next chest, even between the normal inventory scans.
  if (delivered.size) {
    for (const [family, tier] of delivered) {
      const visible = Math.min(tier, levelNow(family));
      const prior = opened.findIndex(o => o.family === family);
      // A separate script reward can arrive before the chest's delayed check.
      // Retire the check only if the chest's own lower tier is also present.
      if (prior >= 0) {
        const index = opened[prior].before;
        if (visible > index + 1 && FAMILIES[family][index]?.some(name => count(name) > 0)) {
          const [done] = opened.splice(prior, 1);
          gaveTier(done!);
          settled(done!.id);
        }
      }
      confirmTier(family, visible);
    }
    delivered.clear();
    for (const fn of listeners) { try { fn(); } catch (e) { log.warn(`progressive: ${e}`); } }
    refreshBags = true;
  }
  // "play" can persist before a movie or return in its middle. A pause
  // in the movie cannot prove that the player found a second bag.
  for (const [family, bag] of pendingBags) {
    const pickup = pickupFrames.get(family);
    if (pickup !== undefined && Math.abs(pickup - bag.at) <= 1 &&
        bag.sceneAt === null && !opened.some(o => o.family === family) && levelNow(family) === 1) {
      confirmTier(family, 1);
      pendingBags.delete(family);
      pickupFrames.delete(family);
      refreshBags = true;
      continue;
    }
    if (mode === "movie" && bag.sceneAt === null) bag.sceneAt = frame;
    if (mode !== "play") continue;
    const p = player.state()?.position, start = bag.position;
    const moved = p && start && Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z) > 2;
    const left = state().map !== bag.map || (bag.sceneAt === null && moved);
    // Bound a missing event by the same timeout as a lost chest scene.
    // Never turn the timeout alone into a confirmed reward.
    if (!left && clock - bag.since <= WAIT_MAX) continue;
    if (left && !opened.some(o => o.family === family) && levelNow(family) === 1) confirmTier(family, 1);
    pendingBags.delete(family);
    refreshBags = true;
  }
  if (refreshBags) { refreshBags = false; apply(); }
  if (unclaimed.size) confirmGives();
  settle(mode);
  if (batches.size || owed.length) payOwed();
  if (known) payChests();
  if (roundOver(was + 5, clock + 5, 10)) watchChests();   // (on frames of their own, not with a round's first reads)
  // (on the title the pouch says nothing, and it may be a standstill's or a long scene's, standstill.ts: read as nothing held,
  //  an upgrade chest gave the first tier again after it. What he had stands until he can be asked)
  if (mode === "title") return;
  if (readAt < 0 && roundOver(was, clock, EVERY)) { readAt = 0; roundChanged = false; }
  if (readAt < 0) return;
  const t0 = time.now();
  while (readAt < NAMES.length) {
    if (readName(NAMES[readAt++])) roundChanged = true;
    if (time.now() - t0 > READ_MS) break;
  }
  if (readAt < NAMES.length) return;   // (the rest in the next frames)
  readAt = -1;
  completedReads++;
  // (kept in play only: a get scene longer than HISTORY's rounds would push out what Link had before it. None in a load's
  //  first seconds: the bag read then may be the game before's, and a find would be judged by it for as long as it is kept)
  if (mode === "play" && sinceLoad >= SETTLE) {
    history.push(levelsNow());
    if (history.length > HISTORY) history.shift();
    if (known) keepUnpaid();
  }
  if (roundChanged) {
    apply();
    log.info(`progressive: ${FAMILIES.map((f, i) => `${f[0][0].replace(/^Item_/, "")} ${level(i, count)}`).join(", ")}`);
    for (const fn of listeners) { try { fn(); } catch (e) { log.warn(`progressive: ${e}`); } }
  }
}

/** Track upgrade chests and event rewards for this seed. `behind`, `times`: a test's own (the fake game lists no slots). */
export function startProgressive(seedId: string, isOn: boolean, list: readonly UpgradeChest[], behind = notesBehind, times = playTimes): void {
  playedTimes = times;
  on = isOn;
  seed = seedId;
  chests = list.filter(c => on ? familyOf(c.item) >= 0 : !!chestAmmo(c.item))
    .map((c) => ({ ...c, flag: chestFlag({ name: "chest", id: c.id }) }));   // (its open flag, worked out once)
  apply();   // (as for nothing held: the first round of reads, a few frames on, puts them as Link's items ask)
  saveLoaded.on((e) => { sinceLoad = e.slot !== null ? 0 : Infinity; });
  followOpened(behind);
  seedChecked.on(onChecked);
  saveLoaded.on(() => waitingFills.clear());
  if (!on) {
    if (chests.length) {
      saveLoaded.on(() => chestOpen.clear());
      seedUpdate.on(({ dt }) => {
        const was = clock, t = ticks(dt);
        clock += t;
        stepOpened(t);
        if (roundOver(was + 5, clock + 5, 10)) watchChests();
        if (waitingFills.size) checkFills();
      });
    }
    return;
  }
  // (`gaveIn`: the game's frame it was given in, state().frame, for one held back and told later: seedplay.ts)
  seedGranted.on((e, gaveIn?: number) => {
    if (!e.currentSave || e.count <= 0) return;
    const at = gaveIn ?? state().frame;
    if (e.reason === "pickedUp" && !e.mod && state().mode === "play") {
      const family = pickupFamilies.get(pickupAmmo(e.item) ?? "");
      if (family !== undefined) pickupFrames.set(family, frame);
    }
    const f = familyOf(e.item);
    // (a sale is told as "bought", seen in the game: unheard, an upgrade bought and one found within 3 s lost one, bug 831)
    if ((e.reason === "event" || e.reason === "bought") && !e.mod) {
      // (a first stick or nut bag is told as put back, its ammunition as the event's)
      const bag = f < 0 ? pickupFamilies.get(e.item) : undefined;
      if (f >= 0) gameGave(f, { tier: tierOf(e.item), name: e.item, at });
      else if (bag !== undefined && at - (bagAt.get(bag) ?? -9) <= 1) {
        bagAt.delete(bag);
        gameGave(bag, { tier: 0, name: e.item, at });
        // (sticks or nuts that brought their bag are the whole give, no event of the bag's own follows: held on, an upgrade
        //  from the next person gave the first bag again, bug 1152. The events' rules alone: a chest's stands till its mark,
        //  which asks it whether to fill the bag, fillChest. Not bombs: a Bomb Bag's own event comes after them, bug 576.
        //  Known: ammunition told before its bag ends nothing here, and the first bag comes again as before)
        const hold = e.item === "Item_Bomb" ? undefined : pendingBags.get(bag);
        if (hold) { hold.whole = true; refreshBags = true; }
      }
    }
    if (f < 0) return;
    if (e.reason === "putBack" && bagFamilies.has(f)) {
      bagAt.set(f, at);
      pendingBags.set(f, bagOrigin());
      inPlaySince = 0;
    }
    if (e.reason === "event" && pendingBags.delete(f)) refreshBags = true;
    if (e.mod && e.reason === "script") {
      stepLanded(f, tierOf(e.item), at);
      delivered.set(f, Math.max(delivered.get(f) ?? 0, tierOf(e.item) + 1));
      const told = unclaimed.get(f);
      if (told) { told.at.push(played); told.granted = true; }
      if (e.mod === MOD_ID && e.key) toldStep(f, e.key, tierOf(e.item), at);
    }
  });
  // (another save loaded: its own pouch; what was seen before is not its)
  saveLoaded.on(() => {
    pendingBags.clear(); pickupFrames.clear(); delivered.clear(); unclaimed.clear(); lastGive.clear(); bagAt.clear();
    landed.clear();
    // (the chests' rules set again, and what Link has read at once: a rule held back for a bag just picked up was let go
    //  here and never set, and stayed the old bag's while the save loaded held the same)
    refreshBags = true; readAt = 0;
    history.length = 0; opened.length = 0; chestOpen.clear();
  });
  seedLoaded.on((e) => { loadOwed(e.slot); loadUnpaid(); });
  seedUpdate.on(step);
  log.info(`progressive: on, ${chests.length} chests hold an upgrade`);
}

export function reportProgressive(give: string, id: string, r: string, say: (text: string) => void): void {
  log.info(`progressive: ${give} for ${id}: ${String(r)}`);
  if (r !== "given") return;
  try { say(`Got: ${itemWords(give)}`); } catch { /* (no HUD now) */ }
}
