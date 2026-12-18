# Willow Woods (Way 2)

A randomizer for the Ocarina of Time remake, written as a mod for the Longshot PC port. It shuffles what chests,
gifts and other places give, makes the seed inside the game, and has a tracker that shows which places are within
reach.

**This is not ready to download or play.** There is no release, and this repository on its own does not yet build
a working mod (see "What is missing" below). It is published early so that the source can be read and followed.

Willow Woods is an independent community project. It is not affiliated with Nintendo or with the Longshot team.

## No game files

This repository holds no game files, keys or dumps, and nothing extracted or converted from them, and it never
will. You need your own copy of the game, set up with Longshot.

The source refers to things in the game by name or identifier (an actor, a flag, a map file, a placement), as any
mod has to in order to say what it changes. Everything else that depends on the game is made on the player's own
PC, from the player's own copy:

- **The world** (where every chest and character is) is read from the player's game each time the mod starts
  (`mod/src/worldread.ts`). It is never stored in this repository.
- **The changes to game files** (asset patches under `mod/romfs/`, and the lists under `mod/data/`) are built
  locally by the scripts in `mod/tools/`. Git ignores those folders (`mod/.gitignore`), so they cannot be committed
  by accident.

## What is here

| Folder | What it is |
|---|---|
| `mod/` | The Longshot mod: its manifest (`mod.toml`), source (`src/`), tests (`test/`) and build scripts (`tools/`) |
| `rng/`, `streams/`, `place/`, `logic/`, `hints/`, `pipeline/` | The seed maker, ported from Python to TypeScript one part at a time, each with its tests |

The large files under `*/test/` (`fixture.json`, `fuzz_fixture.json`) are test data: the answers the Python seed
maker gives for made-up inputs, which the TypeScript port must match. They hold no game data.

## What is missing

- A few files were left out of this first upload because they still carry notes from development. Among them are
  `mod/src/fixed.ts`, which the mod needs, and two of the build scripts (`mod/tools/make_fixes.py`,
  `mod/tools/lspatch.py`), so the mod does not build from this repository yet.
- The mod's data is built with the Python seed maker of the first Willow Woods, which is not part of this
  repository, and with a Longshot build.
- Instructions for players. They will come with the first release.

## Checks that run without the game

With Node 22.6 or later, from the repository's root:

    node --experimental-strip-types rng/test/node.ts
    node --experimental-transform-types place/test/fuzz.ts

The mod's own tests (`mod/test/`) run in Longshot's test runner and need the locally built data.

## Licence and credits

GPL-3.0-or-later: see [LICENSE](LICENSE). The projects this work draws on, and their notices, are in
[CREDITS.md](CREDITS.md).
