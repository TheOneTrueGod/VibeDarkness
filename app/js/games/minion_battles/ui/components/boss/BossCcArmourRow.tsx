import React, { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { AnchoredPortalTooltip, PORTAL_TOOLTIP_SURFACE_CLASS } from '../AnchoredPortalTooltip';

type BossCcArmourRowProps = {
    /** `overlay`: trailing row for bottom-corner HUD; default centered under bar. */
    placement?: 'default' | 'overlay';
    effectiveHardCcThreshold: number;
    hardCcArmourConsumed: number;
    /** Increments on absorb/land so impact animation can trigger. */
    hardCcArmourEventSerial: number;
    lastHardCcEventKind: 'absorbed' | 'landed' | null;
};

/** Tooltip lines for one armour pip, derived from the live armour counts. */
export function ccArmourPipTooltip(
    index: number,
    consumed: number,
    total: number,
): { title: string; body: string } {
    const filled = Math.min(consumed, total);
    const remaining = total - filled;
    const used = index < filled;
    const summary = `${remaining} of ${total} stun protection${total === 1 ? '' : 's'} remaining.`;
    return used
        ? {
            title: 'Stun protection used',
            body: `This protection was spent absorbing a stun. ${summary} Once all are spent, the next stun lands and leaves the boss Exposed.`,
        }
        : {
            title: 'Stun protection',
            body: `Each stun, grab or similar hard crowd control the boss absorbs spends one protection instead of landing. ${summary}`,
        };
}

function CcArmourPip({
    className,
    tip,
    children,
}: {
    className: string;
    tip: { title: string; body: string };
    children: React.ReactNode;
}) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [hovered, setHovered] = useState(false);
    return (
        <div
            ref={ref}
            className={`${className} pointer-events-auto`}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
        >
            {children}
            <AnchoredPortalTooltip anchorRef={ref} open={hovered} placement="top">
                <div className={`${PORTAL_TOOLTIP_SURFACE_CLASS} max-w-[16rem] px-3 py-2 text-xs`}>
                    <div className="font-semibold text-amber-400">{tip.title}</div>
                    <div className="mt-0.5 text-gray-300">{tip.body}</div>
                </div>
            </AnchoredPortalTooltip>
        </div>
    );
}

/** Crowd-control protection pips: outline slots fill with CC icons when absorbed. */
export function BossCcArmourRow({
    placement = 'default',
    effectiveHardCcThreshold,
    hardCcArmourConsumed,
    hardCcArmourEventSerial,
    lastHardCcEventKind,
}: BossCcArmourRowProps) {
    const prevSerial = useRef(hardCcArmourEventSerial);
    const [pulseIndex, setPulseIndex] = useState<number | null>(null);

    useEffect(() => {
        if (hardCcArmourEventSerial !== prevSerial.current) {
            prevSerial.current = hardCcArmourEventSerial;
            if (lastHardCcEventKind === 'absorbed') {
                const idx = Math.max(0, hardCcArmourConsumed - 1);
                setPulseIndex(idx);
                const t = window.setTimeout(() => setPulseIndex(null), 240);
                return () => window.clearTimeout(t);
            }
            setPulseIndex(null);
        }
    }, [hardCcArmourEventSerial, hardCcArmourConsumed, lastHardCcEventKind]);

    if (effectiveHardCcThreshold <= 0) return null;

    const total = effectiveHardCcThreshold;
    const filled = Math.min(hardCcArmourConsumed, total);
    const label = `Crowd control protection: ${filled} of ${total} slots filled`;

    const rowClass =
        placement === 'overlay'
            ? 'flex flex-row justify-end gap-1.5'
            : 'mt-2 flex justify-center gap-1.5 px-2';

    const pipClass =
        placement === 'overlay'
            ? 'flex h-6 w-6 items-center justify-center rounded-full border-2 border-amber-500 bg-gray-900 shadow-inner'
            : 'flex h-7 w-7 items-center justify-center rounded-full border-2 border-amber-500 bg-gray-900 shadow-inner';

    const iconClass = placement === 'overlay' ? 'h-3 w-3' : 'h-4 w-4';
    const iconStroke = placement === 'overlay' ? 2.25 : 2.5;

    return (
        <div
            className={rowClass}
            role="group"
            aria-label={label}
        >
            {Array.from({ length: total }, (_, i) => {
                const showIcon = i < filled;
                const pop = showIcon && pulseIndex === i;
                return (
                    <CcArmourPip key={i} className={pipClass} tip={ccArmourPipTooltip(i, hardCcArmourConsumed, total)}>
                        {showIcon ? (
                            <Zap
                                className={`${iconClass} text-amber-400 ${pop ? 'animate-cc-pop' : ''}`}
                                aria-hidden
                                strokeWidth={iconStroke}
                            />
                        ) : (
                            <span
                                className={`block rounded-full bg-gray-600 ${
                                    placement === 'overlay' ? 'h-1.5 w-1.5' : 'h-2 w-2'
                                }`}
                                aria-hidden
                            />
                        )}
                    </CcArmourPip>
                );
            })}
        </div>
    );
}
