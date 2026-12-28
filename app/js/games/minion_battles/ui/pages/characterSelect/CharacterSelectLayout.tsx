import React from 'react';
import BattleUISlotLayout from '../../../../../components/battleUILayout/BattleUISlotLayout';
import { PREP_ABILITY_SLOT_COUNT } from '../../../storylines/questPrepLoadout';
import { dockClearance, dockWidth } from '../../components/battleDock/battleDockLayout';
import { useDockPlacement } from '../../components/battleDock/DockShell';

/** The bar at its widest. A narrower one is scaled down less, which makes it a few px taller at most. */
const DOCK_WIDTH_PX = dockWidth(PREP_ABILITY_SLOT_COUNT, true);

export interface CharacterSelectLayoutProps {
    /** Header slot content, forwarded from GameScreen via Game.tsx. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (lobby sidebar), forwarded from GameScreen via Game.tsx. */
    sidebarSlot?: React.ReactNode;
    /** Left column slot content (player statuses). */
    leftColumn?: React.ReactNode;
    /** Foot of the left column (admin tabs). */
    leftColumnFoot?: React.ReactNode;
    /** The bar floating over the foot of the center (`PrepDock`); the center's content stops above it. */
    dock?: React.ReactNode;
    /** Loading/resync overlay, rendered absolutely within the center slot. */
    centerOverlay?: React.ReactNode;
    /**
     * Full-bleed center background (same cover treatment as pre-mission story).
     * Overlay content stays in the padded max-width column.
     */
    backgroundImage?: string;
    /** Drawn behind the center in place of an image (e.g. the mission map). */
    backdrop?: React.ReactNode;
    children: React.ReactNode;
}

/** The center: the backdrop, the content in a padded column, and the bar floating over its foot. */
export function CharacterSelectCenter({ backgroundImage, backdrop, dock, centerOverlay, children }: Pick<
    CharacterSelectLayoutProps,
    'backgroundImage' | 'backdrop' | 'dock' | 'centerOverlay' | 'children'
>) {
    const { wrapperRef, placement } = useDockPlacement();
    return (
        <div ref={wrapperRef} className="relative flex h-full w-full min-h-0 flex-1 flex-col overflow-hidden bg-black">
            {backdrop}
            {backgroundImage && (
                <div
                    className="absolute inset-0 z-0 bg-cover bg-center"
                    style={{ backgroundImage: `url("${backgroundImage}")` }}
                />
            )}
            <div
                className="relative z-10 mx-auto flex h-full w-full max-w-[1200px] min-h-0 flex-col px-3 sm:px-6"
                style={dock ? { paddingBottom: dockClearance(DOCK_WIDTH_PX, placement?.width ?? DOCK_WIDTH_PX * 2) } : undefined}
            >
                {children}
            </div>
            {dock && <div className="pointer-events-none absolute inset-0 z-20">{dock}</div>}
            {centerOverlay}
        </div>
    );
}

/**
 * Character-select shell: the regions the battle has (header, left column, center, right sidebar, no bottom band), so
 * the Prepare screen's bar is where the battle's will be.
 */
export default function CharacterSelectLayout({
    headerSlot,
    sidebarSlot,
    leftColumn,
    leftColumnFoot,
    dock,
    centerOverlay,
    backgroundImage,
    backdrop,
    children,
}: CharacterSelectLayoutProps) {
    return (
        <BattleUISlotLayout
            header={headerSlot}
            leftColumn={(
                <>
                    <div className="min-h-0 flex-1">{leftColumn}</div>
                    {leftColumnFoot && <div className="shrink-0 border-t border-border-custom p-3">{leftColumnFoot}</div>}
                </>
            )}
            rightColumn={sidebarSlot}
            showBottomBand={false}
            center={(
                <CharacterSelectCenter backgroundImage={backgroundImage} backdrop={backdrop} dock={dock} centerOverlay={centerOverlay}>
                    {children}
                </CharacterSelectCenter>
            )}
        />
    );
}
