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
/** How far from Link the look he took may be (he takes it within reach: about 1 m). */
export const LOOK_REACH = 4;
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

/** What the game asks of the looks: the save's record, the grant, the pouch, an actor's removal, the heal's guard. */
export interface LookDeps {
  readonly seed: string;
  readonly places: readonly LookPlace[];
  /** the seed's item of each look, by number */
  readonly items: readonly string[];
  readonly load: () => unknown;
  readonly keep: (v: string[]) => void;
  readonly grant: (item: string, key: string, confirm?: () => void) => void;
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
  private readonly owed: { name: string; item: string; key: string | null; place: LookPlace | null; at: number }[] = [];
  private tick = 0;
  private readonly out: unknown[] = [];
  constructor(private readonly d: LookDeps) { this.done = readDone(d.load()); }

  /** Another save loaded: its own done places. */
  reload(): void { this.done = readDone(this.d.load()); this.owed.length = 0; this.confirmedLake = null; }

  isDone(p: LookPlace): boolean { return this.done.has(lookKey(this.d.seed, p.id)); }

  /** The game granted look `k` (`name`) with Link at `link` in `map`; `actor` the look standing there, if seen. */
  taken(name: string, k: number, map: string | null, link: { x: number; y: number; z: number } | null): "owed" | "again" | "unknown" {
    const item = this.d.items[k];
    if (!item) { this.d.log(`looks: ${name} taken, which the plan has no item for`); return "unknown"; }
    const place = lookPlaceOf(k, this.d.places, map, link);
    if (place && this.isDone(place)) {
      this.d.log(`looks: ${name} at ${place.id} taken again: done in this save, nothing given`);
      this.owed.push({ name, item: "", key: null, place, at: this.tick });
      return "again";
    }
    // (the heal's guard from now: the piece heals Link as it is taken, bug 4; swaps.ts keeps his life from rising)
    this.d.healGuard(`look ${name}`);
    if (!place) this.d.log(`looks: ${name} taken at no place of the plan's near Link (${map ?? "?"}): ${item} owed, keyed by the look`);
    this.owed.push({ name, item, key: place ? lookKey(this.d.seed, place.id) : `${this.d.seed}/look${k}`, place, at: this.tick });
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
      this.confirmedLake = null;
      this.done.add(lookKey(this.d.seed, place.id));
      this.d.keep([...this.done].sort());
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
      this.d.grant(o.item, key, () => {
        if (slot !== this.done || slot.has(key)) return;
        this.confirmedLake = o.place;
      });
      return null;
    }
    this.d.grant(o.item, o.key);
    if (o.place) {
      this.done.add(o.key);
      this.d.keep([...this.done].sort());
    }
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
