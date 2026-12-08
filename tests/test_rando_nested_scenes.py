"""The owner on the Longshot port, 2026-12-08: "the cutscene where you meet zelda wasnt skipped, i suspect every
cutscene with voice acting will need to be skipped". Zelda's courtyard plays two voiced timelines inside its own flow
(Goto_HyruleCastle: Dm_HrlCastle_0030 and _0060), which Longshot's skip never reaches. They and the story's other
voiced timelines played that way are passed over by the seed maker (SCENE_NESTED, in SCENE_VIDEOS); those whose flow
asks afterwards whether they were skipped, the bosses', Ganon's castle's and the ending's are not. No game files.

python -I -B tests/test_rando_nested_scenes.py
"""
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
import rando_seed as R  # noqa: E402


def main():
    bad = []
    for v in ("Dm_HrlCastle_0030", "Dm_HrlCastle_0060", "Dm_SageRoom_0000", "Dm_TimeTemple_0040", "Dm_Goron_0020"):
        if v not in R.SCENE_VIDEOS:
            bad.append("%s still plays" % v)
    for v in ("Dm_SpiritTemple_0010", "Dm_SpiritTemple_0020", "Dm_SpiritTemple_0030", "Dm_SageRoom_0025", "Dm_Ending_0000",
              "Dm_Deku_BossIn", "Dm_InsideGanonCastle_0000", "Dm_Kokiri_0030", "Dm_StaffCredit_0010"):
        if v in R.SCENE_VIDEOS:
            bad.append("%s is passed over, but must play" % v)
    if "Dm_HrlCastle_0035" in R.SCENE_VIDEOS or "Dm_HrlCastle_0050" in R.SCENE_VIDEOS:
        bad.append("Zelda's talk is passed over whole: her letter's gift is in it (it is quieted, not passed over)")
    if set(R.SCENE_VIDEOS) & set(R.SCENE_VIDEOS_KEPT):
        bad.append("a kept video is passed over: %s" % sorted(set(R.SCENE_VIDEOS) & set(R.SCENE_VIDEOS_KEPT)))
    print("PASS: the voiced timelines played inside a flow are passed over, the risky ones play" if not bad else
          "FAIL: " + "; ".join(bad))
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
