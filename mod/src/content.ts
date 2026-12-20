// The content module: runs once as the game starts, before any map loads. It joins the plan the entry kept in the
// restart settings plan0..plan9 and declares it: the item copies (item()), each chest's drop (change()), and the new
// game's starting flags by position, and the formulas and the enum Python's flag_defaults block changes (patch() on the
// flag list).

import { alias, change, changeActor, flag, item, modelOf, patch } from "longshot/content";
import settings from "longshot/settings";
import log from "longshot/log";
import { formulaOps } from "./flags.ts";
import { chestDrop } from "./bombchest.ts";
import { FP } from "./fp.ts";
import BASE_TYPED from "../data/fixes_typed.json" with { type: "json" };
import FIXES_MADE from "../data/fixes.json" with { type: "json" };
import { nightFiles, flowDefaults, doorMaps, fixesMadeFor, swordPatch } from "./fixcheck.ts";
import { savedSettings } from "./fixed.ts";
import { lessonId, melodies, songModel, songPatches } from "./songs.ts";
import { RACE_ON, RACE_WON, raceOps } from "./race.ts";
import { declareTexts } from "./declare_texts.ts";
import { scrubTextPatches } from "./scrubtext.ts";
import { talonPatches } from "./talon.ts";
import { forestPatches } from "./forest.ts";
import { videoPatches } from "./videos.ts";
import { practicePatches } from "./practice.ts";
import { BOSS_ROOMS_FLAG, expandDoors, placementPatches } from "./doors.ts";
import { declareShops } from "./declare_shops.ts";
import { shopDeclarations } from "./shops.ts";
import { declareDrops } from "./declare_drops.ts";
import { GAUGE_FLOW, GAUGE_TELL, gaugeOps } from "./gauge.ts";
import { DROP_KEY, MAX_DECLARATIONS, PARTS, chestsOf, copyOptions, partKey, declarations, fromParts } from "./plan.ts";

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

const t0 = Date.now();
// Dampe's race's flags, at every start: the tomb's logic files (an asset patch, served whether a seed is in force or
// not) read RaceWon, which the entry keeps equal to the race's prize's IsGet flag; RaceOn is always set (src/race.ts)
const raceWon = flag({ id: RACE_WON, kind: "bool" });
const raceOn = flag({ id: RACE_ON, kind: "bool", default: true });
log.info(`content: Dampe's race flags ${raceWon}, ${raceOn}`);
const plan = fromParts(parts());
const rules = savedSettings(plan?.pl, !!plan?.nl, plan?.options);
// These names match the branches in make_fixes.comfort_flow. No active
// seed means the original events. A restart uses the saved plan only.
for (const row of flowDefaults(plan ? rules : null, plan ? chestsOf(plan) : [])) flag(row);
const FIXES_TYPED = doorMaps(FIXES_MADE, BASE_TYPED, rules);
const night = nightFiles(FIXES_MADE, rules);
const swords = swordPatch(FIXES_MADE, rules);
const fixCount = ((FIXES_TYPED ?? []) as unknown[]).length + Number(!!night) + Number(!!swords) + Number(!!rules.rando_magic);
if (!plan) {
  log.info("content: no seed yet");
} else if ((plan.fp ?? "") !== FP) {
  log.error(`content: seed ${plan.seed} was made from other game files or data (${plan.fp ?? "none"}, now ${FP}): nothing changed`);
} else if (FIXES_TYPED === null) {
  // (a seed without step 6's map fixes may not be finishable: tools/make_fixes.py makes them on this PC; the entry tells)
  log.error(`content: seed ${plan.seed}: the map fixes were not made on this PC (tools/make_fixes.py): nothing changed`);
} else if (fixesMadeFor(FIXES_MADE, BASE_TYPED, rules)) {
  // (a file made for other settings, as one for Open Door of Time, 1, with a seed of 2: its door would be sunk from the
  //  start; the entry tells the player on screen)
  log.error(`content: seed ${plan.seed}: ${fixesMadeFor(FIXES_MADE, BASE_TYPED, rules)}: nothing changed`);
} else if (declarations(plan) + fixCount > MAX_DECLARATIONS) {
  log.error(`content: the seed needs ${declarations(plan) + fixCount} declarations, more than Longshot's ${MAX_DECLARATIONS}: nothing changed`);
} else {
  const shown = new Map<string, string>();
  for (const cp of plan.cp) {
    shown.set(cp.item, item({
      id: cp.id, model: modelOf(cp.model), ...copyOptions(cp),
    }));
  }
  const chests = chestsOf(plan);
  // (a chest that keeps its item is in the plan only for its size: its actor alone changed; Chest size matches contents,
  //  src/chestsize.ts)
  for (const c of chests) {
    const drop = chestDrop(plan.nl === true, c.item);
    change({ file: c.file, placement: c.id, ...(c.item !== c.own || drop !== c.item ? { params: { [DROP_KEY]: shown.get(drop) ?? drop } } : {}),
      ...(c.kind ? { actor: c.kind } : {}) });
  }
  const fl = plan.fl;
  if (fl && (fl.b.length || fl.n.length)) {
    patch({
      target: fl.t,
      description: "Willow Woods: a new game's starting flags",
      ops: [
        ...fl.b.map(([i, v]) => ({ op: "set" as const, path: `Data/Bool/${i}/DefaultValue`, value: v !== 0 })),
        ...fl.n.map(([i, v]) => ({ op: "set" as const, path: `Data/Int/${i}/DefaultValue`, value: v })),
        ...(formulaOps(fl.f ?? [], fl.e ?? []) as never[]),
      ],
    });
  }
  // step 6's map fixes (tools/make_fixes.py: placements removed and added, keys taken out, by Python's fix functions;
  // made on this PC, git-ignored): declared with a seed in force only
  const fixes = (FIXES_TYPED ?? []) as { target: string; description: string }[];
  if (night) alias({from:night.from, to:night.to});
  if (swords) patch(swords);
  if (rules.rando_magic) patch({
    target: "RSDB/PouchActorInfo.Product.111.rstbl.byml.zs",
    description: "Willow Woods: only Magic pickups grant a meter",
    rows: [{ op: "set", where: { key: "*", fields: { ExpansionAvility: "MPMaxUP", MPMax: 24 } },
      path: "MPMax", value: 0 }],
  });
  for (const t of fixes) patch(t as never);
  // Keep the real song actor so the game learns the song. Only its model changes.
  if (plan.songs?.song_zelda) for (const actor of melodies) changeActor({ actor, model: modelOf(songModel(actor)) });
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
  for (const t of talonPatches(plan)) patch(t as never);
  if (plan.forestSkip && rules.rando_skip_cutscenes) for (const p of forestPatches()) patch(p as never);
  if (plan.videos && rules.rando_skip_cutscenes) for (const p of videoPatches(plan.videos)) patch(p);
  if (plan.practice && rules.rando_skip_cutscenes) for (const p of practicePatches(plan.practice)) patch(p);
  // stage F: the doors led elsewhere (each door's Dynamic set whole), the boss rooms' requests, the two tables' rows and
  // the flows' checks (src/doors.ts); BossRooms set at every load (the entry keeps it: src/bossdoors.ts)
  const dr = plan.dr ? expandDoors(plan.dr) : null;
  if (dr) {
    for (const t of placementPatches(dr)) patch(t as never);
    for (const [file, id, ev] of dr.r) change({ file, placement: id, params: { RequestEventName: ev } });
    for (const [target, rows] of dr.w) patch({ target, description: "Willow Woods: boss rooms' events", rows: rows as never });
    for (const [target, ops] of dr.o) patch({ target, description: "Willow Woods: doors and boss rooms", flow: ops as never });
    if (dr.bm.length) log.info(`content: boss rooms' flag ${flag({ id: BOSS_ROOMS_FLAG, kind: "bool", default: true })}`);
  }
  // bug 207: after a purchase the shops' flow tells the HUD's heart gauge, as a chest's get does (src/gauge.ts)
  if (plan.sh) {
    log.info(`content: the heart gauge's flag ${flag({ id: GAUGE_TELL, kind: "bool", default: true })}`);
    patch({ target: GAUGE_FLOW, description: "Willow Woods: a purchase tells the heart gauge (bug 207)", flow: gaugeOps() as never });
  }
  // stage D: the shops' shelves (src/shops.ts)
  declareShops(plan.sh, MAX_DECLARATIONS - declarations(plan) + shopDeclarations(plan.sh) - fixCount);
  // stage B: the Gold Skulltulas' drops and the lying pieces' looks (src/declare_drops.ts)
  if (plan.dp) log.info(`content: drops ${JSON.stringify(declareDrops(plan))}`);
  // stage C: the hints' texts (the stones' lines, the Skulltula House's list), every language the entry read
  declareTexts(plan, MAX_DECLARATIONS - declarations(plan) - fixCount - 3);
  log.info(`content: seed ${plan.seed} (${plan.mk}) declared: ${chests.length} chests, ${plan.cp.length} item copies, ` +
    `${fl ? fl.b.length + fl.n.length : 0} starting flags, ${fl ? (fl.f?.length ?? 0) + (fl.e?.length ?? 0) : 0} formulas and enums, ${fixes.length} map fixes, Dampe's race ${plan.rc?.q.length ? `${plan.rc.q.length} questions to ${plan.rc.f}` : "as the game has it"}, ` +
    `${dr ? `${dr.dm.length} doors and ${dr.bm.length} boss rooms led elsewhere (${dr.p.length} placements, ${dr.r.length} requests, ${dr.o.length} flows)` : "doors and bosses as the game has them"}, in ${Date.now() - t0} ms`);
}
