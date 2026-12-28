/**
 * BattleInfoTabs - the battle's right column under the objectives: the combat log and the Terrain details as two
 * tabs over one body. A tile click opens Terrain; while it shows, the log's tab counts the lines it gained.
 * Without `terrain` (real time) there are no tabs, just the log.
 */

import React, { useEffect, useRef, useState } from 'react';
import type { GameEngine } from '../../../game/GameEngine';
import CombatLogPanel, { CombatLogView } from '../combatLog/CombatLogPanel';
import { useCombatLog } from '../combatLog/useCombatLog';
import TerrainDetailsPanel from '../terrainDetails/TerrainDetailsPanel';
import { TERRAIN_DETAILS_HEIGHT_PX } from '../terrainDetails/TerrainDetailsView';
import { countUnseenLogLines, nextLastSeenId, unseenLogBadge } from './unseenLogCount';

const TAB_ROW_H_PX = 28;

/** The tab row plus the Terrain panel at its smallest full height. */
export const BATTLE_INFO_TABS_MIN_HEIGHT_PX = TAB_ROW_H_PX + TERRAIN_DETAILS_HEIGHT_PX;

export type BattleInfoTab = 'log' | 'terrain';

const TABS: readonly { id: BattleInfoTab; label: string }[] = [
    { id: 'log', label: 'Combat Log' },
    { id: 'terrain', label: 'Terrain' },
];

export interface BattleInfoTabsViewProps {
    tab: BattleInfoTab;
    onTab: (tab: BattleInfoTab) => void;
    /** Log lines added since the log was last visible. */
    unseen: number;
    /** The open tab's content, without a title row of its own. */
    children: React.ReactNode;
}

/** The tab row over a body, with no state of its own (Storybook draws it directly). */
export function BattleInfoTabsView({ tab, onTab, unseen, children }: BattleInfoTabsViewProps) {
    const badge = tab === 'log' ? null : unseenLogBadge(unseen);
    return (
        <div className="flex h-full min-h-0 w-full flex-col bg-surface">
            <div
                role="tablist"
                aria-label="Side panel"
                className="flex shrink-0 border-b border-border-custom"
                style={{ height: TAB_ROW_H_PX }}
            >
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => onTab(t.id)}
                        className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 text-[10px] font-semibold uppercase tracking-wide ${
                            tab === t.id
                                ? 'border-primary text-gray-100'
                                : 'border-transparent text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        {t.label}
                        {t.id === 'log' && badge && (
                            <span
                                className="min-w-[16px] rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 tracking-normal text-black"
                                aria-label={`${badge} new lines`}
                            >
                                {badge}
                            </span>
                        )}
                    </button>
                ))}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden" role="tabpanel">
                {children}
            </div>
        </div>
    );
}

export interface BattleInfoTabsProps {
    /** The live engine (or null between battles). Keep it stable. */
    getEngine: () => GameEngine | null;
    /** Omit in real time: no tabs, just the log. */
    terrain?: { selectedTile: { col: number; row: number } | null; inspectSeq: number };
}

function TabbedBattleInfo({ getEngine, terrain }: Required<BattleInfoTabsProps>) {
    const { selectedTile, inspectSeq } = terrain;
    const [tab, setTab] = useState<BattleInfoTab>('log');
    // Read here, not in the log's tab, so it keeps recording while Terrain is showing.
    const entries = useCombatLog(getEngine);

    const [lastSeenId, setLastSeenId] = useState(0);
    const seenId = nextLastSeenId(lastSeenId, entries, tab === 'log');
    if (seenId !== lastSeenId) setLastSeenId(seenId);

    // Starts at the current value so mounting opens nothing. Only a rise is a click: an ITS rewind rebuilds the
    // interaction manager, which starts again from 0 with the tile still selected.
    const inspectSeqRef = useRef(inspectSeq);
    useEffect(() => {
        const clicked = inspectSeq > inspectSeqRef.current;
        inspectSeqRef.current = inspectSeq;
        if (clicked && selectedTile) setTab('terrain');
    }, [inspectSeq, selectedTile]);

    return (
        <BattleInfoTabsView tab={tab} onTab={setTab} unseen={countUnseenLogLines(entries, seenId)}>
            {tab === 'log' ? (
                <CombatLogView entries={entries} hideHeader />
            ) : (
                <TerrainDetailsPanel getEngine={getEngine} selectedTile={selectedTile} hideHeader />
            )}
        </BattleInfoTabsView>
    );
}

export default function BattleInfoTabs({ getEngine, terrain }: BattleInfoTabsProps) {
    return terrain ? (
        <TabbedBattleInfo getEngine={getEngine} terrain={terrain} />
    ) : (
        <CombatLogPanel getEngine={getEngine} />
    );
}
