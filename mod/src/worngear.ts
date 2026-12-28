// What each age wears, put on again when Link arrives as that age (bugs 669 and 670; seen in saved game runs, 2026-12-23).
//
// The original swaps the two ages' sword and shield on the way through time. Here that swap goes wrong in two ways:
//   - its flow (ReplaceEquipmentForEraChange) gives an empty slot the Kokiri or the Master Sword without asking whether
//     Link has it, so the mod's era_sword fix takes both steps out, in every seed (tools/make_fixes.py). After the story's
//     pull the adult then stands there with an empty hand, though he owns the Master Sword (bug 669).
//   - with the Door of Time Open or by the Song of Time the way to adult is Longshot's age switch (swordpull.ts), which
//     changes the age alone. The way back is the game's own scene and does swap, so the ages' gear drifts apart: the adult
//     bare on every other trip, the child with the Master Sword on his back (bug 670).
//
// So the save's record keeps what each age wore last, and which age that was. In play as the other age, the slots are
// looked at once: what is worn right already is left alone; else what this age wore last is put on, else its own sword or
// shield. The record holds the age, so an arrival is known by the save alone: a save made between the trip and the put-on,
// a load, Try Again or a switch by the Debug tab all come out the same, and a load at the same age puts nothing on.
//   - Never put on: what the game's own Equipment list refuses this age now (not owned, or the other age's: Either age's
//     swords is that list's own mark). What is worn and refused is put on by nobody: replaced, or taken off.
//   - Never remembered: a thing that list refuses, anything in a boss dream (its bag is lent), and a sword a scene puts in
//     his hand for a moment (a change counts once it stays, or at once when made in the menu, so that a save from the same
//     menu visit has it).
//   - A slot the player changes in the menu before the put-on is the player's. After it nothing is touched again.
//   - An empty hand gets a sword he can use; a shield arm he emptied in the menu stays empty (one whose
//     shield burnt or was eaten gets another he has).
//   - Tunic and boots: the game keeps them over a trip (its swap leaves them out), so only one that was lost is put back,
//     and none is ever taken off. Whether boots are switched on is not touched, nor is a mask.
// A save from before this file has no record. Loaded with an empty hand and a sword he can use, he gets it once (it is what
// the bugs left behind); all else is only learned from then on: a child whom bug 670 left with the Master Sword, usable by
// Either age's swords, keeps it as his own until the player picks another. A new game puts nothing on until the first trip.
// Pure but for `startWornGear` (test/worngear.test.ts drives the machine on a game of its own).

import { has } from "longshot";
import { flags, state } from "longshot/game";
import { clearEquipment, equipmentEligible, setEquipment } from "longshot/items";
import log from "longshot/log";
import { adultStartBusy } from "./adultstart.ts";
import { isDreamMap } from "./dream.ts";
import { keepRecord, recordOf } from "./saveseed.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

/** The save's record: { age, child, adult }. */
export const WORN_KEY = "wornGear";
export type Age = "child" | "adult";
export const SLOTS = ["weapon", "shield", "tunic", "boots"] as const;
export type Slot = (typeof SLOTS)[number];
/** What an age wore last, by slot: "" for bare (sword and shield: by the player's choice in the menu alone), nothing where
 *  it is not known or was lost. */
export type Worn = Partial<Record<Slot, string>>;
/** `age`: the age whose gear was last seen or put right. */
export interface WornRecord { age: Age; child: Worn; adult: Worn }

/** Seconds in play before the slots are looked at: the scene's own work and the pedestal's item come first. */
export const SETTLE = 1;
/** Seconds in play after which an arrival is over, whatever it still waits for (a sword on its way to an empty hand). */
export const ARRIVAL = 10;
/** Seconds a change must stay to be what he wears, but for one made in the menu: that counts at once. */
export const STAYS = 1;
/** Seconds after the menu closes in which a change is still the menu's (the flags follow a frame or so late); nothing else
 *  is done or learned in them. */
const AFTER_MENU = 0.3;
const LOOK = 0.1, SLOW_LOOK = 0.5;

const KOKIRI = "Weapon_Sword_Kokiri", MASTER = "Weapon_Sword_Master";
const OTHER_SWORDS = ["Weapon_Sword_Biggoron", "Weapon_Sword_Giant"], BROKEN = "Weapon_Sword_BrokenGiant";
const DEKU = "Weapon_Shield_Deku", HYLIAN = "Weapon_Shield_Hylian", MIRROR = "Weapon_Shield_Mirror";
/** What an empty slot gets, the first he can use; the first of a list is the age's own. */
const OWN: Readonly<Record<"weapon" | "shield", Readonly<Record<Age, readonly string[]>>>> = {
  weapon: { child: [KOKIRI, MASTER, ...OTHER_SWORDS, BROKEN], adult: [MASTER, ...OTHER_SWORDS, KOKIRI, BROKEN] },
  shield: { child: [DEKU, HYLIAN, MIRROR], adult: [HYLIAN, MIRROR, DEKU] },
};
const ownOf = (slot: Slot, age: Age): readonly string[] => (slot === "weapon" || slot === "shield" ? OWN[slot][age] : []);

/** What to do with a slot at an arrival (pure): put a thing on, take off what he can't use, leave it, or "unknown": the
 *  game can't say now. `mine`: what this age wore last; `others`: the other age. `can`: may he wear it now. */
export function decide(slot: Slot, age: Age, o: { worn: string; mine?: string; others?: string }, can: (item: string) => boolean | null):
    { put: string } | "clear" | "leave" | "unknown" {
  const wornOk = o.worn ? can(o.worn) : false;
  if (wornOk === null) return "unknown";
  if (o.mine) {
    const ok = o.mine === o.worn ? wornOk : can(o.mine);
    if (ok === null) return "unknown";
    if (ok) return o.mine === o.worn ? "leave" : { put: o.mine };
  }
  if (slot === "tunic" || slot === "boots") return "leave";
  const own = ownOf(slot, age);
  if (wornOk) {
    // (the other age's sword, come along by the age switch: his own if he has it, as the game's swap gives him)
    if (slot === "weapon" && o.worn === o.others && o.worn !== own[0] && can(own[0]!) === true) return { put: own[0]! };
    return "leave";
  }
  if (slot === "weapon" || o.mine !== "") {
    for (const item of own) {
      const ok = can(item);
      if (ok === null) return "unknown";
      if (ok) return { put: item };
    }
  }
  return o.worn ? "clear" : "leave";
}

/** The record as a save holds it, or null when it is none. */
export function readRecord(raw: unknown): WornRecord | null {
  const r = raw as Partial<WornRecord> | null | undefined;
  if (!r || typeof r !== "object" || (r.age !== "child" && r.age !== "adult")) return null;
  const worn = (w: unknown): Worn => {
    const out: Worn = {};
    for (const slot of SLOTS) { const v = (w as Worn | null | undefined)?.[slot]; if (typeof v === "string") out[slot] = v; }
    return out;
  };
  return { age: r.age, child: worn(r.child), adult: worn(r.adult) };
}

export interface WornIo {
  state(): { mode: string; loading: boolean; map: string | null; age?: string | null };
  /** the save's record as it is */
  read(): unknown;
  keep(record: WornRecord): void;
  /** what the slot holds, "" for nothing; null: the game can't say */
  worn(slot: Slot): string | null;
  /** may this age wear it now, by the game's own list (which holds what he owns); null: the game can't say */
  can(slot: Slot, item: string): boolean | null;
  put(slot: Slot, item: string): boolean;
  clear(slot: Slot): boolean;
  /** a new game's own age switch is under way (adultstart.ts) */
  startSwitch(): boolean;
}

interface Arrival { age: Age; left: Set<Slot>; played: number }

export class WornGear {
  /** the save's record; undefined: not read yet */
  private rec: WornRecord | null | undefined;
  /** the save played was read from a slot (not a new game) */
  private fromSlot = false;
  private age: Age | null = null;
  private arrival: Arrival | null = null;
  /** what each slot was when last learned, and a change that has not stayed long enough yet */
  private last: Worn = {};
  private changing: Partial<Record<Slot, { to: string; at: number }>> = {};
  /** what the slots held in the menu's last look, and the seconds since it closed; null: not open lately */
  private menu: { was: Worn; closed: number } | null = null;
  /** seconds in play: ever, since the last load or scene, and until the next look */
  private now = 0;
  private settled = 0;
  private wait = 0;
  private dirty = false;
  private told = false;
  constructor(private readonly io: WornIo) {}

  /** A save read (its slot), or a new game or the title (none). */
  loaded(slot: number | null): void { this.fromSlot = slot !== null; this.forget(); }
  private forget(): void {
    this.rec = undefined;
    this.age = this.arrival = null;
    this.last = {};
    this.changing = {};
    this.settled = this.wait = 0;
    this.menu = null;
    this.dirty = false;
  }

  step(dt: number): void {
    try { this.frame(dt); }
    catch (e) {
      if (!this.told) { this.told = true; log.warn(`worn gear: a look failed (said once): ${e}`); }
    }
  }

  private frame(dt: number): void {
    const st = this.io.state();
    if (st.mode === "title") { if (this.rec !== undefined || this.age) this.forget(); return; }
    if (st.mode === "paused" && !st.loading) {
      if (!this.rec || st.age !== this.age || isDreamMap(st.map) || this.io.startSwitch()) return;
      if (this.menu) { this.menu.closed = 0; this.chosen(this.menu.was); this.flush(); }
      else this.menu = { was: this.look(), closed: 0 };
      return;
    }
    if (st.loading || st.mode !== "play" || (st.age !== "child" && st.age !== "adult") || isDreamMap(st.map) || this.io.startSwitch()) {
      this.settled = this.wait = 0;
      this.changing = {};
      this.menu = null;
      return;
    }
    const age: Age = st.age;
    this.now += dt;
    this.settled += dt;
    if (this.rec === undefined) this.rec = readRecord(this.io.read());
    if (this.age !== age || !this.rec) this.arrived(age);
    if (this.arrival) this.arrival.played += dt;
    if (this.menu) {
      this.chosen(this.menu.was);
      this.menu.closed += dt;
      if (this.menu.closed < AFTER_MENU) { this.flush(); return; }
      this.menu = null;
      this.wait = 0;
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = LOOK;
    if (this.arrival) this.arrive(this.arrival);
    if (this.settled >= SETTLE) for (const slot of SLOTS) if (!this.arrival?.left.has(slot)) this.learn(age, slot);
    this.flush();
  }

  /** The record written when it changed; a write that fails is made again at the next look. */
  private flush(): void {
    if (!this.dirty || !this.rec) return;
    this.io.keep(this.rec);
    this.dirty = false;
  }

  /** The menu open, or just closed: a slot that differs from its last look there is the player's own choice, and an
   *  arrival leaves it alone. */
  private chosen(was: Worn): void {
    const age = this.age!, now = this.look();
    for (const slot of SLOTS) {
      const worn = now[slot];
      if (worn === undefined || worn === was[slot]) continue;
      was[slot] = this.last[slot] = worn;
      delete this.changing[slot];
      if (this.arrival?.left.delete(slot)) log.info(`worn gear: the ${age}'s ${slot} was chosen in the menu: ${worn || "none"}`);
      // (with the menu open the game does not say what he may wear: the menu offers nothing else)
      if (worn && this.can(slot, worn) === false) continue;
      this.keepWorn(age, slot, worn);
    }
  }

  /** The first play as an age: since a load, or after the other age. */
  private arrived(age: Age): void {
    const turned = this.age !== null && this.age !== age;
    this.last = {};
    this.changing = {};
    this.age = age;
    this.arrival = null;
    const begin = (slots: readonly Slot[]) => { this.arrival = { age, left: new Set(slots), played: 0 }; };
    if (!this.rec) {
      this.rec = { age, child: {}, adult: {} };
      this.dirty = true;
      // (a save from before this record: the empty hand the bugs left is filled, once)
      if (this.fromSlot && this.io.worn("weapon") === "") begin(["weapon"]);
    } else if (turned || this.rec.age !== age) begin(SLOTS);
  }

  private look(): Worn {
    const out: Worn = {};
    for (const slot of SLOTS) { const v = this.io.worn(slot); if (v !== null) out[slot] = v; }
    return out;
  }

  private arrive(a: Arrival): void {
    const rec = this.rec!, now = this.look();
    if (this.settled < SETTLE) return;
    const over = a.played >= ARRIVAL;
    for (const slot of [...a.left]) {
      const worn = now[slot];
      const what = worn === undefined ? "unknown"
        : decide(slot, a.age, { worn, mine: rec[a.age][slot], others: rec[a.age === "adult" ? "child" : "adult"][slot] }, (item) => this.can(slot, item));
      if (typeof what === "object") {
        if (this.does(() => this.io.put(slot, what.put))) {
          log.info(`worn gear: the ${a.age} puts on ${what.put} (he wore ${worn || "none"})`);
          a.left.delete(slot);
          this.remember(a.age, slot, what.put);
          this.last[slot] = what.put;
          continue;
        }
      } else if (what === "clear") {
        if (this.does(() => this.io.clear(slot))) {
          log.info(`worn gear: the ${a.age} can't use ${worn}: taken off`);
          this.last[slot] = "";
          if (slot !== "weapon") a.left.delete(slot);   // (an empty hand waits: the pedestal's sword may be on its way)
          this.wait = SLOW_LOOK;   // (the flag follows a frame or so later)
          continue;
        }
      } else if (what === "leave" && (slot !== "weapon" || worn !== "" || over)) {
        a.left.delete(slot);
        this.remember(a.age, slot, worn!);
        this.last[slot] = worn;
        continue;
      }
      this.wait = SLOW_LOOK;
      if (over) {   // (what he wore last stays remembered)
        log.warn(`worn gear: the ${a.age}'s ${slot} left as it is (${worn ?? "not known"}): the game did not take the change in ${ARRIVAL} s`);
        a.left.delete(slot);
        this.last[slot] = worn ?? "";
      }
    }
    if (a.left.size) return;
    this.arrival = null;
    if (rec.age !== a.age) { rec.age = a.age; this.dirty = true; }
  }

  /** What he wears now, learned once it has stayed. */
  private learn(age: Age, slot: Slot): void {
    const worn = this.io.worn(slot);
    if (worn === null) return;
    if (worn === this.last[slot]) { delete this.changing[slot]; return; }
    if (this.last[slot] !== undefined) {
      const c = this.changing[slot];
      if (c?.to !== worn) { this.changing[slot] = { to: worn, at: this.now }; return; }
      if (this.now - c.at < STAYS) return;
    }
    if (!this.remember(age, slot, worn)) return;
    this.last[slot] = worn;
    delete this.changing[slot];
  }

  /** Keeps what an age is seen to wear; false: the game can't say now whether it is his. What he can't wear is not kept. */
  private remember(age: Age, slot: Slot, worn: string): boolean {
    if (worn) {
      const ok = this.can(slot, worn);
      if (ok === null) return false;
      if (ok) this.keepWorn(age, slot, worn);
    } else if (ownOf(slot, age).length === 0) this.keepWorn(age, slot, "");
    // (a sword or shield gone from its slot by no choice of his: lost, so nothing is known; one he took off stays off)
    else if (this.rec![age][slot]) this.keepWorn(age, slot, undefined);
    return true;
  }
  private keepWorn(age: Age, slot: Slot, v: string | undefined): void {
    const mine = this.rec![age];
    if (mine[slot] === v) return;
    if (v === undefined) delete mine[slot];
    else mine[slot] = v;
    this.dirty = true;
  }

  // (a call the game or Longshot throws on is one it did not answer: asked again until the arrival is over)
  private can(slot: Slot, item: string): boolean | null { try { return this.io.can(slot, item); } catch { return null; } }
  private does(change: () => boolean): boolean { try { return change(); } catch { return false; } }
}

const FLAG: Readonly<Record<Slot, string>> = { weapon: "PlayerStatus.EquipWeapon", shield: "PlayerStatus.EquipShield",
  tunic: "PlayerStatus.EquipArmor", boots: "PlayerStatus.EquipBoot" };
/** The tunic he always has, which the game names in the slot or leaves out. */
const PLAIN_TUNIC = "Armor_Adult_Normal";

let started = false;
/** Starts it for the seed in force, whatever its settings (once a session). */
export function startWornGear(): void {
  if (started) return;
  started = true;
  if (!has("items.setEquipment") || !has("items.equipmentEligible") || !has("items.clearEquipment")) {
    log.warn("worn gear: this Longshot can't change what Link wears: left to the game");
    return;
  }
  const me = new WornGear({
    state,
    read: () => recordOf(WORN_KEY),
    keep: (record) => keepRecord(WORN_KEY, { age: record.age, child: { ...record.child }, adult: { ...record.adult } }),
    worn: (slot) => {
      const v = flags.text(FLAG[slot]) ?? null;
      return slot === "tunic" && v === PLAIN_TUNIC ? "" : v;
    },
    can: (slot, item) => equipmentEligible(slot, item),
    put: (slot, item) => setEquipment(slot, item),
    clear: (slot) => clearEquipment(slot),
    startSwitch: adultStartBusy,
  });
  seedLoaded.on((e) => me.loaded(e.slot));
  seedUpdate.on(({ dt }) => me.step(dt));
  log.info("worn gear: each age wears what it wore last after a trip through time");
}
