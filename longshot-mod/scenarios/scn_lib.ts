// Scenarios: a change seen working in the game by a script, step by step (tools/scenario_run.py runs them in the test
// copy; the owner, 2026-12-07: "improve our testing"). A scenario is a list of steps, each started once in play and
// done when its test says so; the first step that fails ends it. Every line goes to the game's log as
// "SCN <run> <words>", which the runner reads: STEP, PASS, FAIL, SKIP, PRESS (a button the runner holds for the
// scenario: a mod cannot press), and SEE once a second (where Link is, for the runner's hang and game-over checks).
// Copied into the dev mod's folder as scn_lib.ts, beside the mod's src/.

import { flags, state, update } from "longshot/game";
import player, { setAge, setPosition } from "longshot/player";
import { grant, held } from "longshot/items";
import { list, setRotation } from "longshot/actors";
import log from "longshot/log";
import camera from "longshot/camera";
import type { CameraOverride } from "longshot";
import { goThere } from "./src/goto.ts";
import { checkDone } from "./src/checklist.tsx";
import { FAMILIES, familyOf, level } from "./src/progressive.ts";
import { modTime } from "longshot/stats";

export interface Step {
  say: string;
  /** started once, in play (`anyMode`: in a scene or a talk too) */
  start?: () => unknown;
  /** done (true), failed (a string: why), or not yet (false); none: done at once */
  done?: () => boolean | string;
  /** seconds it may take (20) */
  within?: number;
  anyMode?: boolean;
  /** a miss is noted (NOTE MISS) and the scenario goes on; it fails at its end, naming every miss */
  soft?: boolean;
}

let RUN = "";
const say = (s: string): void => log.info(`SCN ${RUN} ${s}`);
const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
export const flag = (name: string): number | null => safe(() => (flags.has(name) ? flags.get(name) : null), null);
export const has = (item: string): number => safe(() => held(item) ?? 0, 0);
export const done = (id: string): boolean | null => safe(() => flags.placement(id), null);

/** a step that waits `s` seconds */
export function wait(s: number): Step {
  let until = 0;
  return { say: `wait ${s} s`, start: () => { until = now + s; }, done: () => now >= until, within: s + 5, anyMode: true };
}

/** the game started again (2026-12-10: Longshot's `mod relaunch`, the Insert menu's Restart now): the runner restarts
 *  it, brings it into play (the profile loads the newest save, or the title's Continue), then runs the scenario's
 *  exported `after` steps under the same name. The last step of a scenario's first part. */
export function relaunch(): Step {
  return { say: "the game started again", start: () => say("RELAUNCH"), done: () => false, within: 900, anyMode: true };
}

/** a step done when `test` is true (a string from it: failed, why); `anyMode`: started in a scene or a talk too */
export function until(words: string, test: () => boolean | string, within = 20, anyMode = false): Step {
  return { say: words, done: test, within, anyMode };
}

/** whether Link holds any of these */
export const hasAny = (names: readonly string[]): boolean => names.some((n) => has(n) > 0);

/** a step whose failure is a miss (noted, the scenario goes on; it fails at the end) */
export function soft(s: Step): Step { return { ...s, soft: true }; }

/** a check now that is a miss, not the end, when false: `test` says true, or a string (what was seen instead) */
export function judge(words: string, test: () => boolean | string): Step {
  return { say: `judge ${words}`, done: () => { const r = safe(test, "threw" as boolean | string); return r === true ? true : `${words}: ${r === false ? "no" : r}`; }, within: 1, soft: true };
}

/** a check now: failed with `words` when false */
export function expect(words: string, test: () => boolean): Step {
  return { say: `expect ${words}`, done: () => (safe(test, false) ? true : `not so: ${words}`), within: 1 };
}

/** the scenario ends here, neither passed nor failed, when `test` is true (it cannot be tried on this save) */
export function skipIf(words: string, test: () => boolean): Step {
  return { say: `skip if ${words}`, done: () => { if (safe(test, false)) skip(words); return true; }, within: 1 };
}

/** something written to the log for the report: `what()`'s value */
export function note(words: string, what: () => unknown): Step {
  return { say: `note ${words}`, done: () => { say(`NOTE ${words}: ${JSON.stringify(safe(what, "?"))}`); return true; }, anyMode: true };
}

/** an item given (the Debug tab's way: the game's own give) */
export function give(item: string, count = 1): Step {
  let r: string | null = null;
  return {
    say: `give ${item}${count > 1 ? ` x${count}` : ""}`,
    start: () => grant(item, { count }).then((x) => { r = "ok"; return x; }, (e) => { r = `refused: ${e}`; }),
    done: () => (r === null ? false : r === "ok" ? true : r),
  };
}

/** a flag set */
export function setFlag(name: string, value: number): Step {
  return { say: `flag ${name} = ${value}`, start: () => flags.set(name, value), done: () => flag(name) === value, within: 5 };
}

/** Link made this age (and the teleport's limit waited out after it) */
export function age(to: "child" | "adult"): Step {
  let r: string | null = null, until = 0;
  return {
    say: `age ${to}`,
    start: () => {
      if (state().age === to) { r = "ok"; return; }
      setAge(to).then((x) => { r = x.done ? "ok" : `refused: ${x.why}`; until = now + 8.5; }, (e) => { r = `refused: ${e}`; });
    },
    done: () => (r === null ? false : r !== "ok" ? r : now >= until),
    within: 40,
  };
}

/** Link taken to a place (the Checks page's Go there): retried while the game refuses, up to 4 times. Done once he
 *  stands there (Go there's `arrive` is said just before he is put). */
export function go(name: string, folder: string, at: [number, number, number], ages = "CA"): Step {
  let arrived = false, tries = 0, from: string | null = null, retry = 0, loaded = false;
  const once = (): void => {
    tries++; from = state().map; retry = now + 8; loaded = false;
    // (a trip only from another map: in the area's own map Link is put at once, as the Checks page does. Each was a trip
    //  from the area's way in, the owner 2026-12-09: "he should be able to go there instantly if the checks are in the
    //  same area". A dungeon's or a grotto's map other than the area's own is still travelled from.)
    const m = state().map, here = m === folder || m === `${folder}_Child` || m === `${folder}_Adult`;
    goThere({ name, folder, ages, at }, { travel: !here, arrive: () => { arrived = true; } });
  };
  return {
    say: `go to ${name}`,
    start: once,
    done: () => {
      const st = state();
      if (st.loading) loaded = true;   // (the travel began: no retry, Go there waits for the map's scenes)
      if (arrived) {
        const p = safe(() => player.state()?.position, null);
        return !!p && Math.hypot(p.x - at[0], p.z - at[2]) < 2;
      }
      if (!loaded && now >= retry && st.mode === "play" && !st.loading && st.map === from) {
        if (tries >= 4) return "the game refused the teleport 4 times";
        once();
      }
      return false;
    },
    within: 90,
  };
}

/** Link turned to face a point (a check's `face`: the chest, the pedestal, the counter): the game's own turn
 *  (actors.setRotation; the dev copy's mod.toml is given actors.write by the runner) */
export function turn(point: [number, number, number] | (() => [number, number, number] | null), words?: string): Step {
  let until = 0, yaw: number | null = null;
  return {
    say: `turn to ${words ?? (typeof point === "function" ? "?" : point.join(","))}`,
    start: () => { until = now + 0.5; },
    done: () => {   // (turned again each frame for half a second: the game's own controller may turn him back once)
      const me = list({ type: "Player", limit: 1 })[0];
      const p = player.state()?.position;
      if (!me || !p) return false;
      if (yaw === null) {
        const to = typeof point === "function" ? point() : point;
        if (!to) return "nothing to turn to";
        yaw = (Math.atan2(to[0] - p.x, to[2] - p.z) * 180) / Math.PI;
        say(`NOTE turned to yaw ${yaw.toFixed(0)}`);
      }
      setRotation(me.actor, { yaw, pitch: 0, roll: 0 });
      return now >= until;
    },
    within: 5,
  };
}

/** Link put at a point of the map he is in (player.setPosition; asked again until he stands there) */
export function put(at: [number, number, number] | (() => [number, number, number] | null), words?: string): Step {
  let to: [number, number, number] | null = null;
  return {
    say: `put at ${words ?? (typeof at === "function" ? "?" : at.join(","))}`,
    done: () => {
      to ??= typeof at === "function" ? at() : at;
      if (!to) return "nowhere to put him";
      const p = player.state()?.position;
      if (p && Math.hypot(p.x - to[0], p.z - to[2]) < 0.5) return true;
      setPosition({ x: to[0], y: to[1], z: to[2] });
      return false;
    },
    within: 5,
  };
}

/** the actors within `within` metres of Link, nearest first: [type, file, x, y, z] (for a note, or a turn) */
export function near(within = 6, type?: string): [string, string, number, number, number][] {
  const p = player.state()?.position;
  if (!p) return [];
  return list({ ...(type ? { type } : {}), near: { position: p, within }, nearest: true, limit: 12 })
    .filter((a) => a.type !== "Player" && a.position)
    .map((a) => [a.type, a.file, +a.position!.x.toFixed(1), +a.position!.y.toFixed(1), +a.position!.z.toFixed(1)]);
}

/** buttons pressed in turn, one every `every` seconds, until `test` is true (screens whose count of presses varies) */
export function pressUntil(words: string, buttons: readonly string[], test: () => boolean, every = 2.5, within = 40): Step {
  let next = 0, n = 0;
  return {
    say: `press ${buttons.join("/")} until ${words}`,
    done: () => {
      if (safe(test, false)) return true;
      if (now >= next) { say(`PRESS ${buttons[n++ % buttons.length]} 6`); next = now + every; }
      return false;
    },
    within, anyMode: true,
  };
}

/** Link really in the player's hands: A pressed through every message, movie and talk (a new game shows its start
 *  items' messages after play first begins) until play has held, not loading, for `steady` seconds */
export function control(steady = 3, within = 90): Step {
  let since = -1, next = 0;
  return {
    say: `Link in control (play held ${steady} s)`,
    done: () => {
      const st = state();
      if (st.mode === "play" && !st.loading) { if (since < 0) since = now; return now - since >= steady; }
      since = -1;
      if (!st.loading && now >= next) { say(`PRESS A 6`); next = now + 1.5; }
      return false;
    },
    within, anyMode: true,
  };
}

/** a new game's scenes that would stop a test as Link travels: Saria's goodbye on the bridge (Dm_Kokiri_0155, her
 *  gift: it plays at every way into Kokiri Forest until done; then Dm_Kokiri_0150, as played.ts marks it) set played */
export function quiet(): Step[] {
  return [setFlag("HavePlayedEvent.Dm_Kokiri_0155", 1), setFlag("HavePlayedEvent.Dm_Kokiri_0150", 1)];
}

/** the camera put `back` metres from a thing (and `up` above it), on Link's side, looking at it, until release():
 *  a picture of something Link's own camera does not face (camera.write: the runner gives it to the test copy only) */
let view: CameraOverride | null = null;
export function look(at: () => [number, number, number] | null, words: string, back = 2.5, up = 1.2): Step {
  return {
    say: `camera on ${words}`,
    done: () => {
      const p = at();
      if (!p) return false;
      const me = player.state()?.position;
      const dx = me ? me.x - p[0] : 1, dz = me ? me.z - p[2] : 0, d = Math.hypot(dx, dz) || 1;
      try {
        view ??= camera.override();
        view.setPosition({ x: p[0] + (dx / d) * back, y: p[1] + up, z: p[2] + (dz / d) * back });
        view.setTarget({ x: p[0], y: p[1], z: p[2] });
      } catch (e) { return `the camera could not be moved: ${e}`; }
      return true;
    },
    within: 5, anyMode: true,
  };
}

/** the camera given back to the game */
export function release(): Step {
  return { say: "the camera given back", done: () => { try { view?.release(); } catch { /* (gone) */ } view = null; return true; }, anyMode: true };
}

/** a picture taken by the runner (scenario-runs/<time>/<scenario>-<label>.png), then a moment for it */
export function shot(label: string): Step {
  let until = 0;
  return { say: `picture ${label}`, start: () => { say(`SHOT ${label}`); until = now + 1.5; }, done: () => now >= until, anyMode: true };
}

/** buttons held by the runner (`mod press`), then a moment for the game to answer */
export function press(buttons: string, frames = 6): Step {
  let until = 0;
  return { say: `press ${buttons}`, start: () => { say(`PRESS ${buttons} ${frames}`); until = now + 1.5; }, done: () => now >= until, anyMode: true };
}

/** The mod's slowest frame, said every `every` seconds as "PERF slowest frame <ms> ms ..." for tools/log_scan.py's
 *  slow-PC limit (--slow-ms, 2.5 ms): Longshot warns of a long frame only past its own limit, and the owner's second
 *  PC is about half as fast (Longshot stops a mod past 5 ms there). Read twice a second (stats.modTime, no
 *  permission: the time is measured only for a second after a read): the frames read, and the most since the mod
 *  started when that rose (a frame between two reads). Started once; the eval'd scenario runs in the mod, so its time
 *  is the mod's. */
export function watchSlowest(every = 5): void {
  const g = globalThis as Record<string, unknown>;
  if (g.__watchSlowest) return;
  g.__watchSlowest = true;
  let t = 0, read = 0, said = 0, worst = 0, most: number | null = null;
  update.on((f: { dt: number }) => {
    t += f.dt;
    if (t < read) return;
    read = t + 0.5;
    const m = safe(() => modTime(), null);
    if (!m) return;
    worst = Math.max(worst, m.frameMs);
    if (most !== null && m.maxMs > most) worst = Math.max(worst, m.maxMs);   // (a new record: it fell in this window)
    most = m.maxMs;
    if (t < said) return;
    said = t + every;
    log.info(`PERF slowest frame ${worst.toFixed(2)} ms in the last ${every} s (${m.id}; average ${m.averageMs.toFixed(2)} ms, most since it started ${m.maxMs.toFixed(2)} ms)`);
    worst = 0;
  });
}

let now = 0;
let ended = false;
function skip(why: string): void { if (!ended) { ended = true; say(`SKIP ${why}`); } }

/** the scenario run: its steps one after another, its verdict in the log */
export function run(id: string, steps: readonly Step[]): void {
  // (the game keeps this module between the runner's evals: a second scenario in the same game found `ended` true from
  //  the first and never stepped, seen 2026-12-10 (save-keys, then save-keys-autosave). Each run starts afresh, and an
  //  earlier run's frame handler, still registered, stands down once another run has begun)
  RUN = id;
  ended = false;
  const mine = (): boolean => RUN === id;
  watchSlowest();
  let i = -1, started = false, deadline = 0, beat = 0;
  say(`START ${steps.length} steps`);
  const misses: string[] = [];
  const fail = (why: string): void => {
    if (ended) return;
    if (steps[i]?.soft) { misses.push(`${steps[i].say}: ${why}`); say(`NOTE MISS step ${i + 1} (${steps[i].say}): ${JSON.stringify(why)}`); next(); return; }
    ended = true; say(`FAIL step ${i + 1} (${steps[i]?.say}): ${why}`);
  };
  const next = (): void => {
    i++; started = false;
    if (i >= steps.length && !ended) { ended = true; say(misses.length ? `FAIL ${misses.length} missed: ${misses.join(" | ")}` : "PASS"); }
  };
  next();
  update.on((f: { dt: number }) => {
    if (ended || !mine()) return;
    now += f.dt;
    const st = state();
    if (now >= beat) {
      beat = now + 1;
      const p = safe(() => player.state(), null);
      const q = p?.position;
      say(`SEE ${st.mode} ${st.loading ? "loading" : "-"} ${st.map} ${st.age} ${q ? [q.x, q.y, q.z].map((v) => v.toFixed(1)).join(",") : "?"} ${p?.life ?? "?"}`);
    }
    const s = steps[i];
    if (!s) return;
    if (!started) {
      if (!s.anyMode && (st.mode !== "play" || st.loading)) return;
      started = true;
      deadline = now + (s.within ?? 20);
      say(`STEP ${i + 1} ${s.say}`);
      try { s.start?.(); } catch (e) { fail(`threw: ${e}`); return; }
    }
    let r: boolean | string = true;
    try { r = s.done ? s.done() : true; } catch (e) { r = `threw: ${e}`; }
    if (ended) return;   // (a skip)
    if (typeof r === "string") fail(r);
    else if (r) next();
    else if (now > deadline) fail(`not done in ${s.within ?? 20} s`);
  });
}

// ---- The item tests (2026-12-08, the owner: every item from a Gold Skulltula, a pot, a chest, a lying Piece of Heart
// and a gift, how it looks and what it does): what Link holds before and after a check, and what each item should do ----

/** what Link holds that an item of the tests may change */
export interface Holdings { n: Record<string, number>; mp: number | null; skulls: number | null; maxLife: number | null; levels: number[];
  dungeon?: { keys: number; boss: number; map: number; compass: number }; rupees?: number | null }
// (the dungeon items' counts, every dungeon's summed: a key counted for whichever dungeon, a ring's many, keys.ts)
const DUNGEONS = ["InsideTheDekuTree", "DodongoCavern", "InsideJabuJabuBelly", "BottomOfTheWell", "ForestTemple", "FireTemple",
  "IceCavern", "WaterTemple", "ShadowTemple", "SpiritTemple", "GerudoTrainingGround", "InsideGanonCastle"];
function dungeonCounts(): { keys: number; boss: number; map: number; compass: number } {
  const sum = (f: string) => DUNGEONS.reduce((n, d) => n + (flag(`DungeonInfo.${d}.${f}`) ?? 0), 0);
  return { keys: sum("SmallKeyNum"), boss: sum("IsGetBossKey"), map: sum("IsGetMap"), compass: sum("IsGetCompass") };
}
const WATCHED = ["Item_FairyBless_MPDouble", "Item_Hookshot", "Weapon_Range_Hookshot", "Item_Longshot", "Weapon_Range_Longshot",
  "Item_DekuNut", "Item_NutBag_Small", "Item_NutBag_Medium", "Item_DekuStick", "Item_StickBag_Small", "Item_StickBag_Medium",
  "Item_Bomb", "Item_BombBag_Small", "Item_BombBag_Medium", "Item_Melody_SunSong", "Item_Boomerang", "Item_Token_Gold",
  "Item_Wallet_Medium", "Item_Wallet_Large", "Item_Range_Bow", "Weapon_Range_Bow", "Item_Quiver_Small", "Item_Quiver_Medium",
  "Item_Arrow_Normal", "Item_Arrow_Fire", "Item_Bottle", "Item_GlassTruth", "Item_TriforcePiece", "Obj_Heart_Piece"];
export function holdings(): Holdings {
  const n: Record<string, number> = {};
  for (const w of WATCHED) n[w] = has(w);
  const p = safe(() => player.state(), null);
  return { n, mp: flag("PlayerStatus.MPMax"), skulls: p?.skulltulas ?? null, maxLife: p?.maxLife ?? null, rupees: p?.rupees ?? null,
    levels: FAMILIES.map((_, i) => level(i, (x) => has(x))), dungeon: dungeonCounts() };
}

const fam = (name: string): number => familyOf(name);
const up = (b: Holdings, a: Holdings, ...names: string[]): boolean => names.some((x) => (a.n[x] ?? 0) > (b.n[x] ?? 0));
const any = (h: Holdings, ...names: string[]): boolean => names.some((x) => (h.n[x] ?? 0) > 0);

/** what an item should have done, from before (b) to after (a): true, or what was seen instead */
export function didWhat(item: string, b: Holdings, a: Holdings): boolean | string {
  const seen = (s: string): string => s;
  switch (item) {
    case "Item_FairyBless_MPDouble": {
      const want = (b.n[item] ?? 0) === 0 ? 240 : 480;
      return a.mp === want ? true : seen(`the meter is ${a.mp}, ${want} wanted (Doubled Magic held ${b.n[item]} -> ${a.n[item]})`);
    }
    case "Item_Hookshot": case "Item_Longshot": case "Item_Wallet_Medium": case "Item_Range_Bow": {
      const f = fam(item);
      if (a.levels[f] !== b.levels[f] + 1) return seen(`its family went ${b.levels[f]} -> ${a.levels[f]}, one more wanted (progressive)`);
      if (item === "Item_Range_Bow" && !any(a, "Item_Quiver_Small", "Item_Quiver_Medium")) return seen("a bow with no quiver");
      return true;
    }
    case "TBox_DekuNutBundle":
      return any(a, "Item_NutBag_Small", "Item_NutBag_Medium") && (a.n.Item_DekuNut ?? 0) > (b.n.Item_DekuNut ?? 0) ? true
        : seen(`nut bag ${a.n.Item_NutBag_Small}, nuts ${b.n.Item_DekuNut} -> ${a.n.Item_DekuNut}`);
    case "Item_DekuStickBundle_Small":
      return any(a, "Item_StickBag_Small", "Item_StickBag_Medium") && (a.n.Item_DekuStick ?? 0) > (b.n.Item_DekuStick ?? 0) ? true
        : seen(`stick bag ${a.n.Item_StickBag_Small}, sticks ${b.n.Item_DekuStick} -> ${a.n.Item_DekuStick}`);
    case "Item_BombBundle_Small":
      if (any(b, "Item_BombBag_Small", "Item_BombBag_Medium")) return up(b, a, "Item_Bomb") ? true : seen(`with a bag, bombs ${b.n.Item_Bomb} -> ${a.n.Item_Bomb}`);
      return !any(a, "Item_BombBag_Small", "Item_BombBag_Medium") && (a.n.Item_Bomb ?? 0) === 0 ? true
        : seen(`no bag before: bag ${a.n.Item_BombBag_Small}, bombs ${a.n.Item_Bomb} after (none of either wanted)`);
    case "Item_Token_Gold":
      return (a.skulls ?? 0) > (b.skulls ?? 0) || up(b, a, item) ? true : seen(`tokens ${b.skulls} -> ${a.skulls}`);
    case "Item_Dungeon_SmallKey": case "Item_Dungeon_BossKey": case "Item_Dungeon_Map": case "Item_Dungeon_Compass": {
      const k = item === "Item_Dungeon_SmallKey" ? "keys" : item === "Item_Dungeon_BossKey" ? "boss" : item === "Item_Dungeon_Map" ? "map" : "compass";
      const was = b.dungeon?.[k] ?? 0, now = a.dungeon?.[k] ?? 0;
      return now > was ? true : seen(`the dungeons' ${k} ${was} -> ${now}`);
    }
    case "TBox_Rupee_Green": case "TBox_Rupee_Blue": case "TBox_Rupee_Red": case "TBox_Rupee_Purple": case "TBox_Rupee_Gold":
    case "Item_Rupee_Green": case "Item_Rupee_Blue": case "Item_Rupee_Red": case "Item_Rupee_Purple": case "Item_Rupee_Gold": {
      // (rupees are no pouch item: the wallet's count; a full wallet keeps none, as the game does)
      const was = b.rupees ?? null, now = a.rupees ?? null;
      if (was === null || now === null) return seen("the rupees not known");
      return now > was || (now === was && [99, 200, 500, 999].includes(now)) ? true : seen(`rupees ${was} -> ${now}`);
    }
    case "Item_Bottle":
      return true;   // (Longshot reads an empty bottle as 0 held, holders.ts bottleCount: the Checks page's mark judges it)
    case "Item_TriforcePiece":
      return true;   // (no pouch count: the Checks page's mark is the piece, judged with it)
    default:
      return up(b, a, item) ? true : seen(`${item} held ${b.n[item]} -> ${a.n[item]}`);
  }
}

/** the judges of one check: what its item did, the Checks page's mark, and (a lying piece) no piece nor heart of its own */
export function judges(label: string, item: string, id: string, before: () => Holdings | null, isPiece = false): Step[] {
  let after: Holdings | null = null;
  const out: Step[] = [
    { say: `${label}: what Link holds after`, done: () => { after = holdings(); say(`NOTE ${label} after: ${JSON.stringify(after)}`); return true; } },
    judge(`${label}: ${item} did what it should`, () => { const b = before(); return b && after ? didWhat(item, b, after) : "no holdings read"; }),
    judge(`${label}: ticked on the Checks page`, () => { const d = checkDone(id); return d === true ? true : `the Checks page says ${d}`; }),
  ];
  if (isPiece) out.push(judge(`${label}: no piece or heart of its own`, () => {
    const b = before(); if (!b || !after) return "no holdings read";
    return !up(b, after, "Obj_Heart_Piece") && after.maxLife === b.maxLife ? true : `pieces ${b.n.Obj_Heart_Piece} -> ${after.n.Obj_Heart_Piece}, most life ${b.maxLife} -> ${after.maxLife}`;
  }));
  return out;
}
