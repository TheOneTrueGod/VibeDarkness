import '../../abilities/AbilityRegistry';
import { describe, expect, it } from 'vitest';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { clampLungeToTerrain } from '../../abilities/lungeTerrain';
import { computeLungeAimState } from '../../abilities/targeting';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import { TerrainType } from '../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { buildTinyBattleEngine, placePlayerAndDummy, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { DEFAULT_MELEE_LUNGE } from '../../game/units/unit_defs/unitConstants';
import {
    SWING_SWORD_HITBOX,
    SWING_SWORD_LUNGE,
    SWING_SWORD_NUDGE_PX,
    SWING_SWORD_THICKNESS,
    SwingSwordAbility,
} from './0112Ability';

describe('Swing Sword', () => {
    it('uses a thinner hit band and a longer lunge than the shared melee step', () => {
        expect(SWING_SWORD_HITBOX.thickness).toBe(SWING_SWORD_THICKNESS);
        expect(SWING_SWORD_LUNGE).toBeGreaterThan(DEFAULT_MELEE_LUNGE);
        expect(SwingSwordAbility.lunge?.distance).toBe(SWING_SWORD_LUNGE);
        expect(SwingSwordAbility.aiSettings?.maxRange).toBe(SWING_SWORD_HITBOX.maxRange + SWING_SWORD_LUNGE);
    });
});
const P = TINY_BATTLE_PLAYER_ID;
const CELL = 40;
const ROW = 5;
const WALL_ID = 'test_swing_sword_enemy_cast';

function buildSwordEngine(wallCols: number[], casterX: number, dummyX: number) {
    const engine = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: P, grass: true });
    for (const col of wallCols) engine.terrainManager!.grid.set(col, ROW, TerrainType.Rock);
    const { player, dummy } = placePlayerAndDummy(engine, {
        playerId: P,
        playerWorld: { x: casterX, y: ROW * CELL + 20 },
        dummyWorld: { x: dummyX, y: ROW * CELL + 20 },
        abilities: [SwingSwordAbility.id],
    });
    return { engine, player, dummy };
}

function runCast(engine: GameEngine, player: Unit, aimX: number, ticks = 40): void {
    engine.state.orderMgr.applyOrder({
        unitId: player.id,
        abilityId: SwingSwordAbility.id,
        targets: [{ type: 'pixel', position: { x: aimX, y: ROW * CELL + 20 } }],
    });
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

describe('Swing Sword lunge stops at walls', () => {
    it('clampLungeToTerrain shortens a lunge to the wall face and leaves open ground alone', () => {
        const { engine, player } = buildSwordEngine([5], 3 * CELL + 20, 12 * CELL + 20);
        const open = clampLungeToTerrain({ x: player.x, y: player.y }, engine, -1, 0, 20);
        expect(open).toBe(20);
        const toWall = clampLungeToTerrain({ x: player.x, y: player.y }, engine, 1, 0, 100);
        // Wall face at x=200, caster at x=140.
        expect(toWall).toBeGreaterThan(55);
        expect(toWall).toBeLessThan(60.5);
    });

    it('the caster stops before the rock and takes no damage', () => {
        // Rock face at x=200; caster 20px from it; the target is far past the wall so the lunge wants its full length.
        const { engine, player } = buildSwordEngine([5, 6], 150, 8 * CELL + 20);
        const hp = player.hp;
        runCast(engine, player, 8 * CELL + 20);
        expect(player.x + player.radius).toBeLessThanOrEqual(200 + 0.5);
        expect(engine.terrainManager!.isPassable(player.x, player.y)).toBe(true);
        expect(player.hp).toBe(hp);
    });

    it('the targeting preview shows the clamped lunge', () => {
        const { engine, player } = buildSwordEngine([5, 6], 150, 8 * CELL + 20);
        const aim = { x: 8 * CELL + 20, y: ROW * CELL + 20 };
        const free = computeLungeAimState(player, aim, 48, SWING_SWORD_LUNGE);
        const clamped = computeLungeAimState(player, aim, 48, SWING_SWORD_LUNGE, engine);
        expect(free!.virtualX - player.x).toBeCloseTo(SWING_SWORD_LUNGE);
        expect(clamped === null || clamped.virtualX + player.radius <= 200 + 0.5).toBe(true);
    });
});

describe('Swing Sword nudges instead of interrupting', () => {
    it('a hit moves the target a little and does not interrupt its cast', () => {
        registerAbilityForTest(defineAbility({
            id: WALL_ID,
            name: 'Enemy Cast',
            image: '',
            resourceCost: null,
            rechargeTurns: 0,
            targets: [],
            getRange: () => ({ minRange: 0, maxRange: 200 }),
            getTooltipText: () => [],
            prefireTime: 2,
            abilityTimings: [{ id: 'windup', start: 0, end: 2, abilityPhase: AbilityPhase.Windup }],
        }));
        const { engine, player, dummy } = buildSwordEngine([], 5 * CELL + 20, 5 * CELL + 20 + 40);
        dummy.abilities.push(WALL_ID);
        initializeAbilityRuntimeForUnit(dummy);
        engine.state.orderMgr.applyOrder({ unitId: dummy.id, abilityId: WALL_ID, targets: [] });
        expect(dummy.activeAbilities.map(a => a.abilityId)).toContain(WALL_ID);
        const startX = dummy.x;
        runCast(engine, player, dummy.x, 30);
        expect(dummy.hp).toBeLessThan(dummy.maxHp);
        expect(dummy.x).toBeGreaterThan(startX + 5);
        expect(dummy.x - startX).toBeLessThan(SWING_SWORD_NUDGE_PX + 1);
        expect(dummy.activeAbilities.map(a => a.abilityId)).toContain(WALL_ID);
    });
});
