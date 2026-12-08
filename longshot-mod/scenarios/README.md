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
// expect-log: pieces: \S+ for Piece of   (a line the game's log must have said while it ran: else FAIL)
// within: 180                            (seconds for the whole scenario)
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
