/**
 * CastBehaviours.TimeStopWindow on a tiny engine: the world stops when the window opens with the caster exempt (it
 * keeps casting, everyone else is frozen), and time resumes at the window's end or when the cast is interrupted.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineAbility } from '../defineAbility';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase } from '../abilityTimings';
import { CastBehaviours } from './index';
import { readTimeStopWindowPayload } from './TimeStopWindowBehaviour';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import { executeUnitAbility, interruptUnitAbilities } from '../../game/units/unitAbilityLifecycle';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import type { TimeStop } from '../../game/time/TimeManager';

const STOP_ID = 'test_time_stop_window';
const WINDOW = 0.5;

const StopAbility = defineAbility({
    id: STOP_ID,
    name: 'Time Stop Window Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    targets: [],
    abilityTimings: [
        {
            id: 'stop',
            start: 0,
            end: WINDOW,
            abilityPhase: AbilityPhase.Active,
            castBehaviours: [{ timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.TimeStopWindow() }],
        },
        { id: 'after', start: WINDOW, end: WINDOW + 0.3, abilityPhase: AbilityPhase.Cooldown },
    ],
    getTooltipText: () => ['Time stop probe'],
    getRange: () => ({ minRange: 0, maxRange: 1000 }),
});

let engine: GameEngine | null = null;

function scene(): { engine: GameEngine; caster: Unit; hero: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 8, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    engine = eng;
    const caster = createTargetDummyAtWorld(eng, 60, 60, { id: 'caster' });
    initializeAbilityRuntimeForUnit(caster);
    eng.addUnit(caster, 'initialGameSpawn');
    const hero = spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x: 220, y: 220, abilities: [] });
    return { engine: eng, caster, hero };
}

function tick(eng: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

const stopsOf = (eng: GameEngine): TimeStop[] => (eng.state.timeManager as unknown as { timeStops: TimeStop[] }).timeStops;

describe('CastBehaviours.TimeStopWindow', () => {
    beforeAll(() => registerAbilityForTest(StopAbility));
    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('stops the world with the caster exempt, and resumes at the window end', () => {
        const { engine: eng, caster, hero } = scene();
        executeUnitAbility(caster, StopAbility, [], eng);
        tick(eng, 2);
        const stops = stopsOf(eng);
        expect(stops).toHaveLength(1);
        expect(stops[0]!.exemptActorIds).toEqual([caster.id]);
        expect(stops[0]!.sourceActorId).toBe(caster.id);
        const payload = readTimeStopWindowPayload(caster.activeAbilities[0]!.castBehaviourPayloads?.['stop_0']);
        expect(payload).toEqual({ stopId: stops[0]!.id, ended: false });

        const worldAt = eng.gameTime;
        const heroAt = hero.localTime;
        const casterAt = caster.localTime;
        tick(eng, 10);
        expect(eng.gameTime).toBe(worldAt);
        expect(hero.localTime).toBe(heroAt);
        expect(caster.localTime).toBeGreaterThan(casterAt);

        tick(eng, Math.round(WINDOW * 60));
        expect(stopsOf(eng)).toHaveLength(0);
        // Still casting (cooldown), but the world runs again.
        expect(caster.activeAbilities).toHaveLength(1);
        const worldAfter = eng.gameTime;
        tick(eng, 3);
        expect(eng.gameTime).toBeGreaterThan(worldAfter);
    });

    it('ends the stop when the cast is interrupted', () => {
        const { engine: eng, caster } = scene();
        executeUnitAbility(caster, StopAbility, [], eng);
        tick(eng, 5);
        expect(stopsOf(eng)).toHaveLength(1);
        interruptUnitAbilities(caster, eng);
        expect(stopsOf(eng)).toHaveLength(0);
        const worldAt = eng.gameTime;
        tick(eng, 3);
        expect(eng.gameTime).toBeGreaterThan(worldAt);
    });
});
