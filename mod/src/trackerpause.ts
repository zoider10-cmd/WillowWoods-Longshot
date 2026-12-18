import { state } from "longshot/game";

type View = { mode: string; map?: string | null; age?: string | null; loading?: boolean | null };

// Longshot infers title after 90 seconds without a player update, including during our pause.
export function viewDuringPause<T extends View>(live: T, held: T | null, releasedThisFrame: T | null = null): T {
  held ??= releasedThisFrame;
  if (held?.map && live.mode === "title" && !live.loading && !live.map) {
    return { ...live, mode: "paused", map: held.map, age: held.age };
  }
  return live;
}

let frozen: ReturnType<typeof state> | null = null;
// Warp closes the window in the UI callback. Its update can still run in the same frame.
let released: { frame: number; snapshot: ReturnType<typeof state> } | null = null;
export function rememberPause(s: ReturnType<typeof state> | null): void {
  released = !s && frozen ? { frame: state().frame, snapshot: frozen } : null;
  frozen = s;
}
export function trackerState(): ReturnType<typeof state> {
  const live = state();
  if (released && released.frame !== live.frame) released = null;
  return viewDuringPause(live, frozen, released?.snapshot);
}
