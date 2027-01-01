/**
 * What a bite at a torn shadow looks like: the shadow bursts where it was bitten, and ribbons (the ones the king cuts it
 * with) run from it to its owner, so they see where the life they lose goes. Only to look at.
 */

import { SHADOW_BURST_EFFECT_TYPE, SHADOW_REACH_EFFECT_TYPE, shadowReachSeconds, type ShadowReachEffectData } from '../effect_defs/kingEffects';
import { Effect } from '../effects/Effect';

interface Spot {
    id: string;
    x: number;
    y: number;
}

const BURST_SEC = 0.45;
const BURST_RADIUS_PX = 46;
/** Quick: the life is already gone. They are there almost at once, then flow into the owner. */
const REACH = { reachSec: 0.12, holdSec: 0.25 };

/** `owner`: who pays for the bite; null when nobody does. */
export function shadowBiteEffects(shadow: Spot, owner: Spot | null): Effect[] {
    const at = { x: shadow.x, y: shadow.y };
    const burst = new Effect({ ...at, duration: BURST_SEC, effectType: SHADOW_BURST_EFFECT_TYPE, effectRadius: BURST_RADIUS_PX });
    if (!owner) return [burst];
    const effectData: ShadowReachEffectData = { fromUnitId: shadow.id, toUnitId: owner.id, toX: owner.x, toY: owner.y, ...REACH };
    return [
        new Effect({ ...at, duration: shadowReachSeconds(REACH), effectType: SHADOW_REACH_EFFECT_TYPE, effectData: { ...effectData } }),
        burst,
    ];
}
