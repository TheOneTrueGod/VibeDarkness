/**
 * An ally's pause plane must never strand an ITS preview (lobby 224DE9).
 *
 * Shape: the other player (p2) has a confirmed cast, and the local player (p1) previews an ability while it
 * runs. Whatever pause p2's cast raises during the playahead, the local preview must still reach Done
 * (`isITSPreviewComplete`, the only thing that enables Done and Auto End), and committing there must carry
 * the battle on exactly as a client replaying the order from the mark would.
 *
 * Two kinds of ally pause: an ordinary one (the ally's cast ends and they owe a new order, which the preview
 * drops) and a mid-cast decision (a `conditionalCancel` window such as Shield of Light's break-off, which the
 * preview freezes on).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { ResolvedTarget } from '../types';
import type { GameEngine } from '../GameEngine';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { Light } from '../../resources/Light';
import { SHIELD_OF_LIGHT_ABILITY_ID } from '../../card_defs/08_light_core/0805_ShieldOfLight/0805Constants';
import { isITSPreviewComplete } from './isITSPreviewComplete';
import {
    DOUBLE_PUNCH_ID,
    DOUBLE_PUNCH_TARGET_1,
    DOUBLE_PUNCH_TARGET_2,
    ITS_SHORT_ABILITY_ID,
    castOrder,
    confirmOrder,
    getItsMark,
    installAnimationFrameStub,
    mountItsHarness,
    registerItsHarnessAbilities,
    runCanonical,
    setUnitAbilities,
    stepUntil,
    stopEngine,
    summarizeEngine,
    type ItsHarness,
} from './itsTestHarness';

const CHARGING_PUNCH_ID = '0119';
const THROW_TORCH_ID = '0601';
const THROW_CHARGED_ROCK_ID = 'throw_charged_rock';
/** A decision window at 0.1 s: earlier than Double Punch's first pick (0.2 s). */
const EARLY_DECISION_ID = 'test_ally_pause_early_decision';
/** Longer than any of the casts above, so running out means the preview is stuck. */
const MAX_PREVIEW_TICKS = 600;

beforeAll(() => {
    installAnimationFrameStub();
    registerItsHarnessAbilities();
    registerAbilityForTest(defineAbility({
        id: EARLY_DECISION_ID,
        name: 'Early Decision',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        prefireTime: 0.1,
        abilityTimings: [
            { id: 'decide', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active, conditionalCancel: { condition: () => true } },
            { id: 'hold', start: 0.1, end: 1, abilityPhase: AbilityPhase.Active },
        ],
    }));
});

afterAll(() => {
    vi.unstubAllGlobals();
});

interface PreviewOutcome {
    /** Done is offered. */
    doneOffered: boolean;
    /** Owners of the pause the preview is sitting on, or null when it is not on a parallel pause. */
    stoppedAtPauseFor: string[] | null;
}

/** Preview `abilityId` the way the UI drives it: aim every select at empty ground, let the playahead run. */
function playPreview(h: ItsHarness, abilityId: string): PreviewOutcome {
    const { session } = h;
    const its = session.interactiveTargeting;
    const caster = h.localUnit();
    const emptyGround: ResolvedTarget = { type: 'pixel', position: { x: caster.x + 60, y: caster.y } };
    expect(its.begin(castOrder(h.localUnitId, abilityId), session)).toBe(true);

    for (let i = 0; i < MAX_PREVIEW_TICKS; i++) {
        const engine = h.engine();
        if (isITSPreviewComplete(engine)) break;
        const label = engine.waitingForTargetInput?.label;
        if (label !== undefined) {
            its.resolveTarget(label, emptyGround, session);
        } else if (engine.waitingForOrders != null) {
            break;
        } else {
            engine.stepSimulationFixedTicks(1);
        }
    }

    const engine = h.engine();
    return {
        doneOffered: isITSPreviewComplete(engine),
        stoppedAtPauseFor: engine.waitingForOrders?.waiters.map((w) => w.ownerId) ?? null,
    };
}

/** True once the battle is paused waiting for an order from the local player. */
function isLocalPlayerAsked(h: ItsHarness, engine: GameEngine): boolean {
    return engine.waitingForOrders?.waiters.some((w) => w.ownerId === h.localPlayerId) ?? false;
}

/** p2 confirms `abilityId` at the opening batch, with a follow-up ability so its decision window pauses. */
function allyCastsDecision(h: ItsHarness, abilityId: string): void {
    const ally = h.otherUnit();
    setUnitAbilities(ally, [abilityId, ITS_SHORT_ABILITY_ID]);
    const light = new Light();
    light.add(10);
    light.attach(ally, h.engine().eventBus);
    ally.resources.push(light);
    const aim: ResolvedTarget = { type: 'pixel', position: { x: ally.x + 60, y: ally.y } };
    confirmOrder(h, castOrder(ally.id, abilityId, { targets: [aim] }));
}

/**
 * Done, then check the committed battle against canon: the same first pause, and after the ally answers
 * its decision, the same pause where the local player is asked again. Returns both engines at that pause.
 */
async function commitAndContinue(h: ItsHarness, abilityId: string): Promise<{ committed: GameEngine; canon: GameEngine }> {
    const its = h.session.interactiveTargeting;
    const mark = getItsMark(its);
    await its.commit(h.session);
    const committed = stopEngine(h.session);
    expect(its.isActive).toBe(false);
    expect(h.persisted).toHaveLength(1);
    expect(h.persisted[0]).toMatchObject({ atTick: h.batchAtTick, order: { unitId: h.localUnitId, abilityId } });
    expect(stepUntil(committed, () => committed.waitingForOrders != null, MAX_PREVIEW_TICKS)).toBe(true);

    const canon = runCanonical(h, mark, [h.persisted[0]!.order]);
    expect(canon.settled).toBe(true);
    expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));

    const reply = castOrder(h.otherUnitId, 'wait');
    for (const engine of [committed, canon.engine]) {
        engine.state.orderMgr.applyOrder(reply);
        expect(stepUntil(engine, () => isLocalPlayerAsked(h, engine), MAX_PREVIEW_TICKS)).toBe(true);
    }
    expect(summarizeEngine(committed)).toEqual(summarizeEngine(canon.engine));
    canon.session.destroy();
    return { committed, canon: canon.engine };
}

describe.each([
    { role: 'host', isHost: true },
    { role: 'non-host', isHost: false },
])('ITS preview vs an ally pause plane ($role)', ({ isHost }) => {
    async function mountWithLocal(abilityId: string): Promise<ItsHarness> {
        const h = await mountItsHarness({ isHost });
        setUnitAbilities(h.localUnit(), [abilityId]);
        return h;
    }

    it.each([
        { name: 'Throw Torch', abilityId: THROW_TORCH_ID },
        { name: 'Throw Charged Rock', abilityId: THROW_CHARGED_ROCK_ID },
    ])('$name reaches Done past an ordinary ally pause', async ({ abilityId }) => {
        const h = await mountWithLocal(abilityId);
        setUnitAbilities(h.otherUnit(), [ITS_SHORT_ABILITY_ID]);
        confirmOrder(h, castOrder(h.otherUnitId, ITS_SHORT_ABILITY_ID));

        const outcome = playPreview(h, abilityId);

        // Precondition: the playahead really crossed the ally's pause.
        expect(h.session.interactiveTargeting.commitPlane?.waiters.map((w) => w.unitId)).toEqual([h.otherUnitId]);
        expect(outcome, JSON.stringify(outcome)).toMatchObject({ doneOffered: true });
        h.destroy();
    });

    it.each([
        { name: 'Charging Punch', abilityId: CHARGING_PUNCH_ID },
        { name: 'Throw Torch', abilityId: THROW_TORCH_ID },
        { name: 'Throw Charged Rock', abilityId: THROW_CHARGED_ROCK_ID },
    ])('$name reaches Done while an ally has a mid-cast decision coming, and the battle carries on', async ({ abilityId }) => {
        const h = await mountWithLocal(abilityId);
        allyCastsDecision(h, SHIELD_OF_LIGHT_ABILITY_ID);

        const outcome = playPreview(h, abilityId);

        // Precondition: the ally's shield really was cast in this preview.
        expect(h.otherUnit().activeAbilities.map((a) => a.abilityId)).toContain(SHIELD_OF_LIGHT_ABILITY_ID);
        expect(outcome, JSON.stringify(outcome)).toMatchObject({ doneOffered: true });
        await commitAndContinue(h, abilityId);
        h.destroy();
    });

    it('an ally decision before the picks: Done commits without them, and the real cast asks for them', async () => {
        const h = await mountWithLocal(DOUBLE_PUNCH_ID);
        allyCastsDecision(h, EARLY_DECISION_ID);

        const outcome = playPreview(h, DOUBLE_PUNCH_ID);

        expect(outcome).toEqual({ doneOffered: true, stoppedAtPauseFor: [h.otherPlayerId] });
        expect(h.session.interactiveTargeting.collectedTargets).toEqual({});
        const { committed } = await commitAndContinue(h, DOUBLE_PUNCH_ID);
        expect(h.persisted[0]!.order.missingSelectLabels).toEqual([DOUBLE_PUNCH_TARGET_1, DOUBLE_PUNCH_TARGET_2]);
        // The local player is asked for the first pick the preview never reached.
        expect(committed.getUnit(h.localUnitId)!.activeAbilities.map((a) => a.awaitingPickLabel)).toEqual([DOUBLE_PUNCH_TARGET_1]);
        h.destroy();
    });
});
