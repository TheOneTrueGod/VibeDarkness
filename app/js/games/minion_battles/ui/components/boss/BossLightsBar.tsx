import React from 'react';
import type { NightfallLightState } from '../../../game/arenas/nightfallView';

export type BossLightsBarProps = {
    name: string;
    /** Label of the current phase (shown after the name). */
    phaseLabel: string | null;
    /** One crystal each, in any order: the bar groups them by state. */
    lights: readonly NightfallLightState[];
    /** What the crystals are, for screen readers. */
    label: string;
};

/** Cold glass, a burning crystal, and one the dark has got into: the colours they have on the map. */
const LOOKS: Record<NightfallLightState, { stone: string; facet: string; edge: string; className: string }> = {
    unlit: { stone: '#3f4754', facet: '#6b7686', edge: '#7c8797', className: 'opacity-70' },
    lit: { stone: '#f5a524', facet: '#fff3c9', edge: '#ffe08a', className: 'drop-shadow-[0_0_4px_rgba(252,196,77,0.95)]' },
    taken: { stone: '#5b21b6', facet: '#a06bff', edge: '#c4a5ff', className: 'drop-shadow-[0_0_3px_rgba(139,92,246,0.7)]' },
};

/** Left to right: what is still to light, what burns, what the dark has taken. */
const STATE_ORDER: readonly NightfallLightState[] = ['unlit', 'lit', 'taken'];

/** The crystals grouped by state, in the order the bar draws them. */
export function groupLightsByState(lights: readonly NightfallLightState[]): NightfallLightState[] {
    return STATE_ORDER.flatMap((state) => lights.filter((light) => light === state));
}

/** The state is part of the shape too, for whoever cannot tell the colours apart: a taken crystal is cracked. */
function LightCrystal({ state }: { state: NightfallLightState }) {
    const { stone, facet, edge, className } = LOOKS[state];
    return (
        <svg viewBox="0 0 12 18" className={`h-3.5 w-auto shrink-0 ${className}`} data-testid="boss-light" data-state={state} aria-hidden="true">
            <path d="M6 1 L10.5 6 L9.5 13 L6 17 L2.5 13 L1.5 6 Z" fill={stone} stroke={edge} strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M6 3 L8 6.5 L6 13.5 L3.8 6.5 Z" fill={facet} opacity={state === 'lit' ? 0.95 : 0.55} />
            {state === 'taken' ? <path d="M8.6 3.6 L5.4 7.6 L7.6 9.8 L4.6 14.6" fill="none" stroke="#12061f" strokeWidth="1.3" strokeLinejoin="round" /> : null}
        </svg>
    );
}

/**
 * Boss strip without health, for a boss nobody can hurt: its name, and the lights of the fight. The same height as
 * `BossArcadeHpBar`, so nothing below it moves.
 */
export function BossLightsBar({ name, phaseLabel, lights, label }: BossLightsBarProps) {
    const count = (state: NightfallLightState): number => lights.filter((light) => light === state).length;
    return (
        <div
            className="relative flex h-9 w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-sm border-4 border-violet-950 bg-black/90 px-3 shadow-md sm:h-10"
            role="img"
            aria-label={`${name}. ${label}: ${count('lit')} burning, ${count('unlit')} not lit yet, ${count('taken')} taken by the dark`}
        >
            <div className="flex max-w-full items-center justify-center gap-1.5 leading-none">
                <span className="truncate text-xs font-bold uppercase tracking-[0.18em] text-gray-100">{name}</span>
                {phaseLabel ? (
                    <span className="shrink-0 text-[0.6rem] font-semibold uppercase tracking-widest text-violet-300">{phaseLabel}</span>
                ) : null}
            </div>
            <div className="flex items-center justify-center gap-1">
                {groupLightsByState(lights).map((state, i) => <LightCrystal key={i} state={state} />)}
            </div>
        </div>
    );
}
