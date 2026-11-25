import { beforeAll, describe, expect, it, vi } from 'vitest';
// AbilityRegistry first: importing archetypes directly hits an existing archetype <-> card-def import cycle.
import { registerAbilityForTest } from '../AbilityRegistry';
import { defineLobbedBlast, type LobbedBlastConfig } from './defineLobbedBlast';
import type { Effect } from '../../game/effects/Effect';
import type { GameEngine } from '../../game/GameEngine';
import { Projectile } from '../../game/projectiles/Projectile';
import type { Unit } from '../../game/units/Unit';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';

// Group 05 test ids (unused by real cards).
const PLAIN_ID = '0593';
const KNOCKBACK_ID = '0594';
const DAMAGE = 4;
const RADIUS = 60;
const LANDING = { x: 400, y: 400 };
const LANDING_EFFECT = 'BrambleExplosion';

const onLanded = vi.fn();

function blastConfig(id: string, overrides: Partial<LobbedBlastConfig> = {}): LobbedBlastConfig {
    return {
        id,
        name: 'Test Blast',
        image: '',
        windupSec: 1,
        flightSecAtMaxRange: 1,
        cooldownSec: 1,
        range: 260,
        arcHeight: 80,
        projectileType: 'bramble_spike',
        footprint: { kind: 'circle', radius: RADIUS },
        resolveStrike: () => ({ damage: DAMAGE }),
        landingEffect: { effectType: LANDING_EFFECT, duration: 0.5 },
        tooltip: [],
        onLanded,
        ...overrides,
    };
}

const PlainBlast = defineLobbedBlast(blastConfig(PLAIN_ID));
const KnockbackBlast = defineLobbedBlast(blastConfig(KNOCKBACK_ID, {
    resolveStrike: () => ({ damage: DAMAGE, knockbackTier: 1 }),
}));

function blastBattle(): { engine: GameEngine; caster: Unit; inside: Unit; outside: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 25, gridH: 25, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const caster = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: LANDING.x - 200,
        y: LANDING.y,
        abilities: [],
    });
    const inside = placeTargetDummy(engine, { x: LANDING.x + 20, y: LANDING.y }, 'dummy_inside');
    const outside = placeTargetDummy(engine, { x: LANDING.x + RADIUS + 100, y: LANDING.y }, 'dummy_outside');
    return { engine, caster, inside, outside };
}

function landedProjectile(abilityId: string, sourceUnitId: string): Projectile {
    return new Projectile({
        x: LANDING.x,
        y: LANDING.y,
        velocityX: 100,
        velocityY: 0,
        damage: 0,
        sourceTeamId: 'player',
        sourceUnitId,
        sourceAbilityId: abilityId,
        maxDistance: 200,
        projectileType: 'bramble_spike',
    });
}

describe('defineLobbedBlast', () => {
    beforeAll(() => {
        registerAbilityForTest(PlainBlast);
        registerAbilityForTest(KnockbackBlast);
    });

    it('damages a unit inside the circle by the strike damage and leaves one outside alone', () => {
        const { engine, caster, inside, outside } = blastBattle();
        const insideHp = inside.hp;
        const outsideHp = outside.hp;

        PlainBlast.onProjectileExpired!(engine, caster, landedProjectile(PLAIN_ID, caster.id));

        expect(insideHp - inside.hp).toBe(DAMAGE);
        expect(outside.hp).toBe(outsideHp);
    });

    it('applies no knockback when the strike sets no knockback tier', () => {
        const { engine, caster, inside } = blastBattle();

        PlainBlast.onProjectileExpired!(engine, caster, landedProjectile(PLAIN_ID, caster.id));

        expect(inside.knockback).toBeNull();
    });

    it('knocks the hit unit back when the strike sets a knockback tier', () => {
        const { engine, caster, inside } = blastBattle();

        KnockbackBlast.onProjectileExpired!(engine, caster, landedProjectile(KNOCKBACK_ID, caster.id));

        expect(inside.knockback).not.toBeNull();
    });

    it('still damages when the caster is gone, on the projectile team', () => {
        const { engine, inside, outside } = blastBattle();
        const insideHp = inside.hp;
        const outsideHp = outside.hp;

        PlainBlast.onProjectileExpiredWithoutCaster!(engine, landedProjectile(PLAIN_ID, 'departed_caster'));

        expect(insideHp - inside.hp).toBe(DAMAGE);
        expect(outside.hp).toBe(outsideHp);
    });

    it('spawns the landing effect sized to the circle, then calls onLanded with the landing point', () => {
        const { engine, caster } = blastBattle();
        const addEffect = vi.spyOn(engine, 'addEffect');
        onLanded.mockClear();

        PlainBlast.onProjectileExpired!(engine, caster, landedProjectile(PLAIN_ID, caster.id));

        const effect = addEffect.mock.calls.map(([e]) => e as Effect).find((e) => e.effectType === LANDING_EFFECT);
        expect(effect?.effectRadius).toBe(RADIUS);
        expect(onLanded).toHaveBeenCalledWith(engine, caster, LANDING);
    });
});
