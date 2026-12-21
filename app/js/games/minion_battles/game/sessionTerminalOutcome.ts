/**
 * BattleSession terminal-outcome handling (victory/defeat latched during an ITS preview).
 * Pure moves out of `BattleSession`.
 */
import type { BattleSession } from './BattleSession';
import type { GameEngine } from './GameEngine';
import { computeMatchHungerLoss, findPlayerUnitForMatchHunger } from '../storylines/matchHunger';
import type { VictorySnapshot } from '../storylines/victoryHealthConversion';
import { ONLY_UNDO_AT_START } from './gameConstants';
import { isItsPreviewAtPausePlane, isItsUndoDisabled } from './interaction/itsUndoRules';

export type TerminalOutcomeKind = 'victory' | 'defeat';

/**
 * Terminal outcomes a preview holds for the player instead of committing at once, while Undo can still
 * rewind them. A held outcome freezes the preview on its pause plane (the engine halts once terminal):
 * the player either rewinds with Undo or accepts it ({@link acceptHeldTerminalOutcome}), which commits the
 * timeline and surfaces the outcome. Victory is not held: there is nothing to take back.
 */
export const HELD_PREVIEW_TERMINAL_OUTCOMES: ReadonlySet<TerminalOutcomeKind> = new Set(['defeat']);

/**
 * Whether a terminal outcome latched during an ITS preview waits for the player rather than auto-committing.
 * Only when Undo is allowed: with no Undo there is nothing to decide, so it commits as before.
 */
export function shouldHoldPreviewTerminalOutcome(p: {
    outcomeKind: TerminalOutcomeKind | null;
    undoAllowed: boolean;
}): boolean {
    return p.outcomeKind != null && p.undoAllowed && HELD_PREVIEW_TERMINAL_OUTCOMES.has(p.outcomeKind);
}

/** The ITS Undo rule (`isItsUndoDisabled`) read from the live session and engine, outside any rewind crossfade. */
export function isItsUndoAllowedNow(session: BattleSession, engine: GameEngine): boolean {
    const its = session.interactiveTargeting;
    if (!its.isActive) return false;
    return !isItsUndoDisabled({
        isRewindCrossfade: false,
        onlyUndoAtStart: ONLY_UNDO_AT_START,
        hasCollectedTargets: Object.keys(its.collectedTargets).length > 0,
        atPausePlane: isItsPreviewAtPausePlane(engine, its),
    });
}

/**
 * True while an ITS preview holds a terminal outcome for the player (see {@link HELD_PREVIEW_TERMINAL_OUTCOMES}):
 * the preview is still active and its engine latched a held outcome.
 */
export function isPreviewTerminalOutcomeHeld(session: BattleSession, engine: GameEngine | null | undefined): boolean {
    if (engine == null || !session.interactiveTargeting.isActive || !engine.isSequentialTargetingPreview) return false;
    const outcome = engine.state.levelEventManager.getTerminalOutcome();
    return outcome != null && HELD_PREVIEW_TERMINAL_OUTCOMES.has(outcome.kind);
}

/** Accept a held outcome: commit the preview timeline, which surfaces the outcome (see {@link commitPreviewForTerminalOutcome}). */
export function acceptHeldTerminalOutcome(session: BattleSession): void {
    if (!isPreviewTerminalOutcomeHeld(session, session.getEngine())) return;
    void session.interactiveTargeting.commit(session, 'accept_held_outcome');
}

/**
 * Fallback when a terminal outcome fires with preview flags set but no live ITS session
 * (e.g. flags orphaned after an external teardown): clear flags and surface the outcome.
 */
function teardownSequentialTargetingPreviewForTerminalOutcome(session: BattleSession, engine: GameEngine): void {
    engine.isSequentialTargetingPreview = false;
    engine.sequentialTargetingPreviewCast = null;
    engine.waitingForTargetInput = null;
    if (session.interactiveTargeting.isActive) {
        session.interactiveTargeting.endPreviewForTerminalOutcome(session);
    }
    session.rebindEngineCallbacks();
}

/**
 * Victory/defeat latched during ITS preview playahead. The killing order exists only in the
 * local preview sim, so the outcome must not be surfaced until the order is persisted —
 * otherwise other clients (and the server) never see the kill and desync.
 *
 * Routes through {@link InteractiveTargetingSession.commit}:
 * - In-place commit persists the finalized order, then `reemitSuppressedTerminalOutcome`
 *   fires the victory/defeat UI.
 * - Rollback commit restores the mark (discarding the preview's terminal state) and resubmits
 *   via BattleNet; the outcome re-fires naturally when the authoritative sim reaches the kill.
 * - A failed commit restores the pre-preview pause with no outcome UI — correct, since the
 *   kill never happened authoritatively.
 *
 * A held outcome ({@link shouldHoldPreviewTerminalOutcome}: a defeat while Undo is allowed) does not commit
 * here: the preview stays on its pause plane until the player Undoes or accepts it.
 */
export function commitPreviewForTerminalOutcome(session: BattleSession, engine: GameEngine): void {
    if (session.terminalPreviewAutoCommitInFlight) return;
    if (!session.interactiveTargeting.isActive) {
        teardownSequentialTargetingPreviewForTerminalOutcome(session, engine);
        reemitSuppressedTerminalOutcome(session, engine);
        return;
    }
    const outcomeKind = engine.state.levelEventManager.getTerminalOutcome()?.kind ?? null;
    if (shouldHoldPreviewTerminalOutcome({ outcomeKind, undoAllowed: isItsUndoAllowedNow(session, engine) })) {
        return;
    }
    session.terminalPreviewAutoCommitInFlight = true;
    void session.interactiveTargeting
        .commit(session, 'terminal_outcome_auto_commit')
        .finally(() => {
            session.terminalPreviewAutoCommitInFlight = false;
        });
}

/**
 * Re-fire victory/defeat UI callbacks when a terminal result latched during preview
 * (`LevelEventManager.isTerminal`) but was swallowed by `isSequentialTargetingPreview` guards.
 */
export function reemitSuppressedTerminalOutcome(session: BattleSession, engine: GameEngine): void {
    const outcome = engine.state.levelEventManager.getTerminalOutcome();
    if (!outcome) {
        return;
    }
    if (outcome.kind === 'victory') {
        session.config.onVictory?.(
            outcome.missionResult,
            matchHungerLossFor(engine),
            victorySnapshotFor(engine),
        );
    } else {
        session.config.onDefeat?.();
    }
}

/** Objective rows and the local player's HP at match end, for the victory popover. */
export function victorySnapshotFor(engine: GameEngine): VictorySnapshot {
    const unit = findPlayerUnitForMatchHunger(
        engine.units,
        engine.localPlayerId,
        engine.getLocalPlayerUnit(),
    );
    // Required rows as listed; every optional objective (listed or not) with whether it was done.
    const required = engine.getBattleObjectiveRows().filter((r) => !r.optional);
    return {
        objectives: [...required, ...engine.getOptionalObjectiveRows()],
        playerHp: unit ? { hp: unit.hp, maxHp: unit.maxHp } : null,
    };
}

/** Positive Hunger lost by the local player this match (see `computeMatchHungerLoss`). */
export function matchHungerLossFor(engine: GameEngine): number {
    const unit = findPlayerUnitForMatchHunger(
        engine.units,
        engine.localPlayerId,
        engine.getLocalPlayerUnit(),
    );
    return unit ? computeMatchHungerLoss(unit) : 0;
}
