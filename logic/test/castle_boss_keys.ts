// @way2-check suite=rules needs=data seconds=15 why="Ganon's Castle asks the Boss Key of each temple whose boss its bridge waits for and no other, in the rules, on the Tracker and in the second judge (bug 953)"
// The game's own bridge comes after the Shadow and Spirit Temples' bosses, whichever other temples are done. READ in the
// game's files, 2026-12-25: the bridge is made by the scene Defeat_Ganon GanonCastle_Adult_Field_Rainbow, asked for while the
// quest Defeat_Ganon stands at Step01; that is set by AllSage Market_Adult_Field_GetArrowLight (Zelda's Light Arrows) alone,
// asked for in the Temple of Time while AllSage stands at Step02; that is set by AllSage SageRoom_AllSage_LastSage alone,
// steps 12 and 13: HavePlayedEvent.Dm_Awake_Spirit and Dm_Awake_Shadow, no third. The Forest, Fire and Water Temples are asked
// by the Nocturne's scene (SageOfShadow_BurningEventShouldPlayed), so by the bridge only where that song is not shuffled and
// the way to one of the two bosses goes through the Shadow Temple's door.
// So with the Boss Keys shuffled nobody is in the castle without those keys. The rule of its checks once named every gating
// item and every small key, and no Boss Key; then all five. No seed hung on it: no other temple's Boss Key may lie in the
// castle (place/src/prep.ts, the caps), which is held here too.
import assert from "node:assert/strict";
import { waysOf } from "../src/py.ts";
import { nextSeedDefaults, presetSettings } from "../../mod/src/fixed.ts";
import { readChecks } from "../../mod/src/checks.ts";
import { inLogic, KEY_DUNGEONS, MEDALLIONS } from "../../mod/src/rules.ts";
import { observe69 } from "./observe69.ts";
import { judge } from "../../tools/second_solver.mjs";
import { raw, seedFor } from "../../tools/second_solver_hunt.mjs";

const CASTLE = "InsideGanonCastle", BOSS = "Item_Dungeon_BossKey", FIVE = ["ForestTemple", "FireTemple", "WaterTemple", "ShadowTemple", "SpiritTemple"];
const P = (more: any = {}) => ({ ...presetSettings(2, false), ...more }), sorted = (xs: Iterable<string>) => [...xs].sort();
const TWO = ["ShadowTemple", "SpiritTemple"], NONE: string[] = [];
/** [settings, the temples whose bosses the bridge waits for, the medallions it counts] */
const KINDS: Record<string, [any, string[], number?]> = {
  "the game's own bridge": [P(), TWO], "pots, frogs, magic, rewards": [{ ...presetSettings(3, false), rando_pots: 1, rando_frog_checks: 1, rando_magic: 1, rando_dungeon_rewards: 1 }, TWO],
  "the menu's own": [nextSeedDefaults(), TWO], "bosses and doors moved": [P({ rando_entrances: 4, rando_boss_shuffle: 1, rando_adult_doors: 3, rando_pots: 1 }), TWO],
  "small keys at home": [P({ rando_keys: 0, rando_keyrings: 0 }), TWO], "Triforce Hunt": [P({ rando_triforce_hunt: 1, rando_triforce_need: 1 }), TWO],
  "Songs off": [P({ rando_songs: 0 }), TWO], "Songs off, doors and bosses moved": [P({ rando_songs: 0, rando_entrances: 4, rando_boss_shuffle: 1 }), TWO],
  "bridge open": [P({ rando_ganon_bridge: 1 }), NONE], "after 6 medallions": [P({ rando_ganon_bridge: 2, rando_bridge_medallions: 0 }), FIVE, 6],
  "after 3 medallions": [P({ rando_ganon_bridge: 2, rando_bridge_medallions: 3 }), NONE, 3],
  "after 6 medallions, shuffled": [P({ rando_ganon_bridge: 2, rando_bridge_medallions: 0, rando_dungeon_rewards: 1 }), NONE, 6],
  "Boss Keys at home": [P({ rando_boss_keys: 0 }), NONE],
};
let asked = 0, longest = 0, nocturne = 0;
for (const [kind, [ini, temples, medals]] of Object.entries(KINDS)) for (const seed of [1, 2]) {
  const run = observe69(seed, ini) as any, { made, out } = run, who = `${kind}, seed ${seed}`;
  const room = new Map((out.decisions.fights as [string, string][]).map(([r, b]) => [b, r]));   // (a boss: the dungeon he is fought in)
  // (the Nocturne not shuffled: whoever is fought behind the Shadow Temple's door is met after Sheik's scene, the three first)
  const seed0 = seedFor(run, ini) as any, shut = (seed0.behind as [string, string][]).find(([door]) => door === "ShadowTemple")?.[1] ?? "ShadowTemple";
  const taught = ini.rando_songs === 0 && temples.some((b) => (room.get(b) ?? b) === shut);
  if (taught) nocturne++;
  const want = sorted(new Set((taught ? FIVE : temples).map((b) => room.get(b) ?? b).filter((d) => FIVE.includes(d))));
  const castle = [...run.prep.args.spots].filter(([, s]: any) => s[0] === CASTLE).map(([h]: any) => h as string);
  assert.equal(castle.length, ini.rando_pots ? 52 : 12, `${who}: the castle's chests and pots`);
  const page = new Map(readChecks(out.files).map((c) => [c.id, c]));
  const owners = new Map(out.decisions.owners as [string, string][]), gives = new Map([...out.decisions.gives, ...out.decisions.potDrops] as [string, string][]);
  // (what the Tracker holds: everything, but the Boss Key of one temple; the medallions alone; the temples done)
  const state = (h: string, lack: string | null, done: string[] = FIVE, held = 6) => {
    const c = page.get(h)!;
    longest = Math.max(longest, c.rule!.length);
    return inLogic(c.rule, c.after, { count: (i) => (MEDALLIONS.includes(i) ? Number(MEDALLIONS.indexOf(i) < held) : 100), keys: (d, boss) => ({ got: Number(!(boss && d === lack)), all: 1 }) }, new Set(done), c.folder, c.id);
  };
  // the second judge: with everything in hand but one Boss Key the bridge stands, or not, as the rule says
  if (ini.rando_boss_keys !== 0) for (const d of FIVE) {
    const hold = [...new Set(["gives", "skullDrops", "heartDrops", "potDrops"].flatMap((l) => seed0[l].map((x: any) => x[1])))].map((i) => [i, 100])
      .concat([...new Set(seed0.owners.map((x: any) => x[1]))].flatMap((o) => [[`Item_Dungeon_SmallKey@${o}`, 9], ...(o === d ? [] : [[`${BOSS}@${o}`, 1]])]) as any);
    const j = judge(raw, seed0, { families: false, inTime: true, hold: hold as any }) as any;
    assert.equal(j.truth.has("@bridge"), !want.includes(d), `${who}: the judge's bridge without the Boss Key of ${d}`);
  }
  for (const h of castle) {
    const need = made.needs.get(h);
    if (need != null) for (const w of waysOf(need) as any[]) assert.deepEqual(sorted(w.a.filter((x: string) => x.startsWith(BOSS)).map((x: string) => x.split("@")[1])), want, `${who}: the Boss Keys ${h} asks`);
    const may = run.prep.args.holds?.get(h) as { a: string[] } | undefined;
    if (ini.rando_boss_keys !== 0) assert.deepEqual(may?.a.filter((i) => i.startsWith(BOSS)), [`${BOSS}@${CASTLE}`], `${who}: the Boss Keys that may lie at ${h}`);
    assert.ok(gives.get(h) !== BOSS || owners.get(h) === CASTLE, `${who}: ${h} holds the Boss Key of ${owners.get(h)}`);
    if (!page.has(h)) { assert.ok(ini[{ Item_Dungeon_SmallKey: "rando_keys", [BOSS]: "rando_boss_keys" }[run.prep.args.spots.get(h)[1] as string]!] === 0, `${who}: ${h} is not on the Tracker`); continue; }   // (a key left in its own chest)
    if (!page.get(h)?.rule || page.get(h)!.rule!.startsWith("?")) assert.fail(`${who}: the Tracker knows no rule for ${h}`);
    assert.equal(state(h, null).state, "in", `${who}: with all in hand and the temples done the Tracker opens ${h}`);
    for (const d of KEY_DUNGEONS) {
      const s = state(h, d);
      assert.equal(s.state, want.includes(d) ? "out" : "in", `${who}: ${h} on the Tracker without the Boss Key of ${d}: ${s.words}`);
      if (want.includes(d)) assert.match(s.words, /Boss Key/, `${who}: and it says so`);
    }
    if (medals) assert.equal(state(h, null, [], medals - 1).state, "out", `${who}: ${h} without ${medals} medallions`);
    asked++;
  }
}
assert.ok(nocturne >= 1, "a seed whose way to the bridge goes by the unshuffled Nocturne");
console.log(`castle_boss_keys: ${asked} checks of the castle in ${Object.keys(KINDS).length} kinds of seed ask the Boss Keys their bridge does, in the rule and on the Tracker (the longest rule ${longest} letters), and hold no other temple's`);
