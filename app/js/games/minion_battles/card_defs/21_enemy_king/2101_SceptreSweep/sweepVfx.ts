/** What the sweep looks like besides its marks: shadow he leaves stretched behind him, and tendrils that do the hitting. */

import type { StrikeShape } from '../../../abilities/strikeShapes';
import {
    SHADOW_BURST_EFFECT_TYPE,
    SHADOW_GATHER_EFFECT_TYPE,
    SHADOW_LASH_EFFECT_TYPE,
    SHADOW_LASH_SECONDS,
    SHADOW_REACH_EFFECT_TYPE,
    type ShadowReachEffectData,
    type ShadowTendrilsEffectData,
} from '../../../game/effect_defs/kingEffects';
import { Effect } from '../../../game/effects/Effect';

type Sector = Extract<StrikeShape, { kind: 'sector' }>;

const TENDRILS = 7;
const BURST_SEC = 0.5;

interface Sender {
    id: string;
    x: number;
    y: number;
}

/** They go by his clock, and stand still while the battle waits. */
const byHisClock = (king: Sender) => ({ timeDomain: 'owner' as const, ownerActorId: king.id });

const tendrils = ({ from, to, r1 }: Sector, seed: number): Record<string, unknown> => {
    const data: ShadowTendrilsEffectData = { from, to, reachPx: r1, count: TENDRILS, seed };
    return { ...data };
};

/** From where he stands as he sets off to wherever he is, until he is back: it shows where he will go. */
export function shadowLeftBehind(king: Sender, awaySec: number): Effect {
    const data: ShadowReachEffectData = { toUnitId: king.id, toX: king.x, toY: king.y, reachSec: 0, holdSec: awaySec };
    return new Effect({ x: king.x, y: king.y, effectType: SHADOW_REACH_EFFECT_TYPE, duration: awaySec, ...byHisClock(king), effectData: { ...data } });
}

/** Tendrils gather in front of him while he takes aim. */
export function tendrilsGather(king: Sender, sector: Sector, windupSec: number, seed: number): Effect {
    return new Effect({ x: sector.x, y: sector.y, effectType: SHADOW_GATHER_EFFECT_TYPE, duration: windupSec, ...byHisClock(king), effectData: tendrils(sector, seed) });
}

/** They lash out over all of the marked floor, and shadow bursts apart in the middle of it. */
export function tendrilsLash(king: Sender, sector: Sector, seed: number): Effect[] {
    const middle = (sector.from + sector.to) / 2;
    const out = sector.r1 * 0.55;
    return [
        new Effect({ x: sector.x, y: sector.y, effectType: SHADOW_LASH_EFFECT_TYPE, duration: SHADOW_LASH_SECONDS, ...byHisClock(king), effectData: tendrils(sector, seed) }),
        new Effect({
            x: sector.x + Math.cos(middle) * out,
            y: sector.y + Math.sin(middle) * out,
            effectType: SHADOW_BURST_EFFECT_TYPE,
            duration: BURST_SEC,
            effectRadius: sector.r1 * 0.55,
            ...byHisClock(king),
        }),
    ];
}
