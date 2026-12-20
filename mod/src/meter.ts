// Double Magic occupies a single pouch slot even after the second pickup.
// Read the actual save checks, including starting copies, on each poll.
export function meterCount<T extends {id: string; magic?: boolean}>(start: readonly (readonly [string, string | null, number])[],
    checks: readonly T[], done: (row: T) => boolean): number {
  let count = 0;
  for (const [name,,n] of start) if (name === "Item_FairyBless_MPDouble") count += n;
  for (const row of checks) if (row.magic && done(row)) count++;
  return count;
}

export function trackerItemCount(item: string, read: () => number | null, held: (id: string) => number | null): number {
  if (item === "Item_MagicMeter") return Number((read() ?? 0) >= 240);
  if (item === "Item_FairyBless_MPDouble") return Number((read() ?? 0) >= 480);
  return held(item) ?? 0;
}

export function meterChange(current: number, count: number): number | null {
  if (count <= 0) return null;
  const target = count >= 2 ? 480 : 240;
  return current === target ? null : target;
}
