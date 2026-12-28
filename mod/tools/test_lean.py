"""sync_port.lean: the copy of a script the game reads, without its whole-line comments and blank lines. The one rule:
the leaned text is the same program. Run: python -I -B mod/tools/test_lean.py"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import release_build as RB
from sync_port import lean


def L(*lines):
    return "\n".join(lines) + "\n"


class Lean(unittest.TestCase):
    def same(self, text):
        self.assertEqual(lean(text), text)

    def test_whole_line_comments_and_blank_lines_go(self):
        self.assertEqual(lean(L("// head", "", "const a = 1;", "   ", "  // inner", "/* one */", "  /** doc", "   * more",
                                "   */", "const b = 2;   // after code stays")),
                         L("const a = 1;", "const b = 2;   // after code stays"))

    def test_a_template_literal_keeps_every_line(self):
        self.same(L("const t = `", "// not a comment", "", "  /* nor this */", "/* nor", "this */", "`;"))

    def test_nested_templates(self):
        self.same(L("const t = `a ${ f(`b", "", "// in b", "${ `c` }`) } d", "", "// in a", "`;"))
        self.assertEqual(lean(L("const t = `a ${", "  // a real comment, in the code of ${}", "", "  x + `}` }", "", "`;")),
                         L("const t = `a ${", "  x + `}` }", "", "`;"))

    def test_a_backtick_in_a_string_a_comment_or_a_regex_opens_nothing(self):
        for line in ('const q = "`";', "const q = '`';", "const a = 1; // a ` tick", "const a = 1; /* ` */",
                     "const r = /`/;", "const r = /[`/]/g;", 'const e = "\\"`";', "const e = `\\``;"):
            with self.subTest(line=line):
                self.assertEqual(lean(L(line, "", "// gone", "const t = `", "", "// kept", "`;")),
                                 L(line, "const t = `", "", "// kept", "`;"))

    def test_block_comment_after_code(self):
        self.same(L("const a = 1; /* x */", "const b = /* in */ 2;", "f(); /* starts", "   still the comment", "*/ g();"))
        # (a comment begun after code is left whole: its blank and //-lines too)
        self.same(L("f(); /* starts", "", "// inside", "/* inside", "*/ g();", "h();"))

    def test_code_after_the_end_of_a_block_comment(self):
        self.assertEqual(lean(L("/* a", " b */ g();", "/* c */ h();", "/* d", "*/ // only a comment left", "/* e", "*/ /* f",
                                "*/ i();")),
                         L("g();", "/* c */ h();", "i();"))

    def test_comment_marks_inside_strings_and_regexes(self):
        self.same(L('const s = "/*";', "const a = 1;", 'const u = "http://example.invalid/x";', "const v = '*/ //';",
                    r"const r = /\/\//;", r"const c = /[/*]/.test(s) ? 1 : 2;", "const d = a / 2; const e = a / b / c;"))
        self.assertEqual(lean(L('const s = "/*";', "", "// gone", 'const u = "http://x"; // stays', "", r"const r = /\/\*/;",
                                "// gone", "const z = 1;")),
                         L('const s = "/*";', 'const u = "http://x"; // stays', r"const r = /\/\*/;", "const z = 1;"))

    def test_crlf(self):
        self.assertEqual(lean("// head\r\n\r\nconst a = 1;\r\n  /* x\r\n */ b();\r\nconst t = `\r\n\r\n`;\r\n"),
                         "const a = 1;\r\nb();\r\nconst t = `\r\n\r\n`;\r\n")

    def test_jsx_text_is_not_a_comment(self):
        # (in a .tsx file, between an element's tags, `// x` and `/* x */` are text the player reads)
        def same(*lines):
            self.assertEqual(lean(L(*lines), jsx=True), L(*lines))
        same("const a = (", "  <Text>", "    // shown", "", "    /* shown */", "  </Text>", ");")
        same("const a = (", "  <Box>", "    <Text>a</Text>", "    // shown", "    {b}", "    // shown too", "    Don't `", "",
             "    // shown", "  </Box>", ");")
        same("const a = c ? <A b='`' /> : <>", "  // shown", "</>;")
        self.assertEqual(lean(L("const f = () =>", "  // a comment: no tag is open", "  <Box style={s.a} />;", "", "// gone",
                                "const g = <Box", "  // a comment, between a tag's attributes", "  a={`", "", "`}", "",
                                "  b=\"//\">", "  // shown", "  {/* a comment in code */}", "  {", "    // a comment in code",
                                "    c < d && <Text>{`e`}</Text>", "  }", "</Box>;", "", "const t = `", "", "`;"), jsx=True),
                         L("const f = () =>", "  <Box style={s.a} />;", "const g = <Box", "  a={`", "", "`}", "  b=\"//\">",
                           "  // shown", "  {/* a comment in code */}", "  {", "    c < d && <Text>{`e`}</Text>", "  }",
                           "</Box>;", "const t = `", "", "`;"))
        # (not a tag: a comparison, a type's arguments)
        self.assertEqual(lean(L("const a = b <c && d > e;", "", "const m = new Map<string, X>();", "// gone",
                                "const n = f<X>(a);", "// gone"), jsx=True),
                         L("const a = b <c && d > e;", "const m = new Map<string, X>();", "const n = f<X>(a);"))
        # (a .ts file has no JSX: `<T>(x) =>` there is a function of any type, and reading it as a tag would lose the file)
        self.assertEqual(lean(L("const f = <T>(x: T) => x;", "", "// gone")), L("const f = <T>(x: T) => x;"))
        odd = L("const f = <T,>(x: T) => x;", "", "// kept: the reading lost its way, so the text is left alone")
        self.assertEqual(lean(odd, jsx=True), odd)

    def test_comments_the_toolchain_reads_stay(self):
        self.same(L("#!/usr/bin/env node", '/// <reference path="./x.d.ts" />', "// @ts-expect-error: on purpose",
                    "const a: number = f();", "/*! a licence */", "// @ts-ignore", "g();"))

    def test_a_licence_or_change_notice_stays_with_its_whole_comment(self):
        # (GPL 3 section 5: the notices, and that we changed the work, go with every copy; the package is one)
        for words in ("Copyright (C) 2026 the Longshot contributors", "under the GNU General Public License, version 3",
                      "MIT licence, see LICENSE", "SPDX-License-Identifier: MIT", "Changed for Way 2 (2026-12-12): the rows"):
            with self.subTest(words=words):
                run = ("// Adapted from their window", "//", "// " + words, "  // and what it says next")
                self.assertEqual(lean(L("// ours", "", *run, "", "// ours too", "f();")), L(*run, "f();"))
                block = ("/* Adapted from their window", "", "   " + words, "   and more */")
                self.assertEqual(lean(L("/* ours */", *block, "// ours", "f();")), L(*block, "f();"))
        # (a notice's words broken over two lines; and a run read again says the same)
        run = ("// a table, changed", "// for Way 2: shorter")
        self.assertEqual(lean(L(*run, "f();")), L(*run, "f();"))
        self.assertEqual(lean(L("// ours", "// @ts-expect-error: on purpose", "// ours", "f();")),
                         L("// @ts-expect-error: on purpose", "f();"))

    def test_words_that_only_look_like_a_notice_over_a_line_of_code_are_none(self):
        text = L("// what it changed", "for (const a of b) f(a);")
        self.assertEqual(lean(text), L("for (const a of b) f(a);"))
        self.assertEqual(RB.notices(lean(text)), RB.notices(text))

    def test_the_notices_of_what_was_taken_from_longshot_stay(self):
        src = Path(__file__).resolve().parents[1] / "src"
        for name, first, last in (("tracker.tsx", "// The window's layout, styles, bars and counts are adapted from Longshot's",
                                   '// in the profile\'s storage under "tracker".'),
                                  ("trackview.ts", "// Adapted from Longshot's Progress window rules",
                                   "// check list's own (chests, gifts, shop, ...); no chapters.")):
            text = (src / name).read_text(encoding="utf-8")
            notice = text[text.index(first):text.index(last) + len(last)]
            for words in ("Copyright (C) 2026 the Longshot contributors", "Changed for Way 2 (2026-12-12)"):
                self.assertIn(words, notice, name)
            self.assertIn(notice, lean(text, jsx=name.endswith("x")), name)

    def test_again_changes_nothing_and_an_unfinished_text_is_left_alone(self):
        text = L("// a", "const t = `", "", "${ a /* b */ }", "`;", "", "/* c", "*/ d();")
        self.assertEqual(lean(lean(text)), lean(text))
        self.assertEqual((lean(""), lean("// only words\n\n/* for\nus */\n")), ("", ""))
        for odd in (L("// a", "", "const t = `", "", "never closed"), L("", "/* never closed", "", "x")):
            self.assertEqual(lean(odd), odd)

    def test_the_mods_own_sources_keep_their_code(self):
        # (release_build's reading of a script, comments passed over: the same tokens before and after, every source)
        root = Path(__file__).resolve().parents[2]
        files = [f for d in ("mod/src", "mod/test", "logic/src", "hints/src", "place/src", "pipeline/src", "streams", "rng")
                 for f in sorted((root / d).rglob("*.ts*")) if "port" not in f.relative_to(root / d).parts]
        self.assertGreater(len(files), 150)
        saved = total = 0
        for f in files:
            text = f.read_text(encoding="utf-8").replace("\r\n", "\n")
            out = lean(text, jsx=f.suffix == ".tsx")
            self.assertNotEqual(out, text, f)   # (none left alone as unfinished)
            self.assertEqual(RB._js_tokens(out), RB._js_tokens(text), f)
            self.assertEqual(RB.notices(out), RB.notices(text), f)
            self.assertEqual(lean(out, jsx=f.suffix == ".tsx"), out, f)
            self.assertFalse([x for x in out.split("\n")[:-1] if not x.strip() and "`" not in text], f)
            saved, total = saved + len(text) - len(out), total + len(text)
        self.assertGreater(saved, total // 10)   # (about a quarter of the sources is comments)


if __name__ == "__main__":
    unittest.main()
