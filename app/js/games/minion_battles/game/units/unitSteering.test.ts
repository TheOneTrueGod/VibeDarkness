/**
 * Unit steering: walking by a held direction (`unit.steer`) instead of along a path. It shares speed, walls,
 * tethers and cell crowding with path walking, and nothing but `setUnitSteer` ends it.
 */
import { describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { WINDUP_MOVEMENT_MULTIPLIERS } from '../../abilities/windupMovement';
import { StunnedBuff } from '../../buffs/StunnedBuff';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { EventBus } from '../EventBus';
import { resetGameObjectIdCounter } from '../GameObject';
import { CellOccupancyManager } from '../managers/CellOccupancyManager';
import type { EngineContext } from '../EngineContext';
import type { SteerDirection } from '../realtime/realtimeTypes';
import type { ActiveAbility } from '../types';
import { Unit } from './Unit';
import { getUnitTravelSpeedPx, updateUnit } from './unitMovementTick';
import { setUnitSteer } from './unitSteering';

const DT = 1 / 60;
const SPEED = 90;
const STEP = SPEED * DT;
const cell = (c: number) => c * CELL_SIZE + CELL_SIZE / 2;

/** A cast whose whole one-second windup slows its caster to the `heavy` preset. */
const SLOW_CAST_ID = 'test_steering_slow_cast';
registerAbilityForTest(defineAbility({
    id: SLOW_CAST_ID,
    name: 'Slow Cast',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 1,
    windupMovement: 'heavy',
    targets: [],
    abilityTimings: [{ id: 'windup', start: 0, end: 1, abilityPhase: AbilityPhase.Windup }],
    getTooltipText: () => ['Slow cast'],
    getRange: () => ({ minRange: 0, maxRange: 100 }),
}));

/** Swarmlings are occupancy-managed: three of them fill a cell. Target dummies are not managed. */
function makeUnit(x: number, y: number, characterId = 'target_dummy', id = 'u1'): Unit {
    return new Unit({
        id, x, y, hp: 10, maxHp: 10, speed: SPEED, teamId: 'player', ownerId: 'p1', characterId, name: id, abilities: [],
    });
}

function makeEngine(units: Unit[], rocks: [number, number][] = []) {
    const grid = new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass);
    for (const [col, row] of rocks) grid.set(col, row, TerrainType.Rock);
    const cellOccupancyManager = new CellOccupancyManager();
    cellOccupancyManager.rebuild(units);
    return {
        gameTime: 0,
        roundNumber: 1,
        terrainManager: new TerrainManager(grid),
        eventBus: new EventBus(),
        units,
        cellOccupancyManager,
        getUnit: (id: string) => units.find((u) => u.id === id),
    };
}

function fillCell(col: number, row: number): Unit[] {
    return [5, 10, 15].map((offset, i) =>
        makeUnit(col * CELL_SIZE + offset, row * CELL_SIZE + offset, 'swarmling', `blocker_${col}_${row}_${i}`));
}

function steerFor(unit: Unit, dir: SteerDirection | null, ticks: number, engine: unknown): void {
    setUnitSteer(unit, dir);
    for (let i = 0; i < ticks; i++) updateUnit(unit, DT, engine);
}

describe('setUnitSteer', () => {
    it('a direction replaces the current walk and ends a paused one', () => {
        const unit = makeUnit(cell(5), cell(5));
        unit.setMovement([{ col: 9, row: 5 }], undefined, 0);
        unit.movementPaused = true;

        setUnitSteer(unit, { x: 0, y: -1 });

        expect(unit.steer).toEqual({ x: 0, y: -1 });
        expect(unit.movement).toBeNull();
        expect(unit.walkIntent).toBeNull();
        expect(unit.movementPaused).toBe(false);
    });

    it('null and a zero direction only stop the steering', () => {
        for (const release of [null, { x: 0, y: 0 } as const]) {
            const unit = makeUnit(cell(5), cell(5));
            unit.steer = { x: 1, y: 0 };
            unit.setMovement([{ col: 9, row: 5 }], undefined, 0);

            setUnitSteer(unit, release);

            expect(unit.steer).toBeNull();
            expect(unit.movement).not.toBeNull();
        }
    });
});

describe('steered walking', () => {
    it('walks straight at walking speed, stops on release and keeps its heading', () => {
        const unit = makeUnit(cell(5), cell(5));
        const engine = makeEngine([unit]);

        steerFor(unit, { x: 1, y: 0 }, 30, engine);
        expect(unit.x).toBeCloseTo(cell(5) + 30 * STEP, 5);
        expect(unit.y).toBe(cell(5));
        expect(unit.lastMoveHeading).toEqual({ x: 1, y: 0 });

        const stoppedAt = unit.x;
        steerFor(unit, null, 10, engine);
        expect(unit.x).toBe(stoppedAt);
        expect(unit.lastMoveHeading).toEqual({ x: 1, y: 0 });
    });

    it('a diagonal covers the same distance as a straight line', () => {
        const unit = makeUnit(cell(5), cell(5));
        steerFor(unit, { x: 1, y: -1 }, 30, makeEngine([unit]));

        expect(Math.hypot(unit.x - cell(5), unit.y - cell(5))).toBeCloseTo(30 * STEP, 5);
        expect(unit.x - cell(5)).toBeCloseTo(cell(5) - unit.y, 5);
    });

    it('counts as walking for step planning', () => {
        const unit = makeUnit(cell(5), cell(5));
        const engine = makeEngine([unit]) as unknown as EngineContext;
        expect(getUnitTravelSpeedPx(unit, engine)).toBe(0);
        setUnitSteer(unit, { x: 1, y: 0 });
        expect(getUnitTravelSpeedPx(unit, engine)).toBe(SPEED);
    });

    it('slides along a wall on a diagonal and stops head-on', () => {
        const wall: [number, number][] = Array.from({ length: 20 }, (_, col) => [col, 4]);

        const slider = makeUnit(cell(5), cell(5));
        steerFor(slider, { x: 1, y: -1 }, 60, makeEngine([slider], wall));
        expect(slider.x).toBeCloseTo(cell(5) + 60 * STEP * Math.SQRT1_2, 5);
        expect(Math.floor(slider.y / CELL_SIZE)).toBe(5);

        const blocked = makeUnit(cell(5), cell(5));
        steerFor(blocked, { x: 0, y: -1 }, 60, makeEngine([blocked], wall));
        expect(blocked.x).toBe(cell(5));
        expect(Math.floor(blocked.y / CELL_SIZE)).toBe(5);
        expect(blocked.steer).toEqual({ x: 0, y: -1 });
        expect(blocked.pathInvalidated).toBe(false);
    });

    it('does not leave the map', () => {
        const unit = makeUnit(cell(0), cell(0));
        steerFor(unit, { x: -1, y: -1 }, 60, makeEngine([unit]));
        expect(unit.x).toBeGreaterThanOrEqual(0);
        expect(unit.y).toBeGreaterThanOrEqual(0);
    });
});

describe('steering into a full cell', () => {
    it('holds in front of it without a path, and walks on once there is room', () => {
        const unit = makeUnit(6 * CELL_SIZE - 1, cell(5), 'swarmling');
        const blockers = fillCell(6, 5);
        const engine = makeEngine([unit, ...blockers]);

        steerFor(unit, { x: 1, y: 0 }, 10, engine);
        expect(unit.x).toBe(6 * CELL_SIZE - 1);
        expect(unit.movement).toBeNull();
        expect(unit.steer).toEqual({ x: 1, y: 0 });

        engine.cellOccupancyManager.rebuild([unit]);
        updateUnit(unit, DT, engine);
        expect(unit.x).toBeGreaterThan(6 * CELL_SIZE);
    });

    it('a diagonal gets past on the axis that stays clear', () => {
        const unit = makeUnit(6 * CELL_SIZE - 0.5, cell(5), 'swarmling');
        const engine = makeEngine([unit, ...fillCell(6, 5)]);

        steerFor(unit, { x: 1, y: -1 }, 5, engine);

        expect(unit.x).toBe(6 * CELL_SIZE - 0.5);
        expect(unit.y).toBeCloseTo(cell(5) - 5 * STEP * Math.SQRT1_2, 5);
        expect(unit.movement).toBeNull();
    });

    it('a steered unit in an overfull cell gets no escape path', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const crowd = [0, 1, 2, 3].map((i) => makeUnit(cell(5) - 6 + i * 4, cell(4), 'swarmling', `s${i}`));
        for (const unit of crowd) engine.addUnit(unit);
        const [steered, standing] = crowd as [Unit, Unit];
        setUnitSteer(steered, { x: 0, y: 1 });

        engine.stepSimulationFixedTicks(1);

        expect(steered.walkIntent).toBeNull();
        expect(steered.movement).toBeNull();
        expect(standing.walkIntent).not.toBeNull();
        engine.destroy();
    });
});

describe('what interrupts and slows steering', () => {
    it('a stunned unit stands still and walks on by itself afterwards', () => {
        const unit = makeUnit(cell(5), cell(5));
        const engine = makeEngine([unit]);
        unit.addBuff(new StunnedBuff(1), 0, 1);

        steerFor(unit, { x: 1, y: 0 }, 10, engine);
        expect(unit.x).toBe(cell(5));

        unit.buffs = [];
        updateUnit(unit, DT, engine);
        expect(unit.x).toBeCloseTo(cell(5) + STEP, 5);
    });

    it('an ability that owns the body holds the walk, even one that clears movement', () => {
        const unit = makeUnit(cell(5), cell(5));
        const engine = makeEngine([unit]);
        setUnitSteer(unit, { x: 1, y: 0 });

        unit.claimAbilityMovement();
        unit.clearMovement();
        updateUnit(unit, DT, engine);
        expect(unit.x).toBe(cell(5));

        unit.abilityOwnsMovementThisTick = false;
        updateUnit(unit, DT, engine);
        expect(unit.x).toBeCloseTo(cell(5) + STEP, 5);
    });

    it('walks at the slowed speed during a cast', () => {
        const unit = makeUnit(cell(5), cell(5));
        unit.activeAbilities.push({ abilityId: SLOW_CAST_ID, startTime: 0, targets: [] } as unknown as ActiveAbility);

        steerFor(unit, { x: 1, y: 0 }, 10, makeEngine([unit]));

        expect(unit.x).toBeCloseTo(cell(5) + 10 * STEP * WINDUP_MOVEMENT_MULTIPLIERS.heavy, 5);
    });
});

describe('steering in a checkpoint', () => {
    it('is saved only when set, and a restored unit keeps walking the same way', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const unit = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: cell(5), y: cell(4), abilities: [] });
        expect('steer' in unit.toJSON()).toBe(false);

        setUnitSteer(unit, { x: 1, y: -1 });
        const restored = Unit.fromJSON(JSON.parse(JSON.stringify(unit.toJSON())), new EventBus());
        expect(restored.steer).toEqual({ x: 1, y: -1 });

        updateUnit(unit, DT, engine);
        updateUnit(restored, DT, engine);
        expect({ x: restored.x, y: restored.y }).toEqual({ x: unit.x, y: unit.y });
        engine.destroy();
    });

    it('drops a steer value it cannot read', () => {
        const data = makeUnit(cell(5), cell(5)).toJSON();
        for (const steer of [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1 }, 'up', null]) {
            expect(Unit.fromJSON({ ...data, steer }, new EventBus()).steer).toBeNull();
        }
    });
});
