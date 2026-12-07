// What Link crawls faster goes by: which animation is a crawl, and the snapshot rules.toml's rule reads.

/** How many times as fast (Willow Woods's OOT_CRAWL_FASTER). */
export const FASTER = 2;
/** A crawl's pace in metres a frame is under this, either way (Willow Woods: 0.025 at the game's own pace). */
export const PACE = 0.1;

/** Whether a body animation's name is a crawl's. */
export function isCrawl(name: string | null | undefined): boolean {
  return !!name && /crawl/i.test(name);
}

/** The snapshot for crawling or not: the scale, and the speeds it holds for (none when not crawling). */
export function snapshotFor(crawling: boolean): { crawl: number; under: number; over: number } {
  return crawling ? { crawl: FASTER, under: PACE, over: -PACE } : { crawl: 1, under: 0, over: 0 };
}
