import { grantResolved as grant } from "./holders.ts";
// Shuffle the Master Sword (rando_master_sword 1, the owner's setting; rando_seed.py MASTER_GIFT 12610): the sword is an
// item of the shuffle and the first trip through time a check, the pedestal's. No placement of the game's gives it (a gift
// of the first trip), so no reward rule can give its item. Ported from the willow-woods mod's src/pedestal.ts
// (Hookshot-longshot-mod/longshot-mod/willow-woods/src/pedestal.ts at 34d1f89f), as Willow Woods's game code gave it
// (host/hos_main.c oot_pedestal_give): the first time young Link turns adult in the Temple of Time (the Market's folder),
// once the trip is over and he is in play, the pedestal's item is granted, once (the grant's key, and the save's own
// record, which the Checks page reads for its tick). With Way 2's door by the Song of Time the trip is the sword pull's
// age switch (swordpull.ts); the game's own drawing at the quest's Step06 is a trip too. The adult's sword slot is left
// empty by the era_sword fix (make_fixes.py: era_sword_fix with master, the step that gives an empty adult's slot the
// Master Sword passed over), so he has no sword until he finds it; the line at the trip says what he holds.
// Pure but for `startPedestal`: the frame's logic runs on a game of the caller's (test/pedestal.test.ts).

import { flags, state, update } from "longshot/game";
import { clearEquipment, held } from "longshot/items";
import player from "longshot/player";
import { SWORD } from "./swordpull.ts";
import { save } from "longshot/storage";
import log from "longshot/log";
import { grantCount } from "./keys.ts";
import { resolveFound } from "./progressive.ts";
import { banner } from "./swaps.ts";

/** The save's record: the pedestal's item given (the willow-woods mod's key). */
export const PEDESTAL_KEY = "pedestal";
/** Frames in play as an adult after the trip before the item is given (the willow-woods mod's AFTER). */
export const AFTER = 45;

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
  /** grants the item by its key; the Promise's answer is logged */
  give(item: string, key: string): Promise<unknown>;
  /** what the trip left in Link's hands, for the log (the sword slots) */
  holds?(): string;
  nearSword?(map: string): boolean;
  swordCount?(): number | null;
  weapon?(): string | null;
  clearSword?(): void;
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
  constructor(readonly seed: string, readonly item: string, private readonly io: PedestalIo) { this.load(); }

  /** A save read, or a new game: the record read again, the age forgotten (a load is no trip). */
  load(): void {
    try { this.given = this.io.load(); } catch { this.given = false; }
    this.age = null;
    this.trip = false;
    this.beside = this.pendingClear = this.arrived = false;
    this.inPlay = 0;
    this.quiet = 0;
  }

  // The arrival scene can leave a sword on Link even with no assigned weapon.
  // This is separate from the one-time reward. Never put a temporary item into a save.
  private followSword(st: ReturnType<PedestalIo["state"]>): void {
    if (!this.io.clearSword) return;
    try {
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
      if (++this.quiet < 90) return;
      this.pendingClear = false;
      if (!this.arrived) return;
      if (this.io.swordCount?.() === 0 && this.io.weapon?.() === "") this.io.clearSword();
    } catch (error) {
      this.beside = this.pendingClear = false;
      this.quiet = 0;
      log.warn(`pedestal: skipped weapon check: ${error}`);
    }
  }

  step(): void {
    let st;
    try { st = this.io.state(); } catch { return; }
    this.followSword(st);
    if (st.loading) return;
    const age = st.age ?? null;
    if (age && age !== this.age) {
      if (!this.given && isTrip(this.age, age, st.map)) {
        this.trip = true;
        let holds = "";
        try { holds = this.io.holds?.() ?? ""; } catch { holds = ""; }
        log.info(`pedestal: the first trip through time (${st.map})${holds ? `: ${holds}` : ""}`);
      }
      this.age = age;
    }
    this.inPlay = st.mode === "play" ? this.inPlay + 1 : 0;
    if (!this.trip || this.given || this.inPlay < AFTER || age !== "adult") return;
    this.trip = false;
    this.given = true;
    try { this.io.keep(); } catch (e) { log.warn(`pedestal: the record not kept: ${e}`); }
    // The story pull may already have supplied the unshuffled sword.
    if (this.item === "Weapon_Sword_Master" && (this.io.swordCount?.() ?? 0) > 0) return;
    const key = `pedestal:${this.seed}`;
    void this.io.give(this.item, key).then((r) => log.info(`pedestal: the Master Sword's pedestal ${String(r).endsWith(" given") ? "gives" : "result for"} ${this.item}: ${String(r)}`),
      (e) => log.warn(`pedestal: ${this.item} not granted: ${e}`));
  }
}

let current: Pedestal | null = null;

/** Whether the pedestal's item was given in this save (the Checks page's tick: checkspage.tsx isDone). */
export function pedestalDone(): boolean { return !!current?.given; }

function text(name: string): string {
  try { return flags.text(name) ?? "?"; } catch { return "?"; }
}

/** Starts it for a seed whose pedestal is a check (Shuffle the Master Sword), with the pedestal's item. Once a session. */
export function startPedestal(seedId: string, item: string): void {
  if (current) return;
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
    load: () => save.get(PEDESTAL_KEY) === true,
    keep: () => save.set(PEDESTAL_KEY, true),
    give: async (want, key) => {
      // (Progressive items: the family's next, as a check's item the mod grants: progressive.ts resolveFound)
      const give = resolveFound(want);
      if (!give) return "nothing (the family was whole)";
      const count = grantCount(give);
      const r = await grant(give, { key, ...(count > 1 ? { count } : {}) });
      if (r === "given") void banner(give);   // (the willow-woods mod's bug 186: Willow Woods's oot_pedestal_notice said it on screen)
      return `${give} ${String(r)}`;
    },
    holds: () => `weapon "${text("PlayerStatus.EquipWeapon")}", the other age's "${text("PlayerStatus.AnotherEraEquipWeapon")}"`,
  });
  const me = current;
  save.loaded.on(() => me.load());
  update.on(() => me.step());
  log.info(`pedestal: the first trip through time gives ${real}`);
}
