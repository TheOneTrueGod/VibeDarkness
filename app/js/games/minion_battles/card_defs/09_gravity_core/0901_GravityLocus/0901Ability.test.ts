import { describe, expect, it, vi } from 'vitest';
import { getWindupMovementMultiplier } from '../../../abilities/windupMovement';
import { isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { EventBus } from '../../../game/EventBus';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { findPreviewDeferredSelectLabel } from '../../../game/interaction/selectTargetLookahead';
import { tickUnitActiveAbilities } from '../../../game/units/unitAbilityTick';
import { updateUnit } from '../../../game/units/unitMovementTick';
import { Gravity } from '../../../resources/Gravity';
import {
    GRAVITY_ABILITY_MODE_PULL,
    GRAVITY_ABILITY_MODE_PUSH,
    GRAVITY_CAST_MOVE_MULT,
    GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK,
    GRAVITY_LOCUS_FIELD_DURATION,
    GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE,
    GRAVITY_LOCUS_GRAVITY_COST,
    GRAVITY_LOCUS_PREFIRE_TIME,
    GRAVITY_LOCUS_PULSE_INTERVAL,
    GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE,
    GRAVITY_LOCUS_PUSH_PULSE_INTERVAL,
    GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
    GRAVITY_LOCUS_REPULSE_FINAL_NUDGE_MULT,
    GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER,
    GRAVITY_LOCUS_WIDE_LENGTH_MULT,
    GRAVITY_LOCUS_WIDE_WIDTH_MULT,
} from '../gravityConstants';
import { TerrainLayerManager } from '../../../game/TerrainLayerManager';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { GravityLocusAbility } from './0901Ability';
import {
    buildGravityLocusFieldGeometry,
    GravityLocusFieldBuff,
    getSpreadDamageForPulse,
} from '../../../buffs/GravityLocusFieldBuff';
import { computeAbilityModifiersFromResearch } from '../../../../../researchTrees/evaluator';
import {
    GRAVITY_NODE_CORE,
    GRAVITY_NODE_GRAVITY_LOCUS,
    GRAVITY_NODE_REPULSE,
    GRAVITY_NODE_WIDE_LOCUS,
    GRAVITY_TREE_ID,
    gravityTree,
} from '../../../../../researchTrees/trees/gravity';

const CARD_ID = GravityLocusAbility.id;
const LOCUS = { x: 100, y: 100 };
const TICK_DT = 0.01;

function makeCaster(initialGravity: number): Unit {
    const unit = new Unit({
        id: 'caster',
        x: 80,
        y: 100,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Caster',
        abilities: [CARD_ID],
    });
    unit.abilityRuntime[CARD_ID] = {
        currentUses: 1,
        maxUses: 1,
        recoveryChargesByType: {},
        active: true,
        replacedAbilityId: null,
    };
    const gravity = new Gravity();
    gravity.add(initialGravity);
    gravity.attach(unit, new EventBus());
    unit.resources.push(gravity);
    return unit;
}

function makeEnemy(id: string, x: number, y: number): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'dark_wolf',
        name: id,
    });
}

function makeEngine(units: Unit[], terrainManager?: TerrainManager): EngineContext {
    const eventBus = new EventBus();
    return {
        gameTime: 0,
        gameTick: 0,
        roundNumber: 1,
        eventBus,
        units,
        terrainManager: terrainManager ?? null,
        getUnit: (id: string) => units.find((u) => u.id === id),
        trackAbilityUse: vi.fn(),
        addEffectEmitter: vi.fn(),
        addEffect: vi.fn(),
    } as unknown as EngineContext;
}

function makeTerrainManager(cols: number, rows: number): TerrainManager {
    const grid = TerrainGrid.createFilledTerrain(cols, rows, CELL_SIZE, TerrainType.Grass);
    const manager = new TerrainManager(grid);
    manager.setTerrainLayers(new TerrainLayerManager());
    return manager;
}

function advanceSimulation(
    units: Unit[],
    engine: EngineContext,
    totalSeconds: number,
    abilityTickUnits: Unit[] = units,
): void {
    const steps = Math.ceil(totalSeconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
        engine.gameTime += TICK_DT;
        for (const unit of abilityTickUnits) {
            tickUnitActiveAbilities(unit, TICK_DT, engine, vi.fn());
        }
        for (const unit of units) {
            updateUnit(unit, TICK_DT, engine);
        }
    }
}

describe('GravityLocusAbility', () => {
    it('asks for the locus at the end of the windup, not before the cast starts', () => {
        const caster = makeCaster(GRAVITY_LOCUS_GRAVITY_COST);
        expect(findPreviewDeferredSelectLabel(GravityLocusAbility, caster, {} as EngineContext)).toBeNull();
    });

    it('slows the caster until the cast ends', () => {
        const end = Math.max(...GravityLocusAbility.abilityTimings.filter(isAbilityTimingInterval).map((t) => t.end));
        expect(getWindupMovementMultiplier(GravityLocusAbility, 0)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityLocusAbility, end - 0.001)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(GravityLocusAbility, end)).toBe(1);
    });

    it('defaults to pull mode when abilityMode is omitted', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 140, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
        );

        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + 1.2, [caster]);

        expect(enemy.x).toBeLessThan(140);
        expect(Math.hypot(enemy.x - LOCUS.x, enemy.y - LOCUS.y)).toBeLessThan(3);
    });

    it('push mode shoves enemies sideways, away from the aim line, without interrupting an enemy mid-windup', () => {
        // Caster at (80, 100) aims +x at the locus, so "sideways" is +/- y.
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 110, 110);
        enemy.activeAbilities = [{
            abilityId: 'windup_test',
            startTime: 0,
            targets: [],
            fired: false,
        }];
        const engine = makeEngine([caster, enemy]);
        const start = { x: enemy.x, y: enemy.y };

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
            GRAVITY_ABILITY_MODE_PUSH,
        );

        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_PUSH_PULSE_INTERVAL + 0.3, [caster]);

        expect(enemy.y - start.y).toBeCloseTo(GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE, 0);
        expect(enemy.x).toBeCloseTo(start.x, 3);
        expect(enemy.activeAbilities).toHaveLength(1);
        expect(enemy.activeAbilities[0]?.abilityId).toBe('windup_test');
    });

    it('push mode parts enemies on both sides of the aim line, pulsing every 0.5s', () => {
        const caster = makeCaster(100);
        const above = makeEnemy('above', 130, 90);
        const below = makeEnemy('below', 70, 110);
        const units = [caster, above, below];
        const engine = makeEngine(units);

        executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, GRAVITY_ABILITY_MODE_PUSH);

        // Just before the first pulse: nothing has moved.
        advanceSimulation(units, engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_PUSH_PULSE_INTERVAL - 0.05, [caster]);
        expect(above.y).toBeCloseTo(90, 3);
        expect(below.y).toBeCloseTo(110, 3);

        // Two pulses in.
        advanceSimulation(units, engine, GRAVITY_LOCUS_PUSH_PULSE_INTERVAL + 0.3, [caster]);
        expect(90 - above.y).toBeCloseTo(2 * GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE, 0);
        expect(below.y - 110).toBeCloseTo(2 * GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE, 0);
        expect(above.x).toBeCloseTo(130, 3);
        expect(below.x).toBeCloseTo(70, 3);
    });

    it('push mode covers a square centred on the locus, not a circle', () => {
        const caster = makeCaster(100);
        // Inside the square's corner (outside the old circle): (+70, +70) from the locus.
        const corner = makeEnemy('corner', LOCUS.x + 70, LOCUS.y + 70);
        // Beyond the square's far side along the aim (half length 82.5).
        const ahead = makeEnemy('ahead', LOCUS.x + 95, LOCUS.y + 10);
        const units = [caster, corner, ahead];
        const engine = makeEngine(units);

        executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, GRAVITY_ABILITY_MODE_PUSH);
        advanceSimulation(units, engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_PUSH_PULSE_INTERVAL + 0.3, [caster]);

        expect(corner.y).toBeGreaterThan(LOCUS.y + 70);
        expect(corner.hp).toBeLessThan(corner.maxHp);
        expect(ahead.y).toBeCloseTo(LOCUS.y + 10, 3);
        expect(ahead.hp).toBe(ahead.maxHp);
    });

    it('push mode deals the same total damage as pull mode', () => {
        const damageIn = (mode: string) => {
            const caster = makeCaster(100);
            const enemy = makeEnemy('enemy', LOCUS.x, LOCUS.y + 2);
            const engine = makeEngine([caster, enemy]);
            executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, mode);
            // Only the caster ticks units, so the enemy's nudges never resolve and it stays inside.
            advanceSimulation([caster], engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_FIELD_DURATION + 0.5, [caster]);
            return enemy.maxHp - enemy.hp;
        };
        expect(damageIn(GRAVITY_ABILITY_MODE_PUSH)).toBe(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
        expect(damageIn(GRAVITY_ABILITY_MODE_PULL)).toBe(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
    });

    it('pull mode draws enemies inward and they stop at the locus', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 140, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
            GRAVITY_ABILITY_MODE_PULL,
        );

        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + 1.2, [caster]);

        expect(enemy.x).toBeLessThan(140);
        expect(Math.hypot(enemy.x - LOCUS.x, enemy.y - LOCUS.y)).toBeLessThan(3);
    });

    it('push mode does not nudge enemies through rock terrain', () => {
        const terrainManager = makeTerrainManager(12, 6);
        terrainManager.grid.set(5, 3, TerrainType.Rock);

        const caster = makeCaster(100);
        const locusX = CELL_SIZE * 3.5;
        const enemyX = CELL_SIZE * 4.5;
        const rowY = CELL_SIZE * 3.5;
        // Aim straight up (-y) from below the locus, so the push runs sideways along +x into the rock.
        caster.x = locusX;
        caster.y = rowY + 60;
        const enemy = makeEnemy('enemy', enemyX, rowY);
        const engine = makeEngine([caster, enemy], terrainManager);
        const startX = enemy.x;

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { x: locusX, y: rowY } }],
            engine,
            GRAVITY_ABILITY_MODE_PUSH,
        );

        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + 1.2, [caster]);

        expect(enemy.x).toBeGreaterThan(startX);
        expect(terrainManager.isPassable(enemy.x, enemy.y)).toBe(true);
        expect(enemy.x).toBeLessThan(CELL_SIZE * 5);
    });

    it('Repulse: keeps the full field duration and detonates on expiry, damaging and knocking back enemies inside', () => {
        const caster = makeCaster(100);
        caster.abilityModifiers[CARD_ID] = {
            explosionDamageFlat: GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
            knockbackTier: GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER,
            addTags: ['GravityRepulse'],
        };
        const enemy = makeEnemy('enemy', 140, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
            GRAVITY_ABILITY_MODE_PULL,
        );

        const fieldDuration = GRAVITY_LOCUS_FIELD_DURATION;
        const startHp = enemy.hp;

        // Just before the field ends: pulled in, not yet detonated (field damage only).
        advanceSimulation(
            [caster, enemy],
            engine,
            GRAVITY_LOCUS_PREFIRE_TIME + fieldDuration - 0.05,
            [caster],
        );
        expect(startHp - enemy.hp).toBeLessThanOrEqual(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
        const hpBeforeExplosion = enemy.hp;
        const distBeforeExplosion = Math.hypot(enemy.x - LOCUS.x, enemy.y - LOCUS.y);

        // Push past expiry: detonation damages and knocks the enemy away from the locus.
        advanceSimulation([caster, enemy], engine, 0.2, [caster]);

        expect(enemy.hp).toBe(hpBeforeExplosion - GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE);
        expect(Math.hypot(enemy.x - LOCUS.x, enemy.y - LOCUS.y)).toBeGreaterThan(distBeforeExplosion + 5);
    });

    it('Repulse in push mode: the last pulse deals the explosion damage and shoves twice as far', () => {
        const caster = makeCaster(100);
        caster.abilityModifiers[CARD_ID] = {
            explosionDamageFlat: GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE,
            knockbackTier: GRAVITY_LOCUS_REPULSE_KNOCKBACK_TIER,
            addTags: ['GravityRepulse'],
        };
        const enemy = makeEnemy('enemy', LOCUS.x, LOCUS.y + 2);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, GRAVITY_ABILITY_MODE_PUSH);

        // Only the caster ticks, so earlier nudges never move the enemy: just before expiry it has taken
        // the field damage only.
        advanceSimulation([caster], engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_FIELD_DURATION - 0.05, [caster]);
        expect(enemy.maxHp - enemy.hp).toBe(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
        const hpBefore = enemy.hp;

        advanceSimulation([caster], engine, 0.1, [caster]);
        expect(enemy.hp).toBe(hpBefore - GRAVITY_LOCUS_REPULSE_EXPLOSION_DAMAGE);
        expect(enemy.nudge?.nudgeVector.y).toBeCloseTo(GRAVITY_LOCUS_PUSH_NUDGE_DISTANCE * GRAVITY_LOCUS_REPULSE_FINAL_NUDGE_MULT, 3);
    });

    it('field deals its total damage in 1-damage ticks across the duration', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 105, 100);
        const engine = makeEngine([caster, enemy]);
        const startHp = enemy.hp;

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
            GRAVITY_ABILITY_MODE_PULL,
        );

        // First pulse: a single tick, not the whole total.
        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_PULSE_INTERVAL + 0.02, [caster]);
        expect(enemy.hp).toBe(startHp - GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK);

        // Halfway: partway through the total.
        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_FIELD_DURATION / 2 - GRAVITY_LOCUS_PULSE_INTERVAL, [caster]);
        const midDamage = startHp - enemy.hp;
        expect(midDamage).toBeGreaterThan(GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK);
        expect(midDamage).toBeLessThan(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);

        // After the field ends: exactly the total, and no more.
        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_FIELD_DURATION, [caster]);
        expect(enemy.hp).toBe(startHp - GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
    });

    it('does not damage enemies outside the field', () => {
        const caster = makeCaster(100);
        const enemy = makeEnemy('enemy', 300, 100);
        const engine = makeEngine([caster, enemy]);

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
        );
        advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_FIELD_DURATION + 0.5, [caster]);

        expect(enemy.hp).toBe(enemy.maxHp);
    });

    it('getSpreadDamageForPulse spreads the total across pulses, finishing before the last pulse', () => {
        const config = { total: GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE, perTick: GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK };
        const totalPulses = Math.round(GRAVITY_LOCUS_FIELD_DURATION / GRAVITY_LOCUS_PULSE_INTERVAL);
        const perPulse = Array.from({ length: totalPulses }, (_, i) => getSpreadDamageForPulse(config, i + 1, totalPulses));

        expect(perPulse.reduce((a, b) => a + b, 0)).toBe(GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE);
        expect(perPulse.every((d) => d === 0 || d === GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK)).toBe(true);
        expect(perPulse[0]).toBe(GRAVITY_LOCUS_FIELD_DAMAGE_PER_TICK);
        expect(perPulse[totalPulses - 1]).toBe(0);
        expect(getSpreadDamageForPulse(config, totalPulses + 1, totalPulses)).toBe(0);
    });

    it('field damage config round-trips through serialization', () => {
        const buff = new GravityLocusFieldBuff(LOCUS, GRAVITY_ABILITY_MODE_PULL, 4, undefined, { total: 6, perTick: 1 });
        const restored = GravityLocusFieldBuff.fromSerialized(buff.toJSON());
        expect(restored.fieldDamage).toEqual({ total: 6, perTick: 1 });
    });

    it('field geometry and the Repulse finish round-trip through serialization', () => {
        const geometry = buildGravityLocusFieldGeometry({
            locus: LOCUS,
            mode: GRAVITY_ABILITY_MODE_PUSH,
            aimFrom: { x: 100, y: 200 },
            lengthScale: 2,
            widthScale: 1.5,
        });
        const repulse = { explosionDamage: 12, knockbackTier: 2, finish: 'finalPulse' as const, finalNudgeMult: 2 };
        const buff = new GravityLocusFieldBuff(LOCUS, GRAVITY_ABILITY_MODE_PUSH, 4, repulse, undefined, geometry);
        const restored = GravityLocusFieldBuff.fromSerialized(JSON.parse(JSON.stringify(buff.toJSON())));
        expect(restored.geometry).toEqual(geometry);
        expect(restored.repulse).toEqual(repulse);
    });

    describe('Wide Locus research', () => {
        const research = {
            [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE, GRAVITY_NODE_GRAVITY_LOCUS, GRAVITY_NODE_WIDE_LOCUS],
        };

        function wideCaster(): Unit {
            const caster = makeCaster(100);
            caster.abilityModifiers = computeAbilityModifiersFromResearch(research, undefined, [CARD_ID]);
            return caster;
        }

        it('grants the length and width scales to Gravity Locus', () => {
            const mod = wideCaster().abilityModifiers[CARD_ID];
            expect(mod?.lengthMult).toBe(GRAVITY_LOCUS_WIDE_LENGTH_MULT);
            expect(mod?.widthMult).toBe(GRAVITY_LOCUS_WIDE_WIDTH_MULT);
        });

        it('grows the pull radius by 50%', () => {
            const caster = wideCaster();
            // 110 from the locus: outside the base 82.5 radius, inside 123.75.
            const enemy = makeEnemy('enemy', LOCUS.x, LOCUS.y + 110);
            const engine = makeEngine([caster, enemy]);

            executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, GRAVITY_ABILITY_MODE_PULL);
            advanceSimulation([caster, enemy], engine, GRAVITY_LOCUS_PREFIRE_TIME + 0.5, [caster]);

            expect(enemy.y).toBeLessThan(LOCUS.y + 110);
        });

        it('grows push forward only (twice as long) and 1.5x as wide', () => {
            const caster = wideCaster();
            // Caster at (80, 100) aims +x: base square spans x 17.5..182.5; wide spans x 17.5..347.5, y +/-123.75.
            const farAhead = makeEnemy('farAhead', LOCUS.x + 200, LOCUS.y + 100);
            const behind = makeEnemy('behind', LOCUS.x - 95, LOCUS.y + 10);
            const units = [caster, farAhead, behind];
            const engine = makeEngine(units);

            executeUnitAbility(caster, GravityLocusAbility, [{ type: 'pixel', position: { ...LOCUS } }], engine, GRAVITY_ABILITY_MODE_PUSH);
            advanceSimulation(units, engine, GRAVITY_LOCUS_PREFIRE_TIME + GRAVITY_LOCUS_PUSH_PULSE_INTERVAL + 0.3, [caster]);

            expect(farAhead.y).toBeGreaterThan(LOCUS.y + 100);
            expect(behind.y).toBeCloseTo(LOCUS.y + 10, 3);
            expect(behind.hp).toBe(behind.maxHp);
        });

        it('sits at tier 12 after Gravity Locus, beside Repulse', () => {
            const node = gravityTree.nodes.find((n) => n.id === GRAVITY_NODE_WIDE_LOCUS);
            const repulse = gravityTree.nodes.find((n) => n.id === GRAVITY_NODE_REPULSE);
            expect(node?.tier).toBe(12);
            expect(node?.prereqNodeIds).toEqual([GRAVITY_NODE_GRAVITY_LOCUS]);
            expect(node?.position).not.toEqual(repulse?.position);
        });
    });

    it('casting spends gravity', () => {
        const initialGravity = GRAVITY_LOCUS_GRAVITY_COST + 5;
        const caster = makeCaster(initialGravity);
        const engine = makeEngine([caster]);

        executeUnitAbility(
            caster,
            GravityLocusAbility,
            [{ type: 'pixel', position: { ...LOCUS } }],
            engine,
        );

        expect(caster.getResource('gravity')?.current).toBe(initialGravity - GRAVITY_LOCUS_GRAVITY_COST);
    });
});
