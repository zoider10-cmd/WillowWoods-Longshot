import { grantResolved as grant, onItsWay, startOnWay } from "./holders.ts";
// Shuffle the Master Sword (rando_master_sword 1, the owner's setting; rando_seed.py MASTER_GIFT 12610): the sword is an
// item of the shuffle and the first trip through time a check, the pedestal's. No placement of the game's gives it (a gift
// of the first trip), so no reward rule can give its item. Ported from the willow-woods mod's src/pedestal.ts
// (willow-woods/src/pedestal.ts at 34d1f89f), as Willow Woods's game code gave it
// (host/hos_main.c oot_pedestal_give): the first time young Link turns adult in the Temple of Time (the Market's folder),
// once the trip is over and he is in play, the pedestal's item is granted, once (the grant's key, and the save's own
// record, which the Checks page reads for its tick). With Way 2's door by the Song of Time the trip is the sword pull's
// age switch (swordpull.ts); the game's own drawing at the quest's Step06 is a trip too. The adult's sword slot is left
// empty by the era_sword fix (make_fixes.py: era_sword_fix with master, the step that gives an empty adult's slot the
// Master Sword passed over), so he has no sword until he finds it; the line at the trip says what he holds.
// Pure but for `startPedestal`: the frame's logic runs on a game of the caller's (test/pedestal.test.ts).

import { flags, state, update } from "longshot/game";
import { clearEquipment, held, setEquipment } from "longshot/items";
import player from "longshot/player";
import { SWORD } from "./swordpull.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import log from "longshot/log";
import { grantCount } from "./keys.ts";
import { givable } from "./ammo.ts";
import { resolveFound } from "./progressive.ts";
import { banner } from "./swaps.ts";
import { adultStartBusy, adultStartDue } from "./adultstart.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";
import { ticks } from "./playclock.ts";

/** The save's record: the pedestal's item given (the willow-woods mod's key). */
export const PEDESTAL_KEY = "pedestal";
/** The save's record: the first trip made, its item not given yet (bug 663: in memory alone, a save made as Link arrived
 *  and loaded again had an adult Link and no item, until another trip). */
export const TRIP_KEY = "pedestalTrip";
/** The save's record: Link's age when he was last seen in play, noted by this file and rauru.ts. */
export const AGE_KEY = "ageSeen";
/** The trip of a save made while its arrival still loaded: an adult Link, and no note of the trip, which is seen in play
 *  alone. The save's own last age tells it: a child's, with Link an adult where the trip leads once he has been in play
 *  AFTER ticks since the load (its first frames may still say the play before it). `due`: a new game's own switch to an
 *  adult is not over (adultstart.ts): no age is noted before it is, and nothing is told from one. */
export class AgeSeen {
  private seen: string | null = null;
  private told = false;
  private inPlay = 0;
  constructor(private readonly io: { ageSeen?(): string | null; keepAge?(age: string): void; startDue?(): boolean }) { this.loaded(); }
  loaded(): void {
    try { this.seen = this.io.ageSeen?.() ?? null; } catch { this.seen = null; }
    this.told = false;
    this.inPlay = 0;
  }
  /** Each frame; true once, when this save's trip was made as it was saved. */
  step(st: { mode: string; loading: boolean; map: string | null; age?: string | null }, t: number): boolean {
    if (!this.io.keepAge) return false;
    const age = st.age;
    if (st.loading || st.mode !== "play" || !age) { this.inPlay = 0; return false; }
    if ((this.inPlay += t) < AFTER || (this.told && age === this.seen)) return false;
    let due = true;
    try { due = this.io.startDue?.() === true; } catch { due = true; }
    if (due) return false;
    const trip = !this.told && isTrip(this.seen, age, st.map);
    this.told = true;
    if (age !== this.seen) {
      this.seen = age;
      try { this.io.keepAge(age); } catch (e) { log.warn(`pedestal: Link's age not kept: ${e}`); }
    }
    return trip;
  }
}

/** Ticks (sixtieths of a second, playclock.ts) in play as an adult after the trip before the item is given (the willow-woods mod's AFTER). */
export const AFTER = 45;
/** Frames in play his own sword is offered back to his hand. */
const PUT_BACK_TRIES = 300;

/** The names makeSeed's pool gives that the pouch takes by another (checks.ts REAL_ITEM, seed_to_mod.py's). */
const REAL_ITEM: Readonly<Record<string, string>> = { Item_Sword_Master: "Weapon_Sword_Master",
  Item_HeldOcarina_Fairy: "Item_Ocarina_Fairy", Item_HeldOcarina_Time: "Item_Ocarina_Time" };
/** The pedestal's item as items.grant takes it. */
export const pedestalItem = (item: string): string => (Object.prototype.hasOwnProperty.call(REAL_ITEM, item) ? REAL_ITEM[item] : item);

/** Whether a change of age is the trip through time at the pedestal: a child, then an adult, in the Market or the first story visit to the Sage Room. */
export function isTrip(was: string | null, now: string | null, map: string | null): boolean {
  return was === "child" && now === "adult" && (map === "SageRoom" || !!map?.startsWith("Market"));
}

/** What the pedestal reads of the game and does in it: Longshot's, or a test's own. */
export interface PedestalIo {
  state(): { mode: string; loading: boolean; map: string | null; age?: string | null };
  /** the save's record read (true: given in this save) */
  load(): boolean;
  keep(): void;
  /** the save's record of a trip made and not paid (TRIP_KEY), read and written */
  trip?(): boolean;
  keepTrip?(): void;
  /** Link's age as the save last had it (AGE_KEY), and whether a new game's own switch is still to be made or under way */
  ageSeen?(): string | null;
  keepAge?(age: string): void;
  startDue?(): boolean;
  /** grants the item by its key; the Promise's answer is logged. `left`: for a trip of an earlier play of this save */
  give(item: string, key: string, left?: boolean): Promise<unknown>;
  /** what the trip left in Link's hands, for the log (the sword slots) */
  holds?(): string;
  nearSword?(map: string): boolean;
  swordCount?(): number | null;
  weapon?(): string | null;
  clearSword?(): void;
  /** takes what the sword's slot names off, and puts a sword there: whether the game took it */
  takeOff?(): boolean;
  putOn?(item: string): boolean;
  /** an adult start's own switch is under way (adultstart.ts): an age change then is no trip */
  startSwitch?(): boolean;
}

/** The pedestal's check: one a seed in force whose pedestal is a check. */
export class Pedestal {
  given = false;
  private age: string | null = null;
  private trip = false;
  private inPlay = 0;
  private beside = false;
  private pendingClear = false;
  private arrived = false;
  private quiet = 0;
  /** his own sword, taken off to clear his hand of the scene's: put back as soon as the game takes it */
  private back: { item: string; tries: number; bare: boolean } | null = null;
  /** the trip was made in an earlier play of this save */
  private left = false;
  private readonly ages: AgeSeen;
  constructor(readonly seed: string, readonly item: string, private readonly io: PedestalIo) { this.ages = new AgeSeen(io); this.load(); }

  /** A save read, or a new game: the records read again, the age forgotten (a load is no trip). */
  load(): void {
    try { this.given = this.io.load(); } catch { this.given = false; }
    this.age = null;
    try { this.trip = !this.given && this.io.trip?.() === true; } catch { this.trip = false; }
    this.left = this.trip;
    this.ages.loaded();
    this.beside = this.pendingClear = this.arrived = false;
    this.inPlay = 0;
    this.quiet = 0;
    this.back = null;
  }

  // The arrival scene can leave a sword on Link even with no assigned weapon.
  // This is separate from the one-time reward. Never put a temporary item into a save.
  private followSword(st: ReturnType<PedestalIo["state"]>, t: number): void {
    if (!this.io.clearSword) return;
    try {
      if (this.back && st.age !== "adult") this.back = null;   // (the child's hand is worngear.ts's)
      if (this.back && st.mode === "play" && !st.loading) this.putBack(this.back);
      if (st.mode === "title") this.beside = this.pendingClear = false;
      if (st.loading || st.mode !== "play" || !st.age) { this.quiet = 0; this.arrived = false; return; }
      if (st.age === "child") {
        this.pendingClear = this.arrived = false;
        this.quiet = 0;
        this.beside = st.map === "Market_Child" && this.io.nearSword?.(st.map) === true;
        return;
      }
      if (this.beside) { this.beside = false; this.pendingClear = true; }
      if (!this.pendingClear) return;
      // Remember the arrival before Link walks away. The age can change
      // before the map does, and the two scenes can have a gap between them.
      if (st.age !== "adult" || st.map !== "Market_Adult") {
        if (st.map !== "Market_Child") this.pendingClear = false;
        this.quiet = 0;
        this.arrived = false;
        return;
      }
      if (!this.arrived) this.arrived = this.io.nearSword?.(st.map) === true;
      if ((this.quiet += t) < 90) return;
      this.pendingClear = false;
      if (!this.arrived) return;
      if (this.io.swordCount?.() !== 0) return;
      const worn = this.io.weapon?.();
      if (worn === "") this.io.clearSword();
      // (another sword of his named there already, as worngear.ts puts one in an empty hand: off and on again, so that what
      //  he holds is that one and not the scene's)
      else if (worn && this.io.takeOff?.() && worn !== "Weapon_Sword_Master") this.putBack(this.back = { item: worn, tries: 0, bare: false });
    } catch (error) {
      this.beside = this.pendingClear = false;
      this.quiet = 0;
      log.warn(`pedestal: skipped weapon check: ${error}`);
    }
  }

  private putBack(back: { item: string; tries: number; bare: boolean }): void {
    // (the slot's name follows a change a frame or so late: another sword is his choice only once it was seen empty)
    if (!this.io.weapon?.()) back.bare = true;
    else if (back.bare) { this.back = null; return; }
    let on = false;
    try { on = this.io.putOn?.(back.item) === true; } catch { on = false; }
    if (!on && ++back.tries < PUT_BACK_TRIES) return;
    this.back = null;
    if (!on) log.warn(`pedestal: ${back.item} not put back in his hand`);
  }

  /** `t`: the frame's ticks (playclock.ts). */
  step(t = 1): void {
    let st;
    try { st = this.io.state(); } catch { return; }
    this.followSword(st, t);
    const late = this.ages.step(st, t);
    if (st.loading) return;
    if (late && !this.given && !this.trip) {
      this.trip = this.left = true;
      try { this.io.keepTrip?.(); } catch (e) { log.warn(`pedestal: the trip not kept: ${e}`); }
      log.info(`pedestal: the first trip through time was made as this save was (${st.map})`);
    }
    const age = st.age ?? null;
    if (age && age !== this.age) {
      let starting = false;
      try { starting = this.io.startSwitch?.() === true; } catch { starting = false; }
      if (!this.given && !starting && isTrip(this.age, age, st.map)) {
        this.trip = true;
        try { this.io.keepTrip?.(); } catch (e) { log.warn(`pedestal: the trip not kept: ${e}`); }
        let holds = "";
        try { holds = this.io.holds?.() ?? ""; } catch { holds = ""; }
        log.info(`pedestal: the first trip through time (${st.map})${holds ? `: ${holds}` : ""}`);
      }
      this.age = age;
    }
    this.inPlay = st.mode === "play" ? this.inPlay + t : 0;
    if (!this.trip || this.given || this.inPlay < AFTER || age !== "adult") return;
    this.trip = false;
    this.given = true;
    try { this.io.keep(); } catch (e) { log.warn(`pedestal: the record not kept: ${e}`); }
    // The story pull may already have supplied the unshuffled sword.
    if (this.item === "Weapon_Sword_Master" && (this.io.swordCount?.() ?? 0) > 0) return;
    const key = `pedestal:${this.seed}`;
    void this.io.give(this.item, key, this.left).then((r) => log.info(`pedestal: the Master Sword's pedestal ${String(r).endsWith(" given") ? "gives" : "result for"} ${this.item}: ${String(r)}`),
      (e) => log.warn(`pedestal: ${this.item} not granted: ${e}`));
  }
}

let current: Pedestal | null = null;

/** Whether the pedestal's item was given in this save (the Checks page's tick: checkspage.tsx isDone). */
export function pedestalDone(): boolean { return !!current?.given; }

/** The save's AGE_KEY. */
export function ageOfSave(): string | null { const v = recordOf(AGE_KEY); return typeof v === "string" ? v : null; }

function text(name: string): string {
  try { return flags.text(name) ?? "?"; } catch { return "?"; }
}

/** Starts it for a seed whose pedestal is a check (Shuffle the Master Sword), with the pedestal's item. Once a session. */
export function startPedestal(seedId: string, item: string): void {
  if (current) return;
  startOnWay();
  const real = pedestalItem(item);
  current = new Pedestal(seedId, real, {
    state,
    nearSword: () => {
      const pos = player.state()?.position;
      // Way 1's trip detection radius. The action button still uses REACH.
      return !!pos && Math.abs(pos.y - 106.1) <= 2 && Math.hypot(pos.x - SWORD.x, pos.z - SWORD.z) <= 10;
    },
    swordCount: () => held("Weapon_Sword_Master"),
    weapon: () => flags.text("PlayerStatus.EquipWeapon") ?? null,
    clearSword: () => { log.info(`pedestal: clear empty weapon after arrival: ${clearEquipment("weapon")}`); },
    takeOff: () => { const ok = clearEquipment("weapon"); log.info(`pedestal: his own sword taken off after arrival: ${ok}`); return ok; },
    putOn: (item) => { const ok = setEquipment("weapon", item); if (ok) log.info(`pedestal: and ${item} put on again`); return ok; },
    load: () => recordOf(PEDESTAL_KEY) === true,
    keep: () => keepRecord(PEDESTAL_KEY, true),
    trip: () => recordOf(TRIP_KEY) === true,
    keepTrip: () => keepRecord(TRIP_KEY, true),
    ageSeen: ageOfSave,
    keepAge: (age) => keepRecord(AGE_KEY, age),
    startDue: adultStartDue,
    give: async (want, key, left) => {
      // (Progressive items: the family's next, as a check's item the mod grants: progressive.ts resolveFound)
      // (ammunition Link has no bag for: a blue rupee, ammo.ts givable)
      const found = resolveFound(want, left ? "proxy" : undefined), give = found && givable(found);
      if (!give) return "nothing (the family was whole)";
      const count = grantCount(give);
      const options = { key, ...(count > 1 ? { count } : {}) };
      const r = await onItsWay(give, options, grant(give, options));
      if (r === "given") void banner(give);   // (the willow-woods mod's bug 186: Willow Woods's oot_pedestal_notice said it on screen)
      return `${give} ${String(r)}`;
    },
    holds: () => `weapon "${text("PlayerStatus.EquipWeapon")}", the other age's "${text("PlayerStatus.AnotherEraEquipWeapon")}"`,
    startSwitch: adultStartBusy,
  });
  const me = current;
  seedLoaded.on(() => me.load());
  seedUpdate.on(({ dt }) => me.step(ticks(dt)));
  log.info(`pedestal: the first trip through time gives ${real}`);
}
