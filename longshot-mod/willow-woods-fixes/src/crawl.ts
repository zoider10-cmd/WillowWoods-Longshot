// What Link crawls faster goes by: when Link is in a crawlspace, and the snapshot rules.toml's rule reads.
// Seen in the game 2026-12-07 (Longshot 4.0, young Link in Kokiri Forest's crawlspace): his body animation in a
// crawlspace is CrouchLockOnMove (CrouchLockOnMoveEnd as he comes out), the crouched walk's, at 1.5 m a second
// (0.025 m a frame at the game's own pace); and the map has a CrawlAnchor at each end of a crawlspace, 8 m apart
// there. So he crawls when that animation plays and he is on the line between two anchors.

export interface P { x: number; y: number; z: number }

/** How many times as fast (Willow Woods's OOT_CRAWL_FASTER). */
export const FASTER = 2;
/** A crawl's pace in metres a frame is under this, either way. */
export const PACE = 0.1;
/** The anchors of a crawlspace's two ends, by the actor's name. */
export const ANCHOR = "CrawlAnchor";
const OFF_LINE = 1.0;   // (metres Link may be off the line between two anchors: its bends, and the ends' room)
const LONGEST = 40;     // (metres between the two ends of one crawlspace at most)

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

/** The snapshot for crawling or not: the scale, and the speeds it holds for (none when not crawling). */
export function snapshotFor(crawling: boolean): { crawl: number; under: number; over: number } {
  return crawling ? { crawl: FASTER, under: PACE, over: -PACE } : { crawl: 1, under: 0, over: 0 };
}
