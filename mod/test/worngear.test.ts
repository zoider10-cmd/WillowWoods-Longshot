// What each age wears, put on at its arrival (src/worngear.ts; bugs 669 and 670).
//
// The first tests run the whole mod in the fake game, with a seed in force, and play the two trips as saved game runs
// showed them: the story's pull leaves the adult's hand empty though he owns the
// Master Sword, and Longshot's age switch changes the age alone, so the next age wears what the last one wore.

import type { FakeGame, Tests } from "longshot/testing";
import { encodeOptions, nextSeedDefaults, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { ARRIVAL, SETTLE, WORN_KEY, WornGear, readRecord, type Age, type Slot, type WornIo, type WornRecord } from "../src/worngear.ts";

const CHILD_MAP = "Market_Child_Field", ADULT_MAP = "Market_Adult_Field";
const KOKIRI = "Weapon_Sword_Kokiri", MASTER = "Weapon_Sword_Master";
const DEKU = "Weapon_Shield_Deku", HYLIAN = "Weapon_Shield_Hylian";

/** A seed in force in the fake game (as pedestal.test.ts), with the door and the sword's shuffle as given; young Link in play. */
async function inSeed(game: FakeGame, door: number, sword: number, held: Record<string, number>): Promise<void> {
  const map = "TestMapA_Child", file = `Banc/TestMapA/${map}_Dynamic.bcett.byml.zs`;
  game.contentData({
    placements: { [map]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
    maps: { [map]: "TestMapA" },
  });
  const values = { ...nextSeedDefaults(), rando_open_door: door, rando_master_sword: sword };
  const pb = new PlanBuilder(6, settingsStamp(values), "test");
  pb.pl = NEW_PLACEMENT;
  pb.options = encodeOptions(values);
  pb.chest(file, "00000000000000a1", "Item_TestOne", "Item_TestOne");
  pb.fp = FP;
  if (sword) pb.pd = "Item_Bottle";
  const parts = toParts(pb.build());
  game.setSetting("seed", 6);
  game.setSetting("trust", true);
  await game.start();
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  for (const [item, n] of Object.entries(held)) game.setHeld(item, n);
  game.enterMap(CHILD_MAP, { age: "child" });
  await game.waitFor(() => game.logs.some((l) => l.text.startsWith("pedestal: the first trip through time gives")), 600);
}
const worn = (game: FakeGame, slot: "Weapon" | "Shield" | "Armor"): string => String(game.flag(`PlayerStatus.Equip${slot}`) ?? "");
/** The other age's map loaded, Link wearing `gear` as he gets there; then three seconds of play. */
async function arrive(game: FakeGame, age: "child" | "adult", gear: { weapon?: string | null; shield?: string | null } = {}): Promise<void> {
  game.setState({ mode: "loading" });
  await game.frames(5);
  if (gear.weapon !== undefined) game.setEquipment("weapon", gear.weapon);
  if (gear.shield !== undefined) game.setEquipment("shield", gear.shield);
  game.enterMap(age === "adult" ? ADULT_MAP : CHILD_MAP, { age });
  await game.frames(180);
}

// ---- the machine alone, on a made-up game ----

const BIGGORON = "Weapon_Sword_Biggoron", MIRROR = "Weapon_Shield_Mirror", GORON = "Armor_Adult_Goron", ZORA = "Armor_Adult_Zora", IRON = "Armor_Adult_HeavyBoot";
/** Which age the game's own list lets wear a thing (either: both). */
const FOR: Readonly<Record<string, Age | "either">> = { [KOKIRI]: "child", [MASTER]: "adult", [BIGGORON]: "adult", [DEKU]: "child",
  [HYLIAN]: "either", [MIRROR]: "adult", [GORON]: "adult", [ZORA]: "adult", [IRON]: "adult" };
const FPS = 60;

/** A made-up game: what Link owns and wears, his age and map, one save, and every change the machine made. */
function world(o: { owns?: string[]; wears?: Partial<Record<Slot, string>>; age?: Age; swordsEither?: boolean } = {}) {
  const g = {
    owns: new Set(o.owns ?? []), wears: { weapon: "", shield: "", tunic: "", boots: "", ...o.wears } as Record<Slot, string>,
    st: { mode: "play", loading: false, map: "Market_Child" as string | null, age: (o.age ?? "child") as string | null },
    stored: undefined as unknown, changes: [] as string[], refuses: false, busy: false,
    /** the game can't say now; its flags follow a change a frame late; the save takes no record */
    silent: false, lags: false, unkept: false, late: [] as (() => void)[],
  };
  const set = (slot: Slot, item: string) => { if (g.lags) g.late.push(() => { g.wears[slot] = item; }); else g.wears[slot] = item; };
  const io: WornIo = {
    state: () => ({ ...g.st }),
    read: () => g.stored,
    keep: (r) => { if (g.unkept) throw new Error("not now"); g.stored = JSON.parse(JSON.stringify(r)); },
    worn: (slot) => (g.silent ? null : g.wears[slot]),
    // (out of play Longshot's equipmentEligible answers null)
    can: (_slot, item) => g.silent || g.st.mode !== "play" ? null : g.owns.has(item) && (FOR[item] === "either" || FOR[item] === g.st.age || (!!o.swordsEither && item.startsWith("Weapon_Sword_"))),
    put: (slot, item) => { if (g.refuses) return false; g.changes.push(item); set(slot, item); return true; },
    clear: (slot) => { if (g.refuses) return false; g.changes.push(`no ${slot}`); set(slot, ""); return true; },
    startSwitch: () => g.busy,
  };
  let me = new WornGear(io);
  const play = (seconds: number) => { for (let k = 0; k < Math.round(seconds * FPS); k++) { me.step(1 / FPS); for (const f of g.late.splice(0)) f(); } };
  const at = (mode: string, seconds: number, during?: () => void) => {
    const was = g.st.mode; g.st.mode = mode; during?.(); play(seconds); g.st.mode = was;
  };
  return {
    g, play, at,
    /** the menu opened, what the player does in it, the menu closed (then `save`: saved from the menu, before it closes) */
    menu: (does: () => void): string => {
      let text = "";
      at("paused", 0.2);
      at("paused", 0.8, does);
      g.st.mode = "paused"; text = JSON.stringify({ stored: g.stored, wears: g.wears, owns: [...g.owns], st: { ...g.st, mode: "play" } }); g.st.mode = "play";
      return text;
    },
    /** the other age's map loaded: `gear` is what the game leaves him wearing (left out: what he wore) */
    turn: (age: Age, gear: Partial<Record<Slot, string>> = {}, seconds = 12) => {
      g.st.loading = true; play(0.1);
      g.st.age = age; g.st.map = age === "adult" ? "Market_Adult" : "Market_Child"; Object.assign(g.wears, gear);
      play(0.1); g.st.loading = false;
      g.changes.length = 0;
      play(seconds);
      return [...g.changes];
    },
    save: () => JSON.stringify({ stored: g.stored, wears: g.wears, owns: [...g.owns], st: g.st }),
    /** a save read from a slot; `again`: the game started again */
    load: (text: string, again = false) => {
      const s = JSON.parse(text); g.stored = s.stored; g.wears = s.wears; g.owns = new Set(s.owns); g.st = s.st;
      if (again) me = new WornGear(io);
      me.loaded(0); g.changes.length = 0;
    },
    newGame: () => { g.stored = undefined; g.owns.clear(); g.wears = { weapon: "", shield: "", tunic: "", boots: "" }; g.st.age = "child"; g.st.map = "LinkHouse"; me.loaded(null); g.changes.length = 0; },
    rec: () => readRecord(g.stored) as WornRecord,
  };
}

const tests: Tests = {
  "worn gear: bug 669: after the story's pull the adult wears the Master Sword he owns": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await inSeed(game, 0, 0, { [KOKIRI]: 1 });
      game.setEquipment("weapon", KOKIRI);
      await game.frames(120);
      // (the story gives him the sword, and its swap of the ages' gear leaves the adult's slot empty)
      game.setHeld(MASTER, 1);
      await arrive(game, "adult", { weapon: null });
      assert.equal(worn(game, "Weapon"), MASTER);
    },
  },

  "worn gear: bug 670: over trips by the age switch each age wears what it wore last": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await inSeed(game, 1, 1, { [KOKIRI]: 1, [MASTER]: 1, [DEKU]: 1, [HYLIAN]: 1 });
      game.setEquipment("weapon", KOKIRI).setEquipment("shield", DEKU);
      await game.frames(120);
      await arrive(game, "adult");   // (the switch: still the child's gear)
      assert.deepEqual([worn(game, "Weapon"), worn(game, "Shield")], [MASTER, HYLIAN], "the adult's first arrival");
      // (the way back is the game's own scene: it hands the child what its two slots held, here nothing)
      await arrive(game, "child", { weapon: null, shield: null });
      assert.deepEqual([worn(game, "Weapon"), worn(game, "Shield")], [KOKIRI, DEKU], "the child has his own again");
      await arrive(game, "adult");
      assert.deepEqual([worn(game, "Weapon"), worn(game, "Shield")], [MASTER, HYLIAN], "and so has the adult");
      await arrive(game, "child", { weapon: MASTER, shield: HYLIAN });
      assert.deepEqual([worn(game, "Weapon"), worn(game, "Shield")], [KOKIRI, DEKU], "never the Master Sword on the child who wore his own");
    },
  },

  "worn gear: with no trip nothing is ever put on, in a new game or on the way anywhere": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await inSeed(game, 0, 0, { [KOKIRI]: 1, [MASTER]: 1, [DEKU]: 1, [HYLIAN]: 1 });
      await game.frames(300);
      game.setState({ mode: "loading" });
      await game.frames(5);
      game.enterMap("KokiriForest_Child", { age: "child" });
      await game.frames(300);
      assert.deepEqual([worn(game, "Weapon"), worn(game, "Shield"), worn(game, "Armor")], ["", "", ""]);
      assert.equal(game.logs.filter((l) => /^worn gear: the /.test(l.text)).length, 0, "nothing done");
      assert.equal(game.logs.filter((l) => l.level === "warn" && l.text.startsWith("worn gear")).length, 0);
    },
  },

  "worn gear: where the game does it right nothing is done": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, DEKU, HYLIAN], wears: { weapon: KOKIRI, shield: DEKU } });
    w.play(3);
    assert.deepEqual(w.turn("adult", { weapon: MASTER, shield: HYLIAN }), []);
    assert.deepEqual(w.turn("child", { weapon: KOKIRI, shield: DEKU }), []);
    assert.deepEqual(w.turn("adult", { weapon: MASTER, shield: HYLIAN }), []);
    // (a sword the game brings back that this record never saw is the game's right answer too)
    const old = world({ owns: [KOKIRI, MASTER, BIGGORON], wears: { weapon: KOKIRI } });
    old.play(3);
    assert.deepEqual(old.turn("adult", { weapon: BIGGORON }), []);
    assert.equal(old.rec().adult.weapon, BIGGORON);
  },

  "worn gear: the first arrival as an adult: his own sword, or none he has not found": (_game, assert) => {
    for (const swordsEither of [false, true]) {
      const has = world({ owns: [KOKIRI, MASTER, DEKU], wears: { weapon: KOKIRI, shield: DEKU }, swordsEither });
      has.play(3);
      assert.deepEqual(has.turn("adult"), [MASTER, "no shield"], `either age's swords ${swordsEither}`);
      const not = world({ owns: [KOKIRI], wears: { weapon: KOKIRI }, swordsEither });
      not.play(3);
      assert.deepEqual(not.turn("adult"), swordsEither ? [] : ["no weapon"], "the Master Sword not found: what he can use stays");
      assert.ok(!not.g.changes.includes(MASTER));
      assert.deepEqual(not.turn("child"), swordsEither ? [] : [KOKIRI]);
    }
  },

  "worn gear: a sword that comes with the arrival is put on once; one found later is the game's affair": (_game, assert) => {
    const w = world({ owns: [KOKIRI], wears: { weapon: KOKIRI } });
    w.play(3);
    w.turn("adult", { weapon: "" }, 4);
    assert.deepEqual(w.g.changes, []);
    w.g.owns.add(MASTER);
    w.play(ARRIVAL);
    assert.deepEqual(w.g.changes, [MASTER]);
    const late = world({ owns: [KOKIRI], wears: { weapon: KOKIRI } });
    late.play(3);
    late.turn("adult", { weapon: "" }, ARRIVAL + 1);
    late.g.owns.add(MASTER);
    late.play(20);
    assert.deepEqual(late.g.changes, []);
  },

  "worn gear: a thing found, lost or burnt while the other age is played": (_game, assert) => {
    const w = world({ owns: [KOKIRI, DEKU], wears: { weapon: KOKIRI, shield: DEKU } });
    w.play(3);
    w.turn("adult", { weapon: "", shield: "" });
    w.turn("child", { weapon: KOKIRI, shield: DEKU });
    for (const x of [MASTER, HYLIAN, BIGGORON]) w.g.owns.add(x);
    assert.deepEqual(w.turn("adult", { weapon: "", shield: "" }), [MASTER, HYLIAN], "found as a child");
    w.menu(() => { w.g.wears.weapon = BIGGORON; w.g.wears.shield = ""; });
    w.play(1);
    w.g.owns.delete(DEKU);
    assert.deepEqual(w.turn("child", { weapon: "", shield: "" }), [KOKIRI, HYLIAN], "the burnt shield: another he has");
    assert.deepEqual(w.turn("adult", { weapon: "", shield: "" }), [BIGGORON], "the arm he left bare stays bare");
    w.turn("child");
    w.g.owns.delete(BIGGORON);
    assert.deepEqual(w.turn("adult", { weapon: "", shield: "" }), [MASTER], "never one he no longer owns");
  },

  "worn gear: tunic and boots come back when they were lost, and are never taken off": (_game, assert) => {
    const w = world({ owns: [MASTER, KOKIRI, GORON, ZORA, IRON], wears: { weapon: MASTER, tunic: GORON, boots: IRON }, age: "adult" });
    w.g.st.map = "Market_Adult";
    w.play(3);
    assert.deepEqual(w.turn("child", { weapon: KOKIRI }), [], "the game keeps them in their slots over a trip: left alone");
    assert.deepEqual([w.g.wears.tunic, w.g.wears.boots], [GORON, IRON]);
    assert.deepEqual(w.turn("adult", { weapon: MASTER }), []);
    w.turn("child", { weapon: KOKIRI, tunic: "", boots: "" });
    assert.deepEqual(w.g.changes, []);
    assert.deepEqual(w.turn("adult", { weapon: MASTER }), [GORON, IRON]);
  },

  "worn gear: a save made between the trip and the put-on, and a load": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER], wears: { weapon: KOKIRI } });
    w.play(3);
    const before = w.save();
    w.turn("adult", { weapon: "" }, SETTLE / 2);
    assert.deepEqual(w.g.changes, []);
    const between = w.save();
    w.load(between, true);
    w.play(12);
    assert.deepEqual(w.g.changes, [MASTER], "loaded: put on, once");
    const after = w.save();
    w.load(after);
    w.play(12);
    assert.deepEqual(w.g.changes, [], "a load at the same age puts nothing on");
    w.load(before);   // (Try Again, or an older save: the child as he was)
    w.play(12);
    assert.deepEqual([w.g.changes, w.g.wears.weapon], [[], KOKIRI]);
    // (Try Again where no load is told: the age alone turns back)
    w.turn("adult", { weapon: "" }, SETTLE / 2);
    assert.deepEqual(w.turn("child", { weapon: "" }), [KOKIRI]);
  },

  "worn gear: a new seed in the same slot starts from nothing": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER], wears: { weapon: MASTER }, age: "adult" });
    w.play(3);
    w.newGame();
    w.g.owns.add(KOKIRI);
    w.play(20);
    assert.deepEqual(w.g.changes, [], "a new game puts nothing on, an empty hand and a sword in the bag or not");
    assert.deepEqual(w.rec(), { age: "child", child: { tunic: "", boots: "" }, adult: {} }, "bare by no choice of his");
  },

  "worn gear: a save from before the fix": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, HYLIAN], age: "adult" });
    w.load(w.save(), true);
    w.play(12);
    assert.deepEqual(w.g.changes, [MASTER], "the empty hand the bug left, once; the rest is learned only");
    w.menu(() => { w.g.wears.weapon = ""; });
    w.play(3);
    w.load(w.save(), true);
    w.play(12);
    assert.deepEqual(w.g.changes, [], "never again");
    const armed = world({ owns: [KOKIRI, MASTER], wears: { weapon: MASTER }, age: "adult" });
    armed.load(armed.save(), true);
    armed.play(12);
    assert.deepEqual(armed.g.changes, []);
    assert.deepEqual([readRecord(null), readRecord("x"), readRecord({ age: 1 }), readRecord({ age: "adult", adult: { weapon: 3 } })],
      [null, null, null, { age: "adult", child: {}, adult: {} }], "a record that can't be read");
  },

  "worn gear: the player's own choice is never fought": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, BIGGORON, HYLIAN, MIRROR], wears: { weapon: KOKIRI, shield: HYLIAN } });
    w.play(3);
    w.turn("adult", { weapon: "" }, SETTLE / 2);
    w.menu(() => { w.g.wears.weapon = BIGGORON; });
    w.play(12);
    assert.deepEqual([w.g.changes, w.g.wears.weapon], [[], BIGGORON], "chosen in the menu before the put-on");
    w.menu(() => { w.g.wears.shield = MIRROR; w.g.wears.weapon = ""; });
    w.play(20);
    assert.deepEqual([w.g.changes, w.g.wears.weapon], [[], ""], "and after it");
    w.menu(() => { w.g.wears.weapon = BIGGORON; });
    w.play(0.4);   // (closes the menu and pulls at once)
    w.turn("child", { weapon: "", shield: HYLIAN });
    assert.deepEqual(w.turn("adult"), [BIGGORON, MIRROR], "and is what he wears next time");
  },

  "worn gear: a boss dream's gear and a scene's sword are not remembered": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, BIGGORON, HYLIAN], wears: { weapon: BIGGORON, shield: HYLIAN }, age: "adult" });
    w.g.st.map = "LinkHouse_Adult";
    w.play(3);
    const own = w.g.owns;
    for (const map of ["EnemyMuseum", "GohmaStage", "BossRushIntervalRoom"]) {   // (the child's own bosses there too)
      w.g.st.map = map; w.g.st.age = "child"; w.g.owns = new Set([KOKIRI, DEKU]); w.g.wears.weapon = KOKIRI; w.g.wears.shield = DEKU;
      w.play(20);
    }
    w.g.st.map = "LinkHouse_Adult"; w.g.st.age = "adult"; w.g.owns = own; w.g.wears.weapon = BIGGORON; w.g.wears.shield = HYLIAN;
    w.play(20);
    assert.deepEqual(w.g.changes, [], "nothing put on in the dream or after it");
    assert.deepEqual([w.rec().adult.weapon, w.rec().adult.shield, w.rec().child], [BIGGORON, HYLIAN, {}]);
    // (the scene of the way back puts the Master Sword in his hand first)
    w.g.wears.weapon = MASTER;
    w.play(0.3);
    w.at("movie", 5);
    w.turn("child", { weapon: KOKIRI });
    assert.deepEqual(w.turn("adult", { weapon: MASTER }), [BIGGORON]);
    // (a lent thing he does not own)
    w.g.wears.shield = MIRROR;
    w.play(5);
    assert.equal(w.rec().adult.shield, HYLIAN);
  },

  "worn gear: an adult start's own switch waits for its sword; back within the wait; a game that refuses": (_game, assert) => {
    const w = world({ owns: [KOKIRI], wears: { weapon: KOKIRI } });
    w.play(3);
    w.g.busy = true;
    w.turn("adult", {}, 8);
    assert.deepEqual(w.g.changes, []);
    w.g.busy = false; w.g.owns.add(MASTER);
    w.play(12);
    assert.deepEqual(w.g.changes, [MASTER]);
    const back = world({ owns: [KOKIRI], wears: { weapon: KOKIRI } });
    back.play(3);
    back.turn("adult", { weapon: "" }, 3);
    assert.deepEqual(back.turn("child", { weapon: "" }), [KOKIRI], "back while the adult's hand still waits");
    const no = world({ owns: [KOKIRI, MASTER], wears: { weapon: KOKIRI } });
    no.play(3);
    no.turn("adult", { weapon: MASTER });
    no.turn("child", { weapon: KOKIRI });
    no.g.refuses = true;
    no.turn("adult", { weapon: "" });
    no.g.refuses = false;
    no.play(20);
    assert.deepEqual(no.g.changes, [], "tried for the arrival alone");
    assert.equal(no.rec().adult.weapon, MASTER, "and still remembered");
  },

  "worn gear: a way anywhere at the same age (Go there, a warp) puts nothing on": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, HYLIAN], wears: { weapon: MASTER }, age: "adult" });
    w.play(3);
    w.menu(() => { w.g.wears.weapon = ""; });
    w.play(3);
    for (const map of ["LakeHylia_Adult", "Market_Adult", "FireTemple"]) {
      w.g.st.loading = true; w.play(1); w.g.st.map = map; w.g.st.loading = false; w.play(12);
    }
    assert.deepEqual(w.g.changes, []);
  },

  "worn gear: a shield lost from his arm is no choice; an arm he left bare in the menu is, a load later too": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, DEKU, HYLIAN], wears: { weapon: KOKIRI, shield: DEKU } });
    w.play(3);
    w.g.owns.delete(DEKU); w.g.wears.shield = "";   // (burnt in play)
    w.play(5);
    w.load(w.save(), true);
    w.play(5);
    assert.deepEqual(w.g.changes, []);
    w.turn("adult", { weapon: MASTER, shield: HYLIAN });
    assert.deepEqual(w.turn("child", { weapon: KOKIRI, shield: "" }), [HYLIAN], "the other shield in his bag");
    w.menu(() => { w.g.wears.shield = ""; });
    w.play(3);
    w.load(w.save(), true);
    w.play(5);
    w.turn("adult", { weapon: MASTER, shield: HYLIAN });
    assert.deepEqual(w.turn("child", { weapon: KOKIRI, shield: "" }), [], "left bare by himself");
  },

  "worn gear: chosen and saved in the same menu visit, before the put-on and after it": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, BIGGORON, HYLIAN, MIRROR], wears: { weapon: KOKIRI, shield: HYLIAN } });
    w.play(3);
    w.turn("adult", { weapon: MASTER });
    w.turn("child", { weapon: KOKIRI });
    w.turn("adult", { weapon: MASTER }, SETTLE / 2);
    let saved = w.menu(() => { w.g.wears.weapon = BIGGORON; w.g.wears.shield = ""; });
    w.load(saved, true);
    w.play(12);
    assert.deepEqual([w.g.changes, w.g.wears.weapon, w.g.wears.shield], [[], BIGGORON, ""], "before the put-on");
    saved = w.menu(() => { w.g.wears.shield = MIRROR; });
    assert.equal(readRecord(JSON.parse(saved).stored)?.adult.shield, MIRROR, "in the record while the menu is open");
  },

  "worn gear: the game can't say yet, never says, or its flags follow a frame late": (_game, assert) => {
    const w = world({ owns: [KOKIRI, MASTER, BIGGORON], wears: { weapon: KOKIRI } });
    w.play(3);
    w.turn("adult", { weapon: MASTER });
    w.menu(() => { w.g.wears.weapon = BIGGORON; });
    w.play(2);
    w.turn("child", { weapon: KOKIRI });
    w.g.silent = true;
    assert.deepEqual(w.turn("adult", { weapon: "" }, 4), []);
    w.g.silent = false;
    w.play(5);
    assert.deepEqual(w.g.changes, [BIGGORON], "put on once it can");
    w.turn("child", { weapon: KOKIRI });
    w.g.silent = true;
    w.turn("adult", { weapon: "" }, ARRIVAL + 3);
    w.g.silent = false;
    w.play(10);
    assert.deepEqual(w.g.changes, [], "never said in the arrival: nothing, then or later");
    w.turn("child", { weapon: KOKIRI });
    w.g.lags = true;
    for (let k = 0; k < 3; k++) {
      assert.deepEqual(w.turn("adult", { weapon: "" }).length, 1, "one put-on, the flag a frame late");
      assert.deepEqual(w.turn("child", { weapon: MASTER }), [KOKIRI]);
    }
    const off = world({ owns: [KOKIRI, DEKU], wears: { weapon: KOKIRI, shield: DEKU } });
    off.g.lags = true;
    off.play(3);
    assert.deepEqual(off.turn("adult"), ["no weapon", "no shield"], "each taken off once");
  },

  "worn gear: a record the save did not take is kept at the next look": (_game, assert) => {
    const w = world({ owns: [KOKIRI], wears: { weapon: KOKIRI } });
    w.g.unkept = true;
    w.play(3);
    w.g.unkept = false;
    w.play(1);
    assert.equal(w.rec()?.child.weapon, KOKIRI);
  },

  "worn gear: the record goes with the save, in the fake game": {
    fake: true, timeout: 30000, run: async (game, assert) => {
      await inSeed(game, 1, 1, { [KOKIRI]: 1, [MASTER]: 1 });
      game.setEquipment("weapon", KOKIRI);
      await game.frames(120);
      game.saveGame(1);
      const kept = (slot: number) => { const r = game.storedData("save", slot)?.[WORN_KEY] as { v?: unknown } | undefined; return r?.v ?? r; };
      assert.deepEqual(kept(1), { age: "child", child: { weapon: KOKIRI, tunic: "", boots: "" }, adult: {} });
      const done = () => game.logs.filter((l) => /^worn gear: the /.test(l.text)).length;
      const to = async (age: "child" | "adult", weapon: string | null, frames: number) => {
        game.setState({ mode: "loading" });
        await game.frames(5);
        game.setEquipment("weapon", weapon);
        game.enterMap(age === "adult" ? ADULT_MAP : CHILD_MAP, { age });
        await game.frames(frames);
      };
      // (saved half a second after the trip, before the put-on; then the older save, and this one)
      await to("adult", null, 30);
      game.saveGame(2);
      await game.frames(2);
      assert.equal(done(), 0, "saved before the put-on");
      game.loadSlot(1);
      await to("child", KOKIRI, 300);
      assert.deepEqual([worn(game, "Weapon"), done()], [KOKIRI, 0], "the older save: nothing to do");
      game.loadSlot(2);
      await to("adult", null, 300);
      assert.deepEqual([worn(game, "Weapon"), done()], [MASTER, 1], "the save of the trip: put on once");
      game.saveGame(2);
      await game.frames(2);
      assert.deepEqual((kept(2) as WornRecord).adult.weapon, MASTER);
      game.loadSlot(2);
      await to("adult", null, 300);
      assert.deepEqual([worn(game, "Weapon"), done()], ["", 1], "a load at the same age puts nothing on");
    },
  },
};
export default tests;
