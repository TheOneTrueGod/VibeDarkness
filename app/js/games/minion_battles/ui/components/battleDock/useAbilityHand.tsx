/**
 * The local player's hand, apart from where its cards go: which cards there are and in what order, why each is
 * disabled, what selecting, hovering and tapping do, and the marks other systems find a card by (HUD anchors, flight
 * targets, test ids). The caller lays out {@link AbilityHand.renderCard}; a hand index always means the place in the
 * whole hand, however the caller splits it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { battleAbilityCardTestId } from '../../../../../testing/testIds';
import type { AbilityStatic } from '../../../abilities/Ability';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { getAbilityBarLayoutKey } from '../../../abilities/abilityBarLayout';
import { getAbilityReach } from '../../../abilities/abilityReach';
import { asCastPriorityEngine } from '../../../abilities/abilitySourceUnits';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { getAbilityUseConfig, type RecoveryChargeType } from '../../../abilities/abilityUses';
import { comboFollowUpStatus } from '../../../abilities/comboCancel/comboFollowUpStatus';
import {
    getAvailableModes,
    getModeUnavailableReason,
    resolveModeAbilityId,
    resolveSlotMode,
} from '../../../abilities/resolveAbilityMode';
import { simplifiedAbilityTimelineFor } from '../../../abilities/simplifiedAbilityTimeline';
import type { Unit, UnitAbilityRuntimeState } from '../../../game/units/Unit';
import { ResourceId } from '../../../resources/resourceIds';
import AbilitySlot, { type AbilitySlotSize, type GearSlotLook } from '../AbilitySlot';
import AbilityTooltip from '../AbilityTooltip';
import { getAbilityDisabledReason, getDisabledReasonDisplay } from '../abilityDisabledReason';
import { usesHandModeStrip } from '../abilitySlot/slotSizes';
import {
    abilityHandCardFlags,
    isCardForAbility,
    isModeStripInteractive,
    type ItsHandPreviewPhase,
} from '../battleUiSlots/abilityHandCardFlags';
import { abilityCardHudAnchorId, registerHudAnchor, unregisterHudAnchor } from '../hudAnchors';
import { ResourceIcon } from '../resources/ResourceIcon';
import type { TurnPromptLayers } from '../turnPrompt/turnPromptStyles';

export interface AbilityHandProps {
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
     * True while the local unit is at a reaction pause (`reactionPending`): each card shows its Reflex cost.
     * Pass is free (labelled by the turn indicator).
     */
    isReactionPause?: boolean;
    /**
     * Set at a combo pause plane: the chain a follow-up would join (the paused cast's earlier links, then the
     * paused cast). Each usable card then shows whether it continues the combo or finishes it.
     */
    comboPauseChainIds?: readonly string[] | null;
    /** The idle turn prompt's per-card layer (e.g. Card Ripple), from `BATTLE_TURN_PROMPT_LADDER`. */
    turnPromptLayers?: Pick<TurnPromptLayers, 'cardClassName' | 'cardStyle'>;
}

export interface AbilityHandCard {
    /** The ability on show: the slot's own, or the one its mode swaps in (Charged Rock and Throw Rock). */
    abilityId: string;
    ability: AbilityStatic;
    slotAbilityId: string;
    slotAbility: AbilityStatic;
    /** The mode the card is showing: the pick, or the default / its fallback. */
    effectiveMode: string | undefined;
    /** The slot draws a mode strip, which takes the place of a gear slot's name. */
    hasModeStrip: boolean;
    runtime: UnitAbilityRuntimeState;
}

/** How to draw one card. */
export interface HandCardLook {
    size?: AbilitySlotSize;
    /** For `size: 'gear'`. */
    gear?: GearSlotLook;
    /** Place along the bar as drawn, for the prompt that ripples across it. Default: the hand index. */
    place?: number;
    /** Key badge. */
    hotkeyLabel?: string;
}

export interface AbilityHand {
    cards: readonly AbilityHandCard[];
    renderCard: (handIndex: number, look?: HandCardLook) => React.ReactNode;
    /** Goes on the positioned element that holds every card and {@link recoveryParticles}. */
    areaRef: React.RefObject<HTMLDivElement | null>;
    /** For the area's `onPointerLeave`. */
    clearHover: () => void;
    recoveryParticles: React.ReactNode;
    /** The description a first tap opens on touch, else null. Fills the width at the foot of its positioned parent. */
    touchTooltip: React.ReactNode;
}

const RECOVERY_CHARGE_TYPES: RecoveryChargeType[] = ['lightCharge', 'energyCharge', 'commandCharge'];
const NO_UNITS: readonly Unit[] = [];
const NO_MODES: Record<string, string> = {};

const MOUSE_QUERY = '(hover: hover) and (pointer: fine)';

/** True when the primary input is not mouse-like (e.g. touch-first). Avoids maxTouchPoints on hybrid desktops. */
function usesTouchCards(): boolean {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia(MOUSE_QUERY).matches;
}

function useIsTouch(): boolean {
    const [isTouch, setIsTouch] = useState(usesTouchCards);
    useEffect(() => {
        const mq = window.matchMedia(MOUSE_QUERY);
        const sync = () => setIsTouch(!mq.matches);
        sync();
        mq.addEventListener('change', sync);
        return () => mq.removeEventListener('change', sync);
    }, []);
    return isTouch;
}

// ---- Recovery particles ----

interface PulseParticle {
    id: string;
    startMs: number;
    staggerMs: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    controlX: number;
    controlY: number;
}

const PARTICLES_PER_CARD = 6;
const PARTICLE_MS = 520;
const PARTICLE_STAGGER_MS = 28;
const PARTICLE_PX = { from: 5.5, to: 2 } as const;

type RuntimeSnapshot = Record<string, { currentUses: number; charges: Partial<Record<RecoveryChargeType, number>> }>;

function snapshotOf(cards: readonly AbilityHandCard[]): RuntimeSnapshot {
    return Object.fromEntries(
        cards.map((c) => [c.abilityId, { currentUses: c.runtime.currentUses, charges: { ...c.runtime.recoveryChargesByType } }]),
    );
}

/** Dots that gather on a card's recovery pill when it gains a use or a charge in the middle of a round. */
function useRecoveryParticles(
    cards: readonly AbilityHandCard[],
    roundNumber: number,
    areaRef: React.RefObject<HTMLDivElement | null>,
    pillRefs: React.RefObject<Record<string, HTMLDivElement | null>>,
): React.ReactNode {
    const [now, setNow] = useState(() => performance.now());
    const [particles, setParticles] = useState<PulseParticle[]>([]);
    const prevRoundRef = useRef(roundNumber);
    const prevRuntimeRef = useRef<RuntimeSnapshot>({});
    const snapshot = useMemo(() => snapshotOf(cards), [cards]);

    useEffect(() => {
        const prevRound = prevRoundRef.current;
        const prev = prevRuntimeRef.current;
        const gained = cards.filter((card) => {
            const old = prev[card.abilityId];
            if (!old) return false;
            if (card.runtime.currentUses > old.currentUses) return true;
            return RECOVERY_CHARGE_TYPES.some((k) => (card.runtime.recoveryChargesByType[k] ?? 0) > (old.charges[k] ?? 0));
        });

        const area = areaRef.current;
        if (gained.length > 0 && roundNumber === prevRound && area) {
            const areaRect = area.getBoundingClientRect();
            // The area may be drawn scaled: rects are px on screen, a particle's position is px inside it.
            const scale = areaRect.width / area.offsetWidth || 1;
            const startMs = performance.now();
            const added = gained.flatMap(({ abilityId }) => {
                const pillRect = pillRefs.current[abilityId]?.getBoundingClientRect();
                if (!pillRect) return [];
                const toX = (pillRect.left + pillRect.width / 2 - areaRect.left) / scale;
                const toY = (pillRect.top + pillRect.height / 2 - areaRect.top) / scale;
                return Array.from({ length: PARTICLES_PER_CARD }, (_, i): PulseParticle => {
                    const angle = Math.random() * Math.PI * 2;
                    const radius = 45 + Math.random() * 10;
                    const fromX = toX + Math.cos(angle) * radius;
                    const fromY = toY + Math.sin(angle) * radius;
                    return {
                        id: `pill-${abilityId}-${i}-${startMs}`,
                        startMs,
                        staggerMs: i * PARTICLE_STAGGER_MS,
                        fromX,
                        fromY,
                        toX,
                        toY,
                        controlX: (fromX + toX) / 2 + (Math.random() - 0.5) * 10,
                        controlY: (fromY + toY) / 2 + (Math.random() - 0.5) * 10,
                    };
                });
            });
            setParticles((old) => [...old, ...added]);
        }
        prevRoundRef.current = roundNumber;
        prevRuntimeRef.current = snapshot;
    }, [roundNumber, cards, snapshot, areaRef, pillRefs]);

    useEffect(() => {
        if (particles.length === 0) return;
        let raf = 0;
        const tick = () => {
            const t = performance.now();
            setNow(t);
            setParticles((old) => old.filter((p) => t - p.startMs - p.staggerMs <= PARTICLE_MS));
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [particles.length]);

    return particles.map((p) => {
        const t = Math.max(0, Math.min(1, (now - p.startMs - p.staggerMs) / PARTICLE_MS));
        const rest = 1 - t;
        const x = rest * rest * p.fromX + 2 * rest * t * p.controlX + t * t * p.toX;
        const y = rest * rest * p.fromY + 2 * rest * t * p.controlY + t * t * p.toY;
        const size = PARTICLE_PX.from + (PARTICLE_PX.to - PARTICLE_PX.from) * t;
        return (
            <div
                key={p.id}
                className="pointer-events-none absolute z-20 rounded-full bg-gray-300"
                style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, opacity: t }}
            />
        );
    });
}

// ---- Reaction cost ----

const REACTION_CARD_COST_LABEL = '1 Reflex';

/** What acting at a reaction pause costs, on the card's top edge. Runes and gear are too narrow for the word. */
function ReflexCostBadge({ size, aboveCombo }: { size: AbilitySlotSize; aboveCombo: boolean }) {
    const compact = size !== 'card';
    return (
        <span
            data-testid="reaction-reflex-cost"
            aria-label={REACTION_CARD_COST_LABEL}
            className={`pointer-events-none absolute left-1/2 z-20 flex -translate-x-1/2 items-center whitespace-nowrap rounded-full border border-violet-200/70 bg-violet-950/90 px-1.5 text-[10px] font-semibold leading-4 text-violet-200 ${
                // A rune's and a gear slot's Combo badge has the same spot.
                aboveCombo && compact ? '-top-5' : '-top-2'
            }`}
        >
            {compact ? (
                <>
                    1<ResourceIcon resourceId={ResourceId.Reflex} size={14} bgClass="" style={{ borderColor: 'transparent' }} />
                </>
            ) : (
                REACTION_CARD_COST_LABEL
            )}
        </span>
    );
}

// ---- Hand ----

/**
 * `placementKey` changes when the hand moves or is resized on screen for a reason the cards do not show, such as a
 * hidden side column: the points HUD effects fly to are then registered again.
 */
export function useAbilityHand(
    {
        abilityIds,
        playerUnit,
        isMyTurn,
        roundNumber,
        selectedCardIndex,
        specialActionAbilityId = null,
        onSelectCard,
        gameState,
        allUnits = NO_UNITS,
        onRegisterCardTarget,
        conditionalCancelContext,
        abilityModeByAbilityId = NO_MODES,
        onSetAbilityMode,
        onHoverAbility,
        turnPromptLayers,
        itsPreviewPhase = 'inactive',
        canSwapToAbility,
        rewindContext = null,
        itsAbilityId = null,
        itsAtParallelPause = false,
        currentCastAbilityId = null,
        isReactionPause = false,
        comboPauseChainIds = null,
    }: AbilityHandProps,
    placementKey = '',
): AbilityHand {
    // Busy / free pets for `requireFree` cards (the engine is passed as `gameState`).
    const priorityEngine = asCastPriorityEngine(gameState);
    const isTouch = useIsTouch();
    const [touchDescIndex, setTouchDescIndex] = useState<number | null>(null);
    const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
    const areaRef = useRef<HTMLDivElement | null>(null);
    const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const recoveryPillRefs = useRef<Record<string, HTMLDivElement | null>>({});

    // Prefer live unit.abilities order so swap-network replacements keep the same bar slot.
    const layoutKey = getAbilityBarLayoutKey(playerUnit, abilityIds);
    const visibleAbilityIds = useMemo(
        () => {
            const ordered = playerUnit?.abilities ?? abilityIds;
            return ordered.filter((id) => playerUnit?.abilityRuntime[id]?.active !== false);
        },
        // layoutKey tracks in-place swap-network mutations that keep the same unit reference.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [layoutKey],
    );

    const canSetMode = onSetAbilityMode !== undefined;
    const cards = useMemo(() => {
        if (!playerUnit) return [];
        return visibleAbilityIds.flatMap((slotAbilityId): AbilityHandCard[] => {
            const slotAbility = getAbility(slotAbilityId);
            if (!slotAbility) return [];
            // A mode picked on the strip is shown even when it can't be cast; with no pick the slot
            // follows the default mode, or its fallback while the default can't be cast.
            const effectiveMode = slotAbility.abilityModes
                ? resolveSlotMode(playerUnit, slotAbility, abilityModeByAbilityId[slotAbilityId])
                : undefined;
            const ability = getAbility(resolveModeAbilityId(slotAbility, effectiveMode)) ?? slotAbility;
            const runtime = playerUnit.abilityRuntime[ability.id] ?? playerUnit.abilityRuntime[slotAbilityId];
            if (!runtime) return [];
            const hasModeStrip = canSetMode
                && usesHandModeStrip(slotAbility.abilityModes)
                && getAvailableModes(playerUnit, slotAbility).length >= 2;
            return [{ abilityId: ability.id, ability, slotAbilityId, slotAbility, effectiveMode, hasModeStrip, runtime }];
        });
    }, [visibleAbilityIds, playerUnit, abilityModeByAbilityId, canSetMode]);

    useEffect(() => {
        if (hoveredCardId && !cards.some((card) => card.abilityId === hoveredCardId)) {
            setHoveredCardId(null);
        }
    }, [cards, hoveredCardId]);

    const disabledReasonOf = useCallback(
        (card: AbilityHandCard) =>
            getAbilityDisabledReason({
                playerUnit,
                ability: card.ability,
                abilityId: card.abilityId,
                currentUses: card.runtime.currentUses,
                // A swappable card is clickable mid-preview; affordability / uses still grey it out.
                isMyTurn: isMyTurn || canSwapToAbility?.(card.ability) === true,
                allUnits,
                engine: priorityEngine,
                conditionalCancelContext,
                rewind: rewindContext,
                isTargetingThisAbility: isCardForAbility(
                    { cardAbilityId: card.abilityId, slotAbilityId: card.slotAbilityId },
                    itsAbilityId,
                ),
            }),
        [playerUnit, isMyTurn, canSwapToAbility, allUnits, priorityEngine, conditionalCancelContext, rewindContext, itsAbilityId],
    );

    // Only surface the hovered ability to the parent (for the timeline preview) while the card
    // is actually selectable — same rules that gate clicking it.
    useEffect(() => {
        if (!onHoverAbility) return;
        const card = hoveredCardId ? cards.find((c) => c.abilityId === hoveredCardId) : undefined;
        onHoverAbility(card && disabledReasonOf(card) == null ? card.ability : null);
    }, [hoveredCardId, cards, disabledReasonOf, onHoverAbility]);

    // Register card top-center page positions as HUD flight targets, keyed by charge type so
    // particles only fly to cards that actually recover that resource.
    useEffect(() => {
        if (!onRegisterCardTarget) return;
        for (const card of cards) {
            const rect = cardRefs.current[card.abilityId]?.getBoundingClientRect();
            if (!rect) continue;
            const chargeTypes = new Set(getAbilityUseConfig(card.abilityId).recoveries.map((r) => r.chargeType));
            for (const chargeType of chargeTypes) {
                onRegisterCardTarget(`card:${chargeType}:${card.abilityId}`, rect.left + rect.width / 2, rect.top);
            }
        }
    }, [cards, onRegisterCardTarget, placementKey]);

    const recoveryParticles = useRecoveryParticles(cards, roundNumber, areaRef, recoveryPillRefs);

    const clearHover = useCallback(() => setHoveredCardId(null), []);
    const closeTouchDesc = useCallback(() => setTouchDescIndex(null), []);

    const renderCard = (handIndex: number, { size = 'card', gear, place = handIndex, hotkeyLabel }: HandCardLook = {}) => {
        const card = cards[handIndex];
        if (!playerUnit || !card) return null;
        const isSwapTarget = !isMyTurn && canSwapToAbility?.(card.ability) === true;
        const disabledReason = disabledReasonOf(card);
        const comboLink = comboPauseChainIds && disabledReason == null
            ? comboFollowUpStatus(card.abilityId, card.ability, playerUnit.abilityModifiers[card.abilityId], comboPauseChainIds)
            : null;
        const activeAbilityIds = playerUnit.activeAbilities.map((a) => a.abilityId);
        const { isSelected, isActive } = abilityHandCardFlags({
            handIndex,
            selectedCardIndex,
            specialActionAbilityId,
            cardAbilityId: card.abilityId,
            slotAbilityId: card.slotAbilityId,
            activeHandIndex: cards.findIndex((c) => activeAbilityIds.includes(c.abilityId)),
            isMyTurn,
            itsPreviewPhase,
            itsAbilityId,
            atParallelPause: itsAtParallelPause,
            currentCastAbilityId,
        });
        // Mode config lives on the slot's own ability (it stays put while the shown ability swaps).
        const abilityModes = card.slotAbility.abilityModes;
        const availableModes = getAvailableModes(playerUnit, card.slotAbility);
        // During an ITS preview (e.g. a Combo follow-up) a mode that shows a different ability is a swap:
        // clicking it rewinds to the mark and plays forward with that ability (same rule as clicking a card).
        const modeSwapTarget = (mode: string): AbilityStatic | null => {
            if (isMyTurn || !canSwapToAbility) return null;
            const target = getAbility(resolveModeAbilityId(card.slotAbility, mode));
            return target && target.id !== card.ability.id && canSwapToAbility(target) ? target : null;
        };
        const canSwapViaMode = availableModes.some((mode) => mode !== card.effectiveMode && modeSwapTarget(mode) != null);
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
                style={turnPromptLayers?.cardStyle?.(place)}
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
                    size={size}
                    gear={gear}
                    ability={card.ability}
                    runtime={card.runtime}
                    isSelected={isSelected}
                    isActive={isActive}
                    disabledReason={disabledReason}
                    rewindUses={rewindContext
                        // Same runtime lookup as the card itself (shown ability, then its slot).
                        ? ((rewindContext.unit.abilityRuntime[card.abilityId] ?? rewindContext.unit.abilityRuntime[card.slotAbilityId])?.currentUses ?? null)
                        : null}
                    onSelect={() => {
                        onSelectCard(handIndex, card.ability);
                        closeTouchDesc();
                    }}
                    isHovered={hoveredCardId === card.abilityId}
                    onHoverChange={(hovered) =>
                        setHoveredCardId((prev) => (hovered ? card.abilityId : prev === card.abilityId ? null : prev))
                    }
                    isMobile={isTouch}
                    showMobileDescription={touchDescIndex === handIndex}
                    onMobileDescriptionToggle={() => setTouchDescIndex((prev) => (prev === handIndex ? null : handIndex))}
                    onMobileDescriptionDismiss={closeTouchDesc}
                    gameState={gameState}
                    onPrimaryRecoveryPillRef={(el) => {
                        recoveryPillRefs.current[card.abilityId] = el;
                    }}
                    abilityModes={abilityModes}
                    currentAbilityMode={card.effectiveMode}
                    availableModes={availableModes}
                    modeUnavailableReasons={modeUnavailableReasons}
                    onSetAbilityMode={
                        abilityModes && onSetAbilityMode
                            ? (mode) => {
                                // Record the pick first: the swapped-in preview reads it for its order's mode.
                                onSetAbilityMode(card.slotAbilityId, mode);
                                const target = modeSwapTarget(mode);
                                if (target) onSelectCard(handIndex, target);
                            }
                            : undefined
                    }
                    modeStripInteractive={isModeStripInteractive({ isMyTurn, isSwapTarget: isSwapTarget || canSwapViaMode })}
                    comboLink={comboLink}
                    hotkeyLabel={hotkeyLabel}
                />
                {isReactionPause && <ReflexCostBadge size={size} aboveCombo={comboLink != null} />}
            </div>
        );
    };

    const described = touchDescIndex === null ? undefined : cards[touchDescIndex]?.ability;
    const touchTooltip = isTouch && described ? (
        <AbilityTooltip
            title={described.name}
            lines={getAbilityTooltipLines(described, gameState)}
            flavorText={described.flavorText}
            timeline={simplifiedAbilityTimelineFor(described, playerUnit ?? undefined, gameState)}
            reach={getAbilityReach(described, gameState, playerUnit ?? undefined)}
            isMobileOverlay
            onDismiss={closeTouchDesc}
        />
    ) : null;

    return { cards, renderCard, areaRef, clearHover, recoveryParticles, touchTooltip };
}
