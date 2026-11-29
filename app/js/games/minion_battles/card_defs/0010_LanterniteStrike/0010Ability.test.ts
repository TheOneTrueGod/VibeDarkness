import { describe, expect, it } from 'vitest';
// Load AbilityRegistry before ability modules so CastBehaviours finishes exporting
// before ability modules call it at load time.
import { getAbility } from '../../abilities/AbilityRegistry';
import { consumeAbilityUse, getAbilityUseConfig, initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { FIXED_DT, ROUND_DURATION } from '../../game/gameConstants';
import type { GameEngine } from '../../game/GameEngine';
import { createUnitFromSpawnConfig } from '../../game/units/index';
import type { Unit } from '../../game/units/Unit';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND, LANTERNITE_STRIKE_ID, LanterniteStrikeAbility } from './0010Ability';

void getAbility;

const QUARTER = ROUND_DURATION / LANTERNITE_STRIKE_ATTACKS_PER_ROUND;

function stepTo(engine: GameEngine, seconds: number): void {
    for (let guard = 0; engine.gameTime < seconds; guard++) {
        if (guard > 100_000) throw new Error(`engine stuck at t=${engine.gameTime}`);
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

/** A tiny battle (a player is needed for the clock to run) with one Lanternite that never acts on its own. */
function battleWithLanternite(): { engine: GameEngine; unit: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: TINY_BATTLE_PLAYER_ID });
    spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 220, y: 220, abilities: [] });
    return { engine, unit: lanternite(engine) };
}

function lanternite(engine: GameEngine): Unit {
    const unit = createUnitFromSpawnConfig(
        {
            id: 'lanternite',
            characterId: 'lanternite_bound',
            name: 'Lanternite',
            x: 100,
            y: 100,
            teamId: 'nature',
            ownerId: 'ai',
            abilities: [LANTERNITE_STRIKE_ID],
            unitAITreeId: 'static_test_no_ai',
            aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(unit, 'initialGameSpawn');
    initializeAbilityRuntimeForUnit(unit);
    return unit;
}

const usesOf = (unit: Unit) => unit.abilityRuntime[LANTERNITE_STRIKE_ID]?.currentUses ?? 0;

describe('Lanternite Strike pacing', () => {
    it('holds one strike, restored by the quarter-round charge, and does not refill at round start', () => {
        expect(LANTERNITE_STRIKE_ATTACKS_PER_ROUND).toBe(4);
        expect(LanterniteStrikeAbility.maxUses).toBe(1);
        expect(LanterniteStrikeAbility.recoveries).toEqual([
            { chargeType: 'quarterRoundCharge', chargesPerRecovery: 1, usesRecovered: 1 },
        ]);
        expect(LanterniteStrikeAbility.aiSettings?.maxUsesPerRound).toBe(LANTERNITE_STRIKE_ATTACKS_PER_ROUND);
        expect(getAbilityUseConfig(LanterniteStrikeAbility.id).refillsEachRound).toBe(false);
    });

    it('gets its strike back once each quarter round, four times a round, never sooner', () => {
        const { engine, unit } = battleWithLanternite();
        let restored = 0;
        stepTo(engine, FIXED_DT);
        for (let quarter = 0; quarter < LANTERNITE_STRIKE_ATTACKS_PER_ROUND; quarter++) {
            const start = quarter * QUARTER;
            stepTo(engine, start + 0.05);
            expect(usesOf(unit)).toBe(1);
            restored++;
            expect(consumeAbilityUse(unit, LANTERNITE_STRIKE_ID)).toBe(true);
            // Spent: nothing comes back until the next quarter.
            stepTo(engine, start + QUARTER - 0.05);
            expect(usesOf(unit)).toBe(0);
        }
        expect(restored).toBe(LANTERNITE_STRIKE_ATTACKS_PER_ROUND);
        // The next round's first quarter brings it back again.
        stepTo(engine, ROUND_DURATION + 0.05);
        expect(usesOf(unit)).toBe(1);
    });

    it('does not bank: an unused strike is not doubled by the next quarter', () => {
        const { engine, unit } = battleWithLanternite();
        stepTo(engine, QUARTER * 2 + 0.05);
        expect(usesOf(unit)).toBe(1);
    });
});
