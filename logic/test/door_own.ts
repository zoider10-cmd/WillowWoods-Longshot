// @way2-check suite=rules needs=data seconds=6 why="an adult dungeon's check keeps every item its own table way asks for when the Door of Time's rules take the three-stones stand-in's items out; and none that does not ask begins to"
// With the Door of Time Open or by the Song of Time, door_need (logic/src/needs.ts) takes out of an adult's way the
// items the "three stones" stand-in brought and the dungeon has no need of: the Boomerang, the Silver Scale, with
// Open Forest the Kokiri Sword, the Slingshot and the Deku Shield, in the Forest Temple and the Ice Cavern the Bomb
// Bag and the Goron's Bracelet (DOOR_NO_BOMBS), each dungeon's songs but its own (DOOR_SONGS), the Song of Time
// where the map has no blue block. It could not tell those from a room's OWN: the dungeon's table asks Zelda's Lullaby
// on every way of 5 Shadow Temple checks (the Boss Key Chest and Bongo Bongo's heart among them), and those came out
// without. (So did the Bracelet of 13 Forest Temple checks, which the table asks for push blocks. Those need none in the
// remake: `asked` below takes the word out of the raw table as the rules do, and free_blocks.ts holds that.) Strict is safe: a room's own word stays, whatever the stand-in did. No removal
// is backed by a sighting in the game (they follow the original game's layout; the Song of Time's the map's data).
// Here, for every check of the adult dungeons that the table rules: each finished way holds one of the table's ways
// whole. Besides: a strength item where every way asks one, in every such dungeon; and in the Forest Temple and the Ice
// Cavern no Bracelet in any way of a check whose table names none while those rules are on (with the door Closed the stand-in's stays, as before).
//
// Widened 2026-12-23 (a review of the above), each part failing before its fix:
// 1. Din's Fire NOT shuffled (Magic Off: every preset) stays at its Great Fairy's fountain on Death Mountain Trail,
//    which asks Zelda's Lullaby and a way through its wall (the Bomb Bag, or the Megaton Hammer). A dungeon check
//    whose every table way names Din's Fire therefore asks those too: before, the word was dropped as if the fire
//    were free (only Dodongo's Cavern as an adult put the fountain back), so the Lullaby could be placed in the
//    Shadow Temple's Compass Chest, behind itself.
// 2. Dungeon rewards shuffled: a dungeon's ending is had by beating its boss, so each way of an ending holds a way
//    of its boss's Heart Container whole (before, the Deku Tree's ending asked nothing, the Forest Temple's no
//    Bracelet).
// 3. A temple a child is sent to (Mixed entrances with Ageless items): a check with an EMPTY child list is one he
//    cannot do, and its rule asks everything; the step takes nothing out of it (before, own [] protected nothing).
//    And his other checks hold one of the CHILD's table ways whole.
// 4. Two table ways, one of the Bomb Bag and one of the Bracelet: the step may take one out, never both (each was
//    tested against the full way, not against what the other had left).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe69, doorNeed } from "./observe69.ts";
import { presetSettings } from "../../mod/src/fixed.ts";
import { withVariants } from "../../mod/src/rulefiles.ts";
import { FS, waysOf } from "../src/py.ts";

const STRENGTH = "Progressive Strength Upgrade", AREAS = ["ForestTemple", "IceCavern"];
const rules65 = JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8"));
type Entry = { names: string[]; folder: string; kind: string; ways: Record<string, number>[] };
/** the raw table's entry as the rules ask it: an adult's ways without the Bracelet of the push blocks that need none (free_blocks.ts) */
const FREE = ["ForestTemple", "ShadowTemple", "WaterTemple"];
const asked = <E extends Entry>(e: E): E => (!FREE.includes(e.folder) ? e
  : { ...e, ways: e.ways.map(w => Object.fromEntries(Object.entries(w).filter(([n, l]) => !(n === STRENGTH && l === 1)))) });
const problems: string[] = [];
const seen = { looked: 0, bracelet: 0, none: 0, closed: 0, lullaby: 0, elsewhere: 0 };
// (Everything: the dungeons behind other doors. Only the two "holds a table way" looks there: another door's own
//  Bracelet is no room's. Seed 1 has the Forest Temple behind the Water Temple's door.)
for (const [name, settings, seed] of [["Standard", presetSettings(2, false), 1], ["Beginner", presetSettings(1, false), 1],
  ["Standard, Door of Time Open", { ...presetSettings(2, false), rando_open_door: 1 }, 1],
  ["Standard, Door of Time Closed", { ...presetSettings(2, false), rando_open_door: 0 }, 1],
  ["Everything", presetSettings(3, false), 1], ["Everything", presetSettings(3, false), 2], ["Everything", presetSettings(3, false), 3]] as const) {
  const run = observe69(seed, settings) as any;
  const elsewhere = name === "Everything";
  // A table way that names Din's Fire while the fire stays at its fountain (Magic Off) is no way of "nothing asked":
  // it is held only by a finished way that asks the fountain (the Lullaby; the Bomb Bag, or the Hammer and the Song
  // of Time). (Before, such a way counted as empty and always held: the Forest Temple's GS First Room, whose ways
  // are the Bow, the Hookshot, Din's Fire or the Bomb Bag, lost its Bomb Bag and behind another door asked nothing.)
  const fireStays = !run.made.progression.has("Item_DinFire");
  const lit = (w: any) => w.has("Item_Melody_ZeldaLullaby") && (w.has(run.raw.BB) || (w.has("Item_Hammer") && w.has("Item_Melody_TimeSong")));
  const fireHeld = (t: Record<string, number>, w: any) => !(fireStays && t["Dins Fire"] >= 1) || lit(w);
  const BR = run.raw.BR as string, BB = run.raw.BB as string, closed = settings.rando_open_door === 0;
  const dungeons = new Set<string>(run.raw.DOOR_ADULT_AREAS.a);   // (the dungeons only an adult enters: where the step takes words out)
  assert.ok(run.made.progression.has(BR) && run.made.progression.has(BB), "the Bracelet and the Bomb Bag are shuffled");
  const items = new Map<string, string>(run.raw.DUNGEON_AP_ITEMS);   // ("name|level" -> the item)
  const table = settings.rando_master_sword && rules65.dungeon.ms_by_actor ? rules65.dungeon.ms_by_actor : rules65.dungeon.by_actor;
  for (const [d, raw] of Object.entries(table) as [string, Entry][]) {
    const e = asked(raw);
    if (!e.ways.length || !dungeons.has(e.folder)) continue;
    const h = BigInt(d).toString(16).padStart(16, "0");
    const rule = run.made.needs.get(h) ?? (run.w.skulls.has(h) ? run.made.skullAsks(h, e.folder) : run.w.bosses.has(h) || run.w.pieces.has(h) ? run.made.heartAsks(h) : null);
    if (rule == null) continue;
    if (!elsewhere) seen.looked++;
    else seen.elsewhere++;
    if (!elsewhere && e.folder === "ShadowTemple" && e.ways.every(w => w["Zeldas Lullaby"] >= 1)) seen.lullaby++;
    const ways = waysOf(rule) as any[];
    // (the table's ways in the two words this is about, as the seed shuffles them)
    const own = e.ways.map(w => [...Object.entries(w)].map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i === BR || i === BB));
    const loose = ways.filter(w => !own.some((t, k) => t.every(i => w.has(i)) && fireHeld(e.ways[k], w)));
    if (AREAS.includes(e.folder) && loose.length) problems.push(`${name}: ${e.names[0]} (${h}): ${loose.length} of its ${ways.length} finished ways hold none of the table's ways' own Bracelet or Bomb Bag (the table: ${JSON.stringify(e.ways).slice(0, 160)})`);
    // ... and one of the table's ways whole, in the items the seed shuffles (so a way of "the Bomb Bag" alone is not
    // left asking nothing)
    const whole = e.ways.map(w => [...Object.entries(w)].map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i !== undefined && run.made.progression.has(i)));
    const empty = ways.filter(w => !whole.some((t, k) => t.every(i => w.has(i)) && fireHeld(e.ways[k], w)));
    if (empty.length) problems.push(`${name} ${seed}: ${e.names[0]} (${h}): a finished way holds no way of the table whole: ${empty[0].a.join(", ") || "(nothing asked)"}`);
    if (elsewhere) continue;
    if (e.ways.every(w => w[STRENGTH] >= 1)) {
      seen.bracelet++;
      const tiers = [1, 2, 3].map(l => items.get(`${STRENGTH}|${l}`)!);
      if (ways.some(w => !tiers.some(i => w.has(i)))) problems.push(`${name}: ${e.names[0]} (${h}): the table asks a strength item on every way and a finished way has none`);
    } else if (AREAS.includes(e.folder) && !e.ways.some(w => w[STRENGTH] >= 1)) {
      if (closed) { seen.closed++; continue; }
      seen.none++;
      if (ways.some(w => w.has(BR))) problems.push(`${name}: ${e.names[0]} (${h}): the table names no Bracelet and a finished way asks for it`);
    }
  }
}

// ---- the widened parts ----
const DIN = "Item_DinFire", ZL = "Item_Melody_ZeldaLullaby", HAMMER = "Item_Hammer", TIME = "Item_Melody_TimeSong";
const hex = (d: string) => BigInt(d).toString(16).padStart(16, "0");
const ruleOf = (run: any, h: string, folder: string) =>
  run.made.needs.get(h) ?? (run.w.skulls.has(h) ? run.made.skullAsks(h, folder) : run.w.bosses.has(h) || run.w.pieces.has(h) ? run.made.heartAsks(h) : null);
/** the adults' temples this seed sends a child to (who_does of needs.ts: the door is none an adult goes through) */
const childSent = (run: any): Set<string> => {
  const raw = run.raw, a = run.out.front.a, P = run.made.place;
  const adultDoors = (raw.ENTRANCE_ADULT_PASS as string[]).filter(d => !a[raw.ADULT_SHUT.get(d)]);
  const through = (door: string) => raw.ENTRANCE_ADULT.includes(door) || door === "DodongoCavern" || door === raw.SPIRIT || adultDoors.includes(door);
  return new Set((raw.ENTRANCE_ADULT as string[]).filter(d => P.doorOf.get(d) && !through(P.doorOf.get(d))));
};
/** the Tracker's rule for a heart that is no check; null where the rules do not know the heart at all (they throw) */
const heartAsked = (run: any, hh: string | undefined) => { try { return hh === undefined ? null : run.made.heartAsks(hh); } catch { return null; } };
const tableOf = (settings: any) => settings.rando_master_sword && rules65.dungeon.ms_by_actor ? rules65.dungeon.ms_by_actor : rules65.dungeon.by_actor;
const more = { fire: 0, fireRuns: 0, fireShuffled: 0, priced: 0, dear: 0, paid: 0, overFire: 0, overPaid: 0, songsOff: 0, endings: 0, endingsTemples: 0, everything: 0, childWays: 0, childTemples: 0 };
const fire: string[] = [], endings: string[] = [], child: string[] = [], unit: string[] = [];
const AGELESS = { ...presetSettings(3, false), rando_ageless_items: 1 };   // (Mixed entrances send a child to a temple only with these)

// 1. Din's Fire not shuffled
for (const [name, settings, seed] of [["Standard", presetSettings(2, false), 1], ["Beginner", presetSettings(1, false), 1],
  ["Everything", presetSettings(3, false), 1], ["Standard, Door of Time Open", { ...presetSettings(2, false), rando_open_door: 1 }, 1],
  ["Standard, Door of Time Closed", { ...presetSettings(2, false), rando_open_door: 0 }, 1],
  ["Everything, Ageless items", AGELESS, 1], ["Everything, Ageless items", AGELESS, 7]] as const) {
  const run = observe69(seed, settings) as any;
  const prog = run.made.progression, BB = run.raw.BB as string, kids = childSent(run), P = run.made.place;
  assert.ok(!prog.has(DIN) && prog.has(ZL) && prog.has(BB) && prog.has(HAMMER) && prog.has(TIME), name + ": Din's Fire is not shuffled; the Lullaby, the Bomb Bag and the Hammer are");
  more.fireRuns++;
  for (const [d, e] of Object.entries(tableOf(settings)) as [string, Entry & { child_ways?: Record<string, number>[] | null }][]) {
    if (e.folder === "DodongoCavern" && P.doorOf.has(e.folder)) continue;   // (an adult's Cavern has ways of its own: adult69.ts)
    const list = kids.has(e.folder) && e.child_ways != null ? e.child_ways : e.ways;
    if (!list.length || !list.every(w => w["Dins Fire"] >= 1)) continue;
    const h = hex(d), rule = ruleOf(run, h, e.folder);
    if (rule == null) continue;
    more.fire++;
    const bad = (waysOf(rule) as any[]).filter(w => !(w.has(ZL) && (w.has(BB) || (w.has(HAMMER) && w.has(TIME)))));
    if (bad.length) fire.push(`${name} ${seed}: ${e.names[0]} (${h}): every table way names Din's Fire, and ${bad.length} of its finished ways do not ask what the fountain asks (the Lullaby, and the Bomb Bag or the Hammer with the Song of Time): ${bad[0].a.join(", ")}`);
  }
  // (and the word itself is in no finished rule: nothing could ever give it)
  for (const [what, rules] of [["rule", run.made.needs], ["Tracker rule", run.tr.tneeds]] as const)
    for (const [id, rule] of rules) if (rule && (waysOf(rule) as any[]).some(w => w.has(DIN))) fire.push(`${name} ${seed}: ${id}: the ${what} still names Din's Fire, which no place gives`);
}
// ... and with Magic SHUFFLED the fire is an item of the seed: the word itself stays in those rules, as before
{
  const settings = { ...presetSettings(2, false), rando_magic: 1 }, run = observe69(1, settings) as any;
  assert.ok(run.made.progression.has(DIN), "Magic shuffled: Din's Fire is an item of the seed");
  for (const [d, e] of Object.entries(tableOf(settings)) as [string, Entry][]) {
    if (!e.ways.length || !e.ways.every(w => w["Dins Fire"] >= 1)) continue;
    const h = hex(d), rule = ruleOf(run, h, e.folder);
    if (rule == null) continue;
    more.fireShuffled++;
    if ((waysOf(rule) as any[]).some(w => !w.has(DIN))) fire.push(`Standard, Magic shuffled: ${e.names[0]} (${h}): every table way names Din's Fire, and a finished way does not ask for the item`);
  }
}

// ... the fountain's price (shop prices Off, Great Fairy prices of their own: a fire of up to 750 rupees): the
// forty seeds are made; where the price is past a child's purse the wallets are items of the seed, every such
// check's way asks one, and no rule of the seed asks a wallet that is no item of it. An overworld way that names
// the fire pays too. No overworld check has the fire on every way, and the finished ways are not told apart by
// their table way here, so only this much is seen: with shop prices Off nothing else in the overworld asks a
// wallet, and of the checks with a fire way some finished ways do (none did).
{
  const settings = { ...presetSettings(2, false), rando_shops: 0, rando_shop_shelves: 0, rando_fairy_prices: 2, rando_light_arrows: 0 };
  const over = withVariants(65, JSON.parse(readFileSync(new URL("../../mod/data/rules65.json", import.meta.url), "utf8")),
    (p: string) => JSON.parse(readFileSync(new URL("../../mod/" + p, import.meta.url), "utf8"))).overworld.variants;
  for (let seed = 1; seed <= 40; seed++) {
    const run = observe69(seed, settings) as any;   // (throws where the seed is not made)
    // (made as first drawn: before, every arrangement with a dear fire failed in the fill, the Shadow Temple's
    //  checks asking a wallet no place gives, until one drew a cheap fire; seconds a seed, so the first ends this)
    if (run.out.tries !== 0) { fire.push(`price, seed ${seed}: made only at arrangement ${run.out.tries} (${run.out.retries.join("; ").slice(0, 200)}): its first, with the fire it drew, was refused`); break; }
    const prog = run.made.progression, price = new Map<string, number>(run.out.decisions.fairyPrices).get("Dm_FairyFountain_Din")!;
    const wallets = (run.raw.SHOP_GATES.a as string[]).filter(i => i.includes("Wallet"));
    assert.ok(!prog.has(DIN) && price > 0 && wallets.length >= 2, "the fire stays and has a price");
    more.priced++;
    for (const [id, rule] of run.made.needs) if (rule) for (const w of waysOf(rule) as any[]) {
      const lost = wallets.filter(i => w.has(i) && !prog.has(i));
      if (lost.length) { fire.push(`price, seed ${seed} (Din's Fire for ${price}): ${id} asks ${lost.join(", ")}, no item of the seed`); break; }
    }
    if (price <= 200) continue;   // (the purse he starts with holds it)
    more.dear++;
    if (!wallets.some(i => prog.has(i))) { fire.push(`price, seed ${seed}: Din's Fire costs ${price} and no wallet is an item of the seed`); continue; }
    for (const [d, e] of Object.entries(tableOf(settings)) as [string, Entry][]) {
      if (!e.ways.length || !e.ways.every(w => w["Dins Fire"] >= 1)) continue;
      const h = hex(d), rule = ruleOf(run, h, e.folder);
      if (rule == null) continue;
      more.paid++;
      if ((waysOf(rule) as any[]).some(w => !wallets.some(i => w.has(i)))) fire.push(`price, seed ${seed}: ${e.names[0]} (${h}): Din's Fire costs ${price} and a finished way asks no wallet`);
    }
    const a = run.out.front.a, forest = a.open_deku && a.open_forest ? "open" : a.open_forest ? "closed_deku" : "closed";
    const V = over[`${forest},${a.gate_open ? "open" : "zelda"},${a.door_song && !a.open_door ? "s" : a.open_door ? "1" : "0"}${a.master_sword && a.open_door ? ",ms" : ""}`];
    assert.ok(V, "the overworld's table for these settings");
    for (const [d, e] of Object.entries(V.by_actor) as [string, { names?: string[]; ways: Record<string, number>[] }][]) {
      if (!e.ways.some(w => w["Dins Fire"] >= 1)) continue;
      const h = hex(d), rule = run.made.needs.get(h) ?? (run.w.skulls.has(h) ? run.made.skullAsks(h) : null);
      if (rule == null) continue;
      more.overFire++;
      if ((waysOf(rule) as any[]).some(w => wallets.some(i => w.has(i)))) more.overPaid++;
    }
  }
}
// ... and with the songs not shuffled (the Default preset): the Lullaby is Impa's lesson and no item, so the fountain
// is the Bomb Bag, or the Hammer; an instrument where those are shuffled
{
  const settings = presetSettings(4, false), run = observe69(1, settings) as any;
  const prog = run.made.progression, BB = run.raw.BB as string, OC = run.raw.OCARINA as string;
  assert.ok(!prog.has(DIN) && !prog.has(ZL) && prog.has(BB), "Default: Din's Fire and the Lullaby are no items of the seed, the Bomb Bag is");
  for (const [d, e] of Object.entries(tableOf(settings)) as [string, Entry][]) {
    if (!e.ways.length || !e.ways.every(w => w["Dins Fire"] >= 1) || run.made.place.doorOf.has(e.folder)) continue;
    const h = hex(d), rule = ruleOf(run, h, e.folder);
    if (rule == null) continue;
    more.songsOff++;
    const bad = (waysOf(rule) as any[]).filter(w => !((w.has(BB) || w.has(HAMMER)) && (!prog.has(OC) || w.has(OC))));
    if (bad.length) fire.push(`Default (songs not shuffled): ${e.names[0]} (${h}): every table way names Din's Fire, and a finished way asks neither the Bomb Bag nor the Hammer (or no instrument): ${bad[0].a.join(", ")}`);
  }
  for (const [what, rules] of [["rule", run.made.needs], ["Tracker rule", run.tr.tneeds]] as const)
    for (const [id, rule] of rules) if (rule && (waysOf(rule) as any[]).some(w => w.has(DIN))) fire.push(`Default: ${id}: the ${what} still names Din's Fire, which no place gives`);
}

// 2. the dungeons' endings
for (const [name, settings] of [["Standard, rewards", { ...presetSettings(2, false), rando_dungeon_rewards: 1 }],
  ["Standard, rewards, Door Open", { ...presetSettings(2, false), rando_dungeon_rewards: 1, rando_open_door: 1 }],
  ["Standard, rewards, Door Closed", { ...presetSettings(2, false), rando_dungeon_rewards: 1, rando_open_door: 0 }],
  ["Everything, rewards", { ...presetSettings(3, false), rando_dungeon_rewards: 1 }],
  // (the hearts no checks of the seed: the endings read the boss's rule all the same. Seen here for the three
  //  stones' bosses by their rule-only entries, which the loader keeps (stoneRoutes): the Tracker's heartAsks is
  //  asked after the Boss Keys' waits and differs from the fill's rule for those; for the five temples by heartAsks)
  ["Everything, rewards, Heart Pieces off", { ...presetSettings(3, false), rando_dungeon_rewards: 1, rando_heart_pieces: 0 }],
  ["Standard, rewards, Heart Pieces off, Songs off, Door Open", { ...presetSettings(2, false), rando_dungeon_rewards: 1, rando_heart_pieces: 0, rando_songs: 0, rando_open_door: 1 }]] as const) {
  const run = observe69(1, settings) as any;
  assert.equal(run.made.place.endings.length, 8, name + ": the eight endings are checks");
  for (const [dungeon, [key]] of run.raw.BOSS_HEARTS as Map<string, [string, string]>) {
    // (no import of needs.ts here: observe69 must be the first to load it)
    const e = [...run.made.place.gifts].find(([, g]: [string, { key: string }]) => g.key === key)?.[0] as string, bossName = run.raw.TEMPLE_BOSSES.get(dungeon) ?? run.raw.STONE_BOSSES.get(dungeon);
    // (with Heart Pieces Off the seed lists no boss's heart: by its name in the dungeons' table then)
    const hh = ([...run.w.bosses].find(([, f]: [string, string]) => f === dungeon)?.[0]
      ?? (Object.entries(tableOf(settings)) as [string, Entry][]).filter(([, t]) => t.names.length === 1 && t.names[0] === bossName).map(([d]) => hex(d))[0]) as string | undefined;
    const inSeed = hh !== undefined && run.made.needs.has(hh);
    // (a temple's heart that is no check: the Tracker's rule for it, heartAsks, which has the three-stones wait of
    //  Songs Off with the door open; the ending holds a way of it whole all the same)
    const end = run.made.needs.get(e), heart = inSeed ? run.made.needs.get(hh) : run.stoneRoutes.get(dungeon) ?? heartAsked(run, hh);
    if (!inSeed && !run.stoneRoutes.has(dungeon)) more.endingsTemples++;
    if (end == null || heart == null) { endings.push(`${name}: ${key}: no rule for the ending or for its boss's heart`); continue; }
    more.endings++;
    const hearts = waysOf(heart) as any[];
    const loose = (waysOf(end) as any[]).filter(w => !hearts.some(t => t.a.every((i: string) => w.has(i))));
    if (loose.length) endings.push(`${name}: ${key}: ${loose.length} of the ending's ways hold no way of its boss's heart whole: {${loose[0].a.join(", ")}} against the heart's {${hearts[0].a.join(", ")}}`);
  }
}

// 3. a temple a child is sent to
for (const seed of [1, 3, 7]) {
  const run = observe69(seed, AGELESS) as any;
  const kids = childSent(run), prog = run.made.progression;
  const items = new Map<string, string>(run.raw.DUNGEON_AP_ITEMS);
  if (kids.size) more.childTemples++;
  for (const [d, e] of Object.entries(tableOf(AGELESS)) as [string, Entry & { child_ways?: Record<string, number>[] | null }][]) {
    if (!kids.has(e.folder) || e.child_ways == null) continue;
    const h = hex(d), rule = ruleOf(run, h, e.folder);
    if (rule == null) continue;
    const ways = waysOf(rule) as any[];
    if (!e.child_ways.length) {   // (he cannot do it: the rule asks everything, and the step takes nothing out)
      more.everything++;
      const out = [run.raw.BM, run.raw.SSC, run.raw.BB, run.raw.BR].filter((i: string) => prog.has(i) && ways.some(w => !w.has(i)));
      if (out.length) child.push(`seed ${seed}: ${e.names[0]} (${h}) in ${e.folder}, which a child is sent to and cannot do: its "everything" lost ${out.join(", ")}`);
      continue;
    }
    more.childWays++;
    // (but for the Kokiri Sword: with the forest and the Deku Tree open, stick_need takes it out of every rule, a
    //  table way's own too, as Deku Sticks fight in its place. Another step's doing, not looked at here.)
    const whole = e.child_ways.map(w => Object.entries(w).map(([n, l]) => items.get(`${n}|${l}`)).filter((i): i is string => i !== undefined && prog.has(i) && i !== run.raw.S));
    const empty = ways.filter(w => !whole.some(t => t.every(i => w.has(i))));
    if (empty.length) child.push(`seed ${seed}: ${e.names[0]} (${h}) in ${e.folder}: a finished way holds no way of the CHILD's table whole: ${empty[0].a.join(", ") || "(nothing asked)"}`);
  }
}

// 3 and 4 at the step itself (door_need as the last seed left it: Standard, the door by the Song of Time)
{
  const run = observe69(1, presetSettings(2, false)) as any;
  const step = doorNeed() as (need: FS, adultOnly: boolean, openForest?: boolean, area?: string | null, song?: boolean, swordAsked?: boolean, own?: FS[] | null) => FS;
  const BB = run.raw.BB as string, BR = run.raw.BR as string, BM = run.raw.BM as string;
  const grownUp = (run.raw.ADULT as FS).or([BB, BR, BM]);
  assert.ok(!step(grownUp, true, true, "ForestTemple", false, false, null).meets([BB, BR, BM]), "with no table row the step takes the Bomb Bag, the Bracelet and the Boomerang out in the Forest Temple");
  const two = step(grownUp, true, true, "ForestTemple", false, false, [new FS([BB]), new FS([BR])]);
  if (!two.has(BB) && !two.has(BR)) unit.push("table ways {Bomb Bag} and {Bracelet}: the step took out both, and the way left holds neither table way");
  if (two.has(BM)) unit.push("table ways {Bomb Bag} and {Bracelet}: the Boomerang, which no table way asks, stayed");
  const none = step(grownUp, true, true, "ForestTemple", false, false, []);
  const gone = grownUp.a.filter(i => !none.has(i));
  if (gone.length) unit.push(`an empty table list (a check he cannot do): the step took out ${gone.join(", ")}`);
  const one = step(grownUp, true, true, "ForestTemple", false, false, [new FS([BR])]);
  if (!one.has(BR) || one.has(BB) || one.has(BM)) unit.push("table way {Bracelet}: the Bracelet stays, the Bomb Bag and the Boomerang go: got " + one.a.join(", "));
}

// (each list's first lines and its count)
const head = (xs: string[]) => (xs.length > 4 ? [...xs.slice(0, 4).map(x => x.slice(0, 400)), `... ${xs.length} in all`] : xs.map(x => x.slice(0, 400)));
assert.deepEqual({ door: head(problems), fire: head(fire), endings: head(endings), child: head(child), unit }, { door: [], fire: [], endings: [], child: [], unit: [] });
assert.ok(seen.looked >= 300 && seen.bracelet >= 20 && seen.none >= 70 && seen.closed >= 5 && seen.lullaby >= 15 && seen.elsewhere >= 250, JSON.stringify(seen));
assert.ok(more.fireRuns === 7 && more.fire >= 120 && more.fireShuffled >= 15 && more.priced === 40 && more.dear >= 10 && more.paid >= 150 && more.overFire >= 50 && more.overPaid >= 20 && more.songsOff >= 10 && more.endings === 48 && more.endingsTemples === 10 && more.everything >= 3 && more.childWays >= 20 && more.childTemples >= 2, JSON.stringify(more));
console.log("door_own: ok", JSON.stringify(seen), JSON.stringify(more));
