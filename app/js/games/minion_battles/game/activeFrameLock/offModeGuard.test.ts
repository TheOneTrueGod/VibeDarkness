/**
 * Off-mode guard (plan `docs/plans/active-frame-time-lock.md`, Step 12): with the rule off, a Rock Slide cast
 * leaves no trace of the Active Frame Time Lock: no controller, no new JSON fields, no new events, and the clock
 * stays default.
 */
import '../../abilities/AbilityRegistry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { earthCoreRockSpikeScenario } from '../../testing/scenarios/abilities/earthCoreScenarios';
import { DEFAULT_BATTLE_RULES } from '../battleRules';
import type { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';

beforeAll(() => {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) =>
            clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
        );
    }
});

afterAll(() => {
    vi.unstubAllGlobals();
});

const WATCHED_EVENTS = [
    'active_frame_lock_started',
    'active_frame_lock_ended',
    'time_stop_started',
    'time_stop_ended',
    'time_stop_exempt_changed',
] as const;

describe('Active Frame Time Lock off-mode guard', () => {
    it('a Rock Slide cast with the rule off leaves no lock state, JSON fields or events', () => {
        resetGameObjectIdCounter(1);
        const engine = earthCoreRockSpikeScenario.buildEngine() as GameEngine;
        const fired: string[] = [];
        for (const name of WATCHED_EVENTS) {
            engine.eventBus.on(name, () => fired.push(name));
        }
        for (const order of earthCoreRockSpikeScenario.getInitialOrders(engine)) {
            engine.state.orderMgr.applyOrder(order);
        }

        expect(engine.battleRules).toEqual(DEFAULT_BATTLE_RULES);

        let sawRock = false;
        let sawCast = false;
        for (let i = 0; i < 240; i++) {
            if (engine.waitingForOrders) {
                for (const waiter of engine.waitingForOrders.waiters) {
                    engine.state.orderMgr.applyOrder({ unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
                }
                engine.tryResumeParallel();
            }
            engine.stepSimulationFixedTicks(1);

            expect(engine.activeFrameLock).toBeNull();
            expect(engine.activeFrameLockHooks).toBeNull();
            expect(engine.isUnitOrderPauseHeld(engine.getLocalPlayerUnit()!.id)).toBe(false);
            expect(engine.state.timeManager.isDefault()).toBe(true);
            expect(engine.state.timeManager.timeStops).toHaveLength(0);

            const json = engine.toJSON() as unknown as Record<string, unknown>;
            expect('battleRules' in json).toBe(false);
            expect('activeFrameLock' in json).toBe(false);
            expect('timeManager' in json).toBe(false);
            const projectiles = JSON.stringify(json.projectiles);
            if (engine.projectiles.some((p) => p.active)) sawRock = true;
            expect(projectiles).not.toContain('sourceCastId');

            if (engine.getLocalPlayerUnit()!.activeAbilities.some((a) => a.abilityId === '0537')) sawCast = true;
            if (sawCast && !engine.getLocalPlayerUnit()!.activeAbilities.length && !engine.projectiles.some((p) => p.active)) break;
        }

        // The run actually exercised the cast and its rock.
        expect(sawCast).toBe(true);
        expect(sawRock).toBe(true);
        expect(fired).toEqual([]);
    });
});
