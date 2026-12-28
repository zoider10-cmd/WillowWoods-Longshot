// Triforce Hunt (first update, src/triforce.ts, src/triforcewin.ts): the numbers as the seed maker's tables have them,
// the ending's ops and rows (read back as a game serving them would), the pieces only in chests, the count across a save
// and a reload (the save's own record of each chest, faked here), and a plan without the hunt as today's. No game run:
// the ending itself was checked in the game.

import { MOD_ID } from "../src/fixed.ts";
import { modWord } from "../src/race.ts";
import { FOUNTAINS, LESSONS, SHARED_GIFTS } from "../src/lessonEvents.ts";
import { songChecks, songPatches } from "../src/songs.ts";
import { looseWords, skullModel, skullSceneDrop } from "../src/loosewords.ts";
import { pickupInfo } from "../src/models.ts";
import { SPECIAL_DEAL_NONE, actorPath } from "../src/drops.ts";
import { grantPrize } from "../src/holders.ts";
import { pieceBases, pieceShelfBase, rowOf, shelfActorDecl, shopDeclarations } from "../src/shops.ts";
import { additions } from "../src/pouchcopies.ts";
import type { Tests } from "longshot/testing";
import log from "longshot/log";
import tables from "../data/tables.json" with { type: "json" };
import { ARRIVE, COUNTS, EVENT_TABLES, NEED_STEP, PIECE_ID, TRIFORCE_DECLARATIONS, TRIFORCE_ITEM, WIN_EVENT, WIN_FROM, WIN_SCENES, WON,
  countWords, huntLook, huntOf, piecesFound, triforceLost, seedItemOf, triforceNumbers, winOps, winRowChecks, winRows } from "../src/triforce.ts";
import { rowsHeld, type RowOp } from "../src/rowcheck.ts";
import { PlanBuilder, declarations, fromParts, toParts } from "../src/plan.ts";
import { cutSettings, chosenSettings, presetRows } from "../src/fixed.ts";
import { pipelineSeed, type LocalData } from "../src/pipe.ts";
import { readChecks } from "../src/checks.ts";
import { giftsFor } from "../src/gifts.ts";
import { refWorld as world } from "./worldref.ts";
import { readTestVariants, rules65 } from "./rules.ts";
import { setFrameWait } from "../src/seedjobs.ts";
import { NEW_PLACEMENT } from "../src/maker.ts";

const C = (tables as unknown as { consts: Record<string, unknown> }).consts;

/** A table's rows patch applied to rows of a table (a game serving the patch, as Longshot's rows patch does it). */
function applyRows(rows: Map<string, Record<string, unknown>>, ops: readonly RowOp[]): void {
  for (const op of ops) {
    if (op.op === "remove") { rows.delete(op.key); continue; }
    if (op.op === "add") {
      const from = op.from ? rows.get(op.from) : {};
      if (!from) throw new Error(`no row ${op.from} to copy`);
      rows.set(op.key, { ...JSON.parse(JSON.stringify(from)), ...(op.set ?? op.value ?? {}) });
    }
  }
}
const table = (): Map<string, Record<string, unknown>> => new Map([
  [WIN_FROM, { EntryPointName: "Defeat_Ganon", FlowchartFileName: "Work/Event/EventFlow/Defeat_Ganon.evfc", ChildEventList: ["a", "b"], SubFlowList: ["c"], Other: 7 }],
  [ARRIVE, { Other: 1 }],
]);

export default {
  "Triforce Hunt: the numbers as the seed maker's tables have them; off unless the hunt is chosen": (_game, assert) => {
    assert.deepEqual(C.TRIFORCE_COUNTS, [...COUNTS]);
    assert.equal(C.TRIFORCE_NEED_STEP, NEED_STEP);
    assert.equal(C.TRIFORCE_ITEM, TRIFORCE_ITEM);
    assert.deepEqual(triforceNumbers(0, 3), [0, 0]);
    assert.deepEqual(triforceNumbers(2, 0), [20, 20]);
    assert.deepEqual(triforceNumbers(2, 3), [20, 15]);
    assert.deepEqual(triforceNumbers(1, 9), [10, 10]);
    assert.equal(huntOf(cutSettings()), null, "the cut's settings: no hunt");
    assert.equal(huntOf(chosenSettings((k) => k === "preset" ? 4 : presetRows(4)[k], false)), null, "Default: no hunt");
    assert.deepEqual(huntOf({ rando_triforce_hunt: 3, rando_triforce_need: 4 }), { total: 30, need: 20 });
    assert.ok(`Item_M01234567_${PIECE_ID}`.length < 25, "the piece's game name under 25 letters");
  },

  "Triforce Hunt: the arrival's ops are the first port's (worked 12-06), the flag checked before its last step": (_game, assert) => {
    const ops = winOps("GameData_X") as { op: string; id: string; actor?: string; action?: string; params?: Record<string, unknown>; next?: string; before?: string; flag?: string; then?: string }[];
    assert.deepEqual(ops.map((o) => o.op + ":" + o.id), ["action:TriforceWin", "action:TriforceWonClear", "action:TriforceFade", "branch:TriforceIfWon"]);
    assert.equal(ops[0].params!.EventName, WIN_EVENT);
    assert.equal(ops[0].action, "EventTransition");
    assert.equal(ops[1].params!.GameDataName, "GameData_X");
    assert.equal(ops[1].params!.Value, false);
    assert.equal(ops[1].next, "TriforceWin"); assert.equal(ops[2].next, "TriforceWonClear");
    assert.equal(ops[3].before, "Event4"); assert.equal(ops[3].flag, ":" + WON); assert.equal(ops[3].then, "TriforceFade");
  },

  "Triforce Hunt: the ending's rows, applied as a game serves them, read back as the entry reads them": async (_game, assert) => {
    const rows = winRows();
    assert.deepEqual(rows.map(([t]) => t), [...EVENT_TABLES]);
    const settings = table(), analyzed = table();
    applyRows(settings, rows[0][1] as RowOp[]);
    applyRows(analyzed, rows[1][1] as RowOp[]);
    assert.ok(!analyzed.has("WillowArriveCopy"), "the copy is gone");
    assert.deepEqual(analyzed.get(ARRIVE), { Other: 1, ChildEventList: [WIN_EVENT] }, "the arrival keeps its fields and gains the child event");
    assert.deepEqual(analyzed.get(WIN_EVENT)!.ChildEventList, [...WIN_SCENES]);
    assert.deepEqual(analyzed.get(WIN_EVENT)!.SubFlowList, []);
    assert.equal(settings.get(WIN_EVENT)!.EntryPointName, WIN_EVENT);
    assert.equal(settings.get(WIN_EVENT)!.Other, 7, "the rest copied from Ganon's fall");
    const served = [settings, analyzed];
    for (const [i, [, ops]] of winRowChecks().entries()) {
      const r = await rowsHeld(async (key) => served[i].get(key) ?? null, ops);
      assert.equal(r.held, r.all, `table ${i}: ${r.wrong.join(", ")}`);
    }
    // (the game's own rows: none held, and a field the row lacks said, not thrown: rowcheck.ts's message once threw on it)
    const r = await rowsHeld(async (key) => table().get(key) ?? null, winRowChecks()[1][1]);
    assert.equal(r.held, 0, "the game's own rows: none held");
    assert.ok(r.wrong.some((w) => w.endsWith(": nothing there")), r.wrong.join(", "));
  },

  "Bug 586: only a new winning pickup plays on a tracked save": (_game, assert) => {
    assert.equal(huntLook(5, 5, -1, false, 5), "resume", "the fifth chest autosaved before the ending");
    assert.equal(huntLook(6, 5, -1, false, 5), "resume");
    assert.equal(huntLook(4, 5, -1, false, 5), "told", "still one short on reload");
    assert.equal(huntLook(5, 5, 4, false, 5), "win", "the live pickup wins");
    assert.equal(huntLook(5, 5, -1, true, 5), "told", "previously marked win");
    assert.equal(huntLook(5, 5, -1, false, 6), "win", "a different target is not evidence");
    assert.equal(huntLook(5, 5, -1, false), "win", "older unmarked saves");
  },

  "Triforce Hunt: a piece at a spot nothing is given at is found; the count and the win's looks": (_game, assert) => {
    assert.deepEqual(triforceLost([["a", TRIFORCE_ITEM], ["b", TRIFORCE_ITEM], ["c", "Item_X"]], new Set(["b", "c"])), ["b"]);
    assert.equal(seedItemOf("Item_M8065adcf_TriPiece"), TRIFORCE_ITEM);
    assert.equal(seedItemOf("Item_Token_Gold"), "Item_Token_Gold");
    assert.equal(huntLook(4, 5, 3, false), "told");
    assert.equal(huntLook(4, 5, 4, false), "none");
    assert.equal(huntLook(5, 5, 4, false), "win");
    assert.equal(huntLook(6, 5, 6, false), "win", "past the need with no win kept (a reload before it was asked): asked");
    assert.equal(huntLook(6, 5, 6, true), "none", "the win kept: never again");
    assert.equal(huntLook(0, 0, -1, false), "told", "no hunt: never a win");
    assert.equal(countWords(3, 15, 20), "Triforce Piece 3 of 15 (20 in the seed)");
    assert.equal(countWords(3, 20, 20), "Triforce Piece 3 of 20");
  },

  "Triforce Hunt: a plan without the hunt is today's; with it, its numbers are kept in the save's parts": (_game, assert) => {
    const pb = new PlanBuilder(7, "stamp", "makeSeed");
    pb.chest("A/B.bcsv", "0011223344556677", "Item_X", "TBox_Rupee_Blue");
    const plain = pb.build();
    assert.ok(!("tf" in plain), "no tf key when off");
    pb.tf = [15, 20];
    const hunt = pb.build();
    assert.deepEqual(hunt.tf, [15, 20]);
    assert.equal(declarations(hunt), declarations(plain) + TRIFORCE_DECLARATIONS);
    const back = fromParts(toParts(hunt));
    assert.ok(back, "reads back");
    assert.deepEqual(back!.tf, [15, 20]);
  },

  "Triforce Hunt: the real seed maker (this PC's local data) puts the pieces anywhere, each where the mod gives it; the count is the save's record, kept across a reload": {
    fake: true, run: async (game, assert) => {
      if (!world) { log.info("[skip] no reference world on this PC (tools/make_local.ts <world.json>)"); return; }
      setFrameWait(() => game.frames(1));
      await readTestVariants();
      let outside = 0;
      for (const [seed, hunt, need, free] of [[3, 2, 3, false], [8, 5, 0, false], [12, 1, 1, true]] as const) {
        const s = { ...cutSettings(NEW_PLACEMENT, free), rando_triforce_hunt: hunt, rando_triforce_need: need };
        const [total, req] = triforceNumbers(hunt, need);
        const gifts = giftsFor(s).map((g) => ({ key: g.key, item: g.item }));
        const r = pipelineSeed({ seed, settings: s, placement: NEW_PLACEMENT, chests: [], gifts }, { world, tables, placement: 65, rules: rules65 } as unknown as LocalData);
        assert.ok(!("slow" in r), "made");
        const res = r as Exclude<typeof r, { slow: unknown }>;
        const at = new Set<string>();
        for (const [, h, item] of res.chests ?? []) if (item === TRIFORCE_ITEM) at.add(h);
        if (at.size < total) outside++;
        assert.match(res.notes.find((n) => n.startsWith("stamp: ")) ?? "", new RegExp(`triforce ${req} of ${total}`));
        const checks = readChecks(res.page!);
        const marked = checks.filter((c) => c.piece);
        assert.equal(marked.length, total, "the Checks page marks each piece's check");
        // (the save's record of each chest, faked: the first `req` found; a save written and read again keeps it)
        const save = new Set(marked.slice(0, req).map((c) => c.id));
        const found = piecesFound(checks, (c) => save.has(c.id));
        const reloaded = new Set<string>(JSON.parse(JSON.stringify([...save])) as string[]);
        assert.equal(found, req);
        assert.equal(piecesFound(checks, (c) => reloaded.has(c.id)), found, "the same count after a reload");
        assert.equal(huntLook(found, req, -1, false), "win");
        assert.equal(huntLook(found - 1, req, -1, false), "told");
      }
      assert.ok(outside > 0, "some pieces lie outside chests");
    },
  },

  "Triforce Hunt: a character's scene hands over one green rupee for a piece (bug 612), never the seed maker's name of it nor our piece; the read-back expects the same": (_game, assert) => {
    const piece = `Item_${modWord(MOD_ID)}_${PIECE_ID}`;
    const plan = Object.fromEntries([...LESSONS, ...FOUNTAINS, ...SHARED_GIFTS].flatMap(({ key }) => [[key, TRIFORCE_ITEM], ["mark_" + key, "OurFlag"]]));
    const made = songPatches(plan, new Map([[TRIFORCE_ITEM, piece]]));
    const text = JSON.stringify(made);
    assert.ok(made.length > 10 && text.includes("TBox_Rupee_Green") && !text.includes(piece));
    assert.ok(!text.includes(TRIFORCE_ITEM), "the game has no item of the seed maker's name");
    assert.deepEqual(JSON.stringify(songChecks(plan, []).patches), text, "the read-back expects the same names");
    assert.equal(seedItemOf(piece), TRIFORCE_ITEM);
  },

  "Triforce Hunt: a pick-up of a piece says so, looks like it, counts no token and grants nothing": async (_game, assert) => {
    const words = looseWords(TRIFORCE_ITEM);
    assert.equal(words.name.en, "Triforce Piece");
    assert.equal(words.getMessage.en, "You found a Triforce Piece!");
    assert.equal(pickupInfo(TRIFORCE_ITEM)!.ModelProjectName, `${modWord(MOD_ID)}_${PIECE_ID}`);
    assert.equal(skullModel(TRIFORCE_ITEM), "Item_Token_Gold", "without own models: the token's look");
    const drop = skullSceneDrop(TRIFORCE_ITEM)!;
    assert.equal(drop.from, "Obj_Heart_Piece");
    assert.equal((drop.components.PouchContent as { SpecialDeal?: string }).SpecialDeal, SPECIAL_DEAL_NONE);
    let sent = 0;
    const send = (() => { sent++; return Promise.resolve("given"); }) as never;
    assert.equal(await grantPrize(TRIFORCE_ITEM, { key: "k" }, send, () => 0), "given");
    assert.equal(sent, 0);
  },

  "Triforce Hunt: a shelf of a piece sells ours, not a Gold Skulltula token": (_game, assert) => {
    const s = { id: "kokiri_1", item: "Item_Token_Gold", price: 70, flag: "F", g: "Shop_X", tp: 1 as const };
    const piece = `Item_${modWord(MOD_ID)}_${PIECE_ID}`;
    // (blocker of 2026-12-22, seen in the game: Longshot takes none of a mod's content when one actor names a
    //  component twice, changed, added or taken away (declare.rs Seen.once). The piece's shelf changed the pouch
    //  content it also added. Now a base actor adds the token's pouch content, and the shelf copies the base and
    //  changes it: each actor names it once)
    const stems = (x: { add?: { ref: string }[]; components: Record<string, unknown> }): string[] =>
      [...(x.add ?? []).map((a) => a.ref), ...Object.keys(x.components)].map((r) => r.replace(/Ref$/, ""));
    const once = (x: Parameters<typeof stems>[0]): boolean => new Set(stems(x)).size === stems(x).length;
    const base = pieceShelfBase(s, 0);
    assert.ok(once(base), "the base names each component once");
    // (second failure seen in the game, 2026-12-22: an actor's id is a letter then letters and digits, 24 at most
    //  (Longshot's id_ok); "PieceBase_Shop_..." was neither. Numbered, in the order of what the shelves would copy)
    const ID_OK = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
    assert.match(base.id, ID_OK);
    assert.equal(base.id, "PieceBase0");
    assert.match(pieceShelfBase(s, 11).id, ID_OK);
    assert.match(shelfActorDecl(s, "Shop_Mxxxxxxxx_Base").id, ID_OK);
    // (every piece's shelf is the token's, shown by the game's animated shelf: one base, however many shelves)
    assert.deepEqual(pieceBases([s, { ...s, id: "kokiri_2" }, { ...s, id: "kokiri_3", tp: undefined }] as never), ["Shop_Weapon_Shield_Deku"]);
    assert.deepEqual(pieceBases([{ ...s, tp: undefined }] as never), [], "no piece on a shelf: no base");
    assert.ok(base.add!.some((a) => a.ref === "PouchContentRef" && a.from === "Item_Token_Gold"), "the base adds the token's pouch content");
    assert.ok(!("PouchContentRef" in base.components));
    const d = shelfActorDecl(s, "Shop_Mxxxxxxxx_Base");
    assert.ok(once(d), `the shelf names each component once: ${stems(d).join(" ")}`);
    assert.equal(d.from, "Shop_Mxxxxxxxx_Base", "the shelf copies the base");
    assert.ok(!(d.add ?? []).some((a) => a.ref === "PouchContentRef"), "and adds no pouch content of its own");
    assert.deepEqual(d.components.PouchContentRef, { PouchActor: actorPath(piece), SpecialDeal: SPECIAL_DEAL_NONE });
    // (the base copies what the shelf would have copied, and brings what the shelf would have added)
    const plain = shelfActorDecl({ ...s, tp: undefined });
    assert.equal(base.from, plain.from);
    assert.deepEqual([...base.add!.map((a) => a.ref), ...(d.add ?? []).map((a) => a.ref)].sort(), plain.add!.map((a) => a.ref).sort());
    assert.ok(once(plain), "a token's own shelf is as before");
    // (one more declaration a base: counted, content.ts's limit)
    const count = (S: unknown[]) => shopDeclarations({ S, P: [], B: [], G: [], t: ["a", "b"], h: [null, null] } as never);
    assert.equal(count([s, { ...s, id: "kokiri_2" }]) - count([{ ...s, tp: undefined }, { ...s, id: "kokiri_2", tp: undefined }]), 1, "two piece shelves of one base: one more");
    assert.throws(() => shelfActorDecl(s), /base/, "a piece's shelf is never declared without its base");
    assert.equal(rowOf({ h: [null, null] } as never, s).ActorName, piece);
    assert.ok(!("PouchContentRef" in shelfActorDecl({ ...s, tp: undefined }).components), "a token's shelf is a token's");
    const row = additions({ F: [], I: [], cp: [], sh: { S: [s] } } as never, true)[0];
    assert.equal(row.piece, true); assert.equal(row.price, 70); assert.equal(row.donor, "Item_Token_Gold");
  },
} satisfies Tests;
