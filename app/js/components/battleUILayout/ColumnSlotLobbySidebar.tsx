/**
 * ColumnSlotLobbySidebar - the Right Column slot's content: a compact header row of lobby buttons
 * (Replay / Restart / Ping / Leave), the top content (sync debug card + objectives), and an optional
 * children area that fills the remaining column height (the battle's combat log). The battle adds its
 * children by cloning the element GameScreen built (see BattlePhase).
 */
import React from 'react';

interface ColumnSlotLobbySidebarProps {
    /** Buttons rendered in the compact header row, right-aligned. */
    headerButtons?: React.ReactNode;
    /** Sync debug card + objectives, shown under the header row. */
    topContent?: React.ReactNode;
    /**
     * Fills the rest of the column height (flex-1). With children, the top content keeps its natural
     * height until space runs short, then shrinks and scrolls so the children keep `childrenMinHeightPx`.
     */
    children?: React.ReactNode;
    /** Height the children area never shrinks below; it wins over the top content. */
    childrenMinHeightPx?: number;
    /** Stack full-width under the page content (mobile) instead of a fixed-width side column. */
    inline?: boolean;
}

export default function ColumnSlotLobbySidebar({
    headerButtons,
    topContent,
    children,
    childrenMinHeightPx,
    inline = false,
}: ColumnSlotLobbySidebarProps) {
    return (
        <div
            className={
                inline
                    ? 'flex w-full select-text flex-col bg-surface border-t border-border-custom'
                    : 'flex h-full min-h-0 w-full select-text flex-col overflow-y-auto bg-surface border-l border-border-custom'
            }
        >
            <div className="flex shrink-0 items-center justify-end gap-2 border-b border-border-custom px-3 py-2">
                {headerButtons}
            </div>
            {topContent ? (
                <div
                    className={`border-b border-border-custom px-3 py-1.5 ${
                        children && !inline ? 'min-h-0 shrink overflow-y-auto' : 'shrink-0'
                    }`}
                >
                    {topContent}
                </div>
            ) : null}
            {children ? (
                <div
                    className={`flex flex-col ${inline ? '' : 'min-h-0 flex-1'}`}
                    style={inline || childrenMinHeightPx == null ? undefined : { minHeight: childrenMinHeightPx }}
                >
                    {children}
                </div>
            ) : (
                <div className="flex-1" />
            )}
        </div>
    );
}
