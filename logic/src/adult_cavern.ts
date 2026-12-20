// The shared table's adult routes assume that Link can equip Deku Sticks.
// Re-derived with dungeon_logic.adult_world, no borrowed items. Keeping only
// the Kokiri Sword gives the same routes, with or without Master Sword shuffle.
// A route is a conjunction. Each row lists alternative routes in solver order.
type Way = Record<string, number>;
const bombs = { "Bomb Bag": 1 }, bow = { Bow: 1 }, hammer = { "Megaton Hammer": 1 };
const strength = { "Progressive Strength Upgrade": 1 }, hover = { "Hover Boots": 1 };
const hook = { "Progressive Hookshot": 1 }, longshot = { "Progressive Hookshot": 2 };
const fire = { "Dins Fire": 1, "Magic Meter": 1 }, ocarina = { Ocarina: 1 };
const route = (...parts: Way[]): Way => Object.assign({}, ...parts);

const routes: Record<string, Way[]> = {
  "Right Side Pot 2": [
    route(bombs, bow),
    route(strength, bow),
    route(bombs, fire, hover),
    route(hammer, fire, bow),
    route(hammer, fire, hover),
    route(strength, fire, hover),
    route(bombs, fire, longshot),
    route(hammer, fire, longshot),
    route(strength, fire, longshot),
  ],
  "Last Block Pot 4": [
    bombs,
    route(bow, hammer),
    strength,
    route(hammer, fire),
  ],
  "Bomb Flower Platform Chest": [
    route(bombs, bow),
    route(bow, strength),
    route(strength, fire),
    route(hammer, fire),
    route(bombs, fire),
  ],
  "GS Side Room Near Lower Lizalfos": [
    route(bombs, bow, hook),
    route(bow, hammer, strength, hook),
    route(bombs, hover, fire, hook),
    route(bombs, longshot, fire),
    route(bow, hammer, fire, hook),
    route(hammer, fire, hover, hook),
    route(hammer, fire, longshot),
  ],
  "Bomb Bag Chest": [
    route(bombs, bow),
    route(bow, strength),
    route(longshot, strength, fire),
    route(hammer, longshot, fire),
    route(hover, strength, fire),
    route(hammer, hover, fire),
    route(bombs, longshot, fire),
    route(bow, hammer, fire),
    route(bombs, hover, fire),
  ],
  "Staircase Top Bombable Chest": [
    route(bombs, bow),
    route(bombs, fire),
  ],
  "Compass Chest": [
    route(bombs, bow),
    route(bow, hammer),
    route(bow, strength),
    route(strength, fire),
    route(hammer, fire),
    route(bombs, fire),
  ],
  "Right Side Pot 1": [
    bombs,
    strength,
    route(bow, hammer),
    route(hammer, fire),
  ],
  "King Dodongo Heart": [
    route(bombs, bow),
    route(bombs, longshot, fire),
    route(bombs, hover, fire),
  ],
  "Deku Scrub Side Room Near Dodongos": [
    route(bombs, bow),
    route(bombs, fire),
    route(strength, bow, hammer),
    route(hammer, fire),
  ],
  "End of Bridge Chest": [
    route(bombs, bow),
    route(bow, hammer, strength),
    route(hammer, longshot, fire),
    route(bombs, longshot, fire),
    route(hammer, hover, fire),
    route(bombs, hover, fire),
    route(bow, hammer, fire),
  ],
  "Lower Lizalfos Chest": [
    bombs,
    route(bow, hammer),
    strength,
    route(hammer, fire),
  ],
  "GS Scarecrow": [
    route(bombs, hook, ocarina),
    route(bow, hammer, hook, ocarina),
    route(hook, strength, ocarina),
    route(hammer, hook, fire, ocarina),
  ],
};

export function adultCavernWays(names: string[] | undefined): Way[] | undefined {
  const name = names?.[0];
  return name?.startsWith("Dodongos Cavern ") ? routes[name.slice("Dodongos Cavern ".length)] : undefined;
}
