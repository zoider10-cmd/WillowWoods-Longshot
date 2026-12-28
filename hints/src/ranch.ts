// Lon Lon Ranch in Hyrule Field's map: its walls, as the owner's screenshots of 2026-11-24 give them. One outline for the ranch's own map (mod/src/visited.ts) and for the names
// and hints of what lies there (bug 705).

const RANCH: readonly [number, number][] = [[-62.3, 186.1], [-34.5, 191.3], [-19.8, 270.2], [-90.9, 294.3], [-137.4, 234.8], [-100.4, 177.7]];

export function inRanch(x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = RANCH.length - 1; i < RANCH.length; j = i++) {
    const [xi, zi] = RANCH[i], [xj, zj] = RANCH[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
