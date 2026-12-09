/**
 * Small circular buff or debuff. Icon, fill, polarity border, and the time remaining.
 * Hover shows the def's description. Debuffs are ringed in red, buffs in green.
 * The only size for now is `small`.
 */
import { useRef, useState } from 'react';
import { Clock, Shield } from 'lucide-react';
import { TestIds } from '../../../../../testing/testIds';
import { AnchoredPortalTooltip } from '../AnchoredPortalTooltip';
import {
    BUFF_ICON_SIZE_PX,
    buffIconBandText,
    type BuffHudIconId,
    type BuffHudIconModel,
} from './buffHud';

export type BuffIconSize = 'small';

const SIZE_PX: Record<BuffIconSize, number> = {
    small: BUFF_ICON_SIZE_PX,
};

const ICON_BY_ID: Record<BuffHudIconId, typeof Clock> = {
    clock: Clock,
    shield: Shield,
};

interface BuffIconProps {
    icon: BuffHudIconModel;
    size?: BuffIconSize;
    /** Hold the tooltip open (the storybook). Hover opens it otherwise. */
    tooltipOpen?: boolean;
}

export function BuffIcon({ icon, size = 'small', tooltipOpen = false }: BuffIconProps) {
    const duration = buffIconBandText(icon.remainingSeconds, icon.count);
    const Glyph = ICON_BY_ID[icon.icon];
    const borderClass = icon.polarity === 'debuff' ? 'border-red-500' : 'border-green-500';
    const glyphClass = icon.foreground === 'dark' ? 'text-black' : 'text-white';
    const px = SIZE_PX[size];
    const anchorRef = useRef<HTMLDivElement>(null);
    const [hovered, setHovered] = useState(false);
    const open = tooltipOpen || hovered;

    return (
        <div
            ref={anchorRef}
            data-classname="BuffIcon"
            data-testid={TestIds.buffIcon}
            data-buff-key={icon.key}
            data-polarity={icon.polarity}
            role="img"
            aria-label={`${icon.label}, ${duration}. ${icon.description}`}
            className={`relative shrink-0 overflow-hidden rounded-full border-2 ${borderClass}`}
            style={{ width: px, height: px, backgroundColor: icon.backgroundColor }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            <Glyph
                aria-hidden
                className={`absolute left-1/2 top-0.5 h-3.5 w-3.5 -translate-x-1/2 ${glyphClass}`}
                strokeWidth={2.5}
            />
            <span className="absolute inset-x-0 bottom-0 h-[11px] bg-black/70 text-center text-[8px] font-semibold leading-[11px] text-white tabular-nums">
                {duration}
            </span>
            <AnchoredPortalTooltip
                anchorRef={anchorRef}
                open={open}
                placement="top"
                className="max-w-[220px] px-2 py-1 text-[11px] leading-tight"
            >
                <div className="font-semibold text-gray-100">{icon.label}</div>
                <div className="text-gray-300">{icon.description}</div>
            </AnchoredPortalTooltip>
        </div>
    );
}
