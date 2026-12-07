// The crawl mod's tests: `Longshot.exe mod test` runs them over Longshot's fake game (no game run).
import type { Tests } from "longshot/testing";
import { FASTER, PACE, between, isCrawl, snapshotFor } from "../src/crawl.ts";

export default {
  "a crawl is the crouched walk between a crawlspace's two anchors, and only then is any speed scaled": (_game, assert) => {
    assert.ok(isCrawl("CrouchLockOnMove") && isCrawl("CrouchLockOnMoveEnd"), "the game's names, seen in Kokiri Forest's crawlspace");
    assert.ok(!isCrawl("Move") && !isCrawl("Wait") && !isCrawl("CrouchWait") && !isCrawl(null) && !isCrawl(undefined));
    const ends = [{ x: -68.7, y: 118.6, z: 8.2 }, { x: -75.3, y: 118.6, z: 13.9 }];   // (Kokiri Forest's)
    assert.ok(between({ x: -72.15, y: 118.56, z: 11.16 }, ends), "half way through");
    assert.ok(between({ x: -68.77, y: 118.56, z: 8.2 }, ends), "at an end");
    assert.ok(!between({ x: -60, y: 118.6, z: 8 }, ends), "a crouched walk elsewhere in the forest");
    assert.ok(!between({ x: -72, y: 118.6, z: 11 }, [ends[0]]), "one anchor is no crawlspace");
    assert.ok(!between({ x: 0, y: 0, z: 50 }, [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 100 }]), "two anchors too far apart are two crawlspaces'");
    assert.deepEqual(snapshotFor(true), { crawl: FASTER, under: PACE, over: -PACE });
    const off = snapshotFor(false);
    assert.ok(!(0.02 < off.under && 0.02 > off.over), "not crawling: no speed is between the two, so the rule changes none");
    assert.ok(!(0 < off.under && 0 > off.over) && !(-0.02 < off.under && -0.02 > off.over));
  },
} satisfies Tests;
