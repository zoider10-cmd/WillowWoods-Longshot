"""(for tools/test_seed_tools.py) this repository's seed maker has the starting items Longshot's page lists"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.normpath(os.path.join(HERE, "..", "..", "tools", "rando")))
import rando_seed  # noqa: E402

with open(os.path.join(HERE, "..", "willow-woods-start", "mod.toml"), encoding="utf-8") as f:
    page = [c.upper() for c in re.findall(r'id = "start_([a-z0-9]{2})"', f.read())]
assert page == list(rando_seed.START_ITEMS), "the starting items page is not the seed maker's list, in its order"
