/**
 * Off-mode guard for real time mode: the turn-based game is the main one, so with the rule off nothing of the mode may
 * exist. No controller, no hook, no new saved key, no new fingerprint mix, and orders still pause the battle.
 */
import '../../abilities/AbilityRegistry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { earthCoreRockSpikeScenario } from '../../testing/scenarios/abilities/earthCoreScenarios';
import { throwKnifeComboScenario } from '../../testing/scenarios/abilities/throwKnifeComboScenario';
import { DEFAULT_BATTLE_RULES } from '../battleRules';
import { FingerprintEvent } from '../Fingerprint';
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

/** Every key anywhere in a saved state. */
function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
    if (typeof value !== 'object' || value === null) return keys;
    for (const [key, child] of Object.entries(value)) {
        if (!Array.isArray(value)) keys.add(key);
        collectKeys(child, keys);
    }
    return keys;
}

function answerPauseWithWait(engine: GameEngine): void {
    for (const waiter of engine.waitingForOrders?.waiters ?? []) {
        engine.state.orderMgr.applyOrder({ unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
}

describe('real time mode off', () => {
    it('leaves no controller, hook, saved key or fingerprint mix during a cast', () => {
        resetGameObjectIdCounter(1);
        const engine = earthCoreRockSpikeScenario.buildEngine() as GameEngine;
        const heroId = engine.getLocalPlayerUnit()!.id;
        const orders = earthCoreRockSpikeScenario.getInitialOrders(engine);
        const mix = vi.spyOn(engine, 'mixRuntimeFingerprint');
        let ordersApplied = 0;
        const applied = vi.spyOn(engine, 'mixOrderFingerprint');
        for (const order of orders) engine.state.orderMgr.applyOrder(order);

        let sawPause = false;
        for (let i = 0; i < 240; i++) {
            if (engine.waitingForOrders) {
                sawPause = true;
                answerPauseWithWait(engine);
            }
            engine.stepSimulationFixedTicks(1);

            expect(engine.realTime).toBeNull();
            expect(engine.offerHeldDecision).toBeNull();
            expect(engine.isUnitOrderPauseHeld(heroId)).toBe(false);
            expect(engine.reactionsOffered).toBe(true);
            const keys = collectKeys(engine.toJSON());
            for (const key of ['battleRules', 'realTime', 'steer', 'basePace']) expect(keys.has(key), key).toBe(false);
        }

        expect(engine.battleRules).toEqual(DEFAULT_BATTLE_RULES);
        expect(sawPause).toBe(true);
        for (const [, abilityId] of applied.mock.calls) {
            ordersApplied++;
            expect(abilityId).not.toContain('realtime');
        }
        expect(ordersApplied).toBeGreaterThan(0);
        // A tick mixes its end once. The unit state hash of real time mode would add more.
        const tickEnds = mix.mock.calls.filter(([tag]) => tag === FingerprintEvent.TICK_END).length;
        expect(tickEnds).toBe(engine.gameTick);
    });

    it('still pauses the battle at a Combo point', () => {
        resetGameObjectIdCounter(1);
        const engine = throwKnifeComboScenario.buildEngine() as GameEngine;
        for (const order of throwKnifeComboScenario.getInitialOrders(engine)) engine.state.orderMgr.applyOrder(order);
        const hero = engine.getLocalPlayerUnit()!;
        for (let i = 0; i < 240 && !engine.waitingForOrders; i++) engine.stepSimulationFixedTicks(1);
        expect(engine.waitingForOrders?.waiters.map((waiter) => waiter.unitId)).toEqual([hero.id]);
        expect(hero.activeAbilities[0]?.conditionalCancelPaused).toBe(true);
    });
});
