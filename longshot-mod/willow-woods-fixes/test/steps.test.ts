// The story steps mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game, src/steps.ts over fakes.
import type { Tests } from "longshot/testing";
import { bridgeTick, enumEntry, gateTick, GAMEDATA_SLOT, GANON, GATE_FLAG, MEDALLIONS, nameHash, RAINBOW, STONE_FIRE,
         type Game, type Mem, type Settings } from "../src/steps.ts";

/** A data manager with two Enum flags (Ganon's quest and the Goron's), each at a step; its open-addressed table. */
function world(steps: Record<string, string>, bools: Record<string, number> = {}, medals = 0) {
  const words = new Map<number, number>();
  const m: Mem = {
    u32: (at) => words.get(at) ?? 0, u64: (at) => words.get(at) ?? 0,
    put32: (at, v) => { words.set(at, v >>> 0); },
  };
  const MGR = 0x1000, HOLDER = 0x2000, TABLE = 0x10000, ENTRIES = 0x20000, SIZE = 7;
  words.set(GAMEDATA_SLOT, HOLDER); words.set(HOLDER, MGR);
  words.set(MGR + 0x260, TABLE); words.set(MGR + 0x26c, SIZE); words.set(MGR + 0x258, ENTRIES);
  const quests = Object.keys(steps);
  words.set(MGR + 0x250, quests.length);
  quests.forEach((q, i) => {
    const h = nameHash(q);
    let slot = h % SIZE;
    while (words.get(TABLE + slot * 8)) slot = (slot + 1) % SIZE;
    words.set(TABLE + slot * 8, h); words.set(TABLE + slot * 8 + 4, i);
    words.set(ENTRIES + i * 56 + 0x1c, nameHash(steps[q])); words.set(ENTRIES + i * 56 + 0x20, nameHash(steps[q]));
  });
  const names = new Map<number, string>();
  for (const s of ["NotReady", "Ready", "Step01", "Step02", "KakarikoVillageNpc", "KakarikoVillageLetter", "DeathMtTrailIn", "GoronCityIn"]) names.set(nameHash(s), s);
  const at = (q: string) => ENTRIES + quests.indexOf(q) * 56;
  const step = (q: string) => (quests.includes(q) ? names.get(m.u32(at(q) + 0x1c)) ?? null : null);
  const g: Game = {
    step, bool: (n) => bools[n] ?? 0, setBool: (n, v) => { bools[n] = v; return true; },
    held: (it) => (MEDALLIONS.indexOf(it) >= 0 && MEDALLIONS.indexOf(it) < medals ? 1 : 0),
  };
  return { m, g, bools, step, both: (q: string) => m.u32(at(q) + 0x1c) === m.u32(at(q) + 0x20) };
}
const S = (over: Partial<Settings>): Settings => ({ bridge: 0, medallions: 6, gate: false, ...over });

export default {
  "the name hash is the game's (Willow Woods's constants)": (_game, assert) => {
    assert.equal(nameHash("Step_Defeat_Ganon"), 0x746f47c0);
    assert.equal(nameHash("Step01"), 0xeb62add9);
    assert.equal(nameHash(RAINBOW), 0x55c35e21, "the bridge's scene flag, as the game's flag list has it (0x75022258, Willow Woods's, is no flag)");
    assert.equal(nameHash(STONE_FIRE), 0x1002b466);
    assert.equal(nameHash("DeathMtTrailIn"), 0x1d5e4b01);
    assert.equal(nameHash(GATE_FLAG), 0x19898d14);
  },
  "an Enum's entry is found through the open-addressed table; a missing one is 0": (_game, assert) => {
    const w = world({ [GANON]: "NotReady", [STONE_FIRE]: "Ready" });
    assert.ok(enumEntry(w.m, 0x1000, nameHash(GANON)) > 0);
    assert.equal(enumEntry(w.m, 0x1000, nameHash("Step_Nothing")), 0);
  },
  "bridge Open: the scene marked played and the quest at Step01, once": (_game, assert) => {
    const w = world({ [GANON]: "NotReady" });
    const r = bridgeTick(S({ bridge: 1 }), w.g, w.m, null);
    assert.ok(r.said?.includes("made"));
    assert.equal(w.bools[RAINBOW], 1);
    assert.equal(w.step(GANON), "Step01");
    assert.ok(w.both(GANON), "both copies of the value");
    const again = bridgeTick(S({ bridge: 1 }), w.g, w.m, r.later);
    assert.equal(again.said, null);
    assert.equal(again.later, "Step01", "a step past Ready is remembered");
  },
  "bridge as the game has it: nothing": (_game, assert) => {
    const w = world({ [GANON]: "NotReady" });
    assert.equal(bridgeTick(S({ bridge: 0 }), w.g, w.m, null).said, null);
    assert.equal(w.step(GANON), "NotReady");
  },
  "bridge by medallions: waits for the count": (_game, assert) => {
    const few = world({ [GANON]: "NotReady" }, {}, 3);
    assert.equal(bridgeTick(S({ bridge: 2, medallions: 4 }), few.g, few.m, null).said, null);
    assert.equal(few.step(GANON), "NotReady");
    const enough = world({ [GANON]: "NotReady" }, {}, 4);
    assert.ok(bridgeTick(S({ bridge: 2, medallions: 4 }), enough.g, enough.m, null).said?.includes("4 medallions"));
    assert.equal(enough.step(GANON), "Step01");
  },
  "the sages' scene setting the quest back to Ready after the bridge: the later step put back": (_game, assert) => {
    const w = world({ [GANON]: "Ready" }, { [RAINBOW]: 1 });
    bridgeTick(S({ bridge: 1 }), w.g, w.m, "Step02");
    assert.equal(w.step(GANON), "Step02");
    const w2 = world({ [GANON]: "Ready" }, { [RAINBOW]: 1 });
    bridgeTick(S({ bridge: 1 }), w2.g, w2.m, null);
    assert.equal(w2.step(GANON), "Step01", "the scene played, no later step seen: Step01");
  },
  "Kakariko gate Open: the quest to DeathMtTrailIn and the guard's flag; past it, left": (_game, assert) => {
    const w = world({ [STONE_FIRE]: "KakarikoVillageLetter" });
    assert.ok(gateTick(S({ gate: true }), w.g, w.m)?.includes("DeathMtTrailIn"));
    assert.equal(w.step(STONE_FIRE), "DeathMtTrailIn");
    assert.equal(w.bools[GATE_FLAG], 1);
    assert.equal(gateTick(S({ gate: true }), w.g, w.m), null, "nothing more to do");
    const later = world({ [STONE_FIRE]: "GoronCityIn" });
    gateTick(S({ gate: true }), later.g, later.m);
    assert.equal(later.step(STONE_FIRE), "GoronCityIn");
    const off = world({ [STONE_FIRE]: "NotReady" });
    assert.equal(gateTick(S({ gate: false }), off.g, off.m), null);
    assert.equal(off.step(STONE_FIRE), "NotReady");
  },
} satisfies Tests;
