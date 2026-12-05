import { describe, expect, it, vi } from 'vitest';
import { Unit } from '../game/units/Unit';
import { resolveCcDuration } from './resolveCcDuration';
import { tryApplyHardCcStun } from './tryApplyHardCcStun';
import { EXPOSED_BUFF_TYPE } from '../buffs/ExposedBuff';
import { createUnitFromSpawnConfig } from '../game/units/index';
import { UnitTag } from '../game/units/unitTag';
import { EventBus } from '../game/EventBus';
import {
    applyCcArmourStateFromJSON,
    ccArmourStateToJSON,
    getEffectiveHardCcThreshold,
    tickHardCcChainDecayAtRoundEnd,
} from './ccArmourState';
import { applyCombatCrowdControlProfile } from '../game/units/combatCcSpawn';
import { tryApplyKnockbackByTier } from './knockbackKeywords';

/** Armour break applies Exposed, not Stun; clear it before the next armour cycle in tests. */
function clearExposed(u: Unit): void {
    u.buffs = u.buffs.filter((b) => b._type !== EXPOSED_BUFF_TYPE);
}

function baseDummyUnit(): Unit {
    return new Unit({
        id: 'u',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: 50,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'target_dummy',
        name: 'Dummy',
    });
}

describe('resolveCcDuration', () => {
    it('uses STUN-specific resist then ALL', () => {
        const u = baseDummyUnit();
        u.ccArmour.durationResistPct = { ALL: 0.1, STUN: 0.25 };
        expect(resolveCcDuration(u, 'STUN', 1)).toBeCloseTo(0.75);
        expect(resolveCcDuration(u, 'SLOW', 1)).toBeCloseTo(0.9);
    });

    it('applies flat after percent using ALL fallback', () => {
        const u = baseDummyUnit();
        u.ccArmour.durationResistPct = { ALL: 0 };
        u.ccArmour.durationFlatSec = { ALL: 0.2, STUN: 0.1 };
        expect(resolveCcDuration(u, 'STUN', 1)).toBeCloseTo(0.9);
    });
});

describe('tryApplyHardCcStun interrupts', () => {
    it('interrupts the target whenever the stun lands', () => {
        const u = baseDummyUnit();
        const interrupt = vi.fn();
        expect(tryApplyHardCcStun(u, 1, { gameTime: 0, roundNumber: 1, interruptUnitAndRefundAbilities: interrupt }).outcome)
            .toBe('applied');
        expect(interrupt).toHaveBeenCalledWith(u);
    });

    it('does not interrupt when armour absorbs the stun', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        const interrupt = vi.fn();
        expect(tryApplyHardCcStun(u, 1, { gameTime: 0, roundNumber: 1, interruptUnitAndRefundAbilities: interrupt }).outcome)
            .toBe('absorbed');
        expect(interrupt).not.toHaveBeenCalled();
    });

    it('does not interrupt a unit in a juggernaut window', () => {
        const u = baseDummyUnit();
        vi.spyOn(u, 'isInJuggernautWindow').mockReturnValue(true);
        const interrupt = vi.fn();
        expect(tryApplyHardCcStun(u, 1, { gameTime: 0, roundNumber: 1, interruptUnitAndRefundAbilities: interrupt }).outcome)
            .toBe('absorbed');
        expect(u.hasBuff('stunned')).toBe(false);
        expect(interrupt).not.toHaveBeenCalled();
    });
});

describe('tryApplyHardCcStun threshold', () => {
    it('absorbs until threshold then applies stun (floor 2 → 3 attempts)', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.bonusHard = 0;
        u.ccArmour.chainResist = 0;

        expect(tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }).outcome).toBe('absorbed');
        expect(u.ccArmour.hardConsumed).toBe(1);
        expect(tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }).outcome).toBe('absorbed');
        expect(u.ccArmour.hardConsumed).toBe(2);
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });
        expect(r.outcome).toBe('applied');
        if (r.outcome !== 'applied') throw new Error('expected applied');
        expect(r.effectiveDuration).toBe(2);
        expect(u.ccArmour.hardConsumed).toBe(0);
        expect(u.hasBuff(EXPOSED_BUFF_TYPE)).toBe(true);
    });

    it('ccCharges=2 advances consumed by 2 and breaks armour on second hit (floor 2)', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.bonusHard = 0;
        u.ccArmour.chainResist = 0;

        // First hit: 0+2=2 <= 2 → absorbed, consumed becomes 2
        expect(tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }, { ccCharges: 2 }).outcome).toBe('absorbed');
        expect(u.ccArmour.hardConsumed).toBe(2);

        // Second hit: 2+2=4 > 2 → breaks armour
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }, { ccCharges: 2 });
        expect(r.outcome).toBe('applied');
        expect(u.ccArmour.hardConsumed).toBe(0);
        expect(u.hasBuff(EXPOSED_BUFF_TYPE)).toBe(true);
    });

    it('ccCharges=2 breaks armour when consumed=1 (one prior hit + two charges crosses threshold)', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.bonusHard = 0;
        u.ccArmour.chainResist = 0;

        // Prime with 1 regular charge
        expect(tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }).outcome).toBe('absorbed');
        expect(u.ccArmour.hardConsumed).toBe(1);

        // Cone of Light: 1+2=3 > 2 → breaks armour
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }, { ccCharges: 2 });
        expect(r.outcome).toBe('applied');
        expect(u.hasBuff(EXPOSED_BUFF_TYPE)).toBe(true);
    });

    it('ccCharges=2 on a normal unit (threshold=0) still applies direct stun', () => {
        const u = baseDummyUnit();
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }, { ccCharges: 2 });
        expect(r.outcome).toBe('applied');
        expect(u.hasBuff('stunned')).toBe(true);
    });

    it('treats effective duration below potency as no_potency', () => {
        const u = baseDummyUnit();
        u.ccArmour.durationResistPct = { ALL: 0.9 };
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });
        expect(r.outcome).toBe('no_potency');
        expect(u.buffs.some((b) => b._type === EXPOSED_BUFF_TYPE)).toBe(false);
    });
});

describe('chain CC golden scenario (stacking + decay)', () => {
    it('matches 3-hit then 4-hit cycles; bonus stacks to effective 5 after two lands', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.chainResist = 2;
        u.ccArmour.chainDecayRounds = 1;

        const hit = () => tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });

        // Cycle 1 — effective 2: absorb ×2, land on 3rd
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        expect(getEffectiveHardCcThreshold(u)).toBe(3);
        clearExposed(u);

        // Cycle 2 — effective 3: absorb ×3, land on 4th
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        expect(getEffectiveHardCcThreshold(u)).toBe(5);
        clearExposed(u);
    });

    it('from effective 5 (6-hit cycle state), each round decays bonus by one step', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.chainResist = 2;
        u.ccArmour.chainDecayRounds = 1;
        const hit = () => tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        clearExposed(u);
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        expect(getEffectiveHardCcThreshold(u)).toBe(5);
        clearExposed(u);

        tickHardCcChainDecayAtRoundEnd(u);
        expect(getEffectiveHardCcThreshold(u)).toBe(4);
        tickHardCcChainDecayAtRoundEnd(u);
        expect(getEffectiveHardCcThreshold(u)).toBe(3);
    });

    it('at effective 5 the next cycle needs six attempts before a stun lands', () => {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 2;
        u.ccArmour.chainResist = 2;
        const hit = () => tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        clearExposed(u);
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
        expect(getEffectiveHardCcThreshold(u)).toBe(5);
        clearExposed(u);
        for (let i = 0; i < 5; i++) expect(hit().outcome).toBe('absorbed');
        expect(hit().outcome).toBe('applied');
    });
});

describe('Alpha Wolf ALL resist', () => {
    it('halves a 1.0s stun when threshold is 0', () => {
        const wolf = createUnitFromSpawnConfig(
            {
                characterId: 'alpha_wolf',
                name: 'Alpha',
                x: 0,
                y: 0,
                teamId: 'enemy',
                ownerId: 'ai',
                unitTags: [UnitTag.Boss],
            },
            new EventBus(),
        );
        wolf.ccArmour.hardFloor = 0;
        wolf.ccArmour.bonusHard = 0;

        const r = tryApplyHardCcStun(wolf, 1, { gameTime: 0, roundNumber: 1 });
        expect(r.outcome).toBe('applied');
        if (r.outcome !== 'applied') throw new Error('expected applied');
        expect(r.effectiveDuration).toBeCloseTo(0.5);
    });
});

describe('chain stack growth', () => {
    function chainedUnit(growth?: number): Unit {
        const u = baseDummyUnit();
        u.ccArmour.hardFloor = 0;
        u.ccArmour.chainResist = 1;
        if (growth !== undefined) u.ccArmour.chainStackGrowth = growth;
        return u;
    }

    function landBreaks(u: Unit, count: number): number[] {
        const thresholds: number[] = [];
        for (let i = 0; i < count; i++) {
            while (tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }).outcome !== 'applied') { /* absorb until it breaks */ }
            thresholds.push(getEffectiveHardCcThreshold(u));
            clearExposed(u);
        }
        return thresholds;
    }

    it('default growth of 1 keeps the +1, +2, +3 stacking', () => {
        expect(landBreaks(chainedUnit(), 3)).toEqual([1, 3, 6]);
    });

    it('growth 0 adds a flat +1 per break', () => {
        expect(landBreaks(chainedUnit(0), 4)).toEqual([1, 2, 3, 4]);
    });

    it('round-trips through JSON and defaults to 1 when absent (old checkpoints)', () => {
        const u = chainedUnit(0);
        const json = ccArmourStateToJSON(u);
        expect(json.chainCcStackGrowth).toBe(0);
        const copy = baseDummyUnit();
        applyCcArmourStateFromJSON(copy, json);
        expect(copy.ccArmour.chainStackGrowth).toBe(0);
        const { chainCcStackGrowth: _omit, ...legacy } = json;
        applyCcArmourStateFromJSON(copy, legacy);
        expect(copy.ccArmour.chainStackGrowth).toBe(1);
    });
});

describe('Displacer Spirit CC armour profile', () => {
    function spawnSpirit(): Unit {
        return createUnitFromSpawnConfig(
            {
                characterId: 'displacer_spirit',
                name: 'Displacer',
                x: 0,
                y: 0,
                teamId: 'enemy',
                ownerId: 'ai',
                unitTags: [UnitTag.Boss],
            },
            new EventBus(),
        );
    }

    it('spawns with floor 3, 5s Exposed on break, flat +1 chain and 50% duration resist', () => {
        const u = spawnSpirit();
        applyCombatCrowdControlProfile(u);
        expect(u.ccArmour.hardFloor).toBe(3);
        expect(u.ccArmour.breakStunDuration).toBe(5);
        expect(u.ccArmour.chainStackGrowth).toBe(0);
        expect(u.ccArmour.durationResistPct.ALL).toBe(0.5);

        for (let i = 0; i < 3; i++) expect(tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 }).outcome).toBe('absorbed');
        const r = tryApplyHardCcStun(u, 2, { gameTime: 0, roundNumber: 1 });
        expect(r.outcome).toBe('applied');
        expect(u.buffs.find((b) => b._type === EXPOSED_BUFF_TYPE)?.duration).toEqual({ value: 5, unit: 'seconds' });
        // Only +1 resistance after the break.
        expect(getEffectiveHardCcThreshold(u)).toBe(4);
    });

    it('fully resists tier-2 knockback', () => {
        const u = spawnSpirit();
        const result = tryApplyKnockbackByTier(
            u,
            2,
            { type: 'unit', id: 'p' } as never,
            -50,
            0,
            { gameTime: 0, roundNumber: 1, eventBus: new EventBus() },
        );
        expect(result.outcome).toBe('fully_resisted');
    });
});
