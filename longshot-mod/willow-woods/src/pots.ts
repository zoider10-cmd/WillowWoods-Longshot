// Pots of the shuffle (rando_pots): a pot gives its check's item once.
// Each pot taking part is an actor of its own in the seed's files (Obj_PotR000..., tools/rando/rando_seed.py POT_ACTOR)
// that drops its item by its own table, and the game brings a broken pot back after about a day of play: the pot then
// gave its item again (a key, a Gold Skulltula's token, a song twice). Willow Woods kept a record of the pots collected
// and told the game a collected pot was the game's own (host/hos_main.c oot_pot_looks); here, through Longshot's mod API
// (by the MagicBeanDev team and Longshot's contributors):
// - the record is the mod's, kept with the save slot (storage.save);
// - a pot is collected when its item is taken: a supply (SUPPLIES: what the game drops as its own pick-up, or as a green
//   rupee where Link has no use for it) at the break, as Willow Woods's FIXES 98; any other item when its falling
//   pick-up reaches the pouch (the game adds it under a name ending in "_Fall": Item_Token_Gold_Fall, seen in the test
//   copy 2026-12-06), so an item that fell out of reach is still the pot's when the pot is back;
// - a collected pot that is back gives a green rupee: a reward rule for its place (rules.rewards; seen in the test copy
//   2026-12-06: the Market's pot holding the Empty Bottle, with the rule, gave one green rupee);
// - and a collected pot that is back is the game's own again (Willow Woods read it as the game's pot, red, as its map
//   loaded): the mod takes the coloured one away and puts the game's pot (pot_looks.txt's third field, `look`) in its
//   place, each time its map loads (actors.despawn and spawn; the owner, 2026-12-07: "they respawn with their blue
//   color"). The game's pot drops what the game's pots drop.
// The game tells a pot's break as a place checked (items.checked, its id the pot's, "resets": it comes back), and its
// flag reads true while it is broken (flags.placement).
// A save from before this record: a pot that is broken when the save is loaded is taken as collected.

import { flags, state, update } from "longshot/game";
import { despawn, list, spawn } from "longshot/actors";
import { checked, grant, granted, held } from "longshot/items";
import { bagNeeded } from "./holders.ts";
import { rewards } from "longshot/rules";
import { save } from "longshot/storage";
import log from "longshot/log";
import { now } from "longshot/time";

export interface Pot { id: string; item: string; folder: string; look?: string; actor?: string }

/** What a pot holds that the game drops as its own pick-up (rando_seed.py POT_WORLD): collected at the break. */
export const SUPPLIES: readonly string[] = ["TBox_DekuNutBundle", "Item_DekuStickBundle_Small", "Item_ScrubBusinessSeed",
  "Item_BombBundle_Small", "TBox_ArrowBundle_Medium", "TBox_ArrowBundle_Large", "Tbox_MagicJar_Large"];
const KEY = "pots";
const GIVES = "Obj_Rupee_Green";   // (what a collected pot gives when it is back)
const OPEN_FOR = 3600;             // (seconds a broken pot waits for its item to be taken, in its map: 120 before bug 249,
                                   //  when an item left lying longer, then taken, left its pot uncollected)

export function atBreak(item: string): boolean { return SUPPLIES.includes(item); }

// (the owner, 2026-12-08, after the item tests: a pot's Deku Sticks with no stick bag gave nothing, where a chest's nuts
// came with their bag: "Yes, give the bag". Willow Woods's game code read such a pot as one dropping the seed's bundle
// and gave the bag first (rando_seed.py POT_BAGGED, hos_oot_pickup_room); Longshot's game drops a green rupee for a
// supply with no bag. So the mod gives the bundle as the pot breaks, and holders.ts brings its first bag with it.)
// (bug 280, 2026-12-09, scn_pot-nuts-bag: a nut pot broken with the nut bag held and room in it, 3 nuts, dropped a green
// rupee and no nuts, where a stick pot drops its sticks: the game's pot gives no nuts of its own. So a pot's nuts are
// always the mod's to give; its sticks only with no bag.)
// (bug 286, 2026-12-10, scn_pot-supplies: an arrow pot broken with a quiver held and room in it, 20 of 30, dropped a
// green rupee and no arrows, as the nut pot did. So a pot's arrows are the mod's to give while a quiver is held; with
// none, the game's green rupee stands, as arrows have nowhere to go.)
export const QUIVERS: readonly string[] = ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"];
/** The bundle a pot's break gives by the mod: nuts always, arrows while a quiver is held, sticks while no bag of theirs
 *  is held (else null: the game's own drop). */
export function bundleBagless(item: string, have: (item: string) => number | null): string | null {
  if (item === "TBox_DekuNutBundle") return item;
  if (/^TBox_ArrowBundle_/.test(item)) return QUIVERS.some((q) => (have(q) ?? 0) > 0) ? item : null;
  return item === "Item_DekuStickBundle_Small" && bagNeeded(item, have) ? item : null;
}

/** The places a pot's reward rule names: its map by each of its names (a dungeon's own, an area's by age). */
export function placesOf(p: Pot): string[] {
  return [`${p.folder}/${p.id}`, `${p.folder}_Child/${p.id}`, `${p.folder}_Adult/${p.id}`];
}

/** Which broken pot a falling pick-up taken is of: the one whose item its name starts with (the newest of them), else
 * the newest broken (a dungeon's key falls under its dungeon's name, a family's item under the tier's); null: none. */
export function potOf(open: readonly { id: string; item: string }[], taken: string): string | null {
  if (!taken.endsWith("_Fall") || !open.length) return null;
  const stem = taken.slice(0, -"_Fall".length);
  for (let i = open.length - 1; i >= 0; i--) if (stem === open[i].item || stem.startsWith(open[i].item + "_")) return open[i].id;
  return open[open.length - 1].id;
}

/** What a pot holds that never reaches the pouch: the game says nothing when it is taken (items.granted is not told;
 * the test copy, 2026-12-07: Market pot #30's Triforce Piece taken, "You found a Triforce Piece!", and no event). Its
 * pot is collected when its falling pick-up (POT_FALL_AS, "<item>_Fall"), seen on the ground, is gone with Link still
 * in the map (the owner's second PC, 2026-12-07: "Triforce Pieces weren't being counted"). */
export const NO_POUCH: readonly string[] = ["Item_TriforcePiece", "Item_ArchipelagoItem"];

/** Which open pots of one item were taken, by how many of their pick-ups lie on the ground now: the newest of those seen
 * first; none while as many lie there as were seen. */
export function takenOf(seen: readonly string[], lying: number): string[] {
  const n = Math.max(0, seen.length - lying);
  return n ? seen.slice(-n).reverse() : [];
}

/** Whether a broken pot of NO_POUCH whose pick-up was never seen lying was taken at once: none lies there AT_ONCE seconds
 * after the break (the item tests, 2026-12-08, Market pot #3: the Triforce Piece fell into Link's hands, "You found a
 * Triforce Piece!", before a look saw it on the ground, and the pot stayed open: its check never ticked). */
export const AT_ONCE = 3;
export function takenAtOnce(seen: boolean | undefined, lying: number, since: number): boolean {
  return !seen && lying === 0 && since >= AT_ONCE;
}

const pots = new Map<string, Pot>();
const collected = new Set<string>();
const rules = new Map<string, { remove(): boolean }[]>();
let open: { id: string; item: string; map: string | null; at: number; seen?: boolean; gone?: number }[] = [];
let lyingTick = 0;
let clock = 0;
let looked = true;     // (false: a save with no record yet, its broken pots still to be taken as collected, in play)
// (those pots, read a few each frame: one read of a placement flag took over 3 ms on the owner's second PC, and the
// mod's update may take 5 ms of CPU: three such faults in a minute and Longshot stops the mod, 2026-12-07)
let toLook: string[] | null = null, lookFound = 0;
const LOOK_MS = 1;   // (the reads stop for the frame once this much time is spent)
let changed = 0;
// (collected pots made the game's own in this map's load: the key of the game's pot spawned in each one's place, "" while
// asked for, null when the game did not make it)
const swapped = new Map<string, string | null>();
// (pots broken in this visit to the map: left as they are, broken, their drop on the ground. Swapped once collected, the
// broken pot was taken away with what it dropped still lying there, and the game's whole pot stood in its place at once:
// the owner's second PC, 2026-12-07, in the Market)
const brokenHere = new Set<string>();
let swapMap: string | null = null, swapSince = 0, swapFault = false, swapTick = 0, swapRound = 0;
const SWAP_AFTER = 0.5;   // (seconds in play after a map is there before its pots are looked at)

/** Whether an actor is a pot of the shuffle (its own coloured actor), not the game's. */
export function isOwnPot(file: string): boolean { return /^Obj_PotR\d{3}$/.test(file); }

/** The collected pots of the map Link is in, there and whole: the coloured actor taken away, the game's pot put in its
 * place (once a map's load). The coloured one is taken away again whenever it is there: taken just after the map's
 * load, the game made it again (the test copy, 2026-12-07: both pots in one place). A pot being lifted is left
 * (despawn refuses it) and tried again. A pot broken in this visit is left alone, and the game's pot is made again only
 * when the one made before is gone (two in one place on the owner's second PC, 2026-12-07). */
function swapCollected(): void {
  const st = state();
  if (st.map && st.map !== swapMap) { swapMap = st.map; swapSince = 0; swapped.clear(); brokenHere.clear(); swapRound++; }
  if (st.mode !== "play" || !st.map) return;
  swapSince += 1 / 60;
  if (swapSince < SWAP_AFTER) return;
  if (++swapTick % 15) return;   // (four looks a second)
  for (const id of collected) {
    if (brokenHere.has(id)) continue;
    const p = pots.get(id);
    if (!p?.look || !p.actor || !(st.map === p.folder || st.map.startsWith(p.folder + "_"))) continue;
    const a = list({ file: p.actor })[0];   // (its own actor: one pot each)
    if (!a || !isOwnPot(a.file) || !a.position) continue;
    if (!despawn(a.actor)) continue;
    const had = swapped.get(id);
    if (had === "" || had === null) continue;   // (asked for already, or the game would not make it)
    if (had && list({ key: had }).length) continue;   // (the game's pot made before is there still)
    swapped.set(id, "");
    const r = a.rotation, round = swapRound;
    spawn({ type: p.look, position: a.position, rotation: r ? { yaw: r.yaw, pitch: r.pitch, roll: r.roll } : undefined }).then(
      (key) => {
        if (round === swapRound) swapped.set(id, key);
        if (!key) log.warn(`pots: the game's pot ${p.look} not made in ${a.file}'s place`);
      },
      (e) => { if (round === swapRound) swapped.set(id, null); log.warn(`pots: ${p.look} not made: ${e}`); });
  }
}

/** The open pots holding an item that never reaches the pouch: collected once its pick-up, seen lying there, is gone
 * twice running (four looks a second). */
function lookLying(): void {
  for (const item of NO_POUCH) {
    const mine = open.filter((o) => o.item === item);
    if (!mine.length) continue;
    const lying = list({ file: item + "_Fall" }).length;
    if (lying) for (const o of mine.slice(-lying)) { o.seen = true; o.gone = 0; }
    const seen = mine.filter((o) => o.seen);
    const taken = takenOf(seen.map((o) => o.id), lying);
    for (const o of seen) o.gone = taken.includes(o.id) ? (o.gone ?? 0) + 1 : 0;
    for (const o of mine) {
      if (!takenAtOnce(o.seen, lying, clock - o.at)) continue;
      open = open.filter((x) => x.id !== o.id);
      collect(o.id, `${item}_Fall never seen lying: taken at once`);
    }
    for (const o of seen) {
      if ((o.gone ?? 0) < 2) continue;
      open = open.filter((x) => x.id !== o.id);
      collect(o.id, `${item}_Fall taken from the ground`);
    }
  }
}

/** Whether a check is a pot of the shuffle, and collected: null when it is no pot. */
export function potDone(id: string): boolean | null { return pots.has(id) ? collected.has(id) : null; }
export function potsVersion(): number { return changed; }

function seal(id: string): void {
  const p = pots.get(id);
  if (!p || rules.has(id)) return;
  const made: { remove(): boolean }[] = [];
  for (const location of placesOf(p)) {
    try { made.push(rewards.add({ where: { location }, give: { item: GIVES } }) as unknown as { remove(): boolean }); }
    catch (e) { log.warn(`pots: no rule for ${location}: ${e}`); break; }
  }
  rules.set(id, made);
}

function collect(id: string, why: string): void {
  if (collected.has(id)) return;
  collected.add(id);
  changed++;
  seal(id);
  try { save.set(KEY, [...collected]); } catch (e) { log.warn(`pots: the record not kept: ${e}`); }
  log.info(`pots: ${pots.get(id)?.item ?? id} of pot ${id} collected (${why}): ${collected.size} of ${pots.size} pots`);
}

function load(): void {
  for (const made of rules.values()) for (const r of made) { try { r.remove(); } catch { /* (gone with its mod) */ } }
  rules.clear();
  collected.clear();
  brokenHere.clear();
  swapped.clear();
  swapRound++;
  open = [];
  looked = true;
  toLook = null;
  try {
    const v = save.get(KEY);
    if (Array.isArray(v)) { for (const id of v) if (typeof id === "string" && pots.has(id)) collected.add(id); }
    else looked = false;   // (a save with no record yet: its broken pots are looked at once, in play)
  } catch (e) { log.warn(`pots: the slot's record could not be read: ${e}`); }
  for (const id of collected) seal(id);
  changed++;
}

/** Starts the record for the seed's pots ({a pot's id: what it holds}, and each one's map folder). */
export function startPots(list: readonly Pot[]): void {
  if (!list.length) return;
  for (const p of list) pots.set(p.id, p);
  load();
  save.loaded.on(() => load());
  checked.on((e) => {
    const p = pots.get(e.id);
    if (!p) return;
    brokenHere.add(p.id);   // (left broken while Link is in its map: swapCollected)
    if (collected.has(p.id)) return;
    if (atBreak(p.item)) {
      let give: string | null = null;
      try { give = bundleBagless(p.item, held); } catch { give = null; }
      if (give) void grant(give, { key: `pot:${p.id}` }).then((r) => log.info(`pots: ${give} of pot ${p.id} given by the mod (bug 280/286: the game's pot gives none; with no bag held, its bag with it): ${r}`),
        (e) => log.warn(`pots: ${give} of pot ${p.id} not given: ${e}`));
      collect(p.id, "broken");
    }
    else open.push({ id: p.id, item: p.item, map: state().map, at: clock });
  });
  granted.on((e) => {
    if (e.mod !== null) return;
    const id = potOf(open, e.item);
    if (id === null) return;
    open = open.filter((o) => o.id !== id);
    collect(id, `${e.item} taken`);
  });
  update.on((f) => {
    clock += f.dt;
    try { swapCollected(); } catch (e) { if (!swapFault) { swapFault = true; log.warn(`pots: ${e}`); } }
    const st = state();
    if (open.length) open = open.filter((o) => o.map === st.map && clock - o.at < OPEN_FOR);
    if (open.length && st.mode === "play" && ++lyingTick % 15 === 0) {
      try { lookLying(); } catch (e) { if (!swapFault) { swapFault = true; log.warn(`pots: ${e}`); } }
    }
    if (looked || st.mode !== "play") return;
    if (toLook === null) { toLook = [...pots.keys()].filter((id) => !collected.has(id)); lookFound = 0; }
    const t0 = now();
    while (toLook.length && now() - t0 < LOOK_MS) {
      const id = toLook.pop() as string;
      try { if (flags.placement(id) === true) { collected.add(id); seal(id); lookFound++; } } catch { /* (no game data yet) */ }
    }
    if (toLook.length) return;   // (the rest in the next frames)
    looked = true;
    toLook = null;
    const found = lookFound;
    changed++;
    try { save.set(KEY, [...collected]); } catch (e) { log.warn(`pots: the record not kept: ${e}`); }   // (the record begun: not looked at again)
    log.info(`pots: a save with no record: ${found} pots broken in it are taken as collected`);
  });
  log.info(`pots: ${pots.size} pots of the shuffle, ${collected.size} collected in this save`);
}
