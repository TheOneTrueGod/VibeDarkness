/**
 * Plant-form cast pose and charge facing: where a plant's cast is for its painter (`resolvePlantCastPose`,
 * `resolvePlantForm`'s `castPose`), how far the fly-trap's jaws are open for it, and a charging plant facing along
 * its lunge (`resolvePlantAim`). Pure resolvers; no Pixi.
 */
import { describe, expect, it } from 'vitest';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { ENEMY_THORNSPITTER } from '../../constants/enemyConstants';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { GameEngine } from '../GameEngine';
import type { ActiveAbility } from '../types';
import { createUnitFromSpawnConfig } from './index';
import type { Unit } from './Unit';
import { resolvePlantAim, resolvePlantCastPose, resolvePlantForm } from './unitRenderOptions';
import { flytrapJawOpen } from '../GameRenderer/renderers/plantFormVisual';

/** A ChargeAttack-shaped cast: tracking windup, plain windup, lunge, latch, reel, cooldown. */
const CHARGE_TIMINGS: AbilityTimingInterval[] = [
    { id: 'windup_tracking', start: 0, end: 1.5, abilityPhase: AbilityPhase.Windup, tags: ['tracking'] },
    { id: 'windup', start: 1.5, end: 2, abilityPhase: AbilityPhase.Windup },
    { id: 'lunge', start: 2, end: 2.3, abilityPhase: AbilityPhase.Active },
    { id: 'latch', start: 2.3, end: 3.3, abilityPhase: AbilityPhase.Active },
    { id: 'reel', start: 3.3, end: 3.8, abilityPhase: AbilityPhase.Active },
    { id: 'cooldown', start: 3.8, end: 4.8, abilityPhase: AbilityPhase.Cooldown },
];

const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

function makeEngine(): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 16, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: cell(0), y: cell(0), abilities: [] });
    return engine;
}

function addPlant(engine: GameEngine, x: number, y: number): Unit {
    const u = createUnitFromSpawnConfig({ ...ENEMY_THORNSPITTER, x, y, ownerId: 'ai', unitAITreeId: 'none' }, engine.eventBus, engine);
    engine.addUnit(u, 'initialGameSpawn');
    return u;
}

function fakeCast(castPayload: unknown, startTime = 0): ActiveAbility {
    return { abilityId: 'fake_cast', startTime, targets: [], castPayload };
}

describe('resolvePlantCastPose', () => {
    it('gives the covering interval, its phase and the windup progress', () => {
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 0)).toEqual({ timingId: 'windup_tracking', phase: 'windup', windupProgress: 0 });
        const early = resolvePlantCastPose(CHARGE_TIMINGS, 0.5)!;
        expect(early.timingId).toBe('windup_tracking');
        expect(early.windupProgress).toBeCloseTo(0.25, 6);
        // Progress runs to the end of the LAST windup interval, across the tracking split.
        const late = resolvePlantCastPose(CHARGE_TIMINGS, 1.8)!;
        expect(late).toMatchObject({ timingId: 'windup', phase: 'windup' });
        expect(late.windupProgress).toBeCloseTo(0.9, 6);
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 2.1)).toEqual({ timingId: 'lunge', phase: 'active', windupProgress: 1 });
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 2.5)).toMatchObject({ timingId: 'latch', phase: 'active' });
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 3.5)).toMatchObject({ timingId: 'reel', phase: 'active' });
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 4)).toMatchObject({ timingId: 'cooldown', phase: 'cooldown', windupProgress: 1 });
    });

    it('is null before the cast and once past its last interval', () => {
        expect(resolvePlantCastPose(CHARGE_TIMINGS, -0.1)).toBeNull();
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 4.8)).toBeNull();
        expect(resolvePlantCastPose(CHARGE_TIMINGS, 10)).toBeNull();
    });

    it('a cast with no windup reads as fully wound up', () => {
        const instant = [{ id: 'hit', start: 0, end: 0.2, abilityPhase: AbilityPhase.Active }];
        expect(resolvePlantCastPose(instant, 0.1)).toEqual({ timingId: 'hit', phase: 'active', windupProgress: 1 });
    });
});

describe('fly-trap jaws', () => {
    it('ease open over the windup, stay wide through the lunge and shut after', () => {
        expect(flytrapJawOpen(null)).toBe(0);
        const at = (t: number) => flytrapJawOpen(resolvePlantCastPose(CHARGE_TIMINGS, t));
        expect(at(0)).toBe(0);
        expect(at(0.5)).toBeGreaterThan(0);
        expect(at(0.5)).toBeLessThan(at(1.5));
        expect(at(1.999)).toBeCloseTo(1, 3);
        expect(at(2.1)).toBe(1);
        expect(at(2.5)).toBe(0); // latched: jaws shut on the victim
        expect(at(3.5)).toBe(0);
        expect(at(4)).toBe(0);
    });
});

describe('resolvePlantForm cast pose', () => {
    it('is filled from the first running cast through the timings lookup, and null without one', () => {
        const engine = makeEngine();
        const plant = addPlant(engine, cell(12), cell(8));
        const lookup = () => CHARGE_TIMINGS;
        expect(resolvePlantForm(plant, lookup)?.castPose).toBeNull(); // not casting

        plant.activeAbilities.push(fakeCast(undefined, 10));
        plant.localClockActive = true;
        plant.localTime = 10.5;
        expect(resolvePlantForm(plant, lookup)?.castPose).toMatchObject({ timingId: 'windup_tracking', phase: 'windup' });
        expect(resolvePlantForm(plant, lookup)?.castPose?.windupProgress).toBeCloseTo(0.25, 6);
        plant.localTime = 12.4;
        expect(resolvePlantForm(plant, lookup)?.castPose?.timingId).toBe('latch');
        // No lookup: no pose.
        expect(resolvePlantForm(plant)?.castPose).toBeNull();
        engine.destroy();
    });

    it('uses world time from the clock before the unit local clock has started', () => {
        const engine = makeEngine();
        const plant = addPlant(engine, cell(12), cell(8));
        plant.localClockActive = false;
        plant.activeAbilities.push(fakeCast(undefined, 1));
        expect(resolvePlantForm(plant, () => CHARGE_TIMINGS)?.castPose).toBeNull();
        expect(resolvePlantForm(plant, () => CHARGE_TIMINGS, { gameTime: 3.1 })?.castPose?.timingId).toBe('lunge');
        engine.destroy();
    });
});

describe('resolvePlantAim charge facing', () => {
    it('faces along a charge in progress, ahead of the AI target', () => {
        const engine = makeEngine();
        const plant = addPlant(engine, cell(12), cell(8));
        const other = addPlant(engine, cell(12), cell(4)); // straight up the screen
        const lookup = (id: string) => engine.getUnit(id);
        (plant.aiContext as { targetUnitId?: string }).targetUnitId = other.id;
        expect(resolvePlantAim(plant, lookup)).toBeCloseTo(-Math.PI / 2, 6);

        plant.activeAbilities.push(fakeCast({ targetId: other.id, chargeDirX: 0, chargeDirY: 1 }));
        expect(resolvePlantAim(plant, lookup)).toBeCloseTo(Math.PI / 2, 6);
        engine.destroy();
    });

    it('a zero charge direction falls through, and a telegraphed target still wins', () => {
        const engine = makeEngine();
        const plant = addPlant(engine, cell(12), cell(8));
        const lookup = (id: string) => engine.getUnit(id);
        plant.activeAbilities.push(fakeCast({ chargeDirX: 0, chargeDirY: 0 }));
        expect(resolvePlantAim(plant, lookup)).toBeNull();

        plant.activeAbilities.length = 0;
        plant.activeAbilities.push(fakeCast({ chargeDirX: 1, chargeDirY: 0, telegraphTargetX: plant.x, telegraphTargetY: plant.y - 50 }));
        expect(resolvePlantAim(plant, lookup)).toBeCloseTo(-Math.PI / 2, 6);
        engine.destroy();
    });
});
