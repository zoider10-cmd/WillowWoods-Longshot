// Stage D in the entry: the shops' plan made from the worker's shelves and the player's game (shops.ts planShops),
// its reads given by Longshot (content.read's rows and components, the RomFS's packs and map files).

import { read } from "longshot/content";
import * as romfs from "longshot/romfs";
import log from "longshot/log";
import time from "longshot/time";
import { MOD_ID } from "./fixed.ts";
import { modWord } from "./race.ts";
// @driver-begin target-import
import type { DriveTarget } from "./drive.ts";
// @driver-end target-import
import { heldShops, planShops, shelfActorId, type SeedShops, type ShopIO, type ShopPlan } from "./shops.ts";

/** The path of a game table: RSDB/<table>.Product.<n>.rstbl.byml.zs, the first n the game is served. */
export function tablePath(table: string): string | null {
  for (let n = 100; n < 200; n++) {
    const path = `RSDB/${table}.Product.${n}.rstbl.byml.zs`;
    if (romfs.size(path) !== null) return path;
  }
  return null;
}

/**
 * The shops' part of the plan. `served`: the shops' part of the plan the game was started with (its changes are what
 * the RomFS serves now); `wait` the entry's frame wait; `load` its RomFS read (a .zs decoded).
 */
function gameIO(wait: () => Promise<void>, load: (path: string) => Promise<ArrayBuffer>): ShopIO {
  return {
    row: async (table, key) => (await read.row(table, key)) as Record<string, unknown> | null,
    component: async (actor, name) => (await read.component(actor, name)) as Record<string, unknown> | null,
    load: async (path) => (romfs.size(path) === null ? null : new Uint8Array(await load(path))),
    exists: (path) => romfs.size(path) !== null,
    wait,
    now: () => time.now(),
  };
}

/** The check of a start with the seed in force: the shops read back as the plan says (heldShops), logged. True when
 *  all of it is. */
export async function checkShops(sh: ShopPlan, wait: () => Promise<void>, load: (path: string) => Promise<ArrayBuffer>): Promise<boolean> {
  const h = await heldShops(sh, modWord(MOD_ID), gameIO(wait, load));
  const goods = sh.G.reduce((n, [, at]) => n + at.length, 0) + (sh.K?.[1].length ?? 0);
  log.info(`check shops: ${h.shelves} of ${sh.S.length} shelf actors with their rows and price, ${h.goods} of ${goods} goods places, ` +
    `${h.places} of ${sh.P.length} shelf placements, ${h.boards} of ${sh.B.length} boards away, as the seed says` +
    (h.wrong.length ? `; not: ${h.wrong.join("; ")}` : ""));
  // (for the real-game run: each scaled shelf's size as the game serves its row and its model, and the first shelves'
  //  row models: which row each ended up with)
  const word = modWord(MOD_ID);
  for (const s of sh.S.filter((x) => (x.scale ?? 1) !== 1)) {
    const name = `Shop_${word}_${shelfActorId(s.id)}`;
    const row = await read.row("ActorInfo", name) as Record<string, unknown> | null;
    const model = await read.component(name, "ModelInfo") as Record<string, unknown> | null;
    log.info(`check shops: size of ${name} (${s.item}, ${s.scale}): row ${JSON.stringify(row?.DebugModelScale ?? null)}, model ${JSON.stringify(model?.DebugModelScale ?? null)} ${String(model?.FmdbName ?? "")}`);
  }
  const rows: string[] = [];
  for (const s of sh.S.slice(0, 8)) {
    const name = `Shop_${word}_${shelfActorId(s.id)}`;
    const row = await read.row("ActorInfo", name) as Record<string, unknown> | null;
    rows.push(`${shelfActorId(s.id)}=${s.item}:${String(row?.FmdbName ?? "none")}/${String(row?.ActorName ?? "none")}`);
  }
  log.info(`check shops: rows: ${rows.join(" ")}`);
  // (equipment and expansions: what the shelf's game parameters and pouch content are, beside the item's own: the
  //  shelf carries PriceParam only, and a sale puts its PouchContent in the pouch)
  const GEAR = /Boot|BombBag|Wallet|Scale_|Quiver|BulletBag|StickBag|NutBag|Sword|Shield|Tunic|Gauntlet|Glass|Arrow_/;
  for (const s of sh.S.filter((x) => GEAR.test(x.item)).slice(0, 6)) {
    const name = `Shop_${word}_${shelfActorId(s.id)}`;
    const own = await read.component(s.item, "GameParameterTable") as Record<string, unknown> | null;
    const mine = await read.component(name, "GameParameterTable") as Record<string, unknown> | null;
    const pouch = await read.component(name, "PouchContent");
    log.info(`check shops: gear ${shelfActorId(s.id)}=${s.item}: params ${Object.keys((mine?.Components ?? {}) as object).join(",")} ` +
      `(the item's ${Object.keys((own?.Components ?? {}) as object).join(",")}); pouch ${JSON.stringify(pouch).slice(0, 160)}`);
  }
  return !h.wrong.length;
}

export async function shopPlan(ss: SeedShops, served: ShopPlan | null | undefined, wait: () => Promise<void>,
                               load: (path: string) => Promise<ArrayBuffer>): Promise<ShopPlan> {
  const actorInfo = tablePath("ActorInfo"), pouchInfo = tablePath("PouchActorInfo");
  if (!actorInfo || !pouchInfo) throw new Error("the shops: the game has no ActorInfo or PouchActorInfo table");
  const io = gameIO(wait, load);
  const plan = await planShops(ss, io, served, [actorInfo, pouchInfo]);
  // (Python's check that each item has a row in the pouch's table, shop_rows_in: its shelf copies it)
  for (const s of plan.S) {
    if (!(await read.row("PouchActorInfo", s.item))) throw new Error(`the shops: the game's PouchActorInfo has no row of ${s.item}`);
  }
  return plan;
}

// @driver-begin shop-targets
/** Tests only (the play drive): Link put by the Kokiri shop's first shelf of the seed, the actors round him logged
 *  ("drive: near shop kokiri: ..."), its shelf actors among them when the map spawns them. */
export async function shopTargets(sh: ShopPlan): Promise<DriveTarget[]> {
  const f = sh.F.findIndex((file) => file.includes("/KokiriForest_Child_"));
  const p = sh.P.find((x) => x[0] === f);
  if (!p) return [];
  const places = (await read.placements("KokiriForest_Child")) ?? [];
  const at = places.find((x) => x.id === p[1].padStart(16, "0"))?.position;
  if (!at) { log.warn(`drive: the Kokiri shop's shelf ${p[1]} not found`); return []; }
  log.info(`drive: shop kokiri: shelf ${p[1]} is ${places.find((x) => x.id === p[1].padStart(16, "0"))?.actor} at ${at.map((v) => v.toFixed(1)).join(" ")}`);
  return [{ key: "shop kokiri", map: "KokiriForest_Child", at: [at[0], at[1] + 0.2, at[2] + 1.5], face: [at[0], at[1], at[2]] }];
}
// @driver-end shop-targets
