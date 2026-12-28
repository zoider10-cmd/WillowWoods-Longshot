// @way2-check suite=rules needs=data seconds=14 why="a check the table gives no way for whoever is sent there holds only what nothing ever needs: junk, a map, a compass"
// A dungeon behind a door that only one age goes through is done by that age alone. Where the dungeon's table has an
// EMPTY list for that age (a child in the Ice Cavern: its Map Chest), the check is not to be had in that seed at all.
// Its rule asks "every gating item" as that list stands when the rule is made, which holds no key tag, token or
// other later word; so the fill counted it as open at the end and put things there that something needs: a small
// key in the Ice Cavern's Map Chest with the Cavern behind Jabu-Jabu's door (either-age mixed doors, seeds 92 and
// 269: found by the second judge, tools/second_solver.mjs). Such a check holds junk alone (rupees, ammo bundles),
// or a map or a compass, which nothing asks for. No Logic is as it was.
// The checks are found here by the table and the seed's doors, not by the rules' own list (that list is compared).
// The Tracker (owner, 2026-12-23 17:48): a check that cannot be had in a seed is LEFT OFF it, in every logic but No
// Logic (there it may hold anything and tricks reach it: it stays; but for a chest that is scenery, bug 829 below). No row in checks.txt, which is all the mod's
// page, map, counts and "Go there" are made from; none in check_ways.txt or the seed's Tracker rows; the rows left
// are the lines left, one each. The spoiler keeps its line: it says what lies there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { judge } from "../../tools/second_solver.mjs";
import { huntOne, raw } from "../../tools/second_solver_hunt.mjs";

const rules65 = JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8"));
type Way = Record<string, number>;
type Entry = { names: string[]; folder: string; ways: Way[]; child_ways?: Way[] | null };
const hex = (d: string) => BigInt(d).toString(16).padStart(16, "0");
const harmless = (i: string) => /^TBox_Rupee_/.test(i) || /Bundle/.test(i) || i === "Item_Dungeon_Map" || i === "Item_Dungeon_Compass";
const eitherAge = { ...nextSeedDefaults(), rando_ageless: 2, rando_ageless_items: 1, rando_entrances: 4, rando_adult_doors: 3 };
const problems: string[] = [], tracker: string[] = [];
const seen = { seeds: 0, checks: 0, listed: 0, noLogic: 0, offTracker: 0, noLogicRow: 0 };
for (const [name, settings, seed] of [["either-age mixed doors", eitherAge, 92], ["either-age mixed doors", eitherAge, 269], ["either-age mixed doors", eitherAge, 89],
  ["either-age mixed doors", eitherAge, 8],   // (the Shadow Temple's GS Near Ship)
  ["Everything, Ageless items", { ...presetSettings(3, false), rando_ageless_items: 1 }, 1], ["Everything, Ageless items", { ...presetSettings(3, false), rando_ageless_items: 1 }, 3]] as const) {
  const run = observe69(seed, settings) as any, raw = run.raw, a = run.out.front.a, P = run.made.place, d = run.out.decisions;
  const adultDoors = (raw.ENTRANCE_ADULT_PASS as string[]).filter(x => !a[raw.ADULT_SHUT.get(x)]);
  const through = (door: string) => raw.ENTRANCE_ADULT.includes(door) || door === "DodongoCavern" || door === raw.SPIRIT || adultDoors.includes(door);
  const kids = new Set((raw.ENTRANCE_ADULT as string[]).filter(x => P.doorOf.get(x) && !through(P.doorOf.get(x))));
  assert.ok(kids.size, `${name} ${seed}: an adult's temple is behind a door only a child goes through`);
  seen.seeds++;
  const final = new Map<string, string>([...d.gives, ...d.skullDrops, ...d.heartDrops, ...d.potDrops]);
  const table: Record<string, Entry> = settings.rando_master_sword && rules65.dungeon.ms_by_actor ? rules65.dungeon.ms_by_actor : rules65.dungeon.by_actor;
  for (const [dec, e] of Object.entries(table)) {
    if (!kids.has(e.folder) || e.child_ways == null || e.child_ways.length) continue;
    const h = hex(dec), item = final.get(h);
    if (item === undefined) continue;   // (no check of this seed)
    seen.checks++;
    if (!harmless(item)) problems.push(`${name} ${seed}: ${e.names[0]} (${h}) in ${e.folder}, behind ${P.doorOf.get(e.folder)}'s door, has no child's way and holds ${item}`);
    if ((P.noWay as string[] | undefined)?.includes(h)) seen.listed++;
    else problems.push(`${name} ${seed}: ${e.names[0]} (${h}) is not in the rules' own list of checks with no way`);
    // ---- the Tracker ----
    const files = run.out.files as Record<string, string | null>;
    for (const f of ["checks.txt", "check_ways.txt", "check_after.txt"]) if ((files[f] ?? "").includes(h)) tracker.push(`${name} ${seed}: ${e.names[0]} (${h}), not to be had in this seed, is in ${f}`);
    for (const [kind, rows] of Object.entries(d.tracker) as [string, [string, string][]][]) if (rows.some(([id]) => id === h)) tracker.push(`${name} ${seed}: ${e.names[0]} (${h}) has a Tracker row (${kind})`);
    // (the spoiler keeps it: its place, as the spoiler writes one, is still there)
    const place = (run.w.spots.get(h)?.[5] ?? run.w.skulls.get(h)?.[1]) as number[] | undefined;
    assert.ok(place && place.length === 3, `${name} ${seed}: ${h} has a place`);
    const spoiler = `(${place.map(v => v.toFixed(1)).join(", ")})`;
    if (!(files["spoiler.txt"] ?? "").includes(spoiler)) tracker.push(`${name} ${seed}: the spoiler has no line for ${e.names[0]} at ${spoiler}`);
    seen.offTracker++;
  }
  // the rows left are the lines left: every Tracker row's check once in checks.txt, and no line more
  // (of the chests, Gold Skulltulas, pots and pieces, whose lines carry the check's id; gifts and shelves go by key)
  const rows = ["chest", "skull", "pot", "piece"].flatMap(k => (d.tracker[k] ?? []) as [string, string][]);
  const ids = new Set(rows.map(([id]) => id));
  const lines = (run.out.files["checks.txt"] as string).split("\n").filter(l => { const m = /\|([0-9a-f]{16})(\||$)/.exec(l); return m !== null && (ids.has(m[1]) || (P.noWay as string[]).includes(m[1])); });
  if (lines.length !== rows.length) tracker.push(`${name} ${seed}: checks.txt has ${lines.length} such checks, the Tracker's rows are ${rows.length}`);
  for (const [id] of rows) if (lines.filter(l => l.includes("|" + id)).length !== 1) { tracker.push(`${name} ${seed}: the row ${id} is not once in checks.txt`); break; }
}
// No Logic: such a check holds whatever the draw gives, as before (nothing is asked of any check there)
{
  const run = observe69(92, { ...eitherAge, rando_no_logic: 1 }) as any;
  assert.ok(run.out.outcome === "made");
  seen.noLogic++;
  // (and such a check keeps its row there: the first No Logic seeds with the Ice Cavern behind a child's door)
  for (let seed = 1; seed <= 60 && seen.noLogicRow < 2; seed++) {
    const nl = observe69(seed, { ...eitherAge, rando_no_logic: 1 }) as any;
    if (!["InsideJabuJabuBelly"].includes(nl.made.place.doorOf.get("IceCavern"))) continue;
    if (!(nl.out.files["checks.txt"] as string).includes("|9f93f42b07b595af")) tracker.push(`No Logic ${seed}: the Ice Cavern's Map Chest, behind Jabu-Jabu's door, has no Tracker row`);
    seen.noLogicRow++;
  }
}
// The Crater's two pots by Goron City's door stand in the child's map alone, and he has no way there (bug 795; seen in
// the game on 2026-12-24: from the Bolero's platform the lava puts a child back, before a gap with a Hookshot target; from the
// summit the heat kills him half way; and he passes Darunia's statue from neither side). They had the row of checks an adult takes there, and what a seed needs could lie in
// them. Until a way is seen they are had by nobody: junk, a map or a compass, and off the Tracker, but in No Logic. The two by
// the upper door (321318b8, 46b493c7) are had, with bombs: cow_hole_pots.ts.
let crater = 0;
for (const [g, more, noLogic] of [[1, {}, 0], [2, {}, 0], [3, {}, 0], [4, {}, 0], [3, { rando_entrances: 4, rando_open_door: 0 }, 0], [1, { rando_open_door: 1 }, 0], [3, {}, 1]] as [number, any, number][]) for (const seed of [90002, 90015, 90018]) {
  const run = observe69(seed, { ...presetSettings(g, false), rando_pots: 1, rando_no_logic: noLogic, ...more }) as any, who = `preset ${g} ${JSON.stringify(more)}${noLogic ? " No Logic" : ""} ${seed}`;
  const held = new Map<string, string>(run.out.decisions.potDrops), text = run.out.files["checks.txt"] as string;
  for (const h of ["7ad97dd061c6f18c", "13538c830ebce4f8", "321318b868504737", "46b493c7983360a6"]) {
    assert.ok(held.has(h), `${who}: ${h} is a check`);
    const shut = !noLogic && /^(7ad97dd0|13538c83)/.test(h), row = text.includes("|" + h);
    if (shut && !harmless(held.get(h)!)) problems.push(`${who}: the Crater's pot ${h} holds ${held.get(h)}`);
    if (shut === row) tracker.push(`${who}: the Crater's pot ${h} ${row ? "has a row" : "has no row"}`);
    if ((run.made.place.noWayHas(h) as boolean) !== shut) problems.push(`${who}: the Crater's pot ${h} ${shut ? "is thought to be had" : "is taken for one nobody reaches"}`);
    crater++;
  }
}
assert.equal(crater, 84);
// The four pots inside the carpenters' cells at Gerudo's Fortress (bug 810): each stands 3.6 to 4 m behind the lock and the bars
// of a cell, which open when its guard is beaten, and past the fortress's first step (once Sheik's lesson at the Colossus is
// had) no guard comes any more: a cell still shut then stays shut for good. So they hold what nothing needs, as the
// Crater's two. But who frees the carpenters in time breaks them: they keep their rows on the Tracker.
const CELLS = ["8eba57d3c00f8988", "241b3bb66bb45552", "558adb08f172ad75", "c45e9f1fcd49e5a0"];
let cells = 0;
for (const [g, more] of [[1, {}], [2, {}], [3, {}], [4, {}], [3, { rando_entrances: 4, rando_keys: 2, rando_boss_shuffle: 1 }], [2, { rando_triforce_hunt: 5, rando_triforce_need: 9 }], [3, { rando_gerudo_guards: 1 }], [2, { rando_skulltulas: 3 }]] as [number, any][]) for (const seed of [90002, 90015, 90018]) {
  const run = observe69(seed, { ...presetSettings(g, false), rando_pots: 1, ...more }) as any, who = `preset ${g} ${JSON.stringify(more)} ${seed}`;
  const held = new Map<string, string>(run.out.decisions.potDrops), text = run.out.files["checks.txt"] as string;
  for (const h of CELLS) {
    assert.ok(held.has(h), `${who}: ${h} is a check`);
    if (!harmless(held.get(h)!)) problems.push(`${who}: the cell's pot ${h} holds ${held.get(h)}`);
    if (!text.includes("|" + h) || !(run.out.decisions.tracker.pot as [string, string][]).some(([id]) => id === h) || run.made.place.noWayHas(h)) tracker.push(`${who}: the cell's pot ${h} has no row`);
    cells++;
  }
}
assert.equal(cells, 96);
// (and the second judge: what a seed needs, put there, is counted on by nobody, though a player in time has it)
{
  const made = (huntOne(1, { ...presetSettings(3, false), rando_pots: 1 }) as any).seedInput;
  for (const h of CELLS) {
    const seed = JSON.parse(JSON.stringify(made)), rows = [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops].flat() as [string, string][];
    const arrows = rows.find(([, i]) => i === "Item_Arrow_Light")!, pot = rows.find(([id]) => id === h)!;
    [arrows[1], pot[1]] = [pot[1], arrows[1]];
    if (judge(raw, seed).possible) problems.push(`planted: the Light Arrows in the cell's pot ${h}, and the second judge calls the seed possible`);
    if (!judge(raw, seed, { inTime: true }).possible) problems.push(`planted: the Light Arrows in the cell's pot ${h}, and the second judge has nobody get them, not even in time`);
  }
}
// Kokiri Forest's chest "by the Hyrule Field exit" is scenery (bug 829): the Lost Woods' stump and all round it is drawn a second
// time in the forest's map, moved by (-82.8, 19.4, -87.9). There the leaf has no path and the soil takes no bean, and rails,
// cliffs and the forest's outer wall shut the ground off (read and measured in the map files). So nobody has it, whatever
// the logic: junk in it, off the Tracker, in No Logic too, where the others stay. The real one, in the Lost Woods, is as it was.
const DRAWN = "3c5bb811b4cf54dd", REAL = "f2948997ede7b25f", drawn = { seeds: 0, noLogic: 0, planted: 0 };
for (const [g, more] of [[1, {}], [2, {}], [3, {}], [4, {}], [3, { rando_entrances: 4, rando_pots: 1, rando_keys: 2, rando_boss_shuffle: 1 }], [2, { rando_triforce_hunt: 5, rando_triforce_need: 9 }], [2, { rando_maps: 1 }], [1, { rando_songs: 0, rando_open_door: 0 }],
  [1, { rando_no_logic: 1 }], [3, { rando_no_logic: 1 }], [4, { rando_no_logic: 1 }], [3, { rando_no_logic: 1, rando_pots: 1, rando_entrances: 4 }], [2, { rando_no_logic: 1, rando_triforce_hunt: 5, rando_triforce_need: 9 }]] as [number, any][]) for (const seed of [90002, 90015, 90018, 90021]) {
  const run = observe69(seed, { ...presetSettings(g, false), ...more }) as any, who = `preset ${g} ${JSON.stringify(more)} ${seed}`, files = run.out.files as Record<string, string | null>, P = run.made.place;
  const held = new Map<string, string>(run.out.decisions.gives), rows = Object.values(run.out.decisions.tracker).flat() as [string, string][];
  assert.ok(held.has(DRAWN) && held.has(REAL), `${who}: both chests take part`);
  if (!harmless(held.get(DRAWN)!)) problems.push(`${who}: the chest that is scenery holds ${held.get(DRAWN)}`);
  if (!P.noWay.includes(DRAWN) || !P.noWayHas(DRAWN) || P.noWayHas(REAL)) problems.push(`${who}: the chest that is scenery is thought to be had, or the real one is not`);
  for (const f of ["checks.txt", "check_ways.txt", "check_after.txt"]) if ((files[f] ?? "").includes(DRAWN)) tracker.push(`${who}: the chest that is scenery is in ${f}`);
  if (rows.some(([id]) => id === DRAWN)) tracker.push(`${who}: the chest that is scenery has a Tracker row`);
  if (!(files["checks.txt"] as string).includes("|" + REAL) || !rows.some(([id]) => id === REAL)) tracker.push(`${who}: the real chest has no row`);
  drawn.seeds++; drawn.noLogic += Number(!!(more as any).rando_no_logic);
}
for (const g of [1, 2, 3, 4]) {
  const seed = JSON.parse(JSON.stringify((huntOne(1, presetSettings(g, false)) as any).seedInput)), rows = [seed.gives, seed.skullDrops, seed.heartDrops, seed.potDrops].flat() as [string, string][];
  // (Default keeps the Light Arrows in their place: there the Hookshots, without which no Water Temple is done)
  const must = rows.filter(([, i]) => (g === 4 ? i === "Item_Hookshot" || i === "Item_Longshot" : i === "Item_Arrow_Light")), chest = rows.find(([id]) => id === DRAWN)!;
  assert.ok(must.length, `preset ${g}: something to plant`);
  const junk = chest[1]; chest[1] = must[0][1];
  for (const row of must) if (row !== chest) row[1] = harmless(junk) ? junk : "TBox_Rupee_Green";
  if (judge(raw, seed).possible || judge(raw, seed, { inTime: true }).possible) problems.push(`preset ${g}: ${chest[1]} in the chest that is scenery, and the second judge calls the seed possible`);
  drawn.planted++;
}
assert.deepEqual(drawn, { seeds: 52, noLogic: 20, planted: 4 });
// A preset has no other such check: nothing else of its Tracker is touched
{
  const run = observe69(1, presetSettings(2, false)) as any;
  if (run.made.place.noWay.join() !== DRAWN) problems.push(`Standard 1: the checks with no way are ${run.made.place.noWay.join(", ") || "none"}`);
}
const head = (xs: string[]) => (xs.length > 6 ? [...xs.slice(0, 6), `... ${xs.length} in all`] : xs);
assert.deepEqual({ holds: head(problems), tracker: head(tracker) }, { holds: [], tracker: [] });
assert.ok(seen.seeds === 6 && seen.checks >= 6 && seen.listed === seen.checks && seen.noLogic === 1 && seen.offTracker === seen.checks && seen.noLogicRow === 2, JSON.stringify(seen));
console.log("no_way: ok", JSON.stringify(seen));
