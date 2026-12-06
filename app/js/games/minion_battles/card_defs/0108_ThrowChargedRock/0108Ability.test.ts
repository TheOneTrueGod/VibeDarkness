import '../../abilities/AbilityRegistry';
import { describe, expect, it, vi } from 'vitest';
import { ThrowChargedRock, THROW_CHARGED_ROCK_NUDGE_PX } from './0108Ability';
import { Projectile } from '../../game/projectiles/Projectile';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { grantRoundChargesToEligibleAbilities, initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { buildTinyBattleEngine, placePlayerAndDummy, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';

const BLAST = { x: 6 * CELL_SIZE, y: 5 * CELL_SIZE + CELL_SIZE / 2 };

function setup(): { engine: GameEngine; player: Unit; primary: Unit; other: Unit; projectile: Projectile } {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const { player, dummy: primary } = placePlayerAndDummy(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: { x: 2 * CELL_SIZE, y: BLAST.y },
        dummyWorld: { x: BLAST.x, y: BLAST.y },
        abilities: ['throw_charged_rock'],
    });
    const other = createTargetDummyAtWorld(engine, BLAST.x + 20, BLAST.y, { id: 'other' });
    initializeAbilityRuntimeForUnit(other);
    engine.addUnit(other, 'initialGameSpawn');
    const projectile = new Projectile({
        x: BLAST.x,
        y: BLAST.y,
        velocityX: 1,
        velocityY: 0,
        damage: 0,
        sourceTeamId: player.teamId,
        sourceUnitId: player.id,
        sourceAbilityId: 'throw_charged_rock',
        maxDistance: 100,
    });
    return { engine, player, primary, other, projectile };
}

describe('Throw Charged Rock explosion', () => {
    it('stuns the unit the rock hit and nudges the others away from the blast, knocking back no one', () => {
        const { engine, player, primary, other, projectile } = setup();

        ThrowChargedRock.onProjectileExpired!(engine, player, projectile, primary.id);

        expect(primary.hasBuff('stunned')).toBe(true);
        expect(primary.knockback).toBeFalsy();
        expect(other.hasBuff('stunned')).toBe(false);
        expect(other.knockback).toBeFalsy();
        // Nudged straight away from the blast centre (east), the full distance on open grass.
        expect(other.nudge?.nudgeVector.x).toBeCloseTo(THROW_CHARGED_ROCK_NUDGE_PX);
        expect(other.nudge?.nudgeVector.y).toBeCloseTo(0);
    });

    it('interrupts the stunned target only; the nudged units keep casting', () => {
        const { engine, player, primary, other, projectile } = setup();
        const interrupt = vi.spyOn(engine, 'interruptUnitAndRefundAbilities');

        ThrowChargedRock.onProjectileExpired!(engine, player, projectile, primary.id);

        expect(interrupt).toHaveBeenCalledWith(primary);
        expect(interrupt).not.toHaveBeenCalledWith(other);
    });

    it('stuns no one when the rock lands without a primary target', () => {
        const { engine, player, primary, other, projectile } = setup();

        ThrowChargedRock.onProjectileExpired!(engine, player, projectile);

        expect(primary.hasBuff('stunned')).toBe(false);
        expect(other.hasBuff('stunned')).toBe(false);
        expect(other.nudge).toBeTruthy();
    });
});

describe('Throw Charged Rock round recovery', () => {
    it('recovers 2 uses of both Throw Charged Rock and its attached Throw Rock at round start', () => {
        const { player } = setup();
        for (const id of ['throw_charged_rock', 'throw_rock']) {
            const runtime = player.abilityRuntime[id]!;
            runtime.maxUses = 4;
            runtime.currentUses = 0;
        }

        grantRoundChargesToEligibleAbilities(player);

        expect(player.abilityRuntime['throw_charged_rock']!.currentUses).toBe(2);
        expect(player.abilityRuntime['throw_rock']!.currentUses).toBe(2);
    });
});
