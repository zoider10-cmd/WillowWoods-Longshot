// A worker of the tests' (test/rules.ts): a file of the mod's read for a test's runner, which has no longshot/files of
// its own (ContextError), as a worker reads it (files.textSync). Asked { path }, it answers { text } or { error }.

import { parent } from "longshot/worker";
import { textSync } from "longshot/files";
import { readVariantText } from "../src/rulefiles.ts";

parent.message.on((m) => {
  const path = String((m as { path?: unknown }).path);
  try {
    parent.post({ text: readVariantText(textSync, path) });
  } catch (e) {
    parent.post({ error: e instanceof Error ? e.message : String(e) });
  }
});
