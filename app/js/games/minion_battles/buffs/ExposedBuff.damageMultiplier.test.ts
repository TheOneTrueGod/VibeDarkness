/** `ExposedBuff` with its own damage multiplier: what a hit does under it, and through a checkpoint. */
import { describe, expect, it } from 'vitest';
import { EXPOSED_DAMAGE_MULTIPLIER } from '../crowdControl/ccConstants';
import { EventBus } from '../game/EventBus';
import { Unit } from '../game/units/Unit';
import { buffFromJSON } from './buffRegistry';
import { ExposedBuff } from './ExposedBuff';

const HIT = 10;

/** Health a `HIT` takes off a unit carrying these buffs. */
function hpLost(...buffs: ExposedBuff[]): number {
    const unit = new Unit({
        id: 'u', x: 0, y: 0, hp: 100, maxHp: 100, speed: 100, teamId: 'enemy', ownerId: 'ai', characterId: 'target_dummy', name: 'u',
    });
    for (const buff of buffs) unit.addBuff(buff, 0, 1);
    unit.takeDamage(HIT, null, new EventBus());
    return 100 - unit.hp;
}

const roundTrip = (buff: ExposedBuff) => buffFromJSON(JSON.parse(JSON.stringify(buff.toJSON()))) as ExposedBuff;

describe('ExposedBuff damage multiplier', () => {
    it('is the standard one unless the buff brings its own', () => {
        expect(hpLost()).toBe(HIT);
        expect(hpLost(new ExposedBuff(4))).toBe(Math.round(HIT * EXPOSED_DAMAGE_MULTIPLIER));
        expect(hpLost(new ExposedBuff(4, { damageMultiplier: 2 }))).toBe(HIT * 2);
    });

    it('is the strongest one on a unit that is Exposed twice', () => {
        expect(hpLost(new ExposedBuff(4), new ExposedBuff(4, { damageMultiplier: 2 }))).toBe(HIT * 2);
        expect(hpLost(new ExposedBuff(4, { damageMultiplier: 2 }), new ExposedBuff(4))).toBe(HIT * 2);
    });

    it('survives a checkpoint, and a plain one is saved as before', () => {
        expect(hpLost(roundTrip(new ExposedBuff(4, { damageMultiplier: 2 })))).toBe(HIT * 2);
        const plain = new ExposedBuff(4);
        expect(plain.toJSON()).not.toHaveProperty('damageMultiplier');
        expect(hpLost(roundTrip(plain))).toBe(hpLost(plain));
    });
});
