# place/: the fill, at placement 64, in TypeScript

Part of the Way 2 port (the seed maker inside Longshot). Ported from `tools/rando/rando_seed.py` **frozen at Hookshot
ef7532a2**, with `PLACEMENT = 64` written into a private copy (nothing in a Hookshot checkout was edited). Plain
TypeScript with no Node or Longshot imports in `src/`: it runs in Node.js 22.7 or newer (`--experimental-transform-types`) and in Longshot's QuickJS.

## In plain words

- **Ported:** `place()`, the step that decides which item goes in which check, and everything between the rule making
  (`logic/`) and that call: Triforce Hunt's pieces, the test pins, what each check may hold once the dungeon items are
  "Anywhere", and place()'s own random generator.
- **Checked:** on 48 seeds made by the Python seed maker (the harness's whole regression set at 64, more seed numbers
  of the presets, two later arrangements, test pins, Open forest shut), the TypeScript gives **exactly** Python's
  placement: every check's item, in the same order, the same spheres, and the random generator in the same state
  after. Three of the seeds end in Python's "no arrangement" error after all 400 tries, and the TypeScript ends there
  too, with the same generator state. Also checked in Longshot's QuickJS.
- **Speed:** in Longshot's QuickJS a seed's rules and fill take about 0.2 to 2 seconds (Python: 0.05 to 3 s for the
  fill alone). A seed whose arrangement cannot be made spends all 400 tries first: 37 s in QuickJS, 26 s in Python.
  See [Speed](#speed).

## What is ported

| File | Python (rando_seed.py at ef7532a2) |
|---|---|
| `src/place.ts` | `place()` (13195-13409) whole: `place_stays` (13176), the dungeon items first among their own dungeon's chests (`rng.sample`), the logic's fill with its 400 tries (`reach`/`met` per item, `collect` to accept), `bound` groups, `only` (the lessons and Great Fairies) with `short`, `songs_in`, `only_misses`' `spare`, `fill_only`, `holds` with `holds_short` and `holds_match` (12716), the tokens counted, the `even` items with `holds_fill`'s other spot (sorted by `(not fussy, str(hash))`, decimal text) or none, the fussy spots' first-fit and the shared fallback, and the rest |
| `src/prep.ts` | main() 14852-14936: `triforce_take` (6726), `triforce_holds` (6738), the pins (`pin_groups` 9459, `pin_spot`, `pin_item`, `pin_many`, `pin_carve`, `pin_many_holds` 9406; `str()` of a position as Python writes a tuple of floats), the Boss Keys' caps (with a moved dungeon's door's fewest-item way), `anywhere_holds` (569) with `boss_key_fits` (1684), `anywhere_even`, the bound groups (songs, rewards, pins), and the generator `random.Random("stage2:<draw>:<which>:<keys 0/1>[:events][:logic][:songs|:songs2]")` (14267) |
| `logic/src/needs.ts` (added) | `lesson_only` (14614-14635, with `lesson_items` 10187) and the fussy spots' `holds` (14644-14671: `skulltula_holds`, `drops_more`, `piece_holds`, `pieces_more`, `pedestal_holds`, `SHELF_NEVER`, `JUNK_ONLY`), and `Made.place`: main's locals at 14852 that place_in reads (spots as placed, lessons, endings, key tags, key sets, doors, `MASTER_SHUFFLED`, `boss_need`) |

The key tags, key rings and starting items' junk (`items_as_placed`), the small keys' and moved Boss Keys' rules and
`PROGRESSION`'s last additions were already in `logic/src/needs.ts`. `dungeon_owners` (after_place) is ported by the
streams branch (`streams/owners.ts`) and is not repeated here. SeedRetry's "goes" (another arrangement, `--try k`) are
outside `place()`: a go is the same code with `draw = seed_drawn(seed, k)` (`streams/seed.ts`), checked here with
arrangements 1 and 2.

Inputs the mod reads from the game at run time (game-made, never shipped): the spots (`read.placements`), and for
`lesson_only` which lesson items' flags the game's flag list has (`Inputs.lessonFlagged`: Python reads
`romfs/GameData`'s list).

## How Python's order is kept

- Dicts keep insertion order: `spots`, `only`, `gives`, `placed` are `Map`s of 16-digit hex text (never JS numbers).
- Sorted lists: item names by code point; the even fallback by `(x not in holds, str(x))`, the hash's **decimal** text
  as Python's key has it; `holds_match`'s sets by `(len, sorted(set))` element by element. JS's sort is stable, as
  Python's (`order.sort(key=len(holds[h]))`).
- `holds_short` iterates a set of frozensets only to take a max: its order changes nothing. Here it counts by distinct
  set with cached subset tests (the same sums, much faster).
- Python's `and` short circuits are kept where a call draws or could fail (`holds_short` only when asked; `needs[h]`
  read when Python reads it, so a missing or `None` rule fails where Python's would).

## The check

1. `py -I place/tools/run_diff.py --rando <frozen tools/rando> --romfs <romfs> --harness <harness>
   --work <%TEMP% folder> --node <node.exe> [--more more.txt] [--jobs 6]`: for every case of the harness's
   `regression.txt` (Chests Off makes no place() call) and `MORE`, `tools/export_place.py` runs the frozen seed maker
   (a private copy with `PLACEMENT = 64`, `--dry-run` on a private game folder; `rando_major` needs nothing: at 64 Major
   items is always on) and records place()'s full arguments, the module state it reads, the generator's state before,
   and what it returns (gives in order, stays, spheres) or raises, with the generator's state after; main() is stopped
   there. Then `test/place_diff.ts` checks each seed twice (`test/check.ts`):
   - **whole**: `makeNeeds` -> `prepare` -> `place` from main()'s inputs alone (the generator made from its seed text);
     the arguments it makes are compared with Python's too, to say where a difference begins;
   - **alone**: `place` on Python's recorded arguments and generator state.
   The dumps are deleted at the end unless `--keep`.
2. `py -I place/test/run_quickjs.py --node <node.exe> --consts <consts.json> --rando <frozen tools/rando> <dump.json>...`:
   the same check in Longshot's QuickJS (`mod test`, the fake game), one seed a run (a mod's heap is 64 MB:
   `test/slim.ts` keeps only what the check reads, and of the 3.5 MB overworld table the one variant the seed uses).
   A throwaway mod and `--profile` under %TEMP%, deleted after; anything of the mod's left in
   `%APPDATA%/Longshot/modstore/profile` is removed.
3. `test/probe.ts` / `test/probe.py`: place() on a dump's recorded arguments with other generators
   (`Random("probe:<n>")`), to reach branches real seeds rarely take; both print a digest of gives and the generator
   state for each n that takes one.
4. **The made-up cases**, committed and run with no game and no seed maker: `node --experimental-transform-types place/test/fuzz.ts`. 650 small
   worlds (`test/fuzz_fixture.json`: made-up items G1-G8, songs, rewards, junk, areas and hashes, but for the seed
   maker's constants place() treats specially: the dungeon items, the token, the Triforce piece) with 8 to 40 spots,
   0 to 2 bound groups, `only`, `apart`, fussy holds, tokens counted, Triforce pieces, loose and `even` items, every
   Chests and Dungeon keys mode, a tenth with no logic, `MASTER_SHUFFLED`, and hashes of 10 to 20 decimal digits
   (10^k and its neighbours: their decimal text sorts unlike their hex). Python's own place() answered each with
   `random.Random("fuzz:<n>")`; fuzz.ts runs the TypeScript one with `PyRandom("fuzz:<n>")` and compares gives (a
   digest of the pairs in order), stays, spheres, the error and the generator state after (a digest). Remake the file
   with `py -I -B place/test/fuzz_make.py <frozen tools/rando>` (the same bytes every run). They reach what the real
   seeds do not: 204 "no arrangement" after 400 tries, 11 "a Gold Skulltula or a Piece of Heart has nothing left",
   2 "a lesson has nothing left", 7 `sample` errors, 83 worlds with two bound groups, 41 with `even` items moved.

### Result (2026-12-11)

**48 of 48 seeds the same, whole and alone, in Node** (every check's item and gives' order, stays, spheres, the generator's
state after):

| Seeds | What they cover |
|---|---|
| The regression set at 64: 30 cases (beginner, standard x2, everything x2, Chests Overworld and Dungeons, Major off, Songs off / at song spots with ocarinas / Anywhere with ocarinas, keys own / Anywhere / off with maps and Boss Keys Anywhere, Dungeon entrances adult / child / both / mixed / mix unused / Door of Time shut, Boss shuffle alone and with mixed entrances, Pots x2, Shops any price / affordable, Master Sword with Dampe's Hookshot, the door song with Triforce Hunt, No logic, the letter, card and starting items) | every preset and mode |
| standard 301, 302; everything 301-305; beginner 301; pots with keys Anywhere 306; keys off with maps Anywhere 307 | more draws |
| standard 11 arrangement 1, everything 11 arrangement 2 (`--try`) | SeedRetry's goes |
| Open forest and Deku shut: standard 501, everything 502, beginner Chests Dungeons 503 | |
| test pins: a gating item pinned, a pin of an item many spots hold, a map pinned to a Gold Skulltula (standard 11, everything 11); a gating item and the Hookshot on a Gold Skulltula (everything 33) | pins; the two everything seeds end in "no arrangement" after 400 tries, in both |

Branches seen taken: retries inside place() (2, 3, 4 and 16 tries), `only_misses` (spares and a song sent), the fussy
spots' shared fallback (keys Anywhere here; the cold check saw it
also with key rings in their own dungeon, standard 603, and with the Master Sword, Dampe's Hookshot and Boss Keys and
maps Anywhere), test pins, the 400-try error, No logic's `fill_only`. Not taken by any real
seed: the `even` items' other spot (`holds_fill`) and the shared fallback together; the probe reached them on the keys
off / maps Anywhere seed (generators 62, 66, 210, 213, 215, ...: even items moved 1 to 3, shared fill) and Python gave
the same digest for each. Not reached by a real seed: "a lesson has nothing left" and "a Gold Skulltula or a Piece of
Heart has nothing left"; the cold check's made-up cases and `fuzz.ts` reach both, and they are the same.

A difference is caught: with `reach()`'s token words made not to open another round, Songs off seed 11 differed at
its 17th item. The real seeds miss three others that the made-up cases catch (650 cases, 2026-12-11):

| Mutation of `place.ts` | Real seeds | `fuzz.ts` |
|---|---|---|
| 399 tries, not 400 | only the two pinned seeds that run all 400 tries can (their generator state after; not rerun) | 193 differ |
| the bound groups filled in reverse order | not caught | 49 differ |
| the `even` items' other spot sorted by hex, not decimal text | not caught | 11 differ |

**The made-up cases: all 650 the same in Node.**

**In QuickJS** (Longshot main aa910cb, `mod test`, the fake game): the 12 seeds run there (beginner 11, standard 11,
everything 11, entrances mixed 11, pots with keys Anywhere 22, Boss shuffle with mixed entrances 22, keys off with
maps Anywhere 11, standard 11 arrangement 1, the Door of Time shut 22 (16 tries), everything 33 with pins (the 400-try
error)) all gave Python's placement, `whole` (QuickJS gets the holds as digests: `alone` is Node's).

Also: `logic/test/rules_diff.ts` on these 48 dumps: 47 the same; the No logic one has no rules recorded at place()
(the export writes `{}` for `needs=None`), not a difference.

## Speed

Longshot main aa910cb's QuickJS, `mod test`, the fake game, this PC; each seed checked twice in one run (the second
warm). Python: the frozen seed maker on the same PC, timed around place() alone.

| Seed | makeNeeds | prepare | place | Python's place |
|---|---|---|---|---|
| beginner 11 (3 tries) | 0.28-0.39 s | 0.01 s | 0.10-0.13 s | 0.03 s |
| standard 11 | 0.11-0.50 s | 0.06-0.08 s | 0.32-0.37 s | 0.30 s |
| standard 11, arrangement 1 (3 tries) | 0.10-0.46 s | 0.06-0.22 s | 0.81-1.62 s | 1.0 s |
| Door of Time shut 22 (16 tries) | 0.46-0.48 s | 0.01-0.02 s | 0.63-0.78 s | 0.18 s |
| everything 11 | 0.43-1.44 s | 0.20-0.75 s | 1.10-2.00 s | 0.86 s |
| entrances mixed 11 | 0.46-1.76 s | 0.20-0.21 s | 1.40-3.19 s | 1.60 s |
| pots, keys Anywhere 22 | 0.43-1.28 s | 0.24-0.80 s | 1.27-1.43 s | 2.66 s |
| everything 33 with pins: no arrangement, 400 tries | 0.44-0.46 s | 0.20-0.21 s | 36.7-37.8 s | 26.4 s |

So a seed made inside Longshot costs about 0.2 to 4 s of rules and fill (the first run in a fresh engine is the slow
end), about Python's time. In Node the fill is 2 to 10 times faster than Python. A number with no arrangement runs
all 400 tries (37 s here) before SeedRetry moves to the next arrangement: in a worker with a time limit, that path
needs its own budget (or the tries split across calls). The speedups made, all keeping Python's answers: `holds_short`
counted per distinct set, the free scan by index with `met()` once per distinct rule a step, the groups and `only`
looked up once per spot (the 400-try seed went from 90 s to 37 s in QuickJS).

## Notes for the port

- **QuickJS `Map.get` misses some long keys** (Longshot main aa910cb; Node is right). The smallest case:
  ```js
  const long = "y".repeat(514);
  new Map([[long, 1], ["a", 0], ["b", 0], ["c", 0]]).get("y" + "y".repeat(513))   // undefined in QuickJS, 1 in Node
  ```
  It takes all three: a key of **514 characters or more**; one of the two equal strings built as **a short prefix +
  a long string** (`"s" + key`, `"y" + k.slice(1)`, `` `y${long}` ``) and the other another way (`repeat`, `join`,
  `long + "x"`, `concat`); and **4 or more entries** in the Map or a Set (with 3 it hits). Built the same way both
  times, it hits; plain objects are not affected. The old `holds_match` hit it with `"s" + a set's key`; the sets are
  numbered there now. Every other long key in `logic`, `streams`, `hints` and `place` is `FS.key` (a `join`, one form
  throughout) or short. The one long concatenated key left is `holds_short`'s `supCache` (`kind.key + "\u0002" +
  set.key`), built the same way for `set` and `get`, and only a cache: a miss recomputes the same subset test, so it
  cannot change an answer. Not yet reported upstream (Longshot, or the QuickJS it embeds).
- `place()` raises `PlaceError` where Python raises `ValueError`; main() turns that into SeedRetry (logic on, Chests
  All, Major items: always at 64) or a stop. `prepare` throws `SeedStop` where Python's main exits (Triforce Hunt with
  too little junk, a pin that matches no spot or several).

## What is left between this and a seed made inside Longshot

0. **A known `makeNeeds` difference**, found by the cold check and being fixed on branch `logic`: the pots' area table
   (Python 14432) runs without the `PLAY_RULES_FROM` skip. It shows only with Pots on, Quest rewards off, the forest
   shut, Kakariko not Open and the Door of Time by song; none of the 48 seeds has that mix. Merge `logic` when it lands.
1. **main()'s front** (not ported by any branch yet): the options file to settings (`main()` 13600-13900, the stamp's
   settings), and reading the game's map files into `spots`, Gold Skulltulas, pieces, pots, `placed` and positions
   (stage 2-3: `read.placements` in the mod), the gifts' table and the flag list's lesson flags. **C1** (whether the
   rule tables may be shipped keyed by the game's ids) is still open.
2. **Glue**: one function from the settings and the game's facts through `streams` (shop and fairy prices, entrances,
   bosses) -> `makeNeeds` -> `prepare` -> `place`, then SeedRetry's arrangements (`seed_drawn`, 4 more tries).
3. **after_place** (stage 9): the magic swap off the shelves, `pin_swaps`, `dungeon_owners` (ported in `streams/`),
   the key tags taken off, the joined spots split into Skulltula, heart and pot drops.
4. **The hints** (`choose_hints`, `stone_places`: the `hints:<draw>` stream) and the spoiler's spheres.
5. **The files**: the seed's own files the mod needs (checks, tracker, the items each check gives, prices), not the
   game's packs: the mod's runtime changes the game in place of Willow Woods's file-making.
6. **Speed in a worker** (see above), and the 64 MB heap: the 3.5 MB overworld table must be cut to the seed's variant
   before it is read, as `test/slim.ts` does.
