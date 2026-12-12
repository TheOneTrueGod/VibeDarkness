import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { MISSION_MAP, STORYLINES } from '../../../games/minion_battles/storylines';
import type { IBaseMissionDef } from '../../../games/minion_battles/storylines/BaseMissionDef';
import {
    groupMissionsByChapter,
    missionsInItem,
    type MissionListCategory,
    type MissionListItem,
} from '../../../games/minion_battles/storylines/missionOverview/missionChapterGroups';
import { missionOverviewPath } from '../../ability-tests/campaignTabPaths';
import PanelLayout from '../PanelLayout';
import MissionMapView from './MissionMapView';
import { overviewMission } from './overviewMission';

/** Every mission that has a battle, grouped by storyline chapter in story order (quests as one item). */
const MISSION_GROUPS = groupMissionsByChapter(Object.values(MISSION_MAP), STORYLINES);
const FIRST_MISSION: IBaseMissionDef | undefined = MISSION_GROUPS[0]?.items[0] && missionsInItem(MISSION_GROUPS[0].items[0])[0];

/** Solid left border per category; main missions keep a plain border so text stays aligned. */
const CATEGORY_BORDER: Record<MissionListCategory, string> = {
    boss: 'border-l-red-500',
    sideQuest: 'border-l-purple-500',
    main: '',
};

const CATEGORY_LEGEND: { category: MissionListCategory; label: string; swatch: string }[] = [
    { category: 'boss', label: 'Boss fight', swatch: 'bg-red-500' },
    { category: 'sideQuest', label: 'Side quest', swatch: 'bg-purple-500' },
];

const CATEGORY_TITLE: Record<MissionListCategory, string | undefined> = {
    boss: 'Boss fight',
    sideQuest: 'Side quest',
    main: undefined,
};

function matches(mission: IBaseMissionDef, q: string): boolean {
    return mission.name.toLowerCase().includes(q) || mission.missionId.toLowerCase().includes(q);
}

/**
 * The item as the search shows it, or null when nothing in it matches. A quest whose title matches
 * keeps every slot; otherwise it keeps only its matching missions (and drops its non-combat placeholders).
 */
function filterItem(item: MissionListItem, query: string): MissionListItem | null {
    const q = query.trim().toLowerCase();
    if (!q) return item;
    if (item.kind === 'mission') return matches(item.mission, q) ? item : null;
    if (item.quest.title.toLowerCase().includes(q) || item.quest.id.toLowerCase().includes(q)) return item;
    const slots = item.slots.filter((s) => s.kind === 'mission' && matches(s.mission, q));
    return slots.length > 0 ? { ...item, slots } : null;
}

function MissionButton({
    mission,
    selected,
    className,
    title,
    onSelect,
}: {
    mission: IBaseMissionDef;
    selected: boolean;
    className: string;
    title?: string;
    onSelect: (missionId: string) => void;
}) {
    return (
        <button
            type="button"
            onClick={() => onSelect(mission.missionId)}
            title={title}
            className={`flex flex-col px-3 py-2 rounded border text-left text-sm transition-colors ${
                selected
                    ? 'border-primary bg-surface-light text-white'
                    : 'border-transparent text-gray-300 hover:border-border-custom hover:bg-surface-light'
            } ${className}`}
        >
            <span className="font-medium">{mission.name}</span>
            <span className="font-mono text-[11px] text-muted">{mission.missionId}</span>
        </button>
    );
}

/**
 * Manager tab: read-only view of a mission's map with a darkness toggle, zone overlays and a spawn /
 * trigger overview. URL: `/campaign/mission-overview/:missionId`.
 */
export default function MissionOverviewPanel() {
    const navigate = useNavigate();
    const { '*': subpath } = useParams();
    const [query, setQuery] = useState('');
    const urlMissionId = subpath ? decodeURIComponent(subpath.split('/')[0] ?? '') : '';
    const mission = overviewMission(urlMissionId);

    useEffect(() => {
        if (!mission && FIRST_MISSION) navigate(missionOverviewPath(FIRST_MISSION.missionId), { replace: true });
    }, [mission, navigate]);

    const select = (missionId: string) => navigate(missionOverviewPath(missionId));

    const visibleGroups = useMemo(
        () =>
            MISSION_GROUPS.map((g) => ({
                ...g,
                items: g.items.map((item) => filterItem(item, query)).filter((item): item is MissionListItem => item != null),
            })).filter((g) => g.items.length > 0),
        [query],
    );

    return (
        <PanelLayout
            title="Mission Overview"
            subtitle="Read-only mission layout, darkness and spawns"
            leftSize="small"
            leftClassName="flex flex-col overflow-hidden"
            left={
                <>
                    <div className="shrink-0 p-3 border-b border-border-custom">
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search missions…"
                            aria-label="Search missions"
                            className="w-full rounded border border-border-custom bg-dark-900 px-2 py-1 text-sm text-white focus:border-primary focus:outline-none"
                        />
                        <div className="mt-2 flex gap-3 text-[11px] text-muted">
                            {CATEGORY_LEGEND.map((l) => (
                                <span key={l.category} className="inline-flex items-center gap-1.5">
                                    <span className={`h-3 w-1 rounded-sm ${l.swatch}`} />
                                    {l.label}
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto pb-2">
                        {visibleGroups.map((group) => (
                            <section key={group.key} aria-label={group.label}>
                                <h3 className="sticky top-0 z-10 border-b border-border-custom bg-surface px-3 py-1.5">
                                    {group.storylineTitle && (
                                        <span className="block truncate text-[10px] uppercase tracking-wide text-muted">
                                            {group.storylineTitle}
                                        </span>
                                    )}
                                    <span className={`block text-xs font-semibold ${group.adminOnly ? 'text-amber-300' : 'text-gray-200'}`}>
                                        {group.chapterLabel}
                                        {group.adminOnly && <span className="ml-1 font-normal text-muted">(admin only)</span>}
                                    </span>
                                </h3>
                                <div className="flex flex-col gap-1 p-2">
                                    {group.items.map((item) =>
                                        item.kind === 'mission' ? (
                                            <MissionButton
                                                key={item.mission.missionId}
                                                mission={item.mission}
                                                selected={item.mission.missionId === mission?.missionId}
                                                className={`border-l-4 ${CATEGORY_BORDER[item.category]}`}
                                                title={CATEGORY_TITLE[item.category]}
                                                onSelect={select}
                                            />
                                        ) : (
                                            <div
                                                key={item.quest.id}
                                                role="group"
                                                aria-label={item.quest.title}
                                                title={CATEGORY_TITLE[item.category]}
                                                className={`flex flex-col gap-0.5 rounded border-l-4 py-1 pl-1 ${CATEGORY_BORDER[item.category] || 'border-l-border-custom'}`}
                                            >
                                                <span className="px-2 pt-0.5 text-[10px] uppercase tracking-wide text-muted">
                                                    {item.quest.title}
                                                </span>
                                                {item.slots.map((slot, i) =>
                                                    slot.kind === 'mission' ? (
                                                        <MissionButton
                                                            key={`${i}-${slot.mission.missionId}`}
                                                            mission={slot.mission}
                                                            selected={slot.mission.missionId === mission?.missionId}
                                                            className=""
                                                            onSelect={select}
                                                        />
                                                    ) : (
                                                        <div
                                                            key={`${i}-${slot.label}`}
                                                            title="Non-combat step: no battle map to show"
                                                            className="mx-1 rounded border border-dashed border-border-custom px-2 py-1 text-xs italic text-muted"
                                                        >
                                                            {slot.label}
                                                        </div>
                                                    ),
                                                )}
                                            </div>
                                        ),
                                    )}
                                </div>
                            </section>
                        ))}
                        {visibleGroups.length === 0 && <p className="p-3 text-sm text-muted">No mission matches “{query}”.</p>}
                    </div>
                </>
            }
            centerClassName="overflow-hidden"
            center={mission ? <MissionMapView mission={mission} onSelectMission={select} /> : <p className="p-4 text-sm text-muted">No mission selected.</p>}
        />
    );
}
