# logic/: the rules' evaluator, the sweep and the rule making, in TypeScript

Part of the Way 2 port (the seed maker inside Longshot). Ported from `tools/rando/rando_seed.py` **frozen at Hookshot
ef7532a2** (`PLACEMENT = 63`). Plain TypeScript with no Node or Longshot imports in `src/`, so it runs in Node 22.18+
(which runs `.ts` as is) and in Longshot's QuickJS (a mod's entry, worker or content module).

## In plain words

- **Ported:** the part that answers "with these items, can Link get this check?" (the evaluator) and "given where every
  item is, what can Link reach, round by round?" (the sweep). The seed maker uses the sweep to accept a seed, and its
  fill asks it once per item placed. The Tracker and the Checks page need the same two answers.
- **Checked:** on 20 seeds made by the Python seed maker (four setting groups after the seed builder's presets, eight
  single modes), the TypeScript sweep gives exactly Python's answer at every step: the same rounds, the same items in
  each round in the same order, the same places reached, the same items held at the end, every recorded fill question
  answered the same, and every check of the seed "in logic" from the same round. Also in QuickJS (4 seeds).
- **Fast enough:** in Longshot's engine one whole sweep takes about 0.6 to 1.6 ms; the fill's 160 questions about
  8 to 19 ms a try. See [Speed](#speed).
- **Also ported, for new seeds (placement 64):** how each check's rule is *made* from the tables, the settings and
  the seed's checks (`main()` 14147-14850 and the functions it calls). On 30 seeds every check's rule comes out as
  Python's, way for way and in the same order, and so do the gating items, King Zora's rule and the counted tokens.
  See [The rule making](#the-rule-making-placement-64).
- **Not ported yet:** `place()` itself. See [What place() needs next](#what-place-needs-next).

## What is ported

| File | Python it ports (rando_seed.py at ef7532a2) |
|---|---|
| `src/rules.ts` | `Either`, `either()`'s shape, `met()` (3380), the token words `tokens()`, `token_marks()`, `token_count()` (3498-3515), `counted_as()` with `COUNTS_AS`, `RUTO` and `KING_ZORA` (3524-3535) |
| `src/sweep.ts` | `collect()` (3538, the accept sweep: `place()` keeps an arrangement only when it gets every gating item, 13335) and `reach()` (3555, the fill's question at 13300), step for step |
| `src/load.ts` | reading the exported rule table and a seed's placed items into the compiled form |
| `src/py.ts` | Python's values as the rule making uses them: `FS` (a frozenset of words), `Either`, `either()`, `each()`, `undominated()`, `and_rules()`, `with_way()`, `rule_weight()`, `min()`'s first-of-the-least; `decode()` of `tools/pyjson.py`'s JSON |
| `src/needs.ts` | the rule making at placement 64: `main()` 14147-14850 with `own_rule`/`dungeon_rule` (11800), the overworld table (11924-12120), `door_need`, `quest_need`, `song_need`, `forest_open`, `zora_ways`, `progressive_need`, `ocarina_need`, `letter_need`, `stick_need`, `hook_need`, `fit_rule` (10607), `rule_sources`/`area_sources` (642, 708), `entrance_access` (8108), `items_as_placed` with the key tags and key rings (1546-1600), `boss_key_waits` and about 40 more, each marked with its Python line |

How a rule is held: a rule is a list of **ways** (any one is enough), a way a list of **words** (all asked for). A plain
Python rule (a `frozenset`) is one way, an `Either` its ways; a way with no words is "nothing asked". Words (item names,
`Tokens:N`, stand-ins) are interned into small numbers (`Vocab`) and what Link has is one byte per word, so `met()`
is a few array reads, with no strings or `Set`s in the loop. Order matters as in Python: a sphere is sorted by name
(JS string order equals Python's for the game's ASCII names), places are walked in list order, and 64-bit placement
ids are kept as 16-digit hex text, never as JS numbers.

## The rules: every piece, and where it lives

The sweep only reads the **final** rule of each check. Python makes that rule in `main()` (about 14280-14860) from
these pieces; none of this is ported yet, and it is what turns the tables into what `src/` reads:

1. **The tables, keyed by placement id** (the game's 64-bit actor hash):
   - `dungeon_rules.json` (`dungeon_table()` 11660, `dungeon_rule()` 11800): each dungeon check's ways by age, from
     OotrR's/ootrr's dungeon logic (`dungeon_logic.py`); `dungeon_keyless.json` (pots reached with no small key).
   - `overworld_rules.json` (18 variants: `overworld_variant()` 11924 picks one by Open Deku, Open forest, Kakariko
     gate, Door of Time, Master Sword, door song; `overworld_table()` 11950), from `overworld_logic.py`;
     `overworld_own.json` (`overworld_own()` 11975, the remake's own checks: ours); `atlas_ways.json` (Ocarina Atlas).
   - `_25` and `_61` tables: older placements only. Not to port (Fable's finding 1: one frozen placement).
   - `check_rules.txt` (`user_need()` 1010): our own lines that correct a check's rule by name.
   - `RULES` (1731): the old area-and-event rules, used where no table rules a check (`rule()` 3485, `own_rule`).
2. **Stand-ins**: `CHILD` (the sword and the Slingshot: out of the forest), `ADULT` (the three stones),
   `MEDALS3`, `THIRTEEN` (= `PROGRESSION`), `CHILD_BOMBS` (1720-1807); the songs as items (`song_need()` 10275); the
   door stand-ins `("door", door, age)` that hold a moved dungeon's way in until `behind_door()` folds them in.
3. **The settings steps**, applied in this order to every check's rule (main 14346-14850): `TUNIC_DRY`,
   `chest_need()` (9946), the Slingshot room and Deku third floor, `quest_need()` (3346: the bracelet, the letter,
   tunics by hot rooms and deep water), `song_need()`, `magic_need()` (6399), `zora_ways()` (river or lake),
   `shield_need()`/`progressive_need()` (2113, 2533), `forest_open()` (Open forest exit), `door_need()` (270, Open Door
   of Time), `letter_need()`/`ocarina_need()` (12265, 12522), the overworld and gift rules (fairies, shelves and their
   wallets `wallet_need()` 2678, masks, the dog, the card), pots by `RULE_AS` (`rule_sources()` 642: a pot borrows the
   **nearest** ruled actor's rule, by position), `skull_asks()`/`heart_asks()`, **entrances**
   (`entrance_access()` 8108, `behind_door()`, `with_stones()`), **bosses** (`boss_moved()`), the Hookshot
   (`hook_need()`), time of day (`time_late()` 10013), `shut_door()` 9997, the temples waited for (`temple_done()`,
   `and_rules()` 8099), `stick_need()` 12253, `fit_rule()` 10607, `start_need()` 9519 (starting items), and the
   small keys and key rings (`castle_keys()` 10006 and the key sets, 14829-14845).
4. **Placement gates**: 76 numeric gates (the `*_FROM` constants and `SHOP_TOWNS`) switch rule changes on by placement version (up to 64 today; at the freeze
   `PLACEMENT = 63`, and seven gates wait at 64). The port should hold one placement's behaviour only.
5. **Event items, age, time of day**: not separate in Python's sweep. Age is folded into the rules (the stand-ins and
   the tables' per-age ways), time of day into `time_late()`, events into words such as the stones and temple
   endings. Counted tokens are words (`Tokens:N`), held when N reached places give a token. Talon's milk and Ruto's
   Letter count as a bottle (`counted_as`).

The mod's own TypeScript (`longshot-mod/willow-woods/src/logic.ts`, `checklist.tsx`) is the **Tracker's reader**, not a
sweep: it reads the final rules the seed maker writes as two-letter codes (`KS,BB/HS`, `T<N>`, `K<n>`, `B<n>`) and
answers "in logic now?" against what the save holds. It has no rule building and no sweep, so nothing there was reused;
its letter table is how a final rule could travel to the mod compactly (`check_lines`, `CHECK_CODES`).

## What data comes from where, and whether it is game-made

| Data | From | Game-made? |
|---|---|---|
| The rule tables (`dungeon_rules.json`, `overworld_rules.json`, `atlas_ways.json`) | OotrR (MIT), ootrr (GPL-3.0), Ocarina Atlas (MIT), matched to places by hand | The **rules are not** game-made. They are **keyed by placement id**, and whether a published table may name the game's ids is the open team question **C1** |
| `RULES`, `overworld_own.json`, `check_rules.txt`, the stand-ins and steps | Ours | No (they name the game's item names, as the mod's `logic.ts` already does) |
| The checks themselves: placement id, map, actor, vanilla item, event, room, night-only (`spots`) | The game's map files | **Yes**: read at run time in the mod (`read.placements`), never shipped |
| Positions (the pots' nearest-actor rule, `RULE_AS`) | The game's map files | **Yes**: the pots' borrowed rules must be worked out at run time from `read.placements` positions |
| A seed's exported sweep (`tools/export_sweep.py` output) | The Python seed maker run on the game | **Yes** (ids and item names of the player's game): made at run time under `%TEMP%`, never committed |

Nothing game-made is in this folder: the tests read dumps made at run time, and `test/unit.ts` uses made-up words.

## Placement 65 (branch place-65)

The Python seed maker's placement-65 work (Hookshot branch `songs-off-loop`, d5a5b6f5..4ded3132 on 6e0125d5) is
ported, switched on by `Inputs.placement = 65` (`makeSeed`'s `placement` option); left out, the placement is 64 and
nothing changes. The three gates, `WAYS_ALL_FROM`, `DOOR_WAITS_FROM`, `SONG_WAITS_FROM`, are all 65:

- **The tables made with every way** (`ruleTableFiles(65)`: `dungeon_rules_65.json`, `overworld_rules_65.json`). They
  are the seed maker's own files beside `rando_seed.py`, read at run time as the 61 tables are, never copied here (their
  rules are not game-made; their ids are, C1). The variant's key is the same, without Python's `65:`.
- **Bug 292, `doorWaits`**: with the Nocturne neither an item nor a starting item, its lesson stands among the rules
  as a check asking for nothing while the steps that know a story wait fill it; taken out before the Boss Keys' step
  ends (Python's order), and its rule asked of every check behind the Shadow Temple's door and of the kept tokens there.
- **Bug 294, `songWaitsOut`**: with Zelda's Lullaby or Saria's Song no item, a dungeon table's way and a song lesson
  that need it carry `SONG_WAIT_MARK`; Impa's lesson stands among the rules asking for CHILD, waiting for the Deku Tree
  at the three wait steps, and its rule replaces the mark in every rule, the kept tokens and KING_ZORA. As in Python,
  `skullAsks`/`heartAsks` called after (the Tracker's fallback) still carry the mark.
- The stops: `NeedsStop` (pipeline/src/seed.ts makes it main's SystemExit or SeedRetry, with stop_advice after the
  song wait's).

Checked: `pipeline/tools/run_check.py --placement 65 --cases <file>` (each case's Python made in a private copy of the
songs-off-loop source with `PLACEMENT = 65`); `node logic/test/waits65.ts` (the two waits on made-up words, against
Python's own `door_waits` and `song_waits_out`).

Result (2026-12-11, songs-off-loop 4ded3132 in private copies, every value of the whole-seed check): **at 65, 34 of 34
SAME** with the owner's options file and seeds 956014803 and 9201-9204, the same with Songs off,
seeds 7001-7005, 9130, 3007, 2006, 9101, 9102, without entrances 9601, 9602, entrances 1 with Boss shuffle and keys off
9303, the Door of Time shut 7101, the forest shut 7201; and 14 regression cases (songs-off, beginner, standard,
everything, entrances mixed, bosses with entrances mixed, keys anywhere, keys off with maps anywhere, entrances door
shut, door song with Triforce Hunt, Master Sword, letter-card-start, no logic, Chests Dungeons). **At 64, 10 of 10
SAME** on the same source (the owner's 956014803, Songs off 7001, 9130, 3007, six regression cases). The sweep at 63
(`tools/run_diff.py`, beginner, standard, test profile, forest shut): 10 of 10 the same. Mutations caught on seed 7001
at 65: the door wait left out, and the dungeon table's mark left out, each differ from Python.

## The rule making (placement 64)

`makeNeeds(consts, tables, inputs, streams, userRules)` in `src/needs.ts` gives every check's rule as `place()` takes
it, `PROGRESSION` (the gating items), `KING_ZORA`, whether the rules count tokens, the kept Gold Skulltulas' rules, and
`skullAsks`/`heartAsks`: `main()`'s final `skull_asks`/`heart_asks`, which the Tracker falls back to when a Gold
Skulltula's or a lying check's rule is empty (call them after taking the needs: as in Python, a call can mark a check
as ruled by its dungeon's table).
It takes:

- **consts**: the module's constants by name (`RULES`, `GIFTS`, `SHOPS`, `DUNGEON_AP_ITEMS`, ...), exported from the
  frozen source at run time (`export_rules.py --consts`). They name item words and, for some, placement ids (C1).
- **tables**: the four JSON tables beside the source (`dungeon_rules_61.json`, `dungeon_rules_25.json` for the
  bosses' names, `overworld_rules_61.json`, `dungeon_keyless.json`). Their ids are JSON numbers past a double's exact
  range: they must be read as text (`test/rules_diff.ts` shows how).
- **inputs**: what `main()` has read from the game by then (the chests, Gold Skulltulas, pieces, pots, map files,
  positions, the settings as normalized). **Game-made**: read at run time, never shipped.
- **streams**: the shelves' prices, the fairies' prices, the Dungeon entrances and Boss shuffle's fights. Not made
  here: the `streams` branch ports those random draws.
- **userRules**: the check rules found for the seed's checks (`user_found`).

### Dropped at placement 64

Every `X_FROM` gate in the source is at most 64, so at 64 each `placement >= X_FROM` branch is always taken and each
"before" branch is gone (a seed made earlier keeps its Python-made files). Gates the rule making read, now always on:
`ADULT_DODONGO_FROM` 47, `ADULT_DOORS_FROM` 43, `ADULT_SHUT_FROM` 63, `AFTER_WATER_FROM` 29, `BOSS_WAITS_FROM` 64,
`BOTTLE_FROM` 13, `BOTTLE_ENTRY_FROM` 26, `CHILD_TEMPLES_FROM` 46, `CONTAINERS_FROM` 12, `COURAGE_FROM` 26,
`DAMPE_HOOK_FROM` 19, `DEKU_THIRD_FROM` 15, `DOG_GATE_FROM` 64, `DOORS_FROM` 45, `DUNGEON_AGES_FROM` 22,
`DUNGEON_RULES_FROM` 21 and `DUNGEON_RULES2_FROM` 25 (the 25 table only names the bosses now), `FAIRY_PRICES_FROM` 16,
`FAIRY_WALLETS_FROM` 58, `FINISH_FROM` 51, `FIXED_SETTINGS_FROM` 64 (in the settings given), `FLOWER_ENTRY_FROM` 40,
`FROGS_SPLIT_FROM` 27, `GOLD_SCALE_FROM` 27, `HOUSE_FROM` 12, `JABU_DOOR_FROM` 42, `KEYS_ENDING_FROM` 32,
`KEYS_MOVED_FROM` 56, `LESSONS_DEEP_FROM` 64, `MAJOR_ALWAYS_FROM` 64 (in the settings given), `MALON_HARD_FROM` 15,
`MALON_FREE_FROM` 18, `MASKS_FROM` 26, `MASTER_POTS_FROM` 33, `MASTER_SKULLS_FROM` 34, `OVERWORLD_FROM` 23,
`OVERWORLD_MORE_FROM` 24, `OVERWORLD_LESS_FROM` 60, `OWN_FROM` 26, `OWN_KEPT_FROM` 41, `PARTIAL_FROM` 44,
`PARTIAL_SHUFFLED_FROM` 62, `POTS_ALL_FROM` 30, `POTS_FOLDER_FROM` 31, `POT_AREA_FROM` 38, `POT_KEYLESS_FROM` 37,
`RAINY_FROM` 27, `RULES61_FROM` 61 (the 61 tables only), `RUTO_FROM` 53, `SCRUB_SWAP_FROM` 26, `SHOP_TOWNS` 11,
`SHOP_TENS_FROM` 12, `SHUFFLED_FROM` 12, `SOIL_OVER_FROM` 35, `SPIRIT_FROM` 49, `SPIRIT_EITHER_FROM` 51,
`STICKS_FROM` 20, `STONES_FROM` 48, `SUN_FROM` 28, `SWORD_FROM` 26, `TALON_FROM` 53, `TIME_BLOCKS_FROM` 19,
`TUNIC_WATER_FROM` 17, `WATER_LONG_FROM` 54, `WELL_FROM` 26, the `own_from` rows of the overworld table, and the
`HOOK_SKULLS_FROM`/`GIFTS_FROM` tables (all at or below 64). Gone with them: the joint Market/Kakariko shops (before
11), the 25 dungeon table and the older overworld tables, the "keys before the ending" range
(`KEYS_ENDING_FROM <= placement < MASTER_POTS_FROM`), and the open `which == 1` and Gerudo's Card settings that
`FIXED_SETTINGS_FROM` folds. Also used here: `PLAY_RULES_FROM` 52 (`overworld_rule` drops a way that takes Din's Fire
or the Fire Arrows where no rule can ask for them; **except** for the pots' area table at 14432, which Python builds
with no placement given, so placement 0 and the skip off: `overworld_rule(..., play = false)` there) and
`AGE_NEVER_FROM` 39 (`rules_fixed`'s hand-set pots; the pots that never take part are left out of the inputs already,
`pot_takes_part`). Gates for `place()`, the streams or the files (`BOSS_MIX_FROM`, `ONLY_MISS_FROM`,
`SHELF_ARROWS_FROM`, `ANYWHERE_ALL_FROM`, `DROPS_MORE_FROM`, `DUNGEON_DROPS_FROM`, `PIECES_MORE_FROM`,
`SONG_DROPS_FROM`) are not this piece's.

For whoever ports the check-rule finder (`user_rules_found`, given here as `userRules`): when a line names one of two
checks of one name at one place, Python sets `NAMES_TIED` and makes the seed with no check rules first, then again by
the list it wrote (14527-14533); with `--dry-run` it leaves the rules out. That path has to come over with the finder.

The 64-bit ids in the tables are JSON numbers past a double's exact range: read the tables with `readTable()`
(`src/needs.ts`), which keeps them as text; `hexId()` throws on an id that reached it as an unsafe JS number.

Not ported, taken as given: the settings' normalization from the options file (`main()` 13600-13900), the reading
of the game's maps, and the random streams.

## Checks

- `node logic/test/unit.ts`: the evaluator and sweep on a made-up world; the expected answers are what
  `rando_seed.py`'s own `collect`, `reach`, `met` and `counted_as` gave for the same input.
- `python -I logic/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --base <options.ini> --work <%TEMP%
  folder> --node <node.exe>`: makes each seed with the frozen seed maker (`export_sweep.py`: `main()` with
  `--dry-run` on a private game folder, stopped as soon as `place()` returns, so no seed files are built; about 5 s a
  seed), then runs `test/diff.ts` on the dumps and deletes them.

Run of 2026-12-11 (frozen source exported with `git archive ef7532a2`; base: the test profile's seed maker options;
romfs: the test profile's): **20 of 20 seeds the same**, no difference at any step.

| Group | Seeds | Places in the accept sweep | Spheres | Checks compared (in logic at the end) |
|---|---|---|---|---|
| Beginner-like | 101, 102, 103 | 138 | 14, 10, 8 | 261 (260) |
| Standard-like | 201, 202, 203 | 160 | 10, 9, 11 | 430 (430) |
| Everything-like | 301, 302, 303 | 163 | 12, 7, 9 | 963 (963) |
| Test profile (entrances mixed, boss shuffle, pots, Master Sword) | 11, 401, 402 | 162 | 12, 9, 10 | 962 (962) |
| Small keys own dungeon / forest and Deku shut / dungeon doors / Chests: dungeons / not progressive / Triforce Hunt / Dampe's Hookshot, letter, card / Door of Time shut | 501-508 | 138-210 | 8-11 | 262-433 |

Per seed: the accept sweep (spheres, every round's items, token words and places first reached, places reachable,
the final items), 36 to 44 of the fill's `reach()` calls (the first 40 and a sample after), and every check's
first round in logic (all 261 to 963 checks of the seed, gating or not). In QuickJS the bench re-asserts the
spheres and every recorded `reach()` against Python's.

### The rule making

`python -I logic/tools/run_diff.py --rules ...` (the same options as above): `tools/export_rules.py` runs a private
copy of the frozen source with `PLACEMENT = 64` written in and hooks put before nine lines of `main()`, and records
the inputs, the streams' results and every check's rule at each hook and at `place()`; `test/rules_diff.ts` makes the
rules in TypeScript and compares every check's rule (as a set of ways, then the ways' order), `PROGRESSION`,
`KING_ZORA`, the counted flag, the kept tokens, and `skull_asks` of every Gold Skulltula and `heart_asks` of every
piece, pot and boss's heart (called at `place()`), showing a difference at the first hook it appears.

Result (2026-12-12): **30 of 30 seeds the same** (261 to 964 rules each, every rule, every way in the same order): the
20 seeds above made at 64, five at 64 with Chests: Dungeons (Major always on is every seed's at 64), two with the
letter shuffled (no preset has it), two with Pots on, Quest rewards off, the forest shut, the gate not Open and the
Door of Time by the song (713, 714: they failed on 4 pots before the 14432 fix), and one with No logic (Python gives
`place()` no rules: compared as the `logic` flag). A changed rule is caught (a missing key file made 112 rules differ
on seed 11).
`makeNeeds` takes 6 to 46 ms in Node on an idle PC; QuickJS not yet timed (it runs once a seed, not once a try).

## Speed

Longshot main aa910cb, `mod test` (fake game, `game.optimized` true), a throwaway mod and `--profile` under `%TEMP%`
(deleted after). Python: the same machine, timed inside the export.

| | QuickJS | Node 22 | Python |
|---|---|---|---|
| `collect()`, the accept sweep (138-210 places) | 0.6-1.6 ms | 0.1-1 ms | 0.3-0.8 ms |
| `reach()`, one fill question | 0.05-0.22 ms | 0.005-0.03 ms | 0.07-0.26 ms |
| `reach()` x the fill's calls (one try of the fill) | 5-19 ms | 1-5 ms | 3-55 ms |
| `met()` of every check's rule once (261-963 checks) | 0.07-0.48 ms | | |
| Loading the rule table (162-193 rules) | 4-12 ms | | |

So QuickJS is about Python's speed for `reach()` and up to twice as slow for `collect()`. The fill's other use of the
evaluator, `met()` of every spot left for each item placed (`free`, 13301), would be about 20 to 80 ms a try in
QuickJS. Python's whole `place()` took 21 to 1,371 ms on these seeds, most of it outside the sweep
(`holds_short`/`holds_match`, the list building). A seed is usually accepted at the first try.

## What place() needs next

1. **The rule-making steps**: done, at placement 64 ([The rule making](#the-rule-making-placement-64)). For
   `place()`: build its gating-items list (`PROGRESSION`) from `makeNeeds`' result, after every step has added to it
   (the key tags and the moved Boss Keys come last), never from a copy taken earlier.
2. **The checks at run time**: `spots` (id, area, vanilla item, event, kind) from `read.placements`, and the pots'
   nearest-actor rule from positions. Needs the answer to **C1** for the tables' ids.
3. **The exact random generator**: Mersenne Twister, Python's text seeding (SHA-512 to a big integer) and its
   `shuffle`, `choice`, `sample`, `randint`, `random` bit for bit (Fable's finding 2).
4. **`place()` itself** (13195-13430): `place_stays`, the dungeon items first, the fill loop over `reach()` and
   `met()`, `bound` groups, `only` (lessons and fairies), `holds`/`holds_short`/`holds_match`, the `even` items and
   the filling of the rest. It can use `sweep.ts` as is.
5. **Speed, cheaply**: the seeds have only 160 to 190 distinct rules for up to 963 checks, so `met()` once per
   distinct rule per question (a cache by rule index) cuts the `free` scan by about five. A Uint32 bitset per way would
   cut it again if needed; neither is needed to fit a worker's 10 s.
6. **The other users of the same logic** after `place()`: the spheres for the spoiler, the hints, the Skulltula and
   heart mixes, Archipelago's export (Fable's finding 3).
