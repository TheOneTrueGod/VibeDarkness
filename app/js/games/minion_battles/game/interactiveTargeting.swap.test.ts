/**
 * ITS swap: clicking another ability card during a preview rewinds to the mark and starts the new
 * ability's preview (`PlayerInteractionManager.swapItsPreviewAbility`). Session-level, so it covers the
 * manager rebuild that `restoreFromInMemorySnapshot` causes.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BattleSession } from './BattleSession';
import { PlayerInteractionManager } from './interaction/PlayerInteractionManager';
import type { GameRenderer } from './GameRenderer/GameRenderer';
import type { GameEngine } from './GameEngine';
import type { MinionBattlesApi } from '../api/minionBattlesApi';
import { getAbility } from '../abilities/AbilityRegistry';
import { initializeAbilityRuntimeForUnit } from '../abilities/abilityUses';
import { FIXED_DT } from './gameConstants';
import { TINY_BATTLE_PLAYER_ID } from '../testing/harness/buildTinyBattleEngine';

const THROW_ROCK_ID = 'throw_rock';
const PUNCH_ID = '0120';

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
});

function makeApiStub(): MinionBattlesApi {
    return {
        setCurrentPlayerId: vi.fn(),
        sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
    } as unknown as MinionBattlesApi;
}

function stepUntil(engine: GameEngine, done: () => boolean, maxSteps = 400): boolean {
    for (let i = 0; i < maxSteps; i++) {
        if (done()) return true;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
    return done();
}

describe('ITS swap to another ability during a preview', () => {
    let session: BattleSession | null = null;

    afterEach(() => {
        session?.destroy();
        session = null;
    });

    async function mountSwapFixture() {
        session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: TINY_BATTLE_PLAYER_ID,
            isHost: true,
        });
        await session.load({
            players: { [TINY_BATTLE_PLAYER_ID]: { id: TINY_BATTLE_PLAYER_ID, name: 'P1', color: '#fff' } },
            characterSelections: { [TINY_BATTLE_PLAYER_ID]: 'warrior' },
            battleSeed: 1,
        });
        const engine = session.getEngine()!;
        engine.stop();
        const player = engine.getLocalPlayerUnit()!;
        player.abilities = [THROW_ROCK_ID, PUNCH_ID];
        initializeAbilityRuntimeForUnit(player);
        const unitId = player.id;

        stepUntil(engine, () => engine.waitingForOrders?.waiters.some((w) => w.unitId === unitId) ?? false);
        expect(engine.waitingForOrders).not.toBeNull();

        // Headless load builds no manager (no camera/renderer yet); the first restore does. Start with one by hand.
        const mgr = session.getInteractionManager() ?? new PlayerInteractionManager();
        if (!session.getInteractionManager()) {
            mgr.setContext({
                engine,
                camera: session.camera!,
                renderer: { setDebugUnitOutline: () => {} } as unknown as GameRenderer,
                session,
                playerId: TINY_BATTLE_PLAYER_ID,
            });
        }
        mgr.setCanUseOrderUi(true);
        mgr.setWaitingForOrders(engine.waitingForOrders);
        mgr.setMyAbilityIds([THROW_ROCK_ID, PUNCH_ID]);
        return { session, engine, unitId, mgr };
    }

    async function flush(): Promise<void> {
        for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    }

    /** Play the preview's windup to its target select (a pause plane, where swaps are allowed). */
    function stepToSelectPause(engine: GameEngine): void {
        expect(stepUntil(engine, () => engine.waitingForTargetInput != null, 60)).toBe(true);
    }

    it('rewinds to the mark and starts the new ability preview; old targets are gone', async () => {
        const { session: s, engine, mgr } = await mountSwapFixture();
        const its = s.interactiveTargeting;
        const markTick = engine.gameTick;

        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(THROW_ROCK_ID);
        const throwEngine = s.getEngine()!;
        stepToSelectPause(throwEngine);
        expect(throwEngine.gameTick).toBeGreaterThan(markTick);

        // Clicking the card on the manager the UI holds (session's current).
        (s.getInteractionManager() ?? mgr).activateAbilityTargeting(1, getAbility(PUNCH_ID)!);
        await flush();

        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(PUNCH_ID);
        expect(Object.keys(its.collectedTargets)).toHaveLength(0);
        // The new preview began from the mark; it has not been ticked past it yet.
        expect(s.getEngine()!.gameTick).toBeLessThanOrEqual(markTick + 1);
    });

    it('refuses a swap while the preview plays forward (mid-windup, before the first select)', async () => {
        const { session: s, mgr } = await mountSwapFixture();
        const its = s.interactiveTargeting;
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        const e = s.getEngine()!;
        stepUntil(e, () => e.gameTick > its.savedLocalTick! + 3, 20);
        expect(e.waitingForTargetInput).toBeNull();

        const cur = s.getInteractionManager() ?? mgr;
        expect(cur.swapItsPreviewAbility(1, getAbility(PUNCH_ID)!)).toBe(false);
        cur.activateAbilityTargeting(1, getAbility(PUNCH_ID)!);
        await flush();
        expect(its.abilityId).toBe(THROW_ROCK_ID);
        expect(s.getEngine()).toBe(e);

        // At the select pause the same click swaps.
        stepToSelectPause(e);
        (s.getInteractionManager() ?? cur).activateAbilityTargeting(1, getAbility(PUNCH_ID)!);
        await flush();
        expect(its.abilityId).toBe(PUNCH_ID);
    });

    it('swapping to the ability already being previewed is a no-op', async () => {
        const { session: s, engine, mgr } = await mountSwapFixture();
        const its = s.interactiveTargeting;
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        expect(its.isActive).toBe(true);
        const tickBefore = s.getEngine()!.gameTick;
        const engineBefore = s.getEngine();

        (s.getInteractionManager() ?? mgr).activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();

        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(THROW_ROCK_ID);
        expect(s.getEngine()).toBe(engineBefore);
        expect(s.getEngine()!.gameTick).toBe(tickBefore);
        expect(engine).toBe(engineBefore);
    });

    it('emits no rewind when the swap goes back zero frames, but does for a real rewind', async () => {
        const { session: s, mgr } = await mountSwapFixture();
        const rewinds: string[] = [];
        s.subscribe((ev) => {
            if (ev.type === 'sequential_targeting_rewind') rewinds.push(ev.reason);
        });
        const its = s.interactiveTargeting;

        // Real rewind: the preview ticked past the mark before the swap.
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        const e = s.getEngine()!;
        stepToSelectPause(e);
        expect(e.gameTick).toBeGreaterThan(its.savedLocalTick!);
        (s.getInteractionManager() ?? mgr).activateAbilityTargeting(1, getAbility(PUNCH_ID)!);
        await flush();
        expect(its.abilityId).toBe(PUNCH_ID);
        expect(rewinds).toEqual(['swap']);

        // Zero-frame rewind: the new preview has not ticked, so swapping back announces nothing.
        expect(s.getEngine()!.gameTick).toBe(its.savedLocalTick);
        rewinds.length = 0;
        (s.getInteractionManager() ?? mgr).activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        expect(its.abilityId).toBe(THROW_ROCK_ID);
        expect(rewinds).toEqual([]);
    });

    it('a mode toggle swaps Throw Rock to Throw Charged Rock (same slot) and back', async () => {
        const { session: s, engine, mgr } = await mountSwapFixture();
        const player = engine.getLocalPlayerUnit()!;
        player.abilities = ['throw_charged_rock', PUNCH_ID];
        initializeAbilityRuntimeForUnit(player);
        const its = s.interactiveTargeting;
        mgr.setAbilityModeResolver(() => 'basic');
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        expect(its.abilityId).toBe(THROW_ROCK_ID);

        // The strip's Charged segment calls this (`useAbilityHand`'s `modeSwapTarget`).
        const cur = s.getInteractionManager() ?? mgr;
        cur.setAbilityModeResolver(() => 'charged');
        expect(cur.swapItsPreviewAbility(0, getAbility('throw_charged_rock')!)).toBe(true);
        await flush();
        expect(its.abilityId).toBe('throw_charged_rock');

        stepToSelectPause(s.getEngine()!);
        (s.getInteractionManager() ?? cur).setAbilityModeResolver(() => 'basic');
        expect((s.getInteractionManager() ?? cur).swapItsPreviewAbility(0, getAbility(THROW_ROCK_ID)!)).toBe(true);
        await flush();
        expect(its.abilityId).toBe(THROW_ROCK_ID);
    });

    it('does not swap while a swap is already rewinding', async () => {
        const { session: s, mgr } = await mountSwapFixture();
        const its = s.interactiveTargeting;
        mgr.activateAbilityTargeting(0, getAbility(THROW_ROCK_ID)!);
        await flush();
        const cur = s.getInteractionManager() ?? mgr;
        expect(cur.swapItsPreviewAbility(1, getAbility(PUNCH_ID)!)).toBe(true);
        expect(cur.swapItsPreviewAbility(1, getAbility(PUNCH_ID)!)).toBe(false);
        await flush();
        expect(its.abilityId).toBe(PUNCH_ID);
    });
});
