/**
 * What the rest of the game may do with torn shadows (`game/units/components/tornShadow.ts`): cut one loose, bite it,
 * bring it home, give it back. The only way a shadow comes or goes, so its owner's weakness and the two counts always
 * fit.
 *
 * The counts are battle variables: how many are loose (always counted afresh), and how many came home since
 * `startShadowCount`. One that is replaced by a new cut, or given back (`freeShadow`), did not come home.
 *
 * On the owner's team, but nobody's to fight for: a shadow is `Intangible` (no attack, heal or ally ability can pick it,
 * no enemy sees it as one) and belongs to the AI, so a party is defeated although one is still loose.
 */

import { ShadowlessBuff, SHADOWLESS_BUFF_TYPE } from '../../buffs/ShadowlessBuff';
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
import { loseLife } from '../units/lifeLoss';
import { spawnUnit } from '../units/spawning/spawnUnit';
import type { Unit } from '../units/Unit';
import { UnitTag } from '../units/unitTag';
import { findShadowLanding } from './tornShadowLanding';
import { shadowBiteEffects } from './tornShadowVfx';

export { listTornShadows, type LooseShadow } from '../units/components/tornShadow';

const HOME_COLORS = [0xf0fdfa, 0x99f6e4, 0x2dd4bf];
const BITE_COLORS = [0xd9ccff, 0x8b5cf6, 0x2e1065];
const FREED_COLORS = [0xf5f3ff, 0xd9ccff, 0x8b5cf6];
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

function makeShadowless(engine: EngineContext, unit: Unit, { weakness }: TornShadowSettings): void {
    clearShadowless(unit);
    unit.addBuff(new ShadowlessBuff(weakness), engine.gameTime, engine.roundNumber);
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
 * or there is nowhere for it to go. For a new cut call {@link startShadowCount} first, once for the whole party.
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
        reclaim: 0,
        nextHauntAt: downAt + settings.haunt.firstSec,
        hauntIds,
        ...(settings.freeWhenRises !== undefined ? { freeAbove: getBattleVariable(engine, settings.freeWhenRises) } : {}),
    });
    makeShadowless(engine, owner, settings);
    countLoose(engine, settings);
    return shadow;
}

/** It is gone, and its owner is whole again. */
function giveBack(engine: EngineContext, shadow: Unit, torn: TornShadowState): void {
    removeShadow(engine, shadow, torn);
    const owner = engine.getUnit(torn.ownerId) ?? engine.getExiledUnit(torn.ownerId);
    if (owner) clearShadowless(owner);
}

/** It is won back. */
export function bringShadowHome(engine: EngineContext, shadow: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn) return;
    giveBack(engine, shadow, torn);
    raise(engine, torn.settings.homeVariable);
    pulse(engine, shadow, HOME_COLORS, END_PULSE_RADIUS_PX, END_PULSE_SEC);
}

/** Whether the variable of `freeWhenRises` has risen since it was cut. */
export function isFreeAgain(engine: EngineContext, { settings, freeAbove }: TornShadowState): boolean {
    const { freeWhenRises } = settings;
    return freeWhenRises !== undefined && getBattleVariable(engine, freeWhenRises) > (freeAbove ?? 0);
}

/** Its owner has it back without having won it: that does not count as come home. */
export function freeShadow(engine: EngineContext, shadow: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn) return;
    giveBack(engine, shadow, torn);
    pulse(engine, shadow, FREED_COLORS, END_PULSE_RADIUS_PX, END_PULSE_SEC);
}

/** A new cut: the count of those that came home starts over. */
export function startShadowCount(engine: EngineContext, { homeVariable }: TornShadowSettings): void {
    setBattleVariable(engine, homeVariable, 0);
}

/** What a bite takes from the owner (`biteTakes`), while they are in play. They see where it comes from. */
function hurtOwner(engine: EngineContext, shadow: Unit, biter: Unit, { ownerId, abilityId, settings }: TornShadowState): void {
    const owner = engine.getUnit(ownerId);
    const pays = settings.biteTakes && owner?.isAlive() ? owner : null;
    for (const effect of shadowBiteEffects(shadow, pays)) engine.addEffect(effect);
    if (!settings.biteTakes || !pays) return;
    pulse(engine, pays, BITE_COLORS, BITE_PULSE_RADIUS_PX, BITE_PULSE_SEC);
    loseLife(pays, settings.biteTakes, engine.eventBus, { sourceUnitId: biter.id, source: { kind: 'ability', abilityId } });
}

/**
 * One bite: it costs the owner what `biteTakes` says, and the biter is used up by it. The shadow itself takes no harm.
 * Nothing happens to one that is still in the air.
 */
export function biteTornShadow(engine: EngineContext, shadow: Unit, biter: Unit): void {
    const torn = tornShadowOf(shadow);
    if (!torn || torn.phase === 'fling') return;
    despawn(engine, biter);
    hurtOwner(engine, shadow, biter, torn);
}
