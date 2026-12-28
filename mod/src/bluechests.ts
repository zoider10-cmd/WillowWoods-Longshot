// A chest that holds arrows, slingshot seeds or bombs holds a blue rupee instead while Link has no bag for them (bug 1259,
// seen in the game: "You got five arrows!", and nothing came; owner 2026-12-26: chests only, gifts from people later).
// Two rules for each such chest, there while no bag of its ammunition is held, and gone with the first:
// - by its place: the chest makes the rupee as its map is loaded, so its look, its window and its words are the game's own
//   for a blue rupee. A chest made so keeps it until its map is loaded again: a bag got beside it counts from then on;
// - by its give (the item's name, and the chest as the giver), read as it is opened: a chest that was made with the ammunition
//   all the same (an older save loaded while the bags read are still the game's before) says and gives the rupee too, with
//   the arrows in it to see. So no chest says what does not come.
// The check is the chest's own mark, whatever it held, and the seed's plan is as it was (its size, the spoiler, the
// Tracker). Nothing changes while a scene plays: a chest's words are made a moment before it gives.
// A seed's bombs are a rupee in a chest from the start (hints/src/after.ts); only a test pin's are met here, after their own
// reward (bombchest.ts), over which the later rule wins.

import { state } from "longshot/game";
import { held } from "longshot/items";
import log from "longshot/log";
import { noBagFor } from "./ammo.ts";
import { BLUE, bagAmmo } from "./bagless.ts";
import { addReward, seedLoaded, seedUpdate } from "./seedplay.ts";

const EVERY = 10;   // (frames between two looks at the bags)
let started = false;
/** `chests`: the seed's, a chest in several map files each time. Once a session, after every other rule for a chest. */
export function startBlueChests(chests: readonly { id: string; item: string }[], add: typeof addReward = addReward): void {
  const mine = [...new Map(chests.flatMap((c) => { const ammo = bagAmmo(c.item); return ammo ? [[c.id, { ...c, ammo }] as const] : []; })).values()];
  if (started || !mine.length) return;
  started = true;
  const kinds = [...new Set(mine.map((c) => c.ammo))], rules = new Map<string, { remove(): boolean }[]>();
  let frame = 0, failed = 0, told = -1;
  const have = (item: string): number | null => { try { return held(item); } catch { return null; } };
  const sync = (): void => {
    for (const ammo of kinds) {
      const want = noBagFor(ammo, have), on = rules.get(ammo);
      if (want === !!on) continue;
      if (on) {
        rules.delete(ammo);
        for (const rule of on) { try { rule.remove(); } catch { /* (gone with the mod) */ } }
        continue;
      }
      const put: { remove(): boolean }[] = [];
      for (const { id, item } of mine.filter((c) => c.ammo === ammo)) for (const where of [{ location: id }, { gives: item, giver: id }]) {
        try { put.push(add({ where, give: { item: BLUE } })); }
        catch (e) { if (failed++ < 3) log.warn(`blue rupees: chest ${id}: ${e instanceof Error ? e.message : String(e)}`); }
      }
      rules.set(ammo, put);
    }
  };
  // (said with a look in play, not at the start: Longshot drops a mod's lines past 100 a second, and the start is near that)
  const tell = (): void => {
    const now = mine.filter((c) => rules.has(c.ammo)).length;
    if (now !== told) log.info(`blue rupees: ${told = now} of ${mine.length} chests give one in place of what Link has no bag for`);
  };
  const scene = (): boolean => { try { return state().mode === "movie"; } catch { return false; } };
  sync();
  seedLoaded.on(sync);
  seedUpdate.on(() => { if (++frame % EVERY === 0 && !scene()) { sync(); tell(); } });
}
