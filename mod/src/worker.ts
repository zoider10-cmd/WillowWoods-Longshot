// The worker of placement 65 (maker.ts workerFile): serve.ts with the mod's tables and placement
// 65's rule tables alone (mod/data/tables.json, rules65.json: JSON modules made by tools/make_local.ts; `null` in each where
// there is none, tools/sync_port.py), and the world the entry hands over (the player's own game's, src/worldstore.ts). Of the overworld's 24 variants only the one a seed reads is read, from
// its own file (data/rules65/<name>.json, src/rulefiles.ts), for each message: dropped once it is answered.

import { textSync } from "longshot/files";
import { serve } from "./serve.ts";
import type { LocalData } from "./pipe.ts";
import { readVariantText, withVariants, type SplitRules } from "./rulefiles.ts";
import tables from "../data/tables.json" with { type: "json" };
import rules from "../data/rules65.json" with { type: "json" };

serve((world) => tables ? { world, tables: tables as unknown as LocalData["tables"], placement: 65,
  rules: rules ? withVariants(65, rules as unknown as SplitRules, (path) => JSON.parse(readVariantText(textSync, path))) : null } : null);
