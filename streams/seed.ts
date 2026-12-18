// The seed number's arrangements: rando_seed.py seed_drawn (ef7532a2). Every random stream of a seed is seeded by a
// text holding seed_drawn(seed, SEED_TRY), not the seed number itself (but for arrangement 0, where they are the same).

import { ascii, crc32, pyD } from "./util.ts";

export const SEED_TRIES = 4;   // (the arrangements tried after the seed's own: 1..4)

/** seed_drawn(seed, k): the seed number itself for k = 0 (every seed made before comes out as it did), else
 *  zlib.crc32("arrangement:<seed>:<k>") & 0x7fffffff. A seed past 2^53 must be a bigint; the result is the seed as
 *  given for k = 0, else a number. */
export function seedDrawn(seed: number | bigint, k: number): number | bigint {
  if (!k) return seed;
  return crc32(ascii("arrangement:" + pyD(seed) + ":" + pyD(k))) & 0x7fffffff;
}
