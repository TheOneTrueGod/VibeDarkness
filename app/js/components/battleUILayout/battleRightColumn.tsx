/**
 * The battle's right column: GameScreen's lobby sidebar (header buttons + objectives) with the combat log in
 * its children area, filling the rest of the column. GameScreen builds the sidebar element, so the log goes in
 * by cloning it; anything else (no sidebar, a different element) stacks the log under it.
 *
 * `rightColumnCompact` is what floats over the viewport while the column is collapsed: the same sidebar at its
 * natural height, without the log.
 */
import React from 'react';
import ColumnSlotLobbySidebar from './ColumnSlotLobbySidebar';

export function battleRightColumn(
    sidebarSlot: React.ReactNode,
    combatLog: React.ReactNode,
    combatLogMinHeightPx: number,
): { rightColumn: React.ReactNode; rightColumnCompact: React.ReactNode } {
    if (
        React.isValidElement<{ children?: React.ReactNode; childrenMinHeightPx?: number; inline?: boolean }>(sidebarSlot)
        && sidebarSlot.type === ColumnSlotLobbySidebar
    ) {
        return {
            rightColumn: React.cloneElement(sidebarSlot, { childrenMinHeightPx: combatLogMinHeightPx }, combatLog),
            rightColumnCompact: React.cloneElement(sidebarSlot, { inline: true }),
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
        rightColumnCompact: sidebarSlot,
    };
}
