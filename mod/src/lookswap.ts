// Stage B: a lying Piece of Heart's (or a boss's Heart Container's) look taken gives the seed's item once per save.
// The look is an item() of the mod's (declare_drops.ts), taken as the game's piece is, with A (w2b10: 1 m from it,
// facing it): the game grants it by its own name, "Obj_M<word>_Look<k>". Several placements may share one look (one a
// base and an item), so the place taken is the look's placement nearest Link in his map's folder. In w2b10 the look was
// said still there after its take, and remove() of its name failed ("no pouch content of that name"): so each place
// is kept as done in the save slot ("<seed>/<placement>"), a take of a done place gives nothing, a done place's look is
// taken out of the map (now and whenever it is made again, a map reload), and the grant carries the same key (the
// grant queue is the PC's: a second grant of a key gives nothing, this session or a later one).
//
// Pure: the decisions only; pickswap.ts gives it the game (its deps).

import { LAKE_SPOT } from "./lake.ts";

/** A look's placement: the piece's hash, its look's number, its map folder and place (drops.ts swaps). */
export interface LookPlace { readonly id: string; readonly look: number; readonly folder: string; readonly at: readonly number[] }

/** The save slot's key of the done places. */
export const LOOKS_DONE = "looksDone";
/** The save slot's key of the looks taken and not paid yet, each { look, place, key } (bug 663: in memory alone, a save
 *  made at the take and loaded again had the place done and the item never asked for). */
export const LOOKS_WAITING = "looksWaiting";
/** How far from Link the look he took may be (he takes it within reach: about 1 m). */
export const LOOK_REACH = 4;
/** How far apart Link may stand at two takes of one piece (he takes it from about 1 m, from either side). */
const SAME_SPOT = 2;
/** The far keys tried for one take: more than any look has places. */
const MOST_KEYS = 50;
/** Frames in play a take waits before it is paid: the pouch's count of a give or a take shows a frame late (Longshot
 *  #3644, "a give or a take counts what the pouch shows it moved"), so held() and remove() are asked once it has
 *  settled, and nothing here trusts remove()'s answer in the frame of the take. */
export const PAY_AFTER = 10;

export const lookKey = (seed: string, id: string): string => `${seed}/${id}`;

/** The done places kept in the save: a list of keys, anything else none. */
export function readDone(v: unknown): Set<string> {
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
}

/** The place of look `k` taken with Link at `link` in `map` (its folder): the nearest within LOOK_REACH, or null. */
export function lookPlaceOf(k: number, places: readonly LookPlace[], map: string | null,
  link: { x: number; y: number; z: number } | null): LookPlace | null {
  if (!map || !link) return null;
  const folder = map.split("_")[0];
  let best: LookPlace | null = null, bestD = LOOK_REACH;
  for (const p of places) {
    if (p.look !== k || p.folder !== folder || p.at.length < 3) continue;
    // Only the lake bottle uses this look number. Link can already be back
    // at the surface when the pickup is reported, outside normal reach.
    if (p.id === LAKE_SPOT) return p;
    const d = Math.hypot(link.x - p.at[0], link.y - p.at[1], link.z - p.at[2]);
    if (d <= bestD) { best = p; bestD = d; }
  }
  return best;
}

/** The places of the plan's looks: each named placement (dropsByName's named) with its swap's folder and place. */
export function lookPlaces(named: readonly { id: string; look: number }[],
  swaps: readonly { id: string; folder: string; at: readonly number[] }[]): LookPlace[] {
  const by = new Map(swaps.map((w) => [w.id, w]));
  return named.flatMap((n) => { const w = by.get(n.id); return w ? [{ id: n.id, look: n.look, folder: w.folder, at: w.at }] : []; });
}

/** A look taken and not paid, as the save keeps it: its number, its place's id (null: none near Link), its grant's key
 *  (null: taken again, nothing to give). */
export interface LookWaiting { look: number; place: string | null; key: string | null }

/** What the game asks of the looks: the save's record, the grant, the pouch, an actor's removal, the heal's guard. */
export interface LookDeps {
  readonly seed: string;
  readonly places: readonly LookPlace[];
  /** the seed's item of each look, by number */
  readonly items: readonly string[];
  readonly load: () => unknown;
  readonly keep: (v: string[]) => void;
  /** the looks taken and not paid (LOOKS_WAITING), read and kept */
  readonly waiting?: () => unknown;
  readonly keepWaiting?: (v: LookWaiting[]) => void;
  /** the look `k`'s game name (a take taken up again) */
  readonly nameOf?: (k: number) => string;
  /** a take paid: at `place`, or at none of the plan's near Link (null) with its look `k` */
  readonly paid?: (place: LookPlace | null, k: number) => void;
  /** The takes of look `k` at no place near Link in this save. Each has a key of its own: with one for the look, the
   *  second was answered "known" and its item lost. `used`: the numbers of the keys asked; `unplaced`: the takes paid whose
   *  place is not known yet; `credit`: the items Longshot gave again after a load of a save that lacks their takes, so the
   *  next takes of the look are those; `open`: the look's places not paid */
  readonly far?: (k: number) => { used: ReadonlySet<number>; unplaced: number; credit: number; open: number };
  /** a far take's key asked: its number is used */
  readonly farUsed?: (k: number, n: number) => void;
  /** the look's credit one more, or one less */
  readonly farCredit?: (k: number, by: 1 | -1) => void;
  /** a place's item given again by Longshot after a load, its take not in the save: paid */
  readonly givenAgain?: (place: LookPlace) => void;
  /** a take at `place` of a piece paid before, away from it: the place is that take's */
  readonly farFound?: (place: LookPlace) => void;
  /** `left`: a take of an earlier play, taken up again after a load. `known`: called when the key was given before. `seen`:
   *  its get window was seen (LookTakes.newest) */
  readonly grant: (item: string, key: string, confirm?: () => void, left?: boolean, known?: () => void, seen?: boolean) => void;
  readonly lakeTaken?: () => void;
  /** how many of the look's name Link holds (null: the game has no pouch content of that name) */
  readonly held: (name: string) => number | null;
  readonly remove: (name: string) => boolean;
  /** an actor taken out of the map; false when it can't be now (not in play), to be asked again */
  readonly despawn: (actor: unknown) => boolean;
  readonly healGuard: (name: string) => void;
  readonly log: (s: string) => void;
}

/** The looks' takes, a save's done places, and the looks to take out of the map. */
export class LookTakes {
  private done: Set<string>;
  private confirmedLake: LookPlace | null = null;
  /** the lake's look asked for and not answered: its note stays in the save until then */
  private lakeAsked: LookWaiting | null = null;
  private readonly owed: { name: string; look: number; item: string; key: string | null; place: LookPlace | null; at: number; left?: true; seen?: boolean }[] = [];
  private tick = 0;
  /** where Link stood at this play's far takes: a look can still stand after its take, and is then the same piece */
  private farAt: { look: number; map: string | null; at: { x: number; y: number; z: number } }[] = [];
  private readonly out: unknown[] = [];
  constructor(private readonly d: LookDeps) { this.done = readDone(d.load()); this.takeUp(); }

  /** The last take waiting to be paid, for its `seen`: whether Link had its get window (pickswap.ts). */
  newest(): { seen?: boolean } | null { return this.owed.at(-1) ?? null; }

  /** Another save loaded: its own done places. */
  reload(): void { this.done = readDone(this.d.load()); this.owed.length = 0; this.farAt = []; this.confirmedLake = this.lakeAsked = null; this.takeUp(); }

  /** The save's own looks taken and not paid yet, each once, of the plan as it is. */
  private takeUp(): void {
    const v = this.d.waiting?.();
    if (!Array.isArray(v)) return;
    for (const row of v as (Partial<LookWaiting> | null)[]) {
      const k = row?.look, item = typeof k === "number" ? this.d.items[k] : undefined;
      if (typeof k !== "number" || !item || typeof row!.key !== "string") continue;
      const place = row!.place === null ? null : this.d.places.find((p) => p.id === row!.place && p.look === k);
      if (place === undefined || !this.isKeyOf(row!.key, place, k) || (place && this.isDone(place)) || this.owed.some((o) => o.key === row!.key)) continue;
      this.owed.push({ name: this.d.nameOf?.(k) ?? "", look: k, item, key: row!.key, place, at: this.tick, left: true });
      this.d.log(`looks: look ${k}${place ? ` at ${place.id}` : ""}: taken in this save and not paid yet: ${item} owed`);
    }
  }
  private keepOwed(): void {
    this.d.keepWaiting?.([...(this.lakeAsked ? [this.lakeAsked] : []),
      ...this.owed.filter((o) => o.key).map((o) => ({ look: o.look, place: o.place?.id ?? null, key: o.key }))]);
  }
  private keyOf(place: LookPlace | null, k: number): string {
    if (place) return lookKey(this.d.seed, place.id);
    const used = this.d.far?.(k).used;
    for (let n = 1; ; n++) {
      const key = `${this.d.seed}/look${k}${n > 1 ? `.${n}` : ""}`;
      if (!used?.has(n) && !this.owed.some((o) => o.key === key)) return key;
    }
  }
  /** The look and the number of a far take's key, or null. */
  private farOf(key: string): { k: number; n: number } | null {
    const far = `${this.d.seed}/look`;
    const m = key.startsWith(far) ? /^(\d+)(?:\.(\d+))?$/.exec(key.slice(far.length)) : null;
    return m && this.d.items[Number(m[1])] ? { k: Number(m[1]), n: Number(m[2] ?? 1) } : null;
  }
  /** A far take's item asked for. A key given before in this slot (a save with no note of it: an older build's, or its
   *  notes older than itself) is not this take's, so the next one is asked: an item twice is better than one lost. Not
   *  for a take the save had as waiting: that key is its own, given again by Longshot. */
  private askFar(item: string, k: number, key: string, left: boolean | undefined, seen: boolean | undefined, tries = 0): void {
    const slot = this.done, far = this.farOf(key);
    if (far) this.d.farUsed?.(k, far.n);
    this.d.grant(item, key, undefined, left, left || !this.d.farUsed || tries >= MOST_KEYS ? undefined : () => {
      if (slot !== this.done) return;
      this.d.log(`looks: ${key} was given before in this slot: the next key asked`);
      this.askFar(item, k, this.keyOf(null, k), left, seen, tries + 1);
    }, seen);
  }

  /** Longshot gave the grant of `key`: after a load, one given since that save, and the save may lack its take. */
  given(key: string): void {
    const waits = this.owed.find((o) => o.key === key);
    const far = this.farOf(key);
    if (!far) {
      const place = this.d.places.find((p) => lookKey(this.d.seed, p.id) === key);
      if (place && !waits && this.lakeAsked?.key !== key && !this.isDone(place)) this.d.givenAgain?.(place);
      return;
    }
    if (this.d.far?.(far.k).used.has(far.n) !== false) return;   // (this save's own)
    this.d.farUsed?.(far.k, far.n);
    this.d.log(`looks: ${key} given again after the load${waits ? "" : ": the next take of its look is that one"}`);
    if (!waits) { this.d.farCredit?.(far.k, 1); return; }
    waits.key = null; waits.item = "";   // (only the pick-up is still to be taken back)
    this.keepOwed();
    this.d.paid?.(null, far.k);
  }
  /** The place's piece was paid by a take away from it: done, so that it is not paid by hand if it still stands. */
  found(place: LookPlace): void {
    this.done.add(lookKey(this.d.seed, place.id));
    this.d.keep([...this.done].sort());
  }
  private isKeyOf(key: string, place: LookPlace | null, k: number): boolean {
    if (place) return key === this.keyOf(place, k);
    const far = `${this.d.seed}/look${k}`;
    return key === far || (key.startsWith(far + ".") && /^\d+$/.test(key.slice(far.length + 1)));
  }

  /** How many of look `k`'s places no take has paid or will: a far take pays for one of them, unknown which. */
  private room(k: number): number {
    const f = this.d.far?.(k);
    return f ? f.open - f.unplaced - this.owed.filter((o) => o.key && o.look === k).length : 1;
  }
  /** Whether a piece of look `k` was taken from this very spot before, in this play. */
  private sameSpot(k: number, map: string | null, link: { x: number; y: number; z: number } | null): boolean {
    return !!link && this.farAt.some((f) => f.look === k && f.map === map && Math.hypot(link.x - f.at.x, link.y - f.at.y, link.z - f.at.z) <= SAME_SPOT);
  }

  /** Whether a take at the place waits to be paid, or one of its look that was at no place near Link: that may be it. */
  waitsAt(id: string): boolean {
    const look = this.d.places.find((p) => p.id === id)?.look;
    return this.lakeAsked?.place === id || this.owed.some((o) => o.key && (o.place ? o.place.id === id : o.look === look));
  }
  /** A place the save has as done whose item was never paid nor noted (paidchecks.ts): owed now. */
  lost(place: LookPlace): void {
    const item = this.d.items[place.look];
    if (!item || this.isDone(place) || this.waitsAt(place.id)) return;
    this.owed.push({ name: this.d.nameOf?.(place.look) ?? "", look: place.look, item, key: this.keyOf(place, place.look), place, at: this.tick, left: true });
    this.keepOwed();
  }

  isDone(p: LookPlace): boolean { return this.done.has(lookKey(this.d.seed, p.id)); }

  /** The game granted look `k` (`name`) with Link at `link` in `map`; `actor` the look standing there, if seen. */
  taken(name: string, k: number, map: string | null, link: { x: number; y: number; z: number } | null): "owed" | "again" | "unknown" {
    const item = this.d.items[k];
    if (!item) { this.d.log(`looks: ${name} taken, which the plan has no item for`); return "unknown"; }
    const place = lookPlaceOf(k, this.d.places, map, link);
    if (place && this.isDone(place)) {
      this.d.log(`looks: ${name} at ${place.id} taken again: done in this save, nothing given`);
      this.owed.push({ name, look: k, item: "", key: null, place, at: this.tick });
      return "again";
    }
    if ((this.d.far?.(k).credit ?? 0) > 0 && !(!place && this.sameSpot(k, map, link)) && !this.owed.some((o) => o.key && place && o.place === place)) {
      this.d.log(`looks: ${name} taken ${place ? `at ${place.id}` : "away from every place"}: its item was given again after the load, nothing more`);
      this.d.healGuard(`look ${name}`);
      this.owed.push({ name, look: k, item: "", key: null, place, at: this.tick });
      this.d.farCredit?.(k, -1);
      if (place) this.found(place);
      else if (link) this.farAt.push({ look: k, map, at: { ...link } });
      this.d.paid?.(place, k);
      return "again";
    }
    // (every place of the look left is paid for by a take away from it: this is one of those pieces again. Two pieces
    //  taken from one spot are told apart by the game's marks: the second's place is found done and unpaid, paidchecks.ts)
    if (place ? this.room(k) <= 0 && !this.owed.some((o) => o.key && o.place === place) : this.room(k) <= 0 || this.sameSpot(k, map, link)) {
      this.d.log(`looks: ${name} taken ${place ? `at ${place.id}` : "away from every place"}: paid for already, nothing given`);
      this.owed.push({ name, look: k, item: "", key: null, place, at: this.tick });
      if (place && (this.d.far?.(k).unplaced ?? 0) > 0) {
        this.found(place);
        this.d.farFound?.(place);
      }
      return "again";
    }
    if (!place && link) this.farAt.push({ look: k, map, at: { ...link } });
    // (the heal's guard from now: the piece heals Link as it is taken, bug 4; swaps.ts keeps his life from rising)
    this.d.healGuard(`look ${name}`);
    if (!place) this.d.log(`looks: ${name} taken at no place of the plan's near Link (${map ?? "?"}): ${item} owed, keyed by the look`);
    this.owed.push({ name, look: k, item, key: this.keyOf(place, k), place, at: this.tick });
    this.keepOwed();
    this.d.log(`looks: ${name} taken${place ? ` at ${place.id}` : ""}: ${item} owed`);
    return "owed";
  }

  /** In play, after the take's scene: the oldest owed paid (the look taken back if held, the item granted with its
   *  key, the place kept done), once PAY_AFTER of step()'s frames have passed since its take. The paid one's place
   *  (null: none of the plan's), or false: none due. */
  pay(): LookPlace | null | false {
    // A grant can settle while paused or loading. Only commit in play.
    if (this.confirmedLake) {
      const place = this.confirmedLake;
      this.confirmedLake = this.lakeAsked = null;
      this.done.add(lookKey(this.d.seed, place.id));
      this.d.keep([...this.done].sort());
      this.keepOwed();
      this.d.paid?.(place, place.look);
      this.d.lakeTaken?.();
      return place;
    }
    const o = this.owed[0];
    if (!o || this.tick - o.at < PAY_AFTER) return false;
    this.owed.shift();
    let h: number | null = null;
    try { h = this.d.held(o.name); } catch { h = null; }
    if (h !== null && h > 0) this.d.log(`looks: ${o.name} held ${h}: ${this.d.remove(o.name) ? "a take asked" : "the take refused"}`);
    else this.d.log(`looks: ${o.name} held ${h ?? "no pouch content"}: nothing to take back`);
    if (!o.key) return o.place;   // (taken again: nothing given)
    if (o.place?.id === LAKE_SPOT) {
      const slot = this.done, key = o.key;
      this.lakeAsked = { look: o.look, place: o.place.id, key };
      this.d.grant(o.item, key, () => {
        if (slot !== this.done || slot.has(key)) return;
        this.confirmedLake = o.place;
      }, o.left, undefined, o.seen);
      return null;
    }
    if (o.place) this.d.grant(o.item, o.key, undefined, o.left, undefined, o.seen);
    else this.askFar(o.item, o.look, o.key, o.left, o.seen);
    if (o.place) {
      this.done.add(o.key);
      this.d.keep([...this.done].sort());
    }
    this.keepOwed();
    this.d.paid?.(o.place, o.look);
    return o.place;
  }

  /** A look made in the map (`actor` at `pos`, look `k`): taken out when its place is done. */
  spawned(actor: unknown, k: number, map: string | null, pos: { x: number; y: number; z: number } | null): boolean {
    const place = lookPlaceOf(k, this.d.places, map, pos);
    if (!place || !this.isDone(place)) return false;
    this.out.push(actor);
    this.d.log(`looks: the look at ${place.id} is done in this save: taken out of the map`);
    return true;
  }

  /** Each frame in play: the frames counted for pay(), and the looks to take out, asked again until the game takes them. */
  step(): void {
    this.tick++;
    for (let i = this.out.length - 1; i >= 0; i--) {
      let ok = false;
      try { ok = this.d.despawn(this.out[i]); } catch { ok = true; }   // (gone already: nothing more to do)
      if (ok) this.out.splice(i, 1);
    }
  }
}
