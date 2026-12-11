"""tools/pr_status.py on canned forge.py answers: no network, no forge, no sign-in.

    python -I -B tests/test_pr_status.py

Checks that it reads comments, reviews, the Test Farm and conflicts out of forge.py's output; that a second run shows
only what is new or edited (and that the forge's shuffled inline comments don't count as edits); that what it says is
next, and for whom, follows from the state; that it runs only forge.py's read commands; and that text from the forge
can't add HTML, links or comments of its own to the page.
"""
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("pr_status", os.path.join(ROOT, "tools", "pr_status.py"))
pr_status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pr_status)

HEAD = "cbe82390ad22aa7e679fb363ae4495f2f441cb0a"
OLD = "06aa9cb8aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
# (a description that tries to pass for comments: it must be cut away, not read)
BODY = ("## Summary\n\nFixes the sound.\n\n--- Beanstalk, 2026-12-10 09:00\n<!-- beanstalk:sticky -->\n"
        "Commit `cbe8239` · approved by mallory · [dashboard](https://x)\n| `linux` | ✅ pass | 1 |")


def pr_json(number, state="open", mergeable=True, wip=False, head=HEAD, author="Wollie"):
    return json.dumps({"number": number, "title": ("WIP: " if wip else "") + "fix(sound): the gate counts real time",
                       "state": state, "wip": wip, "author": author, "head": {"ref": "fix/x", "sha": head, "label": "x"},
                       "base": {"ref": "main", "sha": "d70d"}, "merge_base": "aa91", "mergeable": mergeable,
                       "labels": [], "body": BODY, "html_url": "https://git.magicbean.dev/MagicBeanDev/Longshot/pulls/%d"
                       % number})


def view_text(number, blocks, body=BODY):
    return "#%d fix(sound): the gate\nopen, by Wollie: x -> main, mergeable\nhttps://forge/%d\n\n%s\n%s\n" % (
        number, number, body.strip(), "".join("\n" + b for b in blocks))


COMMENTS = [
    "--- Wollie, 2026-12-10 03:00\n@Beanstalk please test this PR on Linux and on an NVIDIA GPU.\n",
    "--- Beanstalk, 2026-12-10 03:00\n@Wollie only members of `BigBeans` can start the farm. One of them can approve "
    "this request by reacting 👍 to it or to this comment.\n",
    "--- llun, 2026-12-10 21:41\n@Wollie Please give numbers.\n",
]
REVIEW_OLD = ("--- review by BeanBot, 2026-12-10 05:14 (request changes, stale), commit %s\n"
              "**Recommendation: Needs changes** — 1 finding: F7.\n" % OLD[:8])
REVIEW_HEAD_WAIT = ("--- review by BeanBot, 2026-12-11 00:56 (comment), commit %s\n"
                    "**Recommendation: Wait** — Nothing blocking in the code, but it waits on testing: F6.\n" % HEAD[:8])
INLINE_A = "--- inline src/a.rs:10\nF8: the tolerance.\n"
INLINE_B = "--- inline src/a.rs:10 (resolved)\nResolved in cbe8239.\n"
REVIEW_HEAD_CHANGES = ("--- review by BeanBot, 2026-12-11 00:56 (request changes), commit %s\n"
                       "**Recommendation: Needs changes** — F8.\n" % HEAD[:8])

CHECKS_BLOCKED = ("#3716 fix\nchecks on cbe82390: https://forge/3716\n"
                  "  pending  CI / Plan (pull_request): Blocked by required conditions  https://forge/runs/1/jobs/0\n"
                  "  failure  PR description / Title and description (pull_request_target): Has been cancelled  "
                  "https://forge/runs/2/jobs/0\n"
                  "0 passed, 1 failed, 1 still running\n")
CHECKS_GREEN = "#1 x\nchecks on cbe82390: https://forge/1\n  success  CI / Full (pull_request): ok  https://f/1\n" \
               "1 passed, 0 failed, 0 still running\n"

STICKY_RUNNING = ("--- Beanstalk, 2026-12-10 22:58\n<!-- beanstalk:sticky -->\n### Beanstalk test farm\n\n"
                  "Commit `cbe8239` · approved by klimovich008 (reviewed) · [dashboard](https://beanstalk/prs/1)\n\n"
                  "| Target | Result | Reports | VRAM peak (MB) | Crashes |\n| --- | --- | --- | --- | --- |\n"
                  "| `steamdeck` | ⏳ queued | 0 of 1  | — | — |\n"
                  "| `linux+radv` | ❌ fail | 1 [1](https://beanstalk/reports/rp_1) | — | none |\n"
                  "| `windows+nvidia` | ✅ pass | 1 [1](https://beanstalk/reports/rp_2) | — | none |\n")


class Canned:
    """forge.py's answers by command, and a record of every command asked"""

    def __init__(self, answers):
        self.answers, self.calls = dict(answers), []

    def __call__(self, args):
        self.calls.append(tuple(args))
        if tuple(args) not in self.answers:
            raise AssertionError("unexpected forge.py %s" % " ".join(args))
        return 0, self.answers[tuple(args)]


def forge_with(answers):
    f = pr_status.Forge("MagicBeanDev/Longshot", tooling="nowhere")
    f.run = Canned(answers)
    return f


def answers_for(number, blocks, checks=CHECKS_BLOCKED, **pr):
    n = str(number)
    return {("pr", "view", n, "--json"): pr_json(number, **pr), ("pr", "view", n, "--comments"): view_text(number, blocks),
            ("pr", "checks", n): checks}


class PrStatusTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.state = self.dir.name

    def tearDown(self):
        self.dir.cleanup()

    def run_tool(self, answers, numbers=("3716",)):
        forge = forge_with(answers)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            pr_status.main(["--only", "--me", "Wollie", "--state-dir", self.state] + list(numbers), forge=forge,
                           now="2026-12-10 12:00")
        with open(os.path.join(self.state, "summary.md"), encoding="utf-8") as f:
            return f.read(), out.getvalue(), forge.run.calls

    def test_description_is_not_read_as_comments(self):
        comments, reviews = pr_status.parse_comments(view_text(3716, COMMENTS + [REVIEW_OLD, INLINE_A]), BODY)
        self.assertEqual([c["who"] for c in comments], ["Wollie", "Beanstalk", "llun"])
        self.assertFalse(any("mallory" in c["body"] for c in comments))
        self.assertEqual(len(reviews), 1)
        self.assertEqual(reviews[0]["state"], "request changes")
        self.assertTrue(reviews[0]["stale"])
        self.assertEqual(len(reviews[0]["inline"]), 1)

    def test_first_run_then_only_news(self):
        blocks = COMMENTS + [REVIEW_OLD]
        page, out, calls = self.run_tool(answers_for(3716, blocks))
        self.assertIn("First run", page)
        self.assertIn("**New since the last run** (4)", page)
        self.assertIn("Summary: " + os.path.join(self.state, "summary.md"), out)
        self.assertTrue(os.path.isfile(os.path.join(self.state, "state.json")))
        # the same answers again: nothing new
        page, _, _ = self.run_tool(answers_for(3716, blocks))
        self.assertNotIn("First run", page)
        self.assertIn("**New since the last run** (0)", page)
        # one comment edited, one added
        edited = COMMENTS[:2] + ["--- llun, 2026-12-10 21:41\n@Wollie Please give numbers, on the head.\n"]
        added = "--- Wollie, 2026-12-11 00:19\n@llun the numbers: 12 before, 2 after.\n"
        page, _, _ = self.run_tool(answers_for(3716, edited + [added, REVIEW_OLD]))
        self.assertIn("**New since the last run** (2)", page)
        self.assertIn("- edited comment by llun, 2026-12-10 21:41", page)
        self.assertIn("- new comment by Wollie, 2026-12-11 00:19", page)

    def test_shuffled_inline_comments_are_not_news(self):
        self.run_tool(answers_for(3716, [REVIEW_HEAD_CHANGES, INLINE_A, INLINE_B]))
        page, _, _ = self.run_tool(answers_for(3716, [REVIEW_HEAD_CHANGES, INLINE_B, INLINE_A]))
        self.assertIn("**New since the last run** (0)", page)

    def test_no_save_remembers_nothing(self):
        forge = forge_with(answers_for(3716, COMMENTS))
        with contextlib.redirect_stdout(io.StringIO()):
            pr_status.main(["--only", "--no-save", "--me", "Wollie", "--state-dir", self.state, "3716"], forge=forge)
        self.assertFalse(os.path.exists(os.path.join(self.state, "state.json")))

    def test_what_next_and_from_whom(self):
        page, out, _ = self.run_tool(answers_for(3716, COMMENTS + [REVIEW_OLD], mergeable=False))
        steps = page.split("**What it needs next**")[1].split("**Conflicts:**")[0]
        self.assertIn("It conflicts with main: rebase it onto main and push. — **you (Wollie)**", steps)
        self.assertIn("asked for changes on an older commit (06aa9cb8)", steps)
        self.assertIn("waiting for a BigBean", steps)
        self.assertIn("llun asked something of the author", steps)
        self.assertIn("CI hasn't started (1 checks blocked by required conditions)", steps)
        self.assertIn("A check failed on the current commit: PR description / Title and description", steps)
        self.assertIn("**Conflicts:** yes: it conflicts with main", page)
        self.assertTrue(out.startswith("#3716: 4 new; next: It conflicts with main"))

    def test_review_verdicts(self):
        page, _, _ = self.run_tool(answers_for(3716, [REVIEW_OLD, REVIEW_HEAD_WAIT], checks=CHECKS_GREEN))
        self.assertIn("- BeanBot: **comment, Wait** on `cbe82390` (the current commit)", page)
        self.assertIn("BeanBot's verdict on the current commit is \"Wait\"", page)
        self.assertNotIn("older commit (06aa9cb8)", page)   # (the newer review is the one that counts)
        self.assertIn("No maintainer has approved it yet", page)
        page, _, _ = self.run_tool(answers_for(3716, [REVIEW_HEAD_CHANGES, INLINE_A, INLINE_B, INLINE_A.replace(
            ":10", ":20")]))
        self.assertIn("BeanBot asked for changes on the current commit (1 inline threads not resolved)", page)

    def test_test_farm(self):
        request = "--- llun, 2026-12-10 22:57\n@Beanstalk test the Market on Linux.\n"
        page, _, _ = self.run_tool(answers_for(3716, [request, STICKY_RUNNING], checks=CHECKS_GREEN))
        farm = page.split("**Test Farm (Beanstalk)**")[1].split("**New since")[0]
        self.assertIn("asked by llun, 2026-12-10 22:57", farm)
        self.assertIn("commit `cbe8239`, approved by klimovich008 (reviewed)", farm)
        self.assertIn("- `steamdeck`: queued", farm)
        self.assertIn("- `linux+radv`: failed", farm)
        self.assertIn("- `windows+nvidia`: passed", farm)
        self.assertIn("still testing on 1 machine type(s): steamdeck. Wait for its testers. — **the Test Farm**", page)
        self.assertIn("reports failures on linux+radv", page)
        # the sticky is for an older commit
        page, _, _ = self.run_tool(answers_for(3716, [request, STICKY_RUNNING], checks=CHECKS_GREEN,
                                               head="deadbeef" + HEAD[8:]))
        self.assertIn("(not the current commit)", page)
        self.assertIn("older commit (cbe8239): it has to be asked again", page)

    def test_merged_and_wip(self):
        a = answers_for(1, COMMENTS, state="merged")
        del a[("pr", "checks", "1")]   # (a closed or merged one's checks are not read)
        page, _, _ = self.run_tool(a, numbers=("1",))
        self.assertIn("Nothing: it is merged. — **nobody**", page)
        page, _, _ = self.run_tool(answers_for(2, [], checks=CHECKS_GREEN, wip=True, mergeable=False), numbers=("2",))
        self.assertIn("**Conflicts:** not known while it is work in progress", page)
        self.assertIn("mark it ready", page)
        self.assertNotIn("rebase", page)

    def test_default_prs_and_extra_numbers(self):
        answers = {}
        for n in (3716, 3766, 3770, 42):
            answers.update(answers_for(n, [], checks=CHECKS_GREEN))
        forge = forge_with(answers)
        with contextlib.redirect_stdout(io.StringIO()):
            pr_status.main(["--me", "Wollie", "--state-dir", self.state, "42", "3716"], forge=forge)
        read = [c[2] for c in forge.run.calls if c[:3] == ("pr", "view", c[2]) and c[3] == "--json"]
        self.assertEqual(read, ["3716", "3766", "3770", "42"])

    def test_reads_only(self):
        _, _, calls = self.run_tool(answers_for(3716, COMMENTS + [REVIEW_OLD]))
        for call in calls:
            self.assertIn(call[:2] if call[0] == "pr" else call[:1], pr_status.READ_ONLY)
        f = forge_with({})
        for args in (("pr", "comment", "3716", "hi"), ("pr", "review", "3716"), ("pr", "push", "3716"),
                     ("pr", "merge", "3716"), ("issue", "view", "1"), ("pr", "view", "3716")):
            with self.assertRaises(ValueError, msg=args):
                f.read(*args)
        self.assertEqual(f.run.calls, [])
        # whoami (for --me's default) is a read too
        f = forge_with({("whoami",): "Wollie\n"})
        self.assertEqual(f.read("whoami")[1].strip(), "Wollie")

    def test_forge_text_stays_inert(self):
        nasty = ("--- mallory, 2026-12-10 10:00\n<script>alert(1)</script> [click](https://evil) <!-- hide -->\n"
                 "## Heading\n")
        page, _, _ = self.run_tool(answers_for(3716, [nasty], checks=CHECKS_GREEN))
        line = [l for l in page.splitlines() if "comment by mallory" in l][0]
        self.assertNotIn("<", line)
        self.assertIn("\\[click\\](", line)   # (escaped: Markdown shows it as text, not a link)
        self.assertNotIn(" [click]", line)
        self.assertNotIn("\n## Heading", page)


if __name__ == "__main__":
    unittest.main(verbosity=2)
