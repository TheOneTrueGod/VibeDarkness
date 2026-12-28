/**
 * BattleDock - the battle's bottom bar: one panel floating over the foot of the battlefield. The hero and the weapons
 * are on the left, the powers in the middle under the turn row and the resources, the utility items on the right.
 * It fills the width of its positioned parent, and only the panel takes the pointer.
 */
import React from 'react';
import type { AbilityBarSection } from '../../../abilities/abilitySources';
import MovePauseCardsOverlay from '../battleUiSlots/MovePauseCardsOverlay';
import { useHudAnchorRef } from '../hudAnchors';
import { useUnitVitals } from '../resources/unitVitals';
import {
    DOCK_HERO_PX,
    DOCK_HERO_SECTION_W_PX,
    DOCK_ITEMS_SPACE,
    DOCK_PAD_PX,
    DOCK_SECTION_GAP_PX,
    DOCK_TURN_ROW_H_PX,
    DOCK_WEAPONS_SPACE,
    RUNE_GAP_PX,
    RUNE_H_PX,
    dockPowersWidth,
    dockWidth,
    type Box,
} from './battleDockLayout';
import { coreFrameGlow } from './coreFrame';
import { DockDivider, DockShell, useDockPlacement } from './DockShell';
import { dockSectionsOf, type DockGear, type DockSections } from './dockSections';
import { GearGrid } from './GearGrid';
import { HeroTile } from './HeroTile';
import { ResourceRow } from './ResourceRow';
import { useAbilityHand, type AbilityHand, type AbilityHandProps } from './useAbilityHand';

export interface BattleDockProps extends AbilityHandProps {
    /** The turn row: `TurnIndicator`, or `RealtimeStatusBar` in real time, in the `strip` variant. */
    turnIndicator?: React.ReactNode;
    /**
     * True at the ITS final-move pause: the cards are locked, and a prompt over them says to pick a movement
     * target and end the turn (`MovePauseCardsOverlay`).
     */
    atFinalMovePause?: boolean;
    gameTime: number;
    /** Key badges by section and place (real-time battles). Omitted: no badges. */
    hotkeyLabels?: Readonly<Record<AbilityBarSection, readonly string[]>>;
}

const NO_ITEM_IDS: readonly string[] = [];
const EMPTY_SECTIONS: DockSections = { weapons: [], powers: [], items: [] };

/** Shown during a reaction pause, beside the Reflex cost on each card. */
export function ReactionBanner({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
    return (
        <div
            data-testid="reaction-banner"
            className={`rounded-md border border-red-400/60 bg-red-950/70 px-3 py-1 text-center text-xs text-red-100 ${className}`}
            style={style}
        >
            <span className="font-semibold uppercase tracking-wide text-red-200">Reaction</span>
            <span className="ml-2">Spend 1 Reflex to act now, or pass for free.</span>
        </div>
    );
}

/** Weapons or items. `firstPlace` is the first one's place along the bar. */
function GearSlots({ gear, space, renderCard, firstPlace, hotkeyLabels }: {
    gear: readonly DockGear[];
    space: Box;
    renderCard: AbilityHand['renderCard'];
    firstPlace: number;
    hotkeyLabels?: readonly string[];
}) {
    return (
        <GearGrid
            gear={gear}
            space={space}
            renderGear={({ handIndex, iconUrl, label }, i, { diameterPx, showLabel, stripWidthPx }) =>
                renderCard(handIndex, {
                    size: 'gear',
                    gear: { diameterPx, iconUrl, label: showLabel ? label : undefined, stripWidthPx },
                    place: firstPlace + i,
                    hotkeyLabel: hotkeyLabels?.[i],
                })
            }
        />
    );
}

export default function BattleDock({ turnIndicator, atFinalMovePause = false, gameTime, hotkeyLabels, ...handProps }: BattleDockProps) {
    const { playerUnit, roundNumber, isReactionPause } = handProps;
    const { wrapperRef, placement } = useDockPlacement();
    // The tutorials point at the whole bar.
    const abilityBarAnchorRef = useHudAnchorRef('abilityBar');
    const hand = useAbilityHand(handProps, placement ? `${placement.left},${placement.width},${placement.bottom}` : '');
    const resources = useUnitVitals(playerUnit)?.resources ?? [];

    const glow = coreFrameGlow(playerUnit?.equippedItemIds ?? NO_ITEM_IDS);
    const { weapons, powers, items } = playerUnit ? dockSectionsOf(playerUnit, hand.cards) : EMPTY_SECTIONS;
    const powersW = dockPowersWidth(powers.length);
    const width = dockWidth(powers.length, items.length > 0);

    return (
        <DockShell
            name="BattleDock"
            wrapperRef={wrapperRef}
            placement={placement}
            width={width}
            glow={glow}
            panelRef={abilityBarAnchorRef}
            floating={isReactionPause && (
                // Over the left section: the turn row's notices and teammate chips float over the middle one.
                <ReactionBanner
                    className="absolute bottom-full left-0 mb-1"
                    style={{ width: DOCK_PAD_PX + DOCK_HERO_SECTION_W_PX }}
                />
            )}
            // On top of the panel, not over it: the second tap has to reach the card.
            above={hand.touchTooltip}
        >
            <div ref={hand.areaRef} className="relative flex h-full items-center" onPointerLeave={hand.clearHover}>
                {hand.recoveryParticles}
                <div
                    className="flex h-full shrink-0 items-center justify-center"
                    style={{ width: DOCK_HERO_SECTION_W_PX, gap: DOCK_SECTION_GAP_PX }}
                >
                    {playerUnit && <HeroTile unit={playerUnit} size={DOCK_HERO_PX} gameTime={gameTime} roundNumber={roundNumber} />}
                    {weapons.length > 0 && (
                        <GearSlots
                            gear={weapons}
                            space={DOCK_WEAPONS_SPACE}
                            renderCard={hand.renderCard}
                            firstPlace={0}
                            hotkeyLabels={hotkeyLabels?.weapon}
                        />
                    )}
                </div>
                <DockDivider />
                <div className="flex h-full shrink-0 flex-col justify-between" style={{ width: powersW }}>
                    <div className="shrink-0" style={{ height: DOCK_TURN_ROW_H_PX }}>{turnIndicator}</div>
                    <ResourceRow resources={resources} width={powersW} rimColor={glow.rim} />
                    <div className="relative flex shrink-0 items-center justify-center" style={{ height: RUNE_H_PX, gap: RUNE_GAP_PX }}>
                        {hand.cards.length === 0 && <p className="text-sm text-muted">No cards in hand</p>}
                        {powers.map((handIndex, i) =>
                            hand.renderCard(handIndex, {
                                size: 'rune',
                                place: weapons.length + i,
                                hotkeyLabel: hotkeyLabels?.power[i],
                            }),
                        )}
                        <MovePauseCardsOverlay visible={atFinalMovePause} />
                    </div>
                </div>
                {items.length > 0 && (
                    <>
                        <DockDivider />
                        <GearSlots
                            gear={items}
                            space={DOCK_ITEMS_SPACE}
                            renderCard={hand.renderCard}
                            firstPlace={weapons.length + powers.length}
                            hotkeyLabels={hotkeyLabels?.utility}
                        />
                    </>
                )}
            </div>
        </DockShell>
    );
}
