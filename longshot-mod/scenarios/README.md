# Scenarios: changes seen working in the game by a script

`python -I tools/scenario_run.py [names...]` runs them in the Longshot test copy (F:\Games\longshot-ww-test) and
writes `scenario-runs/<time>/report.md` there: each scenario's PASS, FAIL or SKIP, its notes, a picture of a failure,
and the log scan of the whole run (`tools/log_scan.py`: a mod's warnings and faults, the slowest frame of each mod).

It never changes the test profile: it copies it to `scenario-profile` (the saves too) and runs the Willow Woods mod
from `dev-scenario` with this repository's `willow-woods/src` (`--installed`: the profile's own code). It starts the
game, continues the newest save, runs each scenario, closes the game (`--keep`: left running for the next run).
Close the game first; a game it did not start stops it.

## Writing one

`scn_<name>.ts`, a list of steps from `scn_lib.ts`, exported as default:

```ts
// What it shows, and the commit it is for.
// needs: rando_heart_pieces=1            (the seed's settings it needs: else SKIP)
// pins: Piece of Heart, Lon Lon Ranch = Item_Hookshot   (an item the seed must put at a check, one a line: else SKIP)
// expect-log: pieces: \S+ for Piece of   (a line the game's log must have said while it ran, a regex: else FAIL)
// expect-text: holders: [bombs] given    (the same in plain words: no regex, brackets need no escaping)
// within: 180                            (seconds for the whole scenario)
// skip: <why>                            (not run: SKIP with the reason, for one that can't pass yet)
import { age, done, expect, go, press, until, wait, type Step } from "./scn_lib.ts";
const C = {{check:Piece of Heart, Lon Lon Ranch}};   // (the seed's record of a check, by its Checks page name)
const steps: Step[] = [age("child"), go("the piece", C.folder, C.at, "C"), wait(1), press("A"), ...];
export default steps;
```

Steps: `give`, `setFlag`, `age`, `go` (the Checks page's Go there, retried when refused; done once Link stands
there), `turn` (Link faced to a point: a check's `face`, its chest or pedestal; or to what `near` finds), `wait`,
`press` (the runner holds the button), `until`, `expect`, `skipIf`, `note`, or `{ say, start, done, within, anyMode }`.
`{{checks}}` is every check of the seed, `{{seed:<key>}}` a part of its data (`keyrings`).

`turn` needs actors.write, which the runner adds to the dev copy's mod.toml only; the game asks the player once, and
what they grant in the scenario profile is kept for the next run. A step
starts in play (`anyMode`: in a scene or talk too); `wait` runs in any mode. The runner presses A once when nothing
moves outside play for 10 s (a message waiting), and calls it a hang at 30 s; a game over is answered Try Again.

Each scenario starts where the last left Link: set up what it needs (age, items, place) and skip what the save has
already done.

## Options

- `--keep`: the game left running for the next run (or for the owner); `--installed`: the profile's own mod code;
  `--saves FOLDER`: the saves to start from; `--list`: the scenarios, and why a skipped one is skipped.
- `--make-seed`: a scenario whose `needs` or `pins` the test profile's seed does not meet gets a seed made for it, in
  the runner's own folder `<test copy>/scenario-seeds/<key>` (never the test profile, never the owner's). It is made
  as the test profile's own is (`tools/longshot_seed.py`): the test profile's settings with the needs put in, the
  pins written as `test_pins.txt` beside a copy of the seed maker (`scenario-seeds/rando`; the repository's own
  `tools/rando` never gets a pin file), the game's files from the test profile's seed maker (`romfs`, extracted once
  already: no Longshot, no game). Scenarios that want the same share one seed, each seed its own game in the run, and
  a made seed is kept for the next run (delete its folder to make it again). The key is the settings and pins hashed,
  so new test profile settings make new seeds. The saves are still the test profile's: a scenario on a made seed
  should set up what it needs itself (a save of another seed carries its own items and flags).
- `--plan`: what `--make-seed` would do (each seed's settings and pin lines, which scenarios share it), and nothing done.
- `--slow-ms 2.5`: a frame of our mods' over this is SLOW in the log scan. The owner's second PC is about half as fast,
  and Longshot stops a mod past 5 ms a frame. Longshot warns of a long frame only past its own limit (2 to 4 ms), so
  `scn_lib.ts` (and `live.ts`) say the mod's slowest frame every 5 s (`PERF slowest frame ... ms`, from
  `longshot/stats` `modTime`, sampled twice a second plus each new most since the mod started); `tools/log_scan.py`
  reads both.

Around every run, as `tools/live.py start` / `stop` do too:

- Longshot's grant record, `%APPDATA%\Longshot\longshot_mod_items.txt`, is every profile's (bug 235: the test copy's
  slot-4 grants reached the owner's game). It is backed up before the game starts (`scenario-runs/
  longshot_mod_items.before-run.txt`) and put back when the run's game is closed, even when the run breaks off; the
  report lists the lines the run added (the record as the run left it: `longshot_mod_items.after-run.txt` in the run's
  folder). With `--keep` it is put back by the run or `live.py stop` that closes the game. Don't play your own profile
  while a test game is open: the record is put back whole.
- The owner's profiles (every one under `%LOCALAPPDATA%\Longshot\data\profiles`, read only: profile.json, trust.json,
  the mods folder's files) are hashed before and after; the report says "owner's profile unchanged", or what changed.
- Before the game starts, one line, `ALLOW AT START: ...`, names every permission the game will ask for that the
  scenario profile hasn't granted: tell the owner to press Allow for each in Longshot's Mods tab at the start.

Never seen in the game yet (written 2026-12-08 with game-free checks only, `tools/test_run_tools.py`): `--make-seed`'s
seed making on the test copy, the PERF lines (`longshot/stats` `modTime` on this Longshot build), and the grant
record's backup around a real run. The first `--make-seed` run should be watched.

## What a script can't do yet

- **Bombs without a bag, and a milk bottle**: `grant()` gives no bombs while Link has no Bomb Bag, and gives no bottle
  with milk; scenarios that need them SKIP (or the owner gives them by hand).
- **The windmill**: its scene can't be started by a script.
- **The Shadow and Spirit Temples' key rings** won't spawn for a script, so their rings can't be looked at.
- **Boss rooms**: a trip by Go there stops at the boss door, which a script can't walk through (`scn_health-boss`
  is skipped for it): the owner walks in (`--keep`, then their turn).
- **Invincible** (Debug tab, `system/cheats`) can't be set by a script or a settings file: the owner switches it on
  once after the game starts.
- **Pieces of Heart counted**: `player.state().heartPieces` is null on this Longshot build.
- **The mod's log**: `mod log` keeps only recent lines (the SEE lines push others out): read the run's `game.log`.
- **Pins on some gifts**: a pin names a check's spot by its place in checks.txt; a gift whose Go there place is not
  its own spot (CHECK_PLACE in tools/rando) can't be pinned by name: the seed maker stops with "0 spots match". Write
  the spot as the spoiler has it instead (`// pins: <folder>|<place> = <item>`).
