# What the commit reviewer checks (tools/review_commit.py)

The reviewer reads one commit of the Willow Woods for Longshot work (branch longshot-mod) and reports findings. It
changes nothing. These are the owner's rules and the lessons of the port's bug hunts; a finding names the rule.

## Never

- **Nothing made from the game's files is committed**: no game text, models, textures, maps, sounds, save files, logs
  quoting game data at length, or files produced from them (seeds, packs, pictures of the game). Hashes and names of
  game files are fine.
- **No personal details**: the owner's real name, e-mail, home folder paths with their user name in published files
  (notes in `share/` stay on the PC and are not committed).
- **Commits are authored as Claude** (`Claude <noreply@anthropic.com>`), never the owner.
- **PLACEMENT in tools/rando/rando_seed.py is not raised** while the owner's run is going (it moves items in their
  seed). New placement rules wait behind a `..._FROM = 64` gate.
- **FIXES_VERSION / HINTS_VERSION** are raised when the seed's files change for an existing seed, and only then.
- **No test pins or test placements** outside the test copy (`test_pins.txt`, `test_placement.txt` are never committed).

## Correctness

- A change the game runs (`willow-woods/src`, a seed's files) should name how it was **seen in the game** (a scenario
  that passed, or the owner's play) in its commit message. "Not seen" is fine when said; silence is a finding.
- A fix of a bug names the bug's number (`share/bugs.md`) and has a test: a `willow-woods/test` case for a script rule,
  a `tests/test_rando_*.py` check for the seed maker, or a scenario.
- Tests that read the source (`tests/*.py` cutting functions out by their text) are updated with a change to that
  source, not weakened.
- **storage.save is not trusted alone** (bug 282, Longshot #3718: a pause-menu save keeps none of it). A new record of
  the playthrough is added to `records.ts` `RECORD_KEYS`, and anything that gives an item once should not give it again
  when its record is missing.
- **flags.set on a counter** (an Int flag) is not kept by the game's save (bug 283). A change that relies on such a
  write surviving a reload is a finding.
- A per-frame `update` handler stays cheap: the mod's whole frame must stay under about 2.5 ms on the owner's PC
  (Longshot stops a mod past 5 ms on the slower PC). Reading many actors or flags every frame is a finding.
- A write to the game (`flags.set`, `grant`, `despawn`, `spawn`) only in play (`state().mode === "play"`, not loading),
  unless the code says why not.
- A Willow Woods behaviour ported says so in `ww_coverage.toml`.

## Style

- Comments and messages are plain English, as the rest of the code. Each finding is about the change, not the file's
  older code, unless the change makes an old problem worse.

## How to report

One section per finding: **F1**, **F2**, ...; each with its kind (bug, rule, test, perf, style), the file and line,
what is wrong in two or three sentences, and what would fix it. Then a last line: **Verdict:** `OK`, `Look at it`, or
`Needs changes`. No findings: say so and give the verdict `OK`.
