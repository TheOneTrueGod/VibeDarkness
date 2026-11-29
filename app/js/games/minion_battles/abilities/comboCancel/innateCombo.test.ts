/**
 * Combo built into a card (`AbilityStatic.innateCombo`): timings, chain length, tooltip, and the merge
 * with research Combo.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defineAbility } from '../defineAbility';
import { registerAbilityForTest } from '../AbilityRegistry';
import {
    AbilityPhase,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../abilityTimings';
import { initializeAbilityRuntimeForUnit, unitAbilityHasTag } from '../abilityUses';
import { getDerivedAbilityTooltipLines } from '../abilityTooltipLines';
import { abilityComboGrant } from './comboGrant';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';

const INNATE_ID = 'test_innate_combo';
const PLAIN_ID = 'test_no_combo';
const INNATE_COMBO = 1;
const RESEARCH_COMBO_MAX = 3;
const MAX_USES = 6;
const MAX_TICKS = 600;

function buildTestAbility(id: string, innateCombo?: number) {
    return defineAbility({
        id,
        name: 'Combo Probe',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.2,
        maxUses: MAX_USES,
        targets: [],
        ...(innateCombo !== undefined ? { innateCombo } : {}),
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Active },
            { id: 'cooldown', start: 0.3, end: 0.8, abilityPhase: AbilityPhase.Cooldown },
        ],
        getTooltipText: () => ['Combo probe'],
        getRange: () => ({ minRange: 0, maxRange: 100 }),
    });
}

const InnateComboAbility = buildTestAbility(INNATE_ID, INNATE_COMBO);
const PlainAbility = buildTestAbility(PLAIN_ID);

let engine: GameEngine | null = null;

function setupCaster(abilityId: string): Unit {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const { player } = placePlayerAndDummy(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: { x: 120, y: 200 },
        dummyWorld: { x: 400, y: 200 },
        abilities: [abilityId],
    });
    initializeAbilityRuntimeForUnit(player);
    return player;
}

/** Casts the ability, then chains it at every combo pause. Returns the comboCount of each paused cast. */
function runChain(player: Unit, abilityId: string): number[] {
    const eng = engine!;
    const pausedAt: number[] = [];
    eng.state.orderMgr.applyOrder({ unitId: player.id, abilityId, targets: [], endTurn: true });
    for (let i = 0; i < MAX_TICKS; i++) {
        const paused = player.activeAbilities.find((a) => a.conditionalCancelPaused && a.abilityId === abilityId);
        if (paused) {
            pausedAt.push(paused.comboCount ?? 1);
            eng.state.orderMgr.applyOrder({ unitId: player.id, abilityId, targets: [], endTurn: true });
        }
        eng.stepSimulationFixedTicks(1);
    }
    return pausedAt;
}

describe('innateCombo', () => {
    beforeEach(() => {
        registerAbilityForTest(InnateComboAbility);
        registerAbilityForTest(PlainAbility);
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('opens a combo window at the start of the final Cooldown with no research', () => {
        const player = setupCaster(INNATE_ID);
        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(InnateComboAbility, player));
        const lingerIdx = intervals.findIndex((t) => t.id.includes('_combo_cancel_linger'));
        expect(lingerIdx).toBeGreaterThan(-1);
        expect(intervals[lingerIdx]!.conditionalCancel).toBeDefined();
        const cooldown = intervals.find((t) => t.id.startsWith('cooldown'))!;
        expect(intervals[lingerIdx]!.start).toBeCloseTo(cooldown.start);
        expect(unitAbilityHasTag(player, INNATE_ID, 'Combo')).toBe(true);
    });

    it('leaves an ability with neither grant untouched (same timings reference)', () => {
        const player = setupCaster(PLAIN_ID);
        expect(resolveAbilityTimingEntries(PlainAbility, player)).toBe(PlainAbility.abilityTimings);
        expect(unitAbilityHasTag(player, PLAIN_ID, 'Combo')).toBe(false);
    });

    it('chains a second cast, and the second cast does not open another window', () => {
        const player = setupCaster(INNATE_ID);
        expect(runChain(player, INNATE_ID)).toEqual([1]);
    });

    it('shows {Combo 1} in the tooltip', () => {
        const lines = getDerivedAbilityTooltipLines(InnateComboAbility);
        expect(lines.some((l) => /^\{Combo:[^}]+\} \{1\}$/.test(l))).toBe(true);
    });

    it('lets a larger research comboMax win over the innate grant', () => {
        expect(abilityComboGrant(InnateComboAbility, { comboMax: RESEARCH_COMBO_MAX })).toEqual({ max: RESEARCH_COMBO_MAX });
        expect(abilityComboGrant(InnateComboAbility, { comboMax: 1 })).toEqual({ max: INNATE_COMBO + 1 });
        expect(abilityComboGrant(InnateComboAbility, { comboUnlimited: true })).toEqual({ max: null });

        const player = setupCaster(INNATE_ID);
        player.abilityModifiers = { [INNATE_ID]: { comboMax: RESEARCH_COMBO_MAX } };
        expect(runChain(player, INNATE_ID)).toEqual([1, 2]);
    });
});
