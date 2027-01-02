/**
 * `tornShadow` component: this unit is somebody's shadow, cut loose. It flies off, drifts back to its owner, and has to
 * be guarded until it can be won back. State only; the rules are in `tornShadowHooks.ts`, what others may do in
 * `game/tornShadows/tornShadowOps.ts`.
 *
 * - The unit cannot be targeted or hit. What wants to harm it hunts it (`UnitDefEntry.prefersPrey: 'tornShadow'`) and
 *   bites it (`biteTornShadow`).
 * - Nothing ends it but being won back (or `freeWhenRises`, or a new cut): bites cost its owner, never the shadow.
 * - One per owner. While it is gone the owner has the `shadowless` buff (`buffs/ShadowlessBuff.ts`).
 * - Its owner wins it back by standing beside it. While the owner is down, any player of the team can.
 * - Times are world seconds, so a Time Stop holds everything.
 */

import type { EnemySpawnDef } from '../../../storylines/types';
import { areEnemies } from '../../teams';
import type { LifeLoss } from '../lifeLoss';
import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState, getComponentState } from './unitComponent';

/** How a torn shadow behaves. Plain data on the state, so one attack can cut slow ones and another quick ones. */
export interface TornShadowSettings {
    /** The unit that stands for the shadow. */
    characterId: string;
    /** It cannot be won back for this long after it has come down. */
    guardSec: number;
    /** That time passes this many times as fast while any player of the team stands within `reclaimReachPx`. Default 1. */
    guardSpeedNear?: number;
    /**
     * Then its owner has to stand within `reclaimReachPx` for this long; any player of the team while the owner is
     * down. It slips back at half that speed while nobody does.
     */
    reclaimSec: number;
    reclaimReachPx: number;
    /** What every bite takes from its owner, wherever they are. Default: nothing. */
    biteTakes?: LifeLoss;
    flingPx: number;
    flingSec: number;
    /**
     * Once it is down it drifts to whoever can win it back (the nearest, while that is the team), round walls, until
     * it is well within their reach. So one that came down in the dark, or under an attack, comes out by itself.
     */
    driftPxPerSec: number;
    /** Hunters that keep coming for it until it is home. */
    haunt: { template: EnemySpawnDef; firstSec: number; everySec: number; distancePx: number; maxAlive: number };
    /** Battle variables: shadows loose now; come home since the last cut. */
    outVariable: string;
    homeVariable: string;
    /** What the owner's damage is multiplied by while it is gone. */
    weakness: number;
    /**
     * A battle variable whose next rise (the number of a room, say) gives a loose shadow back to its owner, so nobody
     * has to go back for it. It does not count as come home. Default: it stays loose until it is won back.
     */
    freeWhenRises?: string;
}

export interface TornShadowState {
    ownerId: string;
    /** Who cut it loose, and with what. */
    sourceId: string;
    abilityId: string;
    settings: TornShadowSettings;
    phase: 'fling' | 'guard' | 'reclaim';
    /** World time it was cut, and from when it can be won back (sooner with every moment of `guardSpeedNear`). */
    bornAt: number;
    readyAt: number;
    from: { x: number; y: number };
    to: { x: number; y: number };
    /** The way the dark moves, which it flew (unit vector). Its hunters come from behind that. */
    away: { x: number; y: number };
    /** What `freeWhenRises` stood at when it was cut. */
    freeAbove?: number;
    /** 0 to 1. */
    reclaim: number;
    nextHauntAt: number;
    /** Ids of its hunters still in play. */
    hauntIds: string[];
}

interface TornShadowComponentState {
    torn: TornShadowState | null;
}

export const TORN_SHADOW_COMPONENT = defineUnitComponent<TornShadowComponentState>({
    id: 'tornShadow',
    create: () => ({ torn: null }),
    toJSON: (state) => (state.torn ? { tornShadow: structuredClone(state.torn) } : {}),
    fromJSON: (state, data) => {
        const torn = data.tornShadow as TornShadowState | undefined;
        state.torn = torn && typeof torn.ownerId === 'string' ? structuredClone(torn) : null;
    },
});

/** The torn shadow this unit is, or null. The live state: the hooks and ops write to it. */
export function tornShadowOf(unit: Unit): TornShadowState | null {
    return findComponentState(unit, TORN_SHADOW_COMPONENT)?.torn ?? null;
}

/** `null`: this unit is nobody's shadow any more. */
export function writeTornShadow(unit: Unit, torn: TornShadowState | null): void {
    getComponentState(unit, TORN_SHADOW_COMPONENT).torn = torn;
}

export interface LooseShadow {
    unit: Unit;
    state: TornShadowState;
}

/** Every shadow that is loose, in unit order. */
export function listTornShadows(engine: { units: readonly Unit[] }): LooseShadow[] {
    const loose: LooseShadow[] = [];
    for (const unit of engine.units) {
        const state = unit.isAlive() ? tornShadowOf(unit) : null;
        if (state) loose.push({ unit, state });
    }
    return loose;
}

/** Centre to centre: a hunter this close to a torn shadow bites it. */
export const TORN_SHADOW_BITE_REACH_PX = 26;

/** Whether `hunter` may go for this shadow: it is on the other side, and the shadow has come down. */
export function isShadowPrey(hunter: Unit, { unit, state }: LooseShadow): boolean {
    return state.phase !== 'fling' && areEnemies(hunter.teamId, unit.teamId);
}
