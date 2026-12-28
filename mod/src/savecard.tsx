// The card of a save that names another seed (saveguard.ts): its whole line at the top of the picture while that save
// is held, as the title's card shows the seed's words (titlepanel.tsx Card). A notice holds about 200 characters and is
// gone in seconds; the line with a Seed ID in it can be longer, and must stay readable for as long as the hold lasts.
// It takes no input: the game's own menu works under it.

import log from "longshot/log";
import { mount, type Mounted } from "longshot/ui";
import { Card } from "./titlepanel.tsx";

let root: Mounted | null = null;
let shown = "";

/** Shows `lines` (none: the card goes). Drawn only when they change. Whether they are shown. */
export function saveCard(lines: readonly string[]): boolean {
  const key = lines.join("\n");
  if (key === shown && (!key || root?.isMounted)) return key !== "";
  shown = key;
  if (!key) { try { root?.unmount(); } catch (e) { log.warn(`the held save's card was gone already: ${String(e)}`); } root = null; return false; }
  const el = <Card lines={lines} />;
  if (root?.isMounted) root.update(el);
  else root = mount(el, { surface: "hud", region: "top", anchor: "center", id: "save-seed", title: "Save", margin: 40, hideWithGame: false });
  return true;   // (a mount that fails throws)
}
