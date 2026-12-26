/**
 * Floor Triggers director on a real GameEngine: a plate that raises a battle variable and a ring that chains. The tests
 * about who sets one off tick only the directors, so nobody moves; the ones about chains run whole engine ticks.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { WARDEN_STAKE_HITS } from '../../../card_defs/12_enemy_warden/wardenConstants';
import { IRON_RING } from '../../../card_defs/20_castle_traps/trapConstants';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { chainUnit } from '../../chains/chainOps';
import { FIXED_DT } from '../../gameConstants';
import { GameEngine } from '../../GameEngine';
import { chainOn } from '../../units/components/chainBind';
import type { Unit } from '../../units/Unit';
import { UnitTag } from '../../units/unitTag';
import {
    FLOOR_TRIGGERS_DIRECTOR,
    type FloorTrigger,
    type FloorTriggersDirectorConfig,
    type FloorTriggersState,
    type SpentTrigger,
} from './floorTriggersDirector';

const COLS = 16;
const ROWS = 10;
const ID = 'floor';
const CUE = 'cue';
const START = 'start';
const STOP = 'stop';
const TEST_DODGE_ID = 'floor_triggers_test_dodge';
const CREATURE_ID = 'creature';
/** Room for a tick or two, so a time is not read off on the very tick something happens. */
const SLACK = 0.1;

const FAR = { col: 3, row: 8 };
const PLATE_CELL = { col: 4, row: 4 };
const RING_CELL = { col: 10, row: 4 };

const PLATE: FloorTrigger = {
    id: 'plate',
    look: 'plate',
    area: { ...PLATE_CELL, cols: 1, rows: 1 },
    effect: { kind: 'cue', variable: CUE },
    resetSec: 2,
};
const HOLD_SEC = 3;
const RING: FloorTrigger = {
    id: 'ring',
    look: 'ring',
    area: { ...RING_CELL, cols: 1, rows: 1 },
    effect: { ...IRON_RING, lengthPx: 3 * CELL_SIZE, holdSec: HOLD_SEC },
    resetSec: 1.5,
};

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** A hero and a creature of the enemies' who stands where it is put, both off every trigger. */
function setup(
    triggers: readonly FloorTrigger[] = [PLATE, RING],
    config: Partial<FloorTriggersDirectorConfig> = {},
): { engine: GameEngine; hero: Unit; creature: Unit } {
    const engine = buildTinyBattleEngine({ gridW: COLS, gridH: ROWS, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...cellCentre(FAR), abilities: [] });
    const creature = placeTargetDummy(engine, cellCentre({ ...FAR, col: FAR.col + 3 }), CREATURE_ID);
    engine.directorManager.add({ type: 'floorTriggers', id: ID, triggers, ...config });
    return { engine, hero, creature };
}

type Cell = { col: number; row: number };

const put = (unit: Unit, cell: Cell): void => void Object.assign(unit, cellCentre(cell));
const stateOf = (engine: GameEngine): FloorTriggersState => engine.directorManager.getState(ID, FLOOR_TRIGGERS_DIRECTOR)!;
const spent = (engine: GameEngine, { id }: FloorTrigger): SpentTrigger | undefined => stateOf(engine).spent[id];
const cues = (engine: GameEngine): number => getBattleVariable(engine, CUE);
/** The stake somebody is chained to. */
const stakeOf = (engine: GameEngine, unit: Unit): Unit | undefined => {
    const chain = chainOn(unit);
    return chain ? engine.getUnit(chain.anchorUnitId) : undefined;
};

/** Tick only the directors for `seconds` of world time. */
function advance(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        engine.gameTime += FIXED_DT;
        engine.directorManager.tick(FIXED_DT);
    }
}

/** Whole engine ticks. */
function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

describe('floor triggers: a plate', () => {
    it('raises its variable once, is spent for a while, and goes off again under whoever is still on it', () => {
        const { engine, hero } = setup();
        advance(engine, 1);
        expect(cues(engine)).toBe(0);

        put(hero, PLATE_CELL);
        advance(engine, SLACK);
        expect(cues(engine)).toBe(1);
        expect(spent(engine, PLATE)!.readyAt).toBeCloseTo(spent(engine, PLATE)!.wentOffAt + PLATE.resetSec);
        advance(engine, PLATE.resetSec - 2 * SLACK);
        expect(cues(engine)).toBe(1);
        advance(engine, 2 * SLACK);
        expect(cues(engine)).toBe(2);

        put(hero, FAR);
        advance(engine, PLATE.resetSec + SLACK);
        expect(cues(engine)).toBe(2);
        expect(spent(engine, PLATE)).toBeUndefined();
    });

    it('minds creatures as well as heroes, unless it is told whom to mind', () => {
        const pressedByCreature = (who?: FloorTrigger['who']): number => {
            const { engine, creature } = setup([{ ...PLATE, ...(who ? { who } : {}) }]);
            put(creature, PLATE_CELL);
            advance(engine, SLACK);
            return cues(engine);
        };
        expect(pressedByCreature()).toBe(1);
        expect(pressedByCreature({ owner: 'ai' })).toBe(1);
        expect(pressedByCreature({ owner: 'anyPlayer' })).toBe(0);
    });

    it('goes by the middle of the body', () => {
        const { engine, hero } = setup();
        const edge = PLATE_CELL.col * CELL_SIZE;
        put(hero, PLATE_CELL);
        hero.x = edge - 1;
        advance(engine, SLACK);
        expect(cues(engine)).toBe(0);
        hero.x = edge + 1;
        advance(engine, SLACK);
        expect(cues(engine)).toBe(1);
    });

    it.each<[string, (hero: Unit, engine: GameEngine) => void]>([
        ['in the untouchable part of a dodge', (hero) => {
            registerAbilityForTest(
                defineAbility({
                    id: TEST_DODGE_ID,
                    name: 'Test Dodge',
                    image: '',
                    resourceCost: null,
                    rechargeTurns: 0,
                    prefireTime: 0,
                    abilityTimings: [{ id: 'roll', start: 0, end: 60, abilityPhase: AbilityPhase.Active, tags: ['iframe'] }],
                    targets: [],
                    getRange: () => null,
                    getTooltipText: () => ['Dodges'],
                }),
            );
            hero.activeAbilities.push({ abilityId: TEST_DODGE_ID, startTime: hero.localTime, targets: [] });
        }],
        ['jumping', (hero) => {
            hero.inFlightThisTick = true;
        }],
        ['thrown through the air', (hero, engine) => {
            const thrown = {
                knockbackVector: { x: 0, y: 1 },
                knockbackAirTime: 60,
                knockbackSlideTime: 0,
                knockbackSource: { unitId: CREATURE_ID, abilityId: 'test_push' },
            };
            expect(hero.applyKnockback(thrown, engine.eventBus)).toBe(true);
        }],
        ['nothing can touch', (hero) => {
            hero.tags = [...hero.tags, UnitTag.Intangible];
        }],
        ['a structure', (hero) => {
            hero.tags = [...hero.tags, UnitTag.Structure];
        }],
    ])('is not pressed by somebody %s', (_, change) => {
        const { engine, hero } = setup();
        change(hero, engine);
        put(hero, PLATE_CELL);
        advance(engine, SLACK);
        expect(cues(engine)).toBe(0);
        expect(stateOf(engine).spent).toEqual({});
    });

    it('stands still while world time does', () => {
        const { engine, hero } = setup();
        put(hero, PLATE_CELL);
        for (let i = 0; i < 300; i++) engine.directorManager.tick(0);
        expect(cues(engine)).toBe(0);
    });
});

describe('floor triggers: a ring', () => {
    it.each(['hero', 'creature'] as const)('chains a %s to a stake beside it, for a while, and is ready again after', (who) => {
        const { engine, ...units } = setup();
        const unit = units[who];
        put(unit, RING_CELL);
        step(engine, SLACK);
        const stake = stakeOf(engine, unit)!;
        expect(stake).toMatchObject({ teamId: 'enemy', characterId: IRON_RING.stake.characterId, hp: WARDEN_STAKE_HITS });
        const cell = unitCell(stake);
        expect(cell).not.toEqual(RING_CELL);
        expect(Math.max(Math.abs(cell.col - RING_CELL.col), Math.abs(cell.row - RING_CELL.row))).toBe(1);
        expect(spent(engine, RING)).toMatchObject({ readyAt: null, chainedUnitId: unit.id, stakeUnitId: stake.id });

        step(engine, HOLD_SEC - 2 * SLACK);
        expect(stakeOf(engine, unit)).toBe(stake);
        step(engine, 2 * SLACK);
        expect(chainOn(unit)).toBeNull();
        expect(engine.getUnit(stake.id)).toBeUndefined();
        expect(spent(engine, RING)!.readyAt).not.toBeNull();
        expect(spent(engine, RING)!.chainedUnitId).toBeUndefined();

        step(engine, RING.resetSec - 2 * SLACK);
        expect(chainOn(unit)).toBeNull();
        step(engine, 3 * SLACK);
        expect(chainOn(unit)).not.toBeNull();
        expect(stakeOf(engine, unit)!.id).not.toBe(stake.id);
    });

    it.each([1, 2])('lets go when its stake has taken its hits, however hard they are (party of %i)', (players) => {
        const { engine, hero } = setup();
        engine.enemyScalingPlayerCount = players;
        put(hero, RING_CELL);
        step(engine, SLACK);
        const stake = stakeOf(engine, hero)!;
        for (let hit = 0; hit < WARDEN_STAKE_HITS; hit++) {
            expect(chainOn(hero)).not.toBeNull();
            stake.takeDamage(500, hero.id, engine.eventBus);
            step(engine, SLACK);
        }
        expect(chainOn(hero)).toBeNull();
    });

    it('takes one at a time', () => {
        const { engine, hero, creature } = setup();
        put(hero, RING_CELL);
        put(creature, RING_CELL);
        advance(engine, 1);
        expect([hero, creature].filter((unit) => chainOn(unit) !== null)).toHaveLength(1);
        expect(engine.units.filter((u) => u.characterId === IRON_RING.stake.characterId)).toHaveLength(1);
    });

    it('is not spent by somebody on a chain already, or proof against crowd control, and takes the one beside them', () => {
        const other: FloorTrigger = { ...RING, id: 'other', area: { ...RING.area, col: RING_CELL.col + 2 } };
        const { engine, hero, creature } = setup([RING, other]);
        put(hero, RING_CELL);
        step(engine, SLACK);
        const stake = stakeOf(engine, hero)!;
        put(hero, other.area);
        step(engine, SLACK);
        expect(stakeOf(engine, hero)).toBe(stake);
        expect(spent(engine, other)).toBeUndefined();

        const { tags } = creature;
        creature.tags = [...tags, UnitTag.CcImmune];
        put(creature, other.area);
        step(engine, SLACK);
        expect(spent(engine, other)).toBeUndefined();

        creature.tags = tags;
        step(engine, SLACK);
        expect(spent(engine, other)!.chainedUnitId).toBe(creature.id);
        expect(stakeOf(engine, hero)).toBe(stake);
    });

    it.each<[string, (engine: GameEngine, chained: Unit, stake: Unit, hero: Unit) => void]>([
        ['its stake is broken', (engine, _chained, stake, hero) => {
            for (let hit = 0; hit < WARDEN_STAKE_HITS; hit++) stake.takeDamage(1e6, hero.id, engine.eventBus);
        }],
        ['whoever is on it dies', (engine, chained, _stake, hero) => {
            chained.takeDamage(1e6, hero.id, engine.eventBus);
        }],
        ['somebody else puts them on another chain', (engine, chained, _stake, hero) => {
            chainUnit(engine, chained, {
                anchorUnitId: hero.id,
                sourceUnitId: hero.id,
                abilityId: 'test_chain',
                lengthPx: 1000,
                startedAt: engine.gameTime,
                expiresAt: null,
            });
        }],
    ])('gets ready again when %s', (_, end) => {
        const { engine, hero, creature } = setup();
        put(creature, RING_CELL);
        step(engine, SLACK);
        const stake = stakeOf(engine, creature)!;
        end(engine, creature, stake, hero);
        step(engine, SLACK);
        expect(engine.getUnit(stake.id)).toBeUndefined();
        const { readyAt } = spent(engine, RING)!;
        expect(Math.abs(readyAt! - RING.resetSec - engine.gameTime)).toBeLessThan(2 * SLACK);

        if (creature.isAlive()) put(creature, FAR);
        step(engine, RING.resetSec + SLACK);
        expect(spent(engine, RING)).toBeUndefined();
    });

    it('raises its stake on open floor, off other triggers and other bodies when it can', () => {
        const beside = (dc: number, dr: number): Cell => ({ col: RING_CELL.col + dc, row: RING_CELL.row + dr });
        const stakeCell = (walls: readonly Cell[], prepare?: (creature: Unit) => void, triggers = [RING]): Cell => {
            const { engine, hero, creature } = setup(triggers);
            for (const { col, row } of walls) engine.terrainManager!.replaceFloorTile(col, row, TerrainType.Rock);
            prepare?.(creature);
            put(hero, RING_CELL);
            advance(engine, SLACK);
            return unitCell(stakeOf(engine, hero)!);
        };
        const corners = [beside(-1, -1), beside(1, -1), beside(-1, 1), beside(1, 1)];
        const sides = [beside(-1, 0), beside(1, 0)];
        const north = beside(0, -1);
        const south = beside(0, 1);
        // A lane from north to south, with the way south open only.
        expect(stakeCell([...corners, ...sides, north])).toEqual(south);
        // Both ways open, one of them taken.
        expect(stakeCell([...corners, ...sides], (creature) => put(creature, north))).toEqual(south);
        expect(stakeCell([...corners, ...sides], (creature) => put(creature, south))).toEqual(north);
        const plateNorth: FloorTrigger = { ...PLATE, area: { ...north, cols: 1, rows: 1 } };
        expect(stakeCell([...corners, ...sides], undefined, [RING, plateNorth])).toEqual(south);
        // Taken is better than in a wall, and at their feet better than nothing.
        expect(stakeCell([...corners, ...sides, north], (creature) => put(creature, south))).toEqual(south);
        expect(stakeCell([...corners, ...sides, north, south])).toEqual(RING_CELL);
    });
});

describe('floor triggers: start and stop', () => {
    it('does nothing before the start, and nothing new after the stop', () => {
        const { engine, hero, creature } = setup([PLATE, RING], { startVariable: START, stopWhenVariable: STOP });
        put(creature, PLATE_CELL);
        put(hero, RING_CELL);
        step(engine, 1);
        expect(cues(engine)).toBe(0);
        expect(chainOn(hero)).toBeNull();

        setBattleVariable(engine, START, 1);
        step(engine, SLACK);
        expect(cues(engine)).toBe(1);
        expect(chainOn(hero)).not.toBeNull();

        // The chain that is on holds for as long as it would have.
        setBattleVariable(engine, STOP, 1);
        step(engine, HOLD_SEC - 2 * SLACK);
        expect(chainOn(hero)).not.toBeNull();
        step(engine, 2 * SLACK + RING.resetSec + SLACK);
        expect(chainOn(hero)).toBeNull();
        expect(cues(engine)).toBe(1);
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
    });
});

describe('floor triggers: checkpoint', () => {
    it('plays on the same with a plate pressed and somebody on a chain', () => {
        const { engine, hero, creature } = setup();
        put(hero, RING_CELL);
        put(creature, PLATE_CELL);
        step(engine, 1);
        expect(cues(engine)).toBe(1);

        const terrain = new TerrainManager(new TerrainGrid(COLS, ROWS, CELL_SIZE, TerrainType.Grass));
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        const states = (): [Record<string, unknown>, Record<string, unknown>] => [
            stateOf(restored) as unknown as Record<string, unknown>,
            stateOf(engine) as unknown as Record<string, unknown>,
        ];
        expect(states()[0]).toEqual(states()[1]);
        const { stakeUnitId } = spent(engine, RING)!;

        // The plate goes off again, the chain still holds.
        for (const each of [engine, restored]) step(each, 1.5);
        expect(cues(restored)).toBe(2);
        expect(chainOn(restored.getUnit(hero.id)!)?.anchorUnitId).toBe(stakeUnitId);
        expect(states()[0]).toEqual(states()[1]);

        // The chain comes off with its stake, and the ring waits.
        for (const each of [engine, restored]) step(each, 1);
        expect(chainOn(restored.getUnit(hero.id)!)).toBeNull();
        expect(restored.getUnit(stakeUnitId!)).toBeUndefined();
        expect(spent(restored, RING)!.readyAt).not.toBeNull();
        expect(states()[0]).toEqual(states()[1]);
    });
});
