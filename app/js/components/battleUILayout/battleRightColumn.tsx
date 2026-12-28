/**
 * The battle's right column: GameScreen's lobby sidebar (header buttons + objectives) with the combat log in
 * its children area, filling the rest of the column. GameScreen builds the sidebar element, so the log goes in
 * by cloning it; anything else (no sidebar, a different element) stacks the log under it.
 *
 * `rightColumnCompact` is what floats over the viewport while the column is collapsed: the same sidebar at its
 * natural height, without the log, followed by `compactExtra` when given (the battle's Terrain details for a
 * selected tile; give it a height, the floating container sizes to its content).
 */
import React from 'react';
import ColumnSlotLobbySidebar from './ColumnSlotLobbySidebar';

export function battleRightColumn(
    sidebarSlot: React.ReactNode,
    combatLog: React.ReactNode,
    combatLogMinHeightPx: number,
    compactExtra?: React.ReactNode,
): { rightColumn: React.ReactNode; rightColumnCompact: React.ReactNode } {
    const withExtra = (sidebar: React.ReactNode): React.ReactNode =>
        compactExtra ? (
            <>
                {sidebar}
                {compactExtra}
            </>
        ) : (
            sidebar
        );
    if (
        React.isValidElement<{ children?: React.ReactNode; childrenMinHeightPx?: number; inline?: boolean }>(sidebarSlot)
        && sidebarSlot.type === ColumnSlotLobbySidebar
    ) {
        return {
            rightColumn: React.cloneElement(sidebarSlot, { childrenMinHeightPx: combatLogMinHeightPx }, combatLog),
            rightColumnCompact: withExtra(React.cloneElement(sidebarSlot, { inline: true })),
        };
    }
    return {
        rightColumn: (
            <div className="flex h-full min-h-0 w-full flex-col">
                {sidebarSlot}
                <div className="flex min-h-0 flex-1 flex-col" style={{ minHeight: combatLogMinHeightPx }}>
                    {combatLog}
                </div>
            </div>
        ),
        rightColumnCompact: withExtra(sidebarSlot),
    };
}
