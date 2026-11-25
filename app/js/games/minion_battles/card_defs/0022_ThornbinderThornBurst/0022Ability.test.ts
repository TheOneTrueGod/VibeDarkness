import { describe, expect, it } from 'vitest';
// AbilityRegistry first: importing ability files directly hits an existing archetype <-> card-def import cycle.
import '../../abilities/AbilityRegistry';
import { Projectile } from '../../game/projectiles/Projectile';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import {
    THORN_BURST_ABILITY_ID,
    THORN_BURST_DAMAGE,
    THORN_BURST_RADIUS,
    ThornbinderThornBurstAbility,
} from './0022Ability';

const LANDING = { x: 400, y: 400 };

function burstBattle() {
    const engine = buildTinyBattleEngine({ gridW: 25, gridH: 25, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const caster = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: LANDING.x - 200,
        y: LANDING.y,
        abilities: [],
    });
    const inside = placeTargetDummy(engine, { x: LANDING.x + 20, y: LANDING.y }, 'dummy_inside');
    const outside = placeTargetDummy(engine, { x: LANDING.x + THORN_BURST_RADIUS + 100, y: LANDING.y }, 'dummy_outside');
    return { engine, caster, inside, outside };
}

function land(engine: ReturnType<typeof burstBattle>['engine'], casterId: string): void {
    const projectile = new Projectile({
        x: LANDING.x,
        y: LANDING.y,
        velocityX: 100,
        velocityY: 0,
        damage: 0,
        sourceTeamId: 'player',
        sourceUnitId: casterId,
        sourceAbilityId: THORN_BURST_ABILITY_ID,
        maxDistance: 200,
        projectileType: 'bramble_spike',
    });
    const caster = engine.getUnit(casterId)!;
    ThornbinderThornBurstAbility.onProjectileExpired!(engine, caster, projectile);
}

describe('ThornbinderThornBurstAbility', () => {
    it('damages a unit in the circle by the base amount with no knockback and no position change', () => {
        const { engine, caster, inside, outside } = burstBattle();
        const hp = inside.hp;
        const outsideHp = outside.hp;
        const pos = { x: inside.x, y: inside.y };

        land(engine, caster.id);

        expect(hp - inside.hp).toBe(THORN_BURST_DAMAGE);
        expect(inside.knockback).toBeNull();
        expect({ x: inside.x, y: inside.y }).toEqual(pos);
        expect(outside.hp).toBe(outsideHp);
    });

    it('places no terrain effects (no dark thorns)', () => {
        const { engine, caster } = burstBattle();
        const before = engine.terrainLayers.allEffects.size;

        land(engine, caster.id);

        expect(engine.terrainLayers.allEffects.size).toBe(before);
    });

    it('reports its base damage for damage-per-round estimates', () => {
        expect(ThornbinderThornBurstAbility.getDamage!()).toBe(THORN_BURST_DAMAGE);
    });
});
