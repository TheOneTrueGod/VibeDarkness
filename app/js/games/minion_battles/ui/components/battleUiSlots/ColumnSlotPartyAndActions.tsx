/**
 * ColumnSlotPartyAndActions - the Left Column slot's content: the party/enemy action timeline.
 * Thin wrapper around BattleTimeline; it already self-scrolls its unit list internally.
 */
import React, { useSyncExternalStore } from 'react';
import type { UnitIdSetStore } from '../../../game/GameRenderer/unitIdSetStore';
import BattleTimeline from '../BattleTimeline';

type ColumnSlotPartyAndActionsProps = Omit<
    React.ComponentProps<typeof BattleTimeline>,
    'layout' | 'highlightedUnitIds'
> & {
    /** `GameRenderer.targetingHighlights`. Subscribed here so a change redraws the timeline, not the whole battle page. */
    targetingHighlights: UnitIdSetStore;
};

export default function ColumnSlotPartyAndActions({
    targetingHighlights,
    ...props
}: ColumnSlotPartyAndActionsProps) {
    const highlightedUnitIds = useSyncExternalStore(targetingHighlights.subscribe, targetingHighlights.get);
    return <BattleTimeline {...props} highlightedUnitIds={highlightedUnitIds} layout="rail" />;
}
