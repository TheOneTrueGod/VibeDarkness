import { describe, expect, it } from 'vitest';
import { EventBus, type DamageTakenEvent } from '../EventBus';
import { Unit } from './Unit';
import type { TeamId } from '../teams';
import { resolvePendingFrozenHits } from './unitDamage';
import { registerDamageLinkListeners } from './unitDamageLinks';
import { DamageLinkBuff } from '../../buffs/DamageLinkBuff';
import { dealAttackDamage } from '../../abilities/blockingHelpers';

function makeUnit(id: string): Unit {
    return new Unit({
        id,
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player' as TeamId,
        ownerId: 'p1',
        characterId: 'player',
        name: id,
    });
}

function recordDamage(bus: EventBus): DamageTakenEvent[] {
    const events: DamageTakenEvent[] = [];
    bus.on('damage_taken', (e) => events.push(e));
    return events;
}

describe('damage_taken source', () => {
    it('carries the source passed to takeDamage', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        makeUnit('u').takeDamage(10, null, bus, { source: { kind: 'terrain', terrainEffectType: 'dark_thorn' } });
        expect(events[0].source).toEqual({ kind: 'terrain', terrainEffectType: 'dark_thorn' });
    });

    it('omits source when the caller gives none', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        makeUnit('u').takeDamage(10, null, bus);
        expect(events[0].source).toBeUndefined();
    });

    it('keeps the source on a hit held until the target unfreezes', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        const unit = makeUnit('u');
        unit.localFrozen = true;
        unit.takeDamage(10, 'enemy', bus, { frozenHitPolicy: 'onResume', source: { kind: 'buff', buffType: 'bleed' } });
        expect(events).toHaveLength(0);
        unit.localFrozen = false;
        resolvePendingFrozenHits(unit, bus);
        expect(events).toHaveLength(1);
        expect(events[0].source).toEqual({ kind: 'buff', buffType: 'bleed' });
    });

    it('keeps the original source on the share redirected through a damage link', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        const caster = makeUnit('caster');
        const ally = makeUnit('ally');
        const units = [caster, ally];
        registerDamageLinkListeners({ eventBus: bus, getUnit: (id) => units.find((u) => u.id === id), getUnits: () => units });
        ally.addBuff(new DamageLinkBuff({
            linkedUnitId: caster.id, redirectFraction: 0.5, linkedShieldShare: 1, durationSeconds: 20,
        }), 0, 1);
        ally.takeDamage(20, 'enemy', bus, { source: { kind: 'ability', abilityId: 'claw' } });
        const casterHit = events.find((e) => e.unitId === caster.id);
        expect(casterHit?.source).toEqual({ kind: 'ability', abilityId: 'claw' });
        expect(events.find((e) => e.unitId === ally.id)?.source).toEqual({ kind: 'ability', abilityId: 'claw' });
    });

    it('tags an attack dealt through dealAttackDamage with the attacking ability', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        dealAttackDamage(null, makeUnit('u'), 10, { type: 'melee', sourceUnitId: 'enemy', abilityId: '0111' }, bus);
        expect(events[0].source).toEqual({ kind: 'ability', abilityId: '0111' });
        expect(events[0].sourceUnitId).toBe('enemy');
    });

    it('lets an explicit source win over the attack ability', () => {
        const bus = new EventBus();
        const events = recordDamage(bus);
        dealAttackDamage(null, makeUnit('u'), 10, { type: 'melee', abilityId: '0111' }, bus, { source: { kind: 'other' } });
        expect(events[0].source).toEqual({ kind: 'other' });
    });
});
