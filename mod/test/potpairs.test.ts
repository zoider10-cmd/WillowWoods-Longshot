// Pot shuffle's colour (src/potpairs.ts, potpairsplay.ts): a full pot is a blue copy of the game's, and an emptied one's
// place has the game's own pot from the next visit on, by a flag of ours that both name. No other pot is ever blue. Above all: no pot
// that may hold its item is ever hidden, whatever is refused, not known or loaded. The game's own files:
// mod/tools/test_pot_pairs.py. Ids and maps here are made up.

import type { Assert, FakeGame, Tests } from "longshot/testing";
import { Byml } from "../src/fixcheck.ts";
import { FP } from "../src/fp.ts";
import { FIRST_STICK_POTS } from "../src/pots.ts";
import FIXES_TYPED from "../data/fixes_typed.json" with { type: "json" };
import { PAIR_ROWS, PAIR_ROW_MOST, STOOD_KEY, declarePairs, designOf, filePatch, pairFlag, pairsHeld, pairsNote, pairsOf, pairsState, placeOf, placesOf, potsIn, readPairs, twinOf,
  type PotFile, type Pairs } from "../src/potpairs.ts";
import { PARTS, fromParts, toParts } from "../src/plan.ts";
import log from "longshot/log";
import { FLAG_FILE, MAP_A, MAP_B, launcherPreset, plan, setUp } from "./main.test.ts";
import { refWorld } from "./worldref.ts";
import { arr, bool, dict, int, leByml, str, u32v, u64, vec3, type Node } from "./lebyml.ts";
import { H, inPlay } from "./pots.test.ts";

const step = async (): Promise<void> => {};
const P1 = "a000000000000010", P2 = "a000000000000020", P3 = "a000000000000030", OTHER = "a000000000000040";
const HERE = `Banc/Made/${MAP_B}_Static.bcett.byml.zs`, THERE = `Banc/Made/${MAP_A}_Static.bcett.byml.zs`;
const LIST = "GameData/GameDataList.Product.110.byml.zs";

const thing = (id: string, actor: string, more: Record<string, Node> = {}, at: readonly number[] = [1, 2, 3]): Node =>
  dict({ Gyaml: str(actor), Hash: u64(id), Phive: dict({ Placement: dict({ ID: u64(id) }) }), SRTHash: u32v(7), Translate: vec3(at), ...more });
const presence = (id: string, off: boolean, lazy = false): Node => dict({ FlagName: str(pairFlag(id)), IsCheckLazy: bool(lazy), IsNegation: bool(off) });
const link = (to: string): Node => arr(dict({ Dst: u64(to), Gyaml: str("Reference"), Name: str("Reference") }));
const made = (actors: Node[], logic: readonly string[] = []): ArrayBuffer => {
  const b = leByml(dict({ Actors: arr(...actors), AiGroups: arr(dict({ References: arr(...logic.map((id) => dict({ InstanceName: str("x"), Reference: u64(id) }))) })) }));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
/** A pot and its twin as Longshot should serve them. */
const pair = (id: string, actor = "Obj_Pot_A_01"): Node[] => [thing(id, `Zed_M_BluePot${designOf(actor)}`, { Presence: presence(id, true) }), thing(twinOf(id), actor, { Presence: presence(id, false) })];
const file = (spots: Partial<PotFile["spots"][number]>[], name = HERE, gone: number[] = []): PotFile =>
  ({ file: name, gone, spots: spots.map((s, k) => ({ id: "00000010", at: k, room: null, design: 1, pair: true, ...s })) });
const spot = (id: string, at: number, more: Partial<PotFile["spots"][number]> = {}) => ({ id: id.slice(8), at, ...more });

type Ops = { op: string; path: string; from?: string; value?: unknown; set?: Record<string, unknown> }[];
const seeds = (...ids: string[]): Map<string, string> => new Map(ids.map((id) => [id.slice(8), id]));
const BLUE = new Map(Array.from({ length: 8 }, (_, k) => [k + 1, `Zed_M_BluePot${k + 1}`]));
/** What declarePairs asks for, `refuse` thrown at. */
function asked(p: Pairs, ids: readonly string[], refuse: (what: string) => boolean = () => false, first = 0, removing: readonly number[] = []) {
  const got: string[] = [], patches: { target: string; ops?: Ops; flags?: { name: string; kind: string; reset: number }[] }[] = [];
  const no = (what: string): void => { got.push(what); if (refuse(what)) throw new Error(`no ${what}`); };
  const r = declarePairs(p, ids, {
    patch: (d) => { no(`patch ${d.target}`); patches.push(d as never); },
    actor: (d) => { no(`actor ${(d as { id: string }).id}`); return `Zed_M_${(d as { id: string }).id}`; },
    next: () => first + patches.length, removing: () => removing });
  return { ...r, got, patches };
}

/** The served maps and the note of a seed with P1 and P2 in MAP_B's file and P3 in MAP_A's, for inPlay. */
const PAIRS: Pairs = { list: FLAG_FILE, files: [file([spot(P1, 0), spot(P2, 1)]), file([spot(P3, 0)], THERE)] };
const ready = (own: () => ArrayBuffer = () => made([...pair(P1), ...pair(P2)]), flags: readonly string[] = [P1, P2, P3], again = false) => (game: FakeGame): void => {
  pairsNote(FP, { ...PAIRS, ...(again ? { again: true } : {}) })!.forEach((t, k) => game.setSetting(PAIR_ROWS[k], t));
  game.romfs.add(HERE, new Uint8Array(own()));
  game.romfs.add(THERE, new Uint8Array(made(pair(P3))));
  for (const id of flags) game.setFlag(pairFlag(id), 0, { kind: "bool" });
};
const NUTS = [P1, P2, P3].map((id) => [id, "TBox_DekuNutBundle"] as [string, string]);
const lines = (game: FakeGame): string[] => game.logs.map((l) => l.text).filter((t) => t.startsWith("pots' colour: "));
const checked = async (game: FakeGame): Promise<void> => { await game.waitFor(() => lines(game).some((t) => /plain once emptied|stays blue/.test(t)), 1200); await game.frames(25); };
const on = (game: FakeGame): string => [P1, P2, P3].map((id) => game.flag(pairFlag(id)) ?? "-").join("");
const take = async (game: FakeGame, id: string, map: string): Promise<void> => { game.checkPlace(id, { map, resets: true }); await game.frames(25); };
const said = (game: FakeGame, assert: Assert, what: RegExp): void => assert.ok(lines(game).some((t) => what.test(t)), `${what} in ${lines(game).join(" | ")}`);

export default {
  "pot colour: a map's pots: which may have a twin, their numbers, rooms and designs": async (_game, assert) => {
    const room = (n: number): Node => dict({ DefaultDungeonRoomIndex: int(n) });
    const b = new Byml(made([
      thing("00000000000000c1", "SupplyItemResetSystemActor", { Links: link(P1) }), thing(P1, "Obj_Pot_A_01", { Dynamic: room(0) }), thing(P2, "Obj_Pot_A_08", { Dynamic: room(63) }),
      thing(P3, "Obj_Pot_A_02_Respawn"), thing(OTHER, "Obj_Pot_A_03"), thing("a000000000000050", "Obj_Pot_A_04", { Presence: presence("0000000000000001", true) }),
      thing("a000000000000060", "Obj_Pot_A_05"), thing("00000000000000c2", "Obj_RedIce_A_01", { Links: link("a000000000000060") }), thing("a000000000000070", "Obj_Pot_A_06", { Links: link("00000000000000c3") }),
      thing("00000000000000c3", "Obj_Crate_A_01")], [OTHER]));
    const f = await potsIn(b, HERE, new Set(["00000000000000c3"]), step);
    assert.deepEqual(f, { file: HERE, gone: [9], spots: [
      { id: "00000010", at: 1, room: 0, design: 1, pair: true }, { id: "00000020", at: 2, room: 63, design: 8, pair: true },
      { id: "00000040", at: 4, room: null, design: 3, pair: false }, { id: "00000050", at: 5, room: null, design: 4, pair: false },
      { id: "00000060", at: 6, room: null, design: 5, pair: false }, { id: "00000070", at: 8, room: null, design: 6, pair: false }] },
    "the supplies' clock ties none; the map's logic, the red ice, a link or a condition of its own does");
    assert.equal(await potsIn(b, HERE, new Set(["00000000000000c4"]), step), null, "a thing the fixes take out is out already: its numbers are not the ones to name");
    // (as a seed in force has the file: the things its fixes take out are gone, and where they stood was kept when the maps were read)
    const whole = [thing("00000000000000c1", "Obj_Crate_A_01"), thing(P1, "Obj_Pot_A_01"), thing("00000000000000c2", "Obj_Crate_A_01"), thing("00000000000000c3", "Obj_Crate_A_01"), thing(P2, "Obj_Pot_A_02")];
    const out = new Set(["00000000000000c1", "00000000000000c2", "00000000000000c3"]), all = new Byml(made(whole)), cut = new Byml(made([whole[1], whole[4]]));
    const stood = placesOf(all, out);
    assert.deepEqual(stood, { "00000000000000c1": 0, "00000000000000c2": 2, "00000000000000c3": 3 });
    assert.deepEqual(await potsIn(cut, HERE, out, step, stood), await potsIn(all, HERE, out, step));
    assert.equal(await potsIn(cut, HERE, out, step, { "00000000000000c1": 0 }), null, "one of them not known: the file is left out");
    assert.equal(await potsIn(new Byml(made(whole.slice(1))), HERE, out, step, stood), null, "some out and some not");
    assert.deepEqual(["Obj_Pot_A_01", "Obj_Pot_A_09", "Obj_Pot_A_01_Dream", null].map(designOf), [1, 0, 0, 0]);
    assert.deepEqual([HERE, "KakarikoVillage_Adult_Alternative", "Banc/K/KakarikoVillage_Adult_Alternative_Dynamic.bcett.byml.zs"].map(placeOf), [MAP_B, "KakarikoVillage_Adult", "KakarikoVillage_Adult"]);
  },

  "pot colour: the note: the same pots back from its rows, and nothing from another version's, a cut or a changed one": (_game, assert) => {
    const p: Pairs = { list: LIST, files: [file([spot(P1, 4108, { room: 63, design: 8 }), spot(P2, 0, { room: 0, pair: false, design: 3 })], HERE, [2, 4000]), file([spot(P3, 1)], THERE)] };
    const rows = pairsNote("fp", p)!;
    assert.deepEqual(readPairs("fp", rows), { pairs: p });
    assert.deepEqual(readPairs("fp", pairsNote("fp", { ...p, again: true })!), { pairs: { ...p, again: true } });
    for (const bad of [readPairs("other", rows), readPairs("fp", [rows[0].slice(0, -1)]), readPairs("fp", [rows[0].slice(0, -1) + "2"]), readPairs("fp", [rows[0].replace(";", "")]), readPairs("fp", ["", undefined]), readPairs("fp", [])]) assert.equal(bad, null);
    assert.deepEqual([readPairs("fp", pairsState("fp", "recount")), readPairs("fp", pairsState("fp", "stopped"))], [{ state: "recount" }, { state: "stopped" }]);
    const many = (n: number): Pairs => ({ list: LIST, files: [file(Array.from({ length: n }, (_, k) => spot(H(k), k)))] });
    assert.ok(pairsNote("fp", many(900))!.every((t) => t.length <= PAIR_ROW_MOST));
    assert.deepEqual(readPairs("fp", pairsNote("fp", many(900))!), { pairs: many(900) });
    assert.equal(pairsNote("fp", many(1000)), null, "more than the rows hold: none, never a part");
  },

  "pot colour: a file's patch: the twin a copy of the pot with a drop of its own, the pot there unless its flag; others untouched": (_game, assert) => {
    const stick = FIRST_STICK_POTS[0];
    const f = file([spot(P1, 5, { room: 4 }), spot(P2, 9, { pair: false }), spot(OTHER, 11, { design: 3 }), spot(stick, 12)], HERE, [7]);
    const ops = (filePatch(f, seeds(P1, P2, stick), BLUE, false) as unknown as { ops: Ops }).ops;
    assert.deepEqual(ops.map((o) => `${o.op} ${o.path} ${o.from ?? ""}`), ["add Actors/- Actors/5", "add Actors/5/Presence ", "set Actors/5/Gyaml ", "set Actors/9/Gyaml ", "add Actors/- Actors/12", "add Actors/12/Presence ", "set Actors/12/Gyaml "]);
    assert.deepEqual(ops[0].set, { Hash: { $add: 1 }, "Phive/Placement/ID": { $add: 1 }, SRTHash: 0x11, Presence: { FlagName: pairFlag(P1), IsCheckLazy: false, IsNegation: false },
      Dynamic: { Drop__DropActor: "Obj_Rupee_Green", DefaultDungeonRoomIndex: 4 } });
    assert.deepEqual(ops[1].value, { FlagName: pairFlag(P1), IsCheckLazy: false, IsNegation: true });
    assert.deepEqual([ops[2].value, ops[3].value], ["Zed_M_BluePot1", "Zed_M_BluePot1"], "the one with no twin is blue too; 11 is no pot of the seed");
    // (bug 1265, seen in the game: Longshot's reward by place is only for things the save keeps a mark of, and a twin has none.
    //  So no rule of ours reaches it, and the game's stick table gives a child with no stick bag a green rupee)
    assert.deepEqual(ops[4].set!.Dynamic, { Drop__DropActor: "Obj_DekuStick" }, "a pot laid to give a Deku Stick: the stick by its name");
    for (const id of FIRST_STICK_POTS) {
      const twin = (filePatch(file([spot(id, 3, { room: 4 })]), seeds(id), BLUE, false) as unknown as { ops: Ops }).ops[0];
      assert.deepEqual(twin.set!.Dynamic, { Drop__DropActor: "Obj_DekuStick", DefaultDungeonRoomIndex: 4 }, id);
    }
    const later = (filePatch(f, seeds(P1, P2), BLUE, true) as unknown as { ops: Ops }).ops.map((o) => o.from ?? o.path);
    assert.deepEqual(later, ["Actors/5", "Actors/5/Presence", "Actors/5/Gyaml", "Actors/8/Gyaml"], "one taken out before: those after it one up");
    assert.equal(twinOf("00000000ffffffff"), "0000000100000000");
  },

  "pot colour: declared: whatever Longshot refuses, no condition without its flag and no other look than the pot's own": (_game, assert) => {
    const p: Pairs = { list: LIST, files: [file([spot(P1, 0), spot(P2, 1, { design: 2 })]), file([spot(P3, 0)], THERE)] }, ids = [P1, P2, P3];
    const all = asked(p, ids);
    assert.deepEqual([all.declared, all.pairs, all.refused], [11, 3, null]);
    assert.deepEqual(all.patches[0].flags, ids.map((id) => ({ op: "add", name: pairFlag(id), kind: "bool", reset: 8 })));
    assert.deepEqual(asked(p, []).got, [], "no pot of the seed: nothing at all");
    const none = asked(p, ids, (w) => w === `patch ${LIST}`);
    assert.deepEqual([none.got.length, none.patches.length, none.pairs], [1, 0, 0], "the flags refused: nothing after them");
    assert.equal(all.got.some((w) => w.startsWith("change")), false);
    {
      const w = "actor BluePot2", r = asked(p, ids, (x) => x === w);
      assert.equal(r.refused, `no ${w}`);
      assert.equal(JSON.stringify(r.patches.slice(1)).includes(pairFlag(P2)), false, `${w}: its pots left as they are`);
      assert.ok(JSON.stringify(r.patches.slice(1)).includes(pairFlag(P1)));
    }
    assert.equal(asked(p, ids, (x) => x === `patch ${HERE}`).patches.some((x) => x.target === THERE), true, "one file's alone");
  },

  "pot colour: declared: a file whose things our fixes take out is numbered by which patch Longshot lays first, by their names as text": (_game, assert) => {
    const p: Pairs = { list: LIST, files: [file([spot(P1, 5)], HERE, [2])] };
    const at = (first: number, removing: number[]): string | undefined => asked(p, [P1], () => false, first, removing).patches[1]?.ops?.[0].from;
    assert.equal(at(8, [3]), "Actors/4", "patch-3 before our patch-9");
    assert.equal(at(98, [3]), "Actors/4", "patch-3 before patch-99");
    assert.equal(at(99, [3]), "Actors/5", "patch-100 before patch-3");
    assert.equal(at(99, [3, 4]), "Actors/5");
    assert.equal(at(99, [3, 1]), undefined, "patch-1 before patch-100 and patch-3 after it: one before and one after: not known, so none");
    assert.equal(at(8, []), undefined);
  },

  "pot colour: the start's check: held only with the pot and its twin once each, at one place, each with its own condition": async (_game, assert) => {
    const held = async (actors: Node[]): Promise<string> => { const r = await pairsHeld(new Byml(made(actors)), [P1], new Set([P1, P2]), step); return `${r.held.length} ${r.stray}`; };
    const [full, twin] = pair(P1);
    assert.equal(await held([full, twin]), "1 0");
    assert.equal(await held([full]), "0 0", "no twin");
    assert.equal(await held([thing(P1, "Obj_Pot_A_01"), twin]), "0 0", "the pot always there: it would stand twice");
    assert.equal(await held([full, twin, twin]), "0 0");
    assert.equal(await held([thing(P1, "Obj_Pot_A_01", { Presence: presence(P1, false) }), twin]), "0 0", "the wrong way round");
    assert.equal(await held([thing(P1, "Obj_Pot_A_01", { Presence: presence(P1, true, true) }), twin]), "0 0", "one that is asked at a visit alone");
    assert.equal(await held([full, thing(twinOf(P1), "x", { Presence: presence(P1, false) }, [1, 2, 4])]), "0 0", "elsewhere");
    assert.equal(await held([full, twin, thing(OTHER, "Obj_Crate_A_01", { Presence: presence(P2, true) })]), "1 1", "a condition of ours on another thing");
    assert.equal(await held([full, twin, thing(P2, "Zed_M_BluePot2")]), "1 0", "a pot with no twin, blue");
    assert.equal(await held([full, twin, thing(OTHER, "Zed_M_BluePot2")]), "1 1", "another thing made a blue pot");
    assert.equal(await held([full, thing(twinOf(P1), "Zed_M_BluePot1", { Presence: presence(P1, false) })]), "0 1", "a twin that is blue");
    assert.equal(await held([full, dict({ Gyaml: str("Obj_Pot_A_01"), Hash: u64(twinOf(P1)), Phive: dict({ Placement: dict({ ID: u64(P1) }) }), Translate: vec3([1, 2, 3]), Presence: presence(P1, false) })]), "0 0", "a twin with the pot's own physics id");
  },

  "pot colour: at play: plain only once emptied, only from another map on, and blue again with an older save": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), NUTS);
      await checked(game);
      said(game, assert, /^pots' colour: 3 of 3 pots are plain once emptied$/);
      assert.equal(on(game), "000", "every pot full: every pot blue");
      game.saveGame(0);
      await take(game, P1, MAP_B);
      assert.equal(on(game), "000", "none appears where one just broke");
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(on(game), "100");
      await take(game, P3, MAP_A);
      assert.equal(on(game), "100", "this map's, not yet");
      game.enterMap(MAP_B);
      await game.frames(25);
      assert.equal(on(game), "101");
      // (the flags left on, as the game's own reset at a load is not known to put them out)
      game.loadSlot(0);
      await game.frames(25);
      assert.equal(on(game), "000", "the older save has them full");
    },
  },

  // (bug 1265: a rule on a twin's id stood in the log and reached no pot. The stand-in game takes any id, so the rule itself is
  //  looked for)
  "pot colour: at play: no reward rule is ever set on a twin's id: full, emptied, back on another visit, with and without a stick bag": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      const [stick, other] = FIRST_STICK_POTS, ids = [P1, P2, P3, stick, other], OWN = "the pot's own drop";
      const pairs: Pairs = { list: FLAG_FILE, files: [file([spot(P1, 0), spot(P2, 1), spot(stick, 2), spot(other, 3)]), file([spot(P3, 0)], THERE)] };
      await inPlay(game, 0, (g) => {
        pairsNote(FP, pairs)!.forEach((t, k) => g.setSetting(PAIR_ROWS[k], t));
        g.romfs.add(HERE, new Uint8Array(made([P1, P2, stick, other].flatMap((id) => pair(id)))));
        g.romfs.add(THERE, new Uint8Array(made(pair(P3))));
        for (const id of ids) g.setFlag(pairFlag(id), 0, { kind: "bool" });
      }, [...NUTS, [stick, "TBox_DekuNutBundle"], [other, "Item_Hookshot"]]);
      const none = (when: string): void => assert.deepEqual(ids.map((id) => game.dropFor(twinOf(id), OWN)), ids.map(() => OWN), when);
      none("before the check");
      await checked(game);
      said(game, assert, /^pots' colour: 5 of 5 pots are plain once emptied$/);
      none("every pot full, no stick bag");
      await take(game, P1, MAP_B);
      await take(game, stick, MAP_B);
      none("just emptied");
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(game.flag(pairFlag(stick)), 1, "its ordinary pot stands now");
      assert.equal(game.dropFor(stick, OWN), "Obj_DekuStick", "the pot's own id has the first stick's rule: else this shows nothing");
      none("the next visit");
      game.setHeld("Item_StickBag_Small", 1);
      await game.frames(25);
      none("a stick bag");
      game.setHeld("Item_StickBag_Small", 0);
      await game.frames(25);
      game.saveGame(0);
      game.loadSlot(0);
      await game.frames(25);
      none("a save loaded, the bag gone");
    },
  },

  "pot colour: at play: a save loaded where Link stands beside a pot emptied before: plain at once, no other map first": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), NUTS);
      await checked(game);
      await take(game, P1, MAP_B);
      assert.equal(on(game), "000", "just broken: not in this visit");
      game.saveGame(0);
      game.loadSlot(0);
      await game.frames(25);
      assert.equal(game.state().map, MAP_B, "no other map since");
      assert.equal(on(game), "100", "emptied in the save as it was loaded");
      await take(game, P2, MAP_B);
      assert.equal(on(game), "100", "one broken after the load still waits for the next visit");
    },
  },

  // (the game keeps a broken pot away until its area's clock has run, about a day of play, item taken or not: not in the
  //  stand-in game. What is ours: its place never gets the ordinary pot, and its item stays its own)
  "pot colour: at play: emptied before the start's check is through, its ordinary pot still waits for the next visit": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), NUTS);
      game.saveGame(0);
      game.fresh();
      ready()(game);
      game.loadSlot(0);
      game.enterMap(MAP_B);
      await game.frames(3);
      assert.equal(lines(game).some((t) => /plain once emptied/.test(t)), false, "the check is not through: else this shows nothing");
      await take(game, P1, MAP_B);
      await checked(game);
      assert.equal(on(game), "000", "none appears where one just broke");
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(on(game), "100");
    },
  },
  "pot colour: at play: a pot broken and its item left lying is not emptied: at no visit, after no save or load": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), [[P1, "Item_Hookshot"], ...NUTS.slice(1)]);
      await checked(game);
      const gives = (): string => game.rewards[P1] ?? "null";
      const own = gives();
      await take(game, P1, MAP_B);   // (broken: a pick-up of ours lies there)
      for (const map of [MAP_A, MAP_B, MAP_A]) { game.enterMap(map); await game.frames(25); assert.equal(on(game), "000", map); }
      game.saveGame(0);
      game.loadSlot(0);
      await game.frames(25);
      game.enterMap(MAP_B);
      await game.frames(25);
      assert.equal(on(game), "000", "saved and loaded");
      assert.equal(gives(), own, "its item is in it when it comes back");
      assert.notEqual(own, "null");
    },
  },

  // (seen in the game 2026-12-26: at a load the game tells the pots broken before again, and refuses writes meanwhile)
  "pot colour: at play: pots told broken again at a load change nothing, and a flag the game did not take is set again": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), [[P1, "Item_Hookshot"], ...NUTS.slice(1)]);
      await checked(game);
      game.saveGame(0);   // (every pot full in it)
      await take(game, P2, MAP_B);
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(on(game), "010");
      game.setFlag(pairFlag(P2), 0, { kind: "bool" });
      await game.frames(25);
      assert.equal(on(game), "010", "asked of the game at each look, never taken for done");
      game.loadSlot(0);
      for (const id of [P1, P1]) game.checkPlace(id, { map: MAP_B, resets: true });
      await game.frames(25);
      assert.equal(on(game), "000", "P1's item was never taken");
      game.enterMap(MAP_B);
      await game.frames(25);
      assert.equal(on(game), "000");
    },
  },

  // (On: the game wipes a pot's mark at every change of map, so what stands there next is what our flag says)
  "pot colour: with Pots come back at once On and Off the flags say the same, and each has its own patches of the flag list": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      const seen: string[] = [];
      for (const back of [true, false]) {
        if (back) await inPlay(game, 0, (g) => { ready()(g); g.setSetting("potsBack", true); }, [[P1, "Item_Hookshot"], ...NUTS.slice(1)]);
        else { game.fresh(); game.setSetting("potsBack", false); ready()(game); game.loadSlot(0); game.enterMap(MAP_B); }
        await checked(game);
        if (back) {
          await take(game, P1, MAP_B);   // (broken, left lying)
          await take(game, P2, MAP_B);   // (a supply: counts as taken when its pot breaks)
          game.saveGame(0);
        }
        game.enterMap(MAP_A);
        await game.frames(25);
        game.enterMap(MAP_B);
        await game.frames(25);
        seen.push(on(game));
      }
      assert.deepEqual(seen, ["010", "010"], `the one whose item was left is full and blue, the emptied one plain: ${seen.join(" ")}; ${lines(game).join(" | ")}`);
    },
  },

  "pot colour: at play: a flag found on for a pot not emptied is put out at once, in the pot's own map too": {
    fake: true, timeout: 20000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), NUTS);
      await game.frames(5);
      game.setFlag(pairFlag(P2), 1, { kind: "bool" });
      await game.frames(12);
      assert.equal(on(game), "000", "before the start's check is through, too");
    },
  },

  "pot colour: at play: a pair that is not as meant never gets its flag; a condition on another thing, or no flags, and none does": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await inPlay(game, 0, ready(() => made([...pair(P1), thing(P2, "Obj_Pot_A_01"), pair(P2)[1]])), NUTS);
      await checked(game);
      said(game, assert, /^pots' colour: 2 of 3 pots are plain once emptied$/);
      for (const id of [P1, P2]) await take(game, id, MAP_B);
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(on(game), "100", "it would stand twice");
    },
  },
  "pot colour: at play: a condition of ours on another thing: every pot blue, looked at again once, then no more": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      const bad = (): ArrayBuffer => made([...pair(P1), ...pair(P2), thing(OTHER, "Obj_Crate_A_01", { Presence: presence(P1, true) })]);
      await inPlay(game, 0, ready(bad), NUTS);
      await checked(game);
      said(game, assert, /1 of our conditions or blue pots are on other things: every pot stays blue; looked at again at the next start/);
      await take(game, P1, MAP_B);
      game.enterMap(MAP_A);
      await game.frames(25);
      assert.equal(on(game), "000");
      assert.deepEqual(readPairs(FP, PAIR_ROWS.map((r) => game.setting(r))), { state: "recount" });
    },
  },
  "pot colour: at play: the game without our flags (its list served by another mod): every pot blue, and the second time no more": {
    fake: true, timeout: 40000, run: async (game, assert) => {
      await inPlay(game, 0, ready(undefined, [], true), NUTS);
      await checked(game);
      said(game, assert, /the game has no flag for 3 pots: every pot stays blue; not tried again/);
      assert.deepEqual(readPairs(FP, PAIR_ROWS.map((r) => game.setting(r))), { state: "stopped" });
    },
  },

  "pot colour: a seed made with Pot shuffle notes its pots before the restart; with it Off nothing is noted or said": {
    fake: true, timeout: 120000, run: async (game, assert) => {
      if (!refWorld) { log.info("[skip] no local world"); return; }
      for (const pots of [0, 1]) {
        if (pots) game.fresh();
        setUp(game, 82402 + pots);
        launcherPreset(game, 4);
        game.setSetting("preset", 0);
        game.setSetting("potShuffle", pots);
        game.setSetting("standIn", false);
        if (pots) await game.frames(1); else await game.start();
        game.enterMap(MAP_A);
        await game.waitFor(() => game.logs.some((l) => /^(new|no) seed:/.test(l.text)), 6000);
        assert.deepEqual(game.logs.filter((l) => l.text.startsWith("no seed:")).map((l) => l.text), []);
        const note = readPairs(FP, PAIR_ROWS.map((r) => game.setting(r)));
        if (!pots) { assert.equal(note, null); assert.deepEqual(lines(game), []); continue; }
        assert.ok(plan(game)?.pt, "a seed of pots");
        said(game, assert, /^pots' colour: from the next start: \d+ pots in \d+ map files noted/);
        // (where the things the map fixes take out stood is kept as the maps are read, for a note made later with a seed in
        //  force. This world lacks those things, so their files are the ones left out here, and no other)
        const cut = ((FIXES_TYPED ?? []) as { target: string; placements?: { op: string }[] }[]).filter((t) => t.placements?.some((o) => o.op === "remove")).map((t) => t.target).sort();
        const stood = game.storedData("profile")?.[STOOD_KEY] as unknown as { files: Record<string, unknown> } | undefined;
        assert.deepEqual(Object.keys(stood?.files ?? {}).sort(), cut);
        const left = (/, not those of (.*)$/.exec(lines(game).find((t) => t.includes("map files noted"))!)?.[1] ?? "").split(", ").filter((t) => t);
        assert.ok(left.every((f) => cut.some((c) => c.startsWith(f))), left.join());   // (Longshot cuts a long log line)
        const spots = note!.pairs!.files.flatMap((f) => f.spots);
        assert.ok(spots.length > 400, `${spots.length} pots`);
      }
    },
  },

  "pot colour: declared to the last declaration of Longshot's limit, and left out whole with one too few, the seed as ever": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      await inPlay(game, 0, ready(), NUTS);
      const plan = fromParts(Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")))!;
      // (map files more, a chest each: a declaration a file)
      const start = async (more: number): Promise<[number, string]> => {
        const F = [...plan.F, ...Array.from({ length: more }, (_, k) => `Banc/Made/Made${k}_Static.bcett.byml.zs`)];
        const c = [...plan.c, ...Array.from({ length: more }, (_, k) => [plan.F.length + k, H(0x5000 + k), 0, 1] as const)];
        game.fresh();
        toParts({ ...plan, F, c } as never).forEach((t, k) => game.setSetting(`plan${k}`, t));
        ready()(game);
        await game.frames(1);
        assert.equal(game.content!.error, null);
        return [game.content!.results.length, JSON.stringify(game.content!.outputs)];
      };
      const [few] = await start(0);
      const [full, there] = await start(1024 - few);
      assert.equal(full, 1024);
      assert.ok(there.includes("BluePot1"));
      // (the withered Deku Babas' stick, babasticks.ts, is the last of all: with room for the pairs alone it gives way, and never the
      //  pairs, with which an emptied stick pot's stick would go too, bug 1265)
      const STICK = "Enemy_Dekubaba_Withered";
      assert.ok(there.includes(STICK), "room for both");
      const [alone, pairs] = await start(1025 - few);
      assert.ok(pairs.includes("BluePot1"), "room for the pairs alone: the withered Deku Babas' stick took it from them");
      assert.deepEqual([alone, pairs.includes(STICK)], [1024, false]);
      const [left, without] = await start(1026 - few);
      assert.equal(left, 1026 - 12 + 1, "one too few for the pairs: left out whole, the stick there");
      assert.equal(/BluePot|pot_blue/.test(without), false);
      assert.ok(without.includes(STICK));
      assert.ok(without.includes("Made0_Static"), "the seed as ever");
    },
  },

  "pot colour: the content module: with a seed of pots the pairs come last and are counted; with Pot shuffle Off, or no note, nothing": {
    fake: true, timeout: 60000, run: async (game, assert) => {
      type Out = Record<string, unknown>;
      const declared = (): Out => ({ ...game.content!.outputs }), OURS = /BluePot|pot_blue|\.Pot[0-9a-f]{16}|Obj_Pot_A_0/;
      const start = async (set: () => void): Promise<Out> => { game.fresh(); set(); await game.frames(1); assert.equal(game.content!.error, null); return declared(); };
      await inPlay(game, 0, ready(), NUTS);
      const all = declared();
      assert.equal(game.content!.error, null);
      assert.ok(JSON.stringify(all).includes("BluePot1") && JSON.stringify(all).includes(pairFlag(P1)));
      assert.ok(game.logs.some((l) => /content: the pots' colour: 3 of the seed's \d+ pots are plain once emptied/.test(l.text)));
      // (by the total: Longshot cuts a long log line, and the parts' names are at its end)
      const total = (): number => Number(game.logs.map((l) => /content: (\d+) declarations counted/.exec(l.text)?.[1]).filter((n) => n).pop());
      const with11 = total();
      const bare = await start(() => { for (const row of PAIR_ROWS) game.setSetting(row, ""); });
      assert.equal(with11 - total(), 11, "the flags, eight blue pots and two files, counted");
      assert.equal(/BluePot|pot_blue/.test(JSON.stringify(bare)), false);
      // (the same outputs under the same names, ours after them; a table that every new actor has a row in: our rows after)
      for (const [name, was] of Object.entries(bare)) {
        if (name === "plan.json") continue;   // (the list of all this)
        const now = all[name] as { rows?: unknown[] } | undefined, rows = (was as { rows?: unknown[] }).rows;
        if (!rows || JSON.stringify(now) === JSON.stringify(was)) { assert.deepEqual(now, was, name); continue; }
        assert.deepEqual({ ...now, rows: now?.rows?.filter((r) => !OURS.test(JSON.stringify(r))) }, was, name);
      }
      for (const [name, o] of Object.entries(all)) if (!(name in bare)) assert.ok(OURS.test(name + JSON.stringify(o)), name);
      // (Pot shuffle Off: the note left by another seed changes nothing)
      const parts = Array.from({ length: PARTS }, (_, k) => String(game.setting(`plan${k}`) ?? "")), { pt: _pots, ...off } = fromParts(parts)!;
      const seedOff = (note: boolean) => (): void => {
        toParts(off as never).forEach((t, k) => game.setSetting(`plan${k}`, t));
        if (note) ready()(game); else for (const row of PAIR_ROWS) game.setSetting(row, "");
      };
      const without = await start(seedOff(false)), withNote = await start(seedOff(true));
      assert.deepEqual(withNote, without);
      await game.frames(300);
      assert.deepEqual(lines(game), [], "nothing read, noted or said");
    },
  },
} satisfies Tests;
