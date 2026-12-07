# Willow Woods: pots come back

A pot of the shuffle that Link broke is whole again once he has left its area, as in Willow Woods. The game's own wait
is a long timer of play (the time of day and the Sun's Song do not move it). The Willow Woods mod keeps which pots gave
their item, so a pot that is back gives a green rupee, not its item again.

- `src/pots.ts`: the pot's broken flag in the game's data (the keyed list, by the pot's 64-bit id), and which to make
  whole; tested over a fake memory (`test/`).
- `src/main.ts`: the folders Link has been in; three seconds into play after he is in another, their broken pots made
  whole. Its pots are `data/pots.json`, written by the seed tool from the seed.

It needs Longshot's `memory.read` and `memory.write` (unsafe): the game's flag tools cannot write a pot's flag. The seed
tool switches it on for a seed with pots of the shuffle.

Longshot and its mod API are by the MagicBeanDev team and Longshot's contributors. GPL-3.0-or-later.
