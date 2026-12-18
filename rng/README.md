# rng: Python's `random`, bit for bit

`random.ts` is CPython's `random.Random` (checked against 3.15.2, the Python the seed maker runs on this PC; the
algorithms below have not changed since 3.11) in TypeScript, so a seed number gives the same seed in the Python seed
maker and in the Way 2 port. Plain ES2023 with BigInt, no `TextEncoder` and no `crypto` (its own UTF-8 and SHA-512).

## What is exact

Checked by `test/` against Python's own outputs (12,322 compared, every one the same, in Longshot's QuickJS):

- **Seeding**: `PyRandom(int)` (a safe-integer number or a bigint; the absolute value's 32-bit words, least
  significant first, into `init_by_array`; 0 is `[0]`), `PyRandom(str)` (version 2: the UTF-8 bytes with their
  SHA-512 appended, read as one big-endian number, so leading zero bytes drop out), `PyRandom(Uint8Array)` (bytes, the
  same), and `seed(x)` on a generator already made. A lone surrogate in a text throws, as `str.encode()` does.
- **MT19937** (`init_genrand`, `init_by_array`, `genrand_uint32`), `random()` (two outputs, 53 bits),
  `getrandbits(k)` (a bigint; words least significant first, the last one shifted), `randbelow(n)`
  (`_randbelow_with_getrandbits`: k = n's bit length, redrawn while >= n; a number for a number, a bigint for a bigint).
- `randrange(stop)`, `randrange(start, stop, step)` (negative steps too), `randint(a, b)`, `choice(seq)`,
  `shuffle(x)` (in place, i from the end down to 1, j = randbelow(i + 1)), `sample(pop, k, counts)` (both of Python's
  ways: the pool list when n <= the small-set size 21 + 4^ceil(log4(3k)) for k > 5, else redraws against a set),
  `choices(pop, weights, cumWeights, k)` (`floor(random() * n)`, or `bisect_right` on the running sums),
  `uniform(a, b)`, `randbytes(n)`, `getstate()` / `setstate()` (Python's tuple as `[3, [624 words, index], gauss]`;
  version 2's signed words taken mod 2^32 as Python does).
- Ints: an argument or result past 2^53 needs bigints; a number result that would not be a safe integer throws.

Not ported (the seed maker uses none of them): `gauss`, `normalvariate` and the other distributions,
`binomialvariate`, version 1 seeding, float seeds (a JS number is always taken as a Python int; Python hashes a float
seed, so `Random(-5.0)` is not `Random(-5)` there), and seeding from the OS (`Random()` with no seed).

## What the seed maker uses (rando_seed.py at ef7532a2, PLACEMENT 63)

Only `rando_seed.py` draws (the modules it imports do not, nor does anything use the module-level `random`). Every
generator is seeded with a text: `"stage2:%d:%d:%d..."` (place()), `"entrances%s:%d"` (`""`, `"-child"`),
`"entrances-mixed:%d"`, `"bosses:%d"`, `"shop prices:%d:%d"`, `"fairy price:%d:<flow>"` (one a fountain),
`"dungeon items:%d"`, `"hints:%d"`, and for placements before 12 only `"skulltulas:..."`, `"skulltulas gated:..."`,
`"hearts gated:..."`. The number in them is `seed_drawn(seed, k)`: the seed itself for k = 0, else
`zlib.crc32("arrangement:%d:%d") & 0x7fffffff` (the port needs a CRC-32 for that; not in this folder). Methods used:
`random`, `randint`, `choice`, `sample`, `shuffle` (and nothing else).

## What the port must keep exact itself

The generator is exact; the order and the arithmetic of what is handed to it are the caller's.

1. **No Python set of strings feeds the generator unsorted.** Python's str hash is randomized per run (no
   PYTHONHASHSEED is set anywhere), so a set's order would change Python's own seeds from run to run. Every place the
   seed maker draws over something made from a set sorts it first (`sorted(set(...))` in `place()`'s `fill_only` and
   `holds` fallback, `dungeon_owners`, `choose_hints`' `gated`, `folders`/`empty` and `items`, `gate_skulltulas`'
   `order`, `holds_match`'s `sorted(kinds, key=(len, sorted(k)))`); the sets elsewhere (`holds`, `even`, `loose`,
   `bound`'s groups, `only`, `never`, `PROGRESSION`, `have`) are only asked "is x in it". Checked twice: by reading every
   draw's arguments back to where they are made, and by running `place()` (with `holds`, `even`, a bound group),
   `dungeon_owners`, `choose_hints`, `entrance_shuffle`, `boss_shuffle`, `fairy_prices`, `shop_price` and
   `mix_skulltulas` on made-up data under PYTHONHASHSEED 0, 1, 2, 3, 12345 and random: the same draws every time.
   Not run that way (read only): place()'s logic branch (`needs`, `only`, `reach`/`collect`) and `gate_skulltulas`.
   In TS, sort the same lists with the same keys: Python sorts strings by code point, JS's default `sort()` by UTF-16
   unit (they differ only past U+FFFF), and tuples element by element.
2. **Dict order is part of the contract.** Python dicts keep insertion order, and these draws depend on it, so the
   TS must build the same entries in the same order (use `Map`, not a plain object, which moves number-like keys first):
   - `place()`: `spots` (main's order: map files by sorted path, each file's chests in file order, then the gifts,
     scrubs, songs, rewards and shop shelves in their tables' order, then the Skulltulas, pieces and pots joined) gives
     `pool`, `by_area`, `rest` and `items`, which `sample`, `choice` and `shuffle` draw over; `gives`' order is then the
     order things were placed in;
   - `entrance_shuffle` / `entrance_mixed` / `boss_shuffle`: the door and room tuples (fixed tuples, fine);
   - `shop prices`: one stream over `shops()` then `shop_slots()` (tuples), so the shelves' order is the draws' order;
   - placements before 12 only: `mix_skulltulas` draws over `gives`' order, and `gate_skulltulas` keeps, for an item
     in two chests, the last in `gives`' order.
3. **Arithmetic.** `shop_price` does `1 + int((most - 1) * rng.random() ** 2)` and `round(...)`: Python's `round()`
   rounds halves to even (`round(2.5) == 2`), JS's `Math.round` up, and `price / 10` does land on halves (25 / 10):
   write a round-half-even. `x ** 2` is C's `pow()`: on this PC it differs from `x * x` in the last bit for about 1
   draw in 2,000, which changed no price in 20 million tries (the int() truncation hides it), so `x * x` is safe there.
   `int()` truncates toward zero (`Math.trunc`).
4. **Big numbers**: seed numbers past 2^53 and the 64-bit placement ids need bigints or text.

## Speed (Longshot's QuickJS, main aa910cb, `mod test` fake game, this PC)

| What | Time |
|---|---|
| a generator seeded by text (SHA-512 + init_by_array) | 0.4 ms |
| `random()` | 0.69 us |
| `randbelow(1000)` | 0.67 us |
| `choice` (1,600) | 0.75 us |
| `shuffle` of 1,600 | 1.36 ms |
| `sample(1,600, 50)` | 59 us |
| `randint(1, 2**40)` | 2.1 us |
| `getrandbits(128)` (bigint) | 1.8 us |
| the whole differential check (12,322 outputs, 444 seeds) | about 0.75 s |

A seed's draws (some tens of thousands) cost milliseconds; the seed maker's logic around them is what will cost.

## Tests

- `py -I rng/test/make_fixture.py`: writes `test/fixture.json` (CPython's outputs for 444 seeds: ints small, big and
  negative, texts like the seed maker's, unicode, NUL bytes, bytes; every method, edge sizes such as 2^32 +- 1, 2^53,
  the sample() set/list threshold on both sides; setstate in both versions; SHA-512 and UTF-8 vectors). It is the
  same file on every run.
- `py -I rng/test/run_quickjs.py [Longshot.exe]`: the check in Longshot's QuickJS, in a throwaway mod and profile
  under %TEMP%, deleted after (`mod test`, the fake game, no game run).
- `node --experimental-strip-types rng/test/node.ts` (Node 22.6+): the same check in Node. Not run: Node is not on
  this PC.
