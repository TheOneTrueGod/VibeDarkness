/**
 * Husk Grasp on a full engine tick: the windup tracks its target for the first half and then holds its aim, and
 * the lunge grabs the first enemy hit (through blocks), holds it, then deals the release damage and throws it.
 * Also covers the grab CC's edge cases: either unit dying, the grabber being CC'd, the victim being knocked away,
 * the post-grab immunity window, draw order and serialization.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { createUnitFromSpawnConfig } from '../../../game/units';
import type { Unit } from '../../../game/units/Unit';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import {
    buildPrimaryTimelineSegments,
    normalizeAbilityTimingsToIntervals,
    AbilityPhase,
} from '../../../abilities/abilityTimings';
import { CHARGE_TRACKING_INTERVAL_ID } from '../../../abilities/templates/ChargeAttack';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE, GRAB_IMMUNE_BUFF_TYPE } from '../../../buffs/grabBuffTypes';
import { TIME_DILATION_BUFF_TYPE, type TimeDilationBuff } from '../../../buffs/TimeDilationBuff';
import { MIASMA_GRAB_SLOW_SEC, MIASMA_SLOW_SOURCE_ID, MIASMA_SLOW_TEMPO } from '../../../game/terrainEffects/terrainEffectDefs';
import { buffFromJSON } from '../../../buffs/buffRegistry';
import { GrabbedBuff } from '../../../buffs/GrabBuffs';
import { tryApplyHardCcStun } from '../../../crowdControl/tryApplyHardCcStun';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../../crowdControl/knockbackKeywords';
import { isDrawnAboveGrabPartner } from '../../../crowdControl/grab/grabRuntime';
import { tryApplyGrab } from '../../../crowdControl/grab/tryApplyGrab';
import { GRAB_CONVERGE_PUFF_EFFECT_TYPE, GRAB_IMMUNITY_TICKS } from '../../../crowdControl/grab/grabTypes';
import { isCrowdSpacingExempt } from '../../../game/crowdSpacing/shared/crowdSpacingParticipation';
import { getUnitControlState } from '../../../game/units/unitControlState';
import {
    HUSK_GRASP_ABILITY_ID,
    HUSK_GRASP_GRAB,
    HUSK_GRASP_GRAB_DAMAGE,
    HUSK_GRASP_HOLD_SEC,
    HuskGraspAbility,
} from './1101Ability';

const GRID = 20;
const ROW = 10;
const HUSK_COL = 5;
const PLAYER_ID = 'p1';
const TICKS_PER_SEC = 60;
const RAISE_SHIELD_ID = '0104';

const centre = (cell: number) => (cell + 0.5) * CELL_SIZE;

function setupEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: PLAYER_ID, randomSeed: 1, terrainManager: new TerrainManager(grid), aiControllerId: null });
    engine.setMissionLightConfig(false, 0);
    return engine;
}

/** A Husk with only Husk Grasp (no Miasma gas to muddy HP checks) and no AI. */
function addHusk(engine: GameEngine, x = centre(HUSK_COL), y = centre(ROW)): Unit {
    const husk = createUnitFromSpawnConfig(
        { ...ENEMY_HUSK, x, y, ownerId: 'ai', unitAITreeId: 'none', abilities: [HUSK_GRASP_ABILITY_ID] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(husk, 'initialGameSpawn');
    return husk;
}

function addPlayer(engine: GameEngine, x: number, y = centre(ROW), abilities: string[] = []): Unit {
    const player = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x, y, teamId: 'player', ownerId: PLAYER_ID, abilities },
        engine.eventBus,
        engine,
    );
    engine.addUnit(player, 'initialGameSpawn');
    return player;
}

/** AI-style order: a ground aim taken from a unit, which keeps that unit's id for tracking. */
function grasp(engine: GameEngine, husk: Unit, target: Unit): void {
    executeUnitAbility(
        husk,
        getAbility(HUSK_GRASP_ABILITY_ID)!,
        [{ type: 'pixel', position: { x: target.x, y: target.y }, trackUnitId: target.id }],
        engine,
    );
}

function stepTicks(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

function stepSeconds(engine: GameEngine, seconds: number): void {
    stepTicks(engine, Math.round(seconds * TICKS_PER_SEC));
}

/** Step until `done` holds (or fail after `maxSeconds`). */
function stepUntil(engine: GameEngine, done: () => boolean, maxSeconds = 4): void {
    for (let i = 0; i < maxSeconds * TICKS_PER_SEC; i++) {
        if (done()) return;
        stepTicks(engine, 1);
    }
    throw new Error('condition never held');
}

const isGrabbed = (u: Unit) => u.hasBuff(GRABBED_BUFF_TYPE);

/** Cast Husk Grasp at an adjacent player and step until the grab lands. */
function grabbedPair(): { engine: GameEngine; husk: Unit; player: Unit } {
    const engine = setupEngine();
    const husk = addHusk(engine);
    const player = addPlayer(engine, centre(HUSK_COL + 2));
    grasp(engine, husk, player);
    stepUntil(engine, () => isGrabbed(player));
    return { engine, husk, player };
}

describe('Husk Grasp timeline', () => {
    it('is a juggernaut for the whole windup but not the cooldown', () => {
        const intervals = normalizeAbilityTimingsToIntervals(HuskGraspAbility.abilityTimings);
        const windup = intervals.filter((it) => it.abilityPhase === AbilityPhase.Windup);
        expect(windup.length).toBeGreaterThan(0);
        expect(windup.every((it) => it.tags?.includes('juggernaut'))).toBe(true);
        const cooldown = intervals.find((it) => it.abilityPhase === AbilityPhase.Cooldown)!;
        expect(cooldown.tags ?? []).not.toContain('juggernaut');
    });

    it('tracks for the first half of the windup, drawn as a tracking segment', () => {
        const intervals = normalizeAbilityTimingsToIntervals(HuskGraspAbility.abilityTimings);
        const tracking = intervals.find((it) => it.id === CHARGE_TRACKING_INTERVAL_ID)!;
        expect(tracking.tags).toContain('tracking');
        expect(tracking.start).toBe(0);
        expect(tracking.end).toBeCloseTo(0.75);
        const segments = buildPrimaryTimelineSegments(intervals);
        // Juggernaut frames take over the display colour for the whole windup; tracking still runs from its tag.
        expect(segments[0]!.phaseId).toBe('defensive');
    });
});

describe('Husk Grasp tracking', () => {
    it('follows a target that moves during the tracking half of the windup', () => {
        const engine = setupEngine();
        const husk = addHusk(engine);
        const player = addPlayer(engine, centre(HUSK_COL + 2));
        grasp(engine, husk, player);
        stepSeconds(engine, 0.2);
        player.y += CELL_SIZE; // still tracking: the lunge turns to follow
        stepUntil(engine, () => isGrabbed(player));
        expect(husk.hasBuff(GRABBING_BUFF_TYPE)).toBe(true);
        engine.destroy();
    });

    it('holds its aim after the tracking half, so stepping off the line escapes', () => {
        const engine = setupEngine();
        const husk = addHusk(engine);
        const player = addPlayer(engine, centre(HUSK_COL + 2));
        const hp0 = player.hp;
        grasp(engine, husk, player);
        stepSeconds(engine, 1);
        player.y += CELL_SIZE * 2; // past the tracking window: the aim no longer follows
        stepSeconds(engine, 3);
        expect(player.hp).toBe(hp0);
        expect(isGrabbed(player)).toBe(false);
        engine.destroy();
    });
});

describe('Husk Grasp grab', () => {
    it('holds the victim on the Husk, then deals the release damage and throws it', () => {
        const { engine, husk, player } = grabbedPair();
        const hp0 = player.hp;
        // Held: same position, neither can act, gas closes in.
        stepTicks(engine, 2);
        expect(player.x).toBe(husk.x);
        expect(player.y).toBe(husk.y);
        expect(player.canAct()).toBe(false);
        expect(husk.canAct()).toBe(false);
        expect(isCrowdSpacingExempt(player)).toBe(true);
        expect(engine.effects.filter((e) => e.active && e.effectType === GRAB_CONVERGE_PUFF_EFFECT_TYPE).length)
            .toBe(HUSK_GRASP_GRAB.converge!.count);
        expect(player.hp).toBe(hp0);

        stepUntil(engine, () => !isGrabbed(player), HUSK_GRASP_HOLD_SEC + 0.5);
        expect(player.hp).toBe(hp0 - HUSK_GRASP_GRAB_DAMAGE);
        const slow = player.buffs.find((b) => b._type === TIME_DILATION_BUFF_TYPE) as TimeDilationBuff;
        expect(slow.sourceId).toBe(MIASMA_SLOW_SOURCE_ID);
        expect(slow.timeModifier.tempo).toBe(MIASMA_SLOW_TEMPO);
        expect(slow.timeModifier.focal).toBeUndefined();
        expect(slow.duration).toEqual({ value: MIASMA_GRAB_SLOW_SEC, unit: 'seconds' });
        expect(slow.clock).toBe('world');
        expect(husk.hasBuff(GRABBING_BUFF_TYPE)).toBe(false);
        expect(player.isInKnockback()).toBe(true);
        stepSeconds(engine, 0.6);
        expect(Math.hypot(player.x - husk.x, player.y - husk.y)).toBeGreaterThan(CELL_SIZE);
        engine.destroy();
    });

    it('leaves the thrown victim unhittable until it lands, then hittable again', () => {
        const { engine, player } = grabbedPair();
        stepUntil(engine, () => !isGrabbed(player), HUSK_GRASP_HOLD_SEC + 0.5);
        const airTime = HUSK_GRASP_GRAB.release.throw!.airTime;
        expect(player.knockback?.iFramesWhileAirborne).toBe(true);
        expect(player.hasIFrames(engine.gameTime)).toBe(true);
        stepUntil(engine, () => (player.knockback?.knockbackElapsed ?? Infinity) >= airTime, airTime + 0.2);
        expect(player.hasIFrames(engine.gameTime)).toBe(false);
        engine.destroy();
    });

    it('beats a block: a shield raised toward the Husk is cancelled and the grab lands', () => {
        const engine = setupEngine();
        const husk = addHusk(engine);
        const player = addPlayer(engine, centre(HUSK_COL + 2), centre(ROW), [RAISE_SHIELD_ID]);
        grasp(engine, husk, player);
        stepSeconds(engine, 1.2);
        executeUnitAbility(player, getAbility(RAISE_SHIELD_ID)!, [{ type: 'pixel', position: { x: husk.x, y: husk.y } }], engine);
        stepTicks(engine, 1);
        expect(player.activeAbilities.some((a) => a.abilityId === RAISE_SHIELD_ID)).toBe(true);
        stepUntil(engine, () => isGrabbed(player));
        expect(player.activeAbilities.some((a) => a.abilityId === RAISE_SHIELD_ID)).toBe(false);
        engine.destroy();
    });

    it('releases the victim without damage when the Husk dies mid-grab', () => {
        const { engine, husk, player } = grabbedPair();
        const hp0 = player.hp;
        husk.takeDamage(husk.hp + 100, player.id, engine.eventBus);
        stepTicks(engine, 2);
        expect(isGrabbed(player)).toBe(false);
        expect(player.hasBuff(GRAB_IMMUNE_BUFF_TYPE)).toBe(true);
        stepSeconds(engine, HUSK_GRASP_HOLD_SEC + 0.5);
        expect(player.hp).toBe(hp0);
        expect(engine.effects.some((e) => e.active && e.effectType === GRAB_CONVERGE_PUFF_EFFECT_TYPE)).toBe(false);
        engine.destroy();
    });

    it('frees the Husk when the victim dies mid-grab', () => {
        const { engine, husk, player } = grabbedPair();
        player.takeDamage(player.hp + 100, husk.id, engine.eventBus);
        stepTicks(engine, 2);
        expect(husk.hasBuff(GRABBING_BUFF_TYPE)).toBe(false);
        engine.destroy();
    });

    it('lets go when the Husk is stunned', () => {
        const { engine, husk, player } = grabbedPair();
        const hp0 = player.hp;
        expect(tryApplyHardCcStun(husk, 1, engine).outcome).toBe('applied');
        stepTicks(engine, 1);
        expect(isGrabbed(player)).toBe(false);
        expect(husk.hasBuff(GRABBING_BUFF_TYPE)).toBe(false);
        stepSeconds(engine, HUSK_GRASP_HOLD_SEC + 0.5);
        expect(player.hp).toBe(hp0);
        engine.destroy();
    });

    it('lets go when the victim is knocked out of its hands', () => {
        const { engine, husk, player } = grabbedPair();
        const source = { unitId: 'ally', abilityId: 'test' };
        tryApplyKnockbackByTier(player, 3, source, player.x - 10, player.y, knockbackCtxFromEngine(engine));
        stepTicks(engine, 1);
        expect(isGrabbed(player)).toBe(false);
        expect(husk.hasBuff(GRABBING_BUFF_TYPE)).toBe(false);
        engine.destroy();
    });

    it('cannot grab the same unit again for the immunity ticks after a grab ends', () => {
        const { engine, husk, player } = grabbedPair();
        husk.takeDamage(husk.hp + 100, player.id, engine.eventBus);
        stepTicks(engine, 1);
        const other = addHusk(engine, player.x - CELL_SIZE, player.y);
        expect(tryApplyGrab(player, other, HUSK_GRASP_GRAB, HUSK_GRASP_ABILITY_ID, engine).outcome).toBe('immune');
        stepTicks(engine, GRAB_IMMUNITY_TICKS);
        expect(player.hasBuff(GRAB_IMMUNE_BUFF_TYPE)).toBe(false);
        expect(tryApplyGrab(player, other, HUSK_GRASP_GRAB, HUSK_GRASP_ABILITY_ID, engine).outcome).toBe('grabbed');
        engine.destroy();
    });

    it('cannot grab a unit that is already held', () => {
        const { engine, player } = grabbedPair();
        const other = addHusk(engine, player.x, player.y + CELL_SIZE);
        expect(tryApplyGrab(player, other, HUSK_GRASP_GRAB, HUSK_GRASP_ABILITY_ID, engine).outcome).toBe('immune');
        engine.destroy();
    });

    it('draws the smaller unit of the pair on top', () => {
        const { engine, husk, player } = grabbedPair();
        const smaller = player.radius <= husk.radius ? player : husk;
        const larger = smaller === player ? husk : player;
        expect(isDrawnAboveGrabPartner(smaller, engine)).toBe(true);
        expect(isDrawnAboveGrabPartner(larger, engine)).toBe(false);
        engine.destroy();
    });

    it('shows both units as controlled on the timeline until the release', () => {
        const { engine, husk, player } = grabbedPair();
        const victim = getUnitControlState(player, engine)!;
        const holder = getUnitControlState(husk, engine)!;
        expect(victim.label).toBe('Grabbed');
        expect(holder.label).toBe('Grabbing');
        expect(holder.until).toBeCloseTo(victim.until);
        expect(victim.until - engine.gameTime).toBeGreaterThan(0);
        expect(victim.until - engine.gameTime).toBeLessThanOrEqual(HUSK_GRASP_HOLD_SEC);
        stepUntil(engine, () => !isGrabbed(player), HUSK_GRASP_HOLD_SEC + 0.5);
        expect(getUnitControlState(husk, engine)).toBeNull();
        engine.destroy();
    });

    it('labels a stunned unit Stunned on the timeline', () => {
        const engine = setupEngine();
        const player = addPlayer(engine, centre(HUSK_COL));
        tryApplyHardCcStun(player, 1, engine);
        const state = getUnitControlState(player, engine)!;
        expect(state.label).toBe('Stunned');
        expect(state.until - engine.gameTime).toBeGreaterThan(0.5);
        engine.destroy();
    });

    it('round-trips the held state through buff JSON', () => {
        const { engine, husk, player } = grabbedPair();
        const buff = player.buffs.find((b) => b._type === GRABBED_BUFF_TYPE)!;
        const copy = buffFromJSON(buff.toJSON()) as GrabbedBuff;
        expect(copy).toBeInstanceOf(GrabbedBuff);
        expect(copy.grabberId).toBe(husk.id);
        expect(copy.grabDefId).toBe(HUSK_GRASP_GRAB.id);
        expect(copy.blocksActing).toBe(true);
        engine.destroy();
    });
});
