# Willow Woods for Longshot

Willow Woods makes a randomized adventure inside Longshot. Choose a seed number and settings, let the mod build the seed, then restart when prompted. The tracker shows collected checks and what your current equipment can reach.

**This is a development source tree. There is no playable release here.** Copying it into a mods folder will leave out required files. Game files, extracted assets, generated game tables and prepared patches stay on each player's computer.

Players: the [player guide](GUIDE.md) explains the presets, every setting, the tracker and what is tested.

## Exploring the source

- [The mod](mod/README.md) explains how seed generation, item placement and tracking fit together.
- [The random number generator](rng/random.ts) reproduces Python's draws in TypeScript.
- The stream fixtures let you check those draws without running Longshot. From the repository root, use Node.js 22.7 or newer with `--experimental-transform-types`.

~~~sh
node --experimental-strip-types streams/test/node.ts
node --experimental-transform-types place/test/fuzz.ts
~~~

These checks compare the implementation with stored answers from the Python seed maker. The generators adapt its rules for current shop prices, dungeon item settings, entrances and independent ocarinas. A successful comparison checks reproducibility. It cannot tell you whether Link can finish a particular seed.

## Reference and build inputs

The Python reference is the original Willow Woods randomizer in Hookshot. Comparison tools use the full `tools/rando` directory at revision `ef7532a2`, including `rando_seed.py`. That checkout is separate from this repository. Tools that accept `--rando` expect the directory containing the script. The reference revision predates later changes to the rules and placement numbers.

Preparing the mod also requires the Longshot builder and a local copy of the game. Keep generated files out of source contributions. Use a disposable profile for development and retain its reward journal with its saves.

Willow Woods is an independent community project, unaffiliated with Nintendo or the Longshot team. See the [credits](CREDITS.md) and [license](LICENSE).

## Additional test dependency

The song event test (test_make_song_events.py) requires the Python module rando_seed from the original Hookshot tools. This repository does not include that module.
