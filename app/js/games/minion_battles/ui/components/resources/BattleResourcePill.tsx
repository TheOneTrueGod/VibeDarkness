/** A battle resource amount (Charge, Light, ...): icon + value in the same chrome as `StatPill`. */
import React from 'react';
import {
    RESOURCE_PILL_SIZE_CLASS,
    RESOURCE_PILL_SIZE_SMALL,
    type ResourcePillSize,
} from '../../../../../components/ResourcePill';
import { getResourceIconParts, ResourceIcon } from './ResourceIcon';

export interface BattleResourcePillProps {
    resourceId: string;
    /** Shown as given, e.g. `3` or `On`. */
    amount: string | number;
    size?: ResourcePillSize;
}

export function BattleResourcePill({ resourceId, amount, size = RESOURCE_PILL_SIZE_SMALL }: BattleResourcePillProps) {
    const parts = getResourceIconParts(resourceId);
    const sizeClass = RESOURCE_PILL_SIZE_CLASS[size];
    return (
        <span
            data-resource-pill={resourceId}
            className={`inline-flex shrink-0 items-center align-middle font-semibold leading-snug select-none bg-surface-light tabular-nums ${sizeClass.pill}`}
            style={{ borderWidth: 1, borderStyle: 'solid', borderColor: parts?.color, color: parts?.color }}
        >
            {parts?.Icon ? (
                <parts.Icon className={`${sizeClass.icon} shrink-0`} strokeWidth={2} aria-hidden />
            ) : (
                <ResourceIcon resourceId={resourceId} size={14} />
            )}
            {amount}
        </span>
    );
}
