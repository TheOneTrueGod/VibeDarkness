/**
 * SimplifiedAbilityTimeline - a segmented bar of a cast's windup, active and cooldown, for ability tooltips.
 * Each section is as wide as its share of the cast, with its duration in a black circle at its centre.
 * Build the timeline with `simplifiedAbilityTimelineFor` (abilities/simplifiedAbilityTimeline.ts).
 */

import React from 'react';
import { ABILITY_PHASE_COLORS, AbilityPhase } from '../../abilities/abilityTimings';
import {
    formatSimplifiedTimelineSeconds,
    SIMPLIFIED_TIMELINE_SECTION_ORDER,
    type SimplifiedAbilityTimeline as SimplifiedTimelineModel,
    type SimplifiedTimelineSectionId,
} from '../../abilities/simplifiedAbilityTimeline';

/** Diameter of a section's duration circle; also each shown section's minimum width, so the circle fits. */
const CIRCLE_PX = 28;

/** Sections shorter than this (seconds) are left out. */
const MIN_SHOWN_SECONDS = 0.001;

const SECTION_STYLE: Record<SimplifiedTimelineSectionId, { label: string; color: string }> = {
    windup: { label: 'Windup', color: '#eab308' }, // yellow
    active: { label: 'Active', color: ABILITY_PHASE_COLORS[AbilityPhase.Active] },
    cooldown: { label: 'Cooldown', color: '#6b7280' }, // gray
};

export interface SimplifiedAbilityTimelineProps {
    timeline: SimplifiedTimelineModel;
    className?: string;
}

export function SimplifiedAbilityTimeline({ timeline, className }: SimplifiedAbilityTimelineProps) {
    const sections = SIMPLIFIED_TIMELINE_SECTION_ORDER.filter((id) => timeline[id] >= MIN_SHOWN_SECONDS);
    if (sections.length === 0) return null;
    return (
        <div
            className={['flex w-full items-center gap-0.5', className].filter(Boolean).join(' ')}
            style={{ height: CIRCLE_PX }}
            data-testid="simplified-ability-timeline"
        >
            {sections.map((id, index) => {
                const { label, color } = SECTION_STYLE[id];
                const text = formatSimplifiedTimelineSeconds(timeline[id]);
                return (
                    <div
                        key={id}
                        className="relative flex h-full items-center"
                        style={{ flex: `${timeline[id]} 1 0`, minWidth: CIRCLE_PX }}
                        title={`${label}: ${text}`}
                        data-section={id}
                    >
                        <div
                            className={[
                                'h-1.5 w-full',
                                index === 0 ? 'rounded-l-full' : '',
                                index === sections.length - 1 ? 'rounded-r-full' : '',
                            ].join(' ')}
                            style={{ backgroundColor: color }}
                        />
                        <div
                            className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-black text-[10px] font-semibold leading-none text-white"
                            style={{ width: CIRCLE_PX, height: CIRCLE_PX, borderColor: color }}
                        >
                            {text}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
