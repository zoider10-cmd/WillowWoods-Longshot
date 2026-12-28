// @way2-check suite=rules needs=data seconds=37 why="ocarinas not shuffled and the forest closed: every way that plays a song asks what the Deku Tree takes, since the first ocarina is Saria's on the bridge after it; no step laid on later forgets it"
// The review of 2026-12-24: the song that takes the Well's water away (bug 759) was laid on after the step that puts the Deku
// Tree's Slingshot and sword on every way with a song, so eight places never asked for the ocarina's own road, and one seed in
// 170 of a Custom menu could not be finished. This holds the order for every step there is and any later one: whatever way a
// check, a kept token or King Zora ends with, a song in it stands beside what the first ocarina takes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { waysOf } from "../src/py.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { observe69 } from "./observe69.ts";
import { huntOne } from "../../tools/second_solver_hunt.mjs";

const MENU = { rando_ocarinas: 0, rando_songs: 3, rando_open_forest: 0, rando_open_door: 1, rando_entrances: 4, rando_adult_doors: 3, rando_pots: 1 };
const problems = new Set<string>(), seen = { songs: 0, places: 0, tokens: 0, runs: 0 };
for (const g of [1, 2, 3, 4]) for (const more of [{}, { rando_open_door: 0 }, { rando_open_door: 2, rando_boss_shuffle: 1 }, { rando_entrances: 0, rando_adult_doors: 0, rando_keys: 0 }, { rando_skulltulas: 0, rando_heart_pieces: 0 }, { rando_quests: 0 }]) for (const seed of (Object.keys(more).length ? [1, 3] : [1, 3, 8, 152, 190])) {   // (3, 8 and the two of the review: an adult walks into the Well with no song)
  const who = `preset ${g} ${JSON.stringify(more)} seed ${seed}`, run = observe69(seed, { ...presetSettings(g, false), ...MENU, ...more } as any) as any, prog = run.made.progression;
  const held = new Set<string>((run.a?.start ?? []) as string[]);
  assert.ok(!prog.has("Item_Ocarina_Fairy") && held.size === 0, who + ": the first ocarina is Saria's");
  const tree = (run.raw.OCARINA_GIFT.need.a as string[]).filter((i) => prog.has(i));
  assert.ok(tree.length > 0, who + ": the Deku Tree asks something");
  seen.runs++;
  const look = (rule: any, what: string): void => {
    for (const w of rule == null ? [] : waysOf(rule) as any[]) {
      if (!w.a.some((i: string) => i.startsWith("Item_Melody_"))) continue;
      seen.songs++;
      const lacks = tree.filter((i) => !w.has(i));
      if (lacks.length) { problems.add(`${who}: ${what} plays a song without ${lacks.join(", ")}: ${w.a.join(" + ")}`); return; }
    }
  };
  for (const [h, rule] of run.made.needs) { seen.places++; look(rule, h); }
  for (const [rule] of run.made.keptTokens) { seen.tokens++; look(rule, "a kept token"); }
  look(run.made.kingZora, "King Zora");
  for (const [h, rule] of Object.values(run.tr?.rows ?? {}).flat() as any[]) look(rule, "the Tracker's line of " + h);
}
assert.deepEqual([...problems].slice(0, 8), [], problems.size + " problems");
assert.ok(seen.runs === 60 && seen.songs > 5000 && seen.tokens > 100, JSON.stringify(seen));
// the two numbers that could not be finished under the rules of fbaf109, by the review's menu (they deal other seeds now)
for (const [g, seed] of [[1, 152], [3, 190]]) {
  const h = huntOne(seed, { ...presetSettings(g, false), ...MENU }) as any;
  assert.ok(h.seedInput && h.possible, `preset ${g}, seed ${seed}: ${h.notMade ?? "cannot be finished"}`);
}
// Places that want an ocarina where no way names a song (bugs 812 and 813): with ocarinas in their usual places the word is
// struck from the rule, and with songs in theirs the song too, and nothing was left to say that Saria's comes first. (The
// rules hold that she gives it after the Tree. The game is kinder, seen 2026-12-23: a child who comes in from Hyrule Field has
// it before. So this is stricter than the game: it holds the maker to the one belief it shares with the second judge.) Every
// check whose row in the table names an ocarina on every way it has (the scarecrow's places, and all that play a song), and
// every pot with such a row.
const table = JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8").replace(/^\uFEFF/, "")).dungeon.by_actor, plays = new Set<string>();
for (const [id, e] of Object.entries(table) as [string, any][]) {
  const ways = [e.ways, e.adult_ways, e.child_ways, ...Object.values(e.age_ways ?? {})].flatMap((x) => (x ?? []) as Record<string, number>[]);
  if (ways.length && ways.every((w) => "Ocarina" in w)) plays.add(BigInt(id).toString(16).padStart(16, "0"));
}
const SCARECROW = "0d53e429a1ef383d", UNNAMED = { ...MENU, rando_adult_doors: 3, rando_sword_shield: 1, rando_heart_pieces: 1 };
assert.ok(plays.size > 60 && plays.has(SCARECROW), "the table's rows that ask an ocarina: " + plays.size);
const forgot = new Set<string>(), met = { runs: 0, rules: 0, pots: 0, lines: 0, own: 0, scarecrow: 0 };
for (const g of [1, 2, 3, 4]) for (const songs of [0, 3]) for (const more of [{ rando_entrances: 3 }, { rando_entrances: 4 }, { rando_entrances: 3, rando_keys: 2, rando_skulltulas: 3 }, { rando_entrances: 0, rando_skulltulas: 0 }]) for (const seed of [1, 2]) {
  const who = `preset ${g} songs ${songs} ${JSON.stringify(more)} seed ${seed}`, run = observe69(seed, { ...presetSettings(g, false), ...UNNAMED, rando_songs: songs, ...more } as any) as any, ruleAs = run.made.place.ruleAs;
  const tree = (run.raw.OCARINA_GIFT.need.a as string[]).filter((i) => run.made.progression.has(i));
  assert.ok(tree.length > 1 && !run.made.progression.has("Item_Ocarina_Fairy"), who + ": the first ocarina is Saria's, after the Slingshot and the sword");
  met.runs++;
  const look = (h: string, rule: any, what: keyof typeof met): void => {
    if (rule == null || !(ruleAs.get(h) ?? h).split("|").some((k: string) => plays.has(k))) return;
    met[what]++;
    if (h === SCARECROW) met.scarecrow++;
    for (const w of waysOf(rule) as any[]) if (!tree.every((i) => w.has(i))) { forgot.add(`${who}: ${what} ${h}: ${w.a.join(" + ")}`); return; }
  };
  for (const [h, rule] of run.made.needs) look(h, rule, ruleAs.has(h) ? "pots" : "rules");
  for (const [h, rule] of Object.values(run.tr?.rows ?? {}).flat() as any[]) look(h, rule, "lines");
  for (const [h, s] of run.w.skulls) if (plays.has(h)) look(h, run.made.skullAsks(h, s[0]), "own");
}
assert.deepEqual([...forgot].slice(0, 8), [], forgot.size + " rules forget the first ocarina");
assert.ok(met.runs === 64 && met.rules > 1000 && met.pots > 500 && met.lines > 1000 && met.own > 500 && met.scarecrow > 100, JSON.stringify(met));
// (kept tokens: a Skulltula that keeps its token is counted by the same rule)
{
  const run = observe69(1, { ...presetSettings(4, false), ...UNNAMED, rando_songs: 0, rando_entrances: 3, rando_skulltulas: 0 } as any) as any, tree = (run.raw.OCARINA_GIFT.need.a as string[]).filter((i) => run.made.progression.has(i));
  const text = (r: any): string => (waysOf(r) as any[]).map((w) => [...w.a].sort().join("+")).sort().join(" | "), own = text(run.made.skullAsks(SCARECROW, "DodongoCavern"));
  assert.ok(run.made.keptTokens.length > 50, "the tokens stay where they are");
  const mine = run.made.keptTokens.filter(([r]: [any]) => r != null && text(r) === own);
  assert.ok(mine.length > 0, "the scarecrow's Skulltula is among the kept tokens, by its own rule");
  assert.ok(mine.every(([r]: [any]) => (waysOf(r) as any[]).every((w) => tree.every((i) => w.has(i)))), "a kept token forgets the first ocarina");
}
// two numbers of the review's menus that could not be finished, by that belief (24: the Well's water; 61: the scarecrow's row)
for (const seed of [24, 61]) {
  const h = huntOne(seed, { ...presetSettings(3, false), rando_ocarinas: 0, rando_songs: 0, rando_open_forest: 0, rando_open_door: 1, rando_adult_doors: 3, rando_entrances: 3, rando_keys: 2, rando_pots: 1 } as any) as any;
  assert.ok(h.seedInput && h.possible, `songs and ocarinas in place, seed ${seed}: ${h.notMade ?? "cannot be finished"}`);
}
console.log("ocarina_first: ok", JSON.stringify(seen), JSON.stringify(met));
