"""The first version's settings (prep plan step 1b), checked from the source alone: python -I -B tools/test_settings_pins.py.

mod.toml has no row for a pinned setting and offers exactly the rows and values test/pins.test.ts goes through; CUT_KEYS
(tools/make_fixes.py) is exactly fixed.ts's PINNED and BUILT; and no text a player sees tells them to prepare again.
"""
import os
import re
import sys
import tomllib
import unittest

MOD = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(MOD, "tools"))
import make_fixes  # noqa: E402


def text(*parts):
    with open(os.path.join(MOD, *parts), encoding="utf-8") as f:
        return f.read()


def ts_record(source, name):
    """a `name: Record<string, ...> = { a: [..], b: B, ... }` literal of the test: {key: its text}"""
    start = source.index("const %s:" % name)
    body = source[source.index("{", source.index("=", start)) + 1:source.index("};", start)]
    return dict(re.findall(r"(\w+): (\[[^\]]*\]|[\w.]+)", body))


class Pins(unittest.TestCase):
    def test_fast_push_uses_runtime_patches(self):
        from unittest.mock import patch

        def plain(_):
            self.fail("plain patch selected instead of runtime push operations")

        # Stop before any extraction or writing.
        with patch.object(make_fixes, "push_ops", side_effect=StopIteration) as push:
            with self.assertRaises(StopIteration):
                make_fixes.run(None, None, [("fast_push", [], plain)], {"fast_push"}, {})
            push.assert_called_once()

    def setUp(self):
        self.fixed = text("src", "fixed.ts")
        self.rows = {row["id"]: row for row in tomllib.loads(text("mod.toml"))["settings"]}
        self.test = text("test", "pins.test.ts")

    def test_seed_label_explains_the_numeric_default(self):
        # Launcher 2.2.1 and the 4.2 Mods tab show the raw number in the edit box.
        row = self.rows["seed"]
        self.assertEqual(row["default"], 0)
        # (said by the help's first sentence, which the launcher shows under the name: bug 1033)
        self.assertTrue(row["help"].startswith("0 is Random: "), row["help"])

    def test_cut_keys_are_pinned_and_built(self):
        self.assertIsNone(make_fixes.built_problem(self.fixed, make_fixes.cut_settings()))
        self.assertEqual(len(make_fixes.CUT_KEYS), 19)

    def test_a_changed_build_value_or_key_is_refused(self):
        cut = make_fixes.cut_settings()
        self.assertIn("rando_gerudo_guards 0, built 1", make_fixes.built_problem(self.fixed, {**cut, "rando_gerudo_guards": 0}))
        extra = self.fixed.replace("rando_archery_wins: 1,\n};", "rando_archery_wins: 1, rando_letter: 1,\n};")
        self.assertNotEqual(extra, self.fixed)
        self.assertIn("rando_letter", make_fixes.built_problem(extra, cut))

    def test_no_comfort_setting_is_pinned_and_each_has_its_row(self):
        names = lambda name: re.findall(r'"(\w+)"', re.search(r"%s = \[([^\]]*)\]" % name, self.fixed)[1])
        pinned = re.search(r"const PINNED:[^=]*= \{([^}]*)\}", self.fixed)[1]
        for key, control in zip(names("COMFORT_KEYS"), names("COMFORT_CONTROLS"), strict=True):
            self.assertNotIn(key + ":", pinned)
            self.assertIn(control, self.rows)
        for control in ("skipOpening", "fastPush", "fastSkullKid", "anyFish", "archeryWins"):
            self.assertIs(self.rows[control]["default"], True, control)

    def test_the_test_goes_through_every_seed_row_and_value(self):
        choices, defaults = ts_record(self.test, "CHOICES"), ts_record(self.test, "DEFAULTS")
        # (rows that are not seed settings: the tracker, displays, the seed number, the seed's stored parts, test rows)
        # (and Pots come back at once, a Comfort row that is no part of a seed: src/potsback.ts. So nothing that reads or
        #  fills in a seed's rows may name it: not the seed's settings, and no preset)
        self.assertNotIn('"potsBack"', self.fixed)
        self.assertNotIn("presetValues", self.rows["potsBack"])
        self.assertIs(self.rows["potsBack"]["default"], True)   # (owner, 2026-12-26)
        seed_rows = {k: r for k, r in self.rows.items() if r.get("type") in ("toggle", "choice")
                     and r["group"] != "Display" and not r["label"].endswith("(tests)") and k not in ("showPlan", "potsBack")}
        self.assertEqual(sorted(choices), sorted(seed_rows))
        self.assertEqual(sorted(defaults), sorted(seed_rows))
        for key, row in seed_rows.items():
            want = "B" if row["type"] == "toggle" else "[%s]" % ", ".join(str(i) for i in range(len(row["options"])))
            self.assertEqual(choices[key], want, key)
            self.assertEqual(defaults[key], str(row["default"]).lower(), key)

    def test_exclude_rows_table_is_the_manifests(self):
        # the Excluded checks switches: the table's ids in mod.toml's order under one heading, each label ending in its name
        body = self.fixed[self.fixed.index("export const EXCLUDE_ROWS"):]
        table = re.findall(r'\{ id: "(\w+)", name: "([^"]+)", gifts: \[([^\]]*)\] \}', body[:body.index("];")])
        self.assertEqual(len(table), 11)
        listed = [k for k, r in self.rows.items() if r.get("heading") == "Excluded checks"]
        self.assertEqual([i for i, _, _ in table], listed)
        gifts = text("src", "gifts.ts")
        for key, name, keys in table:
            row = self.rows[key]
            self.assertEqual((row["type"], row["default"], row["group"], row.get("experimental")), ("toggle", False, "Items", None), key)
            self.assertEqual(row["label"], "Exclude: " + name, key)
            many = keys.count('"') > 2
            self.assertTrue(row["help"].startswith(("These checks hold" if many else "This check holds") + " only rupees or ammo, never anything needed."), key)
            for gift in re.findall(r'"(\w+)"', keys):
                self.assertIn('g("%s"' % gift, gifts, gift)
        # every switch is filled in at its default by every named preset
        for key in listed:
            self.assertEqual(set(self.rows[key]["presetValues"]["values"].values()), {self.rows[key]["default"]}, key)
            self.assertEqual(sorted(self.rows[key]["presetValues"]["values"]), ["Beginner", "Default", "Everything", "Standard"], key)

    def test_no_text_asks_to_prepare_again(self):
        said = re.compile(r"prepar(e|ation) again|fresh prep", re.I)
        for row in self.rows.values():
            self.assertIsNone(said.search(row.get("help", "")), row["id"])
        for name in sorted(os.listdir(os.path.join(MOD, "src"))):
            if name.endswith((".ts", ".tsx")):
                self.assertIsNone(said.search(text("src", name)), name)


if __name__ == "__main__":
    unittest.main()
