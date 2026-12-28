import { flags, state, update } from "longshot/game";
import player from "longshot/player";
import { isDone, tracked } from "./checkspage.tsx";
import { meterChange, meterCount } from "./meter.ts";
import type { Plan } from "./plan.ts";
import { seedUpdate } from "./seedplay.ts";

export function startMagic(start: Plan["si"]): void {
  let frame = 0;
  let seen: ReturnType<typeof tracked.all> | undefined;
  let gifts: ReturnType<typeof tracked.all> = [];
  seedUpdate.on(() => {
    if (++frame % 20) return;
    const s = state();
    if (s.loading || s.mode !== "play") return;
    const checks = tracked.all();
    if (!checks.length) return;
    // Read both flags directly. The tracker's staggered sweep may still
    // have marks from a previous slot just after a load.
    if (seen !== checks) {
      seen = checks;
      gifts = checks.filter(row => row.magic);
    }
    const count = meterCount(start ?? [], gifts, isDone);
    const now = player.magic();
    if (!now) return;
    const target = meterChange(now.capacity, count);
    if (target !== null && flags.set("PlayerStatus.MPMax", target)) player.refillMagic();
  });
}
