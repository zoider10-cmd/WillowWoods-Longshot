// #299. Only pose our generated shelves. Longshot keeps the pose until the actor
// goes away, so there is no need to scan the map or write the pose each frame.
import { list, poseBone, removed, spawned } from "longshot/actors";
type Actor = ReturnType<typeof list>[number]["actor"];
import { state, update } from "longshot/game";
import log from "longshot/log";
import { MOD_ID } from "./fixed.ts";
import { modWord } from "./race.ts";
import { shelfDisplay, shelfGameName, type ShelfPlan } from "./shops.ts";

export function startShelfPoses(shelves: readonly ShelfPlan[], apply = poseBone): void {
  const word = modWord(MOD_ID);
  const pending = new Map<string, { actor: Actor; y: number; roll: number; tries: number }>();
  let watching = false;
  for (const s of shelves) {
    const display = shelfDisplay(s.item);
    if (!display) continue;
    watching = true;
    const file = shelfGameName(word, s.id);
    const queue = ({ key, actor }: { key: string; actor: Actor }) =>
      pending.set(key, { actor, y: display.y, roll: display.roll, tries: 0 });
    spawned.on(queue, { file });
    for (const a of list({ file })) queue(a);
  }
  if (!watching) return;
  removed.on(e => pending.delete(e.key));
  update.on(() => {
    if (!pending.size) return;
    const play = state();
    if (play.loading || play.mode !== "play") return;
    for (const [key, p] of pending) {
      // Both models have a zeroed Root. Set an absolute offset so reloading
      // cannot compound it. A refused cosmetic change must not block a sale.
      try {
        if (!apply(p.actor, { bone: "Root", mode: "set", translation: { x: 0, y: p.y, z: 0 },
          ...(p.roll ? { rotation: { yaw: 0, pitch: 0, roll: p.roll } } : {}) })) {
          if (++p.tries < 30) continue;
          log.warn(`Shelf pose skipped for ${key}: actor not ready`);
        }
      } catch (e) { log.warn(`Shelf pose skipped for ${key}: ${e}`); }
      pending.delete(key);
    }
  });
}
