// Link crawls faster: Willow Woods's setting (rando_fast_crawl), on Longshot. The change itself is rules.toml's rule at
// the game's site player.speedMove; this script only says when: it publishes the mod's snapshot as Link starts and
// stops crawling through a crawlspace (src/crawl.ts: his animation, and his place between a crawlspace's two anchors).
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { update } from "longshot/game";
import { animation, list } from "longshot/actors";
import player from "longshot/player";
import { publish } from "longshot/hooks";
import log from "longshot/log";
import { ANCHOR, FASTER, between, isCrawl, snapshotFor, type P } from "./crawl.ts";

let was: boolean | null = null;
let said = false;

/** Link crawls faster from now on: the snapshot published as he starts and stops crawling. */
export function startCrawl(): void {
  log.info(`fast crawl: on (${FASTER} times as fast through a crawlspace)`);
  update.on(() => {
  const me = list({ type: "Player" })[0];
  const body = me ? (animation(me.actor) ?? []).find((a) => a.slot === 0)?.name : null;
  let now = false;
  if (isCrawl(body)) {
    const p = player.state()?.position;
    const anchors = list({ file: ANCHOR }).map((a) => a.position).filter((a): a is P => a !== null);
    now = !!p && between(p, anchors);
  }
  if (now === was) return;
  was = now;
  publish(snapshotFor(now));
  if (now && !said) { said = true; log.info(`fast crawl: Link crawls (${body}): ${FASTER} times as fast`); }
  });
}
