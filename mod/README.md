# Willow Woods mod

This directory contains the Longshot mod source and development tests. The checkout alone cannot run the mod. Its build tools need locally prepared game data, a compatible Longshot builder, and the original Willow Woods seed maker from Hookshot (`tools/rando/rando_seed.py`, reference revision `ef7532a2`).

## How a seed reaches the game

1. [The entry point](src/main.ts) reads the chosen settings and starts seed generation. [The maker](src/maker.ts) chooses rewards and routes. No Logic allows seeds that cannot be completed.
2. [The plan](src/plan.ts) stores the result for the restart. [The content module](src/content.ts) uses the stored decisions to prepare placements and patches before the game loads the affected maps.
3. [Pickup handling](src/pickswap.ts) delivers rewards for shuffled pickups. [Progressive items](src/progressive.ts) select the next upgrade based on what Link holds.
4. [The tracker](src/tracker.tsx) combines the seed plan with observed progress. The default key is F6.

## Testing a change

Start with the relevant tests in `test/`. Run game checks in an isolated profile. For a save or reward change, compare inventory before saving, on the first playable frame after loading, and after pending grants finish. Keep the profile's journal with its saves. A copy without the journal is useful as a control for what the game itself wrote.

Development settings and diagnostic controls may change. Use a fresh seed after a placement change. See [credits](CREDITS.md) for the original projects and notices.
