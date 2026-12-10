// The boss tests (the owner, 2026-12-10: "automated tests for bosses"): Link taken into a boss's room, the fight
// started, the boss killed (actors.damage), its Heart Container taken (the seed's item in its place: src/pieces.ts
// "container"), its blue warp ridden, and what comes after judged: the reward scene (a stone or a medallion, or the
// seed's own with Dungeon rewards, rando_dungeon_rewards), where Link comes out (the game's own place, or with Boss
// shuffle / Dungeon entrances the outside of the door he came in by: src/warp.ts), and his hearts (bug 284's debt).
// Plan and what is known of each boss: share/design-boss-tests.md (Hookshot). DRAFT 2026-12-10, never run yet: the
// first run settles the GUESSES marked below.
//
// The scenario gives the seed's records ({{check:Heart Container, <boss>}}, {{seed:bosses}}, {{seed:doors}},
// {{seed:bossFlag}}): this file is copied into the dev mod as it is (scenario_run.py copies *_lib.ts), with no fill-ins.
import { damage, died, damaged, list } from "longshot/actors";
import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { checked, granted, held } from "longshot/items";
import { save } from "longshot/storage";
import log from "longshot/log";
import camera from "longshot/camera";
import type { CameraOverride } from "longshot";
import { BOSS_GO, bossPlace } from "./src/bosses.ts";
import { warpOutPlace } from "./src/warp.ts";
import { inFolder } from "./src/goto.ts";
import { checkDone } from "./src/checklist.tsx";
import type { Door } from "./src/doors.ts";
import { pickUp } from "./dungeon_items_lib.ts";
import {
  age, control, didWhat, done, go, holdings, judge, look, note, pressUntil, put, quiet, release, shot, soft, until, wait,
  type Holdings, type Step,
} from "./scn_lib.ts";

// ---- What is known of each boss (share/design-boss-tests.md has the sources: KNOWN or GUESS) ----

export interface Boss {
  boss: string;                    // (BOSS_GO's name: src/bosses.ts)
  folder: string;                  // (the boss's own dungeon: its quest, its warp's ending)
  age: "child" | "adult";          // (the age a test fights it at)
  types: readonly string[];        // (the actors hit: each alive one of these types is hit until the last dies)
  last: readonly string[];         // (the types whose death ends the fight)
  exp: readonly string[];          // (BoolExps of its quest, noted before and after: flags.evaluate)
  step: string;                    // (its quest's Enum flag: flags.enumValue)
  reward: string;                  // (what its ending gives with Dungeon rewards off)
  rewardScene: string;             // (the event that gives it: rando_seed.py REWARDS)
  outMap: string;                  // (the map the warp's ending leaves Link in, first time, by its folder)
  shutIn?: string;                 // (a room flag the fight's look-up scene asks for: bosses.ts SHUT_IN)
}

export const BOSSES: Readonly<Record<string, Boss>> = {
  Gohma: {
    boss: "Gohma", folder: "InsideTheDekuTree", age: "child",
    types: ["Enemy_DungeonBoss_Gohma"], last: ["Enemy_DungeonBoss_Gohma"],
    exp: ["Get_StoneOfForest_IsCompleted_Exp"], step: "Step_Get_StoneOfForest",
    reward: "Item_Stone_Forest", rewardScene: "Dm_Kokiri_0130", outMap: "KokiriForest",
    shutIn: "InsideTheDekuTree_BossArea_ShutIn",
  },
  "King Dodongo": {
    boss: "King Dodongo", folder: "DodongoCavern", age: "child",
    types: ["Enemy_DungeonBoss_Dodongo"], last: ["Enemy_DungeonBoss_Dodongo"],
    exp: ["Get_StoneOfFire_IsAfter_EscapeDungeon_Exp", "Get_StoneOfFire_IsCompleted_Exp"], step: "Step_Get_StoneOfFire",
    reward: "Item_Stone_Fire", rewardScene: "Dm_DeathMtTrail_0025", outMap: "DeathMountainTrail",
  },
  Barinade: {
    boss: "Barinade", folder: "InsideJabuJabuBelly", age: "child",
    types: ["Enemy_DungeonBoss_Barinade"], last: ["Enemy_DungeonBoss_Barinade"],
    exp: ["Get_StoneOfWater_IsCompleted_Exp"], step: "Step_Get_StoneOfWater",
    reward: "Item_Stone_Water", rewardScene: "Dm_ZoraFountain_0030", outMap: "ZoraFountain",
  },
  "Phantom Ganon": {
    boss: "Phantom Ganon", folder: "ForestTemple", age: "adult",
    types: ["Enemy_DungeonBoss_PhantomGanon"], last: ["Enemy_DungeonBoss_PhantomGanon"],
    exp: ["SageOfForest_IsCompleted_Exp"], step: "Step_SageOfForest",
    reward: "Item_Medal_Forest", rewardScene: "Dm_Awake_Forest_Get", outMap: "KokiriForest",
  },
  Volvagia: {
    boss: "Volvagia", folder: "FireTemple", age: "adult",
    types: ["Enemy_DungeonBoss_Volvagia"], last: ["Enemy_DungeonBoss_Volvagia"],
    exp: ["SageOfFire_IsCompleted_Exp"], step: "Step_SageOfFire",
    reward: "Item_Medal_Fire", rewardScene: "Dm_Awake_Fire_Get", outMap: "DeathMountainCrater",
  },
  Morpha: {
    boss: "Morpha", folder: "WaterTemple", age: "adult",
    types: ["Enemy_DungeonBoss_Morpha"], last: ["Enemy_DungeonBoss_Morpha"],
    exp: ["SageOfWater_IsCompleted_Exp"], step: "Step_SageOfWater",
    reward: "Item_Medal_Water", rewardScene: "Dm_Awake_Water_Get", outMap: "HyruleField",
  },
  "Bongo Bongo": {
    boss: "Bongo Bongo", folder: "ShadowTemple", age: "adult",
    types: ["Enemy_DungeonBoss_BongoBongo"], last: ["Enemy_DungeonBoss_BongoBongo"],
    exp: ["SageOfShadow_IsCompleted_Exp"], step: "Step_SageOfShadow",
    reward: "Item_Medal_Shadow", rewardScene: "Dm_Awake_Shadow_Get", outMap: "Graveyard",
  },
  Twinrova: {
    boss: "Twinrova", folder: "SpiritTemple", age: "adult",
    // (two witches first, then one merged actor: damage-values.md says swords do nothing to the two)
    types: ["Enemy_DungeonBoss_Kotake", "Enemy_DungeonBoss_Koume", "Enemy_DungeonBoss_Twinrova"], last: ["Enemy_DungeonBoss_Twinrova"],
    exp: ["SageOfSpirit_IsCompleted_Exp"], step: "Step_SageOfSpirit",
    reward: "Item_Medal_Spirit", rewardScene: "Dm_Awake_Spirit_Get", outMap: "DesertColossus",
  },
};

/** The eight stones and medallions (rando_seed.py REWARD_ITEMS). */
export const REWARD_ITEMS = ["Item_Stone_Forest", "Item_Stone_Fire", "Item_Stone_Water", "Item_Medal_Forest", "Item_Medal_Fire",
  "Item_Medal_Water", "Item_Medal_Shadow", "Item_Medal_Spirit"] as const;

export const CONTAINER = "Obj_Heart_Container";      // (KNOWN: design-entrance-boss-shuffle-research.md B)
export const WARP_POINT = "Obj_WarpPoint_A_01";      // (KNOWN: the same; its EventRequestActor over it is the warp)

/** The seed's parts a boss test needs, from the scenario's fill-ins. */
export interface BossSeed {
  check: { id: string; name: string; folder: string; at: [number, number, number]; swap?: { own: string; gives: string } };
  bosses: readonly Door[] | null;     // ({{seed:bosses}}: Boss shuffle's rooms; null: none)
  doors: readonly Door[] | null;      // ({{seed:doors}}: Dungeon entrances; null: none)
  bossFlag: string | null;            // ({{seed:bossFlag}}: the rooms' doors' shared flag)
  rewardsShuffled?: boolean;          // (the scenario's needs say rando_dungeon_rewards=1)
}

// ---- Small readers: never throw ----

const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
const me = () => safe(() => list({ type: "Player", limit: 1 })[0], undefined);
const pos = (): [number, number, number] | null => { const p = safe(() => player.state()?.position ?? null, null); return p ? [p.x, p.y, p.z] : null; };
const r1 = (v: number) => Math.round(v * 10) / 10;
const where = () => { const st = state(), p = pos(); return `${st.mode}${st.loading ? " loading" : ""} ${st.map} ${st.age} ${p ? p.map(r1).join(",") : "?"}`; };
const getFlag = (name: string): number | null => safe(() => (flags.has(name) ? flags.get(name) : null), null);
const exp = (name: string): boolean | null => safe(() => flags.evaluate(name), null);
const enumOf = (name: string): string | null => safe(() => flags.enumValue(name), null);
const debt = (): number => safe(() => { const v = save.get("heartDebt"); return typeof v === "number" ? v : 0; }, 0);
/** a reward held: the pouch's count or its IsGet flag (GUESS: which of the two the Quest items answer) */
const hasReward = (item: string): boolean => (safe(() => held(item) ?? 0, 0) > 0) || getFlag(`IsGet.${item}`) === 1;
const rewardsHeld = (): string[] => REWARD_ITEMS.filter(hasReward);

/** the boss's living actors now (type among its types), the whole map */
function bossActors(b: Boss) {
  return safe(() => list({ typePrefix: "Enemy_DungeonBoss_", limit: 16 }), []).filter((a) => b.types.includes(a.type));
}

/** A yes or no decided once, by its own step (`decide`), then read by `when`'s steps: a save that beat the boss
 *  already, a Heart Container taken already. (Asked at each step instead, the answer changed half way: the defeat
 *  moves the quest on, and the steps after the kill would have passed by.) */
export function gate(words: string, test: () => boolean): { decide: Step; on: () => boolean } {
  let yes = false;
  return { decide: { say: `decide: ${words}`, done: () => { yes = safe(test, false); return true; }, anyMode: true }, on: () => yes };
}

/** steps that pass at once when the gate said no */
export function when(on: () => boolean, steps: readonly Step[]): Step[] {
  return steps.map((s) => {
    let off = false;
    return { ...s, start: () => { off = !on(); if (!off) return s.start?.(); }, done: () => (off ? true : s.done ? s.done() : true) };
  });
}

// ---- What the run saw, kept for the notes (the mode and map each time they change; deaths; hits; checks; grants) ----

interface Seen {
  timeline: string[]; deaths: string[]; hits: number; refused: number; checks: string[]; grants: string[]; t: number;
}
const seen: Seen = { timeline: [], deaths: [], hits: 0, refused: 0, checks: [], grants: [], t: 0 };
let watching = false;
function watch(): void {
  if (watching) return;
  watching = true;
  let last = "";
  update.on((f: { dt: number }) => {
    seen.t += f.dt;
    const st = state();
    const now = `${st.mode}${st.loading ? " loading" : ""} ${st.map}`;
    if (now !== last) {
      last = now;
      const line = `${seen.t.toFixed(1)} s ${where()}`;
      seen.timeline.push(line);
      if (seen.timeline.length > 80) seen.timeline.shift();
      log.info(`BOSS timeline ${line}`);   // (read in the run's game.log, beside the game's own "skips:" lines)
    }
  });
  safe(() => died.on((e) => { if (/^Enemy_DungeonBoss_/.test(e.type)) { seen.deaths.push(e.type); log.info(`BOSS died ${e.type}`); } }), undefined);
  safe(() => damaged.on((e) => { if (/^Enemy_DungeonBoss_/.test(e.type)) log.info(`BOSS hit ${e.type} ${e.amount} -> life ${e.life} (${e.sourceKind})`); }), undefined);
  safe(() => checked.on((e) => { seen.checks.push(e.id); log.info(`BOSS checked ${e.location}`); }), undefined);
  safe(() => granted.on((e) => { seen.grants.push(`${e.item} x${e.count} (${e.reason}${e.mod ? `, ${e.mod}` : ""})`); log.info(`BOSS granted ${e.item} x${e.count} ${e.reason} ${e.mod ?? "game"}`); }), undefined);
}

/** Link's hearts kept full while `on()` says so (a test is no fight to lose; the Debug tab's Invincible can't be set by a
 *  script, longshot-tests-together). player.set, once a second; refused in some boss scenes (the same note): counted. */
let healing = false, healOn = false, healRefused = 0;
function keepAlive(): void {
  if (healing) return;
  healing = true;
  let next = 0;
  update.on(() => {
    if (!healOn || seen.t < next) return;
    next = seen.t + 1;
    const p = safe(() => player.state(), null);
    if (!p || p.life === null || p.maxLife === null || p.life <= 0 || p.life >= p.maxLife || state().mode !== "play") return;
    if (!safe(() => player.set({ life: p.maxLife! }), false)) healRefused++;
  });
}

// ---- The test ----

export interface Before {
  h: Holdings | null; maxLife: number | null; pieces: number; debt: number; rewards: string[]; exp: Record<string, boolean | null>;
  step: string | null; map: string | null; age: string | null;
}

/** Every step of one boss: `b` the boss, `s` the seed's parts. */
export function bossFight(b: Boss, s: BossSeed): Step[] {
  const go0 = BOSS_GO.find((x) => x.boss === b.boss)!;
  const place = bossPlace(go0, s.bosses ?? []);            // (its room in this seed: Boss shuffle)
  const room = place.folder;
  // (where the warp should leave him: null, the game's own (his own door); else the outside of the door he came in by)
  const out = warpOutPlace(b.folder, false, s.doors ?? [], s.bosses ?? []);
  // (fought unless its quest says beaten: a boss may be no actor of the list before its fight (Gohma on her ceiling?),
  //  so its absence alone is no answer; the kill step's own wait tells)
  const fight = gate(`${b.boss} not beaten in this save`, () => !b.exp.some((e) => exp(e) === true));
  const take = gate("the Heart Container not taken in this save", () => done(s.check.id) !== true);
  let before: Before | null = null;
  let hc: { key: string; file: string; position?: { x: number; y: number; z: number } } | null = null;
  let warpAt: [number, number, number] | null = null;
  let killedAt = -1;
  const fresh = fight.on;
  // (taken: its get-item scene began, the check is done, or its actor is gone)
  const taken = (): boolean => state().mode !== "play" || done(s.check.id) === true
    || (!!hc && safe(() => list({ key: hc!.key }).length === 0, false));   // (the boss fought in this test: not beaten when it began)

  const steps: Step[] = [
    note(`== ${b.boss}: its room in this seed, the warp's way out`, () => ({ room, at: place.at, out: out ? [out.folder, out.at] : "the game's own", check: s.check.id, swap: s.check.swap ?? null })),
    { say: "watch the run", done: () => { watch(); keepAlive(); return true; }, anyMode: true },
    control(),
    ...quiet(),   // (Saria's goodbye would stop the warp's arrival in Kokiri Forest)
    age(b.age),
    control(),
    // (state at the start: a save that beat the boss already has no boss there (the fight's steps pass by), and a
    //  Heart Container taken already: noted, the rest still run for the warp's "later times" way out)
    { say: "what Link has before", done: () => {
      const p = safe(() => player.state(), null);
      before = { h: holdings(), maxLife: p?.maxLife ?? null, pieces: safe(() => held("Obj_Heart_Piece") ?? 0, 0), debt: debt(), rewards: rewardsHeld(),
        exp: Object.fromEntries(b.exp.map((e) => [e, exp(e)])), step: enumOf(b.step), map: state().map, age: state().age };
      return true;
    } },
    note("before", () => before),
    note("the Heart Container's check done already", () => done(s.check.id)),
    // (Boss shuffle's shared flag put out before the trip: left set, the room's trigger did nothing, bosses.ts readyDoor)
    { say: "the boss doors' flag put out", done: () => { if (s.bossFlag && getFlag(s.bossFlag) === 1) safe(() => flags.set(s.bossFlag!, 0), false); return true; } },
    go(b.boss, place.folder, place.at, place.ages),
    note("arrived", where),
    shot("arrive"),
    soft(control(1, 60)),   // (the room's first scenes: the seed skips the boss's intro (skip table), else A through it)
    note("after the room's first scenes", where),
    soft(until("the boss's actor in the map", () => bossActors(b).length > 0, 30, true)),
    note("the boss", () => bossActors(b).map((a) => [a.type, a.life, a.maxLife, a.behaviour, a.position && [r1(a.position.x), r1(a.position.y), r1(a.position.z)]])),
    fight.decide,
    note("fought in this test (false: its quest says beaten in this save already)", fight.on),
    ...when(fight.on, [
      ...startFight(b),
      { say: "Link kept alive from here", done: () => { healOn = true; return true; }, anyMode: true },
      shot("intro"),
      soft(kill(b, () => { killedAt = seen.t; })),
      shot("kill"),
      note("the boss's deaths seen", () => seen.deaths),
      soft(control(1, 90)),   // (its death scene: skipped by the seed, or A through it)
      note("after the death scenes", where),
      judge(`${b.boss} dead`, () => b.last.every((t) => seen.deaths.includes(t)) || (bossActors(b).length === 0 && killedAt >= 0) ? true
        : `deaths seen ${JSON.stringify(seen.deaths)}, alive ${JSON.stringify(bossActors(b).map((a) => [a.type, a.life]))}`),
      note(`${b.boss}'s quest step before and after the kill (its defeat event moves it: which step, the run tells)`, () => [before?.step, enumOf(b.step)]),
    ]),
    { say: "Link's hearts left to the game again", done: () => { healOn = false; return true; }, anyMode: true },
    note("life kept up: refused writes", () => healRefused),
    // ---- the Heart Container ----
    take.decide,
    soft(until("the Heart Container lying in the room", () => {
      const at = s.check.at;
      const a = safe(() => list({ file: CONTAINER, near: { position: { x: at[0], y: at[1], z: at[2] }, within: 25 }, nearest: true, limit: 1 })[0], undefined);
      hc = a ? { key: a.key, file: a.file, position: a.position ?? undefined } : null;
      return !!hc || !take.on();
    }, 40, true)),
    note("the Heart Container", () => (hc ? [hc.file, hc.position && [r1(hc.position.x), r1(hc.position.y), r1(hc.position.z)], "the check at", s.check.at] : "none seen")),
    soft(look(() => (hc?.position ? [hc.position.x, hc.position.y + 0.5, hc.position.z] : null), "the Heart Container", 3, 1)),
    wait(0.7), shot("heart-container"), release(),
    ...when(take.on, [
      // (Link put on its very place takes it. Slid up to it (pickUp, as the dungeon items), he stood 0.5 m off, pushed
      //  back, and nothing was taken; A beside it did nothing either: the runs of 2026-12-10 09:59 and 12:02)
      soft(put(() => (taken() || !hc?.position ? null : [hc.position.x, hc.position.y + 0.3, hc.position.z]), "on the Heart Container")),
      soft(until("the Heart Container taken once on it", () => taken(), 6, true)),
      note("taken at last", () => taken()),
      wait(1.5), shot("heart-container-get"),
      soft(pressUntil("back in play after the Heart Container", ["A"], () => state().mode === "play" && !state().loading, 2.5, 40)),
      wait(4),   // (pieces.ts puts it right 45 frames into play, then grants)
    ]),
    ...containerJudges(s, () => before, take.on),
    // ---- the blue warp ----
    soft(until("the blue warp in the room", () => {
      const p = player.state()?.position;
      const w = p ? safe(() => list({ file: WARP_POINT, near: { position: p, within: 60 }, nearest: true, limit: 1 })[0], undefined) : undefined;
      warpAt = w?.position ? [w.position.x, w.position.y, w.position.z] : null;
      return !!warpAt;
    }, 40, true)),
    note("the blue warp", () => warpAt && warpAt.map(r1)),
    soft(look(() => warpAt, "the blue warp", 4, 2)),
    wait(0.7), shot("warp"), release(),
    note("the room's dungeon, before the ride", where),
    // (GUESS: standing in the warp's light starts its request; it asks "leave?" (DungeonWarp_00/01/03), and A takes the
    //  first answer, taken to be the yes. Put on its centre, a little above it)
    soft(put(() => (warpAt ? [warpAt[0], warpAt[1] + 0.3, warpAt[2]] : null), "on the blue warp")),
    soft(pressUntil("the warp's ride begun (a scene or a load)", ["A"], () => state().mode !== "play" || state().loading || !inFolder(state().map, room), 2.5, 40)),
    shot("warp-ride"),
    // (A through the question and the dungeon's ending scene, Dm_Deku_0010 and the like: skipped by the seed, or not)
    soft(through("out of the boss's dungeon", () => !inFolder(state().map, room) && !state().loading, 120)),
    note("out of the dungeon", where),
    shot("warp-out"),
    // (the first scene out of the dungeon: for the stones the reward's own scene is one of the first (Dm_Kokiri_0130,
    //  Dm_DeathMtTrail_0025, Dm_ZoraFountain_0030), for the medallions it is in the SageRoom (Dm_Awake_*_Get): no A
    //  pressed here, so it is pictured as it plays; the runner presses A itself after 10 s of a still screen)
    soft(until("a scene playing out of the dungeon", () => state().mode === "movie", 40, true)),
    wait(3), shot("reward-scene"),
    note("in the reward scene?", () => [where(), rewardsHeld()]),
    // (the ending's scenes: the reward's among them (a stone's in the overworld, a medallion's in the SageRoom); the seed
    //  skips most, not the reward's own (rando_seed.py REWARDS; seed.json skips). A through any words)
    // (180 s was too short for Gohma's: the Great Deku Tree's death and the Kokiri Emerald, the run of 2026-12-10 12:02,
    //  out in Zora's Fountain after it)
    soft(through("the ending's scenes over (play held 5 s)", played(5), 420)),
    shot("reward-after"),
    // (warp.ts takes him on to the door he came in by WAIT 3 s into play outside every dungeon, a travel, then 5 s
    //  in that map before he is put (goto.ts SETTLE_TRAVEL): waited out, up to 90 s)
    wait(4),
    soft(control(2, 60)),
    soft(until(out ? `Link put ${out.name}` : `Link in ${b.outMap}, play held`, () => {
      const st = state(), p = pos();
      if (st.mode !== "play" || st.loading) return false;
      if (!out) return inFolder(st.map, b.outMap);
      return inFolder(st.map, out.folder) && !!p && Math.hypot(p[0] - out.at[0], p[2] - out.at[2]) < 5;
    }, 90, true)),
    wait(2),
    shot("after-warp"),
    note("where Link is after the warp", where),
    note("the run's timeline (mode, map)", () => seen.timeline),
    note("grants seen", () => seen.grants),
    note("checks seen", () => seen.checks),
    ...warpJudges(b, s, out, () => before, fresh),
  ];
  return steps;
}

/** A pressed through scenes, words and questions (every 3 s, never in play: A there is Link's action, a talk to
 *  whoever stands near) until `test` says done. (pressUntil presses in play too; its presses are borrowed here only
 *  while a scene or words are up: scn_lib's own say() is not exported) */
function through(words: string, test: () => boolean, within: number): Step {
  const presser = pressUntil(words, ["A"], () => false, 3, within);
  return {
    say: words,
    done: () => {
      if (safe(test, false)) return true;
      const st = state();
      if (st.mode !== "play" && !st.loading) presser.done!();
      return false;
    },
    within, anyMode: true,
  };
}

/** a test: play held `secs` with no load, from the first frame it is asked */
function played(secs: number): () => boolean {
  let since = -1;
  return () => {
    const st = state();
    if (st.mode === "play" && !st.loading) { if (since < 0) since = seen.t; return seen.t - since >= secs; }
    since = -1;
    return false;
  };
}

/** What starts the fight, after Link is in the room (src/bosses.ts: most start by the trigger he falls through as he is
 *  put; Gohma's once he looks up at her) */
function startFight(b: Boss): Step[] {
  const out: Step[] = [];
  if (b.shutIn) {
    // (GUESS: her room's shut-in flag set as its scene would, then the camera turned up at her: the owner's look-up
    //  started her fight in plain Longshot, 2026-12-07; whether a camera override counts as looking is the run's)
    out.push(note(`${b.shutIn} before`, () => getFlag(b.shutIn!)));
    out.push(soft({ say: `${b.shutIn} set`, done: () => { if (getFlag(b.shutIn!) === 0) safe(() => flags.set(b.shutIn!, 1), false); return true; } }));
    out.push(soft(gaze(b, 4)));
  }
  out.push(soft(control(1, 60)));   // (the fight's intro: skipped by the seed, or A through it)
  out.push(note("after the fight's start", () => [where(), bossActors(b).map((a) => [a.type, a.life, a.behaviour])]));
  return out;
}

/** The camera put at Link's eyes, looking at the boss, for `secs` (camera.override: camera.write, the runner gives it
 *  the test copy), then given back. GUESS: whether the game's "Link looks up at her" reads this camera or Link's own
 *  view (a first-person look, which a script cannot hold: the sticks are not the runner's) */
function gaze(b: Boss, secs: number): Step {
  let view: CameraOverride | null = null, end = 0;
  return {
    say: `the camera from Link's eyes up at ${b.boss}`,
    start: () => { end = seen.t + secs; },
    done: () => {
      const a = bossActors(b)[0], p = pos();
      if (!a?.position || !p) return seen.t >= end ? "no boss or no Link to look from" : false;
      try {
        view ??= camera.override();
        view.setPosition({ x: p[0], y: p[1] + 1.1, z: p[2] });
        view.setTarget({ x: a.position.x, y: a.position.y, z: a.position.z });
      } catch (e) { return `the camera could not be moved: ${e}`; }
      if (seen.t < end) return false;
      try { view.release(); } catch { /* (gone) */ }
      view = null;
      return true;
    },
    within: secs + 5, anyMode: true,
  };
}

/** Each living actor of the boss hit (actors.damage, as Link: 8 quarters, every 0.5 s) until its last types have died.
 *  In play only (outside it the call is refused). GUESS: whether a hit lands outside the fight's vulnerable moments
 *  (King Dodongo's bomb, Gohma's red eye, the witches' beams): the hits and the life after are in the log (BOSS hit). */
function kill(b: Boss, then: () => void): Step {
  let next = 0, gone = 0;
  return {
    say: `${b.boss} hit until dead`,
    done: () => {
      if (b.last.every((t) => seen.deaths.includes(t))) { then(); return true; }
      const alive = bossActors(b);
      if (!alive.length && seen.deaths.length) { if (++gone > 120) { then(); return true; } return false; }   // (gone from the list two seconds after a death: dead)
      gone = 0;
      const st = state();
      if (st.mode !== "play" || st.loading || seen.t < next) return false;
      next = seen.t + 0.5;
      const m = me();
      if (!m) return false;
      for (const a of alive) {
        if ((a.life ?? 1) <= 0) continue;
        if (safe(() => damage(a.actor, 8, m.actor), false)) seen.hits++; else seen.refused++;
      }
      return false;
    },
    within: 180, anyMode: true,
  };
}

/** The Heart Container's judges: the check done, the seed's item given, most life right with bug 284's debt */
function containerJudges(s: BossSeed, before: () => Before | null, taken: () => boolean): Step[] {
  let after: { h: Holdings; maxLife: number | null; pieces: number; debt: number } | null = null;
  const gives = s.check.swap?.gives ?? CONTAINER;
  return [
    { say: "what Link holds after the Heart Container", done: () => {
      after = { h: holdings(), maxLife: player.state()?.maxLife ?? null, pieces: safe(() => held("Obj_Heart_Piece") ?? 0, 0), debt: debt() };
      return true;
    } },
    note("after the Heart Container", () => after),
    judge("the Heart Container's check done (its placement flag)", () => done(s.check.id) === true ? true : `flags.placement ${done(s.check.id)}`),
    judge("ticked on the Checks page", () => { const d = checkDone(s.check.id); return d === true ? true : `the Checks page says ${d}`; }),
    judge(`the seed's item given: ${gives}`, () => {
      const bb = before();
      if (!bb?.h || !after) return "no holdings read";
      if (!taken()) return true;        // (taken before this test: nothing given now)
      if (!s.check.swap) return true;   // (its own: the heart, judged below)
      return didWhat(gives, bb.h, after.h);
    }),
    // (in quarter hearts: most life + pieces held - pieces owed; a container its own +4, one giving a Piece of Heart +1,
    //  any other item 0: the game's heart stands, owed, src/pieces.ts)
    judge("most life right (bug 284's debt counted)", () => {
      const bb = before();
      if (!bb || !after || bb.maxLife === null || after.maxLife === null) return "most life not read";
      if (!taken()) return true;   // (taken before this test: nothing given now)
      const want = !s.check.swap ? 4 : gives === "Obj_Heart_Piece" ? 1 : 0;
      const got = (after.maxLife + after.pieces - after.debt) - (bb.maxLife + bb.pieces - bb.debt);
      return got === want ? true : `most life ${bb.maxLife} -> ${after.maxLife}, pieces ${bb.pieces} -> ${after.pieces}, owed ${bb.debt} -> ${after.debt}: ${got} quarters, ${want} wanted`;
    }),
  ];
}

/** The warp's judges: where Link came out, at what age, the reward, the quest done */
function warpJudges(b: Boss, s: BossSeed, out: ReturnType<typeof warpOutPlace>, before: () => Before | null, fresh: () => boolean): Step[] {
  return [
    judge(out ? `out at the door he came in by: ${out.name}` : `out in ${b.outMap} (the boss's own ending)`, () => {
      const st = state(), p = pos();
      if (!out) return inFolder(st.map, b.outMap) ? true : `in ${st.map} at ${p?.map(r1).join(",")}`;
      if (!inFolder(st.map, out.folder)) return `in ${st.map}, ${out.folder} wanted`;
      const d = p ? Math.hypot(p[0] - out.at[0], p[2] - out.at[2]) : 999;
      return d < 5 ? true : `${d.toFixed(1)} m from ${out.at.join(",")}`;
    }),
    judge("Link still the age he rode the warp at", () => (state().age === b.age ? true : `a ${state().age}`)),
    judge(`${b.boss}'s quest done`, () => (b.exp.some((e) => exp(e) === true) ? true : `${JSON.stringify(Object.fromEntries(b.exp.map((e) => [e, exp(e)])))}, ${b.step} ${enumOf(b.step)}`)),
    note("rewards held before and after", () => [before()?.rewards, rewardsHeld()]),
    judge(s.rewardsShuffled ? "one stone or medallion given (the seed's: compare with its spoiler)" : `the reward given: ${b.reward}`, () => {
      const bb = before();
      if (!bb) return "nothing read before";
      if (!fresh()) return true;   // (beaten before the test: no reward now)
      const got = rewardsHeld().filter((x) => !bb.rewards.includes(x));
      if (s.rewardsShuffled) return got.length === 1 ? true : `new: ${JSON.stringify(got)}`;
      return got.length === 1 && got[0] === b.reward ? true : `new: ${JSON.stringify(got)}`;
    }),
    note("the reward given (for the spoiler's line of this ending)", () => {
      const bb = before();
      return bb ? rewardsHeld().filter((x) => !bb.rewards.includes(x)) : null;
    }),
  ];
}
