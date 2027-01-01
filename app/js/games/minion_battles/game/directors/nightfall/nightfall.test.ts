/** Nightfall director, ticked by hand on a real engine: stages, the order lights die in, and where the dark edge goes. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import type { GridCell } from '../../../terrain/playerMovePath';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import type { LightPathView } from '../../arenas/lightPathView';
import { getNightfall, listBurningLights, listNightfallLights } from '../../arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import type { GameEngine } from '../../GameEngine';
import { ROUND_DURATION } from '../../gameConstants';
import { wakeSpecialTile } from '../../specialTiles/wakeSpecialTile';
import type { NightfallDirectorConfig, NightfallStage } from './nightfallDirector';
import { pushDarkEdge, startEdgeRush } from './nightfallOps';

/** Where the light of the path is: the light path director has tests of its own. */
const paths = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('../../arenas/lightPathView', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getLightPaths: () => paths.list,
}));

const DT = 0.1;
/** Middles at 220, 420 and 620 px down the map. */
const NEAR: GridCell = { col: 2, row: 5 };
const MIDDLE: GridCell = { col: 8, row: 10 };
const FAR: GridCell = { col: 5, row: 15 };
const START = 40;
const HOLD = 100;

const STAGE: NightfallStage = { id: 'first', lights: [NEAR, MIDDLE, FAR], pauseRounds: 1, everySec: 5, drainSec: 2, by: 'clock' };

const engines: GameEngine[] = [];
afterEach(() => {
    paths.list = [];
    for (const engine of engines.splice(0)) engine.destroy();
});

function addLight(engine: GameEngine, cell: GridCell, lit = true): void {
    engine.addSpecialTile({ ...WALL_CRYSTAL_TILE_DEFAULTS, id: `light_${cell.col}_${cell.row}`, ...cell, hp: 1, maxHp: 1, dormant: !lit });
}

function setup(stages: NightfallStage[], lit: GridCell[] = [NEAR, MIDDLE, FAR], config: Partial<NightfallDirectorConfig> = {}): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    for (const cell of lit) addLight(engine, cell);
    engine.directorManager.add({
        type: 'nightfall',
        id: 'night',
        axis: 'y',
        startAtPx: START,
        holdBackPx: HOLD,
        speedPxPerSec: 80,
        stages,
        stageVariable: 'stage',
        deadLightsVariable: 'dead',
        ...config,
    });
    return engine;
}

function run(engine: GameEngine, seconds: number, eachTick?: (atSec: number) => void): void {
    for (let i = 1; i <= Math.round(seconds / DT); i++) {
        engine.directorManager.tick(DT);
        eachTick?.(i * DT);
    }
}

const edge = (engine: GameEngine): number => engine.getDarkEdge()!.atPx;
const dead = (engine: GameEngine): number => getBattleVariable(engine, 'dead');
const tileOf = (engine: GameEngine, { col, row }: GridCell) => engine.specialTiles.find((t) => t.col === col && t.row === row)!;

/** When each light died, in seconds. */
function deathTimes(engine: GameEngine, seconds: number): number[] {
    const times: number[] = [];
    run(engine, seconds, (at) => {
        while (times.length < dead(engine)) times.push(at);
    });
    return times;
}

describe('nightfall: lights', () => {
    it('die in the order they are listed, after the pause, on a steady beat', () => {
        const order = [MIDDLE, NEAR, FAR];
        const engine = setup([{ ...STAGE, lights: order, doneVariable: 'done' }]);
        run(engine, ROUND_DURATION);
        expect(getNightfall(engine)).toMatchObject({ stageId: 'first', nextLight: MIDDLE, feeding: null });
        const burning: GridCell[][] = [];
        const times: number[] = [];
        run(engine, 15, (at) => {
            if (dead(engine) === times.length) return;
            times.push(at);
            burning.push(listBurningLights(engine));
            expect(getBattleVariable(engine, 'done')).toBe(times.length === 3 ? 1 : 0);
        });
        expect(burning).toEqual([[NEAR, FAR], [FAR], []]);
        expect(times[1]! - times[0]!).toBeCloseTo(STAGE.everySec, 0);
        expect(times[2]! - times[1]!).toBeCloseTo(STAGE.everySec, 0);
        // For good: nobody can stand by it and wake it.
        expect(tileOf(engine, NEAR)).toMatchObject({ dormant: true, activationLocked: true });
    });

    it('take a while to go out, and burn until then', () => {
        const engine = setup([STAGE]);
        run(engine, ROUND_DURATION + STAGE.drainSec / 2);
        const view = getNightfall(engine)!;
        expect(view.feeding).toMatchObject(NEAR);
        expect(view.feeding!.progress).toBeGreaterThan(0.2);
        expect(view.feeding!.progress).toBeLessThan(0.8);
        expect(view.nextLight).toEqual(MIDDLE);
        expect(dead(engine)).toBe(0);
        expect(tileOf(engine, NEAR).dormant).toBe(false);
    });

    it('that are missing or out already are passed over without a wait', () => {
        const engine = setup([{ ...STAGE, lights: [{ col: 1, row: 1 }, NEAR, MIDDLE, FAR], doneVariable: 'done' }], [NEAR, FAR]);
        addLight(engine, MIDDLE, false);
        const times = deathTimes(engine, ROUND_DURATION + 15);
        expect(times).toHaveLength(2);
        expect(times[1]! - times[0]!).toBeCloseTo(STAGE.everySec, 0);
        expect(getBattleVariable(engine, 'done')).toBe(1);
    });

    it('raise a variable as soon as only a few are left, in a rush stage too', () => {
        const fewLeft = { count: 1, variable: 'few' };
        const engine = setup([{ ...STAGE, fewLeft }]);
        const seen: [number, number][] = [];
        run(engine, ROUND_DURATION + 15, () => seen.push([dead(engine), getBattleVariable(engine, 'few')]));
        for (const [out, few] of seen) expect(few, `${out} out`).toBe(out >= 2 ? 1 : 0);
        expect(dead(engine)).toBe(3);

        const rushed = setup([{ ...STAGE, by: 'rush', opening: { lights: 2, afterSec: 1 }, fewLeft }]);
        run(rushed, 10);
        expect(getBattleVariable(rushed, 'few')).toBe(1);
        expect(listBurningLights(rushed)).toEqual([FAR]);
    });

    it('of a rush stage stay lit, but for the opening', () => {
        const engine = setup([{ ...STAGE, by: 'rush', opening: { lights: 1, afterSec: 3 }, doneVariable: 'done' }]);
        const times = deathTimes(engine, 40);
        expect(times).toHaveLength(1);
        expect(times[0]).toBeCloseTo(3 + STAGE.drainSec, 0);
        expect(listBurningLights(engine)).toEqual([MIDDLE, FAR]);
        expect(getBattleVariable(engine, 'done')).toBe(0);
    });

    it('of a rush stage that nobody has lit yet keep the dark back as well, and the stage going', () => {
        const engine = setup([{ ...STAGE, by: 'rush', doneVariable: 'done' }], [FAR]);
        for (const cell of [NEAR, MIDDLE]) addLight(engine, cell, false);
        run(engine, ROUND_DURATION + 20);
        expect(edge(engine)).toBeCloseTo(220 - HOLD);
        expect(listNightfallLights(engine)).toEqual(['unlit', 'unlit', 'lit']);
        wakeSpecialTile(engine.eventBus, tileOf(engine, FAR));
        // Over the first two.
        startEdgeRush(engine, { tiles: 7, pxPerSec: 400, carryAheadPx: 0, rideAheadPx: 0, sourceUnitId: '', abilityId: '', blockedDamage: 0 });
        run(engine, 2);
        expect(listNightfallLights(engine)).toEqual(['taken', 'taken', 'lit']);
        expect(dead(engine)).toBe(2);
        // Nobody can light them any more.
        for (const cell of [NEAR, MIDDLE]) expect(tileOf(engine, cell)).toMatchObject({ dormant: true, activationLocked: true });
        expect(getBattleVariable(engine, 'done')).toBe(0);
        startEdgeRush(engine, { tiles: 7, pxPerSec: 400, carryAheadPx: 0, rideAheadPx: 0, sourceUnitId: '', abilityId: '', blockedDamage: 0 });
        run(engine, 2);
        expect(getBattleVariable(engine, 'done')).toBe(1);
    });

    it('that are only lit as their stage starts die like the others', () => {
        const engine = setup([{ ...STAGE, lights: [NEAR, FAR], doneVariable: 'done' }], []);
        for (const cell of [NEAR, FAR]) addLight(engine, cell, false);
        run(engine, 1);
        wakeSpecialTile(engine.eventBus, tileOf(engine, FAR));
        run(engine, 5);
        // It does not run off to the one that is lit first.
        expect(edge(engine)).toBeCloseTo(220 - HOLD);
        wakeSpecialTile(engine.eventBus, tileOf(engine, NEAR));
        run(engine, 1);
        expect(getBattleVariable(engine, 'done')).toBe(0);
        run(engine, ROUND_DURATION + 5);
        expect(dead(engine)).toBe(2);
        expect(getBattleVariable(engine, 'done')).toBe(1);
    });
});

describe('nightfall: stages', () => {
    const first = { ...STAGE, lights: [NEAR], doneVariable: 'first_done' };
    const second = { ...STAGE, id: 'second', lights: [FAR], doneVariable: 'second_done' };

    it('follow each other, each with its own pause', () => {
        const engine = setup([first, second]);
        run(engine, DT);
        expect(getBattleVariable(engine, 'stage')).toBe(1);
        run(engine, ROUND_DURATION + STAGE.drainSec + 1);
        expect(getBattleVariable(engine, 'first_done')).toBe(1);
        expect(getBattleVariable(engine, 'stage')).toBe(2);
        run(engine, ROUND_DURATION - 2);
        expect(getNightfall(engine)!.feeding).toBeNull();
        run(engine, 5);
        expect(getBattleVariable(engine, 'second_done')).toBe(1);
        expect(dead(engine)).toBe(2);
    });

    it('that wait for their variable leave the edge where it is', () => {
        const engine = setup([first, { ...second, startVariable: 'go' }]);
        run(engine, 30);
        expect(getBattleVariable(engine, 'first_done')).toBe(1);
        expect(getBattleVariable(engine, 'stage')).toBe(1);
        expect(edge(engine)).toBeCloseTo(220 - HOLD);
        setBattleVariable(engine, 'go', 1);
        run(engine, 1);
        expect(getBattleVariable(engine, 'stage')).toBe(2);
        expect(edge(engine)).toBeGreaterThan(220 - HOLD);
    });
});

describe('nightfall: the edge', () => {
    it('hurries after a party that has gone ahead, and has what it left burning', () => {
        const engine = setup([
            { ...STAGE, lights: [NEAR], by: 'rush' },
            { ...STAGE, id: 'second', lights: [FAR], startVariable: 'go', hurriesTo: { px: 400, perSec: 200 } },
        ]);
        run(engine, 3);
        expect(edge(engine)).toBeCloseTo(220 - HOLD);
        setBattleVariable(engine, 'go', 1);
        run(engine, 1.5);
        expect(edge(engine)).toBeGreaterThan(220 - HOLD + 1.2 * 200);
        expect(listNightfallLights(engine)).toEqual(['taken', 'lit']);
        // Nobody drank it: no cue for what answers a light going out.
        expect(dead(engine)).toBe(0);
        run(engine, 2);
        expect(edge(engine)).toBeLessThan(620 - HOLD + 1);
    });

    it('goes no further than its stage lets it, until the next stage', () => {
        const capped = { ...STAGE, lights: [NEAR], notPastPx: 90, doneVariable: 'done' };
        const engine = setup([capped, { ...STAGE, id: 'second', lights: [FAR], startVariable: 'go' }]);
        run(engine, ROUND_DURATION + STAGE.drainSec + 20);
        expect(getBattleVariable(engine, 'done')).toBe(1);
        expect(edge(engine)).toBeCloseTo(90);
        setBattleVariable(engine, 'go', 1);
        run(engine, 10);
        expect(edge(engine)).toBeCloseTo(620 - HOLD);
    });

    it('follows at the speed of its stage', () => {
        const engine = setup([{ ...STAGE, lights: [FAR], edgePxPerSec: 20 }]);
        // The stage starts at the end of the first tick.
        run(engine, DT);
        const from = edge(engine);
        run(engine, 5);
        expect(edge(engine) - from).toBeCloseTo(100);
    });

    it('is there from the start, stops short of a burning light and rolls on when it is out', () => {
        const engine = setup([STAGE]);
        expect(engine.getDarkEdge()).toEqual({ axis: 'y', atPx: START });
        run(engine, 0.5);
        expect(edge(engine)).toBeCloseTo(START + 40, -1);
        run(engine, ROUND_DURATION - 0.5);
        expect(edge(engine)).toBeCloseTo(220 - HOLD);
        expect(getNightfall(engine)!.edgePx).toBe(edge(engine));
        let last = edge(engine);
        run(engine, 20, () => {
            expect(edge(engine)).toBeGreaterThanOrEqual(last);
            last = edge(engine);
            for (const { row } of listBurningLights(engine)) expect(last).toBeLessThanOrEqual((row + 0.5) * 40 - HOLD + 1e-6);
        });
        expect(last).toBeCloseTo(620 - HOLD);
    });

    it('comes to the lights of the next stage by itself', () => {
        const engine = setup([{ ...STAGE, lights: [NEAR] }, { ...STAGE, id: 'second', lights: [FAR], pauseRounds: 5 }]);
        run(engine, 30);
        expect(edge(engine)).toBeCloseTo(620 - HOLD);
    });

    it('runs along x just as well', () => {
        const engine = setup([{ ...STAGE, lights: [MIDDLE] }], [MIDDLE], { axis: 'x' });
        run(engine, 8);
        expect(engine.getDarkEdge()).toEqual({ axis: 'x', atPx: expect.closeTo(8.5 * 40 - HOLD) });
    });

    it('creeps on to where it presses, and does so again after it is thrown back', () => {
        const engine = setup([{ ...STAGE, lights: [], pressesTo: { px: 200, perSec: 10 } }]);
        run(engine, 5);
        expect(edge(engine)).toBeCloseTo(START + 50, -1);
        run(engine, 20);
        expect(edge(engine)).toBeCloseTo(200);
        expect(pushDarkEdge(engine, 80, 0.5)).toBe(true);
        run(engine, 0.5);
        expect(edge(engine)).toBeCloseTo(120);
        run(engine, 2);
        expect(edge(engine)).toBeCloseTo(140, -1);
        run(engine, 20);
        expect(edge(engine)).toBeCloseTo(200);
    });

    it('is not thrown back behind where it began, and lights that are out stay out', () => {
        const engine = setup([STAGE]);
        expect(pushDarkEdge(engine, 80, 0.5)).toBe(false);
        run(engine, ROUND_DURATION + STAGE.drainSec + 1);
        expect(dead(engine)).toBe(1);
        expect(pushDarkEdge(engine, 5000, 0.5)).toBe(true);
        run(engine, 0.5);
        expect(edge(engine)).toBeCloseTo(START);
        expect(listBurningLights(engine)).toEqual([MIDDLE, FAR]);
    });

    it('stays behind the light of a path, which ends the stage when it arrives', () => {
        const light = { id: 'lamp', x: 300, y: 260, phase: 'roll' } as LightPathView;
        paths.list = [light];
        const engine = setup([{ ...STAGE, lights: [], behindLightPath: 'lamp', doneVariable: 'done' }]);
        run(engine, 5);
        expect(edge(engine)).toBeCloseTo(260 - HOLD);
        light.y = 400;
        run(engine, 5);
        expect(edge(engine)).toBeCloseTo(400 - HOLD);
        expect(getBattleVariable(engine, 'done')).toBe(0);
        light.phase = 'arrived';
        run(engine, DT);
        expect(getBattleVariable(engine, 'done')).toBe(1);
    });
});

it('a battle without a nightfall has no view, and nothing to push', () => {
    const engine = buildTinyBattleEngine({ gridW: 8, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    expect(getNightfall(engine)).toBeNull();
    expect(getNightfall({})).toBeNull();
    expect(pushDarkEdge(engine, 40, 1)).toBe(false);
});
