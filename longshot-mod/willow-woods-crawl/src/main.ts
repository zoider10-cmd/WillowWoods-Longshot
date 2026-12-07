// Link crawls faster: Willow Woods's setting (rando_fast_crawl), on Longshot. The change itself is rules.toml's rule at
// the game's site player.speedMove; this script only says when: it publishes the mod's snapshot as Link starts and
// stops crawling, told by his animation (slot 0, the body's: its name has "Crawl").
// Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors.

import { update } from "longshot/game";
import { animation, list } from "longshot/actors";
import { publish } from "longshot/hooks";
import log from "longshot/log";
import { FASTER, isCrawl, snapshotFor } from "./crawl.ts";

let was: boolean | null = null;
let said = false;

update.on(() => {
  const me = list({ type: "Player" })[0];
  const body = me ? (animation(me.actor) ?? []).find((a) => a.slot === 0)?.name : null;
  const now = isCrawl(body);
  if (now === was) return;
  was = now;
  publish(snapshotFor(now));
  if (now && !said) { said = true; log.info(`fast crawl: Link crawls (${body}): ${FASTER} times as fast`); }
});
