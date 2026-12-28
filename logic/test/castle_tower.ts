// @way2-check suite=rules needs=data seconds=25 why="what stands up the tower of Ganon's Castle asks what the six trials ask, and nothing a player needs lies up there"
// The barrier round the foot of the tower falls when the lights of all six trials are out, and only the Light Arrows
// put a light out. The table's row "Water Trial Fairy Pot Drop" is matched to a pot of the tower's room, so the twelve
// pots there asked what a check before the barrier asks, without the castle's small key, and neither they nor the
// chest asked the Light Arrows: the Light Arrows, or that key, could lie behind the lights. Four pots of the first room
// stand inside the barrier, round the lift, and open with the tower.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { ruleLine } from "../../hints/src/tracker.ts";
import { Consts } from "../../hints/src/consts.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { inLogic, LOGIC } from "../../mod/src/rules.ts";
import { observe69 } from "./observe69.ts";
import { raw } from "../../tools/second_solver_hunt.mjs";

const CASTLE = "InsideGanonCastle", LIGHT = "Item_Arrow_Light", KEY = `Item_Dungeon_SmallKey@${CASTLE}`;
// where a check stands, from the map: the trials' rooms lie at y 92 to 105, the tower's from 150; the barrier, 10 across,
// stands at (0, 97, -21)
const height = new Map<string, number>(), inside = new Set<string>();
for (const f of raw.world as any[]) if (f.rel.includes("/" + CASTLE + "/")) for (const x of f.actors) if (x.h && x.t) {
  height.set(x.h, x.t[1]);
  if (Math.hypot(x.t[0], x.t[2] + 21) < 5 && x.t[1] < 120 && /^Obj_Pot_/.test(x.g)) inside.add(x.h);
}
assert.equal(inside.size, 4, "the pots inside the barrier");
const up = (h: string) => (height.get(h) ?? 0) > 120 || inside.has(h);
const WORD: Record<string, string[]> = { "Progressive Hookshot:1": ["Item_Hookshot", "Item_Longshot"], "Progressive Hookshot:2": ["Item_Longshot"], "Progressive Strength Upgrade:3": ["Item_Gauntlet_Gold"],
  "Bow:1": ["Item_Range_Bow"], "Fire Arrows:1": ["Item_Arrow_Fire"], "Magic Meter:1": ["Item_FairyBless_MPDouble", "Item_FairyBless_MP"], "Ocarina:1": ["Item_Ocarina_Fairy"], "Song of Time:1": ["Item_Melody_TimeSong"],
  "Dins Fire:1": ["Item_DinFire"], "Lens of Truth:1": ["Item_GlassTruth"], "Megaton Hammer:1": ["Item_Hammer"], "Hover Boots:1": ["Item_HoverBoot"], "Bomb Bag:1": ["Item_BombBag_Small"],
  "Bombchus:1": ["Item_BombchuBundle_Small"], "Mirror Shield:1": ["Item_Shield_Mirror"] };
const trialRows = (raw.dungeon as any).rules["Ganons Castle"];
const problems = new Set<string>();
let towers = 0, held = 0, traded = 0;
const play = (who: string, seed: number, ini: any) => {
  const run = observe69(seed, ini) as any, { made, tr } = run, C = new Consts(run.raw);
  const prog = new Set(made.progression.a), rows = new Map(Object.values(tr.rows).flat() as any[]);
  const gives = new Map([...run.out.decisions.gives, ...(run.out.decisions.potDrops ?? [])] as [string, string][]), owners = new Map(run.out.decisions.owners as [string, string][]);
  let n = 0;
  for (const h of rows.keys()) {
    if (!height.has(h)) continue;
    const ways = waysOf(made.needs.get(h)) as any[], line = ruleLine(C, rows.get(h)), page = line.split("/").map((w) => w.split(","));
    if (!up(h)) {
      if (ways.some((w) => w.has(LIGHT)) || page.some((w) => w.includes("LA"))) problems.add(`${who}: ${h}, before the barrier, asks the Light Arrows`);
      continue;
    }
    n++;
    if (!ways.every((w) => w.has(LIGHT))) problems.add(`${who}: ${h} does not ask the Light Arrows`);
    if (!page.every((w) => w.includes("LA"))) problems.add(`${who}: the Tracker's line of ${h} does not ask the Light Arrows`);
    const all = { count: () => 1, keys: () => ({ got: 1, all: 1 }) }, none = { ...all, count: (i: string) => Number(i !== LIGHT) };
    if (inLogic(line, [], all, new Set(), CASTLE).state !== "in" || inLogic(line, [], none, new Set(), CASTLE).state !== "out") problems.add(`${who}: the Tracker's page calls ${h} in logic without the Light Arrows, or never`);
    for (const key of prog) if (String(key).startsWith(KEY) && !ways.every((w) => w.has(key))) problems.add(`${who}: ${h} does not ask the castle's small key`);
    for (const t of ["Forest", "Water", "Shadow", "Fire", "Light", "Spirit"]) {
      // (a word the seed does not shuffle is no item of the logic)
      const asks = trialRows[`Ganons Castle ${t} Trial Pot 1`].map((w: any) => Object.entries(w).map(([k, l]) => { const i = WORD[`${k}:${l}`]; assert.ok(i, `${k}:${l}`); return i; }));
      if (!ways.every((w) => asks.some((a: string[][]) => a.every((is) => is.some((i) => w.has(i)) || !is.some((i) => prog.has(i)))))) problems.add(`${who}: ${h} does not ask what the ${t} Trial asks`);
    }
    const item = gives.get(h)!;
    if (item === LIGHT || (item === "Item_Dungeon_SmallKey" && owners.get(h) === CASTLE)) problems.add(`${who}, seed ${seed}: ${item} lies at ${h}, up the tower`);
    held++;
  }
  assert.equal(n, ini.rando_pots ? 17 : 1, who + ": the tower's checks");
  traded += run.placed.trace.lightMoved;
  towers++;
};
assert.ok(LOGIC.LA === undefined || LOGIC.LA.items.includes(LIGHT));
for (const g of [1, 2, 3, 4]) for (const pots of [0, 1]) for (const [more, door] of [["", {}], [", bridge open", { rando_ganon_bridge: 1 }], [", keys at home, no Light Arrows shuffled", { rando_keys: 0, rando_light_arrows: 0 }]] as [string, any][])
  play(`preset ${g}${pots ? ", pots" : ""}${more}`, 1, { ...presetSettings(g, false), ...(pots ? { rando_pots: 1 } : {}), ...door });
play("Beginner with pots", 0, { ...presetSettings(1, false), rando_pots: 1 });
// (seeds that had the Light Arrows up there, and seeds whose Light Arrows come there and trade places)
for (const seed of [55, 172, 390, 11, 17, 100]) play("Standard with pots", seed, { ...presetSettings(2, false), rando_pots: 1 });
assert.deepEqual([...problems].slice(0, 12), [], problems.size + " problems");
assert.ok(traded > 0, "no seed here had its Light Arrows trade places: take other seeds");
console.log(`castle_tower: ${towers} seeds, ${held} checks up the tower ask the six trials and the Light Arrows, and hold neither them nor the castle's small key`);
