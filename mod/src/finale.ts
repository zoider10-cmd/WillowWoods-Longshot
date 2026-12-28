// The maps from the castle's escape after Ganondorf to the end of the credits: the only ones the game goes through there
// (its flow Defeat_Ganon). From the escape on it plays on a temporary save of its own, which has no slot. A death and Try
// Again read that file, and for a few frames Longshot takes it for the title (seen in a game, 12-25): the mods' data of the
// save is emptied and stays empty to the end of the finale; and the credits read as the title too. So here "the save's
// notes do not say so" is no sign that something was not done yet, nor that a new game has begun (bug 1035).
// Asked by the map alone, each time anew: nothing is remembered that could reach into a new game, and none begins here.
// Imports nothing: goto.ts and adultstart.ts both ask it, and the one imports the other.

const isOf = (map: string | null | undefined, folders: readonly string[]): boolean =>
  !!map && folders.some((f) => map === f || map.startsWith(f + "_"));

/** Whether the game's saving is off in this map (bug 674): from the castle's escape to the end of the last fight the game
 *  keeps a temporary save of its own and refuses every other. A map change does not end that, only a load, a death or the
 *  title: Link taken out of there would play on and nothing would be saved. */
export function savingOff(map: string | null | undefined): boolean {
  return isOf(map, ["CrumblingGanonCastle", "FinalBattleField"]);
}

/** Whether this map is the finale's, the credits' stage too: the save's notes may be empty in it though much was done. */
export function inFinale(map: string | null | undefined): boolean {
  return savingOff(map) || isOf(map, ["Demo_ShootingLocation_Tapestry_ED"]);
}
