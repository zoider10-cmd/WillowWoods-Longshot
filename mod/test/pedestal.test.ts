// Shuffle the Master Sword (rando_master_sword 1, out of CUT_OFF): the seed puts the sword in the shuffle and the pedestal's
// item in the plan (src/pipe.ts, src/plan.ts), the first trip through time gives it once (src/pedestal.ts), and the Checks
// page ticks the pedestal by the save's record (src/checkspage.tsx isDone). Made-up items but for the real maker's case.

import type { Tests } from "longshot/testing";
import log from "longshot/log";
import { CUT_OFF, OWNER, cutSettings, encodeOptions, savedSettings, settingsStamp, nextSeedDefaults } from "../src/fixed.ts";
import { AFTER, Pedestal, isTrip, pedestalItem, type PedestalIo } from "../src/pedestal.ts";
import { PARTS, PlanBuilder, fromParts, toParts } from "../src/plan.ts";
import { FP } from "../src/fp.ts";
import { PEDESTAL_GIFT, giftHash, giftsFor } from "../src/gifts.ts";
import { pipelineSeed, type LocalData } from "../src/pipe.ts";
import { readChecks } from "../src/checks.ts";
import { isDone } from "../src/checkspage.tsx";
import { refWorld as world } from "./worldref.ts";
import tables from "../data/tables.json" with { type: "json" };
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";
import { clearPedestal } from "../src/sheik.ts";

type St = { mode: string; loading: boolean; map: string | null; age: string | null };
const CHILD: St = { mode: "play", loading: false, map: "Market_Child", age: "child" };
const ADULT: St = { mode: "play", loading: false, map: "Market_Adult", age: "adult" };
const LOADING: St = { mode: "loading", loading: true, map: null, age: "adult" };

/** A made-up game for the pedestal: its state, the save's record, and the grants asked for. */
function madeUp(record = false) {
  const g = { st: CHILD as St, record, gives: [] as [string, string][] };
  const io: PedestalIo = {
    state: () => g.st,
    load: () => g.record,
    keep: () => { g.record = true; },
    give: (item, key) => { g.gives.push([item, key]); return Promise.resolve("given"); },
  };
  return { g, io };
}
const frames = (p: Pedestal, g: { st: St }, st: St, n: number) => { g.st = st; for (let k = 0; k < n; k++) p.step(); };

const tripTests: Tests = {};
// (a heart there too: src/hearts.ts, which would keep it from the game's grant and give it by the check's id, stays off;
//  its id for the pedestal, main.ts heartSpots, is the gift's, not the Checks page's row's, so it would never be given.
//  The game's own grant raises most life: seen in the game, Key651 2026-12-22, 12 to 16 quarters)
const CASES: [door: number, sword: number, item: string][] = [];
for (const door of [0, 1, 2]) for (const sword of [0, 1]) CASES.push([door, sword, sword ? "Item_Bottle" : "Weapon_Sword_Master"]);
for (const item of ["Obj_Heart_Container", "Obj_Heart_Piece"]) CASES.push([2, 1, item]);
// (ammunition with no bag for it: a blue rupee by the same key, bug 1258; with one, itself)
const ARROWS = "TBox_ArrowBundle_Large";
CASES.push([2, 1, ARROWS]);
const WITH_BAG = "TBox_ArrowBundle_Small";
CASES.push([2, 1, WITH_BAG]);
for (const [door, sword, expected] of CASES) {
  const heart = expected.startsWith("Obj_Heart_") ? `, ${expected} by the game's own grant`
    : expected === ARROWS ? ", a blue rupee for arrows with no quiver (bug 1258)" : expected === WITH_BAG ? ", arrows with a quiver" : "";
  tripTests[`pedestal: in the fake game, Door ${door}, shuffle ${sword}, the first trip pays once after reload${heart}`] = {
    fake: true, timeout: 30000, run: async (game, assert) => {
      const said = (start: string): string[] => game.logs.filter((l) => l.text.startsWith(start)).map((l) => l.text);
      const dump = (where: string) => (e: unknown) => {
        throw new Error(`${where}: ${e}; age ${game.state().age} map ${game.state().map} mode ${game.state().mode}; ` +
          game.logs.map((l) => l.text).filter((t) => /^(pedestal|sword|told)/.test(t)).join(" | ").slice(0, 3000));
      };
      const MAP = "TestMapA_Child";
      const file = `Banc/TestMapA/${MAP}_Dynamic.bcett.byml.zs`;
      game.contentData({
        placements: { [MAP]: [{ id: "00000000000000a1", actor: "Obj_TBox_Test", params: { Drop__DropActor: "Item_TestOne" }, layer: "dynamic" }] },
        maps: { [MAP]: "TestMapA" },
      });
      const values = { ...nextSeedDefaults(), rando_open_door: door, rando_master_sword: sword };
      const pb = new PlanBuilder(6, settingsStamp(values), "test");
      pb.pl = NEW_PLACEMENT;
      pb.options = encodeOptions(values);
      pb.chest(file, "00000000000000a1", "Item_TestOne", "Item_TestOne");
      pb.fp = FP;
      if (sword) pb.pd = expected;
      const parts = toParts(pb.build());
      game.setSetting("seed", 6);
      game.setSetting("trust", true);
      // (the menu's rows other than the seed's, and so already at the start before: a difference the last start left is
      //  not the player's change, so the seed is kept, owner 2026-12-23 and src/seedchange.ts; what is held is that the
      //  pedestal reads the seed's own settings, not the menu's)
      game.setSetting("doorOfTime", (door + 1) % 3);
      game.setSetting("shuffleMasterSword", !sword);
      await game.start();
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
      await game.frames(1);
      const loaded = fromParts(parts.map((_, k) => String(game.setting("plan" + k))))!;
      assert.deepEqual(savedSettings(loaded.pl, !!loaded.nl, loaded.options), values);
      for (const s of ["Small", "Medium", "Large"]) game.setHeld(`Item_Quiver_${s}`, expected === WITH_BAG && s === "Small" ? 1 : 0);
      game.enterMap("Market_Child_Field", { age: "child" });
      await game.waitFor(() => said("pedestal: the first trip through time gives").length > 0, 600).catch(dump("the pedestal's start"));
      assert.match(said("pedestal: the first trip through time gives")[0], new RegExp("gives " + expected + "$"));
      await game.frames(30);
      game.setState({ mode: "loading" });
      await game.frames(5);
      game.enterMap("Market_Adult_Field", { age: "adult" });
      await game.waitFor(() => said("pedestal: the Master Sword's pedestal gives").length > 0, 600).catch(dump("the give"));
      assert.equal(said("pedestal: the first trip through time (").length, 1, "the trip seen");
      const mine = () => game.grants.filter((x) => x.key === "pedestal:6");
      assert.deepEqual(mine().map((x) => x.item), [expected === ARROWS ? "TBox_Rupee_Blue" : expected], "granted by the seed's key");
      assert.deepEqual(mine().map((x) => x.count), [1], "one of it");
      if (expected === ARROWS) assert.deepEqual(said("swaps: banner"), ['swaps: banner "You got a blue rupee!"'], "and said as what came");
      // back and forth again: nothing more
      game.setState({ mode: "loading" });
      await game.frames(5);
      game.enterMap("Market_Child_Field", { age: "child" });
      await game.frames(60);
      game.setState({ mode: "loading" });
      await game.frames(5);
      game.enterMap("Market_Adult_Field", { age: "adult" });
      await game.frames(200);
      assert.equal(mine().length, 1, "the second trip gives nothing");
      assert.equal(said("pedestal: the first trip through time (").length, 1);
      // (the Checks page's tick runs in the mod's realm, not this test's: seen in the game run)
    },
  };
}

export default {
  "Closed door: Sage Room first trip grants the shuffled reward once": (_game, assert) => {
    const {g, io} = madeUp();
    const p = new Pedestal("41", "Item_Test", {...io, swordCount: () => 1});
    frames(p, g, CHILD, 10);
    frames(p, g, LOADING, 5);
    frames(p, g, {...ADULT, map: "SageRoom", mode: "movie"}, 30);
    assert.equal(g.gives.length, 0);
    frames(p, g, ADULT, AFTER + 1);
    assert.equal(g.gives.length, 1, "reward on the story trip itself");
    frames(p, g, CHILD, 5);
    frames(p, g, ADULT, AFTER + 1);
    assert.deepEqual(g.gives, [["Item_Test", "pedestal:41"]]);
    assert.ok(!isTrip(null, "adult", "SageRoom"));
  },

  "Unshuffled Master Sword on first trip never duplicates a story grant": (_game, assert) => {
    for (const already of [1,0]) {
      const {g,io} = madeUp();
      const p = new Pedestal("77", "Weapon_Sword_Master", {...io, swordCount: () => already});
      for (let n=0;n<2;n++) {
        frames(p,g,CHILD,5); frames(p,g,ADULT,120); p.load();
      }
      assert.equal(g.gives.length, 1 - already);
      assert.ok(g.record);
    }
  },
  "bug 573: leaving the pedestal immediately keeps the arrival, changing saves cancels it": (_game, assert) => {
    for (const reload of [true, false]) {
      const { g, io } = madeUp(false);
      let near = true, calls = 0;
      const p = new Pedestal("test", "Other", { ...io, nearSword: () => near,
        swordCount: () => 0, weapon: () => "", clearSword: () => { calls++; } });
      frames(p, g, CHILD, 5);
      frames(p, g, ADULT, 1);
      near = false;
      if (reload) p.load();
      frames(p, g, ADULT, 180);
      assert.equal(calls, reload ? 0 : 1, "remember where Link arrived only in this save");
      assert.equal(g.gives.length, reload ? 0 : 1, "no reward carried across loads");
    }
  },
  "bug 573: clear the scene sword after each settled arrival without granting anything": (_game, assert) => {
    const { g, io } = madeUp(true);
    let calls = 0;
    const p = new Pedestal("test", "Other", { ...io, nearSword: () => true,
      swordCount: () => 0, weapon: () => "", clearSword: () => { calls++; } });
    frames(p, g, CHILD, 10);
    frames(p, g, LOADING, 3);
    frames(p, g, { ...ADULT, map: CHILD.map }, 5);
    frames(p, g, { ...ADULT, mode: "movie" }, 150);
    assert.equal(calls, 0, "a gap in the scene");
    frames(p, g, ADULT, 240);
    assert.equal(calls, 1, "clear the sword the scene left on Link");
    frames(p, g, CHILD, 100);
    frames(p, g, ADULT, 240);
    assert.equal(calls, 2, "repeat trip");
    assert.equal(g.gives.length, 0);
  },
  "bug 573: with another sword of his in hand the scene's sword is looked for all the same": (_game, assert) => {
    // (no Master Sword found, Either age's swords On: worngear.ts puts the Kokiri Sword in the empty hand before this look)
    for (const [count, near, refusals, want] of [[0, true, 0, ["off", "Kokiri"]], [0, true, 3, ["off", "Kokiri"]], [1, true, 0, []], [0, false, 0, []]] as const) {
      const { g, io } = madeUp(true);
      const did: string[] = [];
      let worn = "", no: number = refusals, cleared = 0, late: string | null = null;   // (the slot's name a frame late)
      const p = new Pedestal("test", "Other", { ...io, nearSword: () => near || g.st.age === "child", swordCount: () => count, weapon: () => { const now = worn; if (late !== null) { worn = late; late = null; } return now; },
        clearSword: () => { cleared++; },
        takeOff: () => { did.push("off"); late = ""; return true; },
        putOn: (item) => { if (no-- > 0) return false; did.push(item); late = null; worn = item; return true; } });
      frames(p, g, CHILD, 10);
      frames(p, g, LOADING, 3);
      frames(p, g, ADULT, 60);
      worn = "Kokiri";
      frames(p, g, ADULT, 300);
      assert.deepEqual([did, worn, cleared], [[...want], "Kokiri", 0], `${count} ${near} ${refusals}`);
    }
  },
  "bug 573: the scene's sword named in his slot is taken off and never put back": (_game, assert) => {
    const { g, io } = madeUp(true);
    const did: string[] = [];
    const p = new Pedestal("test", "Other", { ...io, nearSword: () => true, swordCount: () => 0, weapon: () => "Weapon_Sword_Master",
      clearSword: () => { did.push("clear"); }, takeOff: () => { did.push("off"); return true; }, putOn: (item) => { did.push(item); return true; } });
    frames(p, g, CHILD, 10);
    frames(p, g, ADULT, 600);
    assert.deepEqual(did, ["off"]);
  },
  "bug 573: preserve real gear, unknown inventory, other transitions and loaded saves": (_game, assert) => {
    for (const variant of ["owned", "late", "bad", "equipped", "unknown", "away", "exit", "load", "title", "child"]) {
      const { g, io } = madeUp(true);
      let calls = 0, count = variant === "owned" ? 1 : variant === "bad" ? -1 : 0;
      const p = new Pedestal("test", "Other", { ...io, nearSword: () => variant !== "away" && !(variant === "exit" && g.st.age === "adult"),
        swordCount: () => count, weapon: () => variant === "equipped" ? "Another" : variant === "unknown" ? null : "",
        clearSword: () => { calls++; } });
      frames(p, g, CHILD, 5);
      frames(p, g, ADULT, 5);
      if (variant === "load") p.load();
      if (variant === "title") frames(p, g, { ...ADULT, mode: "title" }, 1);
      if (variant === "late") count = 1;
      frames(p, g, variant === "child" ? CHILD : ADULT, 300);
      assert.equal(calls, 0, variant);
    }
  },
  "pedestal: the Master Sword shuffled is no longer cut off": (_game, assert) => {
    assert.equal(OWNER.rando_master_sword, 1, "the owner's setting");
    assert.ok(!("rando_master_sword" in CUT_OFF), "out of CUT_OFF");
    assert.equal(cutSettings().rando_master_sword, 1);
    assert.equal(cutSettings().rando_open_door, 2, "it needs a door that opens: by the Song of Time");
  },

  "pedestal: the trip is a child turned adult in the Market's folder": (_game, assert) => {
    assert.ok(isTrip("child", "adult", "Market_Adult_TimeTemple"));
    assert.ok(!isTrip("adult", "child", "Market_Child_TimeTemple"), "back to a child");
    assert.ok(!isTrip(null, "adult", "Market_Adult_TimeTemple"), "a save loaded as an adult");
    assert.ok(!isTrip("child", "adult", "HyruleField_Adult"), "elsewhere (Longshot's Switch age away from the temple)");
    assert.ok(!isTrip("child", "adult", null));
    assert.equal(pedestalItem("Item_Sword_Master"), "Weapon_Sword_Master", "the pool's name of the sword, as the pouch takes it");
    assert.equal(pedestalItem("Item_HeldOcarina_Time"), "Item_Ocarina_Time");
    assert.equal(pedestalItem("Item_Hookshot"), "Item_Hookshot");
  },

  "pedestal: the first trip gives the item once, after the trip's load and AFTER frames in play": (_game, assert) => {
    const { g, io } = madeUp();
    const p = new Pedestal("41", "Item_Test", io);
    frames(p, g, CHILD, 10);
    frames(p, g, LOADING, 20);
    frames(p, g, { ...ADULT, mode: "paused" }, 100);
    assert.equal(g.gives.length, 0, "not while out of play");
    frames(p, g, ADULT, AFTER - 1);
    assert.equal(g.gives.length, 0, "not before AFTER frames in play");
    frames(p, g, ADULT, 1);
    assert.deepEqual(g.gives, [["Item_Test", "pedestal:41"]], "given, by the seed's key");
    assert.ok(g.record && p.given, "the save's record kept");
    // back to a child and adult again: no second give
    frames(p, g, LOADING, 5);
    frames(p, g, CHILD, 60);
    frames(p, g, LOADING, 5);
    frames(p, g, ADULT, 200);
    assert.equal(g.gives.length, 1, "the second trip gives nothing");
    // a save with the record loaded: nothing
    p.load();
    frames(p, g, CHILD, 10);
    frames(p, g, ADULT, 200);
    assert.equal(g.gives.length, 1, "a save with the record: nothing");
  },

  "pedestal: a save loaded as an adult, or with the record, is no trip; one without it asks again by the same key": (_game, assert) => {
    const { g, io } = madeUp();
    const p = new Pedestal("7", "Item_Test", io);
    frames(p, g, ADULT, 200);
    assert.equal(g.gives.length, 0, "already an adult at the start: no trip");
    const kept = madeUp(true);
    const q = new Pedestal("7", "Item_Test", kept.io);
    frames(q, kept.g, CHILD, 5);
    frames(q, kept.g, ADULT, 200);
    assert.equal(kept.g.gives.length, 0, "the record says given");
    // (a save whose record was lost: the trip asks again, with the same key, which Longshot grants once)
    const { g: g2, io: io2 } = madeUp();
    const r = new Pedestal("7", "Item_Test", io2);
    frames(r, g2, CHILD, 5); frames(r, g2, ADULT, AFTER);
    g2.record = false; r.load();
    frames(r, g2, CHILD, 5); frames(r, g2, ADULT, AFTER);
    assert.deepEqual(g2.gives.map(([, k]) => k), ["pedestal:7", "pedestal:7"], "the same key both times");
  },

  "pedestal: the plan keeps the pedestal's item through its parts": (_game, assert) => {
    const pb = new PlanBuilder(9, "stamp", "test");
    pb.fp = FP;
    pb.pd = "Item_Sword_Master";
    const back = fromParts(toParts(pb.build()));
    assert.equal(back?.pd, "Item_Sword_Master");
    const none = fromParts(toParts(new PlanBuilder(9, "stamp", "test").build()));
    assert.equal(none?.pd, undefined, "no pedestal: no field");
    assert.ok(PARTS > 0);
  },

  "pedestal: the Checks page ticks the pedestal by the record alone": (_game, assert) => {
    const c = { area: "Temple of Time", name: "The Master Sword's pedestal: the first trip through time", id: giftHash(PEDESTAL_GIFT),
      folder: "Market", ages: "C", at: [], face: [], rule: "", pedestal: "Item_Test" };
    assert.equal(isDone(c), false, "no pedestal started: not done");
  },

  ...tripTests,

  "pedestal: the real seed maker (this PC's local data) puts the sword in the shuffle and the pedestal's item in the result": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      const s = cutSettings();
      const gifts = giftsFor(s).map((g) => ({ key: g.key, item: g.item }));
      for (const seed of [11, 31, 5]) {
        const r = pipelineSeed({ seed, settings: s, placement: NEW_PLACEMENT, chests: [], gifts }, { world, tables, placement: 65, rules: rules65 } as unknown as LocalData);
        assert.ok(!("slow" in r), "made");
        const res = r as Exclude<typeof r, { slow: unknown }>;
        assert.match(res.notes.find((n) => n.startsWith("stamp: ")) ?? "", / master sword 2/, "the stamp says the sword is shuffled");
        const ped = res.pedestal;
        assert.ok(ped, `seed ${seed}: the pedestal's item`);
        // (any item, placement 81: a song, Magic and a rupee are granted by name as a pick-up's are)
        assert.ok(/^(Item_|Weapon_|TBox_|Tbox_|Obj_)/.test(ped!), `${ped}: what the pouch takes by name`);
        assert.equal(new Map(res.gives).get(giftHash(PEDESTAL_GIFT)), ped, "the gives' own");
        assert.ok(!res.notes.some((n) => n.includes(giftHash(PEDESTAL_GIFT))), "not a give the mod has no place for");
        const sword = res.gives.filter(([, i]) => i === "Item_Sword_Master" || i === "Weapon_Sword_Master").map(([h]) => h);
        // Skulltula drops have a separate delivery path. One check may appear in several map files.
        const tokens = new Set((res.drops?.skulls ?? []).filter(([, , item]) =>
          item === "Item_Sword_Master" || item === "Weapon_Sword_Master").map(([, h]) => h));
        sword.push(...tokens);
        // because: the castle's tower and the hot rooms (2026-12-24) put seed 5's sword where a Piece of Heart lies, which
        // is handed over as a swap.
        sword.push(...(res.drops?.swaps ?? []).filter(([, , item]) => /_Sword_Master$/.test(item)).map(([h]) => h));
        assert.equal(sword.length, 1, `seed ${seed}: the Master Sword at one spot`);
        const where = sword[0] === giftHash(PEDESTAL_GIFT) ? "the pedestal" : (res.chests ?? []).some(([, h]) => h === sword[0]) ? "a chest"
          : (res.gifts ?? []).some(([k]) => giftHash(k) === sword[0]) ? "a gift" : "elsewhere";
        assert.ok(!(res.start ?? []).some(([n]) => /Sword_Master/.test(n)), "not a starting item");
        const page = readChecks(res.page as never).filter((c) => c.pedestal);
        assert.equal(page.length, 1, "the Checks page has the pedestal");
        assert.equal(page[0].pedestal, pedestalItem(ped!), "the page's item is the plan's, as the pouch takes it");
        log.info(`[measure] seed ${seed}: the pedestal holds ${ped}; the Master Sword in ${where} (${sword[0]})`);
      }
    },
  },

  "Closed Door: only move the blocking Sheik after the adult meeting": {
    fake: true, run: async (_game, assert) => {
      const st = { mode: "play", map: "Market_Adult", age: "adult", loading: false };
      const here = { x: 136.88, y: 106.12, z: -34 };
      const aside = { x: 136.87, y: 105.58, z: -29 };
      const moves: typeof here[] = [];
      const actor = { setPosition(p: typeof here) { moves.push(p); return true; } };
      const sheik = { file: "Npc_Hylia_Sheik_Adult", position: here, actor };
      const nearby = () => [sheik];
      const done = () => "Complete";
      for (const change of [{loading:true}, {age:"child"}, {map:"Market_Child"}, {mode:"event"}])
        clearPedestal({...st, ...change}, done, nearby);
      clearPedestal(st, () => "Step06", nearby);
      clearPedestal(st, done, () => [{...sheik, file:"other"}, {...sheik, position:aside}]);
      assert.equal(moves.length, 0);
      clearPedestal(st, done, nearby);
      assert.deepEqual(moves, [aside]);
    },
  },
} satisfies Tests;
