/**
 * ColumnSlotLobbySidebar - the Right Column slot's content: a compact header row of lobby buttons
 * (Replay / Restart / Ping / Leave), the top content (sync debug card + objectives), and an optional
 * children area that fills the remaining column height (e.g. the battle's terrain-details panel).
 */
import React from 'react';

interface ColumnSlotLobbySidebarProps {
    /** Buttons rendered in the compact header row, right-aligned. */
    headerButtons?: React.ReactNode;
    /** Sync debug card + objectives, shown under the header row. */
    topContent?: React.ReactNode;
    /** Fills the rest of the column height (flex-1, min-h-0). */
    children?: React.ReactNode;
    /** Stack full-width under the page content (mobile) instead of a fixed-width side column. */
    inline?: boolean;
}

export default function ColumnSlotLobbySidebar({ headerButtons, topContent, children, inline = false }: ColumnSlotLobbySidebarProps) {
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
            {topContent ? <div className="shrink-0 border-b border-border-custom px-4 py-2">{topContent}</div> : null}
            {children ? <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div> : <div className="flex-1" />}
        </div>
    );
}
