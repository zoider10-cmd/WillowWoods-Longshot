"""From placement SHELF_ARROWS_FROM no shelf's flag, nor a new game's own (the next one), is a magic arrow's "got" flag
(IsGet.Pouch_Range_BowAndArrow_*): they start a new game true, and the Bow came with Ice Arrows (the owner, 2026-12-08,
bug 252). As many flags as before; the placements before keep theirs. No game files."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "rando"))
import rando_seed as R  # noqa: E402

bad = []
new, old = R.SHELF_ARROWS_FROM, R.SHELF_ARROWS_FROM - 1
for every in (False, True):
    for shield in (False, True):
        n_old = n_new = 0
        for n in range(1, 200):
            try:
                R.shelf_flags(n, every, shield, old); n_old = n
            except ValueError:
                break
        for n in range(1, 200):
            try:
                R.shelf_flags(n, every, shield, new); n_new = n
            except ValueError:
                break
        if n_new < n_old:
            bad.append("every %s shield %s: %d flags, %d before" % (every, shield, n_new, n_old))
        got = [f for f in R.shelf_flags(n_new, every, shield, new) if f.startswith("IsGet.Pouch_Range_BowAndArrow")]
        if got:
            bad.append("every %s shield %s: a magic arrow's IsGet among them: %s" % (every, shield, got))
        if not any(f.startswith("IsGet.Pouch_Range_BowAndArrow") for f in R.shelf_flags(n_old, every, shield, old)):
            bad.append("the placement before lost its flags (not as it was)")
print("\n".join(bad) if bad else "ok: from placement %d no shelf or new-game flag is a magic arrow's IsGet" % new)
sys.exit(1 if bad else 0)
