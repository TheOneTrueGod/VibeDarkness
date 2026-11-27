/**
 * Constant Shield preset: a timed shield that refills to `floor` after every hit, so each hit is
 * reduced by `floor`. It ends when its time runs out, or after `maxHits` absorbs when that is set.
 * With no `maxHits` it does not break from damage. Several constant shields add.
 * Guard (`guardShield.ts`) and Gravity Shield (0904) build on it.
 */

import { ShieldBuff, type ShieldBuffSource, type ShieldBuffTheme, type ShieldResourceTrickle } from './ShieldBuff';
import type { BuffParticleAuraDef } from '../game/effects/buffParticleAura';

export interface ConstantShieldParams {
    /** HP the shield refills to after every hit (the damage reduction per hit). */
    floor: number;
    /** How long the shield lasts, in world seconds. */
    seconds: number;
    /** Hits the shield can absorb before it breaks. Omit for no hit limit. */
    maxHits?: number;
    /** Current `engine.gameTime`; the shield expires at `gameTime + seconds`. */
    gameTime: number;
    /** Shell palette. */
    theme: ShieldBuffTheme;
    /** Who granted it, so blocks fire the granting ability's ON_BLOCK_SUCCESS rules. */
    source?: ShieldBuffSource | null;
    /** Exiled unit returned at the holder's position when the shield ends (Guard's spirit). */
    linkedExiledUnitId?: string | null;
    particleAura?: BuffParticleAuraDef;
    /** Resource paid out over the shield's duration. */
    resourceTrickle?: ShieldResourceTrickle | null;
}

export function createConstantShield(params: ConstantShieldParams): ShieldBuff {
    return new ShieldBuff(params.floor, 0, params.theme, 0, params.source ?? null, {
        refillFloor: params.floor,
        hitsRemaining: params.maxHits,
        expiresAtGameTime: params.gameTime + params.seconds,
        linkedExiledUnitId: params.linkedExiledUnitId ?? null,
        particleAura: params.particleAura,
        resourceTrickle: params.resourceTrickle ?? null,
    });
}
