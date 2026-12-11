// The tunic worn, for Link's age (Willow Woods's host/hos_main.c oot_tunic_name): the name the table is to hold, or
// null when it is right already. Kept apart from main.ts so the tests read it without the game.

/** The equipment table's name of the tunic worn (EquipArmor). */
export const EQUIP_ARMOR = 0xb5f9aac7;
const KINDS = ["Goron", "Zora", "Normal"];

/** A child's names are his own actors' (the seed's Armor_Child_*), an adult's the adult's; null: none to write. */
export function nameFor(now: string, age: "child" | "adult" | null): string | null {
  if (age === null) return null;
  for (const k of KINDS) {
    if (age === "child" && now === `Armor_Adult_${k}`) return `Armor_Child_${k}`;
    if (age === "adult" && now === `Armor_Child_${k}`) return `Armor_Adult_${k}`;
  }
  // (a child's own plain tunic, the Equipment page's: worn, it was the adult's plain one on him)
  if (age === "child" && now === "Obj_Armor_Child_Normal") return "Armor_Child_Normal";
  return null;
}

/** The bytes written over the name: the new one and its end (never longer than the name it replaces). */
export function bytesOf(name: string): Uint8Array {
  const b = new Uint8Array(name.length + 1);
  for (let i = 0; i < name.length; i++) b[i] = name.charCodeAt(i);
  return b;
}

/** Every name the register may be pointed at (src/main.ts), each kept at its own 32 bytes from STAGE. */
export const NAMES: readonly string[] = ["Armor_Child_Goron", "Armor_Child_Zora", "Armor_Child_Normal",
  "Armor_Adult_Goron", "Armor_Adult_Zora", "Armor_Adult_Normal"];
/** Where they are kept: past the end of main's .bss (0x4e9a4c8 bytes from main's 0x80020000, build e0f3ccfa), in the
 *  rest of its last page, which the game never uses (main's segments: .text, .rodata, .data and .bss end there). */
export const STAGE = 0x84eba500;
export function stageOf(name: string): number {
  const k = NAMES.indexOf(name);
  if (k < 0) throw new Error(`no place kept for ${name}`);
  return STAGE + 32 * k;
}
