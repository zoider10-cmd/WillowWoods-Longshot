"""The dog lady's Richard (the owner on the Longshot port, 2026-12-08: at night in her house she only says Richard is
going to bed). Her quest, SubEvent_FindRichard, waits for Kakariko's gate opened (the game's RSDB Challenge table: its
DependFlagName is Npc_Hylia_Soldier_003_GateOpen, set when Zelda's Letter is shown to the gate guard). From DOG_GATE_FROM
her check asks for the gate as the Forest Stage's masks do: Zelda's Letter where it is shuffled and the gate is not
Open. No game files.

python -I -B tests/test_rando_dog_lady.py
"""
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
import rando_seed as seed  # noqa: E402

failed = False


def check(ok, what):
    global failed
    if not ok:
        failed = True
        print("FAIL: " + what)


def main():
    dog = [g for g in seed.GIFTS if g.key == seed.DOG_GIFT] if hasattr(seed, "GIFTS") else None
    src = open(seed.__file__, encoding="utf-8").read()
    check('Gift("dog_lady", "SubEvent_FindRichard"' in src, "the dog lady's gift is not SubEvent_FindRichard's")
    check(dog is None or len(dog) == 1, "not one dog lady gift")
    main_src = src[src.index("\ndef main():"):]
    check("if gifts[h].key == DOG_GIFT and placement >= DOG_GATE_FROM:" in main_src
          and "made = gate_need(made if made is not None else gifts[h].need)" in main_src,
          "the dog lady's check does not ask for Kakariko's gate")
    need = main_src[main_src.index("    def gate_need(made):"):main_src.index("    def mask_need(made):")]
    check("NONE if a.gate_open or LETTER not in PROGRESSION else frozenset((LETTER,))" in need and "each(lambda w: w | gate, made)" in need,
          "the gate's need is not the letter where it is shuffled and the gate shut")
    print("FAIL" if failed else "PASS: the dog lady's check asks for Kakariko's gate opened")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
