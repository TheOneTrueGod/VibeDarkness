/** Improvised Sword tuning. Its use count is the sword's `heldUses` (`IMPROVISED_SWORD_MAX_USES` in `armoryConstants.ts`). */
import { SWING_SWORD_DAMAGE } from '../../0112_SwingSword/0112Ability';

/** Swing Sword's damage: Charge Sword hits exactly like the sword it is modelled on. */
export const IMPROVISED_SWORD_DAMAGE = SWING_SWORD_DAMAGE;
/** Slash window, matching Swing Sword. The hit is the melee impact through this window. */
export const IMPROVISED_SWORD_SLASH_START = 0.2;
export const IMPROVISED_SWORD_SLASH_END = 0.3;
export const IMPROVISED_SWORD_COOLDOWN_END = 1.3;
