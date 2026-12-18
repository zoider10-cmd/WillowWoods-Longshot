# pipeline/: a whole seed, from the options file and the world, in TypeScript

Part of the Way 2 port (the seed maker inside Longshot). It joins the ported pieces (`rng/`, `logic/`, `streams/`,
`place/`, `hints/`) into one function, `makeSeed(options, world, tables)`, that makes a **new** seed as
`tools/rando/rando_seed.py` **frozen at Hookshot ef7532a2** makes it with `PLACEMENT = 64` (written into a private
copy; nothing in a Hookshot checkout was edited). Plain TypeScript, no Node or Longshot imports in `src/`: it runs in
Node 22 (`--experimental-transform-types`) and in Longshot's QuickJS.

## In plain words

- **What it does:** given the options file's text (`hookshot_options.ini`), the game's map files' actors and two
  lists read from the game, and the tool's own tables, `makeSeed` returns every decision of the seed (which item is in
  which check, the shop and fairy prices, the dungeon doors, the bosses, the dungeon items' owners, the Skulltulas',
  pieces' and pots' drops, the Gossip Stones' hints, the spoiler's spheres, the Tracker's rules, the stamp) and the
  small text files the mod reads (checks.txt, tracker.txt, rando_hints.txt, spoiler.txt, ...), byte for byte.
- **Checked:** on 56 seeds made by the Python seed maker (the harness's whole regression set at 64, more seed numbers
  of the presets, Open forest shut, later arrangements, tied and player's check rules, the owner's test copy's options
  files, an options file of the format's oddities, BOMs, other scripts' digits, a seed number past 2^53), the
  TypeScript gives **exactly** Python's: every value listed above and every small text file, byte for byte; where
  Python stops, the same outcome and the same words. 14 of them were also made in Longshot's QuickJS: the same.
- **Speed:** in Longshot's QuickJS a seed takes 0.25 to 3.7 s, most of it the fill (see [Speed](#speed)); Python's
  main() takes about 40 s for the same seed here (its file-making included).

## Use

```ts
import { makeSeed } from "./pipeline/src/seed.ts";
const out = makeSeed(optionsText, world, tables, { crlf: false });
// out.outcome: "made" | "nothing" (Randomizer or Chests off: main's line in out.message) | "stop" (main's sys.exit or
//   make()'s, its words in out.message). Nothing else: any other exception is a bug, not a seed's outcome.
// out.seed: the seed number, a bigint past 2^53 (Python's int); out.front: main's `a`, which, keys_mode, logic_now...
// out.secondGo: made in make()'s two goes (below)
// out.decisions, out.files ({name: text, or null: not written}), out.tries (the arrangement made), out.notes
```

- **options:** the options file's text. `opts.seed` stands for the command line's `--seed` (else `rando_seed`), a
  number or a bigint. It is read as Python reads it (`src/pytext.ts`): Python's whitespace (U+001C-U+001F and U+0085
  are space; a BOM is not, so a BOM inside the file, or before the first line's `rando_start_items` key, which
  `start_option` reads as plain utf-8, keeps its line from being read), `int()` of any size and any script's digits.
  A player's check rules saved with a BOM lose their first line, as in Python.
- **world** (`World`, `src/front.ts`): the game's facts, read at run time, never shipped:
  - `files`: every map file under `romfs/Banc` (`.bcett.byml`), its path from the romfs, and its actors in file
    order: `h` the Hash (16 hex digits; `h32` when the file holds a 32-bit one), `g` Gyaml, `n` Name (read for the
    Gossip Stones and the grottos' `DestinationAnchor`s only), `t`/`r`/`s` Translate, Rotate and Scale (three float32
    each, as doubles; left out unless three), `d` the Dynamic entries `[name, BYML type, value]` (a string's text, else
    the raw 32-bit value). Per file: `dropKey` (its key table has `Drop__DropActor`), `parses` (the whole file reads as
    a BYML tree), `skipped` (it could not be read: main skips it), `stones` (a `Banc/<folder>/<name>.bcett.byml.zs`
    holding the stones' actor: every Gossip Stone dict anywhere in its tree, `[Name, Translate]` in `stone_places`'
    walk order; without it the top-level actors are read). `slimWorld()` keeps only what is read (the
    actors of the checks' kinds, the stones and the anchors, and of their Dynamic entries the ones read): Longshot's
    `read.placements` can be asked for those alone. (C1, whether the rule tables may be keyed by the game's ids, is
    still open; this input keeps them read from the game.)
  - `stoneLabels`: the Gossip Stones' labels, `GOSSIP_` and not `GOSSIP_RumorCommon_`, in the first Mals archive with
    `EventFlowMsg/GossipStone.msbt`, in its LBL1 order (`msbt_labels`).
  - `lessonFlagged`: the lesson names (`lesson_flag`) whose `HavePlayedGetEvent.`/`IsGet.` flags the game's flag list
    has (`flag_defaults` at 14624; null: the list could not be read).
- **tables** (`Tables`, `src/seed.ts`): the tool's own files: the module's constants (pyjson, as exported), the four
  rule tables (`dungeon_rules_61.json`, `dungeon_rules_25.json`, `overworld_rules_61.json`, `dungeon_keyless.json`),
  `POT_TABLES` (only their pots' ids are read), the check rules' files found (`check_rules.txt`, then a player's
  `my_check_rules.txt`), `atlas_ways.json`'s ways. `test/node.ts` `readTables` reads them as main does.

## What is ported here

| File | Python (rando_seed.py at ef7532a2) |
|---|---|
| `src/front.ts` `settingsOf` | main() 13649-14003 for a new seed: `settings()` (9534), `start_option`, `start_codes`, `triforce_numbers`, every `a.*` main sets, `which`/`keys_mode`, `logic_now`, `shield_shelf`, the stamp's settings (13809), then `MAJOR_ALWAYS_FROM`, `FIXED_SETTINGS_FROM` and `DAMPE_HOOK_FROM` at 64, and "nothing to shuffle" |
| `src/front.ts` `worldOf` | main() 14010-14145: `chests` (3622), `marks` (9881: `about`, `exits`, `sub_areas`), `hearts`, `boss_hearts_into`, `sun_arrows`, `ruto_letter`, `skulltulas` (4216, with `byml_parse`'s whole read), the pots and `placed`, `stays_why` (3580, `HOOK_SHUFFLED`), the chests merged by hash; `pot_actors` (1036) |
| `src/names.ts` | the check rules' text (13884-13903), `user_rules_parse` (842), `list_names` (14494) with `check_names`, `user_names`, `user_rule_key`, `user_rules_found` |
| `src/seed.ts` | `make()`/`more_tries` (SeedRetry: arrangements 1-4, `seed_drawn`), and main()'s order: shop prices, fairy prices, the doors (14285, from `PROGRESSION` then) and bosses (14733) by `streams/`, `makeNeeds`, `prepare`, `place` (its `ValueError` -> SeedRetry with the logic, every chest and the major items, else a stop), `afterPlace`, the drops and `skull_tier_list` (14990-15053), the hints (15805: `choose_hints` on `hints:<draw>`, `stone_places`), `shelf_flags` (2972), `hole_anchors` (10650), the Tracker's rules and the spheres, `seedTextFiles` and `seedStamp` |

Changed in the pieces (merged here): `logic/src/needs.ts` takes the doors and bosses as functions (made when main makes
them, from `PROGRESSION` then) and the check rules as a function called at list_names' point (`UserPoint`); `Made.place`
returns what the steps after place() read (`able`, `joined`, `shelves`, `shelfPrices`, `magicChest`, `ringCounts`,
`behind`, `fights`); the shelves' gift names are Python's (`<shop>: shelf N, P rupees`: checks.txt has them).
`hints/src/files.ts` `checkRows` can give the tied rows (list_names' `ties`).

## The check

1. `py -I pipeline/tools/run_check.py --rando <frozen tools/rando> --romfs <romfs> --harness <way2-port-harness/harness>
   --work <%TEMP% folder> --node <node.exe> [--jobs 4] [--only a,b] [--keep]`: `tools/export_seed.py --world` exports
   the world once (8 s); then for every case of the harness's `regression.txt` and `MORE`, `export_seed.py --seed`
   runs the frozen seed maker whole (a private copy with `PLACEMENT = 64`, a private game folder with that case's
   options file alone, no `--dry-run`), recording from main()'s locals (hooks that read, change nothing) the front's
   values, the check rules' lines found, the decisions, the Tracker's rules (the same code as main's 16950-16968, run on
   its locals) and the small text files as written (their bytes); a SeedRetry is the next arrangement's run, as
   make() goes. Then `test/node.ts` makes each seed with `makeSeed` from the options text and the world alone and
   compares (`test/check.ts`). Everything exported is game-made: it stays in `--work` and is deleted unless `--keep`.
2. `py -I pipeline/test/run_quickjs.py --node <node.exe> --consts <consts.json> --rando <frozen tools/rando> --world
   <world.json> <record.json>...`: each record made a fixture (`test/slim.ts`: the slim world, the overworld variants
   the seed reads, the pots' ids: 2 to 3.5 MB) and checked in Node, then in Longshot's QuickJS (`mod test` over the fake
   game, a throwaway mod and `--profile` under %TEMP%, deleted after; nothing of the mod's is left in
   `%APPDATA%/Longshot/modstore/profile`).

### Results (2026-12-11)

| Seeds | Result |
|---|---|
| The regression set at 64: beginner, standard (11, 22), everything (11, 33), Chests Overworld, Dungeons and Off, Major items off, Songs off / spots / anywhere with ocarinas, small keys own / anywhere, keys off with maps anywhere, entrances adult / child / both / mixed / mix unused / Door of Time shut, bosses, bosses with mixed entrances, pots, pots with keys anywhere, shops any price / affordable, Master Sword, door song with Triforce Hunt, no logic, letter-card-start | **SAME** (31; Chests Off: "nothing to shuffle" on both sides) |
| standard 301, 302; everything 301, 302; beginner 301; pots-keys-anywhere 306; bosses-entrances-mixed 503; Open forest shut (standard 501, everything 502) | **SAME** (9) |
| standard 11 arrangement 1, everything 11 arrangement 2 (`firstTry`, Python's `--try`) | **SAME** (2) |
| Tied check rules (make()'s second go: standard 11, everything 12); arrangement 4 entered directly; Entrances: Adult with Mixed asked, unused (Major and with No logic and Boss shuffle) | **SAME** (5) |
| The cold check's files (2026-12-11): the owner's test copy's options file (seed 1200901882) and items test (1305684517); the format's oddities (a BOM, CRLF, `[section]`, `#`, tabs around `=`, a key twice, `+2`, `1_0`, `03`, `0x1`, `yes`, ` KS , ds,,`); a BOM before `rando_start_items`; a BOM inside the file with fullwidth and Arabic-Indic digits; seed 9007199254740993; a player's check rules with a BOM, and a player's own (CRLF, comments, lower case, a curly apostrophe, `#2`, a hash, an unknown item, a check not there, a line not a rule) on standard 702 and everything 715 | **SAME** (10) |
| `test/text.test.ts`: settings(), start_option(), start_codes() and user_rules_parse() on 12 texts at Python's text edges, against Python's own answers (`tools/text_cases.py`) | **SAME** (35) |
| QuickJS, 2026-12-11: seed 9007199254740993, the BOM and digits file, the owner's options file, the check rules with a BOM | **SAME** (4, each twice) |
| QuickJS (Longshot main aa910cb, `mod test`, the fake game): standard 11, everything 11, beginner 11, pots-keys-anywhere 22, entrances-mixed 11, bosses-entrances-mixed 22, songs-anywhere-ocarinas 22, shops-any-price 11, no-logic 11, standard 11 arrangement 1 | **SAME** (10, each made twice in one run) |

The check fails on each mutant the cold check made: `a.entrance_mix` without `rando_entrances === 3` (2 seeds differ),
the pots' AGE_NEVER left in (12 seeds differ, by the cold check's run), and the arrangement loop's `<` for `<=` (arrangement 4: a stop here, made by Python).
Where Python does not make the seed, the outcome ("nothing" or "stop") and its words must be the same; main's `a`,
which, keys_mode, logic_now, shield_shelf and the placement are compared with Python's own; the draw is compared as
text.

"SAME" is every value: the stamp, the logic flag, the check rules' lines found (3 of check_rules.txt's on each seed
with the regression set's settings), every check's item in gives' order, the shelf and fairy prices, the doors, the
bosses, the owners, the three drop maps, the hints (label and words), the spheres and their spoiler lines, every
tneeds rule and the Tracker's rows of the six kinds (rules as canonical text, ways in order), and every small text
file of the 19 Python may write (rando_stamp.first.txt only in a second go): the 11 to 16 it wrote byte for byte (spoiler.txt and rando_stamp.txt with Windows'
line ends, `crlf`), and the others not written here either.

**A natural SeedRetry** (a seed number whose own arrangement fails, so Python itself moves to the next one) was
searched for with makeSeed (which matches Python on every seed above) over 2,150 seed numbers: 150 each of standard,
everything and bosses-entrances-mixed, 250 each of Chests: Dungeons, pots with keys Anywhere, door song with Triforce
Hunt, everything with Boss Keys Anywhere and Boss shuffle, and Dungeons with pots, keys, Triforce Hunt and Boss Keys,
and 200 each of two shut-world mixes (forest, Deku Tree and Door of Time shut, entrances mixed, Boss shuffle). Also
tried: a player's check rules asking "only: Longshot, Hammer, Golden Gauntlets" (and the like) of up to 333 checks.
None failed its own arrangement: at placement 64 the fill finds a way on the first arrangement. (Chests: Dungeons
with the Door of Time shut and both adult doors shut stops on most seeds, "fewer chests take part than it needs", but
that is a stop with Chests not All, not a retry.) So the step from arrangement 0 to 1 is checked through `firstTry`
(each arrangement made from `seed_drawn`, as above) and `place/test/fuzz.ts` (place()'s 400 tries running out, 650
made-up worlds), not on a seed where Python itself retried. Test pins, which made the place check's failing seeds,
are not ported here (`pin_swaps`, `pin_owners` and the stamp's pins words: test-only).

**The second go** (`USER_AGAIN`): with a player's `my_check_rules.txt` naming one of Kakariko's two adult "Chest
(purple rupee)" at one place (standard 11, everything 12), Python makes the seed without the lines, then once more
with them found by the list the first go wrote (make()'s `last("second")`, `SECOND_GO`). makeSeed does the same
(`out.secondGo`); `export_seed.py` records the second go (a run of its own on the first go's game folder).

## Speed

Longshot main aa910cb's QuickJS, `mod test`, the fake game, this PC (two Node scans running beside it); the whole
makeSeed, ms, first run / second run:

| Seed | QuickJS | of it: makeNeeds, place, files |
|---|---|---|
| standard 11 | 3691 / 3493 | 843, 2133, 82 |
| everything 11 | 2166 / 2097 | 530, 1118, 225 |
| beginner 11 | 255 / 259 | 101, 45, 60 |
| pots-keys-anywhere 22 | 2254 / 2307 | 525, 1259, 256 |
| entrances-mixed 11 | 2595 / 2511 | 608, 1403, 243 |
| bosses-entrances-mixed 22 | 2234 / 2401 | 509, 1434, 230 |
| songs-anywhere-ocarinas 22 | 687 / 702 | 190, 317, 88 |
| shops-any-price 11 | 727 / 649 | 145, 316, 87 |
| no-logic 11 | 370 / 365 | 137, 78, 76 |
| standard 11 arrangement 1 | 1166 / 1183 | 143, 862, 81 |

The world's mapping takes 20-200 ms, the hints under 15 ms, the Tracker's rules under 100 ms. Node: 0.3 to 7 s a seed
(41 seeds, median 2.2 s, four at a time beside Python's exports). A seed whose arrangement cannot be made spends all of
place()'s 400 tries first (place/README.md: 37 s in QuickJS) before the next arrangement: in a worker with a time limit
that path needs room. The fixture (slim world, the seed's overworld variants) is 2.3 to 3.5 MB of JSON: a mod's 64 MB
heap holds it with room.

## Not made here

- An old seed made again (`same_seed`: its kept placement, `seed_try.txt`, the lines kept beside its stamp), the test
  files (test drops, chests, gifts, pickups, pins, placement), Archipelago, `--if-changed`: none is a new seed in
  Longshot.
- File-making beyond the small text files (the game's packs, `rando_manifest.txt`, `pot_looks.txt`,
  `shelf_tiers.txt`, the kept check rules' copies): see `hints/README.md`, "Left".
