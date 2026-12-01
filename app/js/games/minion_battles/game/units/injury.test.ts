import { describe, it, expect } from 'vitest';
import { Unit } from './Unit';
import { applyDamageInjury, DEFAULT_DAMAGE_INJURY_RATIO, MIN_EFFECTIVE_MAX_HP_PCT, resolveInjuryRatio } from './injury';
import { resolvePendingFrozenHits } from './unitDamage';
import { registerDamageLinkListeners } from './unitDamageLinks';
import { applyHeal } from './unitHeal';
import { EventBus } from '../EventBus';
import { DamageLinkBuff } from '../../buffs/DamageLinkBuff';
import { ShieldBuff } from '../../buffs/ShieldBuff';
import { tryDamageOrBlock } from '../../abilities/blockingHelpers';
import { SwarmlingBiteAbility } from '../../card_defs/dark_animals/0013_SwarmlingBite/0013Ability';
import { computePassiveBonuses } from '../../../../researchTrees/passiveBonuses';
import { PassiveStatKey } from '../../../../researchTrees/types';

/** The attack ratio the Swarmling Bite declares. */
const SWARMLING_RATIO = 0.25;

function makeUnit(overrides: Partial<ConstructorParameters<typeof Unit>[0]> = {}): Unit {
    return new Unit({
        id: 'u1',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'target_dummy',
        name: 'Hero',
        ...overrides,
    });
}

describe('injury from damage', () => {
    it('banks the default share of the HP a player unit loses', () => {
        const unit = makeUnit();
        unit.takeDamage(20, null, new EventBus());
        expect(unit.hp).toBe(80);
        expect(unit.hpInjury).toBeCloseTo(20 * DEFAULT_DAMAGE_INJURY_RATIO);
        expect(unit.getEffectiveMaxHp()).toBeCloseTo(100 - 20 * DEFAULT_DAMAGE_INJURY_RATIO);
    });

    it('banks nothing on units no player controls', () => {
        const unit = makeUnit({ ownerId: 'ai', teamId: 'enemy' });
        unit.takeDamage(20, null, new EventBus());
        expect(unit.hpInjury).toBe(0);
    });

    it('healing costs no injury', () => {
        const unit = makeUnit({ hp: 50 });
        applyHeal(unit, 20);
        expect(unit.hp).toBe(70);
        expect(unit.hpInjury).toBe(0);
    });

    it('counts only HP actually lost: not shielded damage, not overkill', () => {
        const shielded = makeUnit();
        shielded.buffs.push(new ShieldBuff(8, 0, 'blood'));
        shielded.takeDamage(20, null, new EventBus());
        expect(shielded.hpInjury).toBeCloseTo(12 * DEFAULT_DAMAGE_INJURY_RATIO);

        const dying = makeUnit({ hp: 10 });
        dying.takeDamage(500, null, new EventBus());
        expect(dying.hpInjury).toBeCloseTo(10 * DEFAULT_DAMAGE_INJURY_RATIO);
    });

    it('never pushes effective max HP below the floor', () => {
        const unit = makeUnit();
        applyDamageInjury(unit, 1000, 1);
        expect(unit.hpInjury).toBeCloseTo(100 * (1 - MIN_EFFECTIVE_MAX_HP_PCT));
    });

    it('floors injury against a hunger-lowered maxHp', () => {
        const unit = makeUnit({ hp: 50, maxHp: 50 });
        unit.hungerPenalty = 0.5;
        applyDamageInjury(unit, 1000, 1);
        expect(unit.getEffectiveMaxHp()).toBeCloseTo(50 * MIN_EFFECTIVE_MAX_HP_PCT);
    });

    it('a ratio above 1 also lowers current HP to the new effective max', () => {
        const unit = makeUnit();
        unit.takeDamage(10, null, new EventBus(), { injuryRatio: 2 });
        expect(unit.hpInjury).toBeCloseTo(20);
        expect(unit.hp).toBeCloseTo(80);
    });

    it('an attack can replace the ratio', () => {
        const unit = makeUnit();
        unit.takeDamage(20, null, new EventBus(), { injuryRatio: 0 });
        expect(unit.hpInjury).toBe(0);
    });

    it('passive bonuses add percentage points, then multiply', () => {
        const unit = makeUnit({ passiveBonuses: { [PassiveStatKey.InjuryPct]: { add: -10, mult: 0.5 } } });
        expect(resolveInjuryRatio(unit)).toBeCloseTo((DEFAULT_DAMAGE_INJURY_RATIO - 0.1) * 0.5);
        expect(resolveInjuryRatio(unit, 0.5)).toBeCloseTo(0.2);
        unit.takeDamage(20, null, new EventBus());
        expect(unit.hpInjury).toBeCloseTo(20 * (DEFAULT_DAMAGE_INJURY_RATIO - 0.1) * 0.5);
    });

    it('passive bonuses never make the ratio negative', () => {
        const unit = makeUnit({ passiveBonuses: { [PassiveStatKey.InjuryPct]: { add: -90, mult: 1 } } });
        expect(resolveInjuryRatio(unit)).toBe(0);
    });

    it('research nodes can contribute the stat', () => {
        // No shipped node uses it yet: the bag stays empty without one.
        expect(computePassiveBonuses({})[PassiveStatKey.InjuryPct]).toBeUndefined();
    });

    it('keeps the attack ratio on a hit held until the target unfreezes', () => {
        const unit = makeUnit();
        const bus = new EventBus();
        unit.localFrozen = true;
        unit.takeDamage(20, null, bus, { frozenHitPolicy: 'onResume', injuryRatio: 0.1 });
        unit.localFrozen = false;
        resolvePendingFrozenHits(unit, bus);
        expect(unit.hpInjury).toBeCloseTo(2);
    });

    it('keeps the attack ratio on damage redirected through a link', () => {
        const unit = makeUnit();
        const other = makeUnit({ id: 'u2' });
        const bus = new EventBus();
        registerDamageLinkListeners({ eventBus: bus, getUnit: () => other, getUnits: () => [unit, other] });
        unit.buffs.push(new DamageLinkBuff({ linkedUnitId: 'u2', redirectFraction: 0.5, linkedShieldShare: 1, durationSeconds: 5 }));
        unit.takeDamage(20, null, bus, { injuryRatio: 0.1 });
        expect(unit.hpInjury).toBeCloseTo(1);
        expect(other.hpInjury).toBeCloseTo(1);
    });

    it('Swarmling Bite banks 25% of its damage as injury', () => {
        expect(SwarmlingBiteAbility.injuryRatio).toBe(SWARMLING_RATIO);
        const defender = makeUnit();
        const eventBus = new EventBus();
        tryDamageOrBlock(defender, {
            engine: { getUnit: () => undefined, eventBus, gameTime: 0, roundNumber: 1 },
            gameTime: 0,
            eventBus,
            attackerX: 10,
            attackerY: 0,
            attackerId: 'swarmling',
            abilityId: SwarmlingBiteAbility.id,
            damage: 8,
            attackType: 'melee',
        });
        expect(defender.hp).toBe(92);
        expect(defender.hpInjury).toBeCloseTo(8 * SWARMLING_RATIO);
    });
});
