/**
 * Respawner extras (templates in turn, a start variable, rising out of the dark) and a chess board that keeps going, on
 * a real GameEngine with world time moved by hand.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { setBattleVariable } from '../../battleVariables';
import type { BoardMovesetId } from '../../boardPieces/boardTypes';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import { ROUND_DURATION } from '../../gameConstants';
import { resetGameObjectIdCounter } from '../../GameObject';
import { BOARD_PIECE_COMPONENT } from '../../units/components/boardPiece';
import { attachComponent, componentSpec } from '../../units/components/unitComponent';
import { Unit } from '../../units/Unit';
import { getChessBoardDirectorState } from '../chessBoard/chessBoardDirector';
import type { RespawnerDirectorConfig } from './respawnerDirector';

const DT = 0.1;
const TEMPLATE: RespawnerDirectorConfig['template'] = {
    characterId: 'dark_wolf',
    name: 'Wolf',
    hp: 10,
    position: { x: 0, y: 0 },
    teamId: 'enemy',
    abilities: [],
    unitAITreeId: 'hunt',
    unitId: 'ignored',
};
const AREA = { col: 2, row: 4, cols: 6, rows: 10 };
const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

const terrain = (): TerrainManager => new TerrainManager(new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass));

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager: terrain() });
    return engine;
}

function addRespawner(engine: GameEngine, config: Partial<RespawnerDirectorConfig>): void {
    engine.directorManager.add({
        type: 'respawner',
        id: 'nest',
        template: TEMPLATE,
        at: { col: 10, row: 10 },
        delayRounds: 1,
        firstDelayRounds: 0,
        ...config,
    });
}

function advance(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
        engine.gameTime += DT;
        engine.directorManager.tick(DT);
    }
}

function restore(from: GameEngine): GameEngine {
    const json = JSON.parse(JSON.stringify(from.toJSON()));
    const restored = GameEngine.fromJSON(json, 'p1', terrain(), { inferMissingOrderPause: false });
    engines.push(restored);
    expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
    return restored;
}

const alive = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.isAlive());
const killAll = (engine: GameEngine): void => alive(engine).forEach((u) => (u.hp = 0));

describe('templatesInTurn', () => {
    it('spawns the list in order, from the top again, also after a checkpoint', () => {
        let engine = makeEngine();
        addRespawner(engine, {
            templatesInTurn: [{ ...TEMPLATE, name: 'first' }, { ...TEMPLATE, name: 'second' }],
        });
        const names: string[] = [];
        for (let i = 0; i < 3; i++) {
            advance(engine, i === 0 ? DT : ROUND_DURATION + 1);
            names.push(alive(engine)[0]!.name);
            killAll(engine);
            if (i === 0) engine = restore(engine);
        }
        expect(names).toEqual(['first', 'second', 'first']);
    });
});

describe('startVariable', () => {
    it('does nothing before it is set, and counts the first wait from then', () => {
        const engine = makeEngine();
        addRespawner(engine, { startVariable: 'start', firstDelayRounds: 1 });
        advance(engine, ROUND_DURATION * 3);
        expect(alive(engine)).toHaveLength(0);
        const restored = restore(engine);
        setBattleVariable(restored, 'start', 1);
        advance(restored, ROUND_DURATION - 0.5);
        expect(alive(restored)).toHaveLength(0);
        advance(restored, 1);
        expect(alive(restored)).toHaveLength(1);
    });
});

describe('quickens', () => {
    const quickens = { whenVariable: 'hurry', delayRounds: 0.1, maxAliveByPlayers: [{ minPlayers: 1, count: 3 }] };

    it('fills more slots, faster, once its variable is set, also after a checkpoint', () => {
        const engine = makeEngine();
        addRespawner(engine, { quickens });
        advance(engine, ROUND_DURATION * 2);
        expect(alive(engine)).toHaveLength(1);
        const restored = restore(engine);
        setBattleVariable(restored, 'hurry', 1);
        advance(restored, ROUND_DURATION * 0.3);
        expect(alive(restored)).toHaveLength(3);
        // For good, also when it is saved again.
        setBattleVariable(restored, 'hurry', 0);
        const later = restore(restored);
        killAll(later);
        advance(later, ROUND_DURATION * 0.4);
        expect(alive(later)).toHaveLength(3);
    });

    it('cuts a wait that is running, and keeps what it does not name', () => {
        const engine = makeEngine();
        addRespawner(engine, { firstDelayRounds: 5, quickens: { whenVariable: 'hurry', delayRounds: 0.1 } });
        advance(engine, 1);
        setBattleVariable(engine, 'hurry', 1);
        advance(engine, ROUND_DURATION * 0.1 + 0.2);
        expect(alive(engine)).toHaveLength(1);
        advance(engine, ROUND_DURATION);
        expect(alive(engine)).toHaveLength(1);
    });
});

describe('aheadOfDark', () => {
    const spec = { at: undefined, aheadOfDark: { area: AREA, tiles: 2 } };
    const EDGE_ROW = 6;

    it('rises inside the area, that many tiles ahead of the edge', () => {
        const engine = makeEngine();
        engine.setDarkEdge({ axis: 'y', atPx: EDGE_ROW * CELL_SIZE });
        addRespawner(engine, { ...spec, maxAliveByPlayers: [{ minPlayers: 1, count: 3 }], timing: 'roundStart' });
        advance(engine, DT);
        const cells = alive(engine).map(unitCell);
        expect(cells).toHaveLength(3);
        expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(3);
        for (const { col, row } of cells) {
            expect(row).toBe(EDGE_ROW + 2);
            expect(col).toBeGreaterThanOrEqual(AREA.col);
            expect(col).toBeLessThan(AREA.col + AREA.cols);
        }
    });

    it('waits while there is no edge or no tile far enough ahead of it', () => {
        const engine = makeEngine();
        addRespawner(engine, spec);
        advance(engine, 2);
        engine.setDarkEdge({ axis: 'y', atPx: (AREA.row + AREA.rows) * CELL_SIZE });
        advance(engine, 2);
        expect(alive(engine)).toHaveLength(0);
        engine.setDarkEdge({ axis: 'y', atPx: 0 });
        advance(engine, 1.5);
        expect(unitCell(alive(engine)[0]!).row).toBe(AREA.row);
    });
});

describe('a chess board that keeps going', () => {
    const BOARD = { col: 4, row: 4, files: 8, ranks: 8 };

    function addPiece(engine: GameEngine, id: string, col: number, moveset: BoardMovesetId = 'rook', row = 5): Unit {
        const unit = new Unit({
            id,
            ...cellCentre({ col, row }),
            hp: 10,
            maxHp: 10,
            speed: 0,
            teamId: 'enemy',
            ownerId: 'ai',
            characterId: 'swarmling',
            name: id,
            abilities: [],
        });
        engine.state.unitManager.addUnit(unit);
        attachComponent(unit, componentSpec(BOARD_PIECE_COMPONENT, { moveset, moveAbilityId: 'not_registered' }));
        return unit;
    }

    it('waits for more pieces, then ends on the variable and takes them with it', () => {
        const engine = makeEngine();
        engine.directorManager.add({
            type: 'chessBoard',
            id: 'board',
            board: BOARD,
            keepsGoing: { stopWhenVariable: 'over' },
            escalation: [{ clearedFraction: 0.5, piecesPerActivation: 3 }],
        });
        const finished = () => engine.directorManager.get('board')!.finished;
        const first = addPiece(engine, 'first', 6);
        advance(engine, DT);
        first.hp = 0;
        advance(engine, 2);
        expect(finished()).toBe(false);

        const second = addPiece(engine, 'second', 8);
        advance(engine, DT);
        expect(getChessBoardDirectorState(engine, 'board')!.claimedCount).toBe(2);
        expect(getChessBoardDirectorState(engine, 'board')!.piecesPerActivation).toBe(1);
        restore(engine);

        const died: string[] = [];
        engine.eventBus.on('unit_died', (e) => died.push(e.unitId));
        setBattleVariable(engine, 'over', 1);
        advance(engine, DT);
        expect(finished()).toBe(true);
        expect(second.isAlive()).toBe(false);
        expect(died).toEqual([second.id]);
    });
});
