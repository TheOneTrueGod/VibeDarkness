/**
 * What the rest of the game may do with torn shadows (`game/units/components/tornShadow.ts`): cut one loose, bite it,
 * bring it home, forget those that were eaten. The only way a shadow comes or goes, so its owner's weakness and the
 * three counts always fit.
 *
 * The counts are battle variables: how many are loose (always counted afresh), and how many came home and were eaten
 * since `forgetEatenShadows`. One that is replaced by a new cut counts as neither.
 *
 * On the owner's team, but nobody's to fight for: a shadow is `Intangible` (no attack, heal or ally ability can pick it,
 * no enemy sees it as one) and belongs to the AI, so a party is defeated although one is still loose.
 */

import { ShadowlessBuff, SHADOWLESS_BUFF_TYPE, type ShadowlessUntil } from '../../buffs/ShadowlessBuff';
import { getNavProfileForUnit } from '../../pathfinding/navProfile';
import { getBattleVariable, setBattleVariable } from '../battleVariables';
import type { PulseEffectData } from '../effect_defs/aoeEffects';
import { Effect } from '../effects/Effect';
import type { EngineContext } from '../EngineContext';
import {
    listTornShadows,
    tornShadowOf,
    writeTornShadow,
    type TornShadowSettings,
    type TornShadowState,
} from '../units/components/tornShadow';
import { spawnUnit } from '../units/spawning/spawnUnit';
import type { Unit } from '../units/Unit';
import { UnitTag } from '../units/unitTag';
import { findShadowLanding } from './tornShadowLanding';

export { listTornShadows, type LooseShadow } from '../units/components/tornShadow';

const HOME_COLORS = [0xf0fdfa, 0x99f6e4, 0x2dd4bf];
const LOST_COLORS = [0xd9ccff, 0x8b5cf6, 0x2e1065];
const END_PULSE_SEC = 0.6;
const END_PULSE_RADIUS_PX = 70;
const BITE_PULSE_SEC = 0.35;
const BITE_PULSE_RADIUS_PX = 34;

function pulse(engine: EngineContext, at: Unit, colors: number[], maxRadius: number, duration: number): void {
    const effectData: PulseEffectData = { colors: [...colors], maxRadius };
    engine.addEffect(new Effect({ x: at.x, y: at.y, duration, effectType: 'Pulse', effectData }));
}

/** Out of play next tick, no corpse, nobody's kill (`ephemeralExpiry.ts`). */
function despawn(engine: EngineContext, unit: Unit): void {
    unit.ephemeralExpiryPolicy = 'immediate';
    unit.ephemeralDespawnAtGameTime = engine.gameTime;
}

function countLoose(engine: EngineContext, { outVariable }: TornShadowSettings): void {
    const loose = listTornShadows(engine).filter(({ state }) => state.settings.outVariable === outVariable);
    setBattleVariable(engine, outVariable, loose.length);
}

function raise(engine: EngineContext, variable: string): void {
    setBattleVariable(engine, variable, getBattleVariable(engine, variable) + 1);
}

function clearShadowless(unit: Unit): void {
    if (unit.hasBuff(SHADOWLESS_BUFF_TYPE)) unit.buffs = unit.buffs.filter((b) => b._type !== SHADOWLESS_BUFF_TYPE);
}

function makeShadowless(engine: EngineContext, unit: Unit, { weakness }: TornShadowSettings, until?: ShadowlessUntil): void {
    clearShadowless(unit);
    unit.addBuff(new ShadowlessBuff(weakness, until), engine.gameTime, engine.roundNumber);
}

/** Every tick: whoever was weak until a variable rises (`weakUntilRises`) is whole again once it has. */
export function endShadowlessOnRise(engine: EngineContext, units: readonly Unit[]): void {
    for (const unit of units) {
        if (unit.buffs.length === 0) continue;
        const until = unit.buffs.find((b): b is ShadowlessBuff => b._type === SHADOWLESS_BUFF_TYPE)?.until;
        if (until && getBattleVariable(engine, until.variable) > until.above) clearShadowless(unit);
    }
}

/** The weakness of an owner whose shadow is loose. One who fell lost it with everything else, and gets it back here. */
export function keepShadowless(engine: EngineContext, torn: TornShadowState): void {
    const owner = engine.getUnit(torn.ownerId);
    if (owner?.isAlive() && !owner.hasBuff(SHADOWLESS_BUFF_TYPE)) makeShadowless(engine, owner, torn.settings);
}

/** The way a shadow flies and drifts: with the dark edge. Without one, away from whoever cut it. */
function driftFrom(engine: EngineContext, owner: Unit, source: Unit): { x: number; y: number } {
    const edge = engine.getDarkEdge();
    if (edge) return edge.axis === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const dx = owner.x - source.x;
    const dy = owner.y - source.y;
    const dist = Math.hypot(dx, dy);
    return dist > 1 ? { x: dx / dist, y: dy / dist } : { x: 1, y: 0 };
}

/** Take a shadow that is loose out of the battle, and count again. Its owner's weakness is the caller's business. */
function removeShadow(engine: EngineContext, shadow: Unit, torn: TornShadowState): void {
    writeTornShadow(shadow, null);
    despawn(engine, shadow);
    countLoose(engine, torn.settings);
}

/**
 * Cut `owner`'s shadow loose. One that is loose already is replaced. Null, and nothing changes, when the owner is down
 * or there is nowhere for it to go. For a new cut call {@link forgetEatenShadows} first, once for the whole party.
 */
export function tearShadow(
    engine: EngineContext,
    owner: Unit,
    source: Unit,
    settings: TornShadowSettings,
    abilityId: string,
): Unit | null {
    if (!owner.isAlive()) return null;
    const drift = driftFrom(engine, owner, source);
    const from = { x: owner.x, y: owner.y };
    const to = findShadowLanding(engine.terrainManager, from, drift, settings.flingPx, getNavProfileForUnit(owner));
    if (!to) return null;

    const [shadow] = spawnUnit(
        engine,
        {
            characterId: settings.characterId,
            teamId: owner.teamId,
            abilities: [],
            // It never acts: its component moves it.
            unitAITreeId: 'boundFixture',
            unitTags: [UnitTag.Intangible],
            controllable: false,
            placement: { kind: 'fixedWorld', ...from },
        },
        'abilitySpawn',
    );
    if (!shadow) return null;

    let hauntIds: string[] = [];
    for (const { unit, state } of listTornShadows(engine)) {
        if (state.ownerId !== owner.id) continue;
        // Its hunters go for the new one, so they count as that one's.
        hauntIds = hauntIds.concat(state.hauntIds);
        removeShadow(engine, unit, state);
    }
    const downAt = engine.gameTime + settings.flingSec;
    writeTornShadow(shadow, {
        ownerId: owner.id,
        sourceId: source.id,
        abilityId,
        settings: structuredClone(settings),
        phase: 'fling',
        bornAt: engine.gameTime,
        readyAt: downAt + settings.guardSec,
        from,
        to,
        drift,
        bitesLeft: settings.bites,
        reclaim: 0,
        nextHauntAt: downAt + settings.haunt.firstSec,
        hauntIds,
    });
    makeShadowless(engine, owner, settings);
    countLoose(engine, settings);
    return shadow;
}

/** It is won back: its owner is whole again. */
export function bringShadowHome(engine: EngineContext, shadow: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn) return;
    removeShadow(engine, shadow, torn);
    raise(engine, torn.settings.homeVariable);
    const owner = engine.getUnit(torn.ownerId) ?? engine.getExiledUnit(torn.ownerId);
    if (owner) clearShadowless(owner);
    pulse(engine, shadow, HOME_COLORS, END_PULSE_RADIUS_PX, END_PULSE_SEC);
}

/** It is gone for good: its owner stays weak until {@link forgetEatenShadows}, or until `weakUntilRises` does. */
export function loseShadow(engine: EngineContext, shadow: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn) return;
    removeShadow(engine, shadow, torn);
    raise(engine, torn.settings.eatenVariable);
    const owner = engine.getUnit(torn.ownerId) ?? engine.getExiledUnit(torn.ownerId);
    const { weakUntilRises: variable } = torn.settings;
    if (variable !== undefined && owner?.hasBuff(SHADOWLESS_BUFF_TYPE)) {
        makeShadowless(engine, owner, torn.settings, { variable, above: getBattleVariable(engine, variable) });
    }
    pulse(engine, shadow, LOST_COLORS, END_PULSE_RADIUS_PX, END_PULSE_SEC);
}

/** A new cut: nobody is weak for a shadow that was eaten, and the counts start over. */
export function forgetEatenShadows(engine: EngineContext, settings: TornShadowSettings): void {
    const stillLoose = new Set(listTornShadows(engine).map(({ state }) => state.ownerId));
    for (const unit of [...engine.units, ...engine.getExiledUnits().map((record) => record.unit)]) {
        if (!stillLoose.has(unit.id)) clearShadowless(unit);
    }
    setBattleVariable(engine, settings.homeVariable, 0);
    setBattleVariable(engine, settings.eatenVariable, 0);
}

/** One bite; the last one eats it. The biter is used up by it. Nothing happens to a shadow that is still in the air. */
export function biteTornShadow(engine: EngineContext, shadow: Unit, biter: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn || torn.phase === 'fling') return;
    despawn(engine, biter);
    torn.bitesLeft -= 1;
    if (torn.bitesLeft <= 0) loseShadow(engine, shadow);
    else pulse(engine, shadow, LOST_COLORS, BITE_PULSE_RADIUS_PX, BITE_PULSE_SEC);
}
