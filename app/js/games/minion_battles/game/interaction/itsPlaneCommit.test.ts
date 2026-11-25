/**
 * End-to-end ITS commit modes (docs/plans/its-partial-rewind-to-pause-plane.md, Step 7).
 *
 * Each "matches canon" assertion compares the committed session with `runCanonical`: a fresh client that
 * restores the same mark, applies the finalized order and runs to its first pause. Same tick, same pause
 * (`atTick`, waiters, co-op cancels) and same runtime fingerprint.
 *
 * Shape: the local player (p1) previews a multi-select ability while the other player (p2) has a confirmed
 * order that ends partway through, so the preview drops (or freezes at) a parallel pause that includes p2.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { BattleOrder } from '../types';
import { isITSPreviewComplete } from './isITSPreviewComplete';
import {
    DOUBLE_PUNCH_ID,
    DOUBLE_PUNCH_TARGET_1,
    DOUBLE_PUNCH_TARGET_2,
    ITS_COOP_SELECT_ABILITY_ID,
    ITS_COOP_SELECT_LABEL,
    ITS_GATED_PICK_ABILITY_ID,
    ITS_GATED_PICK_LABEL,
    ITS_SHORT_ABILITY_ID,
    addEnemyNear,
    castOrder,
    confirmOrder,
    getItsMark,
    installAnimationFrameStub,
    longWaitOrder,
    mountItsHarness,
    registerItsHarnessAbilities,
    runCanonical,
    setUnitAbilities,
    stepUntil,
    stopEngine,
    summarizeEngine,
    type ItsHarness,
} from './itsTestHarness';

beforeAll(() => {
    installAnimationFrameStub();
    registerItsHarnessAbilities();
});

afterAll(() => {
    vi.unstubAllGlobals();
});

function waitOrder(unitId: string): BattleOrder {
    return { unitId, abilityId: 'wait', targets: [], endTurn: true };
}

/** The order the commit persisted (exactly one is expected). */
function persistedOrder(h: ItsHarness): BattleOrder {
    expect(h.persisted).toHaveLength(1);
    expect(h.persisted[0]!.atTick).toBe(h.batchAtTick);
    return h.persisted[0]!.order;
}

describe('ITS plane commit', () => {
    async function planeCommitScenario(isHost: boolean): Promise<void> {
        const h = await mountItsHarness({ isHost });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        setUnitAbilities(h.otherUnit(), [ITS_SHORT_ABILITY_ID]);
        const enemy1 = addEnemyNear(h, 'plane_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'plane_e2', 0, 45);
        // The other player already confirmed a short cast: it ends between Double Punch's two picks.
        confirmOrder(h, castOrder(h.otherUnitId, ITS_SHORT_ABILITY_ID));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        expect(its.assumedWaitUnitIds.size).toBe(0);
        const mark = getItsMark(its);

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);

        // The other player's cast ends before the second pick: that pause is dropped and becomes the plane.
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);
        const plane = its.commitPlane;
        expect(plane).not.toBeNull();
        expect(plane!.waiters.map((w) => w.unitId)).toEqual([h.otherUnitId]);
        expect(plane!.gameTick).toBeLessThan(engine.gameTick);
        const planeTick = plane!.gameTick;
        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine))).toBe(true);
        expect(its.getCommitMode(session)).toBe('plane');

        await its.commit(session);
        const committed = stopEngine(session);
        expect(its.isActive).toBe(false);
        const finalized = persistedOrder(h);

        // The commit rewound to the plane and formed the other player's pause there.
        expect(committed.gameTick).toBe(planeTick);
        expect(committed.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([h.otherUnitId]);

        const canon = runCanonical(h, mark, [finalized]);
        expect(canon.settled).toBe(true);
        expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));

        // The other player answers: both engines resume and finish the cast, including the later pick.
        const reply = waitOrder(h.otherUnitId);
        committed.state.orderMgr.applyOrder(reply);
        canon.engine.state.orderMgr.applyOrder(reply);
        expect(stepUntil(committed, () => committed.waitingForOrders != null, 600)).toBe(true);
        expect(stepUntil(canon.engine, () => canon.engine.waitingForOrders != null, 600)).toBe(true);
        expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));
        expect(committed.getUnit(enemy1.id)!.hp).toBeLessThan(100);
        expect(committed.getUnit(enemy2.id)!.hp).toBeLessThan(100);
        expect(committed.getUnit(enemy2.id)!.hp).toBe(canon.engine.getUnit(enemy2.id)!.hp);

        canon.session.destroy();
        h.destroy();
    }

    it('host: rewinds to the dropped pause, matches canon, and the later pick lands after the other player acts', async () => {
        await planeCommitScenario(true);
    });

    it('non-host: rewinds to the dropped pause, matches canon, and the later pick lands after the other player acts', async () => {
        await planeCommitScenario(false);
    });
});

describe('ITS commit with merged waiters (5E0F6B shape)', () => {
    it('non-host: the other player finishes inside the local cast\'s co-op window; the pause keeps both units and matches canon', async () => {
        const h = await mountItsHarness({ isHost: false });
        setUnitAbilities(h.localUnit(), [ITS_COOP_SELECT_ABILITY_ID]);
        setUnitAbilities(h.otherUnit(), [ITS_SHORT_ABILITY_ID]);
        const enemy = addEnemyNear(h, 'merge_e1', 20, 0);
        confirmOrder(h, castOrder(h.otherUnitId, ITS_SHORT_ABILITY_ID));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, ITS_COOP_SELECT_ABILITY_ID), session)).toBe(true);
        const mark = getItsMark(its);

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === ITS_COOP_SELECT_LABEL)).toBe(true);
        its.resolveTarget(ITS_COOP_SELECT_LABEL, { type: 'unit', unitId: enemy.id }, session);

        // The other player's unit finishes at 0.3 s while the local cast sits in its co-op window: the merge adds
        // the local unit, so a non-host preview freezes at a real pause instead of dropping it.
        expect(stepUntil(engine, () => engine.waitingForOrders != null)).toBe(true);
        const previewPause = engine.waitingForOrders!;
        expect(previewPause.waiters.map((w) => w.unitId).sort()).toEqual([h.localUnitId, h.otherUnitId].sort());
        expect(previewPause.teamworkCancelledOwnerIds).toEqual([h.localPlayerId]);
        // The merged pause is a real pause, not a dropped one: no plane, and a freeze does not make the
        // preview depend on the other player. The commit keeps the timeline at that pause.
        expect(its.commitPlane).toBeNull();
        expect(its.hasAssumedRemoteWaitDuringPreview).toBe(false);
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(false);
        expect(its.getCommitMode(session)).toBe('in_place');

        await its.commit(session);
        const committed = stopEngine(session);
        const finalized = persistedOrder(h);
        // No rewind: the engine still waits at the frozen pause, paused for orders.
        expect(committed.waitingForOrders?.atTick).toBe(previewPause.atTick);
        expect(committed.waitingForOrders?.planeId).toBe(previewPause.planeId);
        expect(committed.isPaused).toBe(true);

        const canon = runCanonical(h, mark, [finalized]);
        expect(canon.settled).toBe(true);
        const summary = summarizeEngine(committed);
        expect(summary).toEqual(summarizeEngine(canon.engine));
        expect(summary.waiters).toEqual([h.localUnitId, h.otherUnitId].sort());

        canon.session.destroy();
        h.destroy();
    });
});

describe('ITS commit with a local-only dropped pause', () => {
    it('host: a pause with only local waiters dropped before the stop tick commits as plane (not in_place) and matches canon', async () => {
        const h = await mountItsHarness({ isHost: true, extraLocalUnit: true });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        setUnitAbilities(h.otherUnit(), [ITS_SHORT_ABILITY_ID]);
        const extraUnitId = h.extraLocalUnitId!;
        const enemy1 = addEnemyNear(h, 'local_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'local_e2', 0, 45);
        // The local player's second unit ends a short cast at 0.3 s, between the two picks; the other player waits long.
        confirmOrder(h, castOrder(extraUnitId, ITS_SHORT_ABILITY_ID));
        confirmOrder(h, longWaitOrder(h.otherUnitId));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        expect(its.assumedWaitUnitIds.size).toBe(0);
        const mark = getItsMark(its);

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);

        const plane = its.commitPlane;
        expect(plane).not.toBeNull();
        expect(plane!.waiters.map((w) => w.unitId)).toEqual([extraUnitId]);
        // Only a local unit was involved, so the preview is not marked as depending on another player.
        expect(its.assumedRemoteWaitDuringPreview).toBe(false);
        // The real timeline stops at the plane first, so a combo window later in this preview must not
        // chain a follow-up on it, even though no other player is involved.
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(true);
        const planeTick = plane!.gameTick;

        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine))).toBe(true);
        expect(engine.gameTick).toBeGreaterThan(planeTick);
        expect(its.getCommitMode(session)).toBe('plane');

        await its.commit(session);
        const committed = stopEngine(session);
        const finalized = persistedOrder(h);
        expect(committed.gameTick).toBe(planeTick);

        const canon = runCanonical(h, mark, [finalized]);
        expect(canon.settled).toBe(true);
        expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));
        expect(committed.waitingForOrders?.waiters.map((w) => w.unitId)).toEqual([extraUnitId]);

        canon.session.destroy();
        h.destroy();
    });
});

describe('ITS non-host commit without a dropped pause', () => {
    it('playahead past the mark commits in_place and matches canon', async () => {
        const h = await mountItsHarness({ isHost: false });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        const enemy1 = addEnemyNear(h, 'inplace_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'inplace_e2', 0, 45);
        // The other player waits longer than the whole preview: nothing of theirs is dropped.
        confirmOrder(h, longWaitOrder(h.otherUnitId));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        const mark = getItsMark(its);
        const markTick = mark.gameTick;

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        // The non-host preview freezes at the local caster's own end-of-cast pause.
        expect(stepUntil(engine, () => engine.waitingForOrders != null || isITSPreviewComplete(engine))).toBe(true);
        expect(engine.gameTick).toBeGreaterThan(markTick);
        expect(its.commitPlane).toBeNull();
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(false);
        expect(its.getCommitMode(session)).toBe('in_place');
        const frozenAtTick = engine.waitingForOrders?.atTick ?? null;

        await its.commit(session);
        const committed = stopEngine(session);
        const finalized = persistedOrder(h);
        expect(committed).toBe(engine);
        // A frozen pause stays open and paused after the in-place commit.
        if (frozenAtTick != null) {
            expect(committed.waitingForOrders?.atTick).toBe(frozenAtTick);
            expect(committed.isPaused).toBe(true);
        }

        // Settle the committed engine at its first pause, as the canonical run does.
        expect(stepUntil(committed, () => committed.waitingForOrders != null, 600)).toBe(true);
        const canon = runCanonical(h, mark, [finalized]);
        expect(canon.settled).toBe(true);
        expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));

        canon.session.destroy();
        h.destroy();
    });
});

describe('ITS commit falls back to rollback', () => {
    /** After a rollback commit the engine sits back at the mark batch, with the order persisted for that batch. */
    function expectRolledBackToMark(h: ItsHarness, markTick: number): void {
        const engine = h.engine();
        expect(engine.gameTick).toBe(markTick);
        expect(engine.waitingForOrders?.atTick).toBe(h.batchAtTick);
        expect(h.persisted).toHaveLength(1);
        expect(h.persisted[0]!.via).toBe('submit');
        expect(h.persisted[0]!.atTick).toBe(h.batchAtTick);
    }

    it('assumed wait at begin: the other player has no confirmed order', async () => {
        const h = await mountItsHarness({ isHost: false });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        const enemy1 = addEnemyNear(h, 'rb_assumed_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'rb_assumed_e2', 0, 45);

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        expect([...its.assumedWaitUnitIds]).toEqual([h.otherUnitId]);
        const markTick = getItsMark(its).gameTick;

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine) || engine.waitingForOrders != null)).toBe(true);
        expect(its.getCommitMode(session)).toBe('rollback');

        await its.commit(session);
        stopEngine(session);
        expectRolledBackToMark(h, markTick);
        h.destroy();
    });

    it('a missing-pick drop comes first: the plane is unavailable', async () => {
        const h = await mountItsHarness({ isHost: false });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        setUnitAbilities(h.otherUnit(), [ITS_GATED_PICK_ABILITY_ID]);
        const enemy1 = addEnemyNear(h, 'rb_missing_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'rb_missing_e2', 0, 45);
        // The other player's committed cast lacks its gated pick: a missing-pick pause at 0.3 s (dropped in a preview).
        confirmOrder(h, castOrder(h.otherUnitId, ITS_GATED_PICK_ABILITY_ID, {
            targetsByLabel: {},
            missingSelectLabels: [ITS_GATED_PICK_LABEL],
        }));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        expect(its.assumedWaitUnitIds.size).toBe(0);
        const markTick = getItsMark(its).gameTick;

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);
        expect(its.commitPlaneUnavailable).toBe(true);
        expect(its.commitPlane).toBeNull();
        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine) || engine.waitingForOrders != null)).toBe(true);
        expect(its.getCommitMode(session)).toBe('rollback');

        await its.commit(session);
        stopEngine(session);
        expectRolledBackToMark(h, markTick);
        h.destroy();
    });

    it('a held remote row at a tick other than the plane batch tick', async () => {
        const h = await mountItsHarness({ isHost: false });
        setUnitAbilities(h.localUnit(), [DOUBLE_PUNCH_ID]);
        setUnitAbilities(h.otherUnit(), [ITS_SHORT_ABILITY_ID]);
        const enemy1 = addEnemyNear(h, 'rb_held_e1', 42, 0);
        const enemy2 = addEnemyNear(h, 'rb_held_e2', 0, 45);
        confirmOrder(h, castOrder(h.otherUnitId, ITS_SHORT_ABILITY_ID));

        const { session } = h;
        const its = session.interactiveTargeting;
        const engine = h.engine();
        expect(its.begin(castOrder(h.localUnitId, DOUBLE_PUNCH_ID), session)).toBe(true);
        const markTick = getItsMark(its).gameTick;

        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_1)).toBe(true);
        its.resolveTarget(DOUBLE_PUNCH_TARGET_1, { type: 'unit', unitId: enemy1.id }, session);
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === DOUBLE_PUNCH_TARGET_2)).toBe(true);
        const plane = its.commitPlane;
        expect(plane).not.toBeNull();
        its.resolveTarget(DOUBLE_PUNCH_TARGET_2, { type: 'unit', unitId: enemy2.id }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine))).toBe(true);
        expect(its.getCommitMode(session)).toBe('plane');

        // A remote row for the mark batch (not the plane batch) arrives during the preview.
        const remoteRow = waitOrder(h.otherUnitId);
        its.holdRemoteOrder(h.batchAtTick, remoteRow, 'held-row-at-mark-batch');
        expect(h.batchAtTick).not.toBe(plane!.gameTick + 1);
        expect(its.getCommitMode(session)).toBe('rollback');

        await its.commit(session);
        stopEngine(session);
        expectRolledBackToMark(h, markTick);
        h.destroy();
    });
});
