import React, { useRef, useState } from 'react';
import { AnchoredPortalTooltip } from '../../components/AnchoredPortalTooltip';
import {
    TEMPORARY_REWARDS_DURATION,
    TEMPORARY_REWARDS_HEADER,
    describeTemporaryBuffGrant,
    type TemporaryBuffGrant,
} from '../../../storylines/temporaryBuffs';

interface TemporaryRewardTooltipProps {
    grant: TemporaryBuffGrant;
    /** The choice's own description, shown above the rewards. */
    description?: string;
    children: React.ReactNode;
}

/** Hover tip for a story choice that grants temporary buffs. */
export default function TemporaryRewardTooltip({ grant, description, children }: TemporaryRewardTooltipProps) {
    const anchorRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

    return (
        <div
            data-classname="TemporaryRewardTooltip"
            ref={anchorRef}
            className="flex h-full min-h-0 w-full min-w-0"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
        >
            {children}
            <AnchoredPortalTooltip
                anchorRef={anchorRef}
                open={open}
                placement="top"
                className="max-w-[260px] px-3 py-2 text-left"
            >
                {description ? <p className="text-xs leading-snug text-zinc-300">{description}</p> : null}
                <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                    {TEMPORARY_REWARDS_HEADER}
                </p>
                {describeTemporaryBuffGrant(grant).map((line) => (
                    <p key={line} className="text-xs leading-snug">
                        {line}
                    </p>
                ))}
                <p className="text-xs leading-snug text-zinc-400">{TEMPORARY_REWARDS_DURATION}</p>
            </AnchoredPortalTooltip>
        </div>
    );
}
