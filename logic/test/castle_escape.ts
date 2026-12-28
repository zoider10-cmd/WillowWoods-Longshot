// @way2-check suite=rules needs=data seconds=25 why="bug 910: the end of a seed asks the Longshot and what opens a cracked wall, as the castle's escape does: by name, in the second judge, and in what the hints alone read, whether a seed ends without an area (no placement reads it)"
// After Ganondorf Link and Zelda run down the falling castle, and nothing can be saved or fetched there. Seen in the game
// (2026-12-25, build ef2849f): the way breaks off at (18, 190, 30), and the only way on is one Hookshot target at (31.1, 187.2, 16.9),
// 16.1 m from the nearest place to stand; the Longshot takes it, and the plain Hookshot missed at 12.5 m elsewhere. Lower down they fall
// into a room shut by cracked walls (Obj_CrumblingGanonCastle_CrackWall_A_01): five strokes of a sword did nothing, one of
// the Hammer opened it. Its damage list, CrackStoneObject, has 100 for the Hammer and for bombs against a life of 6, and
// is the one Dodongo's Cavern's walls have (read; a bomb is untried at this wall). The castle's trials ask all of it one step earlier (the Fire Trial the Longshot,
// the Water Trial the Hammer; 0 of 3,500 seeds could end without): so the castle's own rows are made to ask less here, and the
// last line alone is left. Triforce Hunt ends without the castle.
import assert from "node:assert/strict";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { raw, seedFor } from "../../tools/second_solver_hunt.mjs";
// (after observe69, which puts its probes into these as they load)
const { finishesWithout } = await import("../../place/src/place.ts");
const { TOWER_CHEST } = await import("../src/needs.ts");
const { Consts } = await import("../../hints/src/consts.ts");
const { startHeld } = await import("../../hints/src/hints.ts");

const HOOKS = ["Item_Hookshot", "Item_Longshot"], HAMMER = ["Item_Hammer"], BOMBS = ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"];
const easy = { ...raw, dungeon: structuredClone((raw as any).dungeon) } as any;
for (const ways of Object.values(easy.dungeon.rules["Ganons Castle"]) as any[]) for (const w of ways) for (const word of ["Progressive Hookshot", "Bomb Bag"]) delete w[word];
const problems: string[] = [], seen = { judged: 0, asked: 0, started: 0, hammer: 0, bombs: 0, hunt: 0 };
const CASES: [number, any][] = [[1, {}], [2, {}], [3, {}], [4, { rando_ganon_bridge: 1 }], [2, { rando_ganon_bridge: 1 }], [2, { rando_ganon_bridge: 1, rando_progressive: 0 }], [2, { rando_ganon_bridge: 2, rando_bridge_medallions: 5 }],
  [4, { rando_ganon_bridge: 1, rando_start_items: "HS,BB" }], [4, { rando_triforce_hunt: 1 }], [2, { rando_triforce_hunt: 1, rando_ganon_bridge: 1 }]];
for (const [g, more] of CASES) for (const n of [1, 2, 3]) {
  const ini = { ...presetSettings(g, false), rando_hints: 1, ...more } as any, who = `preset ${g} ${JSON.stringify(more)} seed ${n}`;
  const run = observe69(n, ini) as any, hunt = !!more.rando_triforce_hunt, seed = seedFor(run, ini) as any, a = run.out.front.a, C = run.raw instanceof Consts ? run.raw : new Consts(run.raw);
  const at = (items: string[]): string[] => [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops].flatMap((l: any) => (l ?? []).filter((r: any) => items.includes(r[1])).map((r: any) => r[0]));
  // ---- the second judge: every other place open by hand, and these items nowhere ----
  const clean = judge(raw, seed) as any;
  assert.ok(clean.possible, who + ": the judge finishes it");
  const ends = (out: string[]): boolean => {
    const bare = JSON.parse(JSON.stringify(seed));
    for (const l of [bare.gives, bare.skullDrops, bare.heartDrops, bare.potDrops]) for (const r of l ?? []) if (out.includes(r[0])) r[1] = "TBox_Rupee_Blue";
    return (judge(easy, bare, { free: [...clean.places.keys()].filter((h: string) => !out.includes(h)) }) as any).possible;
  };
  const hooks = at(HOOKS), hammer = at(HAMMER), bombs = at(BOMBS), last = ini.rando_progressive === 0 ? at(["Item_Longshot"]) : hooks.slice(0, 1), 
    // (a bag from the start, or from a quest that keeps its own reward, is there whatever the checks hold)
    started = startHeld(C, a.start).has("Item_BombBag_Small") || run.made.fixedQuests.some(([, item]: any) => BOMBS.includes(item));
  assert.ok(last.length && hammer.length, who + ": the Longshot and the Hammer are checks of the seed");
  seen.judged++;
  if (hunt) { seen.hunt++; assert.ok(ends(last) && ends([...hammer, ...bombs]), who + ": the hunt asks neither"); }
  else {
    if (ends(last)) problems.push(who + ": the judge ends it with the plain Hookshot");
    if (!started && ends([...hammer, ...bombs])) problems.push(who + ": the judge ends it with nothing for the wall");
    // (the game's own bridge asks bombs of the temples)
    if (more.rando_ganon_bridge === 1 && !ends(bombs)) problems.push(who + ": the judge asks bombs though there is the Hammer");
  }
  if (started) seen.started++;
  // ---- the maker's own: with every check's rule asking nothing, what the ending itself asks ----
  const gives = new Map<string, string>([...seed.gives, ...(seed.skullDrops ?? []), ...(seed.heartDrops ?? []), ...(seed.potDrops ?? [])]);
  const { made, prep } = run, W = made.waits, none = (m: any) => new Map([...m].map(([h, r]: any) => [h, r == null ? r : FREE]));
  const FREE = new (made.progression.constructor as any)([]);
  // (the rewards that stay where they are have rules of their own beside `needs`: Default's Light Arrows, quests and Skulltulas)
  const free = (rows: any[]) => rows.map(([r, i]) => [r == null ? r : FREE, i]);
  const open = { ...made, needs: none(made.needs), fixedLight: made.fixedLight && FREE, fixedQuests: free(made.fixedQuests), keptTokens: free(made.keptTokens), waits: { ...W, marked: none(W.marked), after: new Map() } };
  const asks = { bridge: 1, medallions: 0, rewards: false, medals: new Set<string>(), temples: [], first: [], tower: TOWER_CHEST, arrowsAfter: [], bossKey: null };
  const without = finishesWithout(prep.args, prep.state, open, gives as any, !!a.progressive, startHeld(C, a.start), asks as any)!;
  assert.ok(without(new Set(), new Set()), who + ": the maker ends it with everything");
  const maker = (out: string[]) => without(new Set(out), new Set());
  seen.asked++;
  if (hunt) assert.ok(maker(last) && maker([...hammer, ...bombs]), who + ": the hunt asks neither (the maker)");
  else {
    if (maker(last)) problems.push(who + ": the maker ends it with the plain Hookshot");
    if (!started && maker([...hammer, ...bombs])) problems.push(who + ": the maker ends it with nothing for the wall");
    if (maker(hammer)) seen.hammer++; else problems.push(who + ": the maker asks the Hammer though there are bombs");
    if (maker(bombs)) seen.bombs++; else problems.push(who + ": the maker asks bombs though there is the Hammer");
  }
}
assert.deepEqual([...new Set(problems.map((p) => p.replace(/^.* seed \d+: /, "")))], [], problems.length + " problems");
assert.ok(seen.asked === 30 && seen.started === 9 && seen.hammer >= 20 && seen.bombs >= 20 && seen.hunt === 6, JSON.stringify(seen));
console.log("castle_escape: ok", JSON.stringify(seen));
