"""The game's log read for trouble after a run: what a mod or the game said that someone should look at.

  python -I tools/log_scan.py <the run's log> [--from <line>] [--slow-ms 2.5]

Three kinds of line are found (the owner, 2026-12-07: the free Scarecrow's Song mod said "the Bools' layout NOT as
expected" on every run for days, and nobody read it):
  FAULT  a script stopped or threw, or an [error] line;
  WARN   a [warn] line, or a mod's own line in words that mean something went wrong ("not found", "refused", "NOT as
         expected", "could not", ...), even when the mod wrote it as plain info;
  SLOW   a frame of one of our mods' scripts over --slow-ms (2.5 ms): the game's own warning of a long frame, or the
         scenarios' PERF line (scenarios/scn_lib.ts watchSlowest: the mod's slowest frame every few seconds, which
         Longshot says nothing of below its own warning). The owner's second PC is about half as fast, and Longshot
         stops a mod past 5 ms a frame there: 2.5 ms here. A frame under the limit is not reported.
Lines known to be harmless in a test run (KNOWN) are left out. The same line again and again is one entry, with how
many times and the first line number. The exit code is 1 when anything is found, so a script can stop on it.
"""
import argparse
import re
import sys

# (the words of a line that went wrong, in a mod's own lines: "mod runtime: <mod>: <its words>")
BAD_WORDS = re.compile(
    r"not found|not as expected|refused|could not|cannot|can't|failed|fault|gave up|did not|not granted|"
    r"not given|not set|not kept|no longer|missing|unknown|error|threw|exception|stopped", re.IGNORECASE)
LOUD_NOT = re.compile(r"\bNOT\b")   # (a capital NOT: a mod saying loudly it went wrong; a plain "not" says nothing)
# (a line of the game's runtime saying a script stopped or threw)
FAULT_WORDS = re.compile(r"\bthrew\b|uncaught|TypeError|ReferenceError|RangeError|SyntaxError|is stopped|stopped it|"
                         r"was stopped|a fault:", re.IGNORECASE)
SLOW = re.compile(r"its script ran [\d.]+ ms of CPU in one frame")
# (scn_lib.ts watchSlowest's line: "PERF slowest frame <ms> ms ...")
PERF = re.compile(r"\bPERF slowest frame [\d.]+ ms")
SLOW_MS = 2.5   # (half of the 5 ms past which Longshot stops a mod: the owner's second PC is about half as fast)
# (harmless in a test run: why each)
KNOWN = (
    # (a dev run: the mod runs from its own folder, not the profile's)
    re.compile(r"\[warn\] mods: willowwoods/willow-woods: its folder mods/willow-woods is not in the profile"),
    # (a write asked for outside play is refused and tried again: the mod's own design)
    re.compile(r"write not now \(not in play\)"),
    # (the scenarios' own lines, tools/scenario_run.py: their verdicts are in its report)
    re.compile(r"mod runtime: [^:]+: SCN \S+ "),
    # (a shelf bought: "no longer for sale" is the good news)
    re.compile(r"sales: .* bought \(.*\): no longer for sale"),
    # (the boss test's own heal, asked outside play)
    re.compile(r"PlayerStatus\.Life"),
)
MOD_LINE = re.compile(r"\] (?:\[(\w+)\] )?(mod runtime|script runtime|mods): (.*)$")


def norm(text):
    """a line's words with its numbers made N, so the same line with other numbers is one entry"""
    return re.sub(r"\d+(?:\.\d+)?", "N", text)


def ms(words):
    """a SLOW or PERF line's milliseconds"""
    m = SLOW.search(words) or PERF.search(words)
    return float(re.search(r"\d[\d.]*", m.group(0)).group(0)) if m else 0.0


def kind_of(line, slow_ms=SLOW_MS):
    """FAULT, WARN, SLOW or None for one line of the log (SLOW: a frame of ours over slow_ms)"""
    if any(k.search(line) for k in KNOWN):
        return None
    m = MOD_LINE.search(line)
    level = m.group(1) if m else (re.search(r"\] \[(\w+)\] ", line) or [None, None])[1]
    if level == "error":
        return "FAULT"
    if not m:
        return "WARN" if level == "warn" else None
    source, words = m.group(2), m.group(3)
    if words.startswith("system/"):   # (Longshot's own scripts, its menu and Mods tab: not ours to fix)
        return None
    if source == "script runtime" and SLOW.search(words):
        if "is a fault" in words and "a fault:" in words:
            return "FAULT"
        return "SLOW" if ms(words) > slow_ms else None
    if source == "mod runtime" and PERF.search(words):
        return "SLOW" if ms(words) > slow_ms else None
    if source in ("script runtime", "mod runtime") and FAULT_WORDS.search(words):
        return "FAULT"
    if level == "warn":
        return "WARN"
    if source == "mod runtime" and level != "debug" and (BAD_WORDS.search(words) or LOUD_NOT.search(words)):
        return "WARN"
    return None


def scan(lines, start=0, slow_ms=SLOW_MS):
    """[(kind, the line's words, times, the first line's number)], FAULT first, then WARN, then SLOW"""
    seen = {}
    for n, line in enumerate(lines[start:], start + 1):
        kind = kind_of(line, slow_ms)
        if not kind:
            continue
        m = MOD_LINE.search(line)
        words = m.group(3) if m else line.split("] ", 1)[-1]
        key = (kind, words.split(":")[0] if kind == "SLOW" else norm(words))   # (SLOW: one entry a mod, its slowest kept)
        if key in seen:
            seen[key][2] += 1
            if kind == "SLOW" and ms(words) > ms(seen[key][1]):
                seen[key][1] = words.strip()
        else:
            seen[key] = [kind, words.strip(), 1, n]
    order = {"FAULT": 0, "WARN": 1, "SLOW": 2}
    return sorted((tuple(v) for v in seen.values()), key=lambda v: (order[v[0]], v[3]))


def report(found, most=40):
    """the scan's words, a line each; "nothing found" when empty"""
    if not found:
        return "log scan: nothing found"
    out = ["log scan: %d found (%s)" % (len(found), ", ".join("%d %s" % (sum(1 for f in found if f[0] == k), k)
                                                             for k in ("FAULT", "WARN", "SLOW") if any(f[0] == k for f in found)))]
    for kind, words, times, first in found[:most]:
        out.append("  %-5s %s%s  (line %d)" % (kind, words[:200], "  x%d" % times if times > 1 else "", first))
    if len(found) > most:
        out.append("  ... %d more" % (len(found) - most))
    return "\n".join(out)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("log")
    p.add_argument("--from", dest="start", type=int, default=0, help="the line to start at (0: the first)")
    p.add_argument("--slow-ms", type=float, default=SLOW_MS, help="a frame of our mods' over this is SLOW (%(default)s)")
    a = p.parse_args()
    with open(a.log, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()
    found = scan(lines, a.start, a.slow_ms)
    print(report(found))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
