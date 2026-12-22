/**
 * Staged-scene trigger actions (`paintTerrain`, `addBattleVariable`, `timeStop`, `swapUnits`, `playEcho`) on a real
 * GameEngine, so Time Stops, order pauses and checkpoints are the live ones.
 */
import { describe, expect, it } from 'vitest';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { getBattleVariable, setBattleVariable } from '../battleVariables';
import { getEffectDef } from '../effect_defs';
import {
    createEchoEffects,
    ECHO_FIGURE_EFFECT_TYPE,
    ECHO_LINE_EFFECT_TYPE,
    type EchoLineData,
} from '../effect_defs/echoEffects';
import { fingerprintToHex } from '../Fingerprint';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { MAX_TIME_STOP_TICK_SECONDS } from '../time/timeConstants';
import { Unit } from '../units/Unit';
import type { EchoDef, TriggerAction, TriggerDef } from './triggerTypes';

const PROP = 'swarmling';
const ticksFor = (seconds: number) => Math.round(seconds / FIXED_DT);
const centre = (cell: number) => (cell + 0.5) * CELL_SIZE;
const cellOf = (u: Unit) => [Math.floor(u.x / CELL_SIZE), Math.floor(u.y / CELL_SIZE)];

/** Runs `actions` on the first tick battle variable `variable` is set. */
function when(variable: string, actions: TriggerAction[]): TriggerDef {
    return {
        id: `on_${variable}`,
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'battleVariableAtLeast', variable, value: 1 }],
        actions,
    };
}

function addUnit(engine: GameEngine, id: string, col: number, row: number, owner: 'hero' | 'prop'): Unit {
    const hero = owner === 'hero';
    const unit = new Unit({
        id,
        x: centre(col),
        y: centre(row),
        hp: 50,
        maxHp: 50,
        speed: hero ? 100 : 0,
        teamId: hero ? 'player' : 'enemy',
        ownerId: hero ? 'p1' : 'ai',
        characterId: hero ? 'player' : PROP,
        name: id,
        abilities: [],
    });
    engine.state.unitManager.addUnit(unit);
    return unit;
}

function makeEngine(triggers: TriggerDef[], paint?: (grid: TerrainGrid) => void): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(30, 30, CELL_SIZE, TerrainType.Grass);
    paint?.(grid);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 3, terrainManager: new TerrainManager(grid) });
    engine.registerTriggers(triggers);
    engine.isPaused = false;
    return engine;
}

function step(engine: GameEngine): void {
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
}

/** Answers an open order pause with a wait for every waiter. */
function answerOrders(engine: GameEngine): void {
    const waiting = engine.waitingForOrders;
    if (!waiting) return;
    for (const { unitId } of waiting.waiters) {
        engine.state.orderMgr.queueOrder(waiting.atTick, { unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
}

function runTicks(engine: GameEngine, n: number): void {
    const target = engine.gameTick + n;
    for (let guard = 0; engine.gameTick < target && guard < n * 4 + 20; guard++) {
        answerOrders(engine);
        step(engine);
    }
    expect(engine.gameTick).toBe(target);
}

const go = (engine: GameEngine, variable = 'go') => setBattleVariable(engine, variable, 1);

describe('paintTerrain and addBattleVariable', () => {
    it('repaints every listed cell except void and off-grid ones', () => {
        const engine = makeEngine(
            [when('go', [{
                type: 'paintTerrain',
                cells: [{ col: 4, row: 4 }, { col: 5, row: 4 }, { col: 6, row: 4 }, { col: 99, row: 4 }],
                terrain: TerrainType.Gravel,
            }])],
            (grid) => {
                grid.set(4, 4, TerrainType.ShallowWater);
                grid.set(5, 4, TerrainType.SealedFloor);
                grid.set(6, 4, TerrainType.Impassable);
            },
        );
        go(engine);
        step(engine);
        const at = (col: number) => engine.terrainManager!.getEffectiveTerrainType(col, 4);
        expect([at(4), at(5), at(6)]).toEqual([TerrainType.Gravel, TerrainType.Gravel, TerrainType.Impassable]);
        engine.destroy();
    });

    it('adds to a variable, counting from 0 when it was never set', () => {
        const engine = makeEngine([
            when('go', [
                { type: 'addBattleVariable', variable: 'n', amount: 2 },
                { type: 'addBattleVariable', variable: 'n', amount: 3 },
            ]),
        ]);
        go(engine);
        step(engine);
        expect(getBattleVariable(engine, 'n')).toBe(5);
        engine.destroy();
    });
});

describe('pulse', () => {
    it('shows rings at the point, sized and timed as asked', () => {
        const engine = makeEngine([when('go', [{ type: 'pulse', at: { x: 400, y: 320 }, radiusPx: 90, seconds: 2, colors: [1, 2, 3] }])]);
        addUnit(engine, 'hero', 5, 5, 'hero');
        setBattleVariable(engine, 'go', 1);
        step(engine);
        const pulse = engine.effects.find((e) => e.effectType === 'Pulse')!;
        expect([pulse.x, pulse.y, pulse.duration]).toEqual([400, 320, 2]);
        expect(pulse.effectData).toMatchObject({ maxRadius: 90, colors: [1, 2, 3] });
        engine.destroy();
    });
});

describe('timeStop', () => {
    it('freezes everyone for its length, then the battle carries on', () => {
        const engine = makeEngine([when('go', [{ type: 'timeStop', seconds: 0.5 }])]);
        const hero = addUnit(engine, 'hero', 5, 5, 'hero');
        runTicks(engine, 3);
        go(engine);
        runTicks(engine, 1);
        const worldTime = engine.gameTime;
        runTicks(engine, ticksFor(0.5));
        expect(engine.gameTime).toBe(worldTime);
        expect(hero.localFrozen).toBe(true);
        runTicks(engine, 10);
        expect(hero.localFrozen).toBe(false);
        expect(engine.gameTime).toBeCloseTo(worldTime + 10 * FIXED_DT, 9);
        engine.destroy();
    });
});

/** A two-second stop during which heroes trade with the props in cols 10-19, one pair every half second. */
const SWAP_SCENE: TriggerAction[] = [
    { type: 'timeStop', seconds: 2 },
    {
        type: 'swapUnits',
        units: { owner: 'anyPlayer' },
        withUnits: { characterId: PROP },
        region: { type: 'rect', col: 10, row: 0, width: 10, height: 30 },
        intervalSeconds: 0.5,
    },
];

function swapEngine() {
    const engine = makeEngine([when('go', SWAP_SCENE)]);
    const heroes = [addUnit(engine, 'h1', 4, 5, 'hero'), addUnit(engine, 'h2', 4, 9, 'hero')];
    const outside = addUnit(engine, 'outside', 25, 5, 'prop');
    const props = [12, 15, 18].map((col, i) => addUnit(engine, `prop${i}`, col, 12, 'prop'));
    runTicks(engine, 3);
    go(engine);
    runTicks(engine, 1);
    return { engine, heroes, outside, props };
}

describe('swapUnits', () => {
    it('trades one pair per interval during a Time Stop and leaves the extras alone', () => {
        const { engine, heroes, outside, props } = swapEngine();
        const [h1, h2] = heroes as [Unit, Unit];
        runTicks(engine, ticksFor(0.5) - 1);
        expect(cellOf(h1)).toEqual([4, 5]);
        runTicks(engine, 1);
        expect([cellOf(h1), cellOf(props[0]!)]).toEqual([[12, 12], [4, 5]]);
        expect(cellOf(h2)).toEqual([4, 9]);
        expect(engine.effects.filter((e) => e.effectType === 'Pulse')).toHaveLength(2);

        runTicks(engine, ticksFor(0.5));
        expect(engine.worldPace).toBe(0);
        expect([cellOf(h2), cellOf(props[1]!)]).toEqual([[15, 12], [4, 9]]);
        expect(cellOf(props[2]!)).toEqual([18, 12]);
        expect(cellOf(outside)).toEqual([25, 5]);
        engine.destroy();
    });

    it('skips a pair that lost a member before its turn', () => {
        const { engine, heroes, props } = swapEngine();
        props[0]!.hp = 0;
        runTicks(engine, ticksFor(1));
        expect(cellOf(heroes[0]!)).toEqual([4, 5]);
        expect(cellOf(heroes[1]!)).toEqual([15, 12]);
        engine.destroy();
    });

    it('trades everyone at once with no interval', () => {
        const swap: TriggerAction = {
            type: 'swapUnits', units: { owner: 'anyPlayer' }, withUnits: { characterId: PROP }, intervalSeconds: 0,
        };
        const engine = makeEngine([when('go', [{ type: 'timeStop', seconds: 1 }, swap])]);
        const heroes = [4, 6].map((col) => addUnit(engine, `h${col}`, col, 5, 'hero'));
        [12, 15].forEach((col) => addUnit(engine, `prop${col}`, col, 12, 'prop'));
        go(engine);
        step(engine);
        expect(heroes.map(cellOf)).toEqual([[12, 12], [15, 12]]);
        engine.destroy();
    });

    it('a battle restored between two trades finishes them exactly as the original does', () => {
        const { engine } = swapEngine();
        runTicks(engine, ticksFor(0.75));
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, 'p1', engine.terrainManager, {
            checkpointRuntimeFingerprintHex: fingerprintToHex(engine.runtimeFingerprint),
        });
        restored.setTriggers([when('go', SWAP_SCENE)]);
        restored.isPaused = false;

        for (const battle of [engine, restored]) runTicks(battle, ticksFor(2));
        const places = (battle: GameEngine) => battle.units.map((u) => [u.id, u.x, u.y]);
        expect(places(restored)).toEqual(places(engine));
        expect(cellOf(restored.getUnit('h2')!)).toEqual([15, 12]);
        expect(restored.gameTime).toBe(engine.gameTime);
        expect(fingerprintToHex(restored.runtimeFingerprint)).toBe(fingerprintToHex(engine.runtimeFingerprint));
        engine.destroy();
        restored.destroy();
    });

    it('saves nothing extra when no trade is pending', () => {
        const { engine } = swapEngine();
        const saved = () => JSON.stringify(engine.toJSON()).includes('unitSwaps');
        expect(saved()).toBe(true);
        runTicks(engine, ticksFor(1));
        expect(saved()).toBe(false);
        engine.destroy();
    });
});

const AT = { x: 400, y: 400 };
const ECHOES: EchoDef[] = ['first', 'second'].map((id) => ({
    id,
    line: id,
    seconds: 1,
    figures: [{ sprite: 'a', dx: -30, dy: 0 }, { sprite: 'b', dx: 30, dy: 10, faceLeft: true, enterAtSec: 0.4 }],
}));

describe('playEcho', () => {
    const play: TriggerAction = { type: 'playEcho', echoes: ECHOES, counterVariable: 'played', at: AT };
    const lines = (engine: GameEngine) =>
        engine.effects
            .filter((e) => e.effectType === ECHO_LINE_EFFECT_TYPE)
            .map((e) => (e.effectData as unknown as EchoLineData).line);

    it('plays the list in order whichever trigger fires first, each inside its own Time Stop', () => {
        const engine = makeEngine(['a', 'b', 'c'].map((v) => when(v, [play])));
        addUnit(engine, 'hero', 5, 5, 'hero');
        const seen: string[][] = [];
        const stops: number[] = [];
        engine.eventBus.on('time_stop_started', (e) => stops.push(e.durationTicks));
        for (const variable of ['c', 'a', 'b']) {
            const before = lines(engine).length;
            go(engine, variable);
            runTicks(engine, 1);
            seen.push(lines(engine).slice(before));
            runTicks(engine, ticksFor(1) + 5);
            expect(engine.worldPace).toBe(1);
        }
        expect(seen).toEqual([['first'], ['second'], []]);
        expect(stops).toEqual([ticksFor(1), ticksFor(1)]);
        expect(getBattleVariable(engine, 'played')).toBe(2);
        engine.destroy();
    });

    it('a hero who owes an order as the scene starts stalls neither the scene nor the battle', () => {
        const engine = makeEngine([when('go', [play])]);
        const hero = addUnit(engine, 'hero', 5, 5, 'hero');
        go(engine);
        step(engine); // The hero is free on this same tick, so the order pause and the stop start together.
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([hero.id]);
        expect(engine.timeManager.isTimeStopActive).toBe(true);

        const worldTime = engine.gameTime;
        const startTick = engine.gameTick;
        answerOrders(engine);
        // No more answers: nothing may ask for one until time resumes.
        for (let i = 0; i < ticksFor(1); i++) step(engine);
        expect(engine.gameTick).toBe(startTick + ticksFor(1));
        expect(engine.waitingForOrders).toBeNull();
        expect(engine.gameTime).toBe(worldTime);
        expect(engine.state.orderMgr.hasAnyPendingOrderForUnit(hero.id)).toBe(true);

        step(engine);
        expect(engine.worldPace).toBe(1);
        expect(engine.waitingForOrders).toBeNull(); // The kept order ran, so the hero does not owe another.
        expect(engine.state.orderMgr.hasAnyPendingOrderForUnit(hero.id)).toBe(false);
        runTicks(engine, 300);
        expect(engine.gameTime).toBeCloseTo(worldTime + 301 * FIXED_DT, 6);
        engine.destroy();
    });
});

describe('createEchoEffects', () => {
    it('places figures round the point, ends them with the scene, and holds at a pause', () => {
        const effects = createEchoEffects(ECHOES[0]!, AT);
        const figures = effects.filter((e) => e.effectType === ECHO_FIGURE_EFFECT_TYPE);
        expect(figures.map((e) => [e.x, e.y])).toEqual([[370, 400], [430, 410]]);
        for (const e of effects) {
            expect((e.delay ?? 0) + e.duration).toBeCloseTo(1, 9);
            expect(e.pauseBehaviour).toBe('hold');
        }
        const line = effects.find((e) => e.effectType === ECHO_LINE_EFFECT_TYPE)!;
        expect(line.y).toBeLessThan(Math.min(...figures.map((e) => e.y)));
    });

    it('never outlasts the longest Time Stop', () => {
        for (const e of createEchoEffects({ ...ECHOES[0]!, seconds: 60 }, AT)) {
            expect((e.delay ?? 0) + e.duration).toBeCloseTo(MAX_TIME_STOP_TICK_SECONDS, 9);
        }
    });

    it('draws a late figure only once it has entered', () => {
        const late = createEchoEffects(ECHOES[0]!, AT)[1]!;
        const def = getEffectDef(late.effectType);
        const context = { getEffectTexture: () => null };
        const visual = def.createVisual(late, context);
        late.renderUpdate(0.3);
        def.updateVisual(visual, late, context);
        expect(visual.alpha).toBe(0);
        late.renderUpdate(0.4);
        def.updateVisual(visual, late, context);
        expect(visual.alpha).toBeGreaterThan(0);
    });
});
