// The run-time world in pieces (C1): a world read from the game (src/worldread.ts) is kept in the mod's storage and
// handed to a seed worker in parts, because a stored value holds 262,144 bytes of JSON and a worker's message 1 MB,
// and the slim world is about 0.8 MB. Each part is a list of whole map files; the head has the rest.
//
// A zero is kept as 0, never -0: tools/make_local.ts wrote data/world.json with JSON.stringify, which writes a -0 as 0,
// so the seeds made until now read a 0 there. Done here, where the world is cut, so the world is the same whichever way
// it travels.
//
// A place, a turn and a scale travel as their 32-bit floats' bits, whole numbers, not as fractions: a stored fraction
// read back from the disk may come back one step of its last digit off (seen in the fake game's stored data, in 2125
// of the reference world's values), and the seed maker's world must be the game's to the bit.
// The map files hold 32-bit floats, so their bits say them whole. Pure: no Longshot import.

import type { World, WorldActor, WorldFile } from "./port/pipeline/src/front.ts";

/** What a world is besides its map files, and what it is checked by when put together again. */
export interface WorldHead {
  /** this form's version: another is read again from the game */
  v: number;
  stoneLabels: string[] | null;
  lessonFlagged: string[] | null;
  parts: number; files: number; actors: number;
  /** FNV-1a 32 of the files' values in order, then the labels and names */
  hash: string;
}

export const WORLD_FORM = 1;
/** A part's JSON, about (small parts: keeping one costs the entry's frame its size in time), and at most, for a part
 *  of one big map file (a stored value: 262,144 bytes; a letter outside ASCII is more than a byte, so well under) */
export const PART_BYTES = 64000;
export const PART_HARD = 200000;

function fnv(text: string, h = 0x811c9dc5): number {
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}

const F = new Float32Array(1), U = new Uint32Array(F.buffer);
/** a number as its 32-bit float's bits (a zero: 0); one that is no 32-bit float is refused */
function bitsOf(x: number, what: string): number {
  if (x === 0) return 0;
  F[0] = x;
  if (F[0] !== x && !(x !== x)) throw new Error(`${what}: ${x} is no 32-bit float (a map file's places are)`);
  return U[0];
}
const floatOf = (bits: number): number => { U[0] = bits; return F[0]; };
const packed = (v: number[] | undefined, what: string): number[] | undefined => v && v.map((x) => bitsOf(x, what));
const unpacked = (v: number[] | undefined): number[] | undefined => v && v.map(floatOf);

/** A map file as it travels: a WorldFile whose places, turns and scales (and its stones' places) are their floats' bits. */
export type PackedFile = WorldFile & { readonly packed?: never };

const each = (f: WorldFile, to: (v: number[] | undefined) => number[] | undefined): WorldFile => {
  const actors = f.actors.map((x) => {
    const y: WorldActor = { ...x };
    if (x.t) y.t = to(x.t);
    if (x.r) y.r = to(x.r);
    if (x.s) y.s = to(x.s);
    return y;
  });
  return { ...f, actors, ...(f.stones ? { stones: f.stones.map(([n, at]) => [n, to(at)!] as [string, number[]]) } : {}) };
};
/** A file as it is kept and sent. */
export const packFile = (f: WorldFile): PackedFile => each(f, (v) => packed(v, f.rel));
/** A kept file as the seed maker reads it. */
export const unpackFile = (f: PackedFile): WorldFile => each(f, unpacked);

/** A packed file's text for the hash: its fields in a fixed order (a stored object's keys may come back in another). */
function canon(f: PackedFile): string {
  return JSON.stringify([f.rel, f.skipped === undefined ? null : 1, f.dropKey ?? null, f.parses ?? null, f.stones ?? null,
    f.actors.map((a) => [a.h ?? null, a.h32 ?? null, a.g ?? null, a.n ?? null, a.t ?? null, a.r ?? null, a.s ?? null, a.d ?? null])]);
}
const END = (h: number, labels: string[] | null, flagged: string[] | null): string =>
  fnv(JSON.stringify([labels, flagged]), h).toString(16).padStart(8, "0");

/**
 * Cuts a world into parts of whole files as its files come (a file a call: the entry reads one a frame), each part's
 * JSON about `max` bytes (a file bigger than `hard` alone is refused). `full`: a part that is full, to keep.
 */
export class WorldCutter {
  private now: PackedFile[] = [];
  private size = 2;
  private h = 0x811c9dc5;
  private n = 0;
  private files = 0;
  private actors = 0;
  private readonly hard: number;
  /** `max`: a part's size before the next file starts a new one; `hard`: a file's own size at most (left out: `max`
   *  when given, PART_HARD with the default `max`) */
  constructor(private readonly full: (i: number, part: PackedFile[]) => void, private readonly max = PART_BYTES, hard?: number) {
    this.hard = hard ?? (max === PART_BYTES ? PART_HARD : max);
  }
  add(f0: WorldFile): void {
    const f = packFile(f0);
    const n = JSON.stringify(f).length + 1;
    if (n + 2 > this.hard) throw new Error(`${f.rel}: ${n} bytes of the world in one map file, more than a part holds (${this.hard})`);
    if (this.now.length && this.size + n > this.max) this.flush();
    this.now.push(f);
    this.size += n;
    this.h = fnv(canon(f), this.h);
    this.files++;
    this.actors += f.actors.length;
  }
  private flush(): void {
    this.full(this.n++, this.now);
    this.now = [];
    this.size = 2;
  }
  /** The last part given, and the head. */
  end(stoneLabels: string[] | null, lessonFlagged: string[] | null): WorldHead {
    if (this.now.length || !this.n) this.flush();
    return { v: WORLD_FORM, stoneLabels, lessonFlagged, parts: this.n, files: this.files, actors: this.actors, hash: END(this.h, stoneLabels, lessonFlagged) };
  }
}

/** A whole world cut into parts at once (tools and tests: the entry cuts as it reads). */
export function cutWorld(world: World, max = PART_BYTES): { head: WorldHead; parts: PackedFile[][] } {
  const parts: PackedFile[][] = [];
  const c = new WorldCutter((_i, p) => { parts.push(p); }, max);
  for (const f of world.files) c.add(f);
  return { head: c.end(world.stoneLabels, world.lessonFlagged), parts };
}

/** Whether a value is a head of this form. */
export function isHead(v: unknown): v is WorldHead {
  const h = v as WorldHead | null;
  return !!h && typeof h === "object" && h.v === WORLD_FORM && Number.isInteger(h.parts) && h.parts > 0 && typeof h.hash === "string" &&
    (h.stoneLabels === null || Array.isArray(h.stoneLabels)) && (h.lessonFlagged === null || Array.isArray(h.lessonFlagged));
}

/** A world put together: collects the parts as they come, and gives the world (its floats again) once all are there and
 *  their hash is the head's. */
export class WorldJoin {
  private got: (PackedFile[] | undefined)[];
  constructor(readonly head: WorldHead) {
    if (!isHead(head)) throw new Error("a world's head of another form");
    this.got = new Array<PackedFile[] | undefined>(head.parts).fill(undefined);
  }
  add(i: number, files: PackedFile[]): void {
    if (!Number.isInteger(i) || i < 0 || i >= this.head.parts || !Array.isArray(files)) throw new Error(`a world's part ${i} of ${this.head.parts}`);
    this.got[i] = files;
  }
  get whole(): boolean { return this.got.every((p) => p !== undefined); }
  world(): World {
    if (!this.whole) throw new Error(`the world has ${this.got.filter((p) => p !== undefined).length} of its ${this.head.parts} parts`);
    let h = 0x811c9dc5;
    for (const p of this.got) for (const f of p!) h = fnv(canon(f), h);
    const hash = END(h, this.head.stoneLabels, this.head.lessonFlagged);
    if (hash !== this.head.hash) throw new Error(`the world's parts are not its head's (${hash}, not ${this.head.hash})`);
    return { files: this.got.flatMap((p) => p!.map(unpackFile)), stoneLabels: this.head.stoneLabels, lessonFlagged: this.head.lessonFlagged };
  }
}

/** The world of a head and all its parts. */
export function joinWorld(head: WorldHead, parts: readonly PackedFile[][]): World {
  const j = new WorldJoin(head);
  parts.forEach((p, i) => j.add(i, p));
  return j.world();
}
