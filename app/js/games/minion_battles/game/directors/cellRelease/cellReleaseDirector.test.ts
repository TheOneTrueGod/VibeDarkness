/** Cell Release director on full engine ticks, with real gates in front of four pens in a row along the north wall. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../abilities/AbilityRegistry';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import type { Unit } from '../../units/Unit';
import { touchesCellArea } from '../gate/gateDirector';
import {
    CELL_RELEASE_DIRECTOR,
    type CellReleaseCell,
    type CellReleaseDirectorConfig,
    type CellReleaseDirectorState,
} from './cellReleaseDirector';

const COLS = 26;
const ROWS = 14;
const TICKS_PER_SEC = 60;
const TICK = 1 / TICKS_PER_SEC;
/** Room for a tick or two, so a time is not read off on the very tick something happens. */
const SLACK = 0.1;
const ID = 'cells';
const FAR = cellCentre({ col: 12, row: 11 });

const WARN = 2;
const DELAY = 3;
const FIRST_DELAY = 1;

/** Pens of 3x2 tiles with a doorway of one tile, 6 columns apart. */
const PENS = [0, 1, 2, 3].map((i): Required<CellReleaseCell> => ({
    at: { col: 3 + 6 * i, row: 2 },
    area: { col: 2 + 6 * i, row: 1, cols: 3, rows: 3 },
    gateVariable: `pen_${i}`,
}));
const doorwayOf = ({ at }: CellReleaseCell): { col: number; row: number } => ({ col: at.col, row: 3 });

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function setup(
    config: Partial<CellReleaseDirectorConfig> = {},
    { heroAt = FAR, players = 1 }: { heroAt?: { x: number; y: number }; players?: number } = {},
): { engine: GameEngine; hero: Unit } {
    const engine = buildTinyBattleEngine({ gridW: COLS, gridH: ROWS, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    engine.enemyScalingPlayerCount = players;
    const terrain = engine.terrainManager!;
    for (let row = 0; row <= 3; row++) {
        for (let col = 0; col < COLS; col++) {
            const inPen = row > 0 && row < 3 && PENS.some((p) => col >= p.area.col && col < p.area.col + p.area.cols);
            const inDoorway = row === 3 && PENS.some((p) => col === p.at.col);
            if (!inPen && !inDoorway) terrain.replaceFloorTile(col, row, TerrainType.Rock);
        }
    }
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...heroAt, abilities: [] });
    hero.maxHp = 1e6;
    hero.hp = hero.maxHp;
    for (const pen of PENS) {
        engine.directorManager.add({
            type: 'gate',
            id: `${pen.gateVariable}_gate`,
            area: { ...doorwayOf(pen), cols: 1, rows: 1 },
            openVariable: pen.gateVariable,
        });
    }
    engine.directorManager.add({
        type: 'cellRelease',
        id: ID,
        template: ENEMY_HUSK,
        groups: [
            [PENS[0]!, PENS[1]!],
            [PENS[2]!, PENS[3]!],
        ],
        warnSeconds: WARN,
        delaySeconds: DELAY,
        firstDelaySeconds: FIRST_DELAY,
        ...config,
    });
    return { engine, hero };
}

const stateOf = (engine: GameEngine): CellReleaseDirectorState => engine.directorManager.getState(ID, CELL_RELEASE_DIRECTOR)!;
const prisoners = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.teamId === 'enemy' && u.isAlive());
/** Which pens their prisoners stand in, by index. */
const pensInUse = (engine: GameEngine): number[] =>
    prisoners(engine).map((u) => PENS.findIndex((p) => touchesCellArea(p.area, u)));
const isToldOpen = (engine: GameEngine, pen: number): boolean => getBattleVariable(engine, PENS[pen]!.gateVariable) >= 1;
const canPass = (engine: GameEngine, pen: number): boolean => {
    const { x, y } = cellCentre(doorwayOf(PENS[pen]!));
    return engine.terrainManager!.isPassable(x, y);
};

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

function kill(engine: GameEngine, unit: Unit): void {
    unit.takeDamage(unit.maxHp * 10, null, engine.eventBus);
}

/** Kill whoever is in and wait until the next group stands behind its bars. */
function skipToNextGroup(engine: GameEngine): void {
    for (const unit of prisoners(engine)) kill(engine, unit);
    step(engine, DELAY + SLACK);
}

describe('cell release: groups', () => {
    it('opens them in order, round and round, and never two at once', () => {
        const { engine } = setup();
        let most = 0;
        const seen: number[][] = [];
        step(engine, FIRST_DELAY + SLACK);
        for (let i = 0; i < 3; i++) {
            seen.push(pensInUse(engine));
            step(engine, WARN + 4, () => (most = Math.max(most, prisoners(engine).length)));
            skipToNextGroup(engine);
        }
        expect(seen).toEqual([[0, 1], [2, 3], [0, 1]]);
        expect(most).toBe(2);
    });

    it('counts the wait from the death of the last one', () => {
        const { engine } = setup();
        step(engine, FIRST_DELAY + WARN + SLACK);
        const [first, second] = prisoners(engine);
        kill(engine, first!);
        step(engine, DELAY * 2);
        expect(prisoners(engine)).toEqual([second]);

        kill(engine, second!);
        step(engine, DELAY - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
        step(engine, SLACK * 2);
        expect(pensInUse(engine)).toEqual([2, 3]);
    });

    it('opens fewer cells of each group for a small party, the first ones', () => {
        const cellsByPlayers = [
            { minPlayers: 1, count: 1 },
            { minPlayers: 3, count: 2 },
        ];
        const alone = setup({ cellsByPlayers }).engine;
        const many = setup({ cellsByPlayers }, { players: 4 }).engine;
        step(alone, FIRST_DELAY + SLACK);
        step(many, FIRST_DELAY + SLACK);
        expect(pensInUse(alone)).toEqual([0]);
        expect(pensInUse(many)).toEqual([0, 1]);
    });

    it('rejects a group without a cell that opens', () => {
        expect(() => setup({ groups: [] })).toThrow(/every group/);
        expect(() => setup({ cellsByPlayers: [{ minPlayers: 1, count: 0 }] })).toThrow(/every group/);
    });
});

describe('cell release: behind the bars', () => {
    it('they stand harmless for the warning, whatever happens to them, then come out and the bars shut behind them', () => {
        // Right in front of the bars of pen 0, well within a husk's reach.
        const { engine, hero } = setup({}, { heroAt: cellCentre({ col: 3, row: 4 }) });
        step(engine, FIRST_DELAY + SLACK);
        const [husk] = prisoners(engine);
        const { x, y } = husk!;
        expect(unitCell(husk!)).toEqual(PENS[0]!.at);
        expect(husk!.isUntargetable()).toBe(false);
        husk!.takeDamage(1, hero.id, engine.eventBus);
        step(engine, WARN - SLACK * 2, () => {
            expect(husk).toMatchObject({ x, y });
            expect(husk!.activeAbilities).toHaveLength(0);
            expect(canPass(engine, 0)).toBe(false);
            expect(engine.waitingForOrders?.waiters.some((w) => w.unitId === husk!.id) ?? false).toBe(false);
        });

        step(engine, SLACK * 2);
        expect([0, 1, 2, 3].map((pen) => isToldOpen(engine, pen))).toEqual([true, true, false, false]);
        Object.assign(hero, FAR);
        let steppedOut = false;
        step(engine, 12, () => {
            steppedOut ||= !touchesCellArea(PENS[0]!.area, husk!, husk!.radius);
        });
        expect(steppedOut).toBe(true);
        expect(canPass(engine, 0)).toBe(false);
    });

    it('one that dies there stays in, and its bars stay shut', () => {
        const { engine } = setup();
        step(engine, FIRST_DELAY + SLACK);
        const [first, second] = prisoners(engine);
        kill(engine, first!);
        step(engine, WARN);
        expect(isToldOpen(engine, 0)).toBe(false);
        expect(isToldOpen(engine, 1)).toBe(true);
        expect(prisoners(engine)).toEqual([second]);
    });

    it('when all of them die there the wait for the next group starts', () => {
        const { engine } = setup();
        step(engine, FIRST_DELAY + SLACK);
        skipToNextGroup(engine);
        expect(pensInUse(engine)).toEqual([2, 3]);
        expect(isToldOpen(engine, 0)).toBe(false);
    });

    it('a cell without a gate holds them just as long', () => {
        const at = { col: 12, row: 5 };
        // Out of its casting range, so the first thing it does is walk.
        const heroAt = cellCentre({ col: 12, row: 13 });
        const { engine } = setup({ groups: [[{ at, area: { ...at, cols: 1, rows: 1 } }]] }, { heroAt });
        step(engine, FIRST_DELAY + SLACK);
        const [husk] = prisoners(engine);
        const { x, y } = husk!;
        step(engine, WARN - SLACK * 2, () => expect(husk).toMatchObject({ x, y }));
        step(engine, 2);
        expect(husk!.y).toBeGreaterThan(y);
    });

    it('a hero in the cell keeps the bars open, and gets out even after the end', () => {
        const { engine, hero } = setup({ stopWhenVariable: 'over' }, { heroAt: cellCentre({ col: 2, row: 1 }) });
        step(engine, 1);
        expect(canPass(engine, 0)).toBe(true);
        setBattleVariable(engine, 'over', 1);
        step(engine, 1);
        expect(canPass(engine, 0)).toBe(true);
        Object.assign(hero, FAR);
        step(engine, 0.1);
        expect(canPass(engine, 0)).toBe(false);
    });
});

describe('cell release: variables', () => {
    it('starts with its start variable', () => {
        const { engine } = setup({ startVariable: 'go' });
        step(engine, FIRST_DELAY * 3);
        expect(prisoners(engine)).toHaveLength(0);
        setBattleVariable(engine, 'go', 1);
        step(engine, FIRST_DELAY - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
        step(engine, SLACK * 2);
        expect(prisoners(engine)).toHaveLength(2);
    });

    it('stopping takes away those behind their bars', () => {
        const { engine } = setup({ stopWhenVariable: 'over' });
        step(engine, FIRST_DELAY + SLACK);
        setBattleVariable(engine, 'over', 1);
        step(engine, DELAY + WARN, () => expect(isToldOpen(engine, 0)).toBe(false));
        expect(prisoners(engine)).toHaveLength(0);
    });

    it('stopping leaves those who are out, and no more come', () => {
        const { engine } = setup({ stopWhenVariable: 'over' });
        step(engine, FIRST_DELAY + WARN + SLACK);
        const out = prisoners(engine);
        setBattleVariable(engine, 'over', 1);
        step(engine, 1);
        expect(prisoners(engine)).toEqual(out);
        skipToNextGroup(engine);
        expect(prisoners(engine)).toHaveLength(0);
    });

    it('a rise of the hurry variable cuts a running wait short, and never makes one longer', () => {
        const { engine } = setup({ hurryVariable: 'call', hurrySeconds: 1 });
        step(engine, FIRST_DELAY - SLACK * 2);
        setBattleVariable(engine, 'call', 1);
        step(engine, SLACK * 3);
        expect(prisoners(engine)).toHaveLength(2);

        for (const unit of prisoners(engine)) kill(engine, unit);
        step(engine, 0.5);
        setBattleVariable(engine, 'call', 2);
        step(engine, 1 - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
        step(engine, SLACK * 2);
        expect(prisoners(engine)).toHaveLength(2);
    });

    it('keeps a rise while prisoners are in for the next wait, once', () => {
        const { engine } = setup({ hurryVariable: 'call', hurrySeconds: 1 });
        step(engine, FIRST_DELAY + WARN + SLACK);
        setBattleVariable(engine, 'call', 1);
        step(engine, 1);
        for (const unit of prisoners(engine)) kill(engine, unit);
        step(engine, 1 + SLACK);
        expect(pensInUse(engine)).toEqual([2, 3]);

        for (const unit of prisoners(engine)) kill(engine, unit);
        step(engine, DELAY - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
    });

    it('does not count a rise from before the start', () => {
        const { engine } = setup({ hurryVariable: 'call', hurrySeconds: 0, startVariable: 'go' });
        setBattleVariable(engine, 'call', 1);
        step(engine, 0.5);
        setBattleVariable(engine, 'go', 1);
        step(engine, FIRST_DELAY - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
    });
});

describe('cell release: two directors that take turns', () => {
    /** The first has pens 0 and 1; the second has 2 and 3, and waits for the first one's prisoners. */
    function setupTurns(): { engine: GameEngine; second: () => CellReleaseDirectorState } {
        const { engine } = setup({ groups: [[PENS[0]!, PENS[1]!]], stopWhenVariable: 'over' });
        engine.directorManager.add({
            type: 'cellRelease',
            id: 'second',
            template: ENEMY_HUSK,
            groups: [[PENS[2]!, PENS[3]!]],
            warnSeconds: WARN,
            delaySeconds: DELAY,
            firstDelaySeconds: FIRST_DELAY / 2,
            hurrySeconds: 1,
            hurryVariable: 'call',
            startVariable: 'go',
            afterPrisonersOf: [ID],
        });
        return { engine, second: () => engine.directorManager.getState('second', CELL_RELEASE_DIRECTOR)! };
    }

    it('waits for the other one, also when that has stopped, and counts its wait from their last prisoner', () => {
        const { engine } = setupTurns();
        step(engine, FIRST_DELAY + WARN + SLACK);
        const [first, second] = prisoners(engine);
        setBattleVariable(engine, 'over', 1);
        setBattleVariable(engine, 'go', 1);
        kill(engine, first!);
        step(engine, DELAY * 2);
        expect(prisoners(engine)).toEqual([second]);

        kill(engine, second!);
        step(engine, DELAY - SLACK);
        expect(prisoners(engine)).toHaveLength(0);
        step(engine, SLACK * 2);
        expect(pensInUse(engine)).toEqual([2, 3]);
    });

    it('keeps a hurry that comes meanwhile', () => {
        const { engine } = setupTurns();
        step(engine, FIRST_DELAY + WARN + SLACK);
        setBattleVariable(engine, 'over', 1);
        setBattleVariable(engine, 'go', 1);
        step(engine, SLACK);
        setBattleVariable(engine, 'call', 1);
        step(engine, 1);
        for (const unit of prisoners(engine)) kill(engine, unit);
        step(engine, 1 + SLACK);
        expect(pensInUse(engine)).toEqual([2, 3]);
    });

    it('does not wait when the other one has nobody in', () => {
        const { engine, second } = setupTurns();
        setBattleVariable(engine, 'go', 1);
        step(engine, FIRST_DELAY / 2 + SLACK);
        expect(second().phase).toBe('warning');
        expect(pensInUse(engine)).toEqual([2, 3]);
    });
});

describe('cell release: checkpoint', () => {
    function restore(from: GameEngine): GameEngine {
        const terrain = new TerrainManager(new TerrainGrid(COLS, ROWS, CELL_SIZE, TerrainType.Grass));
        const json = JSON.parse(JSON.stringify(from.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
        return restored;
    }

    it.each([
        ['idle', 0.5],
        ['waiting', 1 + FIRST_DELAY / 2],
        ['warning', 1 + FIRST_DELAY + WARN / 2],
        ['out', 1 + FIRST_DELAY + WARN + 0.3],
        ['over', 1 + FIRST_DELAY + WARN + 1.5],
    ] as const)('plays on the same from %s', (phase, at) => {
        const { engine } = setup({ startVariable: 'go', stopWhenVariable: 'over', hurryVariable: 'call' });
        step(engine, at, () => {
            if (engine.gameTime >= 1 - TICK / 2) setBattleVariable(engine, 'go', 1);
            if (engine.gameTime >= 1 + FIRST_DELAY + WARN + 1) setBattleVariable(engine, 'over', 1);
        });
        expect(stateOf(engine).phase).toBe(phase);

        const restored = restore(engine);
        for (const each of [engine, restored]) {
            setBattleVariable(each, 'go', 1);
            step(each, 4);
        }
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        const where = (e: GameEngine) => prisoners(e).map(({ id, x, y, hp, unitAITreeId }) => ({ id, x, y, hp, unitAITreeId }));
        expect(where(restored)).toEqual(where(engine));
    });
});
