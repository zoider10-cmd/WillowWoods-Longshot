// A Default seed made and then restarted, read by the entry's own checks (src/main.ts check, verifyFixes), not by the
// tests' `trust`. Default is what a new player gets, and bug 615 (2026-12-22: a Default seed refused after the restart,
// "patched files 148 of 149") was found by a person in the first minute because no test made a Default seed and then
// restarted it: main.test.ts's Default tests stop at the plan, and models.test.ts calls pouchGrows on a plan made by hand.
//
// How: the real seed maker makes the seed on the fake game (this PC's reference world and prepared data), the game is
// started again, and test/servedgame.ts gives it what Longshot serves for the content the content module declares.
//
// What the fake game cannot show here:
// - "In force" itself. The fake game cannot hold the seven prepared files past 1 MiB (servedgame.ts MOST_BYTES), so the
//   entry finds them missing and, rightly, holds the seed out of force. These tests therefore ask for the entry's verdict
//   with every part whole but exactly those seven files, each named as not served: "patched files 142 of 149" with
//   today's prepared files, where the game says 149 of 149. A file refused for any other reason (bug 615's pouch table)
//   is one more, and fails: with d689549 undone these tests stop at "... map fixes 22 of 22, patched files 141 of 149".
// - That Longshot serves the files so. Every prepared file is a stand-in with the made length and hash, and each patch is
//   applied here by the test's own reading of Longshot's rules (a flow's branch, a copied row). A patch Longshot applies
//   another way, or not at all, is seen only in the game.
// - The game's own files. The pouch table has three made-up rows where the game's has hundreds, and the night
//   Skulltulas' maps hold only the placements the patches name.

import type { Assert, FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";
import PREPARED from "../data/fixes.json" with { type: "json" };
import TYPED from "../data/fixes_typed.json" with { type: "json" };
import { encodeOptions, presetSettings, settingsStamp } from "../src/fixed.ts";
import { MODEL_FEATURE, modelItems } from "../src/models.ts";
import { PARTS, toParts, type Plan } from "../src/plan.ts";
import { ARRIVE_FLOW, PIECE_ID } from "../src/triforce.ts";
import { MAP_A, launcherPreset, plan, setUp, texts } from "./main.test.ts";
import { POUCH_FILE, POUCH_ROWS, addPreparedPouch, canServe, restartServed, type Served } from "./servedgame.ts";

const NIGHT = "check fixes: night Skulltula AI and original logic verified on all 18 maps";
/** The prepared files the check counts: the asset patches', the story flows written from typed ops, and the ring's pack. */
const FILES = Object.keys((PREPARED as { assets?: object } | null)?.assets ?? {}).length +
  ((TYPED as { flow?: unknown }[] | null) ?? []).filter((t) => t.flow).length +
  Number(!!(PREPARED as { ring?: object } | null)?.ring);

/** A Default seed with these rows changed, made by the real maker on the fake game, with no `trust`. */
async function makeDefault(game: FakeGame, assert: Assert, seed: number, rows: Record<string, boolean | number>): Promise<Plan> {
  setUp(game, seed, false);
  launcherPreset(game, 4);
  for (const [id, value] of Object.entries(rows)) game.setSetting(id, value);
  game.setSetting("standIn", false);
  game.setSetting("trust", false);
  addPreparedPouch(game);
  await game.start();
  game.enterMap(MAP_A);
  await game.waitFor(() => texts(game, "new seed:").length > 0 || texts(game, "no seed:").length > 0, 6000);
  assert.deepEqual(texts(game, "no seed:"), []);
  const made = plan(game);
  assert.ok(made, "a plan stored");
  return made!;
}

interface Verdict { served: Served; line: string; chests: [number, number]; fixes: [number, number]; files: [number, number]; rest: string; refused: string[] }
/** The restart with the seed served, and the entry's verdict on it: its "not in force" line by its parts, and each file
 *  its check refused, as it names it. `stored`: called at each start, before the first frame (a test's own stored plan). */
async function restart(game: FakeGame, assert: Assert, stored?: () => void): Promise<Verdict> {
  const served = await restartServed(game, stored);
  game.enterMap(MAP_A);
  await game.waitFor(() => game.logs.some((l) => /^seed \d+ not in force: |^check flags: /.test(l.text)), 3000);
  await game.frames(10);
  const line = game.logs.find((l) => /^seed \d+ not in force: /.test(l.text))?.text ?? "";
  const m = /^seed \d+ not in force: (\d+) of (\d+) chests as it says, (flags as it says), map fixes (\d+) of (\d+), patched files (\d+) of (\d+)(.*)$/.exec(line);
  assert.ok(m, `the entry's verdict by its parts: ${line || texts(game, "check").join("; ")}`);
  const refused = game.logs.filter((l) => l.level === "warn" && l.text.startsWith("check fixes: ") && !l.text.startsWith(CATCH_UNREAD)).flatMap((l) => l.text.slice(13).split(" | "));
  return { served, line, chests: [Number(m![1]), Number(m![2])], fixes: [Number(m![4]), Number(m![5])], files: [Number(m![6]), Number(m![7])], rest: m![8], refused };
}

/** Said for the log alone, never held against the seed (main.ts): the fake game makes no pack of the mod's own actor. */
const CATCH_UNREAD = "check fixes: the vine catch ";
/** The patches the check reads nothing back of: a new item's components, its words, the patrols' and the pushed blocks'
 *  parameters, the content stage's new flags (asked by name in play, not read from the list), and the table of start
 *  points (the ways out, src/waysout.ts: the game's alone, read as Link leaves). And one file by its whole name, the child's
 *  list of held things with the Bow's line (bug 1055, src/bowplace.ts): declared last and outside the seed's count, so the
 *  check has nothing of it to ask. What the patch makes of the file is tested in bowplace.test.ts and tools/test_bow_place.py. */
const UNREAD = /^(component$|Mals\/|Component\/PerceptionReceiverParam\/|GameParameter\/GrabMoveActorParam\/|GameData\/GameDataList\.Product\.100\.|Banc\/BancBasedResource\/StartPos\.byml\.zs$|Component\/ActorHolderParam\/Player_Child\.game__component__ActorHolderParam\.bgyml$)/;
const notServed = (path: string): string => `${path}: the game is served no file "${path}"`;
/** Every part of the verdict whole but the files the fake game was not given, each refused as "not served". */
function wholeButTheBig(assert: Assert, v: Verdict, made: Plan): void {
  assert.ok(v.served.notGiven.length > 0 && v.served.notGiven.length < 10, "the few files past 1 MiB (seven with today's prepared files)");
  assert.deepEqual(v.chests, [made.c.length, made.c.length], "every chest as the seed says");
  assert.ok(v.fixes[1] > 0 && v.fixes[0] === v.fixes[1], `every typed map fix: ${v.line}`);
  assert.equal(v.rest, "", "nothing else held against the seed (Dampe's race, the doors, the gift's scene, the drops)");
  // (a file not given is refused, so with the count below the refused files are those seven and no other; a log line
  //  is cut at 256 characters and gathers up to 2,000 bytes of names: those past the cut are not seen here, the one at it is
  //  checked as far as it is said)
  const missing = v.served.notGiven.map(notServed);
  for (const said of v.refused) assert.ok(missing.some((m) => m.startsWith(said)), `refused, and not one of the files the fake game was not given: ${said}`);
  assert.ok(v.refused.length > 0);
  // (a declared patch no file was served for: only the kinds the entry's check never reads back. Another kind here is a
  //  patch test/servedgame.ts must learn to serve)
  for (const target of v.served.unread) assert.match(target, UNREAD, "a declared patch the served game leaves out");
  assert.deepEqual(v.files, [FILES - v.served.notGiven.length, FILES], `every other prepared file served as made: ${v.line}`);
}

async function defaultSeed(game: FakeGame, assert: Assert, seed: number, rows: Record<string, boolean | number>,
  settings: Record<string, number>, hunt: boolean): Promise<{ made: Plan; first: Verdict } | null> {
  if (!canServe()) { log.info("[skip] no prepared data or reference world on this PC"); return null; }
  const made = await makeDefault(game, assert, seed, rows);
  if (!game.hasFeature(MODEL_FEATURE as never)) { log.info("[gap] this builder's Longshot has no models of ours: the pouch table does not grow"); return null; }
  // the seed is Default's, with what only Default has
  const wanted = { ...presetSettings(4, false), ...settings };
  assert.equal(made.mk, "makeSeed");
  assert.equal(made.options, encodeOptions(wanted));
  assert.equal(made.st, settingsStamp(wanted));
  assert.equal(wanted.rando_open_door, 0, "the Door of Time Closed");
  assert.equal(wanted.rando_skulltulas_day, 0, "Skulltulas by night");
  assert.equal(wanted.rando_soil_bottle, 0, "soil with bugs");
  assert.equal(made.sh, undefined, "no shops");
  assert.deepEqual(made.cp, [], "no item copies");
  assert.deepEqual([made.dp?.s.length, made.dp?.k.length, made.dp?.l.length, made.dp?.c.length, made.dp?.w.length], [0, 0, 0, 0, 1], "one swap, no other drop");
  assert.deepEqual([made.pt, made.pd, made.dr], [undefined, undefined, undefined], "no pots, no pedestal item, no doors");
  assert.deepEqual(Object.keys(made.songs ?? {}), ["zelda_letter"], "one gift's scene: the letter's");
  assert.deepEqual(made.tf, hunt ? [10, 10] : undefined);
  // the only rows it adds to the pouch table are our own models' (and a hunt's piece): its base is kept all the same
  const models = modelItems(made).map((m) => m.model.id);
  assert.ok(models.length > 0 && models.every((id) => id.startsWith("Bk")), `Boss Keys' models: ${models.join(", ")}`);

  // the restart first: what the player meets (bug 615's own words were the entry's, "patched files 148 of 149")
  const first = await restart(game, assert);
  wholeButTheBig(assert, first, made);
  assert.equal(made.pouchBase, POUCH_ROWS.length, "the pouch table's base kept with the seed");
  assert.equal(typeof made.pouchStamp, "number");
  // the paths only Default takes, each said by the check
  assert.equal(texts(game, NIGHT).length, 1, "the night Skulltulas by the game's own files");
  assert.deepEqual(texts(game, "check gauge:").concat(texts(game, "check shops:")), [], "no shop read back");
  const added = first.served.pouch.slice(POUCH_ROWS.length);
  assert.deepEqual(added.map((k) => k.replace(/^.*_/, "")).sort(), [...models, ...(hunt ? [PIECE_ID] : [])].sort(), "the table served grown by our own rows");
  assert.ok(first.served.written.includes(POUCH_FILE));
  assert.match(texts(game, `check fixes: ${POUCH_FILE} served with`)[0] ?? "", new RegExp(`: ${added.length} verified item copies$`));
  assert.equal(texts(game, "check songs: 1 changes verified").length, 1, "the letter's scene");
  assert.match(texts(game, "check race:")[0] ?? "", /; 3 of 3 questions of the flow ask for it/);
  assert.match(texts(game, "check flags:")[0] ?? "", /^check flags: a new game starts with (\d+) of \1 truth values and (\d+) of \2 numbers as the seed says \((\d+) of \3 and (\d+) of \4 at the plan's positions\); (\d+) of \5 formulas and enums as the seed says$/);
  if (hunt) assert.equal(texts(game, `check fixes: ${ARRIVE_FLOW} served with`).filter((t) => t.endsWith(": hunt arrival verified")).length, 1);
  return { made, first };
}

export default {
  "Default: made, restarted and served, the seed is whole by the entry's own checks: night Skulltulas, no shops, no copies, one swap, the Closed door, the pouch table grown by our models' rows (bug 615)": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const t0 = Date.now();
      const r = await defaultSeed(game, assert, 6150, {}, {}, false);
      if (!r) return;
      // bug 615 itself, from the stored plan's side: the same seed kept without its pouch base (as main.ts kept it before
      // d689549), the table served grown as before: the table is refused, one file more, and the player is told so
      const bare = { ...r.made, pouchBase: undefined, pouchStamp: undefined };
      const parts = toParts(bare as Plan);
      const again = await restart(game, assert, () => { for (let k = 0; k < PARTS; k++) game.setSetting(`plan${k}`, parts[k]); });
      assert.equal(plan(game)?.pouchBase, undefined, "the plan without its base is the one stored");
      assert.deepEqual(again.files, [r.first.files[0] - 1, FILES], "one file more is refused");
      assert.deepEqual(texts(game, `check fixes: ${POUCH_FILE} served with`), [], "the table is not read back against a base");
      const known = [...again.served.notGiven.map(notServed), `${POUCH_FILE} served with `];
      for (const said of again.refused) assert.ok(known.some((k) => k.startsWith(said) || said.startsWith(k)), `refused: ${said}`);
      assert.match(again.line, new RegExp(`, patched files ${again.files[0]} of ${FILES}$`), "the words the player saw: patched files, one short");
      assert.equal(texts(game, `told the player: The seed is not in the game as it was made (chests ${r.made.c.length} of ${r.made.c.length}, map fixes ${again.fixes[0]} of ${again.fixes[1]}, patched files ${again.files[0]} of ${FILES}).`).length, 1);
      log.info(`[measure] Default: made, restarted twice and read in ${Date.now() - t0} ms`);
    },
  },
  "Default with Open Forest (bug 615's own seed, 490312795): made, restarted and served, whole by the entry's own checks": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const t0 = Date.now();
      const r = await defaultSeed(game, assert, 490312795, { openForest: true }, { rando_open_forest: 1 }, false);
      if (r) log.info(`[measure] Default + Open Forest: made, restarted and read in ${Date.now() - t0} ms`);
    },
  },
  "Default with a 10-piece Triforce Hunt: made, restarted and served, whole by the entry's own checks; the piece's row and the arrival's check with the models' rows": {
    fake: true, timeout: 9000, run: async (game, assert) => {
      const t0 = Date.now();
      const r = await defaultSeed(game, assert, 6152, { triforceHunt: 1 }, { rando_triforce_hunt: 1 }, true);
      if (r) log.info(`[measure] Default + Triforce Hunt: made, restarted and read in ${Date.now() - t0} ms`);
    },
  },
} satisfies Tests;
