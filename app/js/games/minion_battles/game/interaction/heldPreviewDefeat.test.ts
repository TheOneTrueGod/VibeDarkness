/**
 * A defeat that latches during an ITS preview is held on the pause plane while Undo is allowed: the player can
 * rewind it, or accept it ("Accept your fate"), which commits the timeline and opens the defeat screen.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import {
    DOUBLE_PUNCH_ID,
    castOrder,
    confirmOrder,
    installAnimationFrameStub,
    longWaitOrder,
    mountItsHarness,
    registerItsHarnessAbilities,
    type ItsHarness,
} from './itsTestHarness';
import { shouldHoldPreviewTerminalOutcome } from '../sessionTerminalOutcome';

beforeAll(() => {
    installAnimationFrameStub();
    registerItsHarnessAbilities();
});

afterAll(() => {
    vi.unstubAllGlobals();
});

let h: ItsHarness | null = null;

afterEach(() => {
    h?.destroy();
    h = null;
});

/** Mount, start a preview for the local unit, then kill every player unit inside the preview. */
async function defeatInsidePreview(onDefeat: () => void): Promise<ItsHarness> {
    const harness = await mountItsHarness({ isHost: true, onDefeat });
    h = harness;
    confirmOrder(harness, longWaitOrder(harness.otherUnitId));
    const its = harness.session.interactiveTargeting;
    expect(its.begin(castOrder(harness.localUnitId, DOUBLE_PUNCH_ID), harness.session)).toBe(true);
    const engine = harness.engine();
    harness.localUnit().hp = 0;
    harness.otherUnit().hp = 0;
    for (let i = 0; i < 10 && !engine.state.levelEventManager.isTerminal; i++) {
        engine.stepSimulationFixedTicks(1);
    }
    expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'defeat' });
    return harness;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('held preview defeat', () => {
    it('holds a defeat latched in the preview instead of opening the defeat screen', async () => {
        const onDefeat = vi.fn();
        const harness = await defeatInsidePreview(onDefeat);
        await flush();

        expect(onDefeat).not.toHaveBeenCalled();
        expect(harness.session.interactiveTargeting.isActive).toBe(true);
        expect(harness.session.isPreviewTerminalOutcomeHeld()).toBe(true);
    });

    it('Accept your fate commits the timeline and opens the defeat screen', async () => {
        const onDefeat = vi.fn();
        const harness = await defeatInsidePreview(onDefeat);

        harness.session.acceptHeldTerminalOutcome();
        await vi.waitFor(() => expect(onDefeat).toHaveBeenCalledTimes(1));
        expect(harness.session.interactiveTargeting.isActive).toBe(false);
        expect(harness.session.isPreviewTerminalOutcomeHeld()).toBe(false);
    });

    it('Undo rewinds the defeat: no defeat screen, players alive again', async () => {
        const onDefeat = vi.fn();
        const harness = await defeatInsidePreview(onDefeat);

        await harness.session.interactiveTargeting.reset(harness.session);
        await flush();

        expect(onDefeat).not.toHaveBeenCalled();
        expect(harness.engine().state.levelEventManager.isTerminal).toBe(false);
        expect(harness.localUnit().isAlive()).toBe(true);
        expect(harness.otherUnit().isAlive()).toBe(true);
        expect(harness.session.isPreviewTerminalOutcomeHeld()).toBe(false);
    });
});

describe('shouldHoldPreviewTerminalOutcome', () => {
    it('holds a defeat only while Undo is allowed', () => {
        expect(shouldHoldPreviewTerminalOutcome({ outcomeKind: 'defeat', undoAllowed: true })).toBe(true);
        expect(shouldHoldPreviewTerminalOutcome({ outcomeKind: 'defeat', undoAllowed: false })).toBe(false);
    });

    it('never holds a victory or no outcome', () => {
        expect(shouldHoldPreviewTerminalOutcome({ outcomeKind: 'victory', undoAllowed: true })).toBe(false);
        expect(shouldHoldPreviewTerminalOutcome({ outcomeKind: null, undoAllowed: true })).toBe(false);
    });
});
