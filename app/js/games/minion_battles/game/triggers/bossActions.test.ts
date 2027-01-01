/** The `defeatUnits`, `speak` and `pushDarkEdge` trigger actions on a real GameEngine. */
import { afterEach, describe, expect, it } from 'vitest';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { setBattleVariable } from '../battleVariables';
import { getEffectDef } from '../effect_defs';
import { findSpeakingUnitId, SPEECH_EFFECT_TYPE, speechSeconds } from '../effect_defs/speechEffects';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { MAX_TIME_STOP_TICK_SECONDS } from '../time/timeConstants';
import { Unit } from '../units/Unit';
import { UnitTag } from '../units/unitTag';
import type { TriggerAction, TriggerDef } from './triggerTypes';

const BOSS = 'swarmling';
const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** Runs `actions` on the first tick the battle variable `go` is set. */
function onGo(actions: TriggerAction[]): TriggerDef {
    return {
        id: 'on_go',
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'battleVariableAtLeast', variable: 'go', value: 1 }],
        actions,
    };
}

function addUnit(engine: GameEngine, id: string, col: number, owner: 'hero' | 'boss'): Unit {
    const hero = owner === 'hero';
    const unit = new Unit({
        id,
        x: (col + 0.5) * CELL_SIZE,
        y: 5.5 * CELL_SIZE,
        hp: 50,
        maxHp: 50,
        speed: 0,
        teamId: hero ? 'player' : 'enemy',
        ownerId: hero ? 'p1' : 'ai',
        characterId: hero ? 'player' : BOSS,
        name: id,
        abilities: [],
    });
    engine.state.unitManager.addUnit(unit);
    return unit;
}

function makeEngine(actions: TriggerAction[]): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    const terrainManager = new TerrainManager(new TerrainGrid(30, 30, CELL_SIZE, TerrainType.Grass));
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 3, terrainManager });
    engine.registerTriggers([onGo(actions)]);
    engine.isPaused = false;
    return engine;
}

/** One tick, answering any open order pause with a wait. */
function step(engine: GameEngine): void {
    const waiting = engine.waitingForOrders;
    if (waiting) {
        for (const { unitId } of waiting.waiters) {
            engine.state.orderMgr.queueOrder(waiting.atTick, { unitId, abilityId: 'wait', targets: [], endTurn: true });
        }
        engine.tryResumeParallel();
    }
    (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
}

function fire(engine: GameEngine): void {
    setBattleVariable(engine, 'go', 1);
    step(engine);
}

describe('defeatUnits', () => {
    it('kills every living unit of the character, also one nobody can hit, with the usual death event', () => {
        const engine = makeEngine([{ type: 'defeatUnits', characterId: BOSS }]);
        const hero = addUnit(engine, 'hero', 2, 'hero');
        const bosses = [addUnit(engine, 'a', 8, 'boss'), addUnit(engine, 'b', 12, 'boss')];
        bosses[0]!.tags = [UnitTag.Intangible];
        const died: string[] = [];
        engine.eventBus.on('unit_died', (e) => died.push(e.unitId));
        fire(engine);
        expect(died.sort()).toEqual(['a', 'b']);
        expect(bosses.every((u) => !u.isAlive())).toBe(true);
        expect(hero.isAlive()).toBe(true);
    });
});

describe('speak', () => {
    const LINES = [
        { characterId: BOSS, text: 'x'.repeat(100) },
        { characterId: 'nobody_here', text: 'unsaid' },
        { characterId: BOSS, text: 'y'.repeat(100), voice: 'shadow' as const },
    ];
    const total = speechSeconds(LINES[0]!.text) + speechSeconds(LINES[2]!.text);

    const setup = (holdBattle: boolean) => {
        const engine = makeEngine([{ type: 'speak', lines: LINES, holdBattle }]);
        addUnit(engine, 'hero', 2, 'hero');
        addUnit(engine, 'boss', 8, 'boss');
        fire(engine);
        return engine;
    };

    it('shows the lines that have a speaker, one after the other', () => {
        const engine = setup(false);
        const said = engine.effects.filter((e) => e.effectType === SPEECH_EFFECT_TYPE);
        expect(said).toHaveLength(2);
        expect(said[0]!.delay).toBeUndefined();
        expect(said[1]!.delay).toBeCloseTo(said[0]!.duration, 9);
        expect(getEffectDef(SPEECH_EFFECT_TYPE)).not.toBe(getEffectDef('no such effect'));
        expect(engine.storyPauseActive).toBe(false);
    });

    /** One tick with nobody giving orders. */
    const stepUnanswered = (engine: GameEngine) =>
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);

    it('holds the battle for all of them, past what a Time Stop allows, then lets go', () => {
        expect(total).toBeGreaterThan(MAX_TIME_STOP_TICK_SECONDS);
        const engine = setup(true);
        const from = engine.gameTime;
        const ticks = Math.round(total / FIXED_DT);
        for (let i = 0; i < ticks; i++) stepUnanswered(engine);
        // The battle stood still: no round time, no cast and no cooldown went by.
        expect(engine.gameTime).toBe(from);
        expect(engine.isSceneActive).toBe(true);
        stepUnanswered(engine);
        expect(engine.isSceneActive).toBe(false);
        expect(engine.gameTime).toBeGreaterThan(from);
    });

    it('plays on with a free hero and nobody giving orders, and asks for them when it is over', () => {
        const engine = setup(true);
        expect(engine.waitingForOrders).toBeNull();
        expect(engine.isSimulationHalted).toBe(false);
        expect(findSpeakingUnitId(engine.effects)).toBe('boss');
        for (let i = 0; i < Math.round(total / FIXED_DT); i++) {
            stepUnanswered(engine);
            expect(engine.waitingForOrders).toBeNull();
        }
        stepUnanswered(engine);
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual(['hero']);
    });

    it('is as long as its lines at any battle speed', () => {
        const engine = makeEngine([{ type: 'speak', lines: LINES, holdBattle: true }]);
        engine.timeManager.setBasePace(0.5);
        addUnit(engine, 'hero', 2, 'hero');
        addUnit(engine, 'boss', 8, 'boss');
        fire(engine);
        expect(engine.timeManager.timeStops.map((s) => s.durationTicks)).toEqual([Math.round(total / FIXED_DT)]);
    });

    it('a battle restored in the middle of it does not ask for orders either', () => {
        const engine = setup(true);
        const restored = GameEngine.fromJSON(engine.toJSON(), 'p1', engine.terrainManager);
        engines.push(restored);
        expect(restored.isSceneActive).toBe(true);
        expect(restored.waitingForOrders).toBeNull();
    });
});

describe('pushDarkEdge', () => {
    it('throws the dark edge back by that many tiles', () => {
        const engine = makeEngine([{ type: 'pushDarkEdge', tiles: 3, seconds: 1 }]);
        addUnit(engine, 'hero', 2, 'hero');
        // With no lights to stop for, the edge only creeps to `pressesTo`.
        engine.directorManager.add({
            type: 'nightfall',
            id: 'night',
            axis: 'y',
            startAtPx: 0,
            holdBackPx: 0,
            speedPxPerSec: 1000,
            stages: [{
                id: 'only',
                lights: [],
                pauseRounds: 0,
                everySec: 1,
                drainSec: 1,
                by: 'clock',
                // Short of the hero, who stays out of the dark.
                pressesTo: { px: 160, perSec: 1000 },
            }],
            stageVariable: 'stage',
            deadLightsVariable: 'dead',
        });
        for (let i = 0; i < 90; i++) step(engine);
        const before = engine.getDarkEdge()!.atPx;
        fire(engine);
        let lowest = before;
        for (let i = 0; i < 90; i++) {
            step(engine);
            lowest = Math.min(lowest, engine.getDarkEdge()!.atPx);
        }
        expect(before - lowest).toBeGreaterThan(2 * CELL_SIZE);
        expect(before - lowest).toBeLessThanOrEqual(3 * CELL_SIZE + 1e-6);
    });
});
