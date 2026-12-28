// @way2-check suite=rules needs=data seconds=8 why="what stands in only one of a place's two adult maps: the map that comes with a story step asks that step, the map that is gone for good holds junk; a pot under a song's cover asks the song"
// Kakariko and Zora's Domain each have two maps for an adult. By the game's own list of flags:
//   Sequence_IsAlternative_KakarikoAdult = not a child AND the Forest, Fire and Water Temples complete;
//   Sequence_IsAlternative_ZoraDomainAdult = not a child AND the Water Temple complete.
// Nothing else is in them (not the Shadow Temple, not the Nocturne), and a completed temple stays completed. So:
// 1. a check that stands in the later map alone is there only once those temples are done: its rule asks what beating
//    them asks. The rainy village's ten pots asked for an adult, the thawed Domain's five for the way there;
// 2. a check that stands in the village's earlier map alone is gone for good after them: it holds junk only, in No
//    Logic too. The dry village's windmill chest and its ten pots could hold anything (the rules kept junk in the
//    chest's twin, the one that stays).
// Which check stands where is read from the map files here, so a list that forgets one fails.
// 3. Zora's River, the hole at (-78, -17): its cover is Land_Kokiri_HidingHoleCover_A_01 in both ages' maps, the one
//    the Song of Storms opens (every other hole under it asks the song). Its eight pots asked for none.
// 4. The Tracker says so too: with everything held, a check of a later map is not in logic before the temples are done
//    and is after; one of the village's earlier map is in logic before, and not once that map is gone.
// 5. With Boss shuffle the Tracker's line of a later map's check names the moved Boss Key of each room its temples'
//    bosses are fought in, in No Logic too, where the rule itself asks nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69 } from "./observe69.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { waysOf } from "../src/py.ts";
import { pageFiles, readChecks } from "../../mod/src/checks.ts";
import { inLogic } from "../../mod/src/rules.ts";

const world = JSON.parse(readFileSync(new URL("../../mod/test/local/world.json", import.meta.url), "utf8"));
const maps = new Map<string, Set<string>>(), at = new Map<string, number[]>();   // a check's id -> the map files it stands in, its place
for (const f of world.files) for (const x of f.actors) if (x.h && /^(Obj_Pot|Obj_TBox_|Obj_Heart_Piece|Enemy_Skulltula_Gold)/.test(x.g)) {
  (maps.get(x.h) ?? maps.set(x.h, new Set()).get(x.h)!).add(f.rel.split("/").pop()!);
  at.set(x.h, x.t);
}
const only = (yes: RegExp, no?: RegExp) => [...maps].filter(([, files]) => [...files].every((f) => yes.test(f) && !no?.test(f))).map(([h]) => h);
const RAINY = only(/^KakarikoVillage_Adult_Alternative_/), DRY = only(/^KakarikoVillage_Adult_/, /_Alternative_/), THAWED = only(/^ZoraDomain_Adult_Alternative_/);
const HOLE = [...maps].filter(([h, files]) => [...files].every((f) => f.startsWith("ZoraRiver_")) && at.get(h)![1] < 90 && Math.hypot(at.get(h)![0] + 78, at.get(h)![2] + 17) < 25).map(([h]) => h);
assert.deepEqual([RAINY.length, DRY.length, THAWED.length, HOLE.length], [11, 11, 5, 8], "the map files' own count");
assert.deepEqual(only(/^ZoraDomain_Adult_/, /_Alternative_/), [], "no check stands in the frozen Domain alone");

const THREE = ["ForestTemple", "FireTemple", "WaterTemple"];
const problems = new Set<string>(), seen = { rainy: 0, thawed: 0, dry: 0, hole: 0, dryFree: 0, rows: 0, keys: 0 };
const D = () => ({ ...nextSeedDefaults(), rando_pots: 1 });
const CASES: [string, any][] = [["pots on", D()], ["Beginner, pots on", { ...presetSettings(1, false), rando_pots: 1 }], ["Everything, pots on", { ...presetSettings(3, false), rando_pots: 1 }],
  ["bosses shuffled, pots on", { ...D(), rando_boss_shuffle: 1 }], ["Standard", presetSettings(2, false)], ["Default", presetSettings(4, false)]];
const ALL: any = { count: () => 99, keys: () => ({ got: 9, all: 9 }) };
const page = (name: string, run: any) => {
  const rows = new Map(readChecks(pageFiles(run.out.files)).map((c) => [c.id, c]));
  const state = (h: string, done: string[], played: boolean) => { const c = rows.get(h)!; return inLogic(c.rule, c.after, ALL, new Set(done), c.folder, c.id, played).state; };
  for (const [list, temples, where] of [[RAINY, THREE, "the rainy village's"], [THAWED, ["WaterTemple"], "the thawed Domain's"], [DRY, [], "the dry village's"]] as [string[], string[], string][])
    for (const h of list) if (rows.has(h)) for (const played of [false, true]) {
      seen.rows++;
      if (list === DRY) {
        if (state(h, [], played) !== "in") problems.add(`${name}: the Tracker, ${where} ${h}: not in logic while it stands`);
        if (state(h, THREE, played) === "in") problems.add(`${name}: the Tracker, ${where} ${h}: in logic after it is gone`);
        continue;
      }
      for (const left of temples) if (state(h, ["ShadowTemple", "SpiritTemple", ...temples.filter((d) => d !== left)], played) === "in") problems.add(`${name}: the Tracker, ${where} ${h}: in logic before the ${left} is done`);
      if (state(h, temples, played) !== "in") problems.add(`${name}: the Tracker, ${where} ${h}: not in logic with its temples done`);
    }
};
const isJunk = (raw: any, i: string) => (i.startsWith("TBox_Rupee_") || i.includes("Bundle")) && !raw.PROGRESSION.has(i);
for (const [name, settings] of CASES) for (const seed of [1, 2]) {
  const run = observe69(seed, settings) as any, { raw, made } = run, P = made.place, holds = run.prep.args.holds;
  page(`${name}, seed ${seed}`, run);
  // (what the temple's boss asks beyond being an adult: the way to grow up is written differently in every table)
  const need = (d: string) => raw.REWARDS.find((g: any) => g.key === raw.BOSS_HEARTS.get(d)[0]).need.a.filter((i: string) => made.progression.has(i) && !raw.ADULT.has(i) && i !== "Item_Dungeon_BossKey") as string[];
  assert.ok(need("WaterTemple").length > 2 && need("ForestTemple").length && need("FireTemple").length, name + ": the bosses ask something");
  const asks = (list: string[], temples: string[], where: string, count: "rainy" | "thawed") => {
    for (const h of list) {
      const rule = made.needs.get(h);
      if (rule == null) continue;   // (pots off)
      seen[count]++;
      for (const w of waysOf(rule) as any[]) for (const d of temples) {
        const lacks = need(d).filter((i) => !w.has(i));
        if (lacks.length) problems.add(`${name}: ${where} ${h}: a way without what the ${d}'s boss asks (${lacks.slice(0, 3).join(", ")})`);
      }
      const own = holds?.get(h);
      for (const d of temples) if (made.progression.has("Item_Dungeon_BossKey@" + d) && (!own || own.has("Item_Dungeon_BossKey@" + d)))
        problems.add(`${name}: ${where} ${h}: may hold the ${d}'s own Boss Key`);
    }
  };
  asks(RAINY, THREE, "the rainy village's", "rainy");
  asks(THAWED, ["WaterTemple"], "the thawed Domain's", "thawed");
  for (const h of DRY) if (made.needs.get(h) != null) {
    seen.dry++;
    const own = holds?.get(h);
    if (!own || !own.a.every((i: string) => isJunk(raw, i))) problems.add(`${name}: the dry village's ${h} may hold ${own ? "more than junk" : "anything"}`);
  }
  for (const h of HOLE) if (made.needs.get(h) != null) {
    seen.hole++;
    for (const w of waysOf(made.needs.get(h)) as any[]) if (!w.has("Item_Melody_StormSong") || !w.a.some((i: string) => i.startsWith("Item_Ocarina_"))) problems.add(`${name}: the river hole's pot ${h}: a way without the Song of Storms: ${w.a.join(", ") || "(nothing)"}`);
  }
}
// No Logic asks nothing of any check, and still keeps an item nobody could ever have out of the eleven.
for (let seed = 1; seed <= 6; seed++) {
  const { out, raw } = observe69(seed, { ...presetSettings(2, true), rando_pots: 1 }) as any, d = out.decisions;
  for (const [h, item] of [...d.gives, ...d.potDrops]) if (DRY.includes(h)) { seen.dryFree++; if (!isJunk(raw, item)) problems.add(`No Logic: the dry village's ${h} holds more than junk`); }
}
for (const free of [true, false]) for (let seed = 1; seed <= 4; seed++) {
  const run = observe69(seed, { ...nextSeedDefaults(free), rando_pots: 1, rando_boss_shuffle: 1 }) as any, fights = run.made.place.fights as Map<string, string>;
  const who = `${free ? "No Logic" : "logic"}, bosses shuffled, seed ${seed}`, d = run.out.decisions, owners = new Map(d.owners as [string, string][]);
  page(who, run);
  const moved = new Set([...d.gives, ...d.skullDrops, ...d.potDrops].filter(([, i]: string[]) => i === "Item_Dungeon_BossKey").map(([h]: string[]) => owners.get(h)));
  const rows = new Map(Object.values(run.tr.rows).flat() as any[]);
  for (const [list, temples] of [[RAINY, THREE], [THAWED, ["WaterTemple"]]] as [string[], string[]][]) for (const h of list) if (rows.get(h) != null) for (const t of temples) {
    const room = [...fights].find(([, boss]) => boss === t)?.[0] ?? t;
    if (room === t || !moved.has(room)) continue;
    seen.keys++;
    if (!(waysOf(rows.get(h)) as any[]).every((w) => w.has("Item_Dungeon_BossKey@" + room))) problems.add(`${who}: the Tracker's line of ${h} does not name the ${room}'s Boss Key (the ${t}'s boss is there)`);
  }
}
const said = [...problems];
assert.deepEqual(said.slice(0, 12), [], said.length + " problems");
assert.ok(seen.rainy >= 80 && seen.thawed >= 40 && seen.dry >= 80 && seen.hole >= 64 && seen.dryFree > 30 && seen.rows > 300 && seen.keys > 60, JSON.stringify(seen));
console.log("two_maps: ok", JSON.stringify(seen));
