"""The Deku Tree's mouth and the Bottom of the Well's bottom door open for adult Link are settings (the owner, 2026-12-06:
"I want to make the open bottom of the well as an adult and open adult deku tree as settings you can toggle").

One setting of 4 choices (the seed ID had room for one more; the owner chose it over a longer ID), rando_adult_doors:
0 both shut (the default: the owner, "Make the default both closed"), 1 the Deku Tree's open, 2 the well's, 3 both. A
shut door is the game's own. A seed made before (placement below ADULT_SHUT_FROM, its stamp naming no shut door) keeps
both open when it is written again, whatever the setting says now: adult_shut_words takes the doors' words apart, so
its stamp still matches (adult_shut_kept, below, runs the stamp lines main compares). Shut, an adult is never counted through that door: no adult's dungeon behind it
in the mixed groups, Dodongo's Cavern kept from it in the child's group, its Spirit Temple not behind it, and the
Deku Tree's or the well's checks behind it ask for young Link (partial_adult). The map edits are made only for an open
door. The setting is the last row of the game's menu (gpu/vk/oot_rando.h: seed IDs keep their places, and fit), each
shut door on the stamp's first line (it moves items where Dungeon entrances shuffles), and in the Linux menu's lists.
No game files.

python -I -B tests/test_rando_adult_doors_setting.py
"""
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "rando"))
sys.path.insert(0, os.path.join(ROOT, "builder", "linux"))
import rando_seed as S  # noqa: E402

failed = False
DEKU, WELL = "InsideTheDekuTree", "BottomOfTheWell"


def check(ok, what):
    global failed
    if not ok:
        failed = True
        print("FAIL: " + what)


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


def call(what, fn, *args, **kw):
    try:
        return fn(*args, **kw)
    except TypeError as e:   # (before the settings: no way to say which door is shut)
        check(False, "%s: %s" % (what, e))
        return None


def main():
    only_well, only_deku = (WELL,), (DEKU,)
    # (the groups mixed: an adult's dungeon a child can't do, behind a door shut to the adult)
    check(S.entrance_fits(DEKU, "GerudoTrainingGround", False, True), "both doors open: the Training Ground no longer fits the Deku Tree's door")
    check(call("entrance_fits", S.entrance_fits, DEKU, "GerudoTrainingGround", False, only_well) is False,
          "the Deku Tree shut: the Training Ground still goes behind its door (only an adult can do it)")
    check(call("entrance_fits", S.entrance_fits, WELL, "GerudoTrainingGround", False, only_well) is True,
          "the Deku Tree shut: the Training Ground no longer goes behind the well's open door")
    check(call("entrance_fits", S.entrance_fits, WELL, "GerudoTrainingGround", False, ()) is False,
          "both shut: the Training Ground still goes behind the well's door")
    # (the Spirit Temple: only behind a door both ages get through)
    check(call("entrance_spirit_fits", S.entrance_spirit_fits, DEKU, S.SPIRIT, only_well) is False,
          "the Deku Tree shut: the Spirit Temple still goes behind its door")
    check(call("entrance_spirit_fits", S.entrance_spirit_fits, WELL, S.SPIRIT, only_well) is True,
          "the Deku Tree shut: the Spirit Temple no longer goes behind the well's door")
    # (the child's group without Either age's items: Dodongo's Cavern only with an adult's door, and never behind a shut one)
    pool = call("entrance_child_pool", S.entrance_child_pool, True, True, False, True, ())
    check(pool is not None and "DodongoCavern" not in pool, "both shut: Dodongo's Cavern moves without Either age's items: %r" % (pool,))
    pool = call("entrance_child_pool", S.entrance_child_pool, True, True, False, True, only_deku)
    check(pool is not None and "DodongoCavern" in pool, "the well shut: Dodongo's Cavern no longer moves: %r" % (pool,))
    fits = call("entrance_child_fits", S.entrance_child_fits, WELL, "DodongoCavern", only_deku)
    check(fits is False, "the well shut: Dodongo's Cavern still goes behind its door")
    check(call("entrance_child_fits", S.entrance_child_fits, DEKU, "DodongoCavern", only_deku) is True,
          "the well shut: Dodongo's Cavern no longer goes behind the Deku Tree's open door")
    check(call("entrance_child_fits", S.entrance_child_fits, S.JABU, "DodongoCavern", only_deku) is False,
          "Dodongo's Cavern behind Jabu-Jabu's door")
    # (a dungeon's checks behind a shut door ask for young Link)
    swapped = {DEKU: WELL, WELL: DEKU}
    check(S.partial_adult(WELL, swapped, S.PLACEMENT), "both open: the well behind the Deku Tree's door lost the adult's ways")
    check(call("partial_adult", S.partial_adult, WELL, swapped, S.PLACEMENT, only_well) is False,
          "the Deku Tree shut: the well behind its door still counts on the adult")
    check(call("partial_adult", S.partial_adult, DEKU, swapped, S.PLACEMENT, only_well) is True,
          "the Deku Tree shut: the Deku Tree behind the well's open door lost the adult's ways")
    # (the settings, the map edits, the stamp)
    seed = read("tools", "rando", "rando_seed.py")
    check('"rando_adult_doors": 0' in seed and 'ADULT_DOORS_SHUT.get(ini["rando_adult_doors"], ())' in seed, "rando_adult_doors: not read from the options file")
    shut = getattr(S, "ADULT_DOORS_SHUT", {})
    check(shut == {0: (DEKU, WELL), 1: (WELL,), 2: (DEKU,), 3: ()}, "the four choices don't shut what they say (0 both shut): %r" % (shut,))
    for attr, arg, word in (("deku_shut", "--deku-open", " deku shut"), ("well_shut", "--well-open", " well shut")):
        check('"%s"' % arg in seed and 'a.%s = ' % attr in seed, "%s: not read from the command line" % arg)
        check('(" %s" if a.%s else "")' % (word.strip(), attr) in seed, "%s: not on the stamp's first line" % word.strip())
    mouth, well = seed.find("rel = DEKU_MOUTH_FILES[0]"), seed.find("rel = WELL_DOOR_MODEL")
    check(mouth > 0 and "if not a.deku_shut:" in seed[mouth - 300:mouth], "the Deku Tree's mouth is opened whatever the setting")
    check(well > 0 and "if not a.well_shut:" in seed[well - 300:well], "the well's bottom door is opened whatever the setting")
    # (a seed made before: its stamp matches with today's shut doors, and they are put back open)
    words = getattr(S, "adult_shut_words", None)
    check(words is not None and getattr(S, "ADULT_SHUT_FROM", 99) <= S.PLACEMENT, "no ADULT_SHUT_FROM placement, or no adult_shut_words")
    if words:
        old = " seed 5 chests 3 keys 0 major 1 logic 1 gerudo card 1 triforce 10 of 10\n"
        now = " seed 5 chests 3 keys 0 major 1 logic 1 gerudo card 1 deku shut well shut triforce 10 of 10\n"
        check(words(old) == (old, ()), "an old stamp's line read as naming shut doors: %r" % (words(old),))
        check(words(now) == (old, (" deku shut", " well shut")), "the shut doors' words not taken apart: %r" % (words(now),))
        check(words(" seed 5 well shut\n") == (" seed 5\n", (" well shut",)), "a word at the line's end not taken apart")
    guard = seed[seed.find("was_bare, was_shut = adult_shut_words(was)"):][:900]
    check("if same_seed and 1 <= int(was.split()[1]) < ADULT_SHUT_FROM:" in guard and "a.deku_shut, a.well_shut = " in guard
          and "elif same_seed and was_shut != rest_shut:" in guard, "a seed made before is not kept with its doors as made")
    # (the game's menu: the last row, Both shut first so 0 is the default)
    menu = read("gpu", "vk", "oot_rando.h")
    rows = menu[menu.find("X(TRIFORCE_NEED"):menu.find("enum {")]
    at = rows.find('"rando_adult_doors"')
    check(at > 0 and '"Both shut", "Deku Tree open", "Well open", "Both open")' in rows[at:at + 2000],
          "rando_adult_doors: not a row after Triforce Pieces required in the game's menu, its four choices in order")
    # (the Linux menu's lists)
    layout = read("builder", "linux", "willow_layout.py")
    check(layout.count('"rando_adult_doors"') >= 2, "rando_adult_doors: not in the Linux menu's sections and status lists")
    print("FAIL" if failed else "PASS: the Deku Tree's and the well's doors open for the adult are settings; shut, the logic never counts him through them")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
