import { describe, expect, it } from 'vitest';
import { ShieldBuff } from '../../buffs/ShieldBuff';
import { EventBus } from '../EventBus';
import { MIN_EFFECTIVE_MAX_HP_PCT } from './injury';
import { loseLife } from './lifeLoss';
import { Unit } from './Unit';
import { UnitTag } from './unitTag';
import { PassiveStatKey } from '../../../../researchTrees/types';

const NOBODY = { sourceUnitId: null };

function makeUnit(overrides: Partial<ConstructorParameters<typeof Unit>[0]> = {}): Unit {
    return new Unit({
        id: 'u1', x: 0, y: 0, hp: 50, maxHp: 50, speed: 100,
        teamId: 'player', ownerId: 'p1', characterId: 'target_dummy', name: 'Hero',
        ...overrides,
    });
}

describe('loss of life', () => {
    it.each([
        ['at full health', 50, 47],
        ['just below it', 49, 46],
        ['well below it', 20, 17],
    ])('takes life once, then max health, from a unit %s', (_, hp, left) => {
        const unit = makeUnit({ hp });
        expect(loseLife(unit, { life: 3, injury: 3 }, new EventBus(), NOBODY)).toBe(3);
        expect(unit.hp).toBe(left);
        expect(unit.getEffectiveMaxHp()).toBe(47);
    });

    it('is not damage: shields, invincibility and injury bonuses do nothing, and nobody hears of a hit', () => {
        const bus = new EventBus();
        const heard: string[] = [];
        bus.on('damage_taken', () => heard.push('damage'));
        bus.on('life_lost', ({ amount }) => heard.push(`life ${amount}`));
        const unit = makeUnit();
        const shield = new ShieldBuff(30, 0);
        unit.buffs.push(shield);
        unit.tags = [...unit.tags, UnitTag.Invincible];
        unit.passiveBonuses = { [PassiveStatKey.InjuryPct]: { add: 0, mult: 0 } };
        loseLife(unit, { life: 3, injury: 3 }, bus, NOBODY);
        expect(unit.hp).toBe(47);
        expect(unit.hpInjury).toBe(3);
        expect(unit.buffs).toEqual([shield]);
        expect(heard).toEqual(['life 3']);
    });

    it('never takes max health below the floor', () => {
        const unit = makeUnit();
        loseLife(unit, { life: 1, injury: 1000 }, new EventBus(), NOBODY);
        expect(unit.getEffectiveMaxHp()).toBe(50 * MIN_EFFECTIVE_MAX_HP_PCT);
    });

    it('kills, once', () => {
        const bus = new EventBus();
        const killers: (string | null)[] = [];
        bus.on('unit_died', ({ killerUnitId }) => killers.push(killerUnitId));
        const unit = makeUnit({ hp: 2 });
        expect(loseLife(unit, { life: 3 }, bus, { sourceUnitId: 'ghost' })).toBe(2);
        expect(loseLife(unit, { life: 3 }, bus, { sourceUnitId: 'ghost' })).toBe(0);
        expect(unit.isAlive()).toBe(false);
        expect(killers).toEqual(['ghost']);
    });
});
