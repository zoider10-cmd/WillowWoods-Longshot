// Rauru's item, the Light Medallion, with the Door of Time Open or by the Song of Time (src/rauru.ts; found in a
// game run, 2026-12-21). The story's own pull never comes there (it wants Step_DoorOfTime at Step06), so the first trip from
// child to adult is Longshot's age switch, with no Chamber of Sages. The whole mod on the fake game, then the machine.

import type { FakeGame, Tests } from "longshot/testing";
import { encodeOptions, nextSeedDefaults, settingsStamp } from "../src/fixed.ts";
import { FP } from "../src/fp.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { AFTER, PEDESTAL_KEY } from "../src/pedestal.ts";
import { PARTS, PlanBuilder, toParts } from "../src/plan.ts";
import { KNOWN_WAIT, RAURU_KEY, Rauru, rauruWanted, tripRecorded } from "../src/rauru.ts";

export const LIGHT = "Item_Medal_Light", SWORD = "Weapon_Sword_Master";
const MAP = "TestMapA_Child", FILE = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;

/** A seed in force with this door (and other settings of the caller's), a new game in play as a child. */
export async function begin(game: FakeGame, door: number, more: Record<string, number> = {}): Promise<void> {
  game.contentData({
    placements: { [MAP]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
    maps: { [MAP]: "TestMapA" },
  });
  const values: Record<string, number | string> = { ...nextSeedDefaults(), rando_open_door: door, rando_open_forest: 1,
    rando_songs: 1, rando_ocarinas: 1, rando_master_sword: 0, ...more };
  const pb = new PlanBuilder(6, settingsStamp(values), "test");
  pb.pl = NEW_PLACEMENT;
  pb.options = encodeOptions(values);
  pb.chest(FILE, "00000000000000a1", "Item_TestOne", "Item_TestOne");
  pb.fp = FP;
  const parts = toParts(pb.build());
  game.setSetting("seed", 6);
  game.setSetting("trust", true);
  await game.start();
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  game.enterMap("KokiriForest_Child", { age: "child" });
  await game.waitFor(() => game.logs.some((l) => l.text.startsWith("pedestal: the first trip through time gives")), 600);
}
/** A map change to the other age (or the same), then frames in play. */
export async function go(game: FakeGame, map: string, age: "child" | "adult", frames: number): Promise<void> {
  game.setState({ mode: "loading" });
  await game.frames(5);
  game.enterMap(map, { age });
  await game.frames(frames);
}
export const given = (game: FakeGame, item: string) => game.grants.filter((g) => g.item === item).map((g) => g.key);

const tests: Tests = {};
for (const door of [0, 1, 2]) {
  tests[`Rauru's item: Door ${door}, a child start's first trip ${door ? "gives the Light Medallion exactly once" : "is the game's own: the mod gives no Light Medallion"}`] = {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await begin(game, door);
      await game.frames(200);
      await go(game, "Market_Child", "child", 200);
      assert.deepEqual(given(game, LIGHT), [], "nothing before the trip");
      await go(game, "Market_Adult", "adult", 300);
      assert.equal(given(game, SWORD).length, 1, "the pedestal's trip was seen");
      assert.deepEqual(given(game, LIGHT), door ? ["rauru:6"] : [], "the first trip");
      await go(game, "Market_Child", "child", 120);
      await go(game, "Market_Adult", "adult", 300);
      assert.equal(given(game, LIGHT).length, door ? 1 : 0, "the second trip");
    },
  };
}
type St = { mode: string; loading: boolean; map: string | null; age: string | null };
const PLAY = (map: string, age: string): St => ({ mode: "play", loading: false, map, age });
tests["Rauru's item: a save between the trip and the gift still gets it; the game's own scene leaves nothing to give"] = async (_game, assert) => {
  let st = PLAY("Market_Child", "child"), trip = false, medals: number | null = 0, gives = 0, starting = false, fail = false;
  const r = new Rauru({
    state: () => st, tripMade: () => trip, keepTrip: () => { trip = true; }, medals: () => medals, startSwitch: () => starting, pending: () => 0,
    give: () => { gives++; if (fail) return Promise.reject(new Error("no")); medals = (medals ?? 0) + 1; return Promise.resolve("given"); },
  });
  const frames = async (s: St, n: number) => { st = s; for (let k = 0; k < n; k++) { r.step(); await Promise.resolve(); } };
  // the start's own switch, and an adult save loaded, are no trip
  starting = true; await frames(PLAY("Market_Child", "child"), 5); await frames(PLAY("Market_Adult", "adult"), 200); starting = false;
  r.loaded(); await frames(PLAY("Market_Adult", "adult"), 200);
  assert.ok(!trip); assert.equal(gives, 0);
  // the trip, then a save read before the gift
  await frames(PLAY("Market_Child", "child"), 60); await frames(PLAY("Market_Adult", "adult"), AFTER - 5);
  assert.ok(trip); assert.equal(gives, 0);
  r.loaded(); medals = null; await frames(PLAY("HyruleField_Adult", "adult"), 200);
  assert.equal(gives, 0, "an unknown count gives nothing");
  medals = 0; fail = true; await frames(PLAY("HyruleField_Adult", "adult"), AFTER);
  assert.equal(gives, 1); assert.equal(medals, 0);
  fail = false; await frames(PLAY("HyruleField_Adult", "adult"), 400);
  assert.equal(gives, 2, "asked again after a failed grant, then once"); assert.equal(medals, 1);
  // the scene plays and gives it: nothing more
  trip = false; medals = 0; gives = 0; r.loaded();
  await frames(PLAY("Market_Child", "child"), 5);
  await frames({ mode: "movie", loading: false, map: "SageRoom", age: "adult" }, 200);
  medals = 1; await frames(PLAY("Market_Adult", "adult"), 300);
  assert.ok(trip); assert.equal(gives, 0);
};
tests["Rauru's item: a save that made its trip before this fix gets it once loaded; one with no record waits for a trip"] = async (_game, assert) => {
  const old: Record<string, unknown> = { [PEDESTAL_KEY]: true };
  assert.ok(tripRecorded((k) => old[k])); assert.ok(tripRecorded((k) => ({ [RAURU_KEY]: true } as Record<string, unknown>)[k]));
  assert.ok(!tripRecorded(() => undefined));
  assert.deepEqual([0, 1, 2].map((d) => rauruWanted({ rando_open_door: d })), [false, true, true]);
  for (const [record, medal, want] of [[old, 0, 1], [old, 1, 0], [{}, 0, 0]] as [Record<string, unknown>, number, number][]) {
    for (const age of ["child", "adult"]) {
      let medals = medal, gives = 0;
      const r = new Rauru({ state: () => PLAY("HyruleField_" + age, age), tripMade: () => tripRecorded((k) => record[k]), keepTrip: () => {},
        medals: () => medals, startSwitch: () => false, pending: () => 0, give: () => { gives++; medals++; return Promise.resolve("given"); } });
      for (let load = 0; load < 2; load++) { r.loaded(); for (let k = 0; k < 200; k++) { r.step(); await Promise.resolve(); } }
      assert.equal(gives, want, `${JSON.stringify(record)} ${medal} ${age}`);
    }
  }
};
/** Longshot 4.2's queue for this one item (items.rs): a keyed grant is known for ever once a save is asked for, whether or not
 *  the save's file was written; one given since the last save is given again by the game itself after a load. */
class Queue {
  held = 0;
  /** what the slot's file holds */
  file = 0;
  rows: { key: string; state: "q" | "g" | "s" }[] = [];
  /** other grants of the mod that wait for room, for ever */
  stuck = 0;
  private keyless = 0;
  give(key: string): Promise<string> {
    if (key && this.rows.some((r) => r.key === key)) return Promise.resolve("known");
    this.rows.push({ key: key || `-${this.keyless++}`, state: "q" });
    return Promise.resolve("given");
  }
  /** a frame in play: one waiting grant is given */
  frame(): void { const r = this.rows.find((x) => x.state === "q"); if (r) { r.state = "g"; this.held++; } }
  /** a save asked for; `written`: its file is written too */
  save(written: boolean): void {
    this.rows = this.rows.filter((r) => !(r.state === "g" && r.key.startsWith("-")));
    for (const r of this.rows) if (r.state === "g") r.state = "s";
    if (written) this.file = this.held;
  }
  load(): void { this.held = this.file; for (const r of this.rows) if (r.state === "g") r.state = "q"; }
}
/** A run of the mod on `q`: a load, then `n` frames as `age`, then what `then` does. */
function player(q: Queue, record: { trip: boolean; file: boolean }) {
  let st: St = PLAY("Market_Child", "child");
  const io = { state: () => st, tripMade: () => record.trip, keepTrip: () => { record.trip = true; }, medals: () => q.held,
    startSwitch: () => false, give: (again?: boolean) => q.give(again ? "" : "rauru:1"),
    pending: () => q.stuck + q.rows.filter((r) => r.state === "q").length };
  let r = new Rauru(io), most = 0;
  return {
    most: () => most,
    async play(s: St, n: number) { st = s; for (let k = 0; k < n; k++) { q.frame(); r.step(); most = Math.max(most, q.held); await Promise.resolve(); await Promise.resolve(); } },
    save(written: boolean) { q.save(written); if (written) record.file = record.trip; },
    quitAndLoad() { q.load(); record.trip = record.file; r = new Rauru(io); r.loaded(); },
  };
}
const CHILD_ST = PLAY("Market_Child", "child"), ADULT_ST = PLAY("Market_Adult", "adult");
tests["Rauru's item: bug 587, a save asked for but never written, then the game closed: the old slot loaded again still gives it, never two"] = async (_game, assert) => {
  for (const stuck of [0, 3]) {
    // an older save, its trip on record and no medallion
    const q = new Queue(), rec = { trip: true, file: true }, g = player(q, rec); q.stuck = stuck;
    for (let run = 0; run < 3; run++) {   // (again and again: each run's recovery is lost with it)
      g.quitAndLoad(); await g.play(ADULT_ST, 1500);
      assert.equal(q.held, 1, `run ${run}, ${stuck} other grants stuck`);
      g.save(false);
    }
    g.quitAndLoad(); await g.play(ADULT_ST, 1500); g.save(true);
    g.quitAndLoad(); await g.play(ADULT_ST, 1500);
    assert.equal(q.held, 1, "saved: no second one");
    assert.equal(g.most(), 1, "never two");
  }
};
tests["Rauru's item: bug 587, closed with no save asked for: the game's own second giving is waited for, never two"] = async (_game, assert) => {
  for (const stuck of [0, 3]) {
    const q = new Queue(), rec = { trip: true, file: true }, g = player(q, rec); q.stuck = stuck;
    for (let run = 0; run < 3; run++) { g.quitAndLoad(); await g.play(ADULT_ST, 1500); assert.equal(q.held, 1); }
    assert.equal(g.most(), 1);
  }
};
tests["Rauru's item: bug 587, the normal first trip lost by closing before a written save, then made again, both ages of start"] = async (_game, assert) => {
  for (const start of [CHILD_ST, ADULT_ST]) for (const asked of [true, false]) {
    const q = new Queue(), rec = { trip: false, file: false }, g = player(q, rec);
    g.quitAndLoad(); await g.play(start, 300);
    assert.equal(q.held, 0, "nothing before the trip");
    for (let run = 0; run < 2; run++) {
      await g.play(CHILD_ST, 100); await g.play(ADULT_ST, 1500);
      assert.equal(q.held, 1, `trip ${run}, a save asked for ${asked}`);
      if (asked) g.save(false);
      g.quitAndLoad();
    }
    await g.play(CHILD_ST, 100); await g.play(ADULT_ST, 1500);
    g.save(true); g.quitAndLoad(); await g.play(ADULT_ST, 1500);
    assert.equal(q.held, 1); assert.equal(g.most(), 1, "never two");
  }
};
/** The two windows after a load of a save made between the trip and the medallion: Longshot (4.4) holds its gifts `hold` frames
 *  after the load, and the bag's count shows a gift `late` frames after it was given. */
async function secondMedal(hold: number, late: number, stuck: number): Promise<number> {
  const q = new Queue(), shown: number[] = [];
  q.rows.push({ key: "rauru:1", state: "q" }); q.stuck = stuck;
  let k = 0;
  const r = new Rauru({ state: () => ADULT_ST, tripMade: () => true, keepTrip: () => {}, startSwitch: () => false,
    medals: () => shown[Math.max(0, shown.length - 1 - late)] ?? 0,
    give: (again?: boolean) => q.give(again ? "" : "rauru:1"), pending: () => q.stuck + q.rows.filter((x) => x.state === "q").length });
  r.loaded();
  for (; k < hold + 300; k++) { if (k >= hold) q.frame(); shown.push(q.held); r.step(); await Promise.resolve(); await Promise.resolve(); }
  return q.held;
}
tests["Rauru's item: the keyed gift just given, its count shown a frame or two late: never a second one"] = async (_game, assert) => {
  const two: string[] = [];
  for (const late of [1, 2]) for (let hold = 100; hold < 100 + AFTER; hold++) if (await secondMedal(hold, late, 0) !== 1) two.push(`${hold}/${late}`);
  assert.deepEqual(two, []);
};
tests["Rauru's item: the keyed gift still held by Longshot 10 to 20 s after the load, others waiting or not: never a second one"] = async (_game, assert) => {
  const two: string[] = [];
  for (const stuck of [0, 3]) for (const hold of [600, 660, 720, 900, 1200]) if (await secondMedal(hold, 1, stuck) !== 1) two.push(`${hold}/${stuck}`);
  assert.deepEqual(two, []);
};
tests["Rauru's item: held by Longshot to just before KNOWN_WAIT: one; longer, two (the known limit)"] = async (_game, assert) => {
  for (const stuck of [0, 3]) assert.equal(await secondMedal(KNOWN_WAIT - 60, 1, stuck), 1, `${stuck}`);
  // (whether one that waits is his or another's, waiting for room, can't be asked; one lost for good is worse, bug 587.
  //  Longshot holds 10 s after a load, and while a save is written: over 22 s is not known to happen)
  for (const stuck of [0, 3]) assert.equal(await secondMedal(KNOWN_WAIT + 80, 1, stuck), 2, `${stuck}`);
};
export default tests;
