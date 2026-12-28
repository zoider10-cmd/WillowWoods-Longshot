# streams: the seed's random streams outside `place()`

Python's seed maker draws a seed from about eleven random streams. `place()` is one of them, and the logic helper is
porting it (branch `logic`). This folder ports the rest from `tools/rando/rando_seed.py` at Hookshot **ef7532a2**
(PLACEMENT 63, FIXES 142). The port matches the source draw for draw, and the checks below compare the two.

It draws from `../rng/random.ts`, unchanged. Every stream gets a generator of its own, seeded by a text. The number in
that text is `draw = seedDrawn(seed, SEED_TRY)`.

## What is here

| File | Python | Generator (seed text) | Inputs, outputs |
|---|---|---|---|
| `seed.ts` | `seed_drawn` | none | `(seed, k)`: the seed when k = 0, else `crc32("arrangement:<seed>:<k>") & 0x7fffffff` |
| `util.ts` | `round`, `zlib.crc32`, `sorted` orders | none | `pyRound` (halves to even), `crc32`, `cmpText` (code point), `cmpHash` (hashes as decimal text, sorted by BigInt) |
| `shops.ts` | `shop_price`, `shops`, `shop_slots`, main's shelf loop (line 14226), `fairy_prices`, `fairy_price_mode` | `"shop prices:<draw>:<a.shops>"`: ONE generator for every shelf, in `shops(placement)` × `shop_slots(shop, a.shop_shelves, shield_shelf)` order. `"fairy price:<draw>:<flow>"`: one for each fountain | `shopPrices(draw, mode, placement, every, shield)`: each shelf's `{shop, k, index, actor, price}`. `fairyPrices(draw, mode)`: a Map in FAIRY_PRICES order |
| `entrances.ts` | `entrance_shuffle`, `entrance_mixed`, `boss_shuffle`, `entrance_fits`, `entrance_child_fits`, `entrance_spirit_fits`, `adult_pass`, `entrance_child_pool`; main's calls (lines 14285-14320, 14731-14737) as `dungeonEntrances` and `bossFights` | `"entrances:<draw>"` (adult group), `"entrances-child:<draw>"`, `"entrances-mixed:<draw>"`, `"bosses:<draw>"` | Maps of door → dungeon (or room → boss), keys in the doors' order. Also takes `DoorSettings` (see the blocked list) |
| `owners.ts` | `dungeon_owners` | `"dungeon items:<draw>"` | `(rng, spots, gives, loose)`: Map of hash → dungeon. Main calls it only when `loose & MAPS_LOOSE`: Maps and compasses: Anywhere (`rando_maps=1`), or Small keys: Anywhere, which makes maps 0 into 1 (`a.maps = a.maps or 1`, line 13705) |
| `skulltulas.ts` | `mix_skulltulas`, `gate_skulltulas` (the Skulltula and heart gates) | `"skulltulas:<draw>:<a.skulltulas>:<len(able)>"`, `"skulltulas gated:..."`, `"hearts gated:<draw>:<len(pieces)>"` | Used only for **placements before 12** (`SHUFFLED_FROM`). From 12 the Skulltulas and pieces are spots of `place()`. Way 2 ports from 63, so these are for completeness |
| `stamp.ts` | main's `rest` line (13817), `stamp_settings`, the QOL words, `adult_shut_words`, from placement 64 `major_always_words` and `fixed_settings_words` (main's rewrite, 13861-13870), the stamp (13939-13963) | none | `stampOf(a, seed, which, keysMode, logicNow, placement)` gives the stamp text main writes for a new seed |

The seed number is not drawn. It is `--seed` or the options file's `rando_seed`, so there is nothing to port for it.

## Checks

- **Made-up cases:** `py -I streams/test/make_fixture.py <archived tools/rando>` writes `test/fixture.json`, about 15,000
  cases with their outputs. It calls the real functions on made-up inputs and contains no game data. Every run gives the
  same file.
  - Seeds: small, 2^31, 2^32 ± 1, 2^53 ± 1, past 2^64, and negative.
  - Prices: every mode and placement.
  - Entrances and bosses: all of their flags, made-up `fits` tables, and the throws (no change fits).
  - Hashes: 64-bit and gift-sized.
  - `gate_skulltulas` uses the **real** `collect`, with each call recorded so TS can replay it.
  - The stamp's `rest`: the real statement is cut from the source and run.
- **Real cases:** `py -I streams/test/real_capture.py <archived tools/rando> %TEMP%/.../real.json --runs 30` runs the
  frozen seed maker's `main()` with `--dry-run`, in a game folder under %TEMP%.
  - Settings: the test copy's options plus 15 variants (entrances 1, 2, 3 and mixed; adult doors; Door of Time
    shut or by song; No logic; each Shops mode; fairy prices; maps anywhere). Each seed number uses arrangement
    0, 1, 2 or 4.
  - It reads the test copy's seed-maker RomFS and never writes to it.
  - It records what main itself got: its draw, `shelf_prices`, `fairy_cost`, `behind` and `fights` (with the settings
    and logic values they came from), `dungeon_owners`' inputs and output, and `stamp`.
  - **The output is made from the game: keep it under %TEMP% and never commit it.**
- **Running the checks:** `py -I streams/test/run_quickjs.py [%TEMP%/.../real.json]` runs them in Longshot's QuickJS
  with `mod test`, using a throwaway mod and `--profile` under %TEMP% that are deleted afterwards. Each fixture gets
  its own `mod test`, because a mod's heap is 64 MB. Afterwards it removes any `local~way2-streams-test*` file from
  `%APPDATA%/Longshot/modstore/profile` (none appeared). `node --experimental-transform-types streams/test/node.ts`
  does the same in Node.js 22.7 or newer.

- **The harness's dumps:** `py -I streams/test/from_harness.py <archived tools/rando> %TEMP%/way2-harness/dumps <real.json>
  %TEMP%/.../harness.json` turns the stage-dump harness's dumps (branch `harness`) into cases: the draw, the shop
  stream, the fairy prices, and the doors and bosses. The dumps write a dict's keys sorted, so `behind`, `fights` and
  `fairy_cost` are compared as sets of pairs. Same rule: keep the output under %TEMP%.

**Results (Longshot main aa910cb's QuickJS, 2026-12-11), every case the same:**

| Fixture | Compared | What |
|---|---|---|
| `fixture.json` (made-up, committed) | 15,555 | `seed_drawn` 410, CRC-32 45, `round` 1,815, `shop_price` 1,760 sequences, the shop stream 1,152, `shops`/`shop_slots` 5, `fairy_prices` 328, `fairy_price_mode` 24, the entrance rules 5,486, `entrance_shuffle` 576, `entrance_mixed` 864, `boss_shuffle` 1,920, `dungeon_owners` 120, `mix_skulltulas` 120, `gate_skulltulas` 80, the stamp 150 x 3 (placements 12, 50, 63, 64 and 65), main's doors and bosses 400 (main's own lines cut from the source and run on made-up settings, placements 40 to 64, in main's order) |
| `real.json` (30 dry-run seeds, %TEMP%) | 178 | the draw 30 (arrangements 0, 1, 2 and 4), the shop stream 28, fairies 28, doors and bosses 30 (mixed and apart, Door of Time shut or by song, No logic, adult doors), `dungeon_owners` 2 (20 chests each), the stamp 30 + 30 |
| `real64.json` (9 dry-run seeds of a copy with PLACEMENT = 64, %TEMP%) | 54 | Major items off (with Songs off, No logic, Gold Skulltulas), Chests Overworld, the card shuffled: the stamp 9 + 9 (failed before the fix of the stamp at 64), the draw, the shop stream, fairies, doors 9 each |
| `harness.json` (31 harness dumps, %TEMP%) | 107 | the draw 30, the shop stream 24, fairies 23, doors and bosses 30 |

Two mutations make the made-up check fail, so it does catch errors: `pyRound` rounding halves up, and Dungeon entrances 3 shuffling the child's group before the adult's.
`%APPDATA%/Longshot/modstore/profile` was hashed before and after all the runs: unchanged.
The made-up check takes about 20 s in QuickJS. Most of that is seeding about 15,000 generators by text (0.4 ms each)
and the retry loops.

## Blocked: needs the logic port (branch `logic`)

- `gate_skulltulas` needs `collect` (the spheres). It is passed in as a parameter, and the check replays Python's
  recorded answers. It becomes exact end to end once the logic port has `collect`. Only placements before 12 use it.
- `dungeonEntrances` and `bossFights` take values main gets from the logic or from PROGRESSION:
  - `doorRules`: `a.open_door or (a.door_song and the Song of Time in PROGRESSION)`;
  - `nocturneFree`: the Nocturne in PROGRESSION, or No logic;
  - `childTemples` and `adultFinished`: `child_temples()` and `adult_finished()`, from the dungeon rules' table.
  The real check feeds them in from main.
- `dungeon_owners` needs `place()`'s `spots` and `gives`, after the pins and the magic trade.
- The shelves' `shield_shelf` is main's (Sword and shield with Shops). The `need` of each shelf (`shop_need`,
  `wallet_need`) belongs to the logic, not to a stream.
- Not ported:
  - the hints stream (`"hints:%d"`, `choose_hints`: logic);
  - `place()`'s `"stage2:..."`.

## Traps (from this port and the RNG cold check)

- **round-half-even.** `shop_price` does `5 * round(price / 5)`, then `10 * round(price / 10)` from placement 12. Every
  odd multiple of 5 lands on a half, and `Math.round` would change about 21% of prices. Use `pyRound`.
- **`x ** 2`.** In QuickJS, `x ** 2` and `Math.pow` are C's `pow()`, as Python's `x**2` is: Windows' and Linux's are
  not the same in the last bit, so the seed maker writes `x * x`, which is the same on every PC
  (`tools/test_seed_pow.py`). On Windows `x * x` differs from `pow()` in the last bit for about 1 draw in 2,000; that
  changed no price in 20 million tries (rng/README.md).
- **CRC-32.** `seed_drawn` uses it on ASCII, and so does `gift_hash`: `0xF1F7... | crc32(key)`. Every gift, scrub,
  song, reward and shelf id is past 2^63, so keep hashes as text or BigInt, never as numbers.
- **Sorting hashes.** Python sorts the int hashes by value. JS `sort()` with no comparator sorts numbers and bigints
  as text. This affects `dungeon_owners` (`sorted(h ...)`), `sorted(gives)`, `sorted(spots)` and `area_sources`. Use
  `cmpHash`. `place()`'s `even` fallback is the exception: it sorts hashes by `str(x)` on purpose.
- **Sorting texts.** Python sorts by code point, JS by UTF-16 unit. Use `cmpText`.
- **Dict order is part of the result.** Use `Map`, never a plain object.
  - The order of a Map built with `zip(doors, order)` is the order of the doors. `behind.update(...)` appends group
    after group.
  - `gate_skulltulas`' `where` keeps an item's first position but takes its last chest, which is what `Map.set` does.
  - In `mix_skulltulas`, the chests keep their positions, and new drops are added at the end.
- **Python's int sets have an order; a JS `Set` keeps insertion order.** Python walks an int set by value. Never walk a
  JS Set unsorted where Python walks an int set. The streams here only ask "is x in it", or sort first.
- **Tuple keys** compare element by element. **Sorting by `len` is stable.** **`min` and `max` ties keep the first
  one.** **`most_common` ties keep insertion order.** **`round(x, 1)`, `round(x, 2)` and `%.1f`:** JS `toFixed`
  rounds halves up. None of these occur in the streams here, but the logic port meets them.
- **`fairy_prices` ignores the seed's placement.** It calls `shop_price` with the default `PLACEMENT` (63 here), not
  the seed's. Since `FAIRY_PRICES_FROM` is 16, the tens rule always applies, but a PLACEMENT bump that changed
  `shop_price` would change old seeds' fairies. `fairyPrices` takes the placement as a parameter that defaults to 63.
- **`shop_price` in mode 3 (Affordable)** still makes both draws, so later shelves keep their prices.
- **`" frogs" * a.frogs`, `" gated all" * logic_now`.** The stamp repeats a word by an int, not a bool.
- **`a` changes after the stamp's `rest` is built.** `stampOf` takes the settings as asked, at line 13817 (before
  any of these changes), and makes the changes itself.
  - `a.dampe_hookshot` is forced on at 13937. That is after the stamp's line, so it never reaches the stamp unless the
    options or an old stamp set it first.
  - **From placement 64**, main rewrites `rest` itself (13861-13870). With Major items off, it forces
    `a.event_chests` and `logic_now` on, and `major_always_words` turns "major 0 logic L" into "major 1 logic 1"
    (logic 0 with No logic) and adds " gated all". With Chests Overworld or the card shuffled, `which` 1 becomes 3,
    `a.gerudo_card` becomes False, and `fixed_settings_words` drops " gerudo card 1". So at 64 the stamp is not
    the settings as asked; it is that line rewritten.
  - The first port missed this, and the cold check found it (`verified-way2-streams.md`). It is now checked by
    made-up stamps at 64 and 65 (main's lines cut from the source and run) and by 9 real seeds at 64.
- **`entrance_mixed` tries up to 1,000,000 shuffles.** With nothing fitting, that is several seconds in QuickJS. Python
  stops at the same count.
