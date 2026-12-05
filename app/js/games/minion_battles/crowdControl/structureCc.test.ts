import { describe, expect, it, vi } from 'vitest';
import { Unit } from '../game/units/Unit';
import { EventBus } from '../game/EventBus';
import { UnitTag } from '../game/units/unitTag';
import { getUnitStaticTags } from '../game/units/unit_defs/unitDef';
import {
    ENEMY_CREEPER,
    ENEMY_GLOAM_LILY,
    ENEMY_HIVE_GOURD,
    ENEMY_POD_MORTAR,
    ENEMY_THORNSPITTER,
} from '../constants/enemyConstants';
import { EXPOSED_BUFF_TYPE } from '../buffs/ExposedBuff';
import { tryApplyHardCcStun } from './tryApplyHardCcStun';
import { tryApplyKnockbackByTier } from './knockbackKeywords';

function makeUnit(tags: UnitTag[], characterId = 'target_dummy'): Unit {
    const u = new Unit({
        id: 'structure',
        x: 100,
        y: 100,
        hp: 100,
        maxHp: 100,
        speed: 0,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId,
        name: 'Structure',
    });
    u.tags = tags;
    return u;
}

const SOURCE = { unitId: 'caster', abilityId: 'test' };

describe('UnitTag.Structure and hard CC', () => {
    it('ignores stuns: no stun, no interrupt, no armour spent, never Exposed', () => {
        const u = makeUnit([UnitTag.Structure]);
        u.ccArmour.hardFloor = 1;
        const interrupt = vi.fn();
        const engine = { gameTime: 1, roundNumber: 1, interruptUnitAndRefundAbilities: interrupt };
        const r = tryApplyHardCcStun(u, 2, engine);
        tryApplyHardCcStun(u, 2, engine);
        expect(r.outcome).toBe('absorbed');
        expect(u.canAct()).toBe(true);
        expect(u.ccArmour.hardConsumed).toBe(0);
        expect(u.hasBuff(EXPOSED_BUFF_TYPE)).toBe(false);
        expect(interrupt).not.toHaveBeenCalled();
    });

    it('a unit that is not a structure is still stunned', () => {
        const u = makeUnit([]);
        expect(tryApplyHardCcStun(u, 2, { gameTime: 1, roundNumber: 1 }).outcome).toBe('applied');
        expect(u.canAct()).toBe(false);
    });

    const GARDEN_NODES = [ENEMY_THORNSPITTER, ENEMY_POD_MORTAR, ENEMY_GLOAM_LILY, ENEMY_HIVE_GOURD, ENEMY_CREEPER];

    it.each(GARDEN_NODES.map((n) => [n.characterId]))('garden node %s is a structure: no stun, no knockback', (characterId) => {
        const tags = getUnitStaticTags(characterId);
        expect(tags).toContain(UnitTag.Structure);
        const u = makeUnit(tags, characterId);
        expect(tryApplyHardCcStun(u, 2, { gameTime: 1, roundNumber: 1 }).outcome).toBe('absorbed');
        expect(u.canAct()).toBe(true);
        const kb = tryApplyKnockbackByTier(u, 3, SOURCE, 1, 0, { gameTime: 1, roundNumber: 1, eventBus: new EventBus() });
        expect(kb.outcome).toBe('fully_resisted');
        expect(u.knockback).toBeNull();
    });
});
