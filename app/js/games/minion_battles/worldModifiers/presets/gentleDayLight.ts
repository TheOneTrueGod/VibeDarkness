import type { WorldModifierDef } from '../types';

export interface GentleDayLightModifierOptions {
    id?: string;
    /** Multiplier on DayLight damage. Default 0 (no damage). */
    damageMultiplier?: number;
}

const GENTLE_DAYLIGHT_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#1e293b" rx="2"/><circle cx="12" cy="12" r="5" fill="#fde68a" opacity="0.6"/><path d="M5 19L19 5" stroke="#94a3b8" stroke-width="2"/></svg>';

/** Gentle DayLight: DayLight still lights the battle but does not burn dark creatures. */
export function gentleDayLightModifier(opts: GentleDayLightModifierOptions = {}): WorldModifierDef {
    const { id = 'gentle_daylight', damageMultiplier = 0 } = opts;
    return {
        id,
        name: 'Gentle Light',
        description: damageMultiplier === 0
            ? 'DayLight does not harm dark creatures here.'
            : 'DayLight burns dark creatures less here.',
        icon: GENTLE_DAYLIGHT_ICON,
        dayLightDamageMultiplier: damageMultiplier,
    };
}
