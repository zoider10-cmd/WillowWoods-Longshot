import { dropsByName, usesSkullScene, LOOK_FROM, PICKUP_BASE, pickupGameName, lookGameName } from "./drops.ts";
import { shelfGameName } from "./shops.ts";
import { Byml, FNV_START } from "./fixcheck.ts";
import { MOD_ID } from "./fixed.ts";
import { modWord } from "./race.ts";
import { copyOptions, type Copy, type Plan } from "./plan.ts";

export const POUCH = "RSDB/PouchActorInfo.";
const prefix = "_" + modWord(MOD_ID) + "_";
type Row = { key: string; value: () => string };

// A prior seed's item declarations can still be active while preparing
// another seed. Only count the base rows, never our own generated actors.
export function baseRows(rows: readonly Row[]): number {
  return rows.filter(row => !row.key.includes(prefix)).length;
}

export function pouchRows(bytes: ArrayBuffer): Row[] {
  const table = new Byml(bytes);
  type Node = typeof table.root;
  function fields(node: Node): unknown {
    if (node.t === 0xc0) return table.array(node).map(fields);
    if (node.t === 0xc1) return [...table.dict(node)].map(([key, v]) => [key, fields(v)]);
    return [node.t, table.value(node)];
  }
  return table.array(table.root).map(node => {
    const row = table.dict(node);
    const id = row.get("__RowId");
    if (!id || id.t !== 0xa0) throw new Error("Missing pouch row key");
    row.delete("__RowId");
    return { key: String(table.value(id)), value: () =>
      JSON.stringify([...row].map(([k, v]) => [k, fields(v)])) };
  });
}

// Only rows declared by this mod may be added. Bind the seed to the
// prepared table, including unchanged fields on every donor.
// Spread the table scan across updates, including the cost of decoding
// each row. Keep the hash order identical to previously prepared plans.
export async function baseStamp(rows: readonly Row[], magic: boolean | "prepare" = false, pause?: () => Promise<void>): Promise<number> {
  // During generation the previous seed may never have been mounted.
  // Accept either complete table then, but require zero on an active seed.
  let singleCapacity: number | undefined = magic === "prepare" ? undefined : 0;
  let hash = FNV_START, singles = 0, doubles = 0, count = 0;
  const base = rows.filter(r => !r.key.includes(prefix)).sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  for (const row of base) {
    if (pause && ++count % 48 === 0) await pause();
    let value = row.value();
    if (magic) {
      const fields = new Map<string, [number, unknown]>(JSON.parse(value));
      if (fields.get("ExpansionAvility")?.[1] === "MPMaxUP") {
        const mp = fields.get("MPMax");
        const double = row.key === "Item_FairyBless_MPDouble" || row.key === "Pouch_FairyBless_MPDouble";
        if (!double && singleCapacity === undefined) singleCapacity = mp?.[1] === 24 ? 24 : 0;
        if (!mp || mp[0] !== 0xd1 || mp[1] !== (double ? 48 : singleCapacity)) throw new Error("Unexpected Magic capacity for " + row.key);
        if (double) doubles++;
        else {
          singles++;
          fields.set("MPMax", [0xd1, 24]);
          value = JSON.stringify([...fields]);
        }
      }
    }
    const text = JSON.stringify([row.key, value]);
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  if (magic && (singles !== 23 || doubles !== 2)) throw new Error("Unexpected Magic row count " + singles + "/" + doubles);
  return hash;
}

type Extra = { key: string; donor: string; price?: number };
export function additions(plan: Plan, late: boolean): Extra[] {
  const drops = dropsByName(plan);
  return [
    ...drops.pickups.map((p, i) => ({key: pickupGameName(i, late), donor: usesSkullScene(p.item, plan.dk?.r) ? LOOK_FROM : PICKUP_BASE})),
    ...drops.looks.map((_, i) => ({key: lookGameName(i, late), donor: LOOK_FROM})),
    ...(plan.sh?.S ?? []).map(s => ({key: shelfGameName(modWord(MOD_ID), s.id), donor: s.item, price: s.price})),
  ];
}

function priced(value: string, price: number): string {
  const fields = new Map<string, unknown>(JSON.parse(value));
  fields.set("BuyingPrice", [0xd1, price]);
  fields.set("SellingPrice", [0xd1, 1]);
  return JSON.stringify([...fields].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
}

export async function verifyCopies(rows: readonly Row[], copies: readonly Copy[], base: number,
  stamp?: number, extra: readonly Extra[] = [], magic = false, pause?: () => Promise<void>): Promise<string | null> {
  const expected: Extra[] = copies.map(cp => {
    const donor = copyOptions(cp).from;
    return { key: donor.split("_")[0] + prefix + cp.id, donor };
  });
  expected.push(...extra);
  if ((!expected.length && !magic) || rows.length !== base + expected.length) return null;
  const byKey = new Map(rows.map(r => [r.key, r]));
  if (byKey.size !== rows.length || baseRows(rows) !== base) return null;
  // Pre-stamp plans were copy-only. New plans also bind every base row.
  if (magic && stamp === undefined) return null;
  if (stamp !== undefined && await baseStamp(rows, magic, pause) !== stamp) return null;
  const seen = new Set<string>();
  for (const {key, donor, price} of expected) {
    const original = byKey.get(donor), copy = byKey.get(key);
    if (seen.has(key) || !original || !copy || !key.includes(prefix) || donor.includes(prefix)) return null;
    const value = original.value();
    if (copy.value() !== (price === undefined ? value : priced(value, price))) return null;
    seen.add(key);
  }
  return expected.length + " verified item copies";
}
