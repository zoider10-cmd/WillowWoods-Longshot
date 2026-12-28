// longshot/content's patch(), counted. Longshot names a patch by its number among the mod's patches ("patches/patch-<k>.json",
// k with no zeros before it) and applies one mod's patches of a file in the order of those names as text, so patch-100 goes
// before patch-99: whoever declares patches that need an order (src/potsback.ts) must know the number the next one gets.
// Every module of the content stage takes patch() from here.

import { patch as declare } from "longshot/content";

let made = 0;
export const patch: typeof declare = (def) => { declare(def); made++; };
/** The number the next patch gets. */
export const nextPatch = (): number => made;
