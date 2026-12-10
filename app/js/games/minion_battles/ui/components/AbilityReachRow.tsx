/**
 * The reach row under an ability tooltip's timeline: max range (left), area of effect (centre) and targets
 * (right), each "<icon> <number>" with a hover explanation. Given a `previous` reach (a research upgrade), a
 * changed value reads old in red, a white arrow, then new in green.
 */

import React from 'react';
import { Move, Target, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
    abilityReachIsEmpty,
    formatReachDistance,
    formatReachTargets,
    type AbilityReach,
} from '../../abilities/abilityReach';
import { DiffArrow } from './InlineDiffText';

interface ReachCell {
    id: 'range' | 'area' | 'targets';
    Icon: LucideIcon;
    align: string;
    value: (reach: AbilityReach) => string | undefined;
    explain: (value: string) => string;
}

const CELLS: readonly ReachCell[] = [
    {
        id: 'range',
        Icon: Target,
        align: 'justify-self-start',
        value: (r) => (r.range === undefined ? undefined : formatReachDistance(r.range)),
        explain: (v) => `Range ${v}: the farthest from you it can be aimed.`,
    },
    {
        id: 'area',
        Icon: Move,
        align: 'justify-self-center',
        // Circles only for now: the number is the radius.
        value: (r) => (r.area?.shape === 'circle' ? formatReachDistance(r.area.radius) : undefined),
        explain: (v) => `Area ${v}: the radius of the circle it affects.`,
    },
    {
        id: 'targets',
        Icon: Users,
        align: 'justify-self-end',
        // Everything in the area ('all') draws nothing: the empty slot keeps the area centred.
        value: (r) => (r.targets === undefined || r.targets === 'all' ? undefined : formatReachTargets(r.targets)),
        explain: (v) => `Targets ${v}: the most units it affects.`,
    },
];

function CellValue({ now, before }: { now?: string; before?: string }) {
    if (before === undefined || before === now) return <span className="text-gray-200">{now}</span>;
    return (
        <span>
            <span className="text-rose-400">{before}</span>
            {now !== undefined && (
                <>
                    <DiffArrow />
                    <span className="font-semibold text-emerald-400">{now}</span>
                </>
            )}
        </span>
    );
}

export default function AbilityReachRow({
    reach,
    previous,
    className = '',
}: {
    reach: AbilityReach;
    /** The reach before a research upgrade: changed values are drawn old → new. */
    previous?: AbilityReach;
    className?: string;
}) {
    if (abilityReachIsEmpty(reach) && (!previous || abilityReachIsEmpty(previous))) return null;
    return (
        <div data-classname="AbilityReachRow" className={`grid grid-cols-3 items-center text-[11px] tabular-nums ${className}`}>
            {CELLS.map(({ id, Icon, align, value, explain }) => {
                const now = value(reach);
                const before = previous ? value(previous) : undefined;
                // An empty cell still takes its third of the row, so the others stay left / centre / right.
                if (now === undefined && before === undefined) return <span key={id} />;
                return (
                    <span key={id} className={`inline-flex items-center gap-1 ${align}`} title={explain(now ?? before!)}>
                        <Icon className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden />
                        <CellValue now={now} before={before} />
                    </span>
                );
            })}
        </div>
    );
}
