# Willow Woods Randomizer for Longshot

Willow Woods makes a randomized adventure inside Longshot. Choose a seed number and settings, let the mod build the seed, then restart when prompted. The tracker shows collected checks and what your current equipment can reach.

**This is the source, not the playable mod.** Copying it into a mods folder will leave out required files. The download is the mod's `.lsmod` package, on this repository's [Releases page](../../releases). It has those files: the mod's own tables and its patches, which hold only our changes. No game files are in either. Each seed is built on the player's PC from their own copy of the game.

Players: the [player guide](GUIDE.md) explains the presets, every setting, the tracker and the known problems.

## Exploring the source

- [The random number generator](rng/random.ts) reproduces Python's draws in TypeScript.
- The stream fixtures let you check those draws without running Longshot. Run them from the repository root, with Node.js 22.7 or newer:

~~~sh
node --experimental-transform-types streams/test/node.ts
node --experimental-transform-types place/test/fuzz.ts
~~~

These checks compare the implementation with stored answers from the Python seed maker. The generators adapt its rules for current shop prices, dungeon item settings, entrances and independent ocarinas. A successful comparison checks reproducibility. It cannot tell you whether Link can finish a particular seed.

## How a seed reaches the game

1. [The entry point](mod/src/main.ts) reads the chosen settings and starts seed generation. [The maker](mod/src/maker.ts) chooses rewards and routes. No Logic allows seeds that cannot be completed.
2. [The plan](mod/src/plan.ts) stores the result for the restart. [The content module](mod/src/content.ts) uses the stored decisions to prepare placements and patches before the game loads the affected maps.
3. [Pickup handling](mod/src/pickswap.ts) delivers rewards for shuffled pickups. [Progressive items](mod/src/progressive.ts) select the next upgrade based on what Link holds.
4. [The tracker](mod/src/tracker.tsx) combines the seed plan with observed progress. The default key is F6.

## Testing a change

The mod's tests are in `mod/test/`. They need no game running, but they need the Longshot builder, nightly 1992 or newer: an older one cannot test the presets as players get them. From the repository's root, copy the seed maker's sources into the mod once, and again after each change outside `mod/`. Then run the tests whose name holds a text, from `mod/`:

~~~sh
python -I mod/tools/sync_port.py
cd mod
<builder> mod test . --filter "<part of a test's name>"
~~~

Many tests also read files that are not in this repository, because they are made from your own copy of the game: see "Make the prepared files" below. The Python tests are the `test_*.py` files in `mod/tools/`.

Run game checks in a profile of their own, never in the one you play in. For a save or reward change, compare the inventory before saving, on the first playable frame after loading, and after pending gifts have come. Use a new seed after a change of what is placed where.

The team's gate scripts are not in this repository.

## Reference and build inputs

The Python reference is the original Willow Woods randomizer in Hookshot. Tools that accept `--rando` expect the full `tools/rando` directory of a Hookshot checkout, the one containing `rando_seed.py`. That project's seed tools are not in this repository, so the data can't be built from this repository alone. Two revisions of it matter:

- **To build the mod's data, use `34d1f89fb5e61606a452ed6825c3f03b04b74e82`.** It has the rule tables the seed maker reads, `dungeon_rules_65.json` and `overworld_rules_65.json`.
- `ef7532a2` is where the port began: file headers that say "rando_seed.py at Hookshot ef7532a2" name the Python code a file was ported from. It is history. It lacks the two rule tables above, so the data cannot be built from it (`make_local.ts` stops).

### Build the data on a new PC

The seed maker's tables are not in this repository. Every PC that builds the mod from source makes them, with these three commands, in this order, from the repository's root. They need Python with the `zstandard` package, Node.js 22.7 or newer, and the Hookshot checkout above. `<temp>` is any folder outside the repository, and `<an empty folder>` really is empty: this step reads nothing of the game.

~~~sh
python -I -B pipeline/tools/export_seed.py --placement 65 --rando <Hookshot at 34d1f89f>/tools/rando --romfs <an empty folder> --consts <temp>/consts.json
node --experimental-transform-types mod/tools/make_local.ts <temp>/consts.json <Hookshot at 34d1f89f>/tools/rando
python -I -B mod/tools/sync_port.py --need-data
~~~

Then check `mod/data/version.json`. It must read exactly:

~~~json
{"tables":"7576fa4c","rules65":"92d88acd"}
~~~

Any other value means this PC's data differs, and every seed made here will differ from other players' seeds with the same Seed ID. Stop and find the cause before playing. The usual causes: another Hookshot revision; a personal `my_check_rules.txt` in the `tools/rando` folder; the environment variable `RANDO_TEST_TRIFORCE_SHELVES` being set; a missing `overworld_rules.json`, `dungeon_rules.json` or `atlas_ways.json` (`make_local.ts` stops and names the missing one).

Two things that look wrong and are not:

- **"65" is not the seed's placement.** `--placement 65`, `rules65.json` and `dungeon_rules_65.json` name the format of the rule tables. Seeds are placement 88 (`mod/src/placement.ts`), and their Seed IDs start with `WW88-`.
- `sync_port.py` without `--need-data` writes `null` in place of data that was never built, so the mod's tests can run on a PC without it. It prints a warning when it does. A mod built that way loads and can make no seed.

To compare two PCs after that, look in the mod's log for the line that starts with `seed source:`. It names the world's hash, the data versions, the game build and the placement. Two PCs make the same seed from the same Seed ID only when that line agrees from `world` to `placement`.

### Make the prepared files

Four things are made from your own copy of the game and are not in this repository: `mod/data/fixes.json`, `mod/data/fixes_typed.json`, `mod/src/lessonEvents.ts` and the patches in `mod/romfs/`. One command makes them all, in one to three minutes. It needs the data above, Python with `zstandard`, and the game's romfs, which it only reads. It needs no builder and no profile:

~~~sh
python -I mod/tools/prepared.py make --rando <Hookshot at 34d1f89f>/tools/rando --romfs <the game's romfs>
~~~

- **Make them, never carry them between checkouts.** An older whole set agrees with itself, so nothing in it shows its age. Make the set again after a change to the tools that make it. The mod refuses files made for another version of it when it starts.
- `python -I mod/tools/prepared.py check` compares a set with the team's own list. That list is not in this repository, so here `make` writes none and `check` ends with `PREPARED not checked`.
- **The scan "may these bytes ship?" is a step of its own.** `make` leaves it out: it takes about two hours and changes nothing while it finds nothing. A set may be used on this PC without it. A release may not: `mod/tools/release_build.py ... release` (with `--dry-run` to only check) scans the whole package and fails if it finds any of the game's bytes in a patch, or if it cannot scan. Should it find some, `make --scan` makes the patches around them.
- **The set is made whole.** `make_fixes.py` on its own (`--rando`, `--romfs`, `--no-scan`) makes the patches and the two `fixes` files, but not `lessonEvents.ts`. With `--without-whole-files`, which is for trials, it leaves out Triforce Hunt's ending and Epona's Song, says so, and makes a set the release refuses.

Preparing the mod also requires the Longshot builder and a local copy of the game. Keep generated files out of source contributions. Use a disposable profile for development and retain its reward journal with its saves.

Willow Woods is an independent community project, unaffiliated with Nintendo or the Longshot team. See the [credits](CREDITS.md) and [license](LICENSE).

## Additional test dependency

The song event test (test_make_song_events.py) requires the Python module rando_seed from the original Hookshot tools. This repository does not include that module.
