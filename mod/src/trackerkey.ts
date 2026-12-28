// The tracker's own key: the keybind setting tracker_open (mod.toml; F6 unless the player chose another).
import settings from "longshot/settings";

export const TRACKER_KEY = "tracker_open";
/** Its key now, by its name; null when it has none (a controller's button alone) */
export function trackerKey(): string | null {
  try { return settings.get(TRACKER_KEY).key; } catch { return null; }
}
