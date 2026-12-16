import React from 'react';
import { useHudAnchorRef } from './hudAnchors';
import { OPTIONAL_OBJECTIVES_HEADING, splitOptionalObjectives } from './objectiveSections';
import { ObjectiveProgressBar } from './ObjectiveProgressBar';
import type { ObjectiveProgressBarData } from '../../game/managers/ObjectiveManager';

export interface ObjectivePanelRow {
    id: string;
    label: string;
    completed: boolean;
    /** Side objective: not needed to win. */
    optional?: boolean;
    /** Progress bar with milestone icons (`progressDisplay: 'bar'`). */
    progressBar?: ObjectiveProgressBarData;
}

interface ObjectivePanelProps {
    objectives: ObjectivePanelRow[];
}

function ObjectiveRow({ o }: { o: ObjectivePanelRow }) {
    return (
        <li
            className={`flex items-start gap-1.5 py-0.5 text-xs leading-snug ${
                o.completed ? 'text-gray-500' : 'text-gray-200'
            }`}
        >
            <span
                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                    o.completed
                        ? 'border-emerald-600/80 bg-green-900/40 text-green-400'
                        : 'border-border-custom bg-dark-900 text-gray-500'
                }`}
                aria-hidden
            >
                {o.completed ? '✓' : ''}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className={o.completed ? 'line-through' : ''}>{o.label}</span>
                {o.progressBar ? <ObjectiveProgressBar bar={o.progressBar} muted={o.completed} /> : null}
            </span>
        </li>
    );
}

const SECTION_HEADING_CLASS = 'text-[10px] font-semibold uppercase tracking-wide text-gray-500';

/**
 * Todo-style list of current battle objectives (mission-driven). Flat, with no card of its own: the
 * sidebar column around it gives the padding and separators.
 */
export default function ObjectivePanel({ objectives }: ObjectivePanelProps) {
    const anchorRef = useHudAnchorRef('objectives');
    const { required, optional } = splitOptionalObjectives(objectives);
    if (objectives.length === 0) {
        return (
            <div
                ref={anchorRef}
                className="py-1 text-center text-xs text-gray-500"
            >
                No objectives for this mission.
            </div>
        );
    }

    return (
        <div
            ref={anchorRef}
            className="flex flex-col gap-0.5"
            aria-label="Mission objectives"
        >
            <div className={SECTION_HEADING_CLASS}>Objectives</div>
            <ul className="flex flex-col">
                {required.map((o) => (
                    <ObjectiveRow key={o.id} o={o} />
                ))}
            </ul>
            {optional.length > 0 ? (
                <>
                    <div className={`${SECTION_HEADING_CLASS} mt-1`}>{OPTIONAL_OBJECTIVES_HEADING}</div>
                    <ul className="flex flex-col" aria-label="Optional objectives">
                        {optional.map((o) => (
                            <ObjectiveRow key={o.id} o={o} />
                        ))}
                    </ul>
                </>
            ) : null}
        </div>
    );
}
