/** The panel over the Prepare screen's bar, in the bar's own frame and as wide as it: Known Abilities or the equipment list. */
import React from 'react';
import { PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import { dimFrameGlow } from '../../../../themes/frameGlow';
import { dockWidth } from '../../../components/battleDock/battleDockLayout';
import { coreFrameGlow } from '../../../components/battleDock/coreFrame';
import { LanternPanel } from '../../../components/battleDock/LanternPanel';
import { usePrepEquipmentContext } from './PrepEquipmentContext';

const PANEL_WIDTH_PX = dockWidth(PREP_ABILITY_SLOT_COUNT, true);
/** The bar under it stays the brighter of the two. */
const GLOW_SHARE = 0.35;

export function PrepPanel({ children, className = '', ...rest }: { children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
    const { equipment } = usePrepEquipmentContext();
    const glow = coreFrameGlow(equipment);
    return (
        <div className={`flex min-h-0 max-w-full flex-col rounded-xl ${className}`} style={{ width: PANEL_WIDTH_PX }} {...rest}>
            <LanternPanel glow={dimFrameGlow(glow, GLOW_SHARE * glow.strength)} className="flex min-h-0 flex-1 flex-col" contentClassName="flex min-h-0 flex-1 flex-col">
                {children}
            </LanternPanel>
        </div>
    );
}

/** Title in the middle, with room at both ends. */
export function PrepPanelHeader({ title, left, right }: { title: string; left?: React.ReactNode; right?: React.ReactNode }) {
    return (
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 pb-2">
            <div className="flex min-w-0 items-center gap-1">{left}</div>
            <h3 className="text-sm font-bold uppercase tracking-wide text-gray-200">{title}</h3>
            <div className="flex min-w-0 items-center justify-end gap-2 text-xs text-muted">{right}</div>
        </div>
    );
}
