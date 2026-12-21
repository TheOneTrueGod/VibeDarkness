import React from 'react';
import type { RefObject } from 'react';
import type { AbilityStatic } from '../../../abilities/Ability';
import type { BattleSession } from '../../../game/BattleSession';
import type { GameEngine } from '../../../game/GameEngine';
import type { BattleOrder, OrderWaiter } from '../../../game/types';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { getItsSwapBlockReason } from '../../../game/interaction/itsSwap';
import { isItsPreviewAtPausePlane } from '../../../game/interaction/itsUndoRules';
import { isAtFinalMovePause } from '../../../game/interaction/finalMovePause';
import { ONLY_UNDO_AT_START } from '../../../game/gameConstants';
import {
    getConditionalCancelDecisionCast,
    isAtFollowUpPreview,
    isAtMissingPickDecision,
    isEndComboEnabled,
} from '../../../game/interaction/isITSPreviewComplete';
import { getRewindTargetUnit } from '../../../game/interaction/itsHandView';
import { useAutoEndTurn } from '../../components/useAutoEndTurn';
import { isComboWindowCast } from '../../components/comboMeterCount';
import { isLockMoveOnlyRelease } from '../../../game/activeFrameLock/lockPresentation';
import { MOVE_PAUSE_PLAQUE_LABEL } from '../../components/battleUiSlots/MovePauseCardsOverlay';
import { comboChainAfter } from '../../../abilities/comboCancel/comboFollowUpStatus';
import { getCurrentCastAbilityId } from '../../components/battleUiSlots/abilityHandCardFlags';
import CornerSlotPlayerStats from '../../components/battleUiSlots/CornerSlotPlayerStats';
import RowSlotAbilities from '../../components/battleUiSlots/RowSlotAbilities';
import type { HudEffectCanvasHandle } from '../../components/HudEffectCanvas';
import type { TurnIndicatorEndComboAction, TurnIndicatorPassAction, TurnIndicatorSideControls } from '../../components/TurnIndicator';
import type { BattleNoticeActions } from '../../components/battleNotices';
import type { TurnPromptLayers } from '../../components/turnPrompt/turnPromptStyles';

interface BattleAbilityBarProps {
    sessionRef: RefObject<BattleSession | null>;
    hudEffectCanvasRef: RefObject<HudEffectCanvasHandle | null>;
    /** Null before the battle session/engine finishes initializing; slots render empty until then. */
    engine: GameEngine | null;
    myAbilityIds: string[];
    activeLocalWaiter: OrderWaiter | null;
    canUseOrderUi: boolean;
    interactiveTargetingState: 'inactive' | 'playing' | 'paused' | 'done';
    /** The rewind overlay is visible (a rewind is crossfading); swaps are blocked meanwhile. */
    isRewindCrossfade?: boolean;
    roundNumber: number;
    roundProgress: number;
    isPaused: boolean;
    selectedCardIndex: number | null;
    nonconfirmedOrder: BattleOrder | null;
    abilityModeByAbilityId: Record<string, string>;
    handleSetAbilityMode: (abilityId: string, mode: string) => void;
    setHoveredAbility: (ability: AbilityStatic | null) => void;
    /**
     * Renders the turn indicator plaque (and ITS playahead controls), pinned to the top of the
     * ability row. Receives the plaque's round pill and Pass action (which mirrors the Wait button).
     */
    renderTurnIndicator?: (sideControls: TurnIndicatorSideControls) => React.ReactNode;
    /** The idle turn prompt's per-card layer (Card Ripple), passed to the hand. */
    turnPromptLayers?: Pick<TurnPromptLayers, 'cardClassName' | 'cardStyle'>;
}

interface BattleAbilityBarSlots {
    bottomLeftCorner: React.ReactNode;
    bottomRow: React.ReactNode;
}

/** Computes the bottom-band slot content (player stats / ability hand). */
export function useBattleAbilityBarSlots({
    sessionRef,
    hudEffectCanvasRef,
    engine,
    myAbilityIds,
    activeLocalWaiter,
    canUseOrderUi,
    interactiveTargetingState,
    isRewindCrossfade = false,
    roundNumber,
    roundProgress,
    isPaused,
    selectedCardIndex,
    nonconfirmedOrder,
    abilityModeByAbilityId,
    handleSetAbilityMode,
    setHoveredAbility,
    renderTurnIndicator,
    turnPromptLayers,
}: BattleAbilityBarProps): BattleAbilityBarSlots {
    const autoEndTurn = useAutoEndTurn();

    if (!engine) {
        return { bottomLeftCorner: null, bottomRow: null };
    }

    const its = sessionRef.current?.interactiveTargeting;
    // Same resolver as PlayerInteractionManager.handleWait, so Pass is only enabled when it will act.
    const pausedAbility = activeLocalWaiter != null
        ? getConditionalCancelDecisionCast(
              engine,
              activeLocalWaiter.unitId,
              its ?? { isActive: false, previewOrderQueued: false },
          )
        : undefined;
    const forceItsCommitAtCombo = its?.shouldForceItsCommitAtComboWindow() === true;
    const conditionalCancelContext = pausedAbility != null && !forceItsCommitAtCombo
        ? { activeAbilityId: pausedAbility.abilityId, abilityTagFilter: pausedAbility.conditionalCancelTagFilter }
        : undefined;

    const playerUnit =
        (activeLocalWaiter != null
            ? engine.getUnit(activeLocalWaiter.unitId) ?? engine.getLocalPlayerUnit()
            : engine.getLocalPlayerUnit()) ?? null;
    // While a click would rewind the preview, cards judge uses and costs at the rewind target (ITS mark).
    const rewindUnit = getRewindTargetUnit(engine, its, playerUnit);
    const rewindContext = rewindUnit
        ? { unit: rewindUnit, abilityName: (its?.abilityId ? getAbility(its.abilityId)?.name : null) ?? 'this ability' }
        : null;
    const isItsPreviewActive = interactiveTargetingState !== 'inactive';
    const isConditionalCancelPause = conditionalCancelContext != null;
    // Missing-pick pause (or its ITS resume preview): ability cards stay locked, but Pass is enabled and
    // fizzles the cast. The pick itself is made on the canvas through ITS resume mode.
    const atMissingPickDecision =
        canUseOrderUi
        && ((activeLocalWaiter != null && isAtMissingPickDecision(engine, activeLocalWaiter.unitId))
            || sessionRef.current?.interactiveTargeting.isResumeMode === true);
    const isMyTurn =
        canUseOrderUi && !atMissingPickDecision && (!isItsPreviewActive || isConditionalCancelPause);
    // Ended-early preview at its stop point (Done): Pass commits that timeline. It only waits here when
    // Undo is allowed; otherwise it already auto-committed (shouldAutoCommitItsPreview).
    const atEndedEarlyDone =
        interactiveTargetingState === 'done'
        && sessionRef.current?.interactiveTargeting.getPreviewCastEndedEarly(engine) != null;
    // Mid-preview card click = swap (rewind to the mark, start that card's preview). Same predicate
    // PlayerInteractionManager.swapItsPreviewAbility gates on; per target ability (same ability = blocked).
    // Uses and costs are not checked here: the card's disabled reason judges them at the rewind target.
    const canSwapToAbility = (ability: AbilityStatic): boolean => {
        if (!its?.isActive || !canUseOrderUi || atMissingPickDecision || isMyTurn) return false;
        if (ability.actionChannel === 'special') return false;
        return getItsSwapBlockReason({
            itsActive: its.isActive,
            itsAbilityId: its.abilityId ?? null,
            targetAbilityId: ability.id,
            isResumeMode: its.isResumeMode,
            atEndedEarlyDone,
            isRewindCrossfade,
            onlyUndoAtStart: ONLY_UNDO_AT_START,
            hasCollectedTargets: Object.keys(its.collectedTargets ?? {}).length > 0,
            atPausePlane: isItsPreviewAtPausePlane(engine, its),
            atFinalMovePause: isAtFinalMovePause(engine),
        }) == null;
    };
    // Pass during a follow-up preview rewinds and continues the paused cast (same resolver as handleWait;
    // decision, missing-pick and ended-early rules keep precedence).
    const atFollowUpPreview =
        canUseOrderUi
        && !isConditionalCancelPause
        && !atMissingPickDecision
        && !atEndedEarlyDone
        && its != null
        && isAtFollowUpPreview(its);
    // ITS final-move pause ("Pause for final move" option): Pass reads Move and lets the preview play on,
    // keeping any move right-clicked there. Same check as PlayerInteractionManager.handleWait.
    const atFinalMove = canUseOrderUi && its?.isAtFinalMovePause(engine) === true;
    // Active Frame Time Lock release that offers no Combo: only a move or Wait. It reads as the move pause
    // plane (plaque, Pass label, hand prompt); its Pass keeps the ordinary decision handler.
    const atLockMovePause = canUseOrderUi && isConditionalCancelPause && isLockMoveOnlyRelease(pausedAbility);
    const atMovePausePlane = atFinalMove || atLockMovePause;
    const passEnabled = isMyTurn || atMissingPickDecision || atEndedEarlyDone || atFollowUpPreview || atFinalMove;
    const onWait = nonconfirmedOrder && !autoEndTurn && !atEndedEarlyDone && !atFinalMove
        ? () => sessionRef.current?.getInteractionManager()?.handleEndTurn()
        : () => sessionRef.current?.getInteractionManager()?.handleWait();
    const waitDisabledReason =
        isItsPreviewActive && !conditionalCancelContext && !atMissingPickDecision && !atFollowUpPreview
            ? 'its_preview_active'
            : null;
    // Reaction pause: the local unit has `reactionPending` (set by the engine at the reaction frame).
    const isReactionPause = activeLocalWaiter != null && playerUnit?.reactionPending != null;
    const passAction: TurnIndicatorPassAction = {
        onPass: onWait,
        disabled: !passEnabled,
        ...(atMovePausePlane ? { label: 'Move' } : {}),
        title: atMovePausePlane
            ? 'Move: right-click to queue a move, then continue (Space)'
            : isReactionPause
            ? 'Pass: let it land (free) (Space)'
            : atEndedEarlyDone
            ? 'Pass: commit this timeline (Space)'
            : atMissingPickDecision
            ? 'Pass: skip the pick (the ability fizzles)'
            : atFollowUpPreview
            ? 'Pass: stop the combo (Space)'
            : !isMyTurn
              ? waitDisabledReason === 'its_preview_active'
                  ? 'Pass unavailable during targeting preview (Undo to cancel)'
                  : 'Not your turn'
              : conditionalCancelContext
                ? 'Pass: continue current ability (Space)'
                : nonconfirmedOrder && !autoEndTurn
                  ? 'Pass: end turn (Space)'
                  : 'Pass: wait (Space)',
    };
    // End Combo: at the combo decision, or in the follow-up preview started on it (a self-following Combo grant
    // auto-starts that preview on the pause plane). Always the Pass handler (not End Turn), so a half-built
    // follow-up is dropped rather than confirmed.
    const endComboEnabled = isEndComboEnabled({
        canUseOrderUi,
        atConditionalCancelDecision: isConditionalCancelPause && !atLockMovePause,
        atFollowUpPreview,
    });
    const endComboAction: TurnIndicatorEndComboAction = {
        onEndCombo: () => sessionRef.current?.getInteractionManager()?.handleWait(),
        disabled: !endComboEnabled,
        title: endComboEnabled
            ? 'End Combo: finish the current ability and stop chaining (Space)'
            : 'End Combo is available at a combo pause',
    };
    // Continue on an ended-early notice (Interrupted, Fizzled, Defeated): Pass at the Done stop commits that timeline.
    const continueEnabled = canUseOrderUi && atEndedEarlyDone;
    const noticeActions: BattleNoticeActions = {
        continue: {
            onClick: () => sessionRef.current?.getInteractionManager()?.handleWait(),
            disabled: !continueEnabled,
            title: continueEnabled ? 'Continue: commit this timeline (Space)' : 'Nothing to continue',
        },
        // Held defeat (Undo could still rewind it): accepting commits the timeline and opens the defeat screen.
        accept_fate: {
            onClick: () => sessionRef.current?.acceptHeldTerminalOutcome(),
            disabled: its?.isCommitInFlight === true || sessionRef.current?.isPreviewTerminalOutcomeHeld() !== true,
            title: 'Accept your fate: go on to the defeat screen (Undo to rewind instead)',
        },
    };
    // Combo pause plane: the plaque names the decision the game is waiting on (a lock release offering a Combo
    // reads the same); the move pause plane reads Choose Move.
    const atComboPause = canUseOrderUi && isConditionalCancelPause && isComboWindowCast(pausedAbility);
    const sideControls: TurnIndicatorSideControls = {
        passAction,
        roundInfo: { roundNumber, progress: roundProgress, isPaused },
        endComboAction,
        noticeActions,
        pauseLabel: atLockMovePause
            ? MOVE_PAUSE_PLAQUE_LABEL
            : atComboPause
              ? { text: 'Combo', title: 'Combo: pick a Combo ability to chain, or End Combo to finish (Space)' }
              : null,
    };
    const currentCastAbilityId = canUseOrderUi
        ? getCurrentCastAbilityId({
              pausedCastAbilityId: pausedAbility?.abilityId,
              itsAbilityId: its?.isActive ? its.abilityId : null,
          })
        : null;

    return {
        bottomLeftCorner: (
            <CornerSlotPlayerStats
                unit={playerUnit}
                gameTime={engine.gameTime}
                roundNumber={engine.roundNumber}
            />
        ),
        bottomRow: (
            <RowSlotAbilities
                abilityIds={myAbilityIds}
                playerUnit={playerUnit}
                rewindContext={rewindContext}
                isMyTurn={isMyTurn}
                roundNumber={roundNumber}
                selectedCardIndex={selectedCardIndex}
                specialActionAbilityId={nonconfirmedOrder?.specialAction?.abilityId ?? null}
                onSelectCard={(cardIndex, ability) =>
                    sessionRef.current?.getInteractionManager()?.activateAbilityTargeting(cardIndex, ability)
                }
                gameState={engine}
                allUnits={engine.units}
                conditionalCancelContext={conditionalCancelContext}
                abilityModeByAbilityId={abilityModeByAbilityId}
                onSetAbilityMode={handleSetAbilityMode}
                onRegisterCardTarget={(key, pageX, pageY) => {
                    hudEffectCanvasRef.current?.registerHudFlightTarget(key, pageX, pageY);
                }}
                onHoverAbility={setHoveredAbility}
                turnIndicator={renderTurnIndicator?.(sideControls)}
                itsPreviewPhase={interactiveTargetingState}
                canSwapToAbility={canSwapToAbility}
                itsAbilityId={its?.isActive ? (its.abilityId ?? null) : null}
                itsAtParallelPause={engine.waitingForOrders != null}
                currentCastAbilityId={currentCastAbilityId}
                isReactionPause={isReactionPause}
                comboPauseChainIds={atComboPause && pausedAbility ? comboChainAfter(pausedAbility) : null}
                atFinalMovePause={atMovePausePlane}
                turnPromptLayers={turnPromptLayers}
            />
        ),
    };
}
