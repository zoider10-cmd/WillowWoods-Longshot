// The fake game serving a seed as the real game does after the restart, for the tests that want the entry's own verdict
// on it (src/main.ts check, verifyFixes) and not the tests' `trust`. The fake game applies no content: it only says what
// the content module declared (game.content.outputs). So this plays Longshot's part with made-up files: each declared
// patch is applied to a made-up file of the same path, and every prepared file no patch names is served "as made", a
// stand-in of the made length whose FNV-1a 32 is the made hash (data/fixes.json's, this PC's: no game file is read or
// kept here). What that shows and what it cannot: test/defaultrestart.test.ts.

import type { FakeGame } from "longshot/testing";
import PREPARED from "../data/fixes.json" with { type: "json" };
import TYPED from "../data/fixes_typed.json" with { type: "json" };
import KEYS from "../data/worldkeys.json" with { type: "json" };
import { FNV_START, RING, fnvPart } from "../src/fixcheck.ts";
import { MOD_ID } from "../src/fixed.ts";
import { POUCH } from "../src/pouchcopies.ts";
import { modWord } from "../src/race.ts";
import { flagList } from "./byml.ts";
import { arr, bool, dict, f32, int, leByml, sarc, str, u64, type Node } from "./lebyml.ts";
import { addLessonFlows, baseContent, restartFlagParts } from "./main.test.ts";
import { crowdOf } from "./madegame.ts";
import { addRefGame, refWorld } from "./worldref.ts";
import { STARTS } from "../src/waysout.ts";

// ---- a stand-in file: a length and an FNV-1a 32 of the test's choosing ----

const P = 0x01000193, P_INV = 0x359c449b;   // (the FNV prime and its inverse modulo 2^32)
const step = (h: number, b: number): number => Math.imul(h ^ b, P) >>> 0;
const back = (h: number, b: number): number => (Math.imul(h, P_INV) ^ b) >>> 0;
/** x^n modulo 2^32. */
function power(x: number, n: number): number {
  let m = 1;
  for (; n > 0; n = Math.floor(n / 2)) { if (n % 2) m = Math.imul(m, x); x = Math.imul(x, x); }
  return m >>> 0;
}
/** The states three bytes on from `from` (the third byte below `thirds`), each with its bytes: an open table. */
interface Front { state: Uint32Array; bytes: Uint32Array; mask: number }
function front(from: number, thirds: number): Front {
  const mask = (1 << (thirds > 1 ? 20 : 18)) - 1, state = new Uint32Array(mask + 1), bytes = new Uint32Array(mask + 1);
  for (let a = 0; a < 256; a++) {
    const h1 = step(from, a);
    for (let b = 0; b < 256; b++) {
      const h2 = step(h1, b);
      for (let c = 0; c < thirds; c++) {
        const h3 = step(h2, c);
        let at = h3 & mask;
        while (bytes[at] !== 0 && state[at] !== h3) at = (at + 1) & mask;
        state[at] = h3; bytes[at] = ((a << 16) | (b << 8) | c) + 1;
      }
    }
  }
  return { state, bytes, mask };
}
/** Six bytes that take the hash from the table's start to `to`: three from the table, three found back from `to`. */
function six(f: Front, to: number): number[] {
  for (let z = 0; z < 256; z++) {
    const h5 = back(to, z);
    for (let y = 0; y < 256; y++) {
      const h4 = back(h5, y);
      for (let x = 0; x < 256; x++) {
        const h3 = back(h4, x);
        let at = h3 & f.mask;
        while (f.bytes[at] !== 0 && f.state[at] !== h3) at = (at + 1) & f.mask;
        if (f.bytes[at] !== 0) { const abc = f.bytes[at] - 1; return [abc >> 16, (abc >> 8) & 255, abc & 255, x, y, z]; }
      }
    }
  }
  throw new Error(`no six bytes reach ${to}`);
}
/** The table from a hash's start, made once a test: every stand-in with no head of its own is searched in it (some
 *  16000 steps back a file, where a table of a file's own would be 65000 on and 65000 back). */
let START: Front | null = null;
/** `len` bytes: `head`, six bytes that make the whole hash to `hash`, zeros after. */
export function standIn(len: number, hash: number, head: Uint8Array = new Uint8Array(0)): Uint8Array {
  if (Math.imul(P, P_INV) !== 1) throw new Error("the FNV prime's inverse is wrong");
  if (head.length + 6 > len) throw new Error(`a stand-in of ${len} bytes cannot begin with ${head.length}`);
  const out = new Uint8Array(len);
  out.set(head);
  // (the zeros after only multiply: the six bytes must reach the hash divided by the prime once a zero)
  const to = Math.imul(hash, power(P_INV, len - head.length - 6)) >>> 0;
  out.set(six(head.length ? front(fnvPart(FNV_START, head, 0, head.length), 1) : (START ??= front(FNV_START, 4)), to), head.length);
  return out;
}
/** `bytes` and zeros after, `len` long (a served file bigger than the made one: only its start is read). */
const padded = (bytes: Uint8Array, len: number): Uint8Array => { const out = new Uint8Array(Math.max(len, bytes.length)); out.set(bytes); return out; };

// ---- this PC's prepared data ----

type Assets = Record<string, [number, number]>;
type Night = { pack: string; ai: string; to: string; utilityHash: number; logicHash: number; select: { target: string } };
const MADE = PREPARED as unknown as { assets?: Assets; night?: Night } | null;
/** The prepared files' [length, hash] by path (null: none made on this PC, tools/make_fixes.py). */
export const ASSETS: Assets | null = MADE?.assets ?? null;
export const POUCH_FILE = Object.keys(ASSETS ?? {}).find((k) => k.startsWith(POUCH)) ?? "";
/** Whether this PC has what a served game is made from: the prepared data and the reference world. */
export const canServe = (): boolean => !!ASSETS && !!POUCH_FILE && !!TYPED && !!refWorld && !!KEYS;

// ---- the pouch table ----

type Fields = Record<string, string | number | boolean>;
/** The prepared pouch table's rows, made up: the small key's (our models' rows copy it), the token's (a Triforce Piece's
 *  copies it), the Piece of Heart's (a lying piece's look copies it), the menu's Piece of Heart (the row of ours that goes
 *  last copies it, bug 1041) and one no seed touches. A copied row keeps every field but the ones its patch sets. */
export const POUCH_ROWS: readonly (readonly [string, Fields])[] = [
  ["Item_Dungeon_SmallKey", { PouchSpecialDeal: "SmallKey", BuyingPrice: 0, SellingPrice: 0, IsTest: true }],
  ["Item_Token_Gold", { PouchSpecialDeal: "Token", BuyingPrice: 0, SellingPrice: 0, IsTest: false }],
  ["Obj_Heart_Piece", { PouchSpecialDeal: "HeartPiece", BuyingPrice: 0, SellingPrice: 0, IsTest: false }],
  ["Pouch_Heart_Piece", { PouchSpecialDeal: "HeartPiece", IsTest: false }],
  ["Item_TestOther", { PouchSpecialDeal: "None", BuyingPrice: 40, SellingPrice: 20, IsTest: true }],
];
const leaf = (v: string | number | boolean): Node => (typeof v === "string" ? str(v) : typeof v === "boolean" ? bool(v) : int(v));
export const pouchBytes = (rows: readonly (readonly [string, Fields])[]): Uint8Array =>
  leByml(arr(...rows.map(([key, fields]) => dict({ ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, leaf(v)])), __RowId: str(key) }))));
/** Before the first start: the pouch table as prepared (its rows, its made length and hash), which the make reads for
 *  the base it keeps with the seed. */
export function addPreparedPouch(game: FakeGame): void {
  game.romfs.add(POUCH_FILE, preparedPouch());
}
const preparedPouch = (): Uint8Array => standIn(...ASSETS![POUCH_FILE], pouchBytes(POUCH_ROWS));

// ---- an event flow, written (the layout src/evflread.ts and src/race.ts read) ----

type Param = string | number | boolean;
/** (kind: 0 action, 1 switch, 2 fork (its branches are not written: src/evflread.ts reads none), 3 join, 4 subflow) */
export interface Ev { name: string; kind: 0 | 1 | 2 | 3 | 4; actor?: string; does?: string; params?: Record<string, Param>; next?: string | null; cases?: [number, string][] }

export function flowBytes(events: readonly Ev[], entries: readonly (readonly [string, string])[] = []): Uint8Array {
  const b: number[] = new Array(0x90).fill(0);
  const put16 = (at: number, x: number): void => { b[at] = x & 255; b[at + 1] = (x >> 8) & 255; };
  const put32 = (at: number, x: number): void => { for (let i = 0; i < 4; i++) b[at + i] = (x >>> (8 * i)) & 255; };
  const put64 = (at: number, x: number): void => { put32(at, x); put32(at + 4, 0); };
  const room = (n: number): number => { while (b.length % 8) b.push(0); const at = b.length; for (let i = 0; i < n; i++) b.push(0); return at; };
  const texts = new Map<string, number>();
  const text = (t: string): number => {
    let at = texts.get(t);
    if (at === undefined) { at = room(2 + t.length + 1); put16(at, t.length); for (let i = 0; i < t.length; i++) b[at + 2 + i] = t.charCodeAt(i); texts.set(t, at); }
    return at;
  };
  [..."BFEVFL"].forEach((c, i) => { b[i] = c.charCodeAt(0); });
  put16(0x08, 0x300); put16(0x20, 1); put64(0x28, 0x40); put64(0x40, 0x48);
  [..."EVFL"].forEach((c, i) => { b[0x48 + i] = c.charCodeAt(0); });
  // the actors, each with the actions and the queries its events use
  const actors = [...new Set(events.filter((e) => e.actor).map((e) => e.actor!))];
  const uses = (a: string, kind: number): string[] => [...new Set(events.filter((e) => e.actor === a && e.kind === kind && e.does).map((e) => e.does!))];
  const actorsAt = room(0x38 * actors.length);
  actors.forEach((a, i) => {
    const at = actorsAt + 0x38 * i;
    put64(at, text(a));
    [0, 1].forEach((kind) => {
      const names = uses(a, kind), list = room(8 * names.length);
      names.forEach((n, k) => put64(list + 8 * k, text(n)));
      put64(at + (kind ? 0x20 : 0x18), list);
      put16(at + (kind ? 0x32 : 0x30), names.length);
    });
  });
  const index = new Map(events.map((e, i) => [e.name, i] as const));
  const to = (name: string | null | undefined): number => {
    if (name === null || name === undefined) return 0xffff;
    const i = index.get(name);
    if (i === undefined) throw new Error(`a flow's link to ${name}, an event it has not`);
    return i;
  };
  const eventsAt = room(0x28 * events.length);
  events.forEach((e, i) => {
    const at = eventsAt + 0x28 * i;
    put64(at, text(e.name));
    b[at + 8] = e.kind;
    put16(at + 0x0c, e.actor ? actors.indexOf(e.actor) : 0xffff);
    put16(at + 0x0e, e.actor && e.does ? uses(e.actor, e.kind).indexOf(e.does) : 0xffff);
    const params = Object.entries(e.params ?? {});
    if (params.length) {
      const names = room(0x20 + 0x10 * params.length);
      put32(names + 4, params.length);
      params.forEach(([name], k) => put64(names + 0x20 + 0x10 * k, text(name)));
      const box = room(0x10 + 8 * params.length);
      b[box] = 1; put16(box + 2, params.length); put64(box + 8, names);
      params.forEach(([, value], k) => {
        const item = room(0x18);
        put16(item + 2, 1);
        if (typeof value === "string") { b[item] = 5; put64(item + 0x10, text(value)); }
        else if (typeof value === "boolean") { b[item] = 3; put32(item + 0x10, value ? 1 : 0); }
        else if (Number.isInteger(value)) { b[item] = 2; put32(item + 0x10, value | 0); }
        else { b[item] = 4; const f = new DataView(new ArrayBuffer(4)); f.setFloat32(0, value, true); put32(item + 0x10, f.getUint32(0, true)); }
        put64(box + 0x10 + 8 * k, item);
      });
      put64(at + 0x10, box);
    }
    if (e.kind !== 1) { if (e.kind !== 2) put16(at + 0x0a, to(e.next)); }
    else {
      const cases = e.cases ?? [], list = room(8 * cases.length);
      cases.forEach(([value, name], k) => { put32(list + 8 * k, value); put16(list + 8 * k + 4, to(name)); });
      put16(at + 0x0a, cases.length);
      put64(at + 0x18, list);
    }
  });
  if (entries.length) {
    const names = room(0x20 + 0x10 * entries.length), list = room(0x20 * entries.length);
    put32(names + 4, entries.length);
    entries.forEach(([name, first], k) => { put64(names + 0x20 + 0x10 * k, text(name)); put16(list + 0x20 * k + 0x1c, to(first)); });
    put16(0x48 + 0x18, entries.length); put64(0x48 + 0x38, names); put64(0x48 + 0x40, list);
  }
  put16(0x48 + 0x10, actors.length); put16(0x48 + 0x16, events.length);
  put64(0x48 + 0x28, actorsAt); put64(0x48 + 0x30, eventsAt);
  return Uint8Array.from(b);
}

type FlowOp = { op: "action"; id: string; actor: string; action: string; params?: Record<string, Param>; next?: string }
  | { op: "branch"; id: string; before: string; flag: string; then: string }
  | { op: "params"; event: string; set: Record<string, Param> };
/** A flag's game name as a flow asks it: the game's own, or this mod's content flag (":RaceOn"). */
const flagName = (flag: string): string => (flag.startsWith(":") ? `${modWord(MOD_ID)}.${flag.slice(1)}` : flag);

/** A flow patch's ops applied as Longshot writes them (docs/modding/files.md#event-flows; the forms src/race.ts,
 *  src/fixassets.ts and src/songs.ts read back): an action is a new event `<mod id>.<id>`; a branch a new switch asking
 *  the flag, case 0 on to `then`, case 1 to `before`, and what went to `before` goes to it; params are set where the
 *  event has them. */
export function patchFlow(events: Ev[], ops: readonly FlowOp[]): Ev[] {
  const own = new Set<string>();
  const named = (n: string): string => (own.has(n) ? `${MOD_ID}.${n}` : n);
  for (const op of ops) if (op.op !== "params") own.add(op.id);
  const out: Ev[] = events.map((e) => ({ ...e, cases: e.cases?.map((c) => [...c] as [number, string]) }));
  const made = new Set<string>();
  // (an event named by an earlier op's id only: a later one's is the game's, as Longshot reads the ops in order)
  const at = (n: string): string => (made.has(n) ? `${MOD_ID}.${n}` : own.has(n) && !out.some((e) => e.name === n) ? named(n) : n);
  for (const op of ops) {
    if (op.op === "action") {
      out.push({ name: `${MOD_ID}.${op.id}`, kind: 0, actor: op.actor, does: op.action, params: op.params, next: op.next ? at(op.next) : null });
      made.add(op.id);
    } else if (op.op === "branch") {
      const before = at(op.before), name = `${MOD_ID}.${op.id}`;
      for (const e of out) {
        if (e.next === before) e.next = name;
        for (const c of e.cases ?? []) if (c[1] === before) c[1] = name;
      }
      out.push({ name, kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool", params: { GameDataName: flagName(op.flag), Index: -1 },
        cases: [[0, at(op.then)], [1, before]] });
      made.add(op.id);
    } else {
      const e = out.find((x) => x.name === at(op.event));
      if (!e) throw new Error(`a params op for ${op.event}, an event the made-up flow has not`);
      for (const k of Object.keys(op.set)) if (!(k in (e.params ?? {}))) throw new Error(`${op.event} has no param ${k}`);
      e.params = { ...e.params, ...op.set };
    }
  }
  // (an action that goes on to a later op's event: named once every op is read)
  for (const e of out) if (e.kind === 0 && e.next && own.has(e.next) && !out.some((x) => x.name === e.next)) e.next = `${MOD_ID}.${e.next}`;
  for (const e of out) for (const c of e.cases ?? []) if (own.has(c[1]) && !out.some((x) => x.name === c[1])) c[1] = `${MOD_ID}.${c[1]}`;
  return out;
}

/** The made-up race flow of main.test.ts's raceFlow(), as events (the make read its questions from that one). */
const RACE_EVENTS: readonly Ev[] = [
  { name: "Event0", kind: 1, actor: "Player", does: "HasItem", params: { ActorName: "Item_Hookshot" }, cases: [[0, "Event2"], [1, "Event3"]] },
  { name: "Event1", kind: 1, actor: "Player", does: "HasItem", params: { ActorName: "Item_Longshot" }, cases: [[0, "Event2"]] },
  { name: "Event2", kind: 0 }, { name: "Event3", kind: 0 },
  { name: "Event4", kind: 1, actor: "Player", does: "HasItem", params: { ActorName: "Item_Longshot" }, cases: [[0, "Event2"], [1, "Event0"]] },
];
/** The prepared files' questions before a quest's step (tools/quest_steps.py), as the prepared flows have them:
 *  [the request, its quest, its step, the event after it]. */
export const STEP_REQUESTS: Readonly<Record<string, readonly (readonly [string, string, string, string | null])[]>> = {
  "Event/EventFlow/SageOfWater.bfevfl.zs": [["Event280", "SageOfWater", "Step05", null], ["Event282", "SageOfWater", "Step04", null]],
  "Event/EventFlow/MiniGame_DampeRace.bfevfl.zs": [["Event97", "SageOfForest", "Step02", "Event156"], ["Event132", "SageOfForest", "Step03", "Event187"]],
  "Event/EventFlow/Dm_SY_BancChangeArrive.bfevfl.zs": [["Event49", "SageOfShadow", "GoToDungeon", "Event304"], ["Event176", "SageOfShadow", "GotGlassTruth", "Event304"]],
  "Event/EventFlow/Get_StoneOfWater.bfevfl.zs": [["Event65", "Get_StoneOfWater", "Step07", "Event151"]],
};
/** The last Sages' flow (bug 975): the Prelude's scene and the first pull set the quest back only while one of the last two
 *  Sages' scenes was not seen (two questions each, tools/quest_steps.py); the pull begins the Forest quest, never sets it back. */
export const SAGES_FLOW = "Event/EventFlow/AllSage.bfevfl.zs";
const seenAsk = (name: string, flag: string, yes: string, no: string): Ev => ({ name, kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBool",
  params: { GameDataName: `HavePlayedEvent.${flag}`, Index: -1 }, cases: [[0, yes], [1, no]] });
const SAGES_EVENTS: readonly Ev[] = [
  { name: "Event75", kind: 0, actor: "ChallengeSystemActor", does: "EventTriggerShowChallengeProgressUI", params: { ChallengeName: "AllSage" } },
  { name: "Event34", kind: 0, actor: "ChallengeSystemActor", does: "EventExecuteRollbackChallengeStep", params: { ChallengeName: "AllSage", ChallengeStep: "Step01_01" }, next: "Event75" },
  seenAsk("WWStep901", "Dm_Awake_Shadow", "Event75", "Event34"),
  seenAsk("WWStep900", "Dm_Awake_Spirit", "WWStep901", "Event34"),
  { name: "Event37", kind: 0, actor: "TestActor", does: "TestAction", next: "WWStep900" },
  { name: "Event19", kind: 0, actor: "ChallengeSystemActor", does: "EventExecuteProgressChallengeStep", params: { ChallengeName: "SageOfForest", StepName: "Step01" } },
  { name: "WWStep904", kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBoolExp", params: { GameDataName: "SageOfForest_IsAfter_Step01_Exp" }, cases: [[1, "Event19"]] },
  { name: "Event18", kind: 0, actor: "ChallengeSystemActor", does: "EventExecuteProgressChallengeStep", params: { ChallengeName: "AllSage", StepName: "Step01" }, next: "WWStep904" },
  seenAsk("WWStep903", "Dm_Awake_Shadow", "WWStep904", "Event18"),
  seenAsk("WWStep902", "Dm_Awake_Spirit", "WWStep903", "Event18"),
  { name: "Event1", kind: 0, actor: "TestActor", does: "TestAction", next: "WWStep902" },
];
/** A made-up flow with the prepared file's questions and their requests, where it is one of those. */
export function withSteps(path: string, events: Ev[]): Ev[] {
  const out = [...events];
  const add = (e: Ev): void => { if (!out.some((x) => x.name === e.name)) out.push(e); };
  (STEP_REQUESTS[path] ?? []).forEach(([request, quest, step, then], i) => {
    if (then) add({ name: then, kind: 0, actor: "TestActor", does: "TestAction" });
    add({ name: request, kind: 0, actor: "ChallengeSystemActor", does: "EventExecuteProgressChallengeStep", params: { ChallengeName: quest, StepName: step }, next: then });
    add({ name: `WWStep${900 + i}`, kind: 1, actor: "GameDataActor", does: "EventQueryIsGameDataBoolExp", params: { GameDataName: `${quest}_IsAfter_${step}_Exp` },
      cases: then ? [[0, then], [1, request]] : [[1, request]] });
    add({ name: `Lead_Step${i}`, kind: 0, actor: "TestActor", does: "TestAction", next: `WWStep${900 + i}` });
  });
  if (path === SAGES_FLOW) for (const e of SAGES_EVENTS) add({ ...e });
  return out;
}

/** A made-up flow that has what a patch's ops name: each of the game's events they speak of an action that ends there
 *  (one a branch goes before is led to by another, as something leads to it in the game); a params op's params there,
 *  with other values. */
function madeFlow(ops: readonly FlowOp[]): Ev[] {
  const own = new Set(ops.flatMap((op) => (op.op === "params" ? [] : [op.id])));
  const events = new Map<string, Ev>();
  const game = (n: string | undefined): void => { if (n && !own.has(n) && !events.has(n)) events.set(n, { name: n, kind: 0, actor: "TestActor", does: "TestAction" }); };
  for (const op of ops) {
    if (op.op === "action") game(op.next);
    else if (op.op === "branch") {
      game(op.before); game(op.then);
      if (!own.has(op.before)) events.set(`Lead_${op.before}`, { name: `Lead_${op.before}`, kind: 0, actor: "TestActor", does: "TestAction", next: op.before });
    } else {
      game(op.event);
      const other = (v: Param): Param => (typeof v === "string" ? "Game_Own" : typeof v === "boolean" ? !v : v + 1);
      events.get(op.event)!.params = Object.fromEntries(Object.entries(op.set).map(([k, v]) => [k, other(v)]));
    }
  }
  return [...events.values()];
}

// ---- a seed's content, served ----

type PlacementOp = { op: "set" | "add" | "remove"; hash: string; path?: string; value?: unknown };
type KeyOp = { op: string; path: string; value?: unknown; type?: string };
type RowAdd = { op: string; key: string; from?: string; set?: Record<string, Param> };
type Patch = { target?: string; description?: string; placements?: PlacementOp[]; ops?: KeyOp[]; rows?: RowAdd[]; flow?: FlowOp[] };
interface Placed { id: string; actor: string; position: [number, number, number]; params: Record<string, unknown>; more: Record<string, Record<string, unknown>> }

const NIGHT_PARAM = "Enemy_Skulltula_Gold_Nocturnal";
const mapOfFile = (file: string): string => file.slice(file.lastIndexOf("/") + 1).replace(/_(Dynamic|Static)\.bcett\.byml(\.zs)?$/, "");   // (src/main.ts's)
const idOf = (hash: string): string => hash.replace(/^0x/, "").padStart(16, "0");
const RACE_FLOW = "Event/EventFlow/MiniGame_DampeRace.bfevfl.zs", FLAG_FILE = "GameData/GameDataList.Product.110.byml.zs";
/** The most bytes of a file the fake game is given here. It takes a file through a list of numbers, some ten times the
 *  file's size of the 64 MB heap a mod and its tests share: a file of 2.3 MB was refused with "out of memory" where one of
 *  2.2 MB was taken (measured 2026-12-23, nightly 1859). So the prepared files past 1 MiB (seven: Link's animation file,
 *  a model and five collision files, 45 of the 54 MB) are NOT given, and the entry's check finds them missing. */
export const MOST_BYTES = 1 << 20;

/** What the fake game is given for a seed. */
export interface Served {
  /** The pouch table's rows as served, added ones last. */
  readonly pouch: string[];
  /** The prepared files served as made, by a stand-in. */
  readonly asMade: string[];
  /** The prepared files a patch of the seed wrote: served changed, bigger than made. */
  readonly written: string[];
  /** The prepared files not given: too big for the fake game (MOST_BYTES). */
  readonly notGiven: string[];
  /** The declared patches' targets no served file was made for (the entry's check reads none of them). */
  readonly unread: string[];
}
/** A seed's served game, ready to give: every file, and what the fake game is told of its content (the placements with
 *  the patches' changes). */
interface Serving { readonly said: Served; readonly files: [string, Uint8Array][]; readonly content: object }

/**
 * The game as Longshot serves it with the content the content module has just declared (after game.fresh() and one
 * frame). `crowd`: placements more in a map file, that no patch and no check names.
 */
function servedFor(game: FakeGame, crowd: Readonly<Record<string, number>>): Serving {
  const outs = Object.values(game.content?.outputs ?? {}).filter((o) => typeof o === "object" && o !== null) as unknown as Patch[];
  const unread: string[] = [], given: [string, Uint8Array][] = [];
  const give = (path: string, bytes: Uint8Array): void => { given.push([path, bytes]); };

  // 1. the map files the patches name: a placement each names, the reference world's where it has it, each op applied
  const files = new Map<string, { placed: Map<string, Placed>; groups: Map<number, string> }>();
  const fileOf = (target: string) => {
    let f = files.get(target);
    if (!f) {
      // (with a placement no patch touches: a file with only removals is still read)
      f = { placed: new Map([["00000000000000f1", { id: "00000000000000f1", actor: "Obj_TestKept", position: [0, 0, 0], params: {}, more: {} }]]), groups: new Map() };
      files.set(target, f);
    }
    return f;
  };
  /** A placement a patch names: the reference world's of that hash (its actor, where it is, its params), else made up. */
  const placed = (target: string, id: string, actor = "Obj_TestStub"): Placed => {
    const f = fileOf(target);
    let p = f.placed.get(id);
    if (!p) {
      const a = refWorld!.files.find((x) => x.rel === target)?.actors.find((x) => x.h === id);
      p = { id, actor: a?.g ?? actor, position: [...(a?.t ?? [0, 0, 0])] as [number, number, number],
        params: Object.fromEntries((a?.d ?? []).map(([k, , v]) => [k, v])), more: {} };
      f.placed.set(id, p);
    }
    return p;
  };
  // (the game's own Gold Skulltulas of the night: nocturnal until a patch says otherwise)
  for (const t of (TYPED as unknown as Patch[]) ?? []) for (const op of t.placements ?? [])
    if (op.path === `Dynamic/${NIGHT_PARAM}`) placed(t.target!, idOf(op.hash), "Enemy_Skulltula_Gold").params[NIGHT_PARAM] = true;
  for (const o of outs) {
    if (!o.target?.startsWith("Banc/")) continue;
    // (the game's table of start points, no map's file and never read back: only points copied inside it)
    if (o.target === STARTS) {
      const other = (o.ops ?? []).find((op) => op.op !== "add" || typeof (op as { from?: unknown }).from !== "string" || "value" in op);
      if (other || o.placements?.length) throw new Error(`${o.target}: an op the served game does not know (${JSON.stringify(other ?? o.placements).slice(0, 120)})`);
      continue;
    }
    const f = fileOf(o.target);
    for (const op of o.placements ?? []) {
      const id = idOf(op.hash);
      if (op.op === "remove") { f.placed.delete(id); continue; }
      const p = placed(o.target, id);
      if (op.op === "add") {
        const v = op.value as { Gyaml?: string; Translate?: number[] };
        p.actor = v.Gyaml ?? p.actor;
        if (v.Translate) p.position = [...v.Translate] as [number, number, number];
      } else if (op.path === "Gyaml") p.actor = String(op.value);
      else if (op.path?.startsWith("Translate/")) p.position[Number(op.path.slice(10))] = Number(op.value);
      else if (op.path?.startsWith("Dynamic/") && !op.path.slice(8).includes("/")) p.params[op.path.slice(8)] = op.value;
      else if (op.path && op.path.split("/").length === 2) {
        const [group, key] = op.path.split("/");
        p.more[group] = { ...p.more[group], [key]: op.value };
      } else throw new Error(`${o.target}: a placement op the served game does not know (${JSON.stringify(op).slice(0, 120)})`);
    }
    for (const op of o.ops ?? []) {
      const m = /^AiGroups\/(\d+)\/Logic$/.exec(op.path);
      if (!m || op.op !== "set") throw new Error(`${o.target}: a file op the served game does not know (${op.path})`);
      f.groups.set(Number(m[1]), String(op.value));
    }
  }
  const content = baseContent();
  const placements: Record<string, unknown[]> = { ...content.placements }, maps: Record<string, string> = { ...content.maps };
  const value = (v: unknown): Node => (typeof v === "string" ? str(v) : typeof v === "boolean" ? bool(v) : typeof v === "number" ? (Number.isInteger(v) ? int(v) : f32(v)) : str(String(v)));
  for (const [target, f] of files) {
    const map = mapOfFile(target);
    // (the crowd as read.placements gives it too: one placement, so many times)
    const more = new Array<unknown>(crowd[target] ?? 0).fill({ id: "00000000c0000000", actor: "Obj_TestCrowd", position: [0, 0, 0], params: {}, file: target, layer: target.includes("_Static.") ? "static" : "dynamic" });
    placements[map] = [...(placements[map] ?? []), ...more, ...[...f.placed.values()].map((p) => ({ id: p.id, actor: p.actor, position: p.position, params: p.params, file: target,
      layer: target.includes("_Static.") ? "static" as const : "dynamic" as const }))];
    maps[map] = target.split("/")[1];
    const top = Math.max(-1, ...f.groups.keys());
    give(target, leByml(dict({
      Actors: arr(...crowdOf(crowd[target] ?? 0), ...[...f.placed.values()].map((p) => dict({ Hash: u64(p.id), Gyaml: str(p.actor), Translate: arr(...p.position.map(f32)),
        Dynamic: dict(Object.fromEntries(Object.entries(p.params).filter(([, v]) => v !== null).map(([k, v]) => [k, value(v)]))),
        ...Object.fromEntries(Object.entries(p.more).map(([g, o]) => [g, dict(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)])))])) }))),
      AiGroups: arr(...Array.from({ length: top + 1 }, (_, i) => dict({ Logic: str(f.groups.get(i) ?? "Logic/Game_Own.logic.module.ain") }))),
    })));
  }

  // 2. the flag list with the starting flags' patch
  const flags = restartFlagParts();
  for (const o of outs.filter((x) => x.target === FLAG_FILE)) for (const op of o.ops ?? []) {
    const m = /^Data\/(Bool|Int|Enum|BoolExp)\/(\d+)\/(DefaultValue|Values)(?:\/(-|\d+\/-))?$/.exec(op.path);
    if (!m) throw new Error(`the flag list: an op the served game does not know (${op.path})`);
    const i = Number(m[2]);
    if (m[1] === "Bool") flags.bools[i].value = op.value ? 1 : 0;
    else if (m[1] === "Int") flags.ints[i].value = Number(op.value);
    else if (m[1] === "Enum") flags.enums[i].value = Number(op.value);
    else if (m[4] === undefined) flags.exps[i].steps = [];
    else if (m[4] === "-") flags.exps[i].steps.push([]);
    else if (op.type !== "uint64") throw new Error(`the flag list: a formula part of type ${op.type}`);
    else flags.exps[i].steps[Number(m[4].split("/")[0])].push(Number(op.value));
  }
  give(FLAG_FILE, flagList(flags.bools, flags.ints, flags.exps, flags.enums));

  // 3. the flows the patches write
  const flows = new Map<string, Uint8Array>();
  const flowOps = new Map<string, FlowOp[]>();
  for (const o of outs) if (o.flow && o.target) flowOps.set(o.target, [...(flowOps.get(o.target) ?? []), ...o.flow]);
  for (const [target, ops] of flowOps) flows.set(target, flowBytes(patchFlow(withSteps(target, target === RACE_FLOW ? RACE_EVENTS.map((e) => ({ ...e })) : madeFlow(ops)), ops)));

  // 4. the pouch table: the prepared rows and the rows the seed's items add
  const rows: [string, Fields][] = POUCH_ROWS.map(([k, f]) => [k, { ...f }]);
  for (const o of outs) for (const r of o.rows ?? []) {
    if (!/^RSDB\/PouchActorInfo\./.test(o.target ?? "") || r.op !== "add") continue;
    const from = rows.find(([k]) => k === r.from);
    if (!from) throw new Error(`a pouch row copied from ${r.from}, a row the made-up table has not`);
    rows.push([r.key, { ...from[1], ...r.set }]);
  }

  // 5. the prepared files: what a patch wrote as written, bigger than made; the others as made
  const night = outs.some((o) => o.target === MADE!.night?.select.target) ? MADE!.night! : null;
  const asMade: string[] = [], written: string[] = [], notGiven: string[] = [];
  for (const [path, [len, hash]] of Object.entries(ASSETS!)) {
    const flow = flows.get(path);
    if (flow) { give(path, padded(flow, len + 64)); flows.delete(path); written.push(path); continue; }
    if (path === POUCH_FILE && rows.length > POUCH_ROWS.length) {
      give(path, padded(pouchBytes(rows), len + 64 * (rows.length - POUCH_ROWS.length)));
      written.push(path);
      continue;
    }
    if (path === POUCH_FILE) { give(path, preparedPouch()); asMade.push(path); continue; }
    if (night && path === night.pack) {
      // (the pack with the typed selector inside: the original tree by its hash, the selector as the patch sets it)
      const select = outs.find((o) => o.target === night.select.target)!;
      give(path, sarc({ [night.ai]: standIn(64, night.utilityHash),
        [night.select.target]: leByml(dict(Object.fromEntries(select.ops!.map((op) => [op.path, str(String(op.value))])))) }));
      written.push(path);
      continue;
    }
    if (len > MOST_BYTES) { notGiven.push(path); continue; }
    give(path, standIn(len, hash));
    asMade.push(path);
  }
  for (const [target, bytes] of flows) give(target, bytes);
  // (the alias of the game's own night logic: the game's file under our name, by its hash)
  if (night) give(night.to, standIn(64, night.logicHash));
  // (the Water Temple gate's ring: its pack with the hit zone inside, the game's two numbers until the patch sets them)
  const ring = outs.find((o) => o.target === RING.target);
  if (ring) {
    const y: Record<string, number> = { "Cylinder/1/CenterA/Y": -0.2113, "Cylinder/1/CenterB/Y": 0.2113 };
    for (const op of ring.ops ?? []) {
      if (op.op !== "set" || !(op.path in y)) throw new Error(`the ring's hit zone: an op the served game does not know (${op.path})`);
      y[op.path] = Number(op.value);
    }
    const tube = (a: number, b: number): Node => dict({ CenterA: dict({ Y: f32(a) }), CenterB: dict({ Y: f32(b) }) });
    give(RING.pack, sarc({ [RING.target]: leByml(dict({ Cylinder: arr(tube(-0.25, 0.25), tube(y["Cylinder/1/CenterA/Y"], y["Cylinder/1/CenterB/Y"])) })) }));
  }
  for (const o of outs) if (o.target && (!o.target.startsWith("Banc/") || o.target === STARTS) && o.target !== FLAG_FILE && !o.flow && !o.rows &&
      o.target !== night?.select.target && o.target !== RING.target) unread.push(o.target);

  return { said: { pouch: rows.map(([k]) => k), asMade, written, notGiven, unread }, files: given, content: { ...content, placements, maps } };
}

/**
 * The restart, the game serving the stored seed: started again once to hear what the content module declares for the seed
 * (the entry's check of that start finds nothing served, and is left behind), then again with it served from the first
 * frame, as the game has it. The fake game keeps what it was told of its content over a restart and none of its files,
 * so the placements are told before the second restart and the files given right after it. Link is in no map yet.
 * `stored`: called at each start before its first frame (a test's own stored plan, in the settings). `crowd`: how many
 * placements more a map file has.
 */
export async function restartServed(game: FakeGame, stored?: () => void, crowd: Readonly<Record<string, number>> = {}): Promise<Served> {
  game.fresh();
  stored?.();
  await game.frames(1);
  // (kept no longer than this call: the files are 9 MB, and a second restart beside the first's ran four times slower)
  const serving = servedFor(game, crowd);
  game.contentData(serving.content as never);
  game.fresh();
  stored?.();
  // the game's own files again (the reference world's, the lessons' flows), then the seed's over them
  addRefGame(game);
  addLessonFlows(game);
  for (const [path, bytes] of serving.files) game.romfs.add(path, bytes);
  return serving.said;
}
