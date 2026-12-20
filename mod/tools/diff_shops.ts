import { NEW_PLACEMENT } from "../src/placement.ts";
// The TypeScript half of tools/diff_shops.py, in two steps for each case folder:
//
//   node --experimental-transform-types mod/tools/diff_shops.ts shelves <case folder>...
//     makeSeed on the case's options (no giftsOut: Python's seed) and the worker's shelves of it (pipe.ts shopsOf):
//     <case>/ts-shelves.json
//   node --experimental-transform-types mod/tools/diff_shops.ts plan <case folder>...
//     the entry's plan of them (shops.ts planShops) over the game data diff_shops.py exported into the case folder
//     (game-rows.json, game-components.json, raw/<path>: the game's files decompressed): <case>/ts-shops.json, with
//     each placement's and board's values as the content module writes them (placed, goodsEntry)
//
// Everything read and written is made from the game: it stays in the case folder, under %TEMP%.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeSeed } from "../../pipeline/src/seed.ts";
import { shopsOf, tablesAt, type LocalData } from "../src/pipe.ts";
import { withVariants, type SplitRules } from "../src/rulefiles.ts";
import { BOARD_DROP, SHOP_PARAM, addsOf, goodsEntry, placed, planShops, rowOf, shelfFlag, shelfName, type SeedShops, type ShopIO } from "../src/shops.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const [mode, ...folders] = process.argv.slice(2);

if (mode === "shelves") {
  const world = JSON.parse(readFileSync(join(HERE, "..", "data", "world.json"), "utf-8"));
  // Table format and seed placement are independent.
  const data = { world, tables: JSON.parse(readFileSync(join(HERE, "..", "data", "tables.json"), "utf-8")), placement: 65,
    rules: withVariants(65, JSON.parse(readFileSync(join(HERE, "..", "data", "rules65.json"), "utf-8")) as SplitRules,
      (path) => JSON.parse(readFileSync(join(HERE, "..", path), "utf-8"))) } as LocalData;
  const tables = tablesAt(data, NEW_PLACEMENT);
  for (const folder of folders) {
    const ini = readFileSync(join(folder, "hookshot_options.ini"), "utf-8");
    const out = makeSeed(ini, world, tables, { crlf: true, placement: NEW_PLACEMENT });
    const shops = out.outcome === "made" ? shopsOf(out, data).shops ?? null : null;
    writeFileSync(join(folder, "ts-shelves.json"), JSON.stringify({ outcome: out.outcome, message: out.message ?? null, shops }));
    console.log(`${folder}: ${out.outcome}, ${shops?.shelves.length ?? 0} shelves`);
  }
} else if (mode === "plan") {
  for (const folder of folders) {
    const { shops } = JSON.parse(readFileSync(join(folder, "ts-shelves.json"), "utf-8")) as { shops: SeedShops | null };
    if (!shops) { writeFileSync(join(folder, "ts-shops.json"), "null"); continue; }
    const rows = JSON.parse(readFileSync(join(folder, "game-rows.json"), "utf-8")) as Record<string, Record<string, Record<string, unknown>>>;
    const comps = JSON.parse(readFileSync(join(folder, "game-components.json"), "utf-8")) as Record<string, Record<string, unknown>>;
    const poses = JSON.parse(readFileSync(join(folder, "game-poses.json"), "utf-8")) as Record<string, string[]>;
    const raw = (path: string) => join(folder, "raw", path.replace(/\.zs$/, ""));
    const io: ShopIO = {
      row: async (table, key) => rows[table]?.[key] ?? null,
      component: async (actor, name) => comps[`${actor}|${name}`] ?? null,
      load: async (path) => (existsSync(raw(path)) ? new Uint8Array(readFileSync(raw(path))) : null),
      exists: (path) => existsSync(raw(path)),
      wait: async () => {},
    };
    let out: unknown;
    try {
      const sh = await planShops(shops, io, null, ["RSDB/ActorInfo", "RSDB/PouchActorInfo"]);
      // (the values the content module gives: names as Python's, shop_actor("<key>_<index>"))
      writeFileSync(join(folder, "ts-plan.json"), JSON.stringify(sh));
      out = {
        bytes: JSON.stringify(sh).length,
        // (a copy of the game's shelf (s.f): its model and pose that shelf's own, as the game has them)
        shelves: sh.S.map((s) => ({ ...s, name: shelfName(s.id), flag: shelfFlag(s), r: rowOf(sh, s), scale: s.scale ?? 1,
                                    m: { ...(comps[`${s.f ?? s.item}|ModelInfo`] ?? {}), ...(s.m ?? {}) },
                                    a: [...addsOf(s), ...(s.f ? (poses[s.f] ?? []).map((r) => [r, s.f]) : [])] })),
        places: sh.P.map((p) => {
          const v = placed(sh, p);
          return { file: sh.F[p[0]], hash: p[1], name: shelfName(sh.S[p[2]].id), y: v.y === null ? null : Math.fround(v.y),
                   rot: v.rot ? v.rot.map(Math.fround) : null, scale: sh.S[p[2]].scale ?? 1 };
        }),
        boards: sh.B.map(([f, h, y]) => ({ file: sh.F[f], hash: h, y: Math.fround(Math.fround(y) - BOARD_DROP) })),
        goods: [...sh.G.map(([param, places]) => ({ member: SHOP_PARAM(param), places })), ...(sh.K ? [{ member: `keeper:${sh.K[0]}`, places: sh.K[1] }] : [])]
          .map(({ member, places }) => ({ member, entries: places.map(([i, s, keep]) => ({ index: i, entry: goodsEntry(shelfName(sh.S[s].id), shelfFlag(sh.S[s]), keep) })) })),
      };
    } catch (e) {
      out = { error: e instanceof Error ? e.message : String(e) };
    }
    writeFileSync(join(folder, "ts-shops.json"), JSON.stringify(out));
    console.log(`${folder}: planned`);
  }
} else {
  throw new Error("usage: diff_shops.ts shelves|plan <case folder>...");
}
