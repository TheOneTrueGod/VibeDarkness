/**
 * RowSlotAbilities - the Bottom Row slot's content: the player's ability-card hand.
 * Extracted from the old AbilityBar's center column. Cards wrap into up to two rows sized to
 * the slot's width; if a hand still overflows the fixed row height, it scrolls rather than clip.
 */
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { getAbility } from '../../../abilities/AbilityRegistry';
import {
    getAvailableModes,
    getModeUnavailableReason,
    resolveSlotMode,
    resolveModeAbilityId,
} from '../../../abilities/resolveAbilityMode';
import type { AbilityStatic } from '../../../abilities/Ability';
import type { Unit, UnitAbilityRuntimeState } from '../../../game/units/Unit';
import { getAbilityDisabledReason, getDisabledReasonDisplay } from '../abilityDisabledReason';
import AbilitySlot from '../AbilitySlot';
import MovePauseCardsOverlay from './MovePauseCardsOverlay';
import type { TurnPromptLayers } from '../turnPrompt/turnPromptStyles';
import { battleAbilityCardTestId } from '../../../../../testing/testIds';
import AbilityTooltip from '../AbilityTooltip';
import { getAbilityUseConfig, type RecoveryChargeType } from '../../../abilities/abilityUses';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { simplifiedAbilityTimelineFor } from '../../../abilities/simplifiedAbilityTimeline';
import { getAbilityReach } from '../../../abilities/abilityReach';
import { comboFollowUpStatus } from '../../../abilities/comboCancel/comboFollowUpStatus';
import { asCastPriorityEngine } from '../../../abilities/abilitySourceUnits';
import { recoveryGlossaryEntries } from '../recoveryChargeDefinitions';
import { getAbilityBarLayoutKey, splitAbilityRows } from '../../../abilities/abilityBarLayout';
import { abilityCardHudAnchorId, registerHudAnchor, unregisterHudAnchor, useHudAnchorRef } from '../hudAnchors';
import {
    ABILITY_CARD_LIFT_PADDING_Y_PX,
    BATTLE_BOTTOM_ROW_PADDING_Y_PX,
    TURN_INDICATOR_GAP_Y_PX,
} from './battleBottomBarLayout';
import { abilityHandCardFlags, isCardForAbility, isModeStripInteractive, type ItsHandPreviewPhase } from './abilityHandCardFlags';

const RECOVERY_CHARGE_TYPES: RecoveryChargeType[] = ['staminaCharge', 'lightCharge', 'energyCharge', 'roundCharge'];

/** Reflex cost badge on each card during a reaction pause. */
const REACTION_CARD_COST_LABEL = '1 Reflex';
/** Banner line during a reaction pause. */
const REACTION_BANNER_TEXT = 'Spend 1 Reflex to act now, or pass for free.';

/** Horizontal gutter to subtract from the measured width (matches the slot's own px-3 padding). */
const ABILITY_ROW_GUTTER_X_PX = 24;

/** True when the primary input is not mouse-like (e.g. touch-first). Avoids maxTouchPoints on hybrid desktops. */
function getUsesMobileCardLayout(): boolean {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

interface PulseParticle {
    id: string;
    startMs: number;
    durationMs: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    controlX: number;
    controlY: number;
    staggerMs: number;
    sizeFrom: number;
    sizeTo: number;
    alphaMode: 'fade' | 'rise';
}

interface RowSlotAbilitiesProps {
    abilityIds: string[];
    /** The player's unit (for resource checks). */
    playerUnit: Unit | null;
    /** Whether it's this player's turn to act. */
    isMyTurn: boolean;
    roundNumber: number;
    /** Currently selected card index (in the hand), or null. */
    selectedCardIndex: number | null;
    /** Ability id of the committed special on the nonconfirmed order, if any. */
    specialActionAbilityId?: string | null;
    /** Called when a card is selected. */
    onSelectCard: (handIndex: number, ability: AbilityStatic) => void;
    /** Current game state for dynamic descriptions. */
    gameState?: unknown;
    /** All battle units (for pet-sourced ability availability). */
    allUnits?: readonly Unit[];
    /** Register a card's page-center position per charge type (key = 'card:<chargeType>:<abilityId>'). */
    onRegisterCardTarget?: (key: string, pageX: number, pageY: number) => void;
    /**
     * When set, this pause is a mid-ability conditional cancel: only abilities matching
     * all tags are selectable (including the in-progress cast — click to cancel and retarget).
     */
    conditionalCancelContext?: {
        activeAbilityId: string;
        abilityTagFilter?: readonly string[];
    };
    /** Per-ability committed cast mode (BattlePhase-owned, persists for the battle). */
    abilityModeByAbilityId?: Record<string, string>;
    onSetAbilityMode?: (abilityId: string, mode: string) => void;
    /** Called with the hovered card's ability, or null on unhover — only fires while the card is selectable. */
    onHoverAbility?: (ability: AbilityStatic | null) => void;
    /** The turn indicator plaque (and ITS playahead controls); pinned to the top of this slot. */
    turnIndicator?: React.ReactNode;
    /**
     * Local ITS preview phase. `playing` greens the cast's card; `paused` / `done` (a pause plane)
     * return that card to ordinary chrome.
     */
    itsPreviewPhase?: ItsHandPreviewPhase;
    /**
     * While an ITS preview runs (`isMyTurn` false), true when clicking this card swaps to it
     * (rewinds to the preview's mark). Such cards are clickable, titled "Switch to <name> (rewinds)".
     */
    canSwapToAbility?: (ability: AbilityStatic) => boolean;
    /**
     * Set while a card click would rewind an ITS preview: uses and costs are judged at the rewind target
     * (`getAbilityDisabledReason` `rewind`), so a card the rewind makes unusable shows `unusable_at_rewind`.
     */
    rewindContext?: { unit: Unit; abilityName: string } | null;
    /** Ability id of the local ITS cast while a preview run is active. */
    itsAbilityId?: string | null;
    /** Preview is frozen on a parallel-order pause while the poll still says `playing`. */
    itsAtParallelPause?: boolean;
    /**
     * The ability the local player is in the middle of using (ITS cast, or a cast at a Combo pause).
     * Its card stays yellow-selected until another card is selected (see `abilityHandCardFlags`).
     */
    currentCastAbilityId?: string | null;
    /**
     * True while the local unit is at a reaction pause (`reactionPending`): the bar shows a Reaction
     * banner and the Reflex cost on each card. Pass is free (labelled by the turn indicator).
     */
    isReactionPause?: boolean;
    /**
     * Set at a combo pause plane: the chain a follow-up would join (the paused cast's earlier links, then the
     * paused cast). Each usable card then shows whether it continues the combo or finishes it.
     */
    comboPauseChainIds?: readonly string[] | null;
    /**
     * True at the ITS final-move pause: the cards are locked, and a prompt over them says to pick a movement
     * target and end the turn (`MovePauseCardsOverlay`).
     */
    atFinalMovePause?: boolean;
    /** The idle turn prompt's per-card layer (e.g. Card Ripple), from `BATTLE_TURN_PROMPT_LADDER`. */
    turnPromptLayers?: Pick<TurnPromptLayers, 'cardClassName' | 'cardStyle'>;
}

export default function RowSlotAbilities({
    abilityIds,
    playerUnit,
    isMyTurn,
    roundNumber,
    selectedCardIndex,
    specialActionAbilityId = null,
    onSelectCard,
    gameState,
    allUnits = [],
    onRegisterCardTarget,
    conditionalCancelContext,
    abilityModeByAbilityId = {},
    onSetAbilityMode,
    onHoverAbility,
    turnIndicator,
    atFinalMovePause = false,
    turnPromptLayers,
    itsPreviewPhase = 'inactive',
    canSwapToAbility,
    rewindContext = null,
    itsAbilityId = null,
    itsAtParallelPause = false,
    currentCastAbilityId = null,
    isReactionPause = false,
    comboPauseChainIds = null,
}: RowSlotAbilitiesProps) {
    // The Reactions tutorial points at the whole ability bar.
    const abilityBarAnchorRef = useHudAnchorRef('abilityBar');
    // Busy / free pets for `requireFree` cards (the engine is passed as `gameState`).
    const priorityEngine = asCastPriorityEngine(gameState);
    const [mobileDescIndex, setMobileDescIndex] = useState<number | null>(null);
    const [isMobile, setIsMobile] = useState(getUsesMobileCardLayout);
    const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
    const [animationNow, setAnimationNow] = useState<number>(() => performance.now());
    const [pulseParticles, setPulseParticles] = useState<PulseParticle[]>([]);
    const containerRef = React.useRef<HTMLDivElement | null>(null);
    const cardRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
    const recoveryPillRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
    const prevRoundRef = React.useRef<number>(roundNumber);
    const prevRuntimeRef = React.useRef<
        Record<string, { currentUses: number; charges: Partial<Record<RecoveryChargeType, number>> }>
    >({});

    useEffect(() => {
        const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
        const sync = () => setIsMobile(!mq.matches);
        sync();
        mq.addEventListener('change', sync);
        return () => mq.removeEventListener('change', sync);
    }, []);

    // Prefer live unit.abilities order so swap-network replacements keep the same bar slot.
    const layoutKey = getAbilityBarLayoutKey(playerUnit, abilityIds);

    const visibleAbilityIds = useMemo(
        () => {
            const ordered = playerUnit?.abilities ?? abilityIds;
            return ordered.filter(id => {
                const runtime = playerUnit?.abilityRuntime[id];
                return !runtime || runtime.active !== false;
            });
        },
        // layoutKey tracks in-place swap-network mutations that keep the same unit reference.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [layoutKey],
    );

    const handCards = useMemo(() => {
        return visibleAbilityIds
            .map((abilityId) => {
                const slotAbility = getAbility(abilityId);
                if (!slotAbility || !playerUnit) return null;
                // A mode toggle can swap the slot to another ability (Charged Rock and Throw Rock).
                // A mode picked on the strip is shown even when it can't be cast; with no pick the slot
                // follows the default mode, or its fallback while the default can't be cast.
                const slotMode = slotAbility.abilityModes ? abilityModeByAbilityId[abilityId] : undefined;
                const effectiveMode = slotAbility.abilityModes
                    ? resolveSlotMode(playerUnit, slotAbility, slotMode)
                    : undefined;
                const shownId = resolveModeAbilityId(slotAbility, effectiveMode);
                const ability = getAbility(shownId) ?? slotAbility;
                const runtime = (playerUnit.abilityRuntime[ability.id] ?? playerUnit.abilityRuntime[abilityId]) as
                    UnitAbilityRuntimeState | undefined;
                if (!runtime) return null;
                return {
                    abilityId: ability.id,
                    slotAbilityId: abilityId,
                    slotAbility,
                    slotMode,
                    effectiveMode,
                    ability,
                    runtime,
                };
            })
            .filter((entry): entry is {
                abilityId: string;
                slotAbilityId: string;
                slotAbility: AbilityStatic;
                slotMode: string | undefined;
                effectiveMode: string | undefined;
                ability: AbilityStatic;
                runtime: UnitAbilityRuntimeState;
            } => Boolean(entry));
    }, [visibleAbilityIds, playerUnit, abilityModeByAbilityId]);

    const [firstRowCount, setFirstRowCount] = useState(() => handCards.length);

    useEffect(() => {
        const el = containerRef.current;
        const contentWidth = Math.max(0, (el?.clientWidth ?? 0) - ABILITY_ROW_GUTTER_X_PX);
        setFirstRowCount(splitAbilityRows(handCards.length, contentWidth));
    }, [handCards.length]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const update = () => {
            const contentWidth = Math.max(0, el.clientWidth - ABILITY_ROW_GUTTER_X_PX);
            setFirstRowCount(splitAbilityRows(handCards.length, contentWidth));
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [handCards.length]);

    const firstRowCards = handCards.slice(0, firstRowCount);
    const secondRowCards = handCards.slice(firstRowCount);
    const hasSecondAbilityRow = secondRowCards.length > 0;

    const runtimeSnapshot = useMemo<
        Record<string, { currentUses: number; charges: Partial<Record<RecoveryChargeType, number>> }>
    >(
        () =>
            Object.fromEntries(
                handCards.map((c) => [
                    c.abilityId,
                    {
                        currentUses: c.runtime.currentUses,
                        charges: { ...c.runtime.recoveryChargesByType },
                    },
                ]),
            ),
        [handCards],
    );

    useEffect(() => {
        if (hoveredCardId && !handCards.some((card) => card.abilityId === hoveredCardId)) {
            setHoveredCardId(null);
        }
    }, [handCards, hoveredCardId]);

    // Only surface the hovered ability to the parent (for the timeline preview) while the card
    // is actually selectable — same rules that gate clicking it.
    useEffect(() => {
        if (!onHoverAbility) return;
        const card = hoveredCardId ? handCards.find((c) => c.abilityId === hoveredCardId) : null;
        if (!card || !playerUnit) {
            onHoverAbility(null);
            return;
        }
        const disabledReason = getAbilityDisabledReason({
            playerUnit,
            ability: card.ability,
            abilityId: card.abilityId,
            currentUses: card.runtime.currentUses,
            isMyTurn: isMyTurn || canSwapToAbility?.(card.ability) === true,
            allUnits,
            engine: priorityEngine,
            conditionalCancelContext,
            rewind: rewindContext,
        });
        onHoverAbility(disabledReason == null ? card.ability : null);
    }, [hoveredCardId, handCards, playerUnit, isMyTurn, canSwapToAbility, rewindContext, allUnits, priorityEngine, conditionalCancelContext, onHoverAbility]);

    // Register card top-center page positions as HUD flight targets, keyed by charge type so
    // particles only fly to cards that actually recover that resource.
    useEffect(() => {
        if (!onRegisterCardTarget) return;
        for (const card of handCards) {
            const el = cardRefs.current[card.abilityId];
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top;
            const chargeTypes = [...new Set(
                getAbilityUseConfig(card.abilityId).recoveries.map(r => r.chargeType),
            )];
            for (const chargeType of chargeTypes) {
                onRegisterCardTarget(`card:${chargeType}:${card.abilityId}`, cx, cy);
            }
        }
    }, [handCards, onRegisterCardTarget]);

    // Same-round mid-round recovery: particles from radius around pill → pill center.
    useEffect(() => {
        const prevRound = prevRoundRef.current;
        const prev = prevRuntimeRef.current;
        const gained = handCards
            .filter((card) => {
                const old = prev[card.abilityId];
                if (!old) return false;
                const nowUses = card.runtime.currentUses;
                if (nowUses > old.currentUses) return true;
                return RECOVERY_CHARGE_TYPES.some(
                    (k) => (card.runtime.recoveryChargesByType[k] ?? 0) > (old.charges[k] ?? 0),
                );
            })
            .map((c) => c.abilityId);

        if (gained.length > 0 && roundNumber === prevRound) {
            const containerEl = containerRef.current;
            if (containerEl) {
                const containerRect = containerEl.getBoundingClientRect();
                const start = performance.now();
                const particles = gained.flatMap((abilityId, idx) => {
                    const pillEl = recoveryPillRefs.current[abilityId];
                    if (!pillEl) return [];
                    const pillRect = pillEl.getBoundingClientRect();
                    const targetX = pillRect.left + pillRect.width / 2 - containerRect.left;
                    const targetY = pillRect.top + pillRect.height / 2 - containerRect.top;
                    return Array.from({ length: 6 }, (_, i) => {
                        const angle = Math.random() * Math.PI * 2;
                        const radius = 45 + Math.random() * 10;
                        const fromX = targetX + Math.cos(angle) * radius;
                        const fromY = targetY + Math.sin(angle) * radius;
                        const midX = (fromX + targetX) / 2;
                        const midY = (fromY + targetY) / 2;
                        return {
                            id: `pill-${abilityId}-${idx}-${i}-${start}`,
                            startMs: start,
                            durationMs: 520,
                            fromX,
                            fromY,
                            toX: targetX,
                            toY: targetY,
                            controlX: midX + (Math.random() - 0.5) * 10,
                            controlY: midY + (Math.random() - 0.5) * 10,
                            staggerMs: i * 28,
                            sizeFrom: 5.5,
                            sizeTo: 2,
                            alphaMode: 'rise' as const,
                        };
                    });
                });
                setPulseParticles((prevParticles) => [...prevParticles, ...particles]);
            }
        }
        prevRoundRef.current = roundNumber;
        prevRuntimeRef.current = runtimeSnapshot;
    }, [roundNumber, handCards, runtimeSnapshot]);

    useEffect(() => {
        if (pulseParticles.length === 0) return;
        let raf = 0;
        const tick = () => {
            const now = performance.now();
            setAnimationNow(now);
            setPulseParticles((prev) =>
                prev.filter((p) => now - p.startMs - p.staggerMs <= p.durationMs),
            );
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [pulseParticles.length]);

    const handleSelectCard = useCallback(
        (handIndex: number) => {
            const card = handCards[handIndex];
            if (!card) return;
            onSelectCard(handIndex, card.ability);
            setMobileDescIndex(null);
        },
        [handCards, onSelectCard],
    );

    const handleMobileDescToggle = useCallback(
        (index: number) => {
            setMobileDescIndex((prev) => (prev === index ? null : index));
        },
        [],
    );

    const handleMobileDescDismiss = useCallback(() => {
        setMobileDescIndex(null);
    }, []);

    const mobileDescAbility = useMemo(() => {
        if (mobileDescIndex === null) return null;
        const card = handCards[mobileDescIndex];
        if (!card) return null;
        return card.ability;
    }, [mobileDescIndex, handCards]);
    const mobileDescUseConfig = mobileDescAbility ? getAbilityUseConfig(mobileDescAbility.id) : null;

    const renderHandCard = (card: (typeof handCards)[number], index: number) => {
        if (!playerUnit) return null;
        // A swappable card is clickable mid-preview; affordability / uses still grey it out.
        const isSwapTarget = !isMyTurn && canSwapToAbility?.(card.ability) === true;
        const disabledReason = getAbilityDisabledReason({
            playerUnit,
            ability: card.ability,
            abilityId: card.abilityId,
            currentUses: card.runtime.currentUses,
            isMyTurn: isMyTurn || isSwapTarget,
            allUnits,
            engine: priorityEngine,
            conditionalCancelContext,
            rewind: rewindContext,
            isTargetingThisAbility: isCardForAbility(
                { cardAbilityId: card.abilityId, slotAbilityId: card.slotAbilityId },
                itsAbilityId,
            ),
        });
        const comboLink = comboPauseChainIds && disabledReason == null
            ? comboFollowUpStatus(card.abilityId, card.ability, playerUnit.abilityModifiers[card.abilityId], comboPauseChainIds)
            : null;
        const isHovered = hoveredCardId === card.abilityId;
        const activeAbilityIds = playerUnit.activeAbilities.map((a) => a.abilityId);
        const activeHandIndex = handCards.findIndex((c) => activeAbilityIds.includes(c.abilityId));
        const { isSelected, isActive } = abilityHandCardFlags({
            handIndex: index,
            selectedCardIndex,
            specialActionAbilityId,
            cardAbilityId: card.abilityId,
            slotAbilityId: card.slotAbilityId,
            activeHandIndex,
            isMyTurn,
            itsPreviewPhase,
            itsAbilityId,
            atParallelPause: itsAtParallelPause,
            currentCastAbilityId,
        });
        // Mode config lives on the slot's own ability (it stays put while the shown ability swaps).
        const abilityModes = card.slotAbility.abilityModes;
        const availableModes = getAvailableModes(playerUnit, card.slotAbility);
        // The strip highlights the mode the card is showing (the pick, or the default / its fallback).
        const currentAbilityMode = card.effectiveMode;
        // During an ITS preview (e.g. a Combo follow-up) a mode that shows a different ability is a swap:
        // clicking it rewinds to the mark and plays forward with that ability (same rule as clicking a card).
        const modeSwapTarget = (mode: string): AbilityStatic | null => {
            if (isMyTurn || !canSwapToAbility) return null;
            const target = getAbility(resolveModeAbilityId(card.slotAbility, mode));
            return target && target.id !== card.ability.id && canSwapToAbility(target) ? target : null;
        };
        const canSwapViaMode = availableModes.some((mode) => mode !== currentAbilityMode && modeSwapTarget(mode) != null);
        const modeUnavailableReasons: Record<string, string> = {};
        // Only cards with a fallback mode explain an unusable mode (in the segment tooltip).
        for (const mode of abilityModes?.fallbackMode !== undefined ? availableModes : []) {
            const reason = getModeUnavailableReason(playerUnit, card.slotAbility, mode);
            if (reason) modeUnavailableReasons[mode] = reason;
        }

        return (
            <div
                key={card.abilityId}
                className={[isReactionPause ? 'relative' : '', turnPromptLayers?.cardClassName ?? ''].join(' ').trim() || undefined}
                style={turnPromptLayers?.cardStyle?.(index)}
                ref={(el) => {
                    cardRefs.current[card.abilityId] = el;
                    // DOM anchor for screen overlays that point at this card (tutorials).
                    if (el) registerHudAnchor(abilityCardHudAnchorId(card.abilityId), el);
                    else unregisterHudAnchor(abilityCardHudAnchorId(card.abilityId));
                }}
                data-testid={battleAbilityCardTestId(card.abilityId)}
                title={isSwapTarget && disabledReason == null ? `Switch to ${card.ability.name} (rewinds)` : undefined}
                data-disabled-reason={
                    disabledReason
                        ? `${disabledReason.reason_id}: ${getDisabledReasonDisplay(disabledReason).title}`
                        : undefined
                }
            >
                <AbilitySlot
                    ability={card.ability}
                    runtime={card.runtime}
                    isSelected={isSelected}
                    isActive={isActive}
                    disabledReason={disabledReason}
                    rewindUses={rewindContext
                        // Same runtime lookup as the card itself (shown ability, then its slot).
                        ? ((rewindContext.unit.abilityRuntime[card.abilityId] ?? rewindContext.unit.abilityRuntime[card.slotAbilityId])?.currentUses ?? null)
                        : null}
                    onSelect={() => handleSelectCard(index)}
                    isHovered={isHovered}
                    onHoverChange={(hovered) => {
                        if (hovered) {
                            setHoveredCardId(card.abilityId);
                        } else {
                            setHoveredCardId((prev) => (prev === card.abilityId ? null : prev));
                        }
                    }}
                    isMobile={isMobile}
                    showMobileDescription={mobileDescIndex === index}
                    onMobileDescriptionToggle={() => handleMobileDescToggle(index)}
                    onMobileDescriptionDismiss={handleMobileDescDismiss}
                    gameState={gameState}
                    onPrimaryRecoveryPillRef={(el) => {
                        recoveryPillRefs.current[card.abilityId] = el;
                    }}
                    abilityModes={abilityModes}
                    currentAbilityMode={currentAbilityMode}
                    availableModes={availableModes}
                    modeUnavailableReasons={modeUnavailableReasons}
                    onSetAbilityMode={
                        abilityModes && onSetAbilityMode
                            ? (mode) => {
                                // Record the pick first: the swapped-in preview reads it for its order's mode.
                                onSetAbilityMode(card.slotAbilityId, mode);
                                const target = modeSwapTarget(mode);
                                if (target) onSelectCard(index, target);
                            }
                            : undefined
                    }
                    modeStripInteractive={isModeStripInteractive({ isMyTurn, isSwapTarget: isSwapTarget || canSwapViaMode })}
                    comboLink={comboLink}
                />
                {isReactionPause && (
                    <span
                        data-testid="reaction-reflex-cost"
                        className="pointer-events-none absolute -top-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-violet-200/70 bg-violet-950/90 px-1.5 text-[10px] font-semibold leading-4 text-violet-200"
                    >
                        {REACTION_CARD_COST_LABEL}
                    </span>
                )}
            </div>
        );
    };

    return (
        <div
            data-classname="RowSlotAbilities"
            className="flex h-full min-w-0 flex-col"
            style={{
                paddingTop: BATTLE_BOTTOM_ROW_PADDING_Y_PX,
                paddingBottom: BATTLE_BOTTOM_ROW_PADDING_Y_PX,
                gap: TURN_INDICATOR_GAP_Y_PX,
            }}
        >
            {turnIndicator}
            {isReactionPause && (
                <div
                    data-testid="reaction-banner"
                    className="mx-3 rounded-md border border-red-400/60 bg-red-950/70 px-3 py-1 text-center text-xs text-red-100"
                >
                    <span className="font-semibold uppercase tracking-wide text-red-200">Reaction</span>
                    <span className="ml-2">{REACTION_BANNER_TEXT}</span>
                </div>
            )}
            <div
                ref={(el) => {
                    containerRef.current = el;
                    abilityBarAnchorRef(el);
                }}
                className="relative grid min-h-0 flex-1 grid-rows-[auto_auto] content-start gap-y-2 overflow-y-hidden"
                style={{
                    paddingTop: ABILITY_CARD_LIFT_PADDING_Y_PX,
                    paddingBottom: ABILITY_CARD_LIFT_PADDING_Y_PX,
                }}
                onPointerLeave={() => setHoveredCardId(null)}
            >
                {pulseParticles.map((p) => {
                    const t = Math.max(0, Math.min(1, (animationNow - p.startMs - p.staggerMs) / p.durationMs));
                    const oneMinus = 1 - t;
                    const x = oneMinus * oneMinus * p.fromX + 2 * oneMinus * t * p.controlX + t * t * p.toX;
                    const y = oneMinus * oneMinus * p.fromY + 2 * oneMinus * t * p.controlY + t * t * p.toY;
                    const opacity = p.alphaMode === 'rise'
                        ? t
                        : (t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1);
                    const size = p.sizeFrom + (p.sizeTo - p.sizeFrom) * t;
                    return (
                        <div
                            key={p.id}
                            className="pointer-events-none absolute z-20 rounded-full bg-gray-300"
                            style={{
                                left: x - size / 2,
                                top: y - size / 2,
                                width: size,
                                height: size,
                                opacity: Math.max(0, Math.min(1, opacity)),
                            }}
                        />
                    );
                })}

                <div className="flex min-w-0 flex-wrap content-end justify-center gap-2">
                    {playerUnit ? (
                        firstRowCards.length > 0 ? (
                            firstRowCards.map((card, i) => renderHandCard(card, i))
                        ) : (
                            <p className="text-muted w-full py-4 text-center text-sm">No cards in hand</p>
                        )
                    ) : (
                        <p className="text-muted w-full py-4 text-center text-sm">No cards in hand</p>
                    )}
                </div>
                <div className="flex min-w-0 flex-wrap content-end justify-center gap-2">
                    {hasSecondAbilityRow &&
                        secondRowCards.map((card, i) => renderHandCard(card, firstRowCount + i))}
                </div>
                <MovePauseCardsOverlay visible={atFinalMovePause} />
            </div>

            {isMobile && mobileDescAbility && (
                <AbilityTooltip
                    title={mobileDescAbility.name}
                    lines={getAbilityTooltipLines(mobileDescAbility, gameState)}
                    flavorText={mobileDescAbility.flavorText}
                    timeline={simplifiedAbilityTimelineFor(mobileDescAbility, playerUnit ?? undefined, gameState)}
                    reach={getAbilityReach(mobileDescAbility, gameState, playerUnit ?? undefined)}
                    extraKeywordEntries={recoveryGlossaryEntries(
                        mobileDescUseConfig?.recoveries ?? [],
                        mobileDescUseConfig?.refillsEachRound ?? false,
                    )}
                    isMobileOverlay
                    onDismiss={handleMobileDescDismiss}
                />
            )}
        </div>
    );
}
