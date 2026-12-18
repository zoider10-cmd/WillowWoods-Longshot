// Tests only (setting `buyDrive`): the Kokiri shop's shelves bought in the real game, stage D seen working in play, and
// bug 207 looked at (share/bugs.md 207, Longshot #3656: a Heart Container bought from a shelf, the hearts' row drawn with
// an empty heart between full ones).
//
// The entry puts Link 2 m from the shopkeeper facing him, fills his rupees and sets his life, and says so ("buy: try N
// at the counter: ..."); the real-game test (test/buy.test.ts) presses the talk, the browse, the cursor's moves and the
// sale, then B until back in play; the entry then judges the try by what Link paid and gained, and logs it. The shelves
// are the test pins' (`pins`: "kokiri_4=Item_Boomerang@11;kokiri_2=Obj_Heart_Container@12;..."), each at its own price,
// so the rupees paid say which shelf was bought (the Checks page names the seed's items, not the pins', so the sales
// watch is not asked). The willow-woods mod's scn_items-shelves.ts / scn_dungeon-items-anywhere.ts found the way:
// the greeting has one page or two, so each sale is tried up to four times, two pages, one, two, one.
//
// Goals, in turn: (1) a shelf of another item: it reaches the pouch (items.held) and the rupees go down by its price;
// (2) a Heart Container with hearts missing and (3) one at full hearts: Link's most life and life before and after,
// right after the sale, a second later and after a map change, each with a picture of the HUD. The pictures are the
// runner's (tools/w2run.py): a "buy: SHOT <name>" line asks it for one over the control bridge
// (HOS_CONTROL, `mod shot`), as the tracker's and the pots' runners take theirs: no permission of the mod's for a test's
// need ("buy-hc1-now", "buy-hc1-1s", "buy-hc1-map", the same for hc2).

import { flags, state, update } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { list, setRotation } from "longshot/actors";
import { read } from "longshot/content";
import { travel } from "longshot/world";
import { held } from "longshot/items";
import log from "longshot/log";
import type { ShopPlan } from "./shops.ts";
import { shelfReport } from "./shelfwatch.ts";

type V3 = [number, number, number];
const SHOP_MAP = "KokiriForest_Child";
/** a map away from the shop and back, for the "after a map change" look */
const AWAY_MAP = "KakarikoVillage_Child";
const HEART = "Obj_Heart_Container";
/** the cursor's way from the bottom-left shelf (HOME) to each Kokiri shelf by its id's number (kokiri_N: the game's
 *  ShopItemIndex N there): the bottom row 2, 3, 6, 7, the top row 0, 1, 4, 5, as w2shops12's and 13's pictures show
 *  them (HOME and no more bought kokiri_2's Heart Container; HOME and RIGHT twice kokiri_6's Iron Boots). (The
 *  willow-woods scenarios' records number the shelves by their place in the goods list, not by these ids.) */
const HOME = ["DOWN", "LEFT", "LEFT", "LEFT"];
const MOVES: Readonly<Record<number, readonly string[]>> = {
  2: [], 3: ["RIGHT"], 6: ["RIGHT", "RIGHT"], 7: ["RIGHT", "RIGHT", "RIGHT"],
  0: ["UP"], 1: ["UP", "RIGHT"], 4: ["UP", "RIGHT", "RIGHT"], 5: ["UP", "RIGHT", "RIGHT", "RIGHT"],
};
/** no goal for the "other item": a rupee (at 99 rupees the wallet is full and the keeper sells none: w2shops13's tries 5
 *  to 8), nor a bundle (counted as ammunition, not held) */
const NOT_A_GOAL = /Rupee|Bundle/;
const PAGES = [2, 1, 2, 1];
const RUPEES = 99;

interface Goal { readonly key: string; readonly index: number; readonly item: string; readonly price: number; readonly hurt: boolean | null }

/** The drive's goals from the plan's Kokiri shelves: another item first, then two Heart Containers (hurt, then full). */
export function buyGoals(sh: ShopPlan): Goal[] {
  const kokiri = sh.S.filter((s) => s.id.startsWith("kokiri_")).map((s) => ({ key: s.id, index: Number(s.id.slice(7)), item: s.item, price: s.price }))
    .filter((s) => MOVES[s.index] !== undefined).sort((a, b) => a.index - b.index);
  const other = kokiri.filter((s) => s.item !== HEART && !NOT_A_GOAL.test(s.item) && s.price <= RUPEES).sort((a, b) => MOVES[a.index].length - MOVES[b.index].length)[0];
  const hearts = kokiri.filter((s) => s.item === HEART && s.price <= RUPEES).sort((a, b) => MOVES[a.index].length - MOVES[b.index].length);
  return [...(other ? [{ ...other, hurt: null }] : []), ...hearts.slice(0, 2).map((s, k) => ({ ...s, hurt: k === 0 }))];
}

/** The moves and pages of a goal's try (the test presses them). */
export function tryWords(goal: Goal, t: number): string {
  return `moves ${[...HOME, ...MOVES[goal.index]].join(",")} pages ${PAGES[t % PAGES.length]}`;
}

const frame = (): Promise<void> => new Promise((resolve) => { const s = update.on(() => { s.off(); resolve(); }); });
async function seconds(n: number): Promise<void> {
  const until = Date.now() + n * 1000;
  while (Date.now() < until) await frame();
}
/** in play, no load, for `n` seconds together (at most `limit`) */
async function settled(n: number, limit = 120): Promise<boolean> {
  const end = Date.now() + limit * 1000;
  let since = 0;
  while (Date.now() < end) {
    await frame();
    const st = state();
    if (st.mode !== "play" || st.loading) { since = 0; continue; }
    if (!since) since = Date.now();
    if (Date.now() - since >= n * 1000) return true;
  }
  return false;
}
async function goTo(map: string): Promise<boolean> {
  for (let k = 0; k < 4; k++) {
    if (state().map === map && await settled(2, 30)) return true;
    const r = await travel(map).catch((e) => ({ done: false, why: String(e) }));
    if (!r.done) log.warn(`buy: travel to ${map}: ${(r as { why?: string }).why ?? "refused"}`);
    await seconds(9);   // (one travel every 8 s)
    if (state().map === map && await settled(3, 60)) return true;
  }
  return false;
}
/** setPosition asked each frame until it takes (as Go there does), then Link turned to `face` for half a second */
async function put(at: V3, face: V3 | null): Promise<boolean> {
  for (let k = 0; k < 300; k++) {
    if (setPosition({ x: at[0], y: at[1], z: at[2] })) break;
    if (k === 299) return false;
    await frame();
  }
  await frame();
  for (let k = 0; face && k < 30; k++) {
    const me = list({ type: "Player", limit: 1 })[0], p = player.state()?.position;
    if (me && p) setRotation(me.actor, { yaw: (Math.atan2(face[0] - p.x, face[2] - p.z) * 180) / Math.PI, pitch: 0, roll: 0 });
    await frame();
  }
  return true;
}
const life = (): string => { const s = player.state(); return `most life ${s?.maxLife ?? "?"}, life ${s?.life ?? "?"}`; };
/** a picture asked of the runner (its log watch takes it over the control bridge within a second), then held still a
 *  moment for it */
async function shot(name: string): Promise<void> {
  log.info(`buy: SHOT ${name} (${life()})`);
  await seconds(1.5);
}

/** On while the shop's shelves are up to choose from (the willow-woods shelves scenario's SHOP_FLAG) */
const BROWSING = "UI_IsShopRecoveryNotice";
/** The keeper and shelf set a map shows: the full one once true, the short-stock one before (the map's Presence) */
const DEKU_TREE = "Meet_DekuTree_IsAfter_Step02_Exp";
/** Scenes a new game's Kokiri Forest plays at every way in until done (Saria's goodbye on the bridge, her gift): marked
 *  played, so the trip away and back (bug 207's map change) is not stopped by them (scn_lib.ts quiet()) */
const QUIET = ["HavePlayedEvent.Dm_Kokiri_0155", "HavePlayedEvent.Dm_Kokiri_0150"];

/** The buy drive (tests only), on a NEW GAME of the seed (the runner's W2_NEWGAME: the shelves' flags and the keeper as
 *  a player has them; before the Deku Tree's second step, Meet_DekuTree_IsAfter_Step02_Exp, the keeper is the
 *  short-stock one, Npc_Kokiri_001_Shop_Child_ShortStock, as the map's Presence has it). */
export async function buyDrive(sh: ShopPlan | undefined): Promise<void> {
  if (!sh) { log.warn("buy: the seed has no shops"); return; }
  const goals = buyGoals(sh);
  log.info(`buy: goals ${goals.map((g) => `${g.key}=${g.item}@${g.price}${g.hurt === null ? "" : g.hurt ? " hurt" : " full"}`).join("; ") || "none"}`);
  if (goals.length < 3) log.warn("buy: wanted another item and two Heart Containers on the Kokiri shelves (test pins: pins kokiri_4=Item_Boomerang@11;kokiri_2=Obj_Heart_Container@12;kokiri_5=Obj_Heart_Container@13)");
  // (the first frame in play, said: the runner drives a new game from the title until it sees this line)
  for (let k = 0; k < 36000 && state().mode !== "play"; k++) await frame();
  log.info(`buy: in play (${state().map})`);
  if (!(await settled(3, 600))) { log.warn("buy: never in play"); log.info("buy: end"); return; }
  for (const q of QUIET) if (flags.has(q) && !flags.get(q)) flags.set(q, 1);
  // where the shop is: its first shelf of the plan in the map files
  const f = sh.F.findIndex((file) => file.includes(`/${SHOP_MAP}_`));
  // (the middle of its shelves: the keeper stands in front of them, the customer 2 m further on; one shelf alone, at a
  //  row's end, would turn that 2 m along the counter)
  const placed = (await read.placements(SHOP_MAP)) ?? [];
  const ats = sh.P.filter((x) => x[0] === f && sh.S[x[2]].id.startsWith("kokiri_"))
    .map((x) => placed.find((y) => y.id === x[1].padStart(16, "0"))?.position).filter((x) => !!x);
  const shelfAt = ats.length ? [0, 1, 2].map((i) => ats.reduce((n, a) => n + a![i], 0) / ats.length) as V3 : undefined;
  if (!shelfAt) { log.warn("buy: the Kokiri shop's shelf not found"); log.info("buy: end"); return; }
  let tryNo = 0;
  for (const [g, goal] of goals.entries()) {
    const tag = goal.hurt === null ? "item" : `hc${g}`;
    let done = false;
    for (let t = 0; t < PAGES.length && !done; t++) {
      if (!(await goTo(SHOP_MAP))) { log.warn(`buy: ${tag}: never in ${SHOP_MAP}`); break; }
      // (put by the shelves first, so that the keeper is near enough to be listed; then 2 m from him, facing him)
      await put([shelfAt[0], shelfAt[1] + 0.2, shelfAt[2] + 1.5], null);
      await seconds(1);
      const p = player.state()?.position;
      const keeper = p ? list({ type: "NpcCommon", near: { position: p, within: 10 }, nearest: true, limit: 8 }).find((a) => /Shop/.test(a.file) && a.position) : undefined;
      if (!keeper?.position) { log.warn(`buy: ${tag}: no shopkeeper near the shelf`); break; }
      const k: V3 = [keeper.position.x, keeper.position.y, keeper.position.z];
      // (the shelves stand behind him: Link goes to the counter's other side, away from them; w2shops6 put him by the
      //  shelves, behind the counter, where A starts no talk)
      const dx = k[0] - shelfAt[0], dz = k[2] - shelfAt[2], n = Math.hypot(dx, dz) || 1;
      await put([k[0] + (dx / n) * 2, k[1], k[2] + (dz / n) * 2], k);
      const at = player.state()?.position;
      log.info(`buy: Link at ${at ? [at.x, at.y, at.z].map((v) => v.toFixed(2)).join(",") : "?"}, the keeper (${keeper.file}) at ${k.map((v) => v.toFixed(2)).join(",")}, the shelves' middle at ${shelfAt.map((v) => v.toFixed(2)).join(",")}`);
      // (w2shops10: the shelves empty with their flags true in the new game's first save: each shelf's flag live and
      //  whether its actor stands by the shelves, said at each try)
      const by = list({ near: { position: { x: shelfAt[0], y: shelfAt[1], z: shelfAt[2] }, within: 4 }, limit: 64 });
      const rep = shelfReport(sh, "kokiri", (n) => (flags.has(n) ? (flags.get(n) ? 1 : 0) : undefined), by);
      log.info(`buy: try ${tryNo + 1} shelves: ${DEKU_TREE} ${flags.has(DEKU_TREE) ? (flags.get(DEKU_TREE) ? 1 : 0) : "none"}; ${rep.line}`);
      if (tryNo === 0) await shot("buy-shelves");   // (the shelves behind him, before the first talk)
      // his rupees and life as the goal asks
      const before = player.state();
      const most = before?.maxLife ?? 12;
      const want = goal.hurt === true ? Math.max(4, most - 8) : most;
      player.set({ rupees: RUPEES, ...(goal.hurt === null ? {} : { life: want }) });
      await seconds(0.5);
      const was = { rupees: player.state()?.rupees ?? null, held: held(goal.item) ?? null, most: player.state()?.maxLife ?? null, life: player.state()?.life ?? null };
      tryNo++;
      log.info(`buy: try ${tryNo} at the counter: ${tag} ${goal.key}=${goal.item}@${goal.price}: ${tryWords(goal, t)}; before: rupees ${was.rupees}, held ${was.held}, ${life()}`);
      // the test talks and buys; back in play, settled
      const left = Date.now();
      while (state().mode === "play" && Date.now() - left < 30000) await frame();
      if (state().mode === "play") { log.warn(`buy: try ${tryNo}: no talk began in 30 s`); log.info(`buy: try ${tryNo} done: nothing`); continue; }
      // (the test presses A through the keeper's lines, however many pages, until the shelves are up: said here)
      const talk = Date.now();
      while (!(flags.has(BROWSING) && flags.get(BROWSING)) && state().mode !== "play" && Date.now() - talk < 60000) await frame();
      if (flags.has(BROWSING) && flags.get(BROWSING)) {
        log.info(`buy: try ${tryNo} browsing (the shelves up after ${((Date.now() - talk) / 1000).toFixed(1)} s)`);
        // (the shelves face on, for the owner to see the items' poses: asked at once, not waited for, the test's first
        //  move coming 3 s after the shelves are up)
        if (tryNo === 1) log.info(`buy: SHOT buy-browse (${life()})`);
      }
      else log.warn(`buy: try ${tryNo}: the shelves never came up (${state().mode === "play" ? "back in play" : "60 s"})`);
      if (!(await settled(0.2, 180))) { log.warn(`buy: try ${tryNo}: not back in play`); break; }
      const now = { rupees: player.state()?.rupees ?? null, held: held(goal.item) ?? null };
      const paid = was.rupees !== null && now.rupees !== null ? was.rupees - now.rupees : null;
      done = paid === goal.price;
      log.info(`buy: try ${tryNo} done: ${tag}: paid ${paid} (${was.rupees} -> ${now.rupees}), ${goal.item} held ${was.held} -> ${now.held}; ` +
        `${done ? "the goal's shelf" : paid ? "another shelf (by its price)" : "nothing bought"}; before ${was.most}/${was.life}, now ${life()}`);
      if (!done || goal.hurt === null) continue;
      // bug 207: the hearts' row right after, a second later (the first picture's wait and this) and after a map change
      await shot(`buy-${tag}-now`);
      await shot(`buy-${tag}-1s`);
      log.info(`buy: ${tag} a second on: ${life()}`);
      if (await goTo(AWAY_MAP)) {
        await seconds(1);
        await shot(`buy-${tag}-map`);
        log.info(`buy: ${tag} after a map change (${AWAY_MAP}): ${life()}`);
      } else log.warn(`buy: ${tag}: never got to ${AWAY_MAP}`);
    }
    log.info(`buy: ${tag} ${goal.key}: ${done ? "bought" : "not bought"}`);
  }
  log.info("buy: end");
}
