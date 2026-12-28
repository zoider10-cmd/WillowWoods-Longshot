// The content module: runs once as the game starts, before any map loads. It joins the plan the entry kept in the
// restart settings plan0..plan9 and declares it: the item copies (item()), the chests' drops (a placements patch a map
// file: src/chestpatch.ts), and the new
// game's starting flags by position, and the formulas and the enum Python's flag_defaults block changes (patch() on the
// flag list).

import { actor, alias, change, changeActor, flag, item, modelOf } from "longshot/content";
import { nextPatch, patch } from "./patched.ts";
import { has, version } from "longshot";
import settings from "longshot/settings";
import log from "longshot/log";
import { formulaOps } from "./flags.ts";
import { RESET_NEW_GAME } from "./soldcounts.ts";
import { chestDrop } from "./bombchest.ts";
import { FP } from "./fp.ts";
import BASE_TYPED from "../data/fixes_typed.json" with { type: "json" };
import { patrolPatches } from "./patrols.ts";
import FIXES_MADE from "../data/fixes.json" with { type: "json" };
import { nightFiles, flowDefaults, doorMaps, fixDeclarations, fixesMadeFor, noSeedPatches, swordPatch, vineCatch } from "./fixcheck.ts";
import { MOD_ID, savedSettings } from "./fixed.ts";
import { lessonId, melodies, songModel, songPatches } from "./songs.ts";
import { RACE_ON, RACE_WON, raceOps } from "./race.ts";
import { declareTexts } from "./declare_texts.ts";
import { scrubTextPatches } from "./scrubtext.ts";
import { fairyWordPatches } from "./fairyprices.ts";
import { talonPatches } from "./talon.ts";
import { linePatches } from "./linewords.ts";
import { forestPatches } from "./forest.ts";
import { videoPatches, voicedAlone, voicedIn } from "./videos.ts";
import { practicePatches } from "./practice.ts";
import { expandDoors, placementPatches } from "./doors.ts";
import { declareShops } from "./declare_shops.ts";
import { shopDeclarations } from "./shops.ts";
import { shownShelves } from "./shelflooks.ts";
import { namedShelves, textsOf } from "./shelfnames.ts";
import { declareShelfNames, declareTierWords } from "./declare_shelfnames.ts";
import { textDeclarations } from "./texts.ts";
import { declareDrops } from "./declare_drops.ts";
import { type ChestChange, chestPatches, standIn } from "./chestpatch.ts";
import { gameModels, modelMemo } from "./gamemodels.ts";
import { shieldPatch } from "./scrubshield.ts";
import { waysOutPatches } from "./waysout.ts";
import { GAUGE_DECLARATIONS, GAUGE_FLOW, GAUGE_TELL, gaugeOps } from "./gauge.ts";
import { ARRIVE_FLOW, PIECE_FROM, PIECE_ID, PIECE_POUCH, PIECE_WORDS, TRIFORCE_ITEM, WIN_BASE, WIN_FLOW, WON, winOps, winRows } from "./triforce.ts";
import { MODEL_FEATURE, PIECE_FILE, TOKEN_MODEL, chestModels, meshOf, modelGameName } from "./models.ts";
import { declareModels } from "./declare_models.ts";
import { DROP_KEY, PARTS, chestsOf, copyOptions, partKey, declarationParts, declarations, fromParts, hintsRoom } from "./plan.ts";
import { DECLARATIONS_MOST } from "./declmost.ts";
import { BOW_PLACE_PATCHES, declareBowPlace } from "./bowplace.ts";
import { BABA_CHANGES, declareBabaSticks } from "./babasticks.ts";
import { HEART_BUILD, HEART_PATCHES, declareHeart, hidesHeart } from "./heartrow.ts";
import { BLUE_POTS, PAIR_ROWS, type Pairs, declarePairs, pairDeclarations, readPairs } from "./potpairs.ts";
import { NOTE_ROWS, POTS_PATCHES, POTS_ROW, type PotMarks, declarePots, readNote } from "./potsback.ts";

function parts(): string[] {
  const out: string[] = [];
  for (let k = 0; k < PARTS; k++) {
    try {
      out.push(String(settings.get(partKey(k)) ?? ""));
    } catch (e) {
      // (Longshot's fake game before fix/fake-game-content-settings refuses settings.get here; the game allows it)
      log.warn(`content: settings.get refused: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    }
  }
  return out;
}

/** Comfort: Pots come back at once: the pots' places when the row is On and the entry has found them (potsback.ts).
 *  The file they name is not looked for here. After a game update the note is not read at all: FP has the game's build
 *  (fp.ts). And were the file gone, Longshot leaves a patch out whose target is in no file and no pack, with one log line a
 *  patch, and goes on: game/crates/content/src/merge.rs, patches() line 2026 (is_file, line 883), patch_member() line 2099 "is in no
 *  file, and no pack carries it"; one there but unreadable: patch_file() line 2040 (source of 2026-12). */
function potMarks(): PotMarks | null {
  try { return settings.get(POTS_ROW) === true ? readNote(FP, NOTE_ROWS.map((row) => settings.get(row)))?.marks ?? null : null; } catch { return null; }   // (refused: parts() says why)
}

/** Pot shuffle's colour: the pots' numbers in their files when the entry has found them (src/potpairs.ts). */
function potPairs(): Pairs | null {
  try { return readPairs(FP, PAIR_ROWS.map((row) => settings.get(row)))?.pairs ?? null; } catch { return null; }   // (refused: parts() says why)
}

const t0 = Date.now();
// The asset patch needs its base even on the first start, before a seed exists.
if ((FIXES_MADE as { eponaAlias?: boolean } | null)?.eponaAlias === true) {
  // (Get_Epona's flow holds every text the own event names: its patch stores none of the game's, tools/epona_alias.py)
  alias({ from: "Event/EventFlow/Get_Epona.bfevfl.zs", to: "Event/EventFlow/WillowEponaOwn.bfevfl.zs" });
}
// Triforce Hunt's ending (first update, src/triforce.ts): served at every start, as Epona's, inert until a hunt seed's
// arrival asks for it (Defeat_Ganon's flow holds every text the event names: its patch stores only the event's name,
// tools/triforce_alias.py)
if ((FIXES_MADE as { triforceAlias?: boolean } | null)?.triforceAlias === true) alias({ from: WIN_BASE, to: WIN_FLOW });
// Dampe's race's flags, at every start: the tomb's logic files (an asset patch, served whether a seed is in force or
// not) read RaceWon, which the entry keeps equal to the race's prize's IsGet flag; RaceOn is always set (src/race.ts)
const raceWon = flag({ id: RACE_WON, kind: "bool" });
const raceOn = flag({ id: RACE_ON, kind: "bool", default: true });
log.info(`content: Dampe's race flags ${raceWon}, ${raceOn}`);
const plan = fromParts(parts());
const rules = savedSettings(plan?.pl, !!plan?.nl, plan?.options);
const FIXES_TYPED = doorMaps(FIXES_MADE, BASE_TYPED, rules);
const night = nightFiles(FIXES_MADE, rules);
const swords = swordPatch(FIXES_MADE, rules);
const patrols = patrolPatches(rules);
// The catch over Lake Hylia's dead tree's vines (src/fixcheck.ts VINE), when the prepared maps place it: one actor.
const vine = vineCatch(FIXES_MADE, FIXES_TYPED, MOD_ID);
const fixCount = fixDeclarations(FIXES_MADE, FIXES_TYPED, rules, patrols.length, MOD_ID);
/** why the kept seed is not put in force; null: it is */
function refusal(plan: NonNullable<ReturnType<typeof fromParts>>): string | null {
  if ((plan.fp ?? "") !== FP) return `seed ${plan.seed} was made from other game files or data (${plan.fp ?? "none"}, now ${FP})`;
  // (a seed without step 6's map fixes may not be finishable: tools/make_fixes.py makes them on this PC; the entry tells)
  if (FIXES_TYPED === null) return `seed ${plan.seed}: the map fixes were not made on this PC (tools/make_fixes.py)`;
  // (a file made for other settings, as one for Open Door of Time, 1, with a seed of 2: its door would be sunk from the
  //  start; the entry tells the player on screen)
  const other = fixesMadeFor(FIXES_MADE, BASE_TYPED, rules);
  if (other) return `seed ${plan.seed}: ${other}`;
  const most = declarations(plan) + fixCount;
  return most > DECLARATIONS_MOST ? `the seed needs ${most} declarations, more than Longshot's ${DECLARATIONS_MOST}` : null;
}
const refused = plan ? refusal(plan) : null, served = plan && refused === null ? plan : null;
// These names match the branches in make_fixes.comfort_flow. No seed in force, none kept or one refused, means the
// original events. A restart uses the saved plan only.
for (const row of flowDefaults(served ? rules : null, served ? chestsOf(served) : [])) flag(row);
if (!plan || refused !== null) {
  if (refused === null) log.info("content: no seed yet");
  else log.error(`content: ${refused}: nothing changed`);
  for (const t of noSeedPatches(FIXES_MADE, BASE_TYPED)) patch(t as never);
} else {
  const shown = new Map<string, string>();
  // (every modelOf() is a declaration of Longshot's count: asked once a model, src/gamemodels.ts)
  const gameModel = modelMemo(modelOf);
  for (const cp of plan.cp) {
    shown.set(cp.item, item({
      id: cp.id, model: gameModel.of(cp.model), ...copyOptions(cp),
    }));
  }
  // (Triforce Hunt: the piece, an item of ours copied from the Gold Skulltula token without its count; its chests drop it)
  //  Its own model changes the look only: the pouch's row is what keeps it from counting as a token.
  const models = has(MODEL_FEATURE);
  if (plan.tf) shown.set(TRIFORCE_ITEM, item({ id: PIECE_ID, from: PIECE_FROM, ...PIECE_WORDS, pouch: { ...PIECE_POUCH },
    ...(models ? meshOf(PIECE_FILE, TOKEN_MODEL) : {}) }));
  // The key rings' and the Boss Keys' own models (src/models.ts). Their chests give our item, which counts for no
  // dungeon: src/keyplay.ts gives the dungeon's keys.
  if (models) log.info(`content: models ${declareModels(plan).join(", ") || "none"}`);
  const keyChests = models ? chestModels(plan.dk) : new Map();
  const chests = chestsOf(plan);
  // (a chest that keeps its item is in the plan only for its size: its actor alone changed; Chest size matches contents,
  //  src/chestsize.ts)
  //  One placements patch a map file, not a change() a chest: the same ops, a declaration a file (src/chestpatch.ts).
  //  The entry's check reads every chest back by itself (main.ts check), so one left out of its file's patch is told.
  const chestChanges: ChestChange[] = chests.map((c) => {
    const drop = chestDrop(true, c.item);
    const own = keyChests.get(c.id);
    const name = own ? modelGameName(own.model) : shown.get(drop) ?? drop;
    // (a chest that keeps its own item keeps the game's question with it: what it gives an owner is the game's too)
    return { file: c.file, placement: c.id, ...(own || c.item !== c.own || drop !== c.item
      ? { params: { [DROP_KEY]: name, ...standIn(c.id, name) } } : {}),
      ...(c.kind ? { actor: c.kind } : {}) };
  });
  // (declared last, below: Longshot names a patch() by its number among the mod's patches, "patches/patch-<k>.json",
  //  and lays one file's patches in the order of those names as text (content/src/merge.rs). After every other patch
  //  the chests' move none of their numbers, so the other patches of a file are laid in the order they always were.
  //  The chests' own ops set a placement's Gyaml, Drop__DropActor and its stand-in by its hash, which no other patch of ours sets:
  //  where they come among a file's patches changes nothing)
  const chestDeclared = chestPatches(chestChanges);
  const fl = plan.fl;
  if (fl && (fl.b.length || fl.n.length)) {
    patch({
      target: fl.t,
      description: "Willow Woods: a new game's starting flags",
      ops: [
        ...fl.b.map(([i, v]) => ({ op: "set" as const, path: `Data/Bool/${i}/DefaultValue`, value: v !== 0 })),
        ...fl.n.map(([i, v]) => ({ op: "set" as const, path: `Data/Int/${i}/DefaultValue`, value: v })),
        ...(formulaOps(fl.f ?? [], fl.e ?? []) as never[]),
        // (bug 1271: New Game sets the shops' sold counts back too. Ops of this one patch: no declaration more)
        ...(fl.r ?? []).map((i) => ({ op: "set" as const, path: `Data/Int/${i}/ResetTypeValue`, value: RESET_NEW_GAME })),
      ],
    });
  }
  // step 6's map fixes (tools/make_fixes.py: placements removed and added, keys taken out, by Python's fix functions;
  // made on this PC, git-ignored): declared with a seed in force only
  const fixes = (FIXES_TYPED ?? []) as { target: string; description: string }[];
  if (night) alias({from:night.from, to:night.to});
  if (swords) patch(swords);
  for (const patrol of patrols) patch(patrol);
  if (rules.rando_magic) patch({
    target: "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs",
    description: "Willow Woods: only Magic pickups grant a meter",
    rows: [{ op: "set", where: { key: "*", fields: { ExpansionAvility: "MPMaxUP", MPMax: 24 } },
      path: "MPMax", value: 0 }],
  });
  if (vine) {
    const name = actor(vine.def);
    if (name !== vine.name) log.error(`content: the vine catch is ${name}, the prepared maps place ${vine.name}: the Hookshot will not catch Lake Hylia's dead tree's vines`);
  }
  // (the numbers of those that take things out of a map file, whose placements then stand elsewhere in it: src/potpairs.ts)
  const removing = new Map<string, number[]>();
  for (const t of fixes) {
    if ((t as { placements?: { op: string }[] }).placements?.some((o) => o.op === "remove")) removing.set(t.target, [...(removing.get(t.target) ?? []), nextPatch()]);
    patch(t as never);
  }
  // Keep the real song actor so the game learns the song. Only its model changes.
  if (plan.songs?.song_zelda) for (const actor of melodies) changeActor({ actor, model: gameModel.of(songModel(actor)) });
  for (const p of songPatches(plan.songs, shown)) {
    patch({ ...p, description: "Willow Woods: Songs anywhere" } as never);
  }
  if (plan.lessonMarks) {
    for (const [key] of plan.lessonMarks.ids) flag({ id: lessonId(key), kind: "bool", default: false });
    for (const rc of plan.lessonMarks.routes)
      patch({ target: rc.flow, description: "Willow Woods: remember the lesson independently of its prize", flow: raceOps(rc, raceOn) as never });
  }
  // Dampe's race: its questions of the Hookshot routed to the seed's prize (none when the chest still gives it)
  if (plan.rc?.q.length) patch({ target: plan.rc.flow, description: "Willow Woods: Dampe's race asks for its prize", flow: raceOps(plan.rc, raceOn) as never });
  // stage G: Talon's words where he hands over another item than his milk (English archives only, as Python)
  for (const t of scrubTextPatches(plan)) patch(t as never);
  for (const t of fairyWordPatches(plan)) patch(t as never);
  for (const t of talonPatches(plan)) patch(t as never);
  // the Potion Shop keeper's words where his gift is no bottle, and the first Gold Skulltula token's (bugs 592, 590)
  for (const t of linePatches(plan)) patch(t as never);
  if (plan.forestSkip && rules.rando_skip_cutscenes) for (const p of forestPatches(plan.forestFade, plan.forestView)) patch(p as never);
  const voiced = rules.rando_skip_cutscenes ? voicedIn(version.gameBuild) : [], alone = voicedAlone(voiced);
  if (plan.videos && rules.rando_skip_cutscenes) for (const p of videoPatches(plan.videos, voiced)) patch(p);
  if (plan.practice && rules.rando_skip_cutscenes) for (const p of practicePatches(plan.practice)) patch(p);
  // stage F: the doors led elsewhere (each door's Dynamic set whole), the boss rooms' requests, the two tables' rows and
  // the flows' checks (src/doors.ts); the boss rooms' three flags (BossRooms set at every load; the entry keeps them:
  // src/bossdoors.ts)
  const dr = plan.dr ? expandDoors(plan.dr) : null;
  if (dr) {
    for (const t of placementPatches(dr)) patch(t as never);
    for (const [file, id, ev] of dr.r) change({ file, placement: id, params: { RequestEventName: ev } });
    for (const [target, rows] of dr.w) patch({ target, description: "Willow Woods: boss rooms' events", rows: rows as never });
    for (const [target, ops] of dr.o) patch({ target, description: "Willow Woods: doors and boss rooms", flow: ops as never });
    if (dr.fl.length) log.info(`content: boss rooms' flags ${dr.fl.map(([id, set]) => flag({ id, kind: "bool", default: set })).join(", ")}`);
  }
  // bug 207: after a purchase the shops' flow tells the HUD's heart gauge, as a chest's get does (src/gauge.ts)
  if (plan.sh) {
    log.info(`content: the heart gauge's flag ${flag({ id: GAUGE_TELL, kind: "bool", default: true })}`);
    patch({ target: GAUGE_FLOW, description: "Willow Woods: a purchase tells the heart gauge (bug 207)", flow: gaugeOps() as never });
  }
  // Triforce Hunt (first update, src/triforce.ts): our flag, the plain arrival's check of it before its last step, our
  // event's rows in the two tables and the arrival's child event (a hunt seed only: listed as a child event of every
  // arrival, the ending may be loaded by each)
  if (plan.tf) {
    const won = flag({ id: WON, kind: "bool" });
    patch({ target: ARRIVE_FLOW, description: "Willow Woods: Triforce Hunt's ending at the next arrival", flow: winOps(won) as never });
    for (const [target, rows] of winRows()) patch({ target, description: "Willow Woods: Triforce Hunt's ending", rows: rows as never });
    log.info(`content: Triforce Hunt, ${plan.tf[0]} of ${plan.tf[1]} pieces: the piece ${shown.get(TRIFORCE_ITEM)}, the flag ${won}`);
  }
  // stage D: the shops' shelves (src/shops.ts)
  // (a dungeon's item there by its own name, src/shelfnames.ts: no part of the seed, so only in the room that the seed, its
  //  hints and the pots coming back leave)
  const names = declareShelfNames(plan, DECLARATIONS_MOST - declarations(plan) - fixCount - textDeclarations(plan) - POTS_PATCHES);
  const shelves = declareShops(namedShelves(shownShelves(plan, models), names), DECLARATIONS_MOST - declarations(plan) + shopDeclarations(plan.sh) - fixCount);
  // stage B: the Gold Skulltulas' drops and the lying pieces' looks (src/declare_drops.ts)
  if (plan.dp || plan.pt) log.info(`content: drops ${JSON.stringify(declareDrops(plan, gameModel.of))}`);
  // stage C: the hints' texts (the stones' lines, the Skulltula House's list), every language the entry read
  const hints = declareTexts(plan, hintsRoom(declarations(plan), fixCount, DECLARATIONS_MOST));
  // the chests, after every other patch (above)
  for (const t of chestDeclared) patch(t as never);
  // bug 291: out of Jabu-Jabu's mouth and the Ice Cavern for either age, in every seed (src/waysout.ts). After the chests
  // too: placements and points of their own, wherever they are laid
  for (const w of waysOutPatches()) patch(w as never);
  // bug 631: a scrub's sale of a shield ends, in every seed (src/scrubshield.ts). After the chests, as they are after the
  // rest: no other patch's number moves, and no other patch of ours is of this flow
  patch(shieldPatch());
  // What this start declared, by part, as Longshot counts it (every item, patch, flag, change, alias and modelOf): the plan's parts for this Longshot (src/plan.ts declarationParts), the shops' and the hints' as they
  // were declared (none when their room was short), and what only this module declares (the map fixes, the aliases).
  // test/declcount.test.ts holds the line to what the fake game says was declared.
  const asked = gameModel.names(), named = new Set(gameModels(plan, models));
  const stray = asked.filter((name) => !named.has(name));
  if (stray.length) log.error(`content: ${stray.length} game models declared that the plan's count does not name (${stray.join(", ")}): src/gamemodels.ts`);
  const counted: Record<string, number> = { ...declarationParts(plan, models), shops: shelves + (plan.sh ? GAUGE_DECLARATIONS : 0),
    "map fixes": fixCount, hints, "shelf names": textsOf(names).length };
  // Comfort: Pots come back at once (src/potsback.ts), patches of its own after every other, so no other's number moves.
  // No part of the seed: declared only in the room the seed leaves, and never counted against the seed.
  const pots = potMarks();
  if (pots && Object.values(counted).reduce((a, b) => a + b, 0) + POTS_PATCHES > DECLARATIONS_MOST) log.error(`content: pots come back at once: left out, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
  else if (pots) {
    const { declared, refused: why } = declarePots(pots, nextPatch(), patch);
    counted["pots come back at once"] = declared;
    if (why !== null) log.error(`content: pots come back at once: not in this session, the seed as ever: Longshot refused a patch of theirs: ${why}`);
  }
  // bug 1249: the "You got" words of the tiers the game has none for (src/tierwords.ts), in the room all else leaves, the
  // menu's heart and the child's Bow place below included.
  counted["tiers' words"] = declareTierWords(!!rules.rando_progressive,
    DECLARATIONS_MOST - Object.values(counted).reduce((a, b) => a + b, 0) - (hidesHeart(plan) ? HEART_PATCHES : 0) - BOW_PLACE_PATCHES);
  // bugs 1041, 1059: the menu's heart counts the game's own piece again, and the get window, which asks that count too, keeps
  // a stand-in's own words (src/heartrow.ts). All of it or none, after all of the seed's, so that no other patch's
  // number moves and nothing else is left out for it: without it the seed plays as ever, the picture alone is empty.
  if (hidesHeart(plan)) {
    if (version.gameBuild !== HEART_BUILD) log.warn(`content: the menu's heart: left as it is, its patches are for another version of the game (${HEART_BUILD.slice(0, 8)}, not ${String(version.gameBuild).slice(0, 8)})`);
    else if (Object.values(counted).reduce((a, b) => a + b, 0) + HEART_PATCHES > DECLARATIONS_MOST) log.warn(`content: the menu's heart: left as it is, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
    else {
      const { declared, refused: why } = declareHeart((p) => patch(p as never));
      counted["the menu's heart"] = declared;
      if (why !== null) log.error(`content: the menu's heart: left as it is, the seed as ever: Longshot refused a patch of its: ${why}`);
    }
  }
  // bug 1055: the child's list of held things gets the Bow's line, so that a Bow he can't use may no longer block his stick
  // (src/bowplace.ts). Last of all, as the menu's heart is and after it: without it the seed plays as ever.
  if (Object.values(counted).reduce((a, b) => a + b, 0) + BOW_PLACE_PATCHES > DECLARATIONS_MOST) log.warn(`content: the child's Bow place: left as it is, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
  else {
    const { declared, refused: why } = declareBowPlace((p) => patch(p));
    counted["the child's Bow place"] = declared;
    if (why !== null) log.error(`content: the child's Bow place: left as it is, the seed as ever: Longshot refused its patch: ${why}`);
  }
  // Voiced scenes in files without a video of ours (src/videos.ts): no part of the seed: after the
  // seed's and all above, whose numbers do not move and whose room they do not take. The pots' colour and the withered Deku Babas' sticks follow.
  // (a patch Longshot refuses leaves its scene to play: an error that left this module would take the seed with it)
  if (Object.values(counted).reduce((a, b) => a + b, 0) + alone.length > DECLARATIONS_MOST) log.warn(`content: voiced scenes: ${alone.length} left to play, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
  else for (const p of alone) {
    try { patch(p); counted["voiced scenes"] = (counted["voiced scenes"] ?? 0) + 1; }
    catch (e) { log.error(`content: voiced scenes: ${p.target} left to play: Longshot refused its patch: ${e instanceof Error ? e.message : String(e)}`); }
  }
  // Pot shuffle: a pot that holds its item is blue (src/potpairs.ts). No part of the seed: after everything else, so no other
  // patch's number moves, and only in the room that is left.
  if (BLUE_POTS && plan.pt) {
    const pairs = potPairs();
    if (pairs && Object.values(counted).reduce((a, b) => a + b, 0) + pairDeclarations(pairs) > DECLARATIONS_MOST) log.warn(`content: the pots' colour: left out, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
    else if (pairs) {
      const made = declarePairs(pairs, plan.pt.p.map(([id]) => id), { patch, actor: (def) => actor(def), next: nextPatch, removing: (file) => removing.get(file) ?? [] });
      counted["the pots' colour"] = made.declared;
      log.info(`content: the pots' colour: ${made.pairs} of the seed's ${plan.pt.p.length} pots are plain once emptied`);
      if (made.refused !== null) log.error(`content: the pots' colour: not whole, the seed as ever: Longshot refused a part of it: ${made.refused}`);
    }
  }
  // bug 1276: a withered Deku Baba leaves a Deku Stick wherever it is hit (src/babasticks.ts). The last of all, after the pots' colour (whose
  // pairs carry an emptied stick pot's stick, bug 1265), in the room that is left: without it a hit on the head leaves a nut.
  if (Object.values(counted).reduce((a, b) => a + b, 0) + BABA_CHANGES > DECLARATIONS_MOST) log.warn(`content: the withered Deku Babas: left as they are, the seed takes all of Longshot's ${DECLARATIONS_MOST} declarations`);
  else {
    const { declared, refused: why } = declareBabaSticks((d) => changeActor(d as never));
    counted["the withered Deku Babas' sticks"] = declared;
    if (why !== null) log.error(`content: the withered Deku Babas: left as they are, the seed as ever: Longshot refused their change: ${why}`);
  }
  log.info(`content: ${Object.values(counted).reduce((a, b) => a + b, 0)} declarations counted of Longshot's ${DECLARATIONS_MOST}: ` +
    Object.entries(counted).filter(([, n]) => n).map(([part, n]) => `${part} ${n}`).join(", "));
  log.info(`content: seed ${plan.seed} (${plan.mk}) declared: ${chests.length} chests, ${plan.cp.length} item copies, ` +
    `${fl ? fl.b.length + fl.n.length : 0} starting flags, ${fl ? (fl.f?.length ?? 0) + (fl.e?.length ?? 0) : 0} formulas and enums, ${fixes.length} map fixes, Dampe's race ${plan.rc?.q.length ? `${plan.rc.q.length} questions to ${plan.rc.f}` : "as the game has it"}, ` +
    `${dr ? `${dr.dm.length} doors and ${dr.bm.length} boss rooms led elsewhere (${dr.p.length} placements, ${dr.r.length} requests, ${dr.o.length} flows)` : "doors and bosses as the game has them"}, in ${Date.now() - t0} ms`);
}
