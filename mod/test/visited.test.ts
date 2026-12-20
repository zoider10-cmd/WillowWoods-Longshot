// The minimap of an area whose first-visit scene was skipped (bug 251 in Willow Woods; the owner, 2026-12-13, Way 2:
// "the mini-map randomly not showing"): src/visited.ts marks the area Link is in visited. Pure: the area from the map
// and where Link stands.

import type { Tests } from "longshot/testing";
import { LOCATIONS, locationOf } from "../src/visited.ts";

export default {
  "visited: pure: the area from Link's map; Hyrule Field's lake and ranch by where he stands; unknown maps none": (_game, assert) => {
    assert.equal(locationOf("Graveyard_Main", 0, 0), "Graveyard");
    assert.equal(locationOf("GanonCastle_Outside", 0, 0), "HyruleCastle", "Ganon's Castle's grounds: Hyrule Castle's map");
    assert.equal(locationOf("HyruleField_Main", -205.4, 559.2), "LakeHylia", "the lake's centre");
    assert.equal(locationOf("HyruleField_Main", -62, 230), "LonLonRanch", "inside the ranch's walls");
    assert.equal(locationOf("HyruleField_Main", -152.2, 162.0), "HyruleField");
    assert.equal(locationOf("HyruleField_Main", null, null), "HyruleField", "no position: the field");
    assert.equal(locationOf("NoSuchPlace_Main", 0, 0), null);
    assert.equal(locationOf(null, 0, 0), null);
    assert.equal(new Set(LOCATIONS).size, LOCATIONS.length);
  },
} satisfies Tests;
