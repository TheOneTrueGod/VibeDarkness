/**
 * Rock throw skills: Throw Rock (and its Earth Core form) and Throw Charged Rock.
 * Effects that restore uses of "your rock throws" (e.g. Digging Claws and Gather Stone breaking rock)
 * target this family; `restoreUses` skips any id the unit does not carry. Add a card here when a new
 * rock throw ships. (The `RockThrow` tag is wider: it also covers Throw Knife for research modifiers.)
 */
export const ROCK_THROW_ABILITY_IDS = ['throw_rock', 'earth_core_throw_rock', 'throw_charged_rock'] as const;
