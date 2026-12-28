# logic/: the rules' evaluator, the sweep and the rule making, in TypeScript

What each check asks for, and what Link can reach. Ported from the Python seed maker of the first Willow Woods
randomizer, `rando_seed.py` at Hookshot ef7532a2 (see [the credits](../CREDITS.md)); the rules have been corrected and
added to here since. Plain TypeScript with no Node or Longshot imports in `src/`, so it runs in Node.js 22.7 or newer
with `--experimental-transform-types`, and in Longshot's own JavaScript engine (QuickJS) inside the mod.

## What is here

| File | What it does |
|---|---|
| `src/rules.ts` | The evaluator: does what Link has meet a check's rule? Counted Gold Skulltula tokens too |
| `src/sweep.ts` | The sweep: given where every item is, what can Link reach, round by round? The seed maker keeps a seed only when the sweep gets everything it needs, and asks it once for each item it places |
| `src/needs.ts` | The rule making: every check's rule from the rule tables, the settings and what is read from the player's game |
| `src/adult_cavern.ts` | The adult's ways through Dodongo's Cavern |
| `src/twomaps.ts` | The checks that stand in only one of the two maps a place has for an adult |
| `src/load.ts`, `src/py.ts` | Reading the rule tables and a seed's placed items; Python's values as the rule making uses them |
| `test/` | The checks, below |
| `tools/` | Python scripts that record what the old Python seed maker did, for `test/diff.ts` and `test/rules_diff.ts`. They need its files, which are not in this repository |

The placing of the items is in [`place/`](../place/README.md), the random draws in [`rng/`](../rng/README.md) and
[`streams/`](../streams/README.md), and the whole seed is put together in [`pipeline/`](../pipeline/README.md).

How a rule is held: a rule is a list of **ways** (any one is enough), a way a list of **words** (all asked for). A plain
Python rule (a `frozenset`) is one way, an `Either` its ways; a way with no words is "nothing asked". Words (item names,
`Tokens:N`, stand-ins) are interned into small numbers (`Vocab`) and what Link has is one byte per word, so `met()`
is a few array reads, with no strings or `Set`s in the loop. Order matters as in Python: a sphere is sorted by name
(JS string order equals Python's for the game's ASCII names), places are walked in list order, and 64-bit placement
ids are kept as 16-digit hex text, never as JS numbers.

In the comments, a number in brackets such as (3380) is a line of `rando_seed.py` at ef7532a2, and "placement 65" or
"placement 66" is a version of the rules: an older one is history, a new seed's is in `mod/src/placement.ts`.

## The checks

These need nothing but Node.js 22.7 or newer. Run them from the repository's root; each ends without an error when it
passes:

~~~sh
node --experimental-transform-types logic/test/unit.ts
node --experimental-transform-types logic/test/waits65.ts
node --experimental-transform-types logic/test/pedestal66.ts
node --experimental-transform-types logic/test/dodongo66.ts
node --experimental-transform-types logic/test/meter79.ts
node --experimental-transform-types logic/test/pot_join.ts
~~~

The first line of every other file in `test/` says what it protects. Those marked `needs=data` make whole seeds: they
read `mod/data/` ([the README](../README.md), "Build the data on a new PC") and `mod/test/local/world.json`, which
`mod/tools/make_local.ts` makes from your own copy of the game. Those that import `../../tools/...` also need the team's
second judge of a seed, which is not in this repository: here they can be read but not run.

## What is in the tables

The rule tables name checks by placement id (the number the game gives a thing in its maps) and item name. They come
from OotrR, ootrr and Ocarina Atlas (see [the credits](../CREDITS.md)) and from our own corrections, and most of them are
not in this folder: they are built into `mod/data/`. No game file and none of the game's text is in this folder. Some
comments and a few checks give a place's position or a distance, measured in the game's maps.
