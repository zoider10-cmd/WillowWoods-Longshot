// The R item wheel with one usable item (bug 57), without a code patch. The game opens its Quick Select wheel only when
// Link has two or more items his age can use (Willow Woods lowered that count with a code patch, willow-woods-wheel);
// in the original order a child always has the Slingshot and more by then, a shuffle doesn't, and with one item it had
// to be put on ZR from the pause menu. Here: when Link holds exactly one item his age can use on the wheel and nothing
// is assigned, the mod assigns it (items.selectNativeItem, the wheel's own operation; state.write and items.read, held
// already). Looked at on a new game or a save's load, on each item that reaches Link, and on a change of age. A choice
// the player made is kept. An unusable adult Hammer on a child's button can block even the Weird Egg (#301).

import { flags, state, update } from "longshot/game";
import { granted, nativeItemEligible, nativeItemSelected, selectNativeItem } from "longshot/items";
import { save } from "longshot/storage";
import log from "longshot/log";

/** The items the game's Quick Select lists, by the names it answers to (Longshot's travel.rs inventory names and its
 *  equipment-magic-hooks.md: the bow as Weapon_Range_Bow, each elemental arrow its own; bottles by their contents; the
 *  trade items). A name the game doesn't list is answered "not eligible", never an error. */
export const WHEEL_ITEMS: readonly string[] = [
  "Item_DekuStick", "Item_DekuNut", "Item_Bomb", "Item_Bombchu", "Weapon_Range_SlingShot", "Weapon_Range_Bow",
  "Item_Arrow_Fire", "Item_Arrow_Ice", "Item_Arrow_Light", "Item_DinFire", "Item_FaroreWind", "Item_NayruLove",
  "Item_Ocarina_Fairy", "Item_Ocarina_Time", "Item_Hookshot", "Item_Longshot", "Item_Boomerang", "Item_GlassTruth",
  "Item_MagicBean", "Item_Hammer",
  "Item_Bottle", "Item_Bottle_BigPoe", "Item_Bottle_BlueFire", "Item_Bottle_BluePotion", "Item_Bottle_Bug",
  "Item_Bottle_Fairy", "Item_Bottle_Fish", "Item_Bottle_GreenPotion", "Item_Bottle_HalfMilk", "Item_Bottle_Letter",
  "Item_Bottle_Milk", "Item_Bottle_Poe", "Item_Bottle_RedPotion",
  "Item_ZeldaLetter", "Item_WeirdEgg", "Item_PocketEgg", "Item_PocketCucco", "Item_AlarmCucco", "Item_CojiroCucco",
  "Item_OddMushroom", "Item_OddPowder", "Item_PoacherSaw", "Item_BrokenSword", "Item_Prescription", "Item_EyeballFrog",
  "Item_EyeDrop", "Item_ClaimCheck",
];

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
}

// The borrowed item appears on the HUD while the native slot still says Empty.
// Check the game itself before assigning anything during a round.
function gameStep(): string | null {
  const map = state().map;
  if (map !== "Market_Child" && map !== "KakarikoVillage_Adult") return "Ready";
  try {
    if (map === "Market_Child") {
      const bowling = flags.enumValue("Step_MiniGame_BombchuBowling");
      if (busy(bowling)) return bowling;
    }
    return flags.enumValue("Step_MiniGame_HitTarget");
  } catch { return null; }
}

const busy = (step: string | null) => step === null || step === "Playing" || step === "Retry" || step === "Finish";

const GAME_IO: WheelIo = {
  eligible: (item) => nativeItemEligible(item),
  selected: (item) => nativeItemSelected(item),
  select: (item) => selectNativeItem(item),
  state: () => state(),
  gameStep,
};

/** Frames between looks while one is wanted (a get scene, a load or a change of age settles first). */
export const LOOK_EVERY = 20;
/** Looks before a wanted one is given up (about 20 s at 60 frames): the next item, load or age asks again. */
export const LOOKS = 60;

/** One look: assigns the one usable item when nothing is assigned. Whether the look is done (false: ask again). */
export function lookOnce(io: WheelIo, waitForGift = false): boolean {
  if (io.gameStep && busy(io.gameStep())) return false;
  // (the usable ones first, stopping at a second: then the game's own wheel opens and nothing more is asked; the
  //  assignment asked only when one is usable. A frame's script has little CPU time: few calls in most looks)
  const eligible: Record<string, Answer> = {}, selected: Record<string, Answer> = {};
  let usable = 0;
  for (const n of WHEEL_ITEMS) {
    let e: Answer = null;
    try { e = io.eligible(n); } catch { e = null; }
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
  // The native selection query can return true for an item the wheel won't let this age use.
  // Don't apply this to a player's ordinary empty-ammo choice.
  if (selected.Item_Hammer && eligible.Item_Hammer === false && io.state().age === "child") selected.Item_Hammer = false;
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
  let wanted = true, looks = 0, frames = 0, age: string | null = null, wasPlaying = false;
  const want = (): void => { wanted = true; looks = 0; frames = 0; };
  granted.on(() => want());
  save.loaded.on(() => want());
  update.on(() => {
    let st;
    try { st = io.state(); } catch { return; }
    if (st.age && st.age !== age) { age = st.age; want(); }
    if (st.loading || st.mode !== "play") { wasPlaying = false; return; }
    if (!wasPlaying) { wasPlaying = true; want(); }
    if (!wanted) return;
    if (++frames < LOOK_EVERY) return;
    frames = 0;
    // Inventory can lag the event. Give it up to four checks after play resumes.
    if (lookOnce(io, looks < 3) || ++looks >= LOOKS) wanted = false;
  });
}
