/**
 * Base pace: the speed of the whole battle (`TimeManager.basePace`), how `engine.latchBattleRules` starts it, and
 * how it is saved. At 1 nothing may differ from a battle that never heard of it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { BASE_PACE_MAX, BASE_PACE_MIN, type BattleRules } from '../battleRules';
import { fingerprintToHex } from '../Fingerprint';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import type { SerializedGameState } from '../types';
import { WORLD_PACE_MIN } from './timeConstants';
import { TimeManager } from './TimeManager';

const P = TINY_BATTLE_PLAYER_ID;

function managerAt(basePace: number): TimeManager {
    const tm = new TimeManager();
    tm.setBasePace(basePace);
    return tm;
}

/** No order pause ever forms, so ticks run back to back (what real time mode does through the same method). */
function holdOrderPauses(engine: GameEngine): GameEngine {
    vi.spyOn(engine, 'isUnitOrderPauseHeld').mockReturnValue(true);
    return engine;
}

function buildEngine(battleRules?: Partial<BattleRules>): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 16, localPlayerId: P, battleRules });
    spawnTinyPlayerUnit(engine, { playerId: P, x: 100, y: 100, abilities: [] });
    placeTargetDummy(engine, { x: 400, y: 300 });
    engine.isPaused = false;
    return holdOrderPauses(engine);
}

/** The checkpoint as it is stored, without the wall-clock timings. */
function save(engine: GameEngine): SerializedGameState {
    const { performanceLog: _performanceLog, ...rest } = engine.toJSON();
    return JSON.parse(JSON.stringify(rest)) as SerializedGameState;
}

function restore(engine: GameEngine): GameEngine {
    const restored = GameEngine.fromJSON(save(engine), P, engine.terrainManager, {
        checkpointRuntimeFingerprintHex: fingerprintToHex(engine.runtimeFingerprint),
        inferMissingOrderPause: false,
    });
    restored.isPaused = false;
    return holdOrderPauses(restored);
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('TimeManager base pace', () => {
    it('defaults to 1, clamps to its range and ignores a non-finite value', () => {
        const tm = new TimeManager();
        expect(tm.basePace).toBe(1);
        tm.setBasePace(0);
        expect(tm.basePace).toBe(BASE_PACE_MIN);
        tm.setBasePace(7);
        expect(tm.basePace).toBe(BASE_PACE_MAX);
        tm.setBasePace(0.5);
        tm.setBasePace(Number.NaN);
        expect(tm.basePace).toBe(0.5);
    });

    it('multiplies the focal pace, and WORLD_PACE_MIN clamps only the focal part', () => {
        const tm = managerAt(0.5);
        tm.resolveWorldPace([], 1);
        expect(tm.worldPace).toBe(0.5);
        tm.resolveWorldPace([0.5], 2);
        expect(tm.worldPace).toBe(0.25);
        tm.resolveWorldPace([0], 3);
        expect(tm.worldPace).toBe(0.5 * WORLD_PACE_MIN);
    });

    it('scales every actor once, on top of its tempo', () => {
        const tm = managerAt(0.5);
        tm.resolveWorldPace([], 1);
        expect(tm.getStepRate({ id: 'a' })).toBe(0.5);
        expect(tm.getStepRate({ id: 'a' }, 2)).toBe(1);
    });

    it('a Time Stop still stops the world, and exempt actors keep to the base pace', () => {
        const tm = managerAt(0.5);
        const stop = tm.startTimeStop({ durationTickSeconds: 1, exemptActorIds: ['c'], exemptRate: 3 }, 0);
        tm.resolveWorldPace([], 1);
        expect(tm.worldPace).toBe(0);
        expect(tm.getStepRate({ id: 'x' }, 2)).toBe(0);
        expect(tm.getStepRate({ id: 'c' }, 2)).toBe(3);
        tm.endTimeStop(stop.id);
        tm.resolveWorldPace([], 2);
        expect(tm.worldPace).toBe(0.5);
    });

    it('a Time Stop covers the same amount of action at any base pace', () => {
        const actionDuringStop = (basePace: number): { ticks: number; action: number } => {
            const tm = managerAt(basePace);
            tm.startTimeStop({ durationTickSeconds: 12 * FIXED_DT, exemptActorIds: ['c'] }, 0);
            let ticks = 0;
            let action = 0;
            for (let tick = 1; tick <= 500; tick++) {
                tm.resolveWorldPace([], tick);
                if (!tm.isTimeStopActive) break;
                ticks++;
                action += tm.getStepRate({ id: 'c' });
            }
            return { ticks, action };
        };
        expect(actionDuringStop(1)).toEqual({ ticks: 12, action: 12 });
        expect(actionDuringStop(0.5)).toEqual({ ticks: 24, action: 12 });
        expect(actionDuringStop(0.25)).toEqual({ ticks: 48, action: 12 });
    });

    it('is part of the saved state only when it is not 1', () => {
        const plain = new TimeManager();
        expect(plain.isDefault()).toBe(true);
        expect(Object.keys(plain.toJSON())).toEqual(['worldPace', 'timeStops', 'nextTimeStopSeq']);

        const slow = managerAt(0.5);
        expect(slow.isDefault()).toBe(false);
        const restored = TimeManager.fromJSON(JSON.parse(JSON.stringify(slow.toJSON())));
        expect(restored.basePace).toBe(0.5);

        restored.restoreFromJSON(null);
        expect(restored.basePace).toBe(1);
        expect(restored.isDefault()).toBe(true);
    });
});

describe('engine at a base pace', () => {
    it('latches the starting speed, and world and local time run at it while ticks do not', () => {
        const engine = buildEngine({ basePace: 0.5 });
        expect(engine.battleRules.basePace).toBe(0.5);
        expect(engine.timeManager.basePace).toBe(0.5);

        engine.stepSimulationFixedTicks(20);
        expect(engine.gameTick).toBe(20);
        expect(engine.worldPace).toBe(0.5);
        expect(engine.gameTime).toBeCloseTo(20 * FIXED_DT * 0.5, 9);
        expect(engine.getLocalPlayerUnit()!.localTime).toBeCloseTo(engine.gameTime, 9);
        engine.destroy();
    });

    it('a new game goes back to normal speed', () => {
        const engine = buildEngine({ basePace: 0.5 });
        engine.prepareForNewGame({ localPlayerId: P, randomSeed: 1 });
        expect(engine.timeManager.basePace).toBe(1);
        engine.destroy();
    });

    it('a restore keeps a speed changed during the battle, not the one it started at', () => {
        const engine = buildEngine({ basePace: 0.5 });
        engine.stepSimulationFixedTicks(5);
        engine.timeManager.setBasePace(0.25);
        engine.stepSimulationFixedTicks(3);

        expect(save(engine).battleRules).toEqual({ basePace: 0.5 });
        const restored = restore(engine);
        expect(restored.battleRules).toEqual(engine.battleRules);
        expect(restored.timeManager.basePace).toBe(0.25);

        engine.stepSimulationFixedTicks(10);
        restored.stepSimulationFixedTicks(10);
        expect(restored.gameTick).toBe(engine.gameTick);
        expect(restored.gameTime).toBe(engine.gameTime);
        expect(restored.getRuntimeFingerprintHex()).toBe(engine.getRuntimeFingerprintHex());
        engine.destroy();
        restored.destroy();
    });

    it('a speed set back to 1 during the battle also survives a restore', () => {
        const engine = buildEngine({ basePace: 0.5 });
        engine.stepSimulationFixedTicks(3);
        engine.timeManager.setBasePace(1);
        engine.stepSimulationFixedTicks(1);

        expect('timeManager' in save(engine)).toBe(false);
        const restored = restore(engine);
        expect(restored.battleRules.basePace).toBe(0.5);
        expect(restored.timeManager.basePace).toBe(1);
        engine.destroy();
        restored.destroy();
    });

    it('at pace 1 the fingerprint and the checkpoint match a battle with no rules at all', () => {
        const run = (battleRules?: Partial<BattleRules>): { fingerprints: string[]; json: SerializedGameState } => {
            const engine = buildEngine(battleRules);
            const fingerprints: string[] = [];
            for (let i = 0; i < 60; i++) {
                engine.stepSimulationFixedTicks(1);
                fingerprints.push(engine.getRuntimeFingerprintHex());
            }
            const json = save(engine);
            engine.destroy();
            return { fingerprints, json };
        };
        const latched = run({ basePace: 1 });
        expect(latched).toEqual(run());
        expect('timeManager' in latched.json).toBe(false);
        expect('battleRules' in latched.json).toBe(false);
    });
});
