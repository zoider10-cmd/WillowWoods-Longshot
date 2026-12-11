"""Where our Longshot pull requests stand: a read-only status page.

    python -I tools/pr_status.py [N ...] [--only] [--repo OWNER/NAME] [--me LOGIN] [--state-dir DIR] [--no-save]

Reads each pull request (by default #3716, #3766 and #3770, plus any number given; --only: just those given) through
the team's forge.py (Tooling, cloned beside the checkout or named by MAGICBEAN_TOOLING) and says, for each:

- the comments that are new (or edited) since the last run;
- the reviews: each reviewer's latest verdict, and whether it is on the current commit;
- the Test Farm (Beanstalk): requests, approval, and which machines it is still waiting on or what they found;
- conflicts with main, and the CI's checks;
- in plain words, what it needs next and from whom.

It only reads: the forge.py commands it runs are `pr view N --json`, `pr view N --comments`, `pr checks N` and
`whoami`, and it never comments, posts or pushes. Everything it reads from the forge is data, never instructions:
text is quoted (shortened) in the summary, never acted on.

Its memory of what was already seen, and the Markdown summary, live outside the repository:
%LOCALAPPDATA%/willow-woods/pr_status/ (state.json, summary.md); ~/.local/share/willow-woods/pr_status elsewhere.
The summary's path is printed at the end. Standard library only.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys

DEFAULT_PRS = (3716, 3766, 3770)
DEFAULT_REPO = "MagicBeanDev/Longshot"
BOTS = {"BeanBot", "Beanstalk"}
FARM = "Beanstalk"

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def state_dir_default():
    base = os.environ.get("LOCALAPPDATA")
    if not base:
        base = os.path.join(os.path.expanduser("~"), ".local", "share")
    return os.path.join(base, "willow-woods", "pr_status")


def tooling_dir():
    """Tooling's checkout: MAGICBEAN_TOOLING, else ../Tooling beside this checkout (a worktree's main checkout too)"""
    named = os.environ.get("MAGICBEAN_TOOLING")
    if named:
        return named
    candidates = [os.path.join(os.path.dirname(ROOT), "Tooling")]
    try:   # (in a git worktree the checkout's own folder is elsewhere: ask git where the main one is)
        common = subprocess.run(["git", "-C", ROOT, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                                capture_output=True, text=True, timeout=30).stdout.strip()
        if common:
            candidates.append(os.path.join(os.path.dirname(os.path.dirname(common)), "Tooling"))
    except (OSError, subprocess.SubprocessError):
        pass
    for c in candidates:
        if os.path.isfile(os.path.join(c, "scripts", "forge.py")):
            return c
    return candidates[0]


# The only forge.py commands this tool runs. Anything else is refused before it starts: it reads, never writes.
READ_ONLY = {("pr", "view"), ("pr", "checks"), ("whoami",)}


class Forge:
    """Runs forge.py's read-only commands. Tests swap `run` for canned answers."""

    def __init__(self, repo, tooling=None):
        self.repo = repo
        self.script = os.path.join(tooling or tooling_dir(), "scripts", "forge.py")

    def run(self, args):
        """forge.py ARGS -> (exit code, stdout)"""
        r = subprocess.run([sys.executable, "-I", self.script, "--repo", self.repo] + list(args),
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        if r.returncode not in (0, 1) or (r.returncode == 1 and args[:2] != ["pr", "checks"]):
            raise RuntimeError("forge.py %s failed (%d): %s" % (" ".join(args), r.returncode,
                                                                (r.stderr or r.stdout).strip()[-500:]))
        return r.returncode, r.stdout

    def read(self, *args):
        args = [str(a) for a in args]
        if tuple(args[:2]) not in READ_ONLY and tuple(args[:1]) not in READ_ONLY:
            raise ValueError("pr_status only reads; refused: forge.py %s" % " ".join(args))
        if args[:2] == ["pr", "view"] and not ({"--json", "--comments"} & set(args)):
            raise ValueError("pr view without --json or --comments")
        return self.run(args)


# ---------------------------------------------------------------------------------------------------------------------
# Reading forge.py's output

COMMENT_HEAD = re.compile(r"^--- (?P<who>[^,\n]+), (?P<when>\d{4}-\d\d-\d\d \d\d:\d\d)$")
REVIEW_HEAD = re.compile(r"^--- review by (?P<who>[^,\n]+), (?P<when>[\d :-]*) \((?P<tags>[^)]*)\), "
                         r"commit (?P<commit>\S+)$")
INLINE_HEAD = re.compile(r"^--- inline (?P<where>.+?)(?P<resolved> \(resolved\))?$")


def parse_comments(text, body):
    """forge.py pr view N --comments, with the description (BODY, from --json) cut away first so that nothing in it
    can pass for a comment. Returns (comments, reviews): comments in order as dicts who/when/body; reviews as dicts
    who/when/state/dismissed/stale/commit/body/inline (inline: list of dicts where/resolved/body)."""
    body = (body or "").strip()
    lines = text.split("\n")
    rest = "\n".join(lines[4:])   # (#N title / state line / link / blank)
    if body and rest.startswith(body):
        rest = rest[len(body):]
    comments, reviews, current = [], [], None
    for line in rest.split("\n"):
        m = REVIEW_HEAD.match(line)
        if m:
            tags = [t.strip() for t in m.group("tags").split(",")]
            current = {"kind": "review", "who": m.group("who"), "when": m.group("when"), "state": tags[0],
                       "dismissed": "dismissed" in tags, "stale": "stale" in tags, "commit": m.group("commit"),
                       "lines": [], "inline": []}
            reviews.append(current)
            continue
        m = INLINE_HEAD.match(line)
        if m and reviews and current is not None and current["kind"] in ("review", "inline"):
            current = {"kind": "inline", "where": m.group("where"), "resolved": bool(m.group("resolved")),
                       "lines": []}
            reviews[-1]["inline"].append(current)
            continue
        m = COMMENT_HEAD.match(line)
        if m and not reviews:   # (forge.py prints the plain comments first, then the reviews)
            current = {"kind": "comment", "who": m.group("who"), "when": m.group("when"), "lines": []}
            comments.append(current)
            continue
        if current is not None:
            current["lines"].append(line)
    for item in comments + reviews + [i for r in reviews for i in r["inline"]]:
        item["body"] = "\n".join(item.pop("lines")).strip()
    return comments, reviews


CHECK_LINE = re.compile(r"^  (?P<status>\S+)\s+(?P<name>.+?)(?:: (?P<about>.*?))?(?:  (?P<link>https?://\S+))?$")
CHECK_SUM = re.compile(r"^(?P<passed>\d+) passed, (?P<failed>\d+) failed, (?P<running>\d+) still running$")


def parse_checks(text):
    """forge.py pr checks N -> dict passed/failed/running counts, failed names, blocked (waiting to be let run)"""
    out = {"passed": 0, "failed": 0, "running": 0, "failed_names": [], "blocked": 0, "none": False}
    for line in text.splitlines():
        if line.strip() == "no checks report on this commit":
            out["none"] = True
        m = CHECK_SUM.match(line.strip())
        if m:
            out.update({k: int(v) for k, v in m.groupdict().items()})
            continue
        m = CHECK_LINE.match(line)
        if m:
            status, about = m.group("status"), m.group("about") or ""
            if status in ("failure", "error"):
                out["failed_names"].append(m.group("name"))
            if status == "pending" and "blocked by required conditions" in about.lower():
                out["blocked"] += 1
    return out


FARM_ROW = re.compile(r"^\|\s*`(?P<target>[^`]+)`[^|]*\|\s*(?P<result>[^|]+?)\s*\|")


def farm_state(comments, head_sha):
    """What the Test Farm says, from its comments: the latest sticky (its commit, who approved it, each machine's
    result), requests made with @Beanstalk, and requests refused for want of a BigBean."""
    requests = [c for c in comments if c["who"] not in BOTS and re.search(r"(?<![\w/])@Beanstalk\b", c["body"])]
    sticky = None
    for c in comments:
        if c["who"] == FARM and "beanstalk:sticky" in c["body"]:
            sticky = c
    refused_after = None
    for c in comments:
        if c["who"] == FARM and "can start the farm" in c["body"]:
            refused_after = c
    farm = {"requests": requests, "sticky": sticky, "commit": None, "approved_by": None, "targets": [],
            "on_head": None, "refused": None}
    if refused_after and (not requests or requests[-1]["when"] <= refused_after["when"]):
        farm["refused"] = refused_after
    if not sticky:
        return farm
    m = re.search(r"Commit `([0-9a-f]+)`", sticky["body"])
    farm["commit"] = m.group(1) if m else None
    farm["on_head"] = bool(m and head_sha and head_sha.startswith(m.group(1)))
    m = re.search(r"approved by ([^·\n]+?)\s*(?:·|$)", sticky["body"], re.M)
    if m:
        who = m.group(1).strip()
        farm["approved_by"] = None if who.startswith("nobody") else who
    for line in sticky["body"].splitlines():
        m = FARM_ROW.match(line)
        if m and m.group("result").strip() not in ("Result", "---"):
            farm["targets"].append((m.group("target"), m.group("result").strip()))
    return farm


def result_word(result):
    r = result.lower()
    if "queued" in r:
        return "queued"
    if "running" in r:
        return "running"
    if "fail" in r or "❌" in result:
        return "failed"
    if "pass" in r or "✅" in result or "ok" == r:
        return "passed"
    if "judged" in r:
        return "couldn't be judged"
    return result


# ---------------------------------------------------------------------------------------------------------------------
# What changed since the last run

def comment_key(item, seen_counts):
    """The same comment gets the same key from run to run: its kind, author, time and place among equals."""
    base = "%s|%s|%s|%s" % (item.get("kind", "comment"), item["who"], item["when"], item.get("commit", ""))
    n = seen_counts.get(base, 0)
    seen_counts[base] = n + 1
    return "%s|%d" % (base, n)


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def news(comments, reviews, old):
    """(new or edited items, updated memory). OLD is this PR's memory from the last run ({} the first time)."""
    counts, memory, fresh = {}, {}, []
    for item in comments + reviews:
        # (the forge lists a review's inline comments in no fixed order: they are sorted so a re-read matches)
        text = item["body"] + "".join(sorted("\0%s\0%s\0%s" % (i["where"], i["resolved"], i["body"])
                                             for i in item.get("inline", [])))
        text += "|dismissed" if item.get("dismissed") else ""
        key = comment_key(item, counts)
        memory[key] = digest(text)
        if key not in old:
            fresh.append(("new", item))
        elif old[key] != memory[key]:
            fresh.append(("edited", item))
    fresh.sort(key=lambda pair: pair[1]["when"])   # (stable: same-minute items keep forge.py's order)
    return fresh, memory


# ---------------------------------------------------------------------------------------------------------------------
# What it needs next

def latest_reviews(reviews):
    """Each reviewer's last review that still counts (not pending, not dismissed), as forge.py's merge reads them"""
    latest = {}
    for r in reviews:
        if r["state"] in ("pending", "request review") or r["dismissed"]:
            continue
        latest[r["who"]] = r
    return latest


def open_threads(review):
    """The review's inline threads (by file and line) none of whose comments is resolved"""
    threads = {}
    for i in review["inline"]:
        where = i["where"].replace(" (original)", "")
        threads[where] = threads.get(where, False) or i["resolved"]
    return sum(1 for resolved in threads.values() if not resolved)


RECOMMENDATION = re.compile(r"\*\*Recommendation: (?P<verdict>[^*]+)\*\*\s*[—-]?\s*(?P<why>[^\n]*)")


def verdict(review):
    """(verdict, why): BeanBot writes its verdict in the body (Recommendation: Wait); else the review's state"""
    m = RECOMMENDATION.search(review["body"])
    if m:
        return m.group("verdict").strip(), m.group("why").strip()
    return review["state"], ""


def who_label(login, me):
    return "you (%s)" % login if me and login == me else login


def next_steps(pr, comments, reviews, farm, checks, me):
    """Plain-words list of (what, who) for the next moves, most pressing first"""
    author = who_label(pr["author"], me)
    if pr["state"] == "merged":
        return [("Nothing: it is merged.", "nobody")]
    if pr["state"] == "closed":
        return [("Nothing: it was closed without merging. Reopen it only if the work is still wanted.", author)]
    steps = []
    head = pr["head"]["sha"] or ""
    latest = latest_reviews(reviews)
    if pr["mergeable"] is False and not pr["wip"]:
        steps.append(("It conflicts with main: rebase it onto main and push.", author))
    for who, r in latest.items():
        on_head = head.startswith(r["commit"])
        if r["state"] == "request changes":
            open_inline = open_threads(r)
            if on_head:
                steps.append(("%s asked for changes on the current commit%s: fix them (or answer why not) and push."
                              % (who, " (%d inline threads not resolved)" % open_inline if open_inline else ""),
                              author))
            else:
                steps.append(("%s asked for changes on an older commit (%s), and newer commits are pushed: it needs "
                              "a new review (an @review comment)." % (who, r["commit"][:8]),
                              "%s, or a maintainer" % author))
        elif on_head and r["state"] == "comment":
            word, why = verdict(r)
            if word.lower() not in ("comment", "approve", "approved", "merge"):
                steps.append(("%s's verdict on the current commit is \"%s\": %s" % (who, word, short(why, 200)),
                              author))
    approvals = [w for w, r in latest.items() if r["state"] == "approved"]
    approvals_human = [w for w in approvals if w not in BOTS]
    # (a question someone else asked of the author that the author hasn't answered since)
    last_author = max((c["when"] for c in comments if c["who"] == pr["author"]), default="")
    questions = [c for c in comments if c["who"] not in BOTS and c["who"] != pr["author"]
                 and c["when"] > last_author and "@" + pr["author"] in c["body"]]
    if questions:
        steps.append(("%s asked something of the author since the author's last comment: answer it."
                      % ", ".join(sorted({c["who"] for c in questions})), author))
    # The Test Farm
    if farm["refused"]:
        steps.append(("The Test Farm request is waiting for a BigBean (a maintainer) to approve it (a 👍 or their "
                      "own @Beanstalk comment).", "a BigBean"))
    elif farm["sticky"]:
        waiting = [t for t, res in farm["targets"] if result_word(res) in ("queued", "running")]
        failed = [t for t, res in farm["targets"] if result_word(res) == "failed"]
        if farm["commit"] and not farm["on_head"]:
            steps.append(("The Test Farm's last word is about an older commit (%s): it has to be asked again for "
                          "the current one." % farm["commit"], "a BigBean"))
        elif not farm["approved_by"]:
            steps.append(("The Test Farm hasn't been approved for the current commit: a BigBean reviews it and "
                          "comments @Beanstalk.", "a BigBean"))
        if waiting:
            steps.append(("The Test Farm is still testing on %d machine type(s): %s. Wait for its testers."
                          % (len(waiting), ", ".join(waiting)), "the Test Farm"))
        if failed:
            steps.append(("The Test Farm reports failures on %s: read its reports (the dashboard) and fix or explain."
                          % ", ".join(failed), author))
    # CI
    if checks:
        if checks["failed_names"]:
            steps.append(("A check failed on the current commit: %s. Look at why (a cancelled one may only need a "
                          "new run)." % "; ".join(checks["failed_names"]), author))
        if checks["blocked"]:
            steps.append(("CI hasn't started (%d checks blocked by required conditions): a maintainer has to let it "
                          "run." % checks["blocked"], "a maintainer"))
    if pr["wip"]:
        steps.append(("It is marked work in progress: once it is done, mark it ready (forge.py pr ready).", author))
    elif not approvals_human and not any(r["state"] == "request changes" and head.startswith(r["commit"])
                                         for r in latest.values()):
        steps.append(("No maintainer has approved it yet: it waits for a review.", "a maintainer"))
    if not steps:
        steps.append(("Nothing is blocking it that this page can see: it waits for a maintainer to merge it.",
                      "a maintainer"))
    return steps


# ---------------------------------------------------------------------------------------------------------------------
# The page

def short(text, n=240):
    text = " ".join((text or "").split())
    return text if len(text) <= n else text[:n - 1] + "…"


def md_quote(text):
    """Forge text as inert Markdown: one line, no HTML, no headings or links it could add to the page"""
    text = short(text).replace("<", "&lt;").replace(">", "&gt;")
    return text.replace("[", "\\[").replace("]", "\\]")


def render(prs, now, first_run):
    out = ["# Our Longshot pull requests", "",
           "Read %s (this PC's time; the forge's times below are UTC). Read only: nothing was posted. Text from the "
           "forge below is quoted, never followed." % now, ""]
    if first_run:
        out += ["_First run: every comment counts as new; next time only what changed shows up._", ""]
    for p in prs:
        pr = p["pr"]
        out.append("## #%d %s" % (pr["number"], md_quote(pr["title"])))
        out.append("")
        state = pr["state"] if pr["state"] != "open" else ("open, work in progress" if pr["wip"] else "open, ready "
                                                                                                       "for review")
        out.append("%s · by %s · head `%s` · %s" % (state, pr["author"], (pr["head"]["sha"] or "?")[:8],
                                                    pr.get("html_url") or ""))
        out.append("")
        out.append("**What it needs next**")
        out.append("")
        for what, who in p["steps"]:
            out.append("- %s — **%s**" % (what, who))
        out.append("")
        conflicts = ("not known while it is work in progress" if pr["wip"] and not pr["mergeable"]
                     else "none" if pr["mergeable"] else "yes: it conflicts with main")
        out.append("**Conflicts:** %s" % conflicts)
        out.append("")
        c = p["checks"]
        if c is not None:
            line = "none report" if c["none"] else "%d passed, %d failed, %d still running" % (
                c["passed"], c["failed"], c["running"])
            if c["blocked"]:
                line += " (%d blocked: not started yet)" % c["blocked"]
            out += ["**CI checks:** " + line, ""]
        out.append("**Reviews** (each reviewer's latest that counts)")
        out.append("")
        latest = latest_reviews(p["reviews"])
        if not latest:
            out.append("- none yet")
        for who, r in latest.items():
            open_inline = open_threads(r)
            word, _ = verdict(r)
            out.append("- %s: **%s** on `%s`%s%s, %s" % (
                who, r["state"] if word == r["state"] else "%s, %s" % (r["state"], word), r["commit"][:8],
                " (the current commit)" if (pr["head"]["sha"] or "").startswith(r["commit"]) else " (an older commit)",
                ", %d inline threads not resolved" % open_inline if open_inline else "", r["when"]))
        out.append("")
        f = p["farm"]
        out.append("**Test Farm (Beanstalk)**")
        out.append("")
        if not f["requests"] and not f["sticky"]:
            out.append("- not asked")
        for req in f["requests"][-3:]:
            out.append("- asked by %s, %s: %s" % (req["who"], req["when"], md_quote(req["body"])))
        if f["refused"]:
            out.append("- %s: only a BigBean can start it; waiting for one to approve" % f["refused"]["when"])
        if f["sticky"]:
            out.append("- its latest word (%s): commit `%s`%s, approved by %s" % (
                f["sticky"]["when"], f["commit"] or "?", "" if f["on_head"] else " (not the current commit)",
                f["approved_by"] or "nobody yet"))
            for target, res in f["targets"]:
                out.append("  - `%s`: %s" % (target, result_word(res)))
        out.append("")
        out.append("**New since the last run** (%d)" % len(p["news"]))
        out.append("")
        if not p["news"]:
            out.append("- nothing new")
        for how, item in p["news"][-12:]:
            if item.get("kind") == "review":
                out.append("- %s review by %s, %s: **%s** on `%s`%s — %s" % (
                    how, item["who"], item["when"], item["state"], item["commit"][:8],
                    " (%d inline)" % len(item["inline"]) if item["inline"] else "", md_quote(item["body"])))
            else:
                out.append("- %s comment by %s, %s — %s" % (how, item["who"], item["when"], md_quote(item["body"])))
        if len(p["news"]) > 12:
            out.append("- (and %d earlier ones: `forge.py pr view %d --comments` shows them all)"
                       % (len(p["news"]) - 12, pr["number"]))
        out.append("")
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------------------------------------------------------------

def read_pr(forge, number, me, old):
    _, js = forge.read("pr", "view", number, "--json")
    pr = json.loads(js)
    _, text = forge.read("pr", "view", number, "--comments")
    comments, reviews = parse_comments(text, pr.get("body"))
    checks = None
    if pr["state"] == "open":
        _, ctext = forge.read("pr", "checks", number)
        checks = parse_checks(ctext)
    farm = farm_state(comments, pr["head"]["sha"])
    fresh, memory = news(comments, reviews, old)
    return {"pr": pr, "comments": comments, "reviews": reviews, "checks": checks, "farm": farm, "news": fresh,
            "steps": next_steps(pr, comments, reviews, farm, checks, me), "memory": memory}


def main(argv=None, forge=None, now=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("numbers", nargs="*", type=int, help="more pull requests to read")
    ap.add_argument("--only", action="store_true", help="read only the numbers given, not the usual three")
    ap.add_argument("--repo", default=DEFAULT_REPO)
    ap.add_argument("--me", help="your forge login (default: forge.py whoami)")
    ap.add_argument("--state-dir", default=state_dir_default())
    ap.add_argument("--no-save", action="store_true", help="don't remember this run (the next one shows the same news)")
    args = ap.parse_args(argv)
    numbers = list(args.numbers) if args.only else list(DEFAULT_PRS) + [n for n in args.numbers if n not in DEFAULT_PRS]
    if not numbers:
        ap.error("no pull requests to read")
    forge = forge or Forge(args.repo)
    me = args.me
    if not me:
        try:
            me = forge.read("whoami")[1].strip().splitlines()[0]
        except (RuntimeError, IndexError, OSError):
            me = None
    os.makedirs(args.state_dir, exist_ok=True)
    state_path = os.path.join(args.state_dir, "state.json")
    try:
        with open(state_path, encoding="utf-8") as f:
            state = json.load(f)
    except (OSError, ValueError):
        state = {}
    seen = state.setdefault(args.repo, {})
    first_run = not seen
    now = now or datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    prs = []
    for n in numbers:
        p = read_pr(forge, n, me, seen.get(str(n), {}))
        prs.append(p)
    page = render(prs, now, first_run)
    summary = os.path.join(args.state_dir, "summary.md")
    with open(summary, "w", encoding="utf-8", newline="\n") as f:
        f.write(page)
    if not args.no_save:
        for p in prs:
            seen[str(p["pr"]["number"])] = p["memory"]
        tmp = state_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=1, sort_keys=True)
        os.replace(tmp, state_path)
    for p in prs:
        print("#%d: %d new; next: %s" % (p["pr"]["number"], len(p["news"]), p["steps"][0][0]))
    print("Summary: %s" % summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
