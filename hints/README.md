# hints/: what the seed maker decides after `place()`, in TypeScript

Part of the Way 2 port (the seed maker inside Longshot). Ported from `tools/rando/rando_seed.py` **frozen at Hookshot
ef7532a2**, at **placement 64**. Plain TypeScript, no Node or Longshot imports in `src/`; it runs in Longshot's QuickJS.
It uses `../rng` (Python's `random`), `../streams/owners.ts` (`dungeon_owners`) and `../logic/src/py.ts` (rules as
Python holds them), unchanged. Hashes are 16-digit hex text, dicts are `PyMap`s in Python's insertion order.

## In plain words

- **Ported:** everything after `place()` that *decides* something, as opposed to writing a file: the trades and
  bookkeeping right after it, which hints the Gossip Stones say, where the spoiler says each sphere's item is, and the
  rule of every check as the Tracker and the Checks page read it.
- **Checked:** on 32 seeds made by the Python seed maker at placement 64 (fifteen setting groups; 31 with hints on),
  every value is the same in QuickJS: every gift and drop, every owner, the 40 stone lines word for word, every sphere line, every check's
  Tracker rule way by way in order. See [Checks](#checks).
- **Also ported:** the small text files the mod reads (`src/files.ts`: checks, check_after, check_ways, hints,
  dungeon items, tracker counts, bosses, entrances, key rings, starting items, skull tiers, shelf flags, Triforce,
  spoiler.txt and the stamp). On 35 seeds every one is byte for byte Python's. See
  [The small text files](#the-small-text-files-srcfilests).
- **Not ported:** the game files (stones' text, flows, map files) and a few text files.
  [The list](#left-file-making-port-later-or-let-the-mod-write-them) says what each part does and whether the mod
  can write it itself.

## What is ported

| File | Python (rando_seed.py at ef7532a2) | What it decides |
|---|---|---|
| `src/after.ts` `afterPlace` | main 14937-14988, `bombs_out_of_chests` (3742, called at 15069) | Magic off the shop shelves (traded with the first spot, by hash, no harder than every way of the shelf's rule); the maps' and compasses' dungeons (`dungeon_owners`, `"dungeon items:<draw>"`, from `streams/`); the key tags taken off into `owners`; the joined Gold Skulltulas, pieces and pots split back into `skull_drops`, `heart_drops`, `pot_drops`; a chest of bombs made a blue rupee |
| `src/hints.ts` `heldOf` | main 15808-15825, `hint_part` (10902), `hint_key` (10941), `gift_place` (14166) | The hints' list of every check: its area or `<folder>/<part>` (by distance to the area's named parts), its item, a key away from its dungeon as `<key>@<dungeon>` |
| `src/hints.ts` `chooseHints`, `stoneHints` | `choose_hints` (10954), main's call (15834), `start_held` (9514) | The item, way and foolish hints, and which stones say each, drawn from `"hints:<draw>"` |
| `src/hints.ts` `hintItem`, `hintArea`, `hintText` | `hint_item` (10865), `hint_area` (10912), `spaced` (9872) | The words. `hintItem` is needed to pick (one hint per item's words in an area, with Progressive items); the line itself is `hintText`'s |
| `src/spoiler.ts` `sphereSource`, `sphereLines` | main 16694-16704 | For each sphere's item, the place the spoiler names (first spot in `gives` order, else a Gold Skulltula's, else a piece's, else "its own chest") |
| `src/tracker.ts` `trackerRules` | main 16959-16968 (`moved_boss` to `tneeds`) and the rules handed to `check_lines` (16975-16992); `boss_rooms_of` (14740-14753), `story_waits` (9683) | Each check's Tracker rule: a moved Boss Key added where its boss's room or ending waits, a bottle for a Gold Skulltula in bean soil, cut by `fit_rule`; the six kinds' rows in `check_lines`' order |
| `src/tracker.ts` `fitRule`, `ruleText`, `ruleLine`, `keyCodes` | `fit_rule` (10607), `rule_text` (10602), `key_codes` (10589) | The rule as the Tracker's letters (`KS,BB/HS`, `T<N>`, `K<n>`, `B<n>`), what the mod's `logic.ts` reads |
| `src/consts.ts` | | Typed getters over the module's constants (exported at run time from the frozen source, as `logic/` takes them) |

**The spheres themselves** are `place()`'s: its accept sweep (`collect()`, `logic/src/sweep.ts`), returned with
`gives`. Nothing after `place()` sweeps again at placement 64 (`gate_skulltulas` re-sweeps only before placement 12).
So the "playthrough" is place()'s output; this folder only says where each item is.

### Inputs from the game (read at run time, never shipped)

- the stones' labels: `GOSSIP_*` of `EventFlowMsg/GossipStone.msbt` in any language's `Mals` archive, without
  `GOSSIP_RumorCommon_*` (`msbt_labels`; 40 on this game);
- the areas' named parts (`sub_areas`: the maps' `LocationArea` marks: place, reach, name) and each check's place
  (chests, Gold Skulltulas, pieces, pots; a shop shelf's from `SHOPS`);
- the map files' chests that are an `Obj_TBox_*` actor (`bombs_out_of_chests`);
- everything `place()` and `makeNeeds` take or give (spots, gives, needs, holds, PROGRESSION, ...).

### What the TS port still needs from the logic

`trackerRules` falls back, as Python does, to `skull_asks(h)` and `heart_asks(h)` for some checks. `makeNeeds`
computes those internally but does not return them, so they are inputs here (`skullAsks`, `heartAsks`). The logic port
should export them. Python takes the fallback whenever the rule **asks for nothing**, not only when there is none
(`tneeds.get(h) or skull_asks(h)`: an empty frozenset is false): 0 to 11 Gold Skulltulas and 0 to 104 pots or pieces a
seed here.

## Traps met here (on top of `../rng` and `../streams`)

- **`x or y` on a rule.** `frozenset()` (asks for nothing) is false in Python; an `Either` (a tuple, never empty) is
  true. `trackerRules` uses `truthy()`, not `??`.
- **`sorted({(item, area)})`** sorts tuples element by element, by code point: `cmpStr` on the item, then the area.
- **`math.hypot`.** CPython's is correctly rounded (nearly always); JS's `Math.hypot` makes no such promise. `hypot()`
  here sums the squares exactly (Dekker) and corrects the square root once. It decides `< reach` and which part is
  nearest.
- **Sets as Python walks them.** `sub_areas` is a set of tuples holding a text: its order changes from run to run in
  Python. Market has two `TimeTemple` parts, and they come in that run-dependent order; but `check_pos` takes the
  first part of a name only for `HINT_GIFT_PARTS` (Lon Lon Ranch's, one part), and `hint_part` sorts by distance, then
  name. So no seed's text depends on the order. `hint_part`'s tie-break itself (two parts at one distance, which no
  seed has) is checked by `test/unit.test.ts` against Python's answers (`run_quickjs.py --unit`). `AGE_NEVER` is a frozenset: `C.fs`, not `C.list`.
- **Hashes sorted as ints.** `sorted(gives)` in the magic trade: the 16-digit hex text sorts as the ints do.
  `streams/owners.ts` takes decimal or `0x` text (it sorts with `BigInt`): `afterPlace` hands it `0x`-prefixed hashes.
- **The order of `owners`.** `dungeon_owners`' entries first, then each key tag in `gives` order.

## Checks

- `python -I hints/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --base <options.ini> --work <%TEMP%
  folder> [--jobs 4]` makes each seed's dump with `tools/export_hints.py` (several at once), then runs
  `test/run_quickjs.py` on them and deletes them (unless `--keep`).
- `tools/export_hints.py` copies the frozen source to a private `%TEMP%` folder, sets `PLACEMENT = 64`, puts three
  recording calls before lines of `main()` (they read its locals, change nothing), wraps `choose_hints` and
  `dungeon_owners`, and runs `main()` with `--dry-run` on a private game folder (no file is written; it returns after
  the spoiler's lines, about 90 s a seed, most of it the file-making's reading). It records place()'s output and the
  after-place inputs, the state where the stones' block begins, `choose_hints`' arguments and result, what
  `check_pos` reads, the spoiler's sphere lines, and `tneeds` and every check's Tracker rule made by running the
  source's own lines in `main()`'s locals. **The dumps are made from the game: keep them under %TEMP%, never commit.**
- `test/check.ts` runs every step from Python's `place()` output (not from Python's in-between values: `heldOf` reads
  `afterPlace`'s output, `chooseHints` reads `heldOf`'s) and compares; `test/run_quickjs.py` runs it in Longshot's
  QuickJS with `mod test` (a throwaway mod and `--profile` under `%TEMP%`, one `mod test` a dump, both deleted after;
  any `local~way2-hints-test*` file in `%APPDATA%/Longshot/modstore/profile` is removed: none appeared).

Run of 2026-12-11 (Longshot main aa910cb's QuickJS; base: the test profile's seed maker options; romfs: the test
profile's): **32 of 32 seeds the same**, 1,410 to 4,599 values
compared a seed, about 98,000 in all, no difference.

| Group | Seeds | Compared a seed | Covers |
|---|---|---|---|
| Beginner-like | 101, 102, 103 | ~1,410 | no Gold Skulltulas, maps from the start |
| Standard-like | 201, 202, 203 | ~2,400 | keys and Boss Keys Anywhere (owners from the tags), shops |
| Everything-like | 301, 302, 303 | ~4,600 | maps Anywhere (`dungeon_owners`), pots, magic on a shelf traded (303), chests of bombs |
| Test profile | 11, 401, 402, 12, 13 | ~4,570 | Boss shuffle (Tracker's Boss Keys by room), entrances mixed, magic traded (11, 13) |
| Single modes | 501-508 | 1,400-2,400 | keys own dungeon, forest shut, dungeon doors, Chests: Dungeons, not progressive, Triforce Hunt, letter/Hookshot/card, Door of Time shut |
| Placement 64 extras | 601-607 | 1,300-4,600 | Chests: Dungeons with three presets, the letter shuffled |
| More | 701, 702, 703 | 2,335-4,599 | hints off with keys Anywhere; Pieces of Heart off; Everything not progressive with Boss shuffle |

Compared per seed: `gives`, `owners`, the three drop maps and `spots` after the step (and `gives` again at the
spoiler); `gift_place` of every gift; every entry of the hints' list; the 40 (label, line) pairs; every sphere line;
every check's `tneeds` and each kind's rows (chests, Gold Skulltulas, pots, pieces, gifts, shelves). A mutation
(sorting the item hints by item only) is caught on seed 11 ("a bottle ... in the Shadow Temple" for "... Kakariko
Village").

Time in QuickJS (decoding the dump's values included): the after-place step 25-190 ms, the hints' list 1-48 ms,
`chooseHints` 3-9 ms, the Tracker's rules 27-380 ms. Once a seed, not once a try.

## The small text files (`src/files.ts`)

Each returns the file's exact text, as main writes it at placement 64 (16694-17051 and what they call). `seedTextFiles`
gives all of them by name (`null`: main writes none, and removes one left by an earlier seed).

| File | Function | Python |
|---|---|---|
| `checks.txt` | `checksText`, `checkLines`, `checkRows`, `checkLine`, `checkName`, `chestFront`, `grottos`, `wayIn`, `giftKeys` | 16975-16992, `check_lines` 10761, `check_rows` 10709, `check_name` 10549, `chest_front` 9954, `grottos` 10676, `way_in` 10688, `gift_keys` 10577, `user_ages`, `ages_fixed` |
| `check_after.txt` | `checkAfter`, `checkAfterText` | `check_after` 9691 (read back from `checks.txt`, the starting items and `entrances.txt`, as `check_after_files` does) |
| `check_ways.txt` | `checkWaysText` | `check_ways` 9640 (Ocarina Atlas's `atlas_ways.json`: an input) |
| `rando_hints.txt` | `hintsFileText` | 16904 (the stones' places: `stone_places`, an input) |
| `dungeon_items.txt`, `dungeon_shelves.txt` | `dungeonItemsText`, `dungeonShelvesText` | 16922-16932 (`murmur3`) |
| `tracker.txt` | `trackerText` | `tracker_lines` 9596 and main's counts 16914 |
| `boss_doors.txt`, `entrances.txt`, `keyrings.txt` | `bossesText`, `entrancesText`, `keyringsText` | 16933-16953 |
| `start_items.txt`, `skull_tiers.txt`, `dungeon_words.txt` | `startText` (`startLines`), `skullTiersText` (`skullTiers`), `dungeonWordsText` | `start_lines` 9524, `skull_tiers` 2591 |
| `shelf_flags.txt`, `new_game_flag.txt`, `triforce.txt` | `shelfFlagsText`, `newGameFlagText`, `triforceText` | 17000-17014 |
| `spoiler.txt` | `spoilerText` (with `spoiler.ts`' sphere lines) | 16694-16735, 16877, 16910 |
| `rando_stamp.txt` | `seedStamp` (`streams/stamp.ts`' `stampOf` plus placement 64's two changes) | 13861-13871, 13939-13965 |

`src/pyfmt.ts` holds Python's number texts: `'%.1f'` and `round(x, 1)` (`f1`, `round1`: an exact half rounds to even,
`0.25` to `0.2`, and `-0.0` keeps its sign; JS's `toFixed` rounds it up), `repr()` of a float and of a tuple
(`floatRepr`, `posRepr`: the spoiler writes and **sorts** by `str(pos)`), `'%-Ns'`, `'%08x'`, MurmurHash3 on UTF-8,
and `math.hypot`/`math.dist` correctly rounded.

**Found on the way:**

- **The spoiler's doors and bosses never reach `spoiler.txt`.** Main puts the "Dungeon entrances" and "Boss shuffle"
  lines before its spoiler list (16936, 16944) after it has made `spoiler_text` from it (16910). The port writes what
  Python writes (without them); they are in `entrances.txt` and `boss_doors.txt`.
- **`spoiler.txt` and `rando_stamp.txt` have the platform's line ends** (`finish_seed` opens them without
  `newline="\n"`): `\r\n` on Windows, `\n` on Linux. `seedTextFiles(..., crlf)` makes either; every other file is `\n`.
- **The stamp at placement 64** is not `stampOf`'s alone: main first makes Major items on (`major_always_words`) and
  Chests Overworld All with no Gerudo's Card (`fixed_settings_words`). Seed 507 (Gerudo's Card on) caught it.
- `tracker.txt` sorts a **set** of areas by their names: two folders of one name would come in Python's set order
  (none in this game: ties break by the folder's name here).
- `check_name`'s `about` is the actor's facts as an object (`big`, `room`, `night`, `soil`, `turned`).

The Tracker's rules come from `trackerRules`, which now takes `makeNeeds`' `skullAsks`/`heartAsks` (branch `logic`
61af940, merged): `trackerRules(C, { ..., skullAsks: made.skullAsks, heartAsks: made.heartAsks })`. The checks here
feed Python's recorded answers in their place (the dumps do not run `makeNeeds`; `logic/` checks those two itself).

### The files' check

`python -I hints/tools/run_diff.py --files ...` (the same options as above): `tools/export_files.py` runs the frozen
`main()` **without** `--dry-run` in a private `%TEMP%` game folder (about 100 s a seed: it writes the whole seed
there), records main's values just before `finish_seed`, reads the text files back byte for byte, and deletes the
folder. `test/files_check.ts` makes every file in QuickJS from those values (the Tracker's rules by `trackerRules`,
the spheres' lines by `sphereLines`, the stamp by `seedStamp` from the settings as main's `rest` read them) and
compares the UTF-8 bytes. Result (2026-12-11): **35 of 35 dumps the same, 18 files each, 6,405,206 bytes in
all** (the 32 seeds plus 704 chests overworld, 705 major and songs off, 706 no logic). A mutation (`f1` as plain
`toFixed`) is caught at once: `checks.txt` differs on 301, 201 and 101 (a `.x5` position rounded up).

### After the cold check of 9b846e6 (`share/research-2026-12-12/verified-way2-hints.md`)

- **`behind_door` reads main's `waits` late** (logic/src/needs.ts). Python's `behind_door` looks `waits` up when it
  is called, and main rebinds it to `boss_key_story`'s at 14850 (Boss Keys Anywhere with logic), so the Tracker's
  `skull_asks`/`heart_asks` see each boss's check and ending among the waits too. `makeNeeds` now keeps one `waits`
  that the Boss Keys' step rebinds, as main does. Checked with logic's own `rules_diff.ts` (run in QuickJS:
  `run_quickjs.py --rules <frozen tools/rando> consts.json <export_rules.py dumps>`, a shim for its `node:` imports) on
  the three test-profile seeds and six new ones in `logic/tools/run_diff.py`'s `RULES_MORE` (`p64-doors-boss-keys`
  716-717, `p64-mixed-boss-keys` 718-721: Boss Keys Anywhere, dungeons behind other doors, mixed across ages for the
  last four): **9 of 9 the same**, every rule at place(), every `skullAsks` (100) and `heartAsks` (530 or 544). With
  the old `const waits` the nine are the same too: on these seeds the extra term (`child_done` of a boss's own dungeon)
  is always absorbed by the rule it is added to, as the cold check's probe found (0 of 622). So the fix follows Python
  by its reading, not by a seed that tells them apart.
- **Python's error paths throw here too.** A shelf (or a chest, or a gift) with no rule in the Tracker's rows is
  Python's `KeyError`: `trackerRules` throws. `start_need` of a rule of None with starting items held is Python's
  `TypeError`: `makeNeeds` throws (it returned null). No real seed reaches either.
- **`hint_part`'s tie-break** is checked by `test/unit.test.ts` (`run_quickjs.py --unit`): seven made-up places with
  Python's answers (hint_part cut from the frozen source by `ast` and run); 7 of 7 the same, and the tie-break turned
  to the larger name gets 3 of 7.

## Left: file-making (port later, or let the mod write them)

Stages 10 and 11 (`main()` 15054-17050) turn the decisions above into files. None of it changes an item's place or a
rule. "Mod" means Longshot's own mod can make it from the decisions at run time (it already reads the game files).

**Text files:** ported (above), but for `rando_manifest.txt` (the list of every file written), `pot_looks.txt`
and `shelf_tiers.txt` (they name the pots' and shelves' actors of the game files), the check rules' copies
(`user_rules_used`, `user_rules_found`), `seed_try.txt`, the Jabu-Jabu and scarecrow flag files, and Archipelago's.
Inputs taken as given, decided before `place()`: `shelf_flags` (14237, the flags' names), `ring_counts`
(`keyrings` 1581), `skull_tier_list`.

**Game files (large; the mod likely patches at run time instead):**

- The stones: each hint's line into `GossipStone.msbt` of every language (`hint_line`, `hint_wrap`, `msbt_set`), the
  stone's flow opened without the Mask of Truth and marked heard (`stone_talk_open`, `stone_heard_flow`).
- Skulltula House hints (`rando_house_hints`): the cursed man's lines list the rewards (no choice is made).
- Every map file changed (chest items, sizes `chest_kinds`, `CHEST_DUNGEON_WORDS`, fixes), the flags list (open
  ways), item packs made pick-ups, Triforce Hunt's piece, every gift's and lesson's flow (`gift_items`, songs, scrubs'
  and Talon's lines, guards, Epona's Song), the shops (shelves' items and prices, tiers), the Gold Skulltulas' dungeon
  drops (`pot_fall_rows`), the bags' words, Either age's items, the magic item, ocarinas' held items, Open Door of Time,
  the Bombchu Shop, Jabu-Jabu as an adult, cutscenes, Dampe's race words, drawbridge rupees, Bombchus' limit, the
  songs' look, fast pushing, bombs without the bracelet, low health, Gold Skulltulas by day, pieces' and pots' actors,
  the shelves' family maps, quests, archery and bowling wins, the bottle sold, the Goron's bag, the size table
  (`size_tables_made`), and writing every file (`remove_old`, 16858-16880).

**Not ported, test-only:** `test_chests.txt`, test pins (`read_pins`, `pin_swaps`, `pin_owners`),
`RANDO_TEST_SHOPS`, `RANDO_TEST_HEARTS`, the placement-before-12 Skulltula streams (in `streams/`).
