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

type LobbySidebarElement = React.ReactElement<{
    children?: React.ReactNode;
    childrenMinHeightPx?: number;
    inline?: boolean;
}>;

function isLobbySidebar(node: React.ReactNode): node is LobbySidebarElement {
    return React.isValidElement(node) && node.type === ColumnSlotLobbySidebar;
}

/** GameScreen's lobby sidebar at its natural height, to place inside another region instead of its own column. */
export function inlineLobbySidebar(sidebarSlot: React.ReactNode): React.ReactNode {
    return isLobbySidebar(sidebarSlot) ? React.cloneElement(sidebarSlot, { inline: true }) : sidebarSlot;
}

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
    if (isLobbySidebar(sidebarSlot)) {
        return {
            rightColumn: React.cloneElement(sidebarSlot, { childrenMinHeightPx: combatLogMinHeightPx }, combatLog),
            rightColumnCompact: withExtra(inlineLobbySidebar(sidebarSlot)),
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
