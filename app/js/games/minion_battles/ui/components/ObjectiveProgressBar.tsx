/**
 * ObjectiveProgressBar - the bar under an objective row (`progressDisplay: 'bar'`). Milestones (spawn reductions
 * keyed to the objective's progress) sit on the bar at their thresholds as small round unit icons, one per creature
 * that stops spawning there; an icon fades out once its threshold is reached.
 */

import React from 'react';
import type { ObjectiveProgressBarData } from '../../game/managers/ObjectiveManager';
import { getUnitSpriteUrl, isDarkCreatureCharacterId } from '../../game/units/unit_defs/unitDef';

/** Round icon of a unit def's sprite, or its first letter. */
function MilestoneIcon({ characterId }: { characterId: string }) {
    const url = getUnitSpriteUrl(characterId);
    const dark = isDarkCreatureCharacterId(characterId);
    return (
        <span
            className={`relative flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-dark-900 ${
                dark ? 'border-purple-400/70' : 'border-gray-400/70'
            }`}
        >
            {url ? (
                <img src={url} alt="" className="h-full w-full object-contain" />
            ) : (
                <span className="text-[8px] font-bold uppercase text-gray-300">{characterId.charAt(0)}</span>
            )}
        </span>
    );
}

export interface ObjectiveProgressBarProps {
    bar: ObjectiveProgressBarData;
    /** Greys the fill out (the objective row is done). */
    muted?: boolean;
}

export function ObjectiveProgressBar({ bar, muted = false }: ObjectiveProgressBarProps) {
    const fraction = bar.total > 0 ? Math.min(1, bar.current / bar.total) : 0;
    const label = bar.milestones
        .filter((m) => !m.reached)
        .map((m) => `${m.creatures} fewer at ${Math.round(m.fraction * 100)}%`)
        .join(', ');
    return (
        <div
            className={`relative ${bar.milestones.length > 0 ? 'mb-0.5 mt-2' : 'mt-1'} h-1.5 w-full`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={bar.total}
            aria-valuenow={bar.current}
            aria-label={label ? `Progress; ${label}` : 'Progress'}
        >
            <div className="absolute inset-0 overflow-hidden rounded-full bg-dark-900 ring-1 ring-border-custom">
                <div
                    className={`h-full rounded-full transition-[width] duration-500 ${
                        muted ? 'bg-gray-600' : 'bg-amber-400/90'
                    }`}
                    style={{ width: `${fraction * 100}%` }}
                />
            </div>
            {bar.milestones.map((m) => (
                <span
                    key={`${m.fraction}|${m.characterId}`}
                    className="absolute top-1/2 flex gap-px transition-opacity duration-500"
                    style={{
                        left: `${m.fraction * 100}%`,
                        // Centre the icons on the threshold, but keep a 100% milestone inside the bar's end.
                        transform: `translate(${m.fraction >= 1 ? '-100%' : '-50%'}, -50%)`,
                        opacity: m.reached ? 0 : 1,
                    }}
                    title={`${m.creatures} fewer ${m.creatures === 1 ? 'spawn' : 'spawns'} at ${Math.round(m.fraction * 100)}%`}
                    data-milestone-reached={m.reached ? 'true' : 'false'}
                    aria-hidden
                >
                    {Array.from({ length: m.creatures }, (_, i) => (
                        <MilestoneIcon key={i} characterId={m.characterId} />
                    ))}
                </span>
            ))}
        </div>
    );
}
