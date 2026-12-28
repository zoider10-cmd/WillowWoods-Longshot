// Double Magic occupies a single pouch slot even after the second pickup.
// Read the actual save checks, including starting copies, on each poll.
export function meterCount<T extends {id: string; magic?: boolean}>(start: readonly (readonly [string, string | null, number])[],
    checks: readonly T[], done: (row: T) => boolean): number {
  let count = 0;
  for (const [name,,n] of start) if (name === "Item_FairyBless_MPDouble") count += n;
  for (const row of checks) if (row.magic && done(row)) count++;
  return count;
}

/** Kakariko's gate opened: a child showed its guard Zelda's Letter (or the seed's setting opened it from the start). */
const GATE_OPEN = "Npc_Hylia_Soldier_003_GateOpen";

/** What the rules ask for that Link can lose again (Bombchus used up, a Deku Shield burnt): the item as the seed gives it
 *  (logic/src/needs.ts CHU, the bundle of five, and DS) and the save's flag of having had one. */
export const LOST_AGAIN: Readonly<Record<string, { given: string; flag: string }>> = {
  Item_Bombchu: { given: "Item_BombchuBundle_Small", flag: "IsGet.Item_BombchuBundle_Small" },
  Weapon_Shield_Deku: { given: "TBox_Shield_Deku", flag: "IsGet.Weapon_Shield_Deku" },
};

/** How many of `item` the rules may count. The guard keeps Zelda's Letter: it leaves Items, but all the rules ask it for
 *  is the open gate, and what the open gate brings, so the gate's flag counts as the letter (bug 596). What can be
 *  lost again (LOST_AGAIN) the seed maker counts for good once found, as milk once drunk, so it counts with none left too,
 *  told by the save's flag or by a done check that held one (`found`: which flags a chest sets is not known) (bug 652). */
export function trackerItemCount(item: string, read: () => number | null, held: (id: string) => number | null,
                                 flag: (name: string) => number | null, found: (given: string) => boolean = () => false): number {
  if (item === "Item_ZeldaLetter" && flag(GATE_OPEN) === 1) return 1;
  if (item === "Item_MagicMeter") return Number((read() ?? 0) >= 240);
  if (item === "Item_FairyBless_MPDouble") return Number((read() ?? 0) >= 480);
  const n = held(item) ?? 0;
  const lost = n <= 0 ? LOST_AGAIN[item] : undefined;
  if (lost) return Number(flag(lost.flag) === 1 || found(lost.given));
  return n;
}

export function meterChange(current: number, count: number): number | null {
  if (count <= 0) return null;
  const target = count >= 2 ? 480 : 240;
  return current === target ? null : target;
}
