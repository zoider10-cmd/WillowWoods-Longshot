// Bug 631: a Business Scrub whose item is a shield could leave the game waiting for ever after the sale. The get scene
// every scrub's sale ends in (Dm_SY_GetInEvent, its entry GetInEvent_NotTurn_2DShop) puts a shield in the bag, asks once
// for a worn Hylian Shield, once for a worn "Item_Shield_Mirror" (a name no worn shield has: the worn one is
// Weapon_Shield_Mirror), and then waits, a frame at a time and for ever, for a worn Deku Shield.
// Here that part of the scene is walked as the game would walk it, with what the content module declares laid over it:
// for every shield, age and worn shield, it ends. The steps are made up under the names the real scene has (read there:
// no file of the game's is kept here); the real flow and the time on screen are the game run's to show.
import type { FakeGame, Tests } from "longshot/testing";
import type { Flow, FlowEvent } from "../src/evflread.ts";
import { FP } from "../src/fp.ts";
import { PARTS, PlanBuilder, toParts, type Plan } from "../src/plan.ts";
import { RACE_ON, modWord } from "../src/race.ts";
import { MOD_ID } from "../src/fixed.ts";
import { SHIELD_DECLARATIONS, shieldMissing } from "../src/scrubshield.ts";
import { countedAsDeclared } from "./served.ts";

const SCENE = "Event/EventFlow/Dm_SY_GetInEvent.bfevfl.zs", SALE = "GetInEvent_NotTurn_2DShop", SHIELD = "DekuShield_GetAndEquipCheck", POSE = "GetInEvent_Animation";
const ev = (name: string, o: Partial<FlowEvent> = {}): FlowEvent => ({ name, kind: 0, actor: null, does: null, params: null, next: null, cases: new Map(), odd: [], ...o });
const worn = (name: string, ArmorName: string, no: string): FlowEvent =>
  ev(name, { kind: 1, actor: "Player_Event", does: "EventQueryPlayerIsEquipWeapon", params: { WeaponSlot: 4, ArmorName }, cases: new Map([[1, no]]) });
const wait = (name: string, Frames: number, next: string | null): FlowEvent =>
  ev(name, { actor: "EventSystemActor", does: "EventWait", params: { IsWaitEnd: true, Frames }, next });
const pose = (name: string, small: string, big: string): FlowEvent =>
  ev(name, { kind: 1, actor: "PouchSystemActor", does: "EventQueryPouchContentGetType", cases: new Map([[0, small], [1, big], [2, big], [3, big]]) });
const add = (name: string, next: string): FlowEvent => ev(name, { actor: "PouchSystemActor", does: "EventTriggerAddOrRemovePouchContent", next });
const kind = (name: string, cases: [number, string][]): FlowEvent =>
  ev(name, { kind: 1, actor: "PouchSystemActor", does: "EventQueryCheckPouchContentCategory", cases: new Map(cases) });

/** the sale's scene from the payment on, as the game has it (the steps between that only show the item left out) */
const scene = (): Flow => {
  const events = [
    ev("Event193", { actor: "PouchSystemActor", does: "EventTriggerAddGameDataIntToRupee", next: "Event302" }),
    // (the pose with the item held up, by Link's age and the item's kind of get: in the game a subflow's, side by side
    //  with the camera's; a shield is a big get)
    ev("Event302", { kind: 4, subflow: "", entry: POSE, next: "Event394" }),
    ev("Event278", { kind: 1, actor: "Player_Event", does: "EventQueryPlayerIsChild", cases: new Map([[0, "Event277"], [1, "Event279"]]) }),
    pose("Event277", "Event41", "Event40"), pose("Event279", "Event33", "Event28"),
    ...["Event41", "Event40", "Event33", "Event28"].map((name) => wait(name, 40, null)),
    kind("Event394", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => [k, k === 3 ? "Event443" : "Event430"])),
    add("Event430", "Event160"),
    ev("Event443", { kind: 4, subflow: "", entry: SHIELD, next: "Event153" }),
    ev("Event160", { actor: "UISystemActor", does: "EventWaitStableNumDisplay", next: "Event153" }),   // (a shield passes it by)
    ev("Event153", { kind: 4, subflow: "ActionGuide", entry: "ActionGuide", next: "Event421" }),
    ev("Event421", { actor: "Player_Event", does: "EventTriggerEquipmentUserRequestChangeState", params: { DynamicEquipmentSlot: 4, EquipmentState: 2 }, next: "Event166" }),
    ev("Event166", { actor: "GameSystemActor", does: "EventTriggerRequestAutoSave", next: "Event198" }),
    wait("Event198", 30, null),
    kind("Event444", [[3, "Event442"]]),
    add("Event442", "Event514"),
    worn("Event514", "Weapon_Shield_Hylian", "Event537"),
    worn("Event537", "Item_Shield_Mirror", "Event509"),
    worn("Event509", "Weapon_Shield_Deku", "Event513"),
    wait("Event513", 1, "Event509"),
  ];
  return { events, byName: new Map(events.map((e) => [e.name, e])), entries: new Map([[SALE, "Event193"], [SHIELD, "Event444"], [POSE, "Event278"]]) };
};

interface FlowOp { op: string; id: string; actor?: string; action?: string; params?: FlowEvent["params"]; next?: string; before?: string; then?: string; flag?: string }
interface Patch { target?: string; flow?: FlowOp[] }

/** Whether `from` comes to a link to `to`: Longshot refuses a check put before `to` that would. */
function comesTo(events: readonly FlowEvent[], from: string, to: string): boolean {
  const seen = new Set<string>(), todo = [from];
  while (todo.length) {
    const at = todo.pop()!;
    if (seen.has(at)) continue;
    seen.add(at);
    const e = events.find((x) => x.name === at)!;
    for (const n of [e.next, ...e.cases.values()]) { if (n === to) return true; if (n) todo.push(n); }
  }
  return false;
}
/** `f` with ops as Longshot applies them, in order; one it would leave out fails the test. */
function patched(f: Flow, ops: readonly FlowOp[]): Flow {
  const events = f.events.map((e) => ({ ...e, cases: new Map(e.cases) })), entries = new Map(f.entries);
  const known = (n: string | undefined, of: string): string => {
    const at = [`${MOD_ID}.${n}`, n].find((x) => events.some((e) => e.name === x));
    if (!at) throw new Error(`${of}: the scene has no step ${n}`);
    return at;
  };
  for (const op of ops) {
    const own = `${MOD_ID}.${op.id}`;
    if (op.op === "action") {
      events.push({ ...ev(own, { actor: op.actor!, does: op.action!, params: op.params ?? {}, next: op.next === undefined ? null : known(op.next, op.id) }), cases: new Map() });
    } else if (op.op === "branch") {
      const before = known(op.before, op.id), then = known(op.then, op.id);
      if (then !== before && comesTo(events, then, before)) throw new Error(`${op.id} would route to itself: Longshot leaves it out`);
      for (const e of events) {
        if (e.next === before) e.next = own;
        for (const [c, to] of e.cases) if (to === before) e.cases.set(c, own);
      }
      for (const [name, first] of entries) if (first === before) entries.set(name, own);
      events.push({ ...ev(own, { kind: 1, does: "EventQueryIsGameDataBool", params: { GameDataName: op.flag! } }), cases: new Map([[0, then], [1, before]]) });
    } else throw new Error(`an op of a kind not walked here: ${op.op}`);
  }
  return { events, byName: new Map(events.map((e) => [e.name, e])), entries };
}

const DEKU = "Weapon_Shield_Deku", HYLIAN = "Weapon_Shield_Hylian", MIRROR = "Weapon_Shield_Mirror";
/** who may wear which (the game's pouch table) */
const WEARS: Record<string, readonly string[]> = { child: [DEKU, HYLIAN], adult: [HYLIAN, MIRROR] };
interface Link { age: "child" | "adult"; worn: string | null }
interface Walk { ends: boolean; frames: number; worn: string | null; drawn: string | null; bag: number; paid: number; saved: number; steps: string[] }
const LIMIT = 30 * 60;   // (a minute: a scene still going then waits for ever)

/** The sale walked: an item of `category` (3: `shield`, the name it is worn by). The game puts a first shield on by itself
 *  when Link's age may use it and none is worn, on his arm `late` frames after the bag has it. (RaceOn, the
 *  one flag asked, is always set.) `drawn`: what he wore as the scene went on to
 *  the shield's own step (Event421). */
function sale(f: Flow, link: Link, category: number, shield: string | null, late: number): Walk {
  const w: Walk = { ends: false, frames: 0, worn: link.worn, drawn: null, bag: 0, paid: 0, saved: 0, steps: [] };
  let on = -1;
  const back: (string | null)[] = [];
  let at: string | null = f.entries.get(SALE)!;
  for (let n = 0; w.frames < LIMIT && n < 10 * LIMIT; n++) {
    while (at === null && back.length) at = back.pop()!;
    if (at === null) { w.ends = true; return w; }
    const e: FlowEvent = f.byName.get(at)!;
    w.steps.push(at);
    if (on >= 0 && w.frames >= on) { w.worn = shield; on = -1; }
    if (e.kind === 4 && e.subflow) { at = e.next; continue; }   // (another flow's part)
    if (e.kind === 4) { back.push(e.next); at = f.entries.get(e.entry!)!; continue; }
    if (e.kind === 1) {
      const answer: number = e.does === "EventQueryCheckPouchContentCategory" ? category
        : e.does === "EventQueryPlayerIsChild" ? (link.age === "child" ? 0 : 1)
        : e.does === "EventQueryPouchContentGetType" ? (shield ? 2 : 0)
        : e.does === "EventQueryIsGameDataBool" ? (e.params!.GameDataName === `:${RACE_ON}` ? 0 : 1)
        : e.params!.ArmorName === w.worn ? 0 : 1;
      at = e.cases.get(answer) ?? null;
      continue;
    }
    if (e.does === "EventWait") w.frames += Number(e.params!.Frames);
    else if (e.does === "EventTriggerAddOrRemovePouchContent") { w.bag++; if (shield && w.worn === null && WEARS[link.age].includes(shield)) on = w.frames + late; }
    else if (e.does === "EventTriggerAddGameDataIntToRupee") w.paid++;
    else if (e.does === "EventTriggerRequestAutoSave") w.saved++;
    else if (e.does === "EventTriggerEquipmentUserRequestChangeState") w.drawn = w.worn;
    at = e.next;
  }
  return w;
}

const LINKS: Link[] = [
  { age: "child", worn: null }, { age: "child", worn: DEKU }, { age: "child", worn: HYLIAN },
  { age: "adult", worn: null }, { age: "adult", worn: HYLIAN }, { age: "adult", worn: MIRROR },
];
const SHIELDS = [DEKU, HYLIAN, MIRROR];
const bare = (songs?: Record<string, string>): Plan => {
  const b = new PlanBuilder(101, "st", "mk");
  b.fp = FP;
  return { ...b.build(), ...(songs ? { songs } : {}) } as Plan;
};
/** seeds whose scrubs sell each shield (Scrubs on), and one with the game's own scrubs alone (Scrubs off) */
const SEEDS: [string, Plan][] = [["Scrubs on, a Deku Shield", bare({ scrub_nuts: "TBox_Shield_Deku" })],
  ["Scrubs on, a Hylian Shield", bare({ scrub_heart_field: "TBox_Shield_Hylian", scrub_nuts: "TBox_Shield_Deku" })],
  ["Scrubs on, a Mirror Shield", bare({ scrub_sticks: "Item_Shield_Mirror" })], ["Scrubs off", bare()]];
/** The wait given to a shield that is still to come on, in frames; and when it does (the last: never) */
const GIVEN = 60, LATE = [0, 1, 2, 10, 29, 30, 31, 45, 59, 60, 61, 90, 200, 1e9];

const started = new WeakSet<FakeGame>();
async function declared(game: FakeGame, plan: Plan): Promise<[string, Patch][]> {
  // (the content module runs at every start after the game's first: test/scenecuts.test.ts)
  if (!started.has(game)) { game.setSetting("seed", 101); await game.start(); started.add(game); }
  const parts = toParts(plan);
  game.fresh();
  for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]);
  await game.frames(1);
  if (game.content?.error) throw new Error(`the content module failed: ${game.content.error}`);
  if (!game.logs.some((l) => l.text.startsWith("content: seed 101"))) throw new Error("the content module declared no seed: " + game.logs.map((l) => l.text).filter((t) => /content/.test(t)).join(" // "));
  return Object.entries(game.content?.outputs ?? {}).filter((o): o is [string, Patch] => typeof o[1] === "object");
}
/** the scene with every patch of ours that names a step of this part of it */
function served(outs: [string, Patch][]): Flow {
  const names = new Set(scene().events.map((e) => e.name));
  return outs.filter(([, p]) => p.target === SCENE && p.flow?.some((op) => names.has(op.before ?? "")))
    .reduce((f, [, p]) => patched(f, p.flow!), scene());
}

export default {
  "scrub shields: the game's own scene waits for ever for any shield bought by an adult who wears none or the Mirror Shield": (_game, assert) => {
    // (what the walk below must tell apart; true of the game's scene whatever this mod declares)
    const locks = (link: Link, shield: string, late = 2): boolean => !sale(scene(), link, 3, shield, late).ends;
    assert.deepEqual(LINKS.map((l) => SHIELDS.map((s) => locks(l, s))), [
      [false, true, true], [false, false, false], [false, false, false],
      [true, true, true], [false, false, false], [true, true, true],
    ]);
    assert.equal(sale(scene(), { age: "child", worn: null }, 3, DEKU, 2).worn, DEKU);
    assert.equal(sale(scene(), { age: "adult", worn: null }, 0, null, 2).ends, true, "an item that is no shield never comes to the wait");
  },

  "scrub shields: every shield, for either age and whatever Link wears, the sale's scene ends (Scrubs on and off)": {
    fake: true, run: async (game, assert) => {
      const never: string[] = [];
      for (const [name, plan] of SEEDS) {
        const f = served(await declared(game, plan));
        for (const link of LINKS) for (const shield of SHIELDS) for (const late of LATE) {
          const w = sale(f, link, 3, shield, late);
          const what = `${name}: ${link.age}, wearing ${link.worn ?? "none"}, buys ${shield} (on his arm after ${late} frames)`;
          if (!w.ends) { never.push(what); continue; }
          assert.deepEqual([w.bag, w.paid, w.saved], [1, 1, 1], `${what}: in the bag, paid and saved once`);
          assert.ok(w.frames <= 40 + GIVEN + 30, `${what}: ${w.frames} frames`);
          if (late <= GIVEN) assert.equal(w.drawn, link.worn ?? (WEARS[link.age].includes(shield) ? shield : null), `${what}: a first shield is on his arm when the scene goes on`);
        }
      }
      assert.equal(never.length, 0, `${never.length} sales whose scene never ends: ${never.join("; ")}`);
    },
  },

  "scrub shields: a child's first Deku Shield is on his arm when the scene goes on, if it is within two seconds, and the scene goes on in any case": {
    fake: true, run: async (game, assert) => {
      const link: Link = { age: "child", worn: null };
      for (const [name, plan] of SEEDS) {
        const f = served(await declared(game, plan));
        for (const late of LATE) {
          const w = sale(f, link, 3, DEKU, late);
          assert.deepEqual([w.ends, w.drawn], [true, late <= GIVEN ? DEKU : null], `${name}: on his arm after ${late} frames`);
        }
      }
      assert.equal(sale(scene(), link, 3, DEKU, 1e9).ends, false, "the game's own scene waits for ever for one that never comes on");
    },
  },

  "scrub shields: the patch is read back from the served scene, and a scene without it, or with a part of it, is said": {
    fake: true, run: async (game, assert) => {
      for (const [seed, plan] of SEEDS) {
      const f = served(await declared(game, plan));
      // (the flag by its name in the game, as a served flow has it)
      const named = (g: Flow): Flow => { const events = g.events.map((e) => (String(e.params?.GameDataName ?? "").startsWith(":")
        ? { ...e, params: { ...e.params, GameDataName: `${modWord(MOD_ID)}.${String(e.params!.GameDataName).slice(1)}` } } : e));
        return { ...g, events, byName: new Map(events.map((e) => [e.name, e])) }; };
      assert.deepEqual(shieldMissing(named(f), MOD_ID), [], seed);
      const own = f.events.filter((e) => e.name.startsWith(MOD_ID + "."));
      assert.equal(shieldMissing(scene(), MOD_ID).length, own.length, `${seed}: the game's own scene: every step of ours missing`);
      for (const gone of own) {
        const events = named(f).events.filter((e) => e.name !== gone.name);
        assert.deepEqual(shieldMissing({ ...f, events, byName: new Map(events.map((e) => [e.name, e])) }, MOD_ID), [gone.name.slice(MOD_ID.length + 1)], seed);
      }
      }
    },
  },

  "scrub shields: a sale that never waited is the game's own, step for step": {
    fake: true, run: async (game, assert) => {
      for (const [name, plan] of SEEDS) {
        const f = served(await declared(game, plan));
        for (const link of LINKS) {
          for (let k = 0; k < 12; k++) if (k !== 3) assert.deepEqual(sale(f, link, k, null, 0), sale(scene(), link, k, null, 0), `${name}: an item of kind ${k}`);
          if (link.worn === HYLIAN || link.worn === DEKU)
            for (const s of SHIELDS) assert.deepEqual(sale(f, link, 3, s, 0), sale(scene(), link, 3, s, 0), `${name}: ${link.worn} worn, ${s} bought`);
        }
      }
    },
  },

  "scrub shields: one patch, counted, for every seed, after every other patch (none of their file names moves)": {
    fake: true, run: async (game, assert) => {
      for (const [name, plan] of SEEDS) {
        const outs = await declared(game, plan);
        countedAsDeclared(game, assert);
        const ours = outs.filter(([, p]) => p.target === SCENE && p.flow?.some((op) => op.id.startsWith("Shield")));
        assert.equal(ours.length, 1, `${name}: one patch`);
        assert.equal(SHIELD_DECLARATIONS, 1, "and nothing beside it");
        // (the child's Bow place and the voiced scenes' alone come after it, each a patch of a file of its own: bowplace.test.ts)
        const last = outs.filter(([, p]) => !p.target?.includes("ActorHolderParam/Player_Child.") && !p.target?.endsWith("/Meet_DekuTree.bfevfl.zs"));
        assert.equal(last.length, outs.length - 2, `${name}: two after it`);
        const number = (path: string): number => Number(/^patches\/patch-(\d+)\.json$/.exec(path)?.[1] ?? -1);
        assert.equal(number(ours[0][0]), Math.max(...last.map(([path]) => number(path))), `${name}: ${ours[0][0]} is the last`);
        assert.ok(number(ours[0][0]) >= 0, ours[0][0]);
      }
    },
  },

  "scrub shields: with no seed the game's scene is the game's own": {
    fake: true, run: async (game, assert) => {
      await game.start();
      game.fresh();
      for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, k ? "" : "none");
      await game.frames(1);
      assert.ok(game.logs.some((l) => l.text === "content: no seed yet"), game.logs.map((l) => l.text).filter((t) => /content/.test(t)).join(" // "));
      // (the table rows served without a seed name the scene in their lists of flow files, and change nothing of it)
      const outs = game.content?.outputs ?? {};
      assert.equal(JSON.stringify(outs, (key, value) => key === "rows" ? undefined : value).includes("Dm_SY_GetInEvent"), false);
    },
  },
} satisfies Tests;
