// The R item wheel with one usable item (bug 57), without a code patch. The game opens its Quick Select wheel only when
// Link has two or more items his age can use (Willow Woods lowered that count with a code patch, willow-woods-wheel);
// in the original order a child always has the Slingshot and more by then, a shuffle doesn't, and with one item it had
// to be put on ZR from the pause menu. Here: when Link holds exactly one item his age can use on the wheel and nothing
// is assigned, the mod assigns it (items.selectNativeItem, the wheel's own operation; state.write and items.read, held
// already). Looked at on a new game or a save's load, on each item that reaches Link, and on a change of age. A choice
// the player made is kept; an item his age can never use is none (AGE_ONLY: an adult's Hammer on a child's button
// blocked even the Weird Egg, #301; the game itself puts a Bow a child finds there, bug 1054), and bombs with no bag or
// magic arrows with no Bow are none either, whoever put them there (bugs 1074, 1076: cannotWork).

import { flags, state, update } from "longshot/game";
import { granted, held as holds, nativeItemEligible, nativeItemSelected, selectNativeItem } from "longshot/items";
import { noBagFor } from "./ammo.ts";
import { BOWS } from "./holders.ts";
import log from "longshot/log";
import { seedGranted, seedLoaded, seedUpdateAsleepToo } from "./seedplay.ts";

/** The items the game's Quick Select lists, by the names it answers to (Longshot's travel.rs inventory names and its
 *  equipment-magic-hooks.md: the bow as Weapon_Range_Bow, each elemental arrow its own; bottles by their contents; the
 *  trade items). A name the game doesn't list is answered "not eligible", never an error. */
export const WHEEL_ITEMS: readonly string[] = [
  "Item_DekuStick", "Item_DekuNut", "Item_Bomb", "Item_Bombchu", "Weapon_Range_SlingShot", "Weapon_Range_Bow",
  "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_DinFire", "Item_FaroreWind", "Item_NayruLove",
  "Item_Ocarina_Fairy", "Item_Ocarina_Time", "Item_Hookshot", "Item_Longshot", "Item_Boomerang", "Item_GlassTruth",
  "Item_MagicBean", "Item_Hammer", "Item_ScrubBusinessSeed",
  "Item_Bottle", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_BluePotion", "Item_Bottle_Bug",
  "Item_Bottle_Fairy", "Item_Bottle_Fish", "Item_Bottle_GreenPotion", "Item_Bottle_HalfMilk", "Item_Bottle_Letter",
  "Item_Bottle_Milk", "Item_Bottle_Poe", "Item_Bottle_RedPotion",
  "Item_ZeldaLetter", "Item_WeirdEgg", "Item_PocketEgg", "Item_PocketCucco", "Item_AlarmCucco", "Item_CojiroCucco",
  "Item_OddMushroom", "Item_OddPowder", "Item_PoacherSaw", "Item_BrokenSword", "Item_Prescription", "Item_EyeballFrog",
  "Item_EyeDrop", "Item_ClaimCheck",
];

/** Those of them only one age can ever use, by the game's own marks (UI/Pouch/PouchTable's IsUsableAdult and IsUsableChild;
 *  tools/test_wheel_ages.py asks the game's file). The others are marked for both, or are not in that table (Item_GlassTruth). */
export const AGE_ONLY: Readonly<Record<"adult" | "child", readonly string[]>> = {
  adult: [
    "Weapon_Range_Bow", "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_Hookshot", "Item_Longshot", "Item_Hammer",
    "Item_PocketEgg", "Item_PocketCucco", "Item_CojiroCucco", "Item_OddMushroom", "Item_OddPowder", "Item_PoacherSaw",
    "Item_BrokenSword", "Item_Prescription", "Item_EyeballFrog", "Item_EyeDrop", "Item_ClaimCheck",
  ],
  child: [
    "Item_DekuStick", "Weapon_Range_SlingShot", "Item_Boomerang", "Item_MagicBean", "Item_Ocarina_Fairy", "Item_ZeldaLetter",
    "Item_WeirdEgg", "Item_AlarmCucco",
  ],
};

/** What the game puts on an empty button though it cannot work yet (both seen, 12-25): 'Bombs' taken with no Bomb Bag, which
 *  give none, and an adult's magic arrows with no Bow. The game lists the bombs as usable all the while, the arrows once
 *  another item is on the button. No other item of the wheel comes without what it needs: the Slingshot and the Bow bring
 *  their holders (holders.ts), the first stick and nut their bag. And Business Scrub Seeds with none left (bug
 *  1192): before they were in the list, such never kept the one item that works off the button. */
const NEEDY: readonly string[] = ["Item_Bomb", "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_ScrubBusinessSeed"];
/** Whether this one surely cannot work: bombs with none held and no bag (merely used up, they have one), arrows with no Bow,
 *  Business Scrub Seeds with none held.
 *  A count not known is no. While exactly one other item works, such an item on the button gives way to it at the next look,
 *  whoever put it there: who did can't be told for sure (the button may be read empty in between), and the price is small: a
 *  player who puts it back on sees it go again. */
export function cannotWork(item: string, have: (item: string) => number | null): boolean {
  if (!NEEDY.includes(item)) return false;
  try { return item === "Item_ScrubBusinessSeed" ? have(item) === 0 : item === "Item_Bomb" ? have(item) === 0 && noBagFor(item, have) : BOWS.every((b) => have(b) === 0); } catch { return false; }
}

export type Answer = boolean | null;

/** What to do now: the one item to assign, null for nothing ("can't say" from the game also nothing, and asked again). */
export function oneToAssign(eligible: Readonly<Record<string, Answer>>, selected: Readonly<Record<string, Answer>>):
  { item: string | null; sure: boolean } {
  const names = Object.keys(eligible);
  if (names.some((n) => eligible[n] === null || selected[n] === null)) return { item: null, sure: false };
  if (names.some((n) => selected[n] === true)) return { item: null, sure: true };   // (a choice made: kept)
  const usable = names.filter((n) => eligible[n] === true);
  return { item: usable.length === 1 ? usable[0] : null, sure: true };
}

export interface WheelIo {
  eligible(item: string): Answer;
  selected(item: string): Answer;
  select(item: string): boolean;
  state(): { mode: string; age: string | null; loading: boolean };
  gameStep?(): string | null;
  /** cannotWork, by what Link has now */
  dud?(item: string): boolean;
}

// The borrowed item appears on the HUD while the native slot still says Empty.
// Check the game itself before assigning anything during a round.
/** The games that lend Link an item, by their quests, each in the maps it is played in: all four that the game's own scenes
 *  lend one in, for a child or an adult (the adult's village has a second map once three temples are done). Each quest's
 *  step goes back to Ready in the scene that takes the item back, or goes at a load; one left behind counts in no other map
 *  (tools/test_wheel_loans.py asks the game's own files all of it). */
const LOANS: Readonly<Record<string, readonly string[]>> = {
  Market_Child: ["Step_MiniGame_BombchuBowling", "Step_MiniGame_HitTarget"],
  KakarikoVillage_Adult: ["Step_MiniGame_HitTarget"],
  KakarikoVillage_Adult_Alternative: ["Step_MiniGame_HitTarget"],
  HyruleField_Child: ["Step_MiniGame_Fishing"],
  HyruleField_Adult: ["Step_MiniGame_Fishing"],
  GerudoFortress_Adult: ["Step_Minigame_HorsebackArchery"],
};
/** Those whose map is far larger than the game played in it: a step that cannot be told (Longshot could not read the
 *  game's list, or the value is none of the quest's names: both can last) is no round, or the button would stay empty in
 *  all of Hyrule Field. */
const WIDE: readonly string[] = ["Step_MiniGame_Fishing", "Step_Minigame_HorsebackArchery"];
function gameStep(): string | null {
  let map: string | null;
  try { map = state().map; } catch { return null; }
  for (const quest of LOANS[map ?? ""] ?? []) {
    let step: string | null = null;
    try { step = flags.enumValue(quest); } catch { /* (not told) */ }
    if (step === null && WIDE.includes(quest)) continue;
    if (busy(step)) return step;
  }
  return "Ready";
}

// (Step01: the fishing pond's only step but Ready)
const busy = (step: string | null) => step === null || step === "Playing" || step === "Retry" || step === "Finish" || step === "Step01";
/** Whether a round of a game that lends Link an item is on (LOANS; or it can't be told). */
export const roundOn = (): boolean => busy(gameStep());

/** The map, whether a game in it lends ammunition, and whether a round of one is *told* to be on (ammo.ts).
 *  Not roundOn: a step that can't be told is none, nor is the fishing pond's (it lends the rod alone, and one
 *  left behind would last in all of Hyrule Field). */
export function roundTold(): { map: string | null; lends: boolean; on: boolean } {
  let map: string | null = null;
  try { map = state().map; } catch { /* (not told) */ }
  const games = (LOANS[map ?? ""] ?? []).filter((quest) => quest !== "Step_MiniGame_Fishing");
  const on = games.some((quest) => {
    try { const step = flags.enumValue(quest); return step !== null && busy(step); } catch { return false; }
  });
  return { map, lends: games.length > 0, on };
}

const GAME_IO: WheelIo = {
  eligible: (item) => nativeItemEligible(item),
  selected: (item) => nativeItemSelected(item),
  select: (item) => selectNativeItem(item),
  state: () => state(),
  gameStep,
  dud: (item) => cannotWork(item, (n) => holds(n)),
};

/** Frames between looks while one is wanted (a get scene, a load or a change of age settles first). */
export const LOOK_EVERY = 20;
/** Looks before a wanted one is given up (about 20 s at 60 frames): the next item, load or age asks again. */
export const LOOKS = 60;

/** Whether a game's round holds the wheel now. */
const held = (io: WheelIo): boolean => !!io.gameStep && busy(io.gameStep());

/** One look: assigns the one usable item when nothing is assigned. Whether the look is done (false: ask again). */
export function lookOnce(io: WheelIo, waitForGift = false): boolean {
  return !held(io) && look(io, waitForGift);
}
function look(io: WheelIo, waitForGift: boolean): boolean {
  // (the usable ones first, stopping at a second: then the game's own wheel opens and nothing more is asked; the
  //  assignment asked only when one is usable. A frame's script has little CPU time: few calls in most looks)
  const eligible: Record<string, Answer> = {}, selected: Record<string, Answer> = {};
  let usable = 0;
  for (const n of WHEEL_ITEMS) {
    let e: Answer = null;
    try { e = io.eligible(n); } catch { e = null; }
    // (nothing he can use: one thing that works beside it is his one usable item)
    if (e === true && io.dud?.(n)) e = false;
    eligible[n] = e;
    if (e === true && ++usable >= 2) {
      log.info(`wheel check: at least two usable [${Object.keys(eligible).filter(k => eligible[k]).join(", ")}], keeping the player's choice`);
      return true;
    }
  }
  for (const n of usable === 1 ? WHEEL_ITEMS : []) {
    let s: Answer = null;
    try { s = io.selected(n); } catch { s = null; }
    selected[n] = s;
  }
  const names = Object.keys(eligible);
  const usableNames = names.filter(n => eligible[n] === true);
  const on = names.filter(n => selected[n] === true);
  log.info(`wheel check: usable [${usableNames.join(", ")}], assigned [${usable ? on.join(", ") : "not checked"}]`);
  if (usable !== 1) return !waitForGift && !Object.values(eligible).includes(null);
  // The native selection query can return true for an item the wheel won't let this age use: no choice of his.
  // Don't apply this to a player's ordinary empty-ammo choice (an item of his own age), nor to one the game does let him use.
  const age = on.length ? io.state().age : null;
  for (const n of age === "child" ? AGE_ONLY.adult : age === "adult" ? AGE_ONLY.child : [])
    if (selected[n] && eligible[n] === false) selected[n] = false;
  // (a merchant refused gives the last seed back: the first looks after the talk wait for it)
  if (waitForGift && on.includes("Item_ScrubBusinessSeed") && io.dud?.("Item_ScrubBusinessSeed")) return false;
  for (const n of on) if (io.dud?.(n)) selected[n] = false;
  const r = oneToAssign(eligible, selected);
  if (!r.sure) return false;
  if (!r.item) return true;
  let ok = false;
  try { ok = io.select(r.item); } catch (e) { log.warn(`wheel: ${r.item} not assigned: ${e}`); }
  log.info(`wheel: ${r.item} the one usable item, ${on.length ? "replacing " + on.join(", ") : "nothing assigned"}: ${ok ? "assigned" : "not assigned (asked again)"}`);
  return ok;
}

let started = false;

/** Starts the watch. Once a session (its listeners are not added twice). */
export function startWheel(io: WheelIo = GAME_IO): void {
  if (started) return;
  started = true;
  log.info("wheel on: the one usable item put on the button when nothing is (bug 57)");
  const watch = new WheelWatch(io);
  seedGranted.on(() => watch.want());
  seedLoaded.on(() => watch.want());
  seedUpdateAsleepToo.on(() => watch.frame());
}

/** The watch itself, a frame at a time. */
export class WheelWatch {
  private wanted = true;
  private looks = 0;
  private frames = 0;
  private age: string | null = null;
  private wasPlaying = false;
  constructor(private readonly io: WheelIo) {}
  want(): void { this.wanted = true; this.looks = 0; this.frames = 0; }
  frame(): void {
    let st;
    try { st = this.io.state(); } catch { return; }
    if (st.age && st.age !== this.age) { this.age = st.age; this.want(); }
    if (st.loading || st.mode !== "play") { this.wasPlaying = false; return; }
    if (!this.wasPlaying) { this.wasPlaying = true; this.want(); }
    if (!this.wanted) return;
    if (++this.frames < LOOK_EVERY) return;
    this.frames = 0;
    // (a round lasts minutes: it counts as no look, so the wish lives on to its end. One step read each LOOK_EVERY frames)
    if (held(this.io)) return;
    // Inventory can lag the event. Give it up to four checks after play resumes.
    if (look(this.io, this.looks < 3) || ++this.looks >= LOOKS) this.wanted = false;
  }
}
