import { potGameName, potsByName } from "./pots.ts";
import { dropsByName, usesSkullScene, LOOK_FROM, PICKUP_BASE, pickupGameName, lookGameName } from "./drops.ts";
import { shelfGameName, shelfWorn } from "./shops.ts";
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

import { PIECE_ID, PIECE_FROM, PIECE_POUCH } from "./triforce.ts";
import { modelGameName, modelItems } from "./models.ts";
import { HEART_ROW, HEART_ROW_FROM, hidesHeart } from "./heartrow.ts";

/** `set`: the fields its row has otherwise than the donor's. `piece`: its row is the donor's but for the mark that makes the
 *  game count it (PIECE_POUCH). `ifRoom`: declared only in
 *  the room the seed leaves, and a picture alone (the menu's heart): the table is whole without it, or with it changed. */
type Extra = { key: string; donor: string; piece?: boolean; price?: number; ifRoom?: boolean;
  set?: Readonly<Record<string, string | number | boolean>> };
/** Every row the seed adds beside its item copies', the menu's Piece of Heart after copies of the piece (heartrow.ts). */
export function additions(plan: Plan, late: boolean, models = false): Extra[] {
  const drops = dropsByName(plan);
  const rows: Extra[] = [
    ...(plan.tf ? [{ key: "Item" + prefix + PIECE_ID, donor: PIECE_FROM, piece: true }] : []),
    // (our own models' items: the small key's row, but for what keeps the piece from counting)
    ...(models ? modelItems(plan).map(m => ({ key: modelGameName(m.model), donor: "Item_Dungeon_SmallKey", piece: true })) : []),
    ...drops.pickups.map((p, i) => ({key: pickupGameName(i, late), donor: usesSkullScene(p.item, plan.dk?.r) ? LOOK_FROM : PICKUP_BASE})),
    ...potsByName(plan).pickups.map((p, i) => ({key: potGameName(i, late), donor: usesSkullScene(p.item, plan.dk?.r) ? LOOK_FROM : PICKUP_BASE})),
    ...drops.looks.map((_, i) => ({key: lookGameName(i, late), donor: LOOK_FROM})),
    ...(plan.sh?.S ?? []).map(s => ({key: shelfGameName(modWord(MOD_ID), s.id), donor: s.item, price: s.price, ...(Object.keys(shelfWorn(s.item)).length ? { set: shelfWorn(s.item) } : {}), ...(s.tp ? { piece: true } : {})})),
  ];
  return hidesHeart(plan) ? [...rows, { key: HEART_ROW, donor: HEART_ROW_FROM, ifRoom: true }] : rows;
}

/** Whether the seed adds rows to the game's pouch table or changes them (Magic's; our item copies'; what additions()
 *  names): its base and stamp are then kept with the seed, and the table read back after the restart is checked against
 *  them (main.ts, verifyCopies). */
export function pouchGrows(plan: Plan, magic: boolean, late: boolean, models: boolean): boolean {
  return magic || plan.cp.length > 0 || additions(plan, late, models).length > 0;
}

function priced(value: string, price: number): string {
  const fields = new Map<string, unknown>(JSON.parse(value));
  fields.set("BuyingPrice", [0xd1, price]);
  fields.set("SellingPrice", [0xd1, 1]);
  return JSON.stringify([...fields].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
}

/** `table`: the served table's rows, or what reads them, called after a `pause`: the reading is 4 to 8 ms in one go, and the
 *  frame it is asked in has worked already. */
export async function verifyCopies(table: readonly Row[] | (() => readonly Row[]), copies: readonly Copy[], base: number,
  stamp?: number, extra: readonly Extra[] = [], magic = false, pause?: () => Promise<void>): Promise<string | null> {
  if (typeof table === "function") await pause?.();
  const rows = typeof table === "function" ? table() : table;
  const expected: Extra[] = copies.map(cp => {
    const options = copyOptions(cp), donor = options.from;
    return { key: donor.split("_")[0] + prefix + cp.id, donor, ...("pouch" in options ? { set: options.pouch } : {}) };
  });
  const byKey = new Map(rows.map(r => [r.key, r])), heart = extra.find(e => e.ifRoom), own = heart && byKey.get(heart.key);
  expected.push(...extra.filter(e => !e.ifRoom));
  if ((!expected.length && !magic) || rows.length !== base + expected.length + (own ? 1 : 0)) return null;
  if (byKey.size !== rows.length || baseRows(rows) !== base) return null;
  // Pre-stamp plans were copy-only. New plans also bind every base row.
  if ((magic || expected.some(e => e.piece)) && stamp === undefined) return null;
  if (stamp !== undefined && await baseStamp(rows, magic, pause) !== stamp) return null;
  const seen = new Set<string>();
  // (a donor's row as its copies must have it, before a shelf's own price: read once a donor, and once more where the mark
  //  is taken out of it (`piece`). Each copy's own row is still read and compared, some 200 of them in one frame)
  const served = new Map<string, string>();
  for (const {key, donor, price, piece, set} of expected) {
    const original = byKey.get(donor), copy = byKey.get(key);
    if (seen.has(key) || !original || !copy || !key.includes(prefix) || donor.includes(prefix)) return null;
    const kind = (piece ? "piece " : "") + donor;
    let value = served.get(kind);
    if (value === undefined) {
      value = original.value();
      if (piece) {
        const fields = new Map<string, unknown>(JSON.parse(value));
        const deal = fields.get("PouchSpecialDeal");
        if (!Array.isArray(deal) || deal[0] !== 0xa0 || typeof deal[1] !== "string") return null;
        fields.set("PouchSpecialDeal", [0xa0, PIECE_POUCH.PouchSpecialDeal]);
        value = JSON.stringify([...fields]);
      }
      served.set(kind, value);
    }
    if (set) {
      const fields = new Map<string, unknown>(JSON.parse(value));
      // (as Longshot writes them: a text, a whole number, a yes or no. A field the donor lacks goes to its sorted place)
      for (const [field, v] of Object.entries(set)) fields.set(field, [typeof v === "string" ? 0xa0 : typeof v === "number" ? 0xd1 : 0xd0, v]);
      value = JSON.stringify([...fields].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    }
    if (copy.value() !== (price === undefined ? value : priced(value, price))) return null;
    seen.add(key);
  }
  // (the heart's row: said in this one line, never a seed held for it)
  let same = false;
  try { same = !!own && own.value() === byKey.get(heart!.donor)?.value(); } catch { /* a field of a kind not known here */ }
  return `${expected.length + (same ? 1 : 0)} verified item copies` + (!heart || same ? "" :
    `; the menu's heart may show wrong, the seed as ever: its row ${heart.key} ${own ? `is not as ${heart.donor}` : "is not there"}`);
}
