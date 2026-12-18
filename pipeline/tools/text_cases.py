"""Python's own answers for option and check-rule texts at the edges of its str.strip(), int() and splitlines(): a BOM
that is not the file's first character, non-ASCII digits, numbers past 2^53, NBSP, U+0085, ideographic spaces. The
frozen seed maker's settings(), start_option(), start_codes() and user_rules_parse(), on files written as given.

  python -I pipeline/tools/text_cases.py <frozen tools/rando> > pipeline/test/text_cases.json

pipeline/test/text.test.ts checks the TypeScript against the result. No game data: the texts are made up here.
"""
import sys, os, json, tempfile
sys.path.insert(0, sys.argv[1]); import rando_seed as R
CASES = [
 "\ufeff\ufeffrando_on=1\nrando_chests=3\n",
 "rando_on=1\n\ufeffrando_pots=1\nrando_chests=2\n",
 "rando_on=1\nrando_pots=\uff11\nrando_scrubs=\u0663\nrando_keys=\U0001d7d0\n",
 "rando_on=1\nrando_seed=99999999999999999999\n",
 "rando_on=1\nrando_seed=-9007199254740993\n",
 "rando_seed=\uff11\uff12_3\n",
 "rando_chests=99999999999999999999\n",
 "rando_chests=\u00a03\u3000\n",
 "\ufeffrando_start_items=KS,SL\nrando_on=1\n",
 "rando_start_items=\ufeffKS,SL\u00a0\n",
 "rando_start_items= KS ,\u2003ds,,\u0085\n",
]
out = []
for text in CASES:
    d = tempfile.mkdtemp()
    with open(os.path.join(d, "hookshot_options.ini"), "w", encoding="utf-8", newline="") as f:
        f.write(text)
    try:
        g = R.settings(d); s = {k: str(v) for k, v in g.items() if v}
    except SystemExit as e:
        s = {"stop": str(e.code)}
    so = R.start_option(d)
    out.append({"text": text, "settings": s, "start": so, "codes": R.start_codes(so)})
RULES = "\ufeffZora's Fountain | Chest | add: Hookshot\nKakariko Village | Pot\ufeff | only: adult,\u00a0Bow\n\u0085Lost Woods | Skull Kid\u3000| add: Slingshot \ufeff or Boomerang\n"
rules, wrong = R.user_rules_parse(RULES, "x")
out.append({"rules": RULES, "parsed": [[r.area, r.name, r.only, [[sorted(i.items()), ad] for i, ad in r.ways], r.ages, r.line] for r in rules], "wrong": wrong})
print(json.dumps(out, ensure_ascii=True, indent=0))
