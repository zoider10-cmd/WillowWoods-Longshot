// The worker's answer to its messages (worker.ts at placement 65, worker64.ts at 64): makes the seed off the game's
// threads (up to 10 s a message; workers.md). It is asked with a SeedRequest (and, going on, `resume`) and answers with
// the SeedResult, { slow } (place() stopped at the deadline: ask again with it as `resume`), or { error }. The real maker
// (pipe.ts, branch pipeline's makeSeed) when the mod has its tables (mod/data/*.json) and the entry handed the world
// over, or, with the setting standIn (tests), the stand-in (no logic) on the chests the entry read.
//
// The world (C1) is the player's own game's, read by the entry at run time (src/worldread.ts) and handed over before the
// first seed in messages { world: { head } }, then { world: { i, files } } a part (src/worldparts.ts: a message holds
// 1 MB), each answered { world: ... }; a seed asked for before the world is whole is an { error }.

import { parent } from "longshot/worker";
import { errorText, pickMaker, type SeedRequest } from "./maker.ts";
import { pipelineSeed, type LocalData, type Slicing } from "./pipe.ts";
import { WorldJoin, type WorldHead } from "./worldparts.ts";
import type { World, WorldFile } from "./port/pipeline/src/front.ts";

/** place()'s tries stop this long after a message comes (of its 10 s: the rest of makeSeed after place() takes < 1 s) */
const BUDGET_MS = 6500;

/** Answers the worker's messages with `localData`'s seeds (given the world handed over; null: the mod has no tables). */
export function serve(localData: (world: World) => LocalData | null): void {
  let join: WorldJoin | null = null, world: World | null = null;
  parent.message.on((m) => {
    const part = (m as { world?: { head?: WorldHead; i?: number; files?: WorldFile[] } }).world;
    if (part) {
      try {
        if (part.head) { join = new WorldJoin(part.head); world = null; parent.post({ world: "head" }); return; }
        if (!join) throw new Error("a part of the world before its head");
        join.add(part.i as number, part.files as WorldFile[]);
        if (join.whole) { world = join.world(); join = null; }
        parent.post({ world: part.i as number, whole: world !== null });
      } catch (e) {
        parent.post({ error: errorText(e) });
      }
      return;
    }
    const req = m as unknown as SeedRequest & { standIn?: boolean } & Pick<Slicing, "resume" | "failTries"> & { budgetMs?: number };
    const t0 = Date.now();
    try {
      let result;
      if (req.standIn) result = pickMaker()(req);
      else {
        if (!world) throw new Error("the game's maps were not handed over to the seed maker (src/worldstore.ts sendWorld)");
        const data = localData(world);
        if (!data) throw new Error("no tables (mod/data/tables.json: tools/make_local.ts makes it)");
        result = pipelineSeed(req, data, { deadline: t0 + (req.budgetMs ?? BUDGET_MS), resume: req.resume, failTries: req.failTries });
      }
      parent.post({ ...result, wall: Date.now() - t0 } as never);
    } catch (e) {
      parent.post({ error: errorText(e) });   // (the message first: the entry shows it to the player)
    }
  });
}
