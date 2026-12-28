// Link crawls faster: Willow Woods's setting rando_fast_crawl (host/hos_main.c hos_oot_cct_speed, OOT_CRAWL_FASTER), ported
// from Way 1's game-fixes mod (willow-woods-fixes/src/crawl.ts and crawl-run.ts).
// Way 1 scaled the speed with a rules.toml rule at the game's sites player.speedMove and player.speedMoveOther, which
// needs hooks.change. Here the same two sites are reached through Longshot's player.setSpeedRate (the Debug tab's
// Movement speed's engine, hos_site_speed_per_frame, at both: game-core debug.rs cct_speed), which needs only
// state.write, a permission this mod holds already: no permission more for the player to allow.
//
// Seen in the game 2026-12-07 (Way 1, Longshot 4.0, young Link in Kokiri Forest's crawlspace): his body animation in a
// crawlspace is CrouchLockOnMove (CrouchLockOnMoveEnd as he comes out), the crouched walk's, at 1.5 m a second; and the
// map has a CrawlAnchor at each end of a crawlspace, 8 m apart there. So he crawls when that animation plays and he is
// on the line between two anchors. The rate scales every speed of his (up to 15 m a second) while the player steers
// him, so it is taken as he starts to crawl and held only while he stays between the anchors: let go the frame he is
// out of their span, or the map changes. A stop and a start inside keep it (w2crawl1c: following his animation frame by
// frame held and let go 57 times in one crawl, each a line of Longshot's log). In the game (w2crawl1e, 2026-12-12):
// 3.00 m a second through Kokiri Forest's crawlspace, the game's own run (4.5) before and after.
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { mapLoaded, mapLoading, update } from "longshot/game";
import { animation, list } from "longshot/actors";
import player, { clearSpeedRate, setSpeedRate } from "longshot/player";
import log from "longshot/log";

export interface P { x: number; y: number; z: number }

/** How many times as fast (Willow Woods's OOT_CRAWL_FASTER). */
export const FASTER = 2;
/** The anchors of a crawlspace's two ends, by the actor's file. */
export const ANCHOR = "CrawlAnchor";
const OFF_LINE = 1.0;   // (metres Link may be off the line between two anchors: its bends, and the ends' room)
const LONGEST = 40;     // (metres between the two ends of one crawlspace at most)

/** Whether the settings ask for it (the row as it is now, fixed.ts liveSettings; the seed maker does not read it). */
export function crawlWanted(settings: Readonly<Record<string, number | string>>): boolean {
  return Number(settings.rando_fast_crawl) === 1;
}

/** Whether a body animation's name is the crawl's. */
export function isCrawl(name: string | null | undefined): boolean {
  return !!name && name.startsWith("CrouchLockOnMove");
}

/** Whether a place is on the line between two of the anchors (a crawlspace's two ends). */
export function between(p: P, anchors: readonly P[]): boolean {
  const d = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  for (let i = 0; i < anchors.length; i++) for (let j = i + 1; j < anchors.length; j++) {
    const span = d(anchors[i], anchors[j]);
    if (span <= LONGEST && d(p, anchors[i]) + d(p, anchors[j]) <= span + OFF_LINE) return true;
  }
  return false;
}

/** Whether the rate is held next: taken as he crawls between the anchors, kept while he stays between them (stopped
 *  or not), let go out of their span or at a map change. */
export function holdNext(held: boolean, crawling: boolean, inSpan: boolean, mapChanged: boolean): boolean {
  if (mapChanged || !inSpan) return false;
  return held || crawling;
}

/** Link's body crawls now (slot 0's animation) */
function crawlBody(): boolean {
  const me = list({ type: "Player" })[0];
  return isCrawl(me ? (animation(me.actor) ?? []).find((a) => a.slot === 0)?.name : null);
}

/** Link is between a crawlspace's two anchors now */
function inSpan(): boolean {
  const p = player.state()?.position;
  if (!p) return false;
  return between(p, list({ file: ANCHOR }).map((a) => a.position).filter((a): a is P => a !== null));
}

/** What holds Link's speed rate: Longshot's own (player.setSpeedRate and clearSpeedRate, each false outside play). A
 *  test gives its own: the fake game's play is held by the entry until a seed is in force. */
export interface RateHolder { set(rate: number): boolean; clear(): boolean }
export const PLAYER_RATE: RateHolder = { set: setSpeedRate, clear: clearSpeedRate };

let started = false;

/** Link crawls faster from now on: the speed rate taken as he starts crawling, let go as he leaves the crawlspace
 *  (holdNext), while `on` says so: turned off in the middle of a crawl it is let go. Once a session. */
export function startCrawl(on: () => boolean, rate: RateHolder = PLAYER_RATE): void {
  if (started) return;
  started = true;
  log.info(`fast crawl: ${on() ? "on" : "off"} (${FASTER} times as fast through a crawlspace)`);
  let held = false;
  let refused = false;
  let mapChanged = false;
  mapLoading.on(() => { mapChanged = true; });
  mapLoaded.on(() => { mapChanged = true; });
  update.on(() => {
    const changed = mapChanged;
    mapChanged = false;
    const wanted = on();
    if (!wanted && !held) return;
    // (the anchors read only while it is held or his body crawls: most frames read his animation alone)
    const crawling = !held && crawlBody();
    const now = wanted && (held || crawling) ? holdNext(held, crawling, inSpan(), changed) : false;
    if (now === held) return;
    try {
      // (false outside play: tried again at the next frame; the game lets it go by itself when the mod stops)
      if (now ? rate.set(FASTER) : rate.clear()) held = now;
      else if (!now) held = false;
    } catch (e) {
      // (another mod holds Link's speed rate: the crawl keeps the game's pace; said once)
      if (!refused) log.warn(`fast crawl: Link's speed rate not taken (${e}): the crawl keeps its own pace`);
      refused = true;
      held = now;
    }
  });
}
