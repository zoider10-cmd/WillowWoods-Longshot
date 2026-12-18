import { familyOf, tierAt } from "./families.ts";

// Pickup text is baked before inventory determines the tier. Key the words
// by the first actor so every tier and pouch alias uses the same message.
const familyText: Readonly<Record<string, readonly [string, string, string]>> = {
  Item_BombBag_Small: ["Bomb Bag", "a Bomb Bag", "bomb capacity"],
  Item_Range_Bow: ["Archery gear", "Archery gear", "arrow capacity"],
  Item_Range_SlingShot: ["Slingshot gear", "Slingshot gear", "Deku Seed capacity"],
  Item_Hookshot: ["Hookshot gear", "Hookshot gear", "Hookshot range"],
  Item_Gauntlet_Goron: ["Strength upgrade", "a strength upgrade", "strength level"],
  Item_Scale_Silver: ["Diving upgrade", "a diving upgrade", "diving depth"],
  Item_Wallet_Medium: ["Wallet upgrade", "a wallet upgrade", "wallet capacity"],
  Item_StickBag_Small: ["Deku Stick capacity", "a Deku Stick capacity upgrade", "Deku Stick capacity"],
  Item_NutBag_Small: ["Deku Nut capacity", "a Deku Nut capacity upgrade", "Deku Nut capacity"],
};

export function progressiveWords(item: string) {
  // The small bags share pickup text with their weapons, not grant logic.
  const family = familyOf(item === "Item_Quiver_Small" ? "Item_Range_Bow"
    : item === "Item_BulletBag_Small" ? "Item_Range_SlingShot" : item);
  if (family < 0) return;
  const words = familyText[tierAt(family, 0)];
  if (!words) return;
  const [name, prize, detail] = words;
  return { name: { en: name }, getMessage: { en: `You got ${prize}!` },
    description: { en: `Check your inventory for your ${detail}.` } };
}
