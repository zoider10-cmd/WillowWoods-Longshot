// Pot shuffle (the "Pot shuffle" row, rando_pots 1: every pot of the seed maker's world a check).
// Pure: the worker (pipe.ts), the entry, the content module and the tests share it. No game ids here: the world's.
//
// How a pot gives its item (research-2026-12-12/way2-pots-proof.md, three game runs on 37 Market pots):
//   - a reward by place, one rule a pot (rules.rewards, `where: { location: <its id> }`): what falls is exactly the
//     rewarded actor. Rewards are no declarations (Longshot allows 4,096 of them), and no map file is patched;
//   - a supply (nuts, sticks, seeds, bombs, arrows, a magic jar) falls as the game's own field drop (Way 1's POT_WORLD),
//     a green, blue or red rupee as the game's rupee: no declaration;
//   - any other item falls as a pick-up of ours, an item() copy of the Gold Skulltula token as stage B makes them
//     (drops.ts pouchSets, declare_drops.ts), ONE A KIND OF ITEM, shared by every pot holding that item (`Pot<k>`): a pot's
//     break is told by `checked` (resets: true), so the take that follows pays that pot, keyed by its own id
//     (pot:<seed>:<id>): its item is given once, whichever pot of the kind it was.
// So pots cost one declaration a kind of item, never one a pot (step 1's measure: tools/pot_budget.mjs).
// Only pots the game's save keeps are in (pipeline front.ts potSaved: 489 of 520; bug 588).
// A pot comes back (after about a day): once its item is taken it gives a green
// rupee from then on, its rule replaced from the next map load. The four pots the game itself lays to give a Deku Stick
// give a stick again instead: their rule is taken away (STICK_POTS).

import { BLUE_DROP, bagAmmo } from "./bagless.ts";
import { MOD_ID } from "./fixed.ts";
import { modWord } from "./race.ts";
import { dungeonOf, isNamed, namedItem, plainOf, SMALL_KEY } from "./keys.ts";
import { PICKUP_BASE, PICKUP_TAKES, bottlePickup, eachTime, pickupActor, pouchSets, scaleSets, standInOf, type Sets } from "./drops.ts";

type Consts = Record<string, unknown>;
const mapOf = <V>(c: unknown): Map<string, V> => new Map(((c as { m?: [string, V][] })?.m ?? []) as [string, V][]);

/** What a pot gives once its item is taken. */
export const POT_DONE_DROP = "Obj_Rupee_Green";
/** The pots of the child's world laid to give a Deku Stick: Goron City's ledge, whose map names the stick itself, and the
 *  three of the game's stick table (firststick.ts, bug 901). Once done each is its own again, no rule of the pots on it. */
export const LEDGE_STICK_POT = "eb4b316000a26034";
export const FIRST_STICK_POTS: readonly string[] = ["8f48717b5bdcac43", "7e08b60d0b042ab2", "bb6c8ddb84bed531"];
export const STICK_POTS = new Set([LEDGE_STICK_POT, ...FIRST_STICK_POTS]);
/** The stick by its name, as the ledge's map has it. */
export const STICK_DROP = "Obj_DekuStick";
/** The rupees a pot drops as the game's own (the game's pots drop these three by Drop__DropActor). */
export const POT_RUPEES: Readonly<Record<string, string>> = {
  TBox_Rupee_Green: "Obj_Rupee_Green", TBox_Rupee_Blue: "Obj_Rupee_Blue", TBox_Rupee_Red: "Obj_Rupee_Red",
};

export type PotKind = "supply" | "rupee" | "pickup";

/** What a pot holding `item` drops: the game's field drop of a supply (C.POT_WORLD) or rupee, else a pick-up of ours. */
export function potDropOf(C: Consts, item: string): { kind: PotKind; drop: string | null } {
  const world = mapOf<string>(C.POT_WORLD).get(item);
  if (world) return { kind: "supply", drop: world };
  if (Object.prototype.hasOwnProperty.call(POT_RUPEES, item)) return { kind: "rupee", drop: POT_RUPEES[item] };
  return { kind: "pickup", drop: null };
}

/** The worker's facts: each pot of the seed, [its id, the item (a pick-up's by the name its pick-up is made of), its kind,
 *  the field drop or null], sorted by id; and each pick-up's kind of item, [item, each_time, scale] (as drops.ts kinds). */
export interface PotsFacts {
  readonly pots: readonly (readonly [string, string, PotKind, string | null])[];
  readonly kinds: readonly (readonly [string, boolean, number])[];
}

/** The seed's pots from makeSeed's decisions (potDrops: each pot's item, the pots' own junk among them). POT_AS's name
 *  for the Master Sword (its stand-in, drops.ts STAND_INS) and a dungeon item by Longshot's name (keys.ts), as a Gold
 *  Skulltula's drop has them. Null when the seed has no pots (Pot shuffle Off): nothing of a seed changes then. */
export function potsOf(C: Consts, d: { readonly potDrops?: readonly (readonly [string, string])[]; readonly owners: readonly (readonly [string, string])[] },
    rings: readonly (readonly [string, number])[] = []): PotsFacts | null {
  if (!d.potDrops?.length) return null;
  const POT_AS = mapOf<string>(C.POT_AS), DUNGEON_ITEMS = (C.DUNGEON_ITEMS as string[]) ?? [];
  const owners = new Map(d.owners.map(([h, o]) => [h, o] as const));
  const pots: [string, string, PotKind, string | null][] = [];
  for (const [h, item0] of d.potDrops) {
    const { kind, drop } = potDropOf(C, item0);
    let item = kind === "pickup" ? POT_AS.get(item0) ?? item0 : item0;
    if (kind === "pickup" && DUNGEON_ITEMS.includes(item0) && owners.get(h)) item = namedItem(item0, owners.get(h));
    pots.push([h, item, kind, drop]);
  }
  pots.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const SCALES = mapOf<number>(C.PICKUP_SCALES), sizes = new Map(rings);
  const kinds = [...new Set(pots.filter(([, , k]) => k === "pickup").map(([, i]) => i))].sort().map((i) => {
    const plain = plainOf(i);
    const ring = plain === SMALL_KEY && (sizes.get(dungeonOf(i) ?? "") ?? 1) > 1;
    return [i, eachTime(C, i), (SCALES.get(plain) ?? 1) * (ring ? 1.5 : 1)] as const;
  });
  return { pots, kinds };
}

// ---- the plan's part (plan.ts `pt`) ----

export interface PotPlan {
  /** the pick-ups, one a kind of item: [the item (I), components' changes, the item's references added] (as DropsPlan.k) */
  readonly k: readonly (readonly [number, Readonly<Record<string, Sets>>, readonly string[]])[];
  /** each pot: [its id, its pick-up (k's index) or the game's actor it drops] */
  readonly p: readonly (readonly [string, number | string])[];
}

/** The content module's id of a pot's pick-up, and its game name ("Zed_M6c0221f4_Pot3"). */
export const potPickId = (k: number): string => `Pot${k}`;
export const potGameName = (k: number, late = true): string => `${late ? "Zed" : "Obj"}_${modWord(MOD_ID)}_${potPickId(k)}`;
/** A pot pick-up's number from its game name, or null. */
export function potPickOf(name: string): number | null {
  const m = /^[A-Za-z]+_M[0-9a-f]{8}_Pot(\d+)$/.exec(name);
  return m ? Number(m[1]) : null;
}

export interface PotDeps {
  /** read.component(actor, name) */
  component(actor: string, name: string): Promise<unknown>;
  item(i: string): number;
}

/** The plan's part for the facts: each kind's pick-up made as planDrops makes a Gold Skulltula's (its pouch read from the
 *  game), each pot's drop. `lost`: kinds whose pouch could not be read (the entry refuses the seed: their items would be
 *  lost). Null part for no facts. */
export async function planPots(f: PotsFacts | null | undefined, deps: PotDeps): Promise<{ pt: PotPlan | null; lost: string[] }> {
  if (!f || !f.pots.length) return { pt: null, lost: [] };
  const lost: string[] = [];
  const token = await deps.component(PICKUP_BASE, "PouchContent");
  const kind = new Map(f.kinds.map(([i, e, s]) => [i, [e, s] as const]));
  const pick = new Map<string, number>();
  const k: [number, Record<string, Sets>, string[]][] = [];
  const p: [string, number | string][] = [];
  for (const [h, item, kd, drop] of f.pots) {
    if (kd !== "pickup") { p.push([h, drop!]); continue; }
    let n = pick.get(item);
    if (n === undefined) {
      const actor = pickupActor(item);
      const own = await deps.component(actor, "PouchContent");
      if (own === null || own === undefined) { lost.push(`${item}: its pouch could not be read${actor !== item ? ` (${actor}'s)` : ""}, so no pot's pick-up of it can be made`); pick.set(item, -1); continue; }
      const [each, size] = kind.get(item) ?? [true, 1];
      const self = isNamed(item) || standInOf(item) !== null || bottlePickup(item);
      const components: Record<string, Sets> = { PouchContent: self ? pouchSets(own, token, each, potGameName(k.length), true) : pouchSets(own, token, each, item) };
      const scale = scaleSets(size);
      if (scale.length) components.ModelInfo = scale;
      const add: string[] = [];
      for (const ref of PICKUP_TAKES) if (await deps.component(actor, ref.slice(0, -3)) !== null) add.push(ref);
      n = k.length;
      k.push([deps.item(item), components, add]);
      pick.set(item, n);
    }
    if (n < 0) continue;
    p.push([h, n]);
  }
  return { pt: { k, p }, lost };
}

/** How many declarations the pots take: one pick-up a kind of item (the token's scene tree is drops.ts's, shared). */
export function potDeclarations(pt: PotPlan | undefined | null): number {
  return pt ? pt.k.length : 0;
}

/** The plan's pots by name: each pick-up's item, and each pot's drop (a pick-up's number or a game actor). */
export function potsByName(plan: { I: readonly string[]; pt?: PotPlan }): {
  pickups: { id: string; item: string; components: Readonly<Record<string, Sets>>; add: readonly string[] }[];
  pots: { id: string; pick: number | null; drop: string | null; item: string }[];
} {
  const pt = plan.pt;
  if (!pt) return { pickups: [], pots: [] };
  const pickups = pt.k.map(([i, components, add], n) => ({ id: potPickId(n), item: plan.I[i], components, add }));
  const pots = pt.p.map(([id, d]) => typeof d === "number"
    ? { id, pick: d, drop: null, item: pickups[d]?.item ?? "" }
    : { id, pick: null, drop: d, item: d });
  return { pickups, pots };
}

/** What each pot's rule gives now: its own drop (a pick-up by its game name), or the green rupee once done (null: no rule, a stick
 *  pot done); the blue one for
 *  bombs, arrows or seeds Link has no bag for (`noBag`, bagless.ts). */
export function potRewards(plan: { I: readonly string[]; pt?: PotPlan }, done: ReadonlySet<string>, late = true,
    noBag: (ammo: string) => boolean = () => false): [string, string | null][] {
  const dropOf = (drop: string): string => { const ammo = bagAmmo(drop); return ammo && noBag(ammo) ? BLUE_DROP : drop; };
  return potsByName(plan).pots.map((p) => [p.id, done.has(p.id) ? (STICK_POTS.has(p.id) ? null : POT_DONE_DROP) : p.pick !== null ? potGameName(p.pick, late) : dropOf(p.drop!)]);
}

// ---- the record of pots done, and who a take pays (the entry's potplay.ts keeps them; pure for the tests) ----

/** The save slot's record of the pots done ("potsDone"): { seed, ids }. Another seed's record reads as none. */
export const POTS_DONE = "potsDone";
export function readPotsDone(v: unknown, seed: string): Set<string> {
  let data: unknown = v;
  if (typeof v === "string") { try { data = JSON.parse(v); } catch { return new Set(); } }
  const d = data as { seed?: unknown; ids?: unknown } | null;
  if (!d || d.seed !== seed || !Array.isArray(d.ids)) return new Set();
  return new Set(d.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{16}$/.test(x)));
}
export const potsDoneText = (seed: string, done: ReadonlySet<string>): string => JSON.stringify({ seed, ids: [...done].sort() });

/** The grant's key of a pot's item: one per seed and pot, so a pot that came back never gives it twice. */
export const potKey = (seed: string, id: string): string => `pot:${seed}:${id}`;
/** The pot whose item a grant's key names, or null: another grant, or another seed's. */
export const potOfKey = (seed: string, key: string | null | undefined): string | null =>
  key?.startsWith(potKey(seed, "")) ? key.slice(potKey(seed, "").length) : null;

/**
 * Which pot a take of a shared pick-up pays. A pot's break (`checked`) owes its item; the take of a pick-up of that kind
 * that follows pays the newest break of the kind that owes one. A done pot broken again (one that came back with its pick-up still
 * in it: a "_Respawn" pot in the same map load) owes nothing: the take after it pays none (null), never another pot of
 * the kind not broken yet. A take with no break of its kind told (one the game did not tell) pays the first pot of the
 * kind not done yet, so an item is never left unpaid; with every pot of the kind done, none (the key would know it
 * anyway). A new map drops the breaks: a drop not taken is gone with its map. A pot done before the map was loaded was
 * made with the green rupee (potplay.ts: a rule is read when the pot is made), so its break, which a load tells again,
 * is no pick-up's: it is not kept, and cannot take the pay of a new pot whose break the game did not tell.
 */
export class PotOwed {
  private readonly owed: { id: string; spent: boolean }[] = [];
  private readonly byId = new Map<string, number | null>();
  private old = new Set<string>();   // (the pots done when this map was loaded)
  constructor(pots: readonly { id: string; pick: number | null }[], private readonly isDone: (id: string) => boolean) {
    for (const p of pots) this.byId.set(p.id, p.pick);
  }
  /** a pot's kind of pick-up (null: a field drop), undefined: no pot of the seed */
  pickOf(id: string): number | null | undefined { return this.byId.get(id); }
  /** a pot broken: true when it owes its item (a pick-up's pot, not done, not owed already) */
  broke(id: string): boolean {
    const k = this.byId.get(id);
    if (k === undefined || k === null || this.old.has(id) || this.owed.some((o) => o.id === id)) return false;
    const spent = this.isDone(id);
    this.owed.push({ id, spent });
    return !spent;
  }
  /** a pick-up of kind `k` taken: the pot it pays, or null */
  take(k: number): string | null {
    // (one that owes its item before a done one: a load tells every pot broken before again, and the first of those took
    //  the pay of the next pot broken, its item lost; bug 598. Two drops of a kind are alike, so which is taken is no matter)
    const of = (o: { id: string }): boolean => this.byId.get(o.id) === k;
    // (the newest: one left lying in another room of the same map is not the one just taken, bug 603)
    const real = this.owed.findLastIndex((o) => of(o) && !o.spent && !this.isDone(o.id));
    const i = real >= 0 ? real : this.owed.findIndex(of);
    if (i >= 0) {
      const [o] = this.owed.splice(i, 1);
      return o.spent || this.isDone(o.id) ? null : o.id;
    }
    for (const [id, kind] of [...this.byId].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (kind === k && !this.isDone(id)) return id;
    return null;
  }
  newMap(): void {
    this.owed.length = 0;
    this.old = new Set([...this.byId.keys()].filter((id) => this.isDone(id)));
  }
  get waiting(): readonly string[] { return this.owed.filter((o) => !o.spent).map((o) => o.id); }
}

/**
 * Whose save a pot's item given is. Longshot tells each grant's save (items.md: `currentSave`, and
 * `pendingPlaythroughId` for a load not applied to the mod's save data yet): one of the save played is done now; one of
 * a load still to come waits for `save.loaded` of that identity, and is dropped at any other load (an older
 * playthrough's); one of neither is not ours. Marked at once, it was written into the save being left and was missing
 * from the one loaded. A take's pay that arrives after another save was loaded (the grant's answer comes later) is not
 * that save's either: `took` notes the load a pot was taken in, `mayPay` asks.
 */
export class PotGrants {
  private waiting: { id: string; pid: string }[] = [];
  private loads = 0;
  private readonly at = new Map<string, number>();
  seen(id: string, e: { currentSave?: boolean; pendingPlaythroughId?: string | null }): boolean {
    if (e.currentSave !== false) return true;   // (a Longshot that does not tell: the save played, as before)
    if (e.pendingPlaythroughId) this.waiting.push({ id, pid: e.pendingPlaythroughId });
    return false;
  }
  /** a save loaded: the pots whose item was given for it */
  loaded(pid: string | null | undefined): string[] {
    const mine = this.waiting.filter((w) => w.pid === pid).map((w) => w.id);
    this.waiting = [];
    this.loads++;
    return mine;
  }
  took(id: string): void { this.at.set(id, this.loads); }
  /** whether a pay of `id` is this load's: taken in it, or never noted (paid without a take told) */
  mayPay(id: string): boolean { const n = this.at.get(id); return n === undefined || n === this.loads; }
}

/** Whether a check of the tracker is a pot (checks.txt names them "Pot", hints/src/files.ts). */
export const isPotCheck = (c: { name: string }): boolean => /^Pot\b/.test(c.name);
