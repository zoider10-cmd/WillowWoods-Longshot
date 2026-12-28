// Four Pieces of Heart make a heart, wherever the fourth came from (placement 81: a pot, a Gold Skulltula, a lying prize
// and the Master Sword's pedestal give a Piece of Heart too, and the mod grants it). The game makes the heart in its own
// scenes alone (Dm_SY_Get::CheckHeart); a piece granted by a mod only counts up in the bag, so a fourth stayed a fourth.
// Once four have been held for SETTLE frames of play (swaps.ts, which puts a gift's fourth right after AFTER frames, and
// the game's own scene come first), Link's most life is raised by a heart and the four are taken.
// A Heart Container is no item to a mod's grant at all (Longshot's docs/modding/items.md, "Not items here"): where the mod
// gives one, Link's most life is raised by a heart once its check is done and the save has no note of it (`Containers`),
// as Triforce Pieces are counted. The game saves by itself the moment a pick-up is taken, before the mod has paid it, so a
// note made at the take would be missing after a death; a done check is not.
// Pure but for startHearts: the frame's logic runs on a game of the caller's (test/hearts.test.ts).

import { state, update } from "longshot/game";
import { held, remove } from "longshot/items";
import { keepRecord, recordOf } from "./saveseed.ts";
import player from "longshot/player";
import { notify } from "longshot/ui";
import log from "longshot/log";
import { canSetMaxLife, HEART, PIECE, setMaxLife } from "./maxlife.ts";
import { seedLoaded, seedUpdate } from "./seedplay.ts";

/** Frames in play with four pieces held before they are made a heart. */
export const SETTLE = 150;
/** Most life at the most, in quarter hearts (20 hearts). */
export const MOST = 80;

export interface HeartIo {
  inPlay(): boolean;
  pieces(): number | null;
  maxLife(): number | null;
  setMaxLife(v: number): boolean;
  /** takes `n` pieces; whether the game takes the ask */
  take(n: number): boolean;
  made(maxLife: number): void;
}

/** Makes each four pieces held a heart. */
export class Hearts {
  private frames = 0;
  constructor(private readonly io: HeartIo) {}
  reset(): void { this.frames = 0; }
  step(): void {
    if (!this.io.inPlay()) { this.frames = 0; return; }
    if ((this.io.pieces() ?? 0) < 4) { this.frames = 0; return; }
    if (++this.frames < SETTLE) return;
    this.frames = 0;
    const most = this.io.maxLife();
    if (most === null || most + HEART > MOST) return;
    // (the heart first: refused, the pieces stay; the pieces refused, the heart is taken back)
    if (!this.io.setMaxLife(most + HEART)) return;
    if (!this.io.take(4)) { this.io.setMaxLife(most); return; }
    this.io.made(most + HEART);
  }
}

export interface ContainerIo {
  inPlay(): boolean;
  maxLife(): number | null;
  setMaxLife(v: number): boolean;
  isDone(id: string): boolean;
  load(): unknown;
  keep(ids: string): void;
}

const EVERY = 10;   // (frames between two looks at the checks)
/** Gives the Heart Containers of the checks `ids`, each once a save, one a look so the HUD's gauge follows each. A
 *  check must have read done for SETTLE frames of play first: the game writes the save it asked for at the take a
 *  little later (Longshot's storage.md: the mod's data is taken the frame after the request, the game's file up to
 *  10 s on), and a heart raised at once could be in that save without its note, to be given again after a death.
 *  Given later, heart and note go into the same save; a death before it has the check done, no note and no heart:
 *  given then. */
export class Containers {
  private given = new Set<string>();
  private frame = 0;
  private since = new Map<string, number>();   // (a check done and not given: the frame of play it was first seen so)
  private played = 0;                           // (frames of play counted, a look at a time)
  constructor(private readonly ids: readonly string[], private readonly io: ContainerIo) { this.load(); }
  load(): void {
    this.given.clear();
    this.since.clear();
    try { for (const id of JSON.parse(String(this.io.load() ?? "[]")) as unknown[]) if (typeof id === "string") this.given.add(id); } catch { /* (none kept) */ }
  }
  step(): void {
    if (++this.frame % EVERY || !this.io.inPlay()) return;
    this.played += EVERY;
    let id: string | undefined;
    for (const x of this.ids) {
      if (this.given.has(x)) continue;
      if (!this.io.isDone(x)) { this.since.delete(x); continue; }
      const first = this.since.get(x);
      if (first === undefined) this.since.set(x, this.played);
      else if (id === undefined && this.played - first >= SETTLE) id = x;
    }
    if (id === undefined) return;
    const most = this.io.maxLife();
    if (most === null || (most + HEART <= MOST && !this.io.setMaxLife(most + HEART))) return;   // (tried again)
    this.given.add(id);
    this.since.delete(id);
    this.io.keep(JSON.stringify([...this.given]));
    log.info(`hearts: the Heart Container of ${id} given (most life ${Math.min(MOST, most + HEART)})`);
  }
}

/** Off: the game makes the hearts itself (startHearts says how that was seen). */
const HEARTS_BY_THE_MOD: boolean = false;
const CONTAINERS_KEY = "heartContainers";
let active = false;
/** Whether Heart Containers are given here, by their checks (holders.ts then grants nothing for one). */
export const givesContainers = (): boolean => active;

let started = false;
/** NOT STARTED, on purpose (2026-12-22). Seen in the game on Longshot 443eed107 with this file off (the test runs
 *  Heart651 and Retry651: a fourth Piece of Heart from a lying spot, a pot and a Gold Skulltula each made a heart,
 *  pieces 3 to 0; a lying Heart Container raised most life 16 to 20; both kept after a death and a restart): the
 *  game itself makes the heart when the mod grants the piece or the container. This file was never on in the game
 *  (it asked for a feature name no Longshot has), and turned on it would give each of those hearts a second time.
 *  It stays off until a kind of spot is SEEN to need it, and then only for that kind. The decisions above are kept,
 *  with their tests, for that day. `ids` and `isDone` as before. */
export function startHearts(ids: readonly string[], isDone: (id: string) => boolean): void {
  if (started) return;
  started = true;
  if (!HEARTS_BY_THE_MOD) { void ids; void isDone; return; }
  if (!canSetMaxLife()) return;
  const inPlay = (): boolean => { try { const s = state(); return s.mode === "play" && !s.loading; } catch { return false; } };
  const maxLife = (): number | null => player.state()?.maxLife ?? null;
  active = true;
  const given = new Containers(ids, { inPlay, maxLife, setMaxLife, isDone, load: () => recordOf(CONTAINERS_KEY),
    keep: (v) => { try { keepRecord(CONTAINERS_KEY, v); } catch (e) { log.warn(`hearts: the containers given not kept: ${e}`); } } });
  const me = new Hearts({
    inPlay,
    pieces: () => { try { return held(PIECE); } catch { return null; } },
    maxLife,
    setMaxLife,
    take: (n) => { try { return remove(PIECE, { count: n }); } catch { return false; } },
    made: (v) => {
      log.info(`hearts: four Pieces of Heart made a heart (most life ${v})`);
      try { notify("Four Pieces of Heart made a new Heart Container!", { key: "way2-heart", seconds: 6 }); } catch { /* (no HUD now) */ }
    },
  });
  seedLoaded.on(() => { me.reset(); given.load(); });
  seedUpdate.on(() => { given.step(); me.step(); });
}
