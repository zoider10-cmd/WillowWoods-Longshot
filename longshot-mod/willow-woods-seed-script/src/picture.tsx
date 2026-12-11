// The Checks page's map pictures, drawn by the seed mod (2026-12-10, step 2 of putting the Willow Woods mod on Longshot's
// mod index): the pictures are made from the player's own game on their PC (tools/map_pictures.py) and so can't be in the
// main mod's folder, which the index locks by its hash; and an <Image> draws only a PNG of its own mod's folder. So they
// are this mod's (maps/index.json, maps/<name>.png), and this fills the main mod's Slot "map-picture" (Longshot's
// Slots: mods' UI together, docs/modding/ui.md) with them, where and how large the main mod says (show()); the main mod
// draws its marks over it.
import { Box, Image, mount, useSyncExternalStore } from "longshot/ui";
import log from "longshot/log";

export const MAIN_MOD = "willowwoods/willow-woods";
export const SLOT = "map-picture";

/** One picture in the slot's box: its PNG (maps/<name>.png) and its place in virtual px. */
export interface Placed { src: string; x: number; y: number; w: number; h: number }
/** What the slot shows: a box of width by height, the pictures in it (cut at its edges); null: nothing. */
export interface View { width: number; height: number; pics: Placed[] }

/** A view the main mod handed over, checked: sizes finite and in reason, each src a PNG of maps/; null else. */
export function viewOk(v: unknown): View | null {
  if (!v || typeof v !== "object") return null;
  const { width, height, pics } = v as Partial<View>;
  const size = (n: unknown, most: number) => typeof n === "number" && isFinite(n) && n >= 0 && n <= most;
  if (!size(width, 8192) || !size(height, 8192) || !Array.isArray(pics) || pics.length > 16) return null;
  const out: Placed[] = [];
  for (const p of pics) {
    if (!p || typeof p.src !== "string" || !/^maps\/[A-Za-z0-9_.-]{1,80}\.png$/.test(p.src) || p.src.includes("..")) return null;
    if (![p.x, p.y].every((n) => typeof n === "number" && isFinite(n) && Math.abs(n) <= 65536)) return null;
    if (!size(p.w, 65536) || !size(p.h, 65536)) return null;
    out.push({ src: p.src, x: p.x, y: p.y, w: p.w, h: p.h });
  }
  return { width: width as number, height: height as number, pics: out };
}

let view: View | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Shows a view (or nothing): whether it was taken. */
export function show(v: unknown): boolean {
  const ok = v === null ? null : viewOk(v);
  if (v !== null && ok === null) return false;
  view = ok;
  for (const fn of listeners) fn();
  return true;
}

function Pictures() {
  const v = useSyncExternalStore(subscribe, () => view);
  if (!v || !v.pics.length) return null;
  return (
    <Box style={{ size: { width: v.width, height: v.height }, overflow: "clip", borderRadius: 6 }}>
      {v.pics.map((p) => (
        <Box style={{ position: "absolute", inset: { left: p.x, top: p.y }, size: { width: p.w, height: p.h } }}>
          <Image src={p.src} fit="fill" />
        </Box>
      ))}
    </Box>
  );
}

/** Fills the main mod's slot, once; false when Longshot refused it (no permission, an older Longshot). */
export function fillSlot(): boolean {
  try {
    mount(<Pictures />, { surface: "slot", mod: MAIN_MOD, name: SLOT });
    return true;
  } catch (e) {
    log.info(`maps: the Checks page's slot not filled (${e}): its marks alone`);
    return false;
  }
}
