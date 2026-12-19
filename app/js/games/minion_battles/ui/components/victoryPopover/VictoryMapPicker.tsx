/**
 * The victory popover's next-mission picker for branching chapters (`victoryNextPicker: 'missionMap'`,
 * the chapter 3 castle): the chapter's Mission Map, fogged as the character sees it, with every mission
 * the party can play next ringed, and a list of the same missions beside it. Clicking a ringed node or
 * a list row selects it; the Go button starts it. Rules live in `victoryMapPickerModel.ts`.
 */
import React, { useMemo, useRef, useState } from 'react';
import type { CampaignCharacter } from '../../../character_defs/CampaignCharacter';
import { MISSION_MAP } from '../../../storylines/index';
import { getCampaignChapters, isSideMissionId } from '../../../storylines/unlock';
import { TestIds } from '../../../../../testing/testIds';
import MissionMapCanvas from '../CharacterEditor/MissionMap/MissionMapCanvas';
import { buildMissionMapLayout } from '../CharacterEditor/MissionMap/missionMapLayout';
import { completedMapNodeKeys, revealedNodeKeysFor } from '../CharacterEditor/MissionMap/missionMapProgress';
import { CIRCLE_R } from '../CharacterEditor/MissionMap/missionMapHelpers';
import { MISSION_MAP_NODE_THEMES, missionNodeKind } from '../CharacterEditor/MissionMap/missionMapNodeThemes';
import {
    directVictoryFollowers,
    victoryNextMissionChoices,
    withVictory,
    type VictoryMapPickerTarget,
} from './victoryMapPickerModel';

/** Ring on the selected choice (the Mission Map backdrop's current-node yellow). */
const SELECTED_COLOR = '#fde047'; // yellow-300
/** Ring on the other choices. */
const CHOICE_COLOR = '#e5e7eb'; // gray-200
/** Ring on the mission just won. */
const JUST_WON_COLOR = '#34d399'; // emerald-400

const ignore = (): void => {};

export interface VictoryMapPickerProps {
    target: VictoryMapPickerTarget;
    /** Whose progress to draw (null: none yet, e.g. still loading or a spectator). */
    character: CampaignCharacter | null;
    /** Host or solo: may pick. Others see the map and the choices, with `waitingSlot` in place of the buttons. */
    canChoose: boolean;
    onChoose: (missionId: string) => void;
    /** Leave for the Mission Map instead of picking here. */
    onReturnToMap: () => void;
    /** Shown instead of the Go / Mission Map buttons when `canChoose` is false (e.g. "Waiting for host…"). */
    waitingSlot?: React.ReactNode;
}

function missionName(id: string): string {
    return MISSION_MAP[id]?.name ?? id;
}

export default function VictoryMapPicker({
    target,
    character,
    canChoose,
    onChoose,
    onReturnToMap,
    waitingSlot,
}: VictoryMapPickerProps) {
    const { storyline, chapter, missionId } = target;
    const svgRef = useRef<SVGSVGElement>(null);
    const layout = useMemo(
        () => buildMissionMapLayout(storyline, getCampaignChapters(storyline, { isAdmin: true }), chapter, false),
        [storyline, chapter],
    );
    const missionResults = useMemo(
        () => withVictory(character?.missionResults[storyline.id] ?? [], missionId),
        [character, storyline.id, missionId],
    );
    const questResults = character?.questResults[storyline.id] ?? [];
    const choices = victoryNextMissionChoices(target, missionResults, questResults);
    const followers = directVictoryFollowers(storyline, missionId);
    const onward = choices.filter((id) => followers.has(id));
    const elsewhere = choices.filter((id) => !followers.has(id));
    const revealed = revealedNodeKeysFor(storyline, layout, missionResults, questResults, [missionId, ...choices]);

    const [picked, setPicked] = useState<string | null>(null);
    const selected = picked && choices.includes(picked) ? picked : (choices[0] ?? null);
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [pressedId, setPressedId] = useState<string | null>(null);
    const pick = (id: string) => {
        if (canChoose && choices.includes(id)) setPicked(id);
    };

    const justWonPos = layout.posMap.get(missionId);

    const choiceRow = (id: string) => {
        const def = MISSION_MAP[id];
        const theme = MISSION_MAP_NODE_THEMES[missionNodeKind(def, isSideMissionId(id, [storyline]))];
        const isSelected = id === selected;
        return (
            <li key={id}>
                <button
                    type="button"
                    disabled={!canChoose}
                    aria-pressed={isSelected}
                    onClick={() => pick(id)}
                    onMouseEnter={() => setHoveredId(id)}
                    onMouseLeave={() => setHoveredId((h) => (h === id ? null : h))}
                    className={`flex w-full items-center gap-2 rounded border px-2.5 py-1.5 text-left text-sm transition-colors ${
                        isSelected
                            ? 'border-yellow-300/80 bg-yellow-300/10 text-gray-100'
                            : 'border-border-custom bg-dark-900/60 text-gray-300'
                    } ${canChoose ? 'hover:border-gray-400 hover:text-gray-100' : 'cursor-default'}`}
                >
                    <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: theme.glow }}
                        aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{missionName(id)}</span>
                    <span className="shrink-0 text-[10px] uppercase tracking-wide text-gray-500">{theme.label}</span>
                </button>
            </li>
        );
    };

    return (
        <div data-classname="VictoryMapPicker" className="flex flex-col gap-3 text-left sm:flex-row" onClick={(e) => e.stopPropagation()}>
            {/* The castle map; wheel zoom and drag pan as on the Mission Map. Beside the list the panel takes the
                map's own shape, so no empty bars take width from the list and buttons. */}
            <div
                className="relative h-[min(44vh,400px)] min-h-[220px] w-full overflow-hidden rounded-lg border border-border-custom bg-black sm:w-auto sm:max-w-[55%] sm:shrink-0"
                style={{ aspectRatio: `${layout.viewBox.vbW} / ${layout.viewBox.vbH}` }}
            >
                <MissionMapCanvas
                    fill
                    svgRef={svgRef}
                    storyline={storyline}
                    isAdmin={false}
                    viewBox={layout.viewBox}
                    mapDividers={layout.mapDividers}
                    mapRegions={layout.mapRegions}
                    background={layout.background}
                    fog={layout.fog ? { def: layout.fog, revealedNodeKeys: revealed } : null}
                    missions={layout.missions}
                    questBanksOnMap={layout.questBanksOnMap}
                    posMap={layout.posMap}
                    completedNodeKeys={completedMapNodeKeys(layout, missionResults, questResults)}
                    unlockedIds={new Set(canChoose ? choices : [])}
                    missionResults={missionResults}
                    questResults={questResults}
                    hoveredId={hoveredId}
                    pressedId={pressedId}
                    tooltip={null}
                    bankTooltip={null}
                    setHoveredId={setHoveredId}
                    setPressedId={setPressedId}
                    onNodeClick={pick}
                    onNodeEnter={(id) => setHoveredId(id)}
                    onNodeLeave={(id) => setHoveredId((h) => (h === id ? null : h))}
                    onQuestBankClick={ignore}
                    overlay={
                        <g style={{ pointerEvents: 'none' }}>
                            {justWonPos && (
                                <circle
                                    cx={justWonPos.x}
                                    cy={justWonPos.y}
                                    r={CIRCLE_R + 7}
                                    fill="none"
                                    stroke={JUST_WON_COLOR}
                                    strokeWidth={3}
                                    strokeDasharray="6 4"
                                />
                            )}
                            {choices.map((id) => {
                                const pos = layout.posMap.get(id);
                                if (!pos) return null;
                                const isSelected = id === selected;
                                return (
                                    <g key={id} transform={`translate(${pos.x}, ${pos.y})`}>
                                        {isSelected && <circle r={CIRCLE_R + 16} fill={SELECTED_COLOR} fillOpacity={0.18} />}
                                        <circle
                                            r={CIRCLE_R + 7}
                                            fill="none"
                                            stroke={isSelected ? SELECTED_COLOR : CHOICE_COLOR}
                                            strokeOpacity={isSelected ? 1 : 0.7}
                                            strokeWidth={isSelected ? 4 : 2.5}
                                        >
                                            {isSelected && (
                                                <animate attributeName="stroke-opacity" values="1;0.45;1" dur="2s" repeatCount="indefinite" />
                                            )}
                                        </circle>
                                    </g>
                                );
                            })}
                        </g>
                    }
                />
            </div>

            {/* The same choices as a list, then Go / Mission Map. */}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h3 className="text-sm font-semibold text-gray-200">Choose your next mission</h3>
                {choices.length === 0 ? (
                    <p className="text-sm text-muted">Nothing new opens from here. Head back to the Mission Map.</p>
                ) : (
                    <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
                        {onward.length > 0 && (
                            <section className="flex flex-col gap-1">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                                    Onward from {missionName(missionId)}
                                </p>
                                <ul className="flex flex-col gap-1">{onward.map(choiceRow)}</ul>
                            </section>
                        )}
                        {elsewhere.length > 0 && (
                            <section className="flex flex-col gap-1">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                                    Elsewhere in {chapter.title}
                                </p>
                                <ul className="flex flex-col gap-1">{elsewhere.map(choiceRow)}</ul>
                            </section>
                        )}
                    </div>
                )}
                {/* Always one line: Mission Map left, Go right, with a long mission name cut short by an ellipsis. */}
                <div className="mt-auto flex items-center gap-2 pt-1">
                    {canChoose ? (
                        <>
                            <button
                                type="button"
                                className="shrink-0 whitespace-nowrap rounded border border-border-custom px-4 py-2 text-sm text-gray-300 transition-colors hover:bg-dark-900"
                                onClick={onReturnToMap}
                            >
                                Mission Map
                            </button>
                            {selected && (
                                <button
                                    type="button"
                                    data-testid={TestIds.victoryPopoverContinue}
                                    className="ml-auto min-w-0 truncate rounded bg-primary px-5 py-2 font-medium text-secondary transition-colors hover:bg-primary-hover"
                                    title={missionName(selected)}
                                    onClick={() => onChoose(selected)}
                                >
                                    Go to {missionName(selected)}
                                </button>
                            )}
                        </>
                    ) : (
                        <div className="ml-auto">{waitingSlot}</div>
                    )}
                </div>
            </div>
        </div>
    );
}
