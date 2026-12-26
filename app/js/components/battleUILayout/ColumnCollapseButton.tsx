/**
 * ColumnCollapseButton - the double-chevron tab on the edge of the battle's center that hides or brings back
 * the side column next to it. It points at the column's edge to collapse, and back into the screen to expand.
 */
import React from 'react';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { BattleColumnSide } from './useColumnCollapsed';

interface ColumnCollapseButtonProps {
    side: BattleColumnSide;
    collapsed: boolean;
    /** What the column holds, for the tooltip ("party and actions"). */
    label: string;
    onToggle: () => void;
}

export default function ColumnCollapseButton({ side, collapsed, label, onToggle }: ColumnCollapseButtonProps) {
    const Icon = (side === 'left') !== collapsed ? ChevronsLeft : ChevronsRight;
    const title = `${collapsed ? 'Show' : 'Hide'} ${label}`;
    return (
        <button
            type="button"
            className={`absolute top-1/2 z-30 flex h-10 w-5 -translate-y-1/2 items-center justify-center border border-border-custom bg-dark-900/80 text-gray-300 hover:bg-surface-light hover:text-white ${
                side === 'left' ? 'left-0 rounded-r border-l-0' : 'right-0 rounded-l border-r-0'
            }`}
            onClick={onToggle}
            title={title}
            aria-label={title}
            aria-expanded={!collapsed}
        >
            <Icon size={16} aria-hidden />
        </button>
    );
}
