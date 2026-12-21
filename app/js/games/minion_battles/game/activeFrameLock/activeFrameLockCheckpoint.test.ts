/**
 * Active Frame Time Lock checkpoint determinism (plan `docs/plans/active-frame-time-lock.md`, Step 8): a run
 * restored from `toJSON` mid-lock (caster still striking, a child projectile in flight, a struck unit knocked back)
 * matches the uninterrupted run tick for tick and forms the same release pause.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { fingerprintToHex } from '../Fingerprint';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { Projectile } from '../projectiles/Projectile';
import type { SerializedGameState } from '../types';
import type { Unit } from '../units/Unit';

const PROBE_ID = 'test_afl_checkpoint_probe';

const cx = (col: number): number => col * CELL_SIZE + CELL_SIZE / 2;

beforeAll(() => {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) =>
            clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
        );
    }
    registerAbilityForTest(defineAbility({
        id: PROBE_ID,
        name: 'Active Frame Lock Checkpoint Probe',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.1,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.1, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.1, end: 0.6, abilityPhase: AbilityPhase.Active },
            { id: 'cooldown', start: 0.6, end: 0.9, abilityPhase: AbilityPhase.Cooldown },
        ],
    }));
});

afterAll(() => {
    vi.unstubAllGlobals();
});

function addDummy(engine: GameEngine, id: string, col: number, row: number): Unit {
    const dummy = createTargetDummyAtWorld(engine, cx(col), cx(row), { id });
    initializeAbilityRuntimeForUnit(dummy);
    engine.addUnit(dummy, 'initialGameSpawn');
    return dummy;
}

/** Wait for every waiter of the open pause (if any) that has no order yet, then resume. */
function answerPauseWithWait(engine: GameEngine): void {
    const batch = engine.waitingForOrders;
    if (!batch) return;
    for (const waiter of batch.waiters) {
        if (engine.state.orderMgr.hasAnyPendingOrderForUnit(waiter.unitId, batch.atTick)) continue;
        engine.state.orderMgr.applyOrder({ unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true });
    }
    engine.tryResumeParallel();
}

/** The caster's hit on `victim`: damage credited to the caster (so the lock counts it as struck), then knockback. */
function strike(engine: GameEngine, caster: Unit, victimId: string): void {
    const victim = engine.getUnit(victimId)!;
    victim.takeDamage(1, caster.id, engine.eventBus);
    const applied = victim.applyKnockback(
        {
            knockbackVector: { x: 30, y: 10 },
            knockbackAirTime: 0.4,
            knockbackSlideTime: 0.2,
            knockbackSource: { unitId: caster.id, abilityId: PROBE_ID },
            passThroughTerrain: true,
        },
        engine.eventBus,
    );
    expect(applied).toBe(true);
}

function expectSameState(a: GameEngine, b: GameEngine, label: string): void {
    expect(b.gameTick, label).toBe(a.gameTick);
    expect(fingerprintToHex(b.runtimeFingerprint), label).toBe(fingerprintToHex(a.runtimeFingerprint));
    for (const u of a.units) {
        const v = b.getUnit(u.id);
        expect(v, `${label} ${u.id}`).toBeDefined();
        expect(v!.x, `${label} ${u.id}.x`).toBe(u.x);
        expect(v!.y, `${label} ${u.id}.y`).toBe(u.y);
        expect(v!.localTime, `${label} ${u.id}.localTime`).toBe(u.localTime);
        expect(v!.localFrozen, `${label} ${u.id}.localFrozen`).toBe(u.localFrozen);
    }
    expect(b.projectiles.map((p) => [p.id, p.active, p.x, p.y])).toEqual(a.projectiles.map((p) => [p.id, p.active, p.x, p.y]));
    expect(b.activeFrameLock?.toJSON() ?? null, label).toEqual(a.activeFrameLock?.toJSON() ?? null);
    expect(b.state.timeManager.toJSON(), label).toEqual(a.state.timeManager.toJSON());
}

describe('Active Frame Time Lock checkpoint determinism', () => {
    it('a run restored mid-lock matches the uninterrupted run and forms the same release pause', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 30,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
            battleRules: { activeFrameLock: true },
        });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: cx(4),
            y: cx(5),
            abilities: [PROBE_ID],
        });
        addDummy(engine, 'victim1', 9, 5);
        addDummy(engine, 'victim2', 12, 8);

        // Order the probe at the first (idle) pause, then step until its lock opens.
        for (let i = 0; i < 60 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
        engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: PROBE_ID, targets: [], endTurn: true });
        engine.tryResumeParallel();
        for (let i = 0; i < 60 && !(engine.activeFrameLock?.isLockOpen() ?? false); i++) engine.stepSimulationFixedTicks(1);
        expect(engine.activeFrameLock?.isLockOpen()).toBe(true);

        // A child projectile (flies up, away from the dummies, for 1.5 s) and a struck, knocked-back unit.
        const proj = new Projectile({
            x: player.x,
            y: player.y,
            velocityX: 0,
            velocityY: -60,
            damage: 0,
            sourceTeamId: player.teamId,
            sourceUnitId: player.id,
            sourceAbilityId: PROBE_ID,
            maxDistance: 90,
            passThroughEnemies: true,
            collidesWithTerrain: [],
        });
        engine.addProjectile(proj);
        expect(proj.sourceCastId).toBeDefined();
        strike(engine, player, 'victim1');
        for (let i = 0; i < 5; i++) engine.stepSimulationFixedTicks(1);
        expect(engine.activeFrameLock?.isLockMember(proj.id)).toBe(true);
        expect(engine.activeFrameLock?.isLockMember('victim1')).toBe(true);

        // Checkpoint mid-lock.
        const json = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
        expect(json.activeFrameLock?.open?.struckUnitIds).toEqual(['victim1']);
        expect(json.battleRules).toEqual({ activeFrameLock: true });
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
            checkpointRuntimeFingerprintHex: fingerprintToHex(engine.runtimeFingerprint),
        });
        // The held caster is not inferred as an order waiter on restore.
        expect(restored.waitingForOrders).toBeNull();
        expect(restored.activeFrameLock).not.toBeNull();
        expect(restored.isUnitOrderPauseHeld(player.id)).toBe(true);
        expectSameState(engine, restored, 'at restore');

        // Both runs: a second struck unit after the restore (the restored controller still hears hits).
        const victim2StartX = restored.getUnit('victim2')!.x;
        let tickNo = 0;
        let releaseFormed = false;
        while (tickNo++ < 300 && !releaseFormed) {
            if (tickNo === 2) {
                strike(engine, engine.getUnit(player.id)!, 'victim2');
                strike(restored, restored.getUnit(player.id)!, 'victim2');
            }
            engine.stepSimulationFixedTicks(1);
            restored.stepSimulationFixedTicks(1);
            expectSameState(engine, restored, `tick ${engine.gameTick}`);
            releaseFormed = engine.waitingForOrders != null;
            expect(restored.waitingForOrders != null).toBe(releaseFormed);
        }
        expect(releaseFormed).toBe(true);
        expect(engine.activeFrameLock?.isLockOpen()).toBe(false);
        expect(restored.getUnit('victim2')!.x).toBeGreaterThan(victim2StartX);

        // The same release pause in both runs.
        expect(restored.waitingForOrders).toEqual(engine.waitingForOrders);
        expect(engine.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([player.id]);
        const castA = engine.getUnit(player.id)!.activeAbilities.find((a) => a.abilityId === PROBE_ID);
        const castB = restored.getUnit(player.id)!.activeAbilities.find((a) => a.abilityId === PROBE_ID);
        expect(castA?.conditionalCancelPaused).toBe(true);
        expect(castA?.decisionPointConsumed).toBe(true);
        expect(castB?.conditionalCancelPaused).toBe(true);
        expect(castB?.conditionalCancelTagFilter).toEqual(castA?.conditionalCancelTagFilter);

        // After Wait, both runs play the cooldown out identically.
        answerPauseWithWait(engine);
        answerPauseWithWait(restored);
        for (let i = 0; i < 30; i++) {
            answerPauseWithWait(engine);
            answerPauseWithWait(restored);
            engine.stepSimulationFixedTicks(1);
            restored.stepSimulationFixedTicks(1);
            expectSameState(engine, restored, `after release, tick ${engine.gameTick}`);
        }
        engine.destroy();
        restored.destroy();
    });
});
