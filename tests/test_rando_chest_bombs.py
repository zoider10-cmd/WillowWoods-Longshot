"""The owner on the Longshot port, 2026-12-08: a chest's bombs "gave me a bomb bag", 20/20. The game gives its own Bomb
Bag, filled, with a chest's bombs when Link has none, before a Longshot mod's rule can change the chest's item. So no
chest holds bombs: each holds CHEST_BOMBS_JUNK (bombs_out_of_chests). Pots and lying bombs keep theirs. No game files.

python -I -B tests/test_rando_chest_bombs.py
"""
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
import rando_seed as R  # noqa: E402


def main():
    bad = []
    C = lambda h, g: R.Chest(h, g, None, None, None, (), (), None)
    files = {"a": (b"", [C(1, "Obj_TBox_A_01"), C(2, "Obj_TBox_A_02"), C(3, "Obj_TBox_A_03_30dc"), C(4, "Obj_TBox_A_02"),
                         C(5, "Obj_Pot_A_01")])}
    gives = {1: "Item_BombBundle_Small", 2: "Item_BombBundle_Small", 3: "Item_BombBundle_Small", 4: "Item_Hookshot",
             5: "Item_BombBundle_Small"}
    if sorted(R.bombs_out_of_chests(files, gives)) != [1, 2, 3]:
        bad.append("every chest of bombs, small or big, changes: %r" % gives)
    if any(gives[h] != R.CHEST_BOMBS_JUNK for h in (1, 2, 3)):
        bad.append("a chest's bombs are not the junk: %r" % gives)
    if gives[4] != "Item_Hookshot" or gives[5] != "Item_BombBundle_Small":
        bad.append("a major item or a pot's bombs changed: %r" % gives)
    print("PASS: no chest holds bombs" if not bad else "FAIL: " + "; ".join(bad))
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
