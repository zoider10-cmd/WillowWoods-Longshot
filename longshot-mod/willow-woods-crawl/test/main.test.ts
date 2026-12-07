// The crawl mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run).
import type { Tests } from "longshot/testing";
import { FASTER, PACE, isCrawl, snapshotFor } from "../src/crawl.ts";

export default {
  "a crawl is told by the body animation's name, and only then is any speed scaled": (_game, assert) => {
    assert.ok(isCrawl("CrawlMove") && isCrawl("CrawlWait") && isCrawl("crawlStart"));
    assert.ok(!isCrawl("Move") && !isCrawl("Wait") && !isCrawl(null) && !isCrawl(undefined));
    assert.deepEqual(snapshotFor(true), { crawl: FASTER, under: PACE, over: -PACE });
    const off = snapshotFor(false);
    assert.ok(!(0.02 < off.under && 0.02 > off.over), "not crawling: no speed is between the two, so the rule changes none");
    assert.ok(!(0 < off.under && 0 > off.over) && !(-0.02 < off.under && -0.02 > off.over));
  },
} satisfies Tests;
