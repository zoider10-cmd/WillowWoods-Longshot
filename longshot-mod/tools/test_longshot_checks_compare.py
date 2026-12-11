"""Checks of tools/longshot_checks_compare.py with fake results, no Longshot run: python -I tools/test_longshot_checks_compare.py"""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import longshot_checks_compare as cc  # noqa: E402


def _fake():
    branch = {
        "tests/test_ok.py": ("pass", ""),
        "tests/test_broke.py": ("FAIL", "AssertionError: 1 != 2"),          # the change's
        "tests/test_new.py": ("TIMEOUT", "(stopped after 600 s)"),          # new on the branch, main has none
        "tests/test_image_reaper_threads.py": ("FAIL", "thread still alive"),  # flaky: passes alone the 2nd time
        "tests/test_windows_on_linux.py": ("FAIL", "needs Linux"),          # fails on main too
        "tests/test_fixed_here.py": ("pass", ""),
        "tests/test_skipped.py": ("skip", "no tool"),
    }
    main = {
        "tests/test_ok.py": ("pass", ""),
        "tests/test_broke.py": ("pass", ""),
        "tests/test_image_reaper_threads.py": ("pass", ""),
        "tests/test_windows_on_linux.py": ("TIMEOUT", ""),
        "tests/test_fixed_here.py": ("FAIL", "old bug"),
        "tests/test_skipped.py": ("skip", "no tool"),
    }
    return branch, main


def _rerunner(plan):
    asked = []

    def rerun(name):
        asked.append(name)
        return plan[name].pop(0)
    return rerun, asked


def test_sorting():
    branch, main = _fake()
    rerun, asked = _rerunner({"tests/test_broke.py": ["FAIL", "FAIL", "FAIL"],
                              "tests/test_new.py": ["TIMEOUT", "FAIL", "TIMEOUT"],
                              "tests/test_image_reaper_threads.py": ["FAIL", "pass", "FAIL"]})
    r = cc.compare(branch, main, rerun, reruns=3)
    assert [e["name"] for e in r["caused"]] == ["tests/test_broke.py", "tests/test_new.py"], r
    assert r["caused"][0]["reruns"] == ["FAIL"] * 3 and r["caused"][0]["detail"].startswith("AssertionError")
    assert [e["name"] for e in r["flaky"]] == ["tests/test_image_reaper_threads.py"]
    assert r["flaky"][0]["reruns"] == ["FAIL", "pass"], "the reruns stop at the first pass"
    assert [e["name"] for e in r["also_on_main"]] == ["tests/test_windows_on_linux.py"]
    assert "reruns" not in r["also_on_main"][0], "a failure on main too is not rerun"
    assert r["fixed"] == ["tests/test_fixed_here.py"]
    assert asked.count("tests/test_windows_on_linux.py") == 0 and asked.count("tests/test_broke.py") == 3


def test_no_reruns_means_caused():
    branch, main = _fake()
    r = cc.compare(branch, main, lambda n: 1 / 0, reruns=0)
    assert len(r["caused"]) == 3 and not r["flaky"], "with --reruns 0 every branch-only failure counts"


def test_main_failures_settled_before_use():
    # (main's test_control.py timed out once on a busy PC: cached as main's, it would hide a branch breaking it)
    branch, main = _fake()
    main["tests/test_broke.py"] = ("TIMEOUT", "timed out after 180 seconds")
    rerun, asked = _rerunner({"tests/test_broke.py": ["pass"],
                              "tests/test_windows_on_linux.py": ["FAIL", "FAIL", "FAIL"],
                              "tests/test_fixed_here.py": ["FAIL", "TIMEOUT", "FAIL"]})
    settled, flaky = cc.settle_main(main, rerun, reruns=3)
    assert [e["name"] for e in flaky] == ["tests/test_broke.py"] and flaky[0]["reruns"] == ["pass"], flaky
    assert settled["tests/test_broke.py"] == ("pass", "") and settled["tests/test_fixed_here.py"][0] == "FAIL"
    assert main["tests/test_broke.py"][0] == "TIMEOUT", "main's own results are left as they were"
    rerun2, _ = _rerunner({"tests/test_broke.py": ["FAIL"] * 3, "tests/test_new.py": ["FAIL"] * 3,
                           "tests/test_image_reaper_threads.py": ["pass"]})
    r = cc.compare(branch, settled, rerun2)
    assert "tests/test_broke.py" in [e["name"] for e in r["caused"]], "the branch's break is not hidden"
    s = cc.summary(dict(_report(), main_flaky=flaky))
    assert "Flaky on main" in s and "tests/test_broke.py" in s, s


def test_junit_read():
    xml = """<?xml version='1.0' encoding='utf-8'?>
<testsuites><testsuite name="run_all (windows)" tests="3" failures="1" skipped="1" time="1.0">
<testcase name="tests/a.py" classname="tests/a.py" time="0.1" file="tests/a.py" />
<testcase name="tests/b.py" classname="tests/b.py" time="0.2" file="tests/b.py"><failure message="TIMEOUT">building...
error: link failed: WaitOnAddress
more</failure></testcase>
<testcase name="tests/c.py" classname="tests/c.py" time="0.000"><skipped message="no gcc" /></testcase>
</testsuite></testsuites>"""
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "r.xml")
        with open(path, "w", encoding="utf-8") as f:
            f.write(xml)
        res = cc.read_junit(path)
    assert res == {"tests/a.py": ("pass", ""),
                   "tests/b.py": ("TIMEOUT", "error: link failed: WaitOnAddress"),
                   "tests/c.py": ("skip", "no gcc")}, res
    assert cc.counts(res) == {"passed": 1, "failed": 1, "skipped": 1}


def _report(**kw):
    branch, main = _fake()
    rerun, _ = _rerunner({"tests/test_broke.py": ["FAIL"] * 3, "tests/test_new.py": ["FAIL"] * 3,
                          "tests/test_image_reaper_threads.py": ["pass"]})
    r = {"version": 1, "branch": dict(path="fix", commit="b" * 40, log="b.log", **cc.counts(branch)),
         "main": dict(path="main", commit="m" * 40, log="m.log", cached=True, **cc.counts(main)),
         "merge_base": "a" * 40, "main_is_base": False, "error": None}
    r.update(cc.compare(branch, main, rerun))
    r.update(kw)
    r["verdict"] = cc.verdict(r)
    return r


def test_outputs():
    r = _report()
    assert r["verdict"] == "caused"
    s = cc.summary(r)
    assert "caused 2 failure" in s and "Flaky" in s and "from the cache" in s and "moved on" in s, s
    m = cc.markdown(r)
    assert "**2 failure(s) this change caused**" in m and "`tests/test_broke.py`" in m and "<details>" in m, m
    back = json.loads(json.dumps(r))
    assert set(back) >= {"version", "verdict", "branch", "main", "caused", "flaky", "also_on_main", "fixed", "error"}
    clean = _report(caused=[])
    assert clean["verdict"] == "clean" and "caused no failures" in cc.summary(clean)
    assert "nothing this change caused" in cc.markdown(clean)
    broken = _report(error="main's run gave no results")
    assert broken["verdict"] == "broken" and "Could not compare" in cc.summary(broken)


def test_detail_picks_the_telling_line():
    assert cc.first_detail("compiling\nok\nthread 'x' panicked at src/a.rs\nmore") == "thread 'x' panicked at src/a.rs"
    assert cc.first_detail("one\nlast line\n") == "last line"
    assert cc.first_detail(None) == ""
    tb = ("Traceback (most recent call last):\n  File \"t.py\", line 3, in <module>\n"
          "    raise TimeoutExpired(self.args, orig_timeout)\n"
          "subprocess.TimeoutExpired: Command 'x' timed out after 180 seconds\n")
    assert cc.first_detail(tb).startswith("subprocess.TimeoutExpired"), cc.first_detail(tb)


if __name__ == "__main__":
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            n += 1
    print("%d checks passed" % n)
