// Tests only (setting `cwDrive`): bugs 57 and 58 seen in the real game, on a NEW GAME of the seed (the runner's
// W2_NEWGAME). test/cw.test.ts presses what this asks ("cw: ask <button> <frames>") and the runner takes the pictures
// ("w2d: SHOT <name>", over the control bridge).
//
//  1. The wheel (bug 57, src/wheel.ts): what young Link can use on the wheel at the start; one item given (the
//     Boomerang): it goes on the button without the pause menu (a picture), ZR uses it (a picture), R held opens nothing
//     (one item: the game's count); a second item given (an empty bottle): the Boomerang stays the choice, R held opens
//     the wheel (a picture). The test then switches his age: the adult's own one usable item (the bottle) goes on.
//  2. The clock (bug 58, flags.ts CLOCK_FREE): young Link in Hyrule Field, the clock logged every 10 s until it is past
//     15:00 (and a picture), or the time given (setting cwClockSeconds) runs out.

import { flags, state, update } from "longshot/game";
import player, { setPosition } from "longshot/player";
import { grant, nativeItemEligible, nativeItemSelected } from "longshot/items";
import { destinations, travel } from "longshot/world";
import settings from "longshot/settings";
import log from "longshot/log";
import { WHEEL_ITEMS } from "./wheel.ts";

const SEND_OFF = "HavePlayedEvent.Dm_HrlField_0020";
const FIELD = "HyruleField";
/** where earlier drives put young Link in Hyrule Field (the willow-woods scenarios' scn_night-sound.ts) */
const FIELD_AT = { x: -152.2, y: 162.0, z: 266.6 };
const ONE = "Item_Boomerang", TWO = "Item_Bottle";

const say = (s: string): void => log.info(`cw: ${s}`);
const frame = (): Promise<void> => new Promise((resolve) => { const s = update.on(() => { s.off(); resolve(); }); });
async function seconds(n: number): Promise<void> {
  const until = Date.now() + n * 1000;
  while (Date.now() < until) await frame();
}
/** in play, not loading, for n seconds together (false: not within `within` seconds) */
async function settled(n: number, within: number): Promise<boolean> {
  const end = Date.now() + within * 1000;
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
const ans = (f: () => boolean | null): string => { try { return String(f()); } catch (e) { return `error ${e}`; } };
const flagWord = (n: string): string => (flags.has(n) ? String(flags.get(n) ? 1 : 0) : "none");
const clock = (): number | null => { try { return state().timeOfDay ?? null; } catch { return null; } };
const hhmm = (h: number | null): string => (h === null ? "null" : `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")} (${h.toFixed(3)})`);

/** The wheel's items Link's age can use now, and the one assigned. */
function wheelNow(): string {
  const usable: string[] = [], on: string[] = [];
  for (const n of WHEEL_ITEMS) {
    try { if (nativeItemEligible(n)) usable.push(n); if (nativeItemSelected(n)) on.push(n); } catch { /* */ }
  }
  return `age ${state().age}; usable [${usable.join(", ")}]; assigned [${on.join(", ")}]`;
}
async function shot(name: string): Promise<void> {
  log.info(`w2d: SHOT ${name}`);
  await seconds(1.5);
}
async function ask(button: string, frames: number, then: number): Promise<void> {
  say(`ask ${button} ${frames}`);
  await seconds(then);
}
async function give(item: string): Promise<void> {
  const r = await Promise.race([grant(item).then((x) => JSON.stringify(x), (e) => `refused: ${e}`), seconds(20).then(() => "no answer in 20 s")]);
  say(`gave ${item}: ${r}`);
  await settled(3, 120);   // (its get scene: the test presses A through it)
  await seconds(3);   // (the wheel's look: every 20 frames)
}

export async function cwDrive(): Promise<void> {
  for (let k = 0; k < 36000 && state().mode !== "play"; k++) await frame();
  say(`in play (${state().map})`);
  if (!(await settled(3, 600))) { say("never in play"); say("end"); return; }
  say(`flags: ${SEND_OFF} ${flagWord(SEND_OFF)}, HyruleField_ArriveEntrance ${flagWord("HyruleField_ArriveEntrance")}; clock ${hhmm(clock())}`);

  // 1. the wheel
  say(`wheel at the start: ${wheelNow()}`);
  await give(ONE);
  say(`wheel with ${ONE}: ${wheelNow()}; ${ONE} selected ${ans(() => nativeItemSelected(ONE))}`);
  await shot("cw-one-item");
  await ask("zr", 6, 1);
  await shot("cw-zr-used");
  await seconds(3);
  await ask("r", 150, 1.2);
  await shot("cw-r-one-item");
  await seconds(2);
  await give(TWO);
  say(`wheel with ${TWO}: ${wheelNow()}; ${ONE} selected ${ans(() => nativeItemSelected(ONE))}`);
  await ask("r", 150, 1.2);
  await shot("cw-r-two-items");
  await seconds(3);
  say("ask age adult");   // (the test switches his age: wheel.ts looks again)
  for (let k = 0; k < 120 && state().age !== "adult"; k++) await seconds(1);
  await settled(3, 120);
  await seconds(3);
  say(`wheel as an adult: ${wheelNow()}`);
  await shot("cw-adult");
  say("ask age child");
  for (let k = 0; k < 120 && state().age !== "child"; k++) await seconds(1);
  await settled(3, 120);
  await seconds(3);
  say(`wheel as a child again: ${wheelNow()}`);

  // 2. the clock
  // (a destination by its map: travel takes the Teleport list's names or a map's, "HyruleField" alone is neither)
  let field = "HyruleField_Child";
  try { field = destinations().find((d) => d.child?.startsWith(FIELD))?.child ?? field; } catch { /* */ }
  say(`to ${field}`);
  for (let k = 0; k < 4 && !String(state().map).startsWith(FIELD); k++) {
    let r: { done: boolean; why?: string | null };
    try { r = await travel(field); } catch (e) { r = { done: false, why: String(e) }; }
    if (!r.done) say(`travel: ${(r as { why?: string }).why ?? "refused"}`);
    await seconds(9);
    await settled(3, 60);
  }
  for (let k = 0; k < 300 && !setPosition(FIELD_AT); k++) await frame();
  await settled(2, 30);
  const limit = Number(settings.get("cwClockSeconds") ?? 900) || 900;
  const t0 = Date.now(), h0 = clock();
  say(`clock in ${state().map}: ${hhmm(h0)}; ${SEND_OFF} ${flagWord(SEND_OFF)}`);
  let past = false;
  while (Date.now() - t0 < limit * 1000) {
    await seconds(10);
    const s = player.state();
    try { if (s && s.life !== null && s.maxLife !== null && s.life < s.maxLife) player.set({ life: s.maxLife }); } catch { /* */ }
    const h = clock();
    say(`clock ${hhmm(h)} after ${Math.round((Date.now() - t0) / 1000)} s (${state().map})`);
    if (h !== null && h > 15.1 && h0 !== null && h0 < 15) { past = true; break; }
  }
  const h1 = clock(), secs = (Date.now() - t0) / 1000;
  say(`clock ${past ? "PAST 15:00" : "not past 15:00"}: ${hhmm(h0)} -> ${hhmm(h1)} in ${secs.toFixed(0)} s` +
    (h0 !== null && h1 !== null ? ` (${(((h1 - h0) * 60) / (secs / 60)).toFixed(1)} game minutes a real minute)` : ""));
  await shot("cw-clock");
  say("end");
}
