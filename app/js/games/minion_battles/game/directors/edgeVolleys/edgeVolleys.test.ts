/**
 * Edge Volleys: the patterns as geometry, and the director on a real GameEngine. World time is moved by hand and only
 * the directors are ticked, so every announced shot can be read off.
 */
import { afterEach, describe, expect, it } from 'vitest';
// First, so the ability registry is whole before anything imports a card's constants.
import { GameEngine } from '../../GameEngine';
import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { ENEMY_DARK_WOLF } from '../../../constants/enemyConstants';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { findNightfallState } from '../../arenas/nightfallView';
import { setBattleVariable } from '../../battleVariables';
import { FIXED_DT } from '../../gameConstants';
import { resetGameObjectIdCounter } from '../../GameObject';
import type { DarkEdge } from '../../lighting/pitchDark';
import { planEdgeVolley, type EdgeVolleyPatternId, type PlannedShot } from './edgeVolleyPatterns';
import {
    EDGE_VOLLEYS_DIRECTOR,
    type EdgeVolleyCue,
    type EdgeVolleysDirectorConfig,
    type EdgeVolleysState,
} from './edgeVolleysDirector';

const TILES = 20;
const EDGE_PX = 4 * CELL_SIZE;
const AREA: WorldRect = { x: 0, y: 0, w: TILES * CELL_SIZE, h: TILES * CELL_SIZE };
const PATTERNS: readonly EdgeVolleyPatternId[] = ['rows', 'slant', 'cross', 'run', 'fans', 'shatter'];
const HERO_RADIUS = 20;
const SHOT = { abilityId: '2180', damage: 2, speed: 150, radius: 7, warnSec: 0.9 };
const ROOM = 'room';
const CUE = 'cue';
const DIRECTOR_ID = 'volleys';

/** Room a hero needs between two paths. */
const WAY_PX = 2 * (HERO_RADIUS + SHOT.radius);

const plan = (id: EdgeVolleyPatternId, edge: DarkEdge, turn = 0): PlannedShot[] => {
    const lightAt: Point = edge.axis === 'y' ? { x: AREA.w / 2, y: 300 } : { x: 300, y: AREA.h / 2 };
    return planEdgeVolley(id, AREA, edge, { lightAt, turn });
};

function groupBy<T>(items: readonly T[], key: (item: T) => string): T[][] {
    const groups = new Map<string, T[]>();
    for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
    return [...groups.values()];
}

const neighbourSteps = (values: number[]): number[] => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.slice(1).map((v, i) => v - sorted[i]!);
};

describe('edge volley patterns', () => {
    for (const axis of ['x', 'y'] as const) {
        const edge: DarkEdge = { axis, atPx: EDGE_PX };

        it(`shoots the way the dark moves (${axis})`, () => {
            for (const id of PATTERNS) {
                const shots = plan(id, edge);
                expect(shots.length, id).toBeGreaterThan(1);
                if (id === 'shatter') continue;
                for (const shot of shots) {
                    expect(axis === 'y' ? shot.y : shot.x, id).toBeGreaterThan(EDGE_PX);
                    expect(axis === 'y' ? Math.sin(shot.angle) : Math.cos(shot.angle), id).toBeGreaterThan(0);
                }
            }
        });

        it(`leaves a hero a way between paths that run side by side (${axis})`, () => {
            for (const id of ['rows', 'slant', 'cross', 'run'] as const) {
                // Those that lean the same way and are shown together; `run` is one row, shown bit by bit.
                const groups = groupBy(plan(id, edge), (s) => `${s.angle.toFixed(3)}|${id === 'run' ? 0 : s.delaySec}`);
                for (const group of groups) {
                    const offsets = group.map((s) => s.y * Math.cos(s.angle) - s.x * Math.sin(s.angle));
                    for (const step of neighbourSteps(offsets)) expect(step, id).toBeGreaterThanOrEqual(WAY_PX);
                }
            }
        });

        it(`leaves a hero a way between the shots of a spread (${axis})`, () => {
            const reachPx = 160;
            for (const id of ['fans', 'shatter'] as const) {
                const groups = groupBy(plan(id, edge), (s) => `${s.x},${s.y}|${s.delaySec >= 0.5 && id === 'shatter'}`);
                for (const group of groups) {
                    for (const step of neighbourSteps(group.map((s) => s.angle))) {
                        expect(2 * reachPx * Math.sin(step / 2), id).toBeGreaterThanOrEqual(WAY_PX);
                    }
                }
            }
        });
    }

    it('leans the other way on the next turn', () => {
        const edge: DarkEdge = { axis: 'y', atPx: EDGE_PX };
        expect(Math.cos(plan('slant', edge, 0)[0]!.angle)).toBeGreaterThan(0);
        expect(Math.cos(plan('slant', edge, 1)[0]!.angle)).toBeLessThan(0);
    });
});

// --- The director ----------------------------------------------------------------

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

const cue = (over: Partial<Omit<EdgeVolleyCue, 'variable' | 'beat'>> = {}): EdgeVolleyCue => ({
    variable: CUE,
    area: { col: 0, row: 0, cols: TILES, rows: TILES },
    patterns: ['rows'],
    ...over,
});

interface Setup {
    cues?: EdgeVolleyCue[];
    walls?: readonly { col: number; row: number }[];
    wallType?: TerrainType;
    shot?: EdgeVolleysDirectorConfig['shot'];
}

function make({ cues = [cue()], walls = [], wallType = TerrainType.Rock, shot = SHOT }: Setup = {}): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    const grid = new TerrainGrid(TILES, TILES, CELL_SIZE, TerrainType.Grass);
    for (const { col, row } of walls) grid.set(col, row, wallType);
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 7,
        terrainManager: new TerrainManager(grid),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    engine.setDarkEdge({ axis: 'y', atPx: EDGE_PX });
    engine.directorManager.add({
        type: 'edgeVolleys',
        id: DIRECTOR_ID,
        cues,
        shot,
    } satisfies EdgeVolleysDirectorConfig);
    return engine;
}

const stateOf = (engine: GameEngine): EdgeVolleysState =>
    engine.directorManager.getState(DIRECTOR_ID, EDGE_VOLLEYS_DIRECTOR)!;

/** A nightfall with nothing to put out. */
function addNightfall(engine: GameEngine): void {
    engine.directorManager.add({
        type: 'nightfall',
        id: 'night',
        axis: 'y',
        startAtPx: EDGE_PX,
        holdBackPx: 0,
        speedPxPerSec: 0,
        stages: [],
        stageVariable: 'stage',
        deadLightsVariable: CUE,
    });
}

function advance(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        engine.gameTime += FIXED_DT;
        engine.directorManager.tick(FIXED_DT);
    }
}

function raise(engine: GameEngine, value: number): void {
    setBattleVariable(engine, CUE, value);
    advance(engine, FIXED_DT);
}

describe('edge volleys director', () => {
    it('does nothing for a cue in another room', () => {
        const engine = make({ cues: [cue({ whileVariable: { name: ROOM, is: 1 } })] });
        setBattleVariable(engine, ROOM, 2);
        raise(engine, 1);
        expect(stateOf(engine).shots).toHaveLength(0);
        setBattleVariable(engine, ROOM, 1);
        advance(engine, FIXED_DT);
        // The rise that was dropped is not made up for.
        expect(stateOf(engine).shots).toHaveLength(0);
        raise(engine, 2);
        expect(stateOf(engine).shots.length).toBeGreaterThan(0);
    });

    it('announces, then shoots', () => {
        const engine = make();
        raise(engine, 1);
        const announced = stateOf(engine).shots.length;
        expect(announced).toBeGreaterThan(0);
        advance(engine, SHOT.warnSec / 2);
        expect(engine.projectiles).toHaveLength(0);
        // Past the warning of the second row.
        advance(engine, SHOT.warnSec + 0.75);
        expect(engine.projectiles).toHaveLength(announced);
        expect(stateOf(engine).shots).toHaveLength(0);
    });

    it('keeps a beat only in its room, and starts it over there', () => {
        const beat = { everySec: 4, firstSec: 2 };
        const { area, patterns } = cue();
        const engine = make({ cues: [{ beat, area, patterns, whileVariable: { name: ROOM, is: 1 } }] });
        const played = () => stateOf(engine).cues[0]!.played;
        advance(engine, 5);
        expect(played()).toBe(0);
        setBattleVariable(engine, ROOM, 1);
        advance(engine, 1.9);
        expect(played()).toBe(0);
        advance(engine, 0.2);
        expect(played()).toBe(1);
        expect(stateOf(engine).shots.length).toBeGreaterThan(0);
        // The count goes on through a save.
        engine.directorManager.restoreFromJSON(JSON.parse(JSON.stringify(engine.directorManager.toJSON())));
        advance(engine, 3.8);
        expect(played()).toBe(1);
        advance(engine, 0.2);
        expect(played()).toBe(2);
        setBattleVariable(engine, ROOM, 2);
        advance(engine, 9);
        expect(played()).toBe(2);
        setBattleVariable(engine, ROOM, 1);
        advance(engine, 1.9);
        expect(played()).toBe(2);
        advance(engine, 0.2);
        expect(played()).toBe(3);
    });

    it('plays a cue with a range from its first value to its last', () => {
        const engine = make({ cues: [cue({ whileVariable: { name: ROOM, from: 1, to: 2 } })] });
        const playedIn = [0, 1, 2, 3].map((room) => {
            setBattleVariable(engine, ROOM, room);
            raise(engine, room + 1);
            return stateOf(engine).cues[0]!.played;
        });
        expect(playedIn).toEqual([0, 1, 2, 2]);
    });

    it('plans the same shots twice', () => {
        const planned = () => {
            const engine = make({ cues: [cue({ patterns: ['fans', 'slant'] })] });
            raise(engine, 1);
            raise(engine, 2);
            return stateOf(engine).shots;
        };
        expect(planned()).toEqual(planned());
    });

    it('leaves out a shot that would start in a wall', () => {
        const open = make();
        raise(open, 1);
        const all = stateOf(open).shots;
        const first = all[0]!;
        const walled = make({ walls: [{ col: Math.floor(first.x / CELL_SIZE), row: Math.floor(first.y / CELL_SIZE) }] });
        raise(walled, 1);
        expect(stateOf(walled).shots.length).toBeLessThan(all.length);
    });

    it('breaks stone with as many shots as it says, and never Brick, nor stone with plain shots', () => {
        const wall = Array.from({ length: TILES }, (_, col) => ({ col, row: 10 }));
        const HITS = 4;
        const wearing = { ...SHOT, rockHitsToBreak: HITS };
        /** Volley after volley against the wall: the shots that hit each tile of it, and whether it still stands. */
        const batter = (setup: Setup) => {
            const engine = make({ ...setup, walls: wall });
            const hits = new Map<number, number>();
            const stands = (col: number) => !engine.terrainManager!.isPassable((col + 0.5) * CELL_SIZE, 10.5 * CELL_SIZE);
            for (let volley = 1; volley <= HITS; volley++) {
                raise(engine, volley);
                advance(engine, SHOT.warnSec + 1);
                for (const shot of engine.projectiles) {
                    for (let i = 0; i < 10 / FIXED_DT && shot.active; i++) shot.update(FIXED_DT, engine);
                    const col = shot.stoppedAtTerrain?.col;
                    if (col !== undefined) hits.set(col, (hits.get(col) ?? 0) + 1);
                }
                engine.projectiles.length = 0;
            }
            return [...hits].map(([col, count]) => ({ count, stands: stands(col) }));
        };
        const worn = batter({ shot: wearing });
        expect(worn.some(({ count }) => count >= HITS)).toBe(true);
        for (const { count, stands } of worn) expect(stands).toBe(count < HITS);
        for (const setup of [{ shot: wearing, wallType: TerrainType.Brick }, {}]) {
            const unhurt = batter(setup);
            expect(unhurt.some(({ count }) => count >= HITS)).toBe(true);
            expect(unhurt.every(({ stands }) => stands)).toBe(true);
        }
    });

    it('shoots over the near side of an area the edge has not come to', () => {
        const nearRow = 8;
        const engine = make({
            cues: [cue({ area: { col: 0, row: nearRow, cols: TILES, rows: TILES - nearRow } })],
            walls: Array.from({ length: TILES }, (_, col) => ({ col, row: nearRow - 1 })),
        });
        raise(engine, 1);
        const { shots } = stateOf(engine);
        expect(shots.length).toBeGreaterThan(0);
        for (const shot of shots) expect(Math.floor(shot.y / CELL_SIZE)).toBe(nearRow);
    });

    it('waits for a rush to end, then brings one volley and the creatures of every rise', () => {
        const wave = { every: 2, template: ENEMY_DARK_WOLF, count: [{ minPlayers: 1, count: 1 }] };
        const engine = make({ cues: [cue({ wave })] });
        addNightfall(engine);
        const night = findNightfallState(engine)!;
        // Long enough for both rises.
        const toPx = EDGE_PX + 3 * CELL_SIZE;
        night.rush = {
            fromPx: EDGE_PX, toPx, pxPerSec: 300, carryAheadPx: 0, rideAheadPx: 0,
            sourceUnitId: 'nobody', abilityId: SHOT.abilityId, blockedDamage: 0, leftBehind: [],
        };
        for (const value of [1, 2, 3, 4]) raise(engine, value);
        expect(night.rush).not.toBeNull();
        expect(stateOf(engine).shots).toHaveLength(0);
        advance(engine, 1);
        expect(night.rush).toBeNull();

        const oneVolley = make();
        raise(oneVolley, 1);
        advance(engine, FIXED_DT);
        expect(engine.units).toHaveLength(2);
        const planned = [...stateOf(engine).shots, ...engine.projectiles];
        expect(planned).toHaveLength(stateOf(oneVolley).shots.length);
        for (const shot of planned) expect(shot.y).toBeGreaterThan(toPx);
    });

    it('shatters out of the light that died last, from open floor', () => {
        const light = { col: 10, row: 6 };
        const engine = make({ cues: [cue({ patterns: ['shatter'] })], walls: [light] });
        addNightfall(engine);
        findNightfallState(engine)!.dead.push(light);
        raise(engine, 1);
        const { shots } = stateOf(engine);
        expect(shots.length).toBeGreaterThan(0);
        for (const shot of shots) {
            expect(engine.terrainManager!.isPassable(shot.x, shot.y)).toBe(true);
            expect(Math.hypot(shot.x - 10.5 * CELL_SIZE, shot.y - 6.5 * CELL_SIZE)).toBeLessThan(2 * CELL_SIZE);
        }
    });

    it('lets creatures out with every second cue, more for a bigger party', () => {
        const wave = {
            every: 2,
            template: ENEMY_DARK_WOLF,
            count: [{ minPlayers: 1, count: 2 }, { minPlayers: 3, count: 3 }],
        };
        for (const [players, expected] of [[1, 2], [3, 3]] as const) {
            const engine = make({ cues: [cue({ wave })] });
            engine.enemyScalingPlayerCount = players;
            raise(engine, 1);
            expect(engine.units).toHaveLength(0);
            raise(engine, 2);
            expect(engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId)).toHaveLength(expected);
        }
    });

    it('keeps its announced shots through a save', () => {
        const engine = make();
        raise(engine, 1);
        const announced = stateOf(engine).shots.length;
        const saved = JSON.parse(JSON.stringify(engine.directorManager.toJSON()));
        engine.directorManager.restoreFromJSON(saved);
        expect(stateOf(engine).shots).toHaveLength(announced);
        advance(engine, SHOT.warnSec + 1);
        expect(engine.projectiles).toHaveLength(announced);
        // The variable still stands where it stood: no second volley.
        expect(stateOf(engine).shots).toHaveLength(0);
    });
});
