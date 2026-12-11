"""Checks of the commit review bot (tools/review_commit.py), with no game and no Claude: python -I tools/test_review_commit.py

(2026-12-10: the review of 498f19ef said "the runner's tests: FAILED (0 s)" with nothing more, and the review of
8fd8ae4c none at all, "failed (3221225786)": the checks and claude.exe were ended from outside, each in a console of
its own. These keep what a failure printed, run a check ended that way once more, and try a failed review again.)"""
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import review_commit as rc  # noqa: E402

PY = [sys.executable, "-I", "-c"]


def test_a_failing_check_keeps_its_exit_code_stdout_and_stderr():
    c = rc.run("x", PY + ["import sys; print('out line'); print('err line', file=sys.stderr); sys.exit(3)"], None)
    assert not c.ok and c.rc == 3 and "out line" in c.stdout and "err line" in c.stderr, vars(c)
    text = "\n".join(rc.check_lines(c))
    assert "FAILED" in text and "exit code: 3" in text and "out line" in text and "err line" in text, text
    assert "stdout:" in text and "stderr:" in text and "```text" in text, text


def test_a_failing_check_with_nothing_printed_says_so():
    c = rc.Check("x", False, [], 0.1, 0xC000013A, "", "")
    text = "\n".join(rc.check_lines(c))
    assert "0xC000013A" in text and "ended from outside" in text, text
    assert "stdout: (empty)" in text and "stderr: (empty)" in text, text


def test_a_long_output_keeps_its_last_lines():
    c = rc.Check("x", False, [], 5, 1, "\n".join("line %d" % i for i in range(500)), "")
    text = "\n".join(rc.check_lines(c))
    assert "line 499" in text and "line 0\n" not in text and "last %d lines of 500" % rc.KEEP_LINES in text, text


def test_a_check_ended_at_once_with_no_output_is_run_again():
    tries = []

    def runner(name, cmd, cwd, timeout, env):
        tries.append(1)
        if len(tries) == 1:
            return rc.Check(name, False, [], 0.2, 0xC000013A, "", "")
        return rc.Check(name, True, ["ok - a"], 0.3, 0, "ok - a\n", "")

    c = rc.run_check("the runner's tests", ["x"], None, runner=runner)
    assert len(tries) == 2 and c.ok and c.first is not None, vars(c)
    text = "\n".join(rc.check_lines(c))
    assert "run twice" in text and "0xC000013A" in text and "passed" in text, text


def test_a_check_failing_twice_is_reported_with_both_tries():
    def runner(name, cmd, cwd, timeout, env):
        return rc.Check(name, False, [], 0.1, 0xC000013A, "", "")

    c = rc.run_check("t", ["x"], None, runner=runner)
    text = "\n".join(rc.check_lines(c))
    assert not c.ok and "failed too" in text and "the first try: exit code" in text, text


def test_a_real_failure_is_not_run_again():
    for first in (rc.Check("t", False, ["AssertionError"], 0.2, 1, "", "AssertionError\n"),   # (it said why)
                  rc.Check("t", False, [], 30.0, 1, "", "")):                                   # (it took a while)
        tries = []

        def runner(name, cmd, cwd, timeout, env, first=first):
            tries.append(1)
            return first

        c = rc.run_check("t", ["x"], None, runner=runner)
        assert len(tries) == 1 and c.first is None and not c.notes, vars(c)


def test_a_real_quick_empty_failure_is_run_twice():
    # (a real process: fails, silent, the first time; passes the second)
    with tempfile.TemporaryDirectory() as d:
        mark = os.path.join(d, "mark")
        code = ("import os, sys\nm = %r\nif not os.path.exists(m):\n    open(m, 'w').close()\n    os._exit(7)\n"
                "print('ok - second')" % mark)
        c = rc.run_check("t", PY + [code], d)
        assert c.ok and c.first is not None and c.first.rc == 7 and "ok - second" in c.stdout, vars(c)


def test_a_failed_review_is_tried_again():
    calls = []

    def call():
        calls.append(1)
        return (None, "it failed, exit code 3221225786 (0xC000013A)", True) if len(calls) == 1 else ("Verdict: OK", None, False)

    text, why = rc.ai_tries(call, wait=0)
    assert len(calls) == 2 and why is None and "Verdict: OK" in text and "tried twice" in text, (text, why)
    assert rc.verdict(text) == "OK"


def test_a_review_failing_twice_says_why():
    calls = []

    def call():
        calls.append(1)
        return None, "it failed, exit code %d" % len(calls), True

    text, why = rc.ai_tries(call, wait=0)
    assert text is None and len(calls) == 2 and "tried twice" in why and "exit code 1" in why and "exit code 2" in why, why


def test_a_review_that_timed_out_is_not_tried_again():
    calls = []

    def call():
        calls.append(1)
        return None, "it took over 20 minutes: stopped", False

    text, why = rc.ai_tries(call, wait=0)
    assert len(calls) == 1 and text is None and "20 minutes" in why


def test_the_report_and_index_say_why_there_is_no_review():
    with tempfile.TemporaryDirectory() as d:
        done = [rc.Check("the runner's tests", False, [], 0.1, 0xC000013A, "", "")]
        name = rc.write_report(d, "8fd8ae4c" + "0" * 32, "fix: x | y", ["a.py"], done, None,
                               "tried twice: it failed, exit code 3221225786 (0xC000013A: ended); then again")
        report = open(os.path.join(d, name), encoding="utf-8").read()
        index = open(os.path.join(d, "INDEX.md"), encoding="utf-8").read()
        assert "(none: tried twice" in report and "0xC000013A" in report, report
        row = index.splitlines()[-1]
        assert "none: tried twice" in row and "FAILED: the runner's tests" in row and row.count("|") == 7, row


def test_the_index_names_a_check_run_twice():
    with tempfile.TemporaryDirectory() as d:
        c = rc.Check("the runner's tests", True, ["ok"], 0.2, 0, "ok\n", "")
        c.first = rc.Check("the runner's tests", False, [], 0.1, 0xC000013A, "", "")
        rc.write_report(d, "f" * 40, "x", [], [c], "Verdict: OK", None)
        row = open(os.path.join(d, "INDEX.md"), encoding="utf-8").read().splitlines()[-1]
        assert "passed; run twice: the runner's tests" in row and "| OK |" in row, row


def test_code_words():
    assert "0xC000013A" in rc.code_words(3221225786) and "outside" in rc.code_words(3221225786)
    assert rc.code_words(1) == "1" and "did not finish" in rc.code_words(None)


def test_checks_and_the_review_get_no_console_window_of_their_own():
    # (the cause: a check started by a review with no console got a console window of its own, one that could be
    #  closed, and it then ended with 0xC000013A)
    if os.name != "nt":
        return
    assert rc.SPAWN_FLAGS & rc.CREATE_NO_WINDOW and not rc.SPAWN_FLAGS & 0x00000008, "the review: no DETACHED_PROCESS"
    assert rc.CHILD_FLAGS & rc.CREATE_NO_WINDOW
    probe = "import ctypes; print(ctypes.windll.kernel32.GetConsoleWindow())"
    # (the review as the hook starts it, and a check as the review starts it: neither has a window)
    here = os.path.dirname(os.path.abspath(__file__))
    p = subprocess.run(PY + ["import sys; sys.path.insert(0, %r)\nimport review_commit as rc\n"
                             "c = rc.run('t', [sys.executable, '-I', '-c', %r], None)\nprint(c.stdout.strip())" % (here, probe)],
                       capture_output=True, text=True, creationflags=rc.SPAWN_FLAGS)
    assert p.returncode == 0 and p.stdout.strip() == "0", (p.returncode, p.stdout, p.stderr)


def test_the_checks_list_runs_these_tests():
    assert any(c.name == "the review bot's tests" for c in checks_for(["longshot-mod/tools/review_commit.py"]))


def checks_for(files):
    was = rc.run_check
    rc.run_check = lambda name, cmd, cwd, timeout=900, env=None: rc.Check(name, True, [], 0)
    try:
        return rc.checks(files)
    finally:
        rc.run_check = was


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
