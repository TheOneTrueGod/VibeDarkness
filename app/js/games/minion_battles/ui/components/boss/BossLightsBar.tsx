import React from 'react';

export type BossLightsBarProps = {
    name: string;
    /** Label of the current phase (shown after the name). */
    phaseLabel: string | null;
    lit: number;
    of: number;
    /** What the lights count, for screen readers. */
    label: string;
};

/**
 * Boss strip without health, for a boss nobody can hurt: its name, and a row of lights that counts how far the fight
 * has got. The same height as `BossArcadeHpBar`, so nothing below it moves.
 */
export function BossLightsBar({ name, phaseLabel, lit, of, label }: BossLightsBarProps) {
    return (
        <div
            className="relative flex h-9 w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-sm border-4 border-violet-950 bg-black/90 px-3 shadow-md sm:h-10"
            role="img"
            aria-label={`${name}. ${label}: ${lit} of ${of}`}
        >
            <div className="flex max-w-full items-center justify-center gap-1.5 leading-none">
                <span className="truncate text-xs font-bold uppercase tracking-[0.18em] text-gray-100">{name}</span>
                {phaseLabel ? (
                    <span className="shrink-0 text-[0.6rem] font-semibold uppercase tracking-widest text-violet-300">{phaseLabel}</span>
                ) : null}
            </div>
            <div className="flex items-center justify-center gap-1.5">
                {Array.from({ length: of }, (_, i) => (
                    <span
                        key={i}
                        data-testid="boss-light"
                        data-lit={i < lit}
                        className={`h-2 w-2 rotate-45 border transition-colors duration-500 ${
                            i < lit
                                ? 'border-amber-100 bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]'
                                : 'border-gray-500 bg-transparent'
                        }`}
                    />
                ))}
            </div>
        </div>
    );
}
