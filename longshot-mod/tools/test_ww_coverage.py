"""Checks of tools/ww_coverage.py on small made-up sources and tables, with no game: python -I -B tools/test_ww_coverage.py
"""
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ww_coverage as wc  # noqa: E402

C = '''
static int oot_helper(Ctx *c, int x);   /* (a prototype: not a definition) */
static int oot_helper(Ctx *c,
                      int x) {
    return x;   /* (bugs 106 and 185, and bug 4, 2026-11-13) */
}
void hos_oot_hit(Ctx *c) { oot_helper(c, 1); }
int other_thing(void) { return 0; }
'''
PY = '''
def patch_life(source):
    """(bug 87)"""
def helper():
    pass
'''
H = '''#define OOT_RANDO_SETTINGS(X) \
    X(CHESTS, "Chests", "rando_chests", \
      "Which chests.", "Off", "All")
'''
TEXTS = {"host/hos_main.c": C, "nx2/oot_patches.py": PY, "gpu/vk/oot_rando.h": H}


def test_items():
    got = wc.items_of(TEXTS)
    assert got == {"oot_helper": "function", "hos_oot_hit": "function", "patch_life": "patch",
                   "rando_chests": "setting", "bug 106": "bug", "bug 185": "bug", "bug 4": "bug", "bug 87": "bug"}, got
    assert "bug 2026" not in got, "a date after a bug's number is no bug"


def test_names_it():
    assert wc.names_it("// (Willow Woods: host/hos_main.c oot_helper)", "oot_helper")
    assert not wc.names_it("oot_helper_two", "oot_helper")
    assert wc.names_it("(bugs 106 and 185)", "bug 185") and wc.names_it("share/bugs.md 22, 42, 187", "bug 42")
    assert not wc.names_it("bug 1850", "bug 185")


def table(rows):
    return {"row": rows}


def test_check():
    items = wc.items_of(TEXTS)
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(os.path.join(d, "src"))
        with open(os.path.join(d, "src", "a.ts"), "w", encoding="utf-8") as f:
            f.write("// (Willow Woods: oot_helper, bug 4)\n")
        with open(os.path.join(d, "src", "b.ts"), "w", encoding="utf-8") as f:
            f.write("// nothing of Willow Woods named\n")
        whole = [
            {"items": ["oot_helper", "bug 4"], "status": "ported", "where": ["src/a.ts"], "note": "x"},
            {"items": ["hos_oot_hit", "patch_life", "bug 87"], "status": "ported", "where": ["src/b.ts", "src/gone.ts"]},
            {"items": ["rando_chests"], "status": "not-needed", "where": []},
            {"items": ["bug 106", "bug 185"], "status": "todo", "where": [], "note": "check the sword"},
        ]
        errors, warnings, summary = wc.check(table(whole), items, d)
        assert not errors, errors
        assert any("src/gone.ts does not exist" in w for w in warnings), warnings
        assert any("names none of its items" in w and "hos_oot_hit" in w for w in warnings), warnings
        assert not any("oot_helper" in w for w in warnings), "a.ts names its item"
        assert "by status: ported 5, longshot-has 0, not-needed 1, cant 0, todo 2" in summary, summary
        assert "  bug 106, bug 185: check the sword" in summary
        # (an item with no row, an unknown status, an item twice, an item Willow Woods no longer has)
        errors, warnings, _ = wc.check(table(whole[:2] + [
            {"items": ["rando_chests", "oot_helper", "oot_gone"], "status": "maybe", "where": []}]), items, d)
        assert "no row: bug 106 (bug)" in errors and any("status 'maybe'" in e for e in errors), errors
        assert any("oot_helper is in 2 rows" in w for w in warnings) and any("oot_gone is not" in w for w in warnings)


def test_main_exit():
    with tempfile.TemporaryDirectory() as d:
        for rel, text in TEXTS.items():
            os.makedirs(os.path.join(d, os.path.dirname(rel)), exist_ok=True)
            with open(os.path.join(d, rel), "w", encoding="utf-8") as f:
                f.write(text)
        t = os.path.join(d, "t.toml")
        with open(t, "w", encoding="utf-8") as f:
            f.write('[[row]]\nitems = ["oot_helper", "hos_oot_hit", "patch_life", "rando_chests", "bug 4", "bug 87"]\n'
                    'status = "not-needed"\nwhere = []\n')
        assert wc.main(["--ww", d, "--table", t, "--repo", d]) == 1, "bug 106 and 185 have no row"
        with open(t, "a", encoding="utf-8") as f:
            f.write('[[row]]\nitems = ["bug 106", "bug 185"]\nstatus = "todo"\nwhere = []\nnote = "check"\n')
        assert wc.main(["--ww", d, "--table", t, "--repo", d]) == 0


def test_the_real_table_reads():
    with open(wc.TABLE, "rb") as f:
        rows = wc.tomllib.load(f)["row"]
    for row in rows:
        assert row["status"] in wc.STATUSES and row["items"] and "note" in row, row


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok - %s" % name)
