/**
 * Cast tint (`renderOptions.castTint`): the colour a unit is drawn in because of the attack it is making or about to
 * make, so players can read what is coming. The first of these with a colour wins:
 * 1. a cast of its own, until that cast's cooldown;
 * 2. an order queued for it (Crystal Volley sends its crystals one after another, so later ones show it early);
 * 3. a cast of its bound master (`boundToCharacterId`) that acts through it, until that cast's cooldown.
 *
 * Render-only: derived from battle state every frame, keeps none.
 */

import type { ActiveAbility, BattleOrder } from '../types';
import { getBoundMasterCharacterId } from './boundUnits';
import { getCastBusyWindow } from './castStateRing';
import type { Unit } from './Unit';
import { getUnitRenderOptions } from './unitRenderOptions';

/** The slice of the engine this reads. */
export interface CastTintEngine {
    readonly units: readonly Unit[];
    readonly gameTime: number;
    readonly gameTick: number;
    readonly state: { readonly orderMgr: { getPendingOrderForUnit(unitId: string, atTick: number): BattleOrder | null } };
}

function colorOfCasts(
    caster: Unit,
    colors: Readonly<Record<string, number>>,
    engine: CastTintEngine,
): number | undefined {
    const busy = caster.activeAbilities.find((active: ActiveAbility) => {
        if (colors[active.abilityId] === undefined) return false;
        const window = getCastBusyWindow(caster, active, engine);
        return window !== null && window.elapsed < window.busyEnd;
    });
    return busy && colors[busy.abilityId];
}

/** The colour to draw `unit` in, or null for its normal look. */
export function resolveCastTint(unit: Unit, engine: CastTintEngine): number | null {
    const def = getUnitRenderOptions(unit.characterId)?.castTint;
    if (!def || !unit.isAlive()) return null;

    const own = colorOfCasts(unit, def.own, engine);
    if (own !== undefined) return own;

    const queued = engine.state.orderMgr.getPendingOrderForUnit(unit.id, engine.gameTick);
    const queuedColor = queued ? def.own[queued.abilityId] : undefined;
    if (queuedColor !== undefined) return queuedColor;

    const masterId = def.master && getBoundMasterCharacterId(unit);
    if (!masterId) return null;
    for (const master of engine.units) {
        if (master.characterId !== masterId || master.teamId !== unit.teamId || !master.isAlive()) continue;
        const color = colorOfCasts(master, def.master!, engine);
        if (color !== undefined) return color;
    }
    return null;
}
